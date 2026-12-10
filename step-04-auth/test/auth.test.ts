import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { env, exports } from "cloudflare:workers";
import { ALICE, BOB, callTool, rpc } from "./mcp";
import { fetchClientMetadataResource } from "../src/cimd-fetch";
import type { Identity } from "../src/identity";

const BASE = "http://localhost:8787";
const worker = (path: string, init?: RequestInit) => exports.default.fetch(new Request(BASE + path, init));

afterEach(() => vi.restoreAllMocks());

// ---------------------------------------------------------------------------
// Tenant isolation: each user sees only their own notes.
// ---------------------------------------------------------------------------
describe("per-user notes", () => {
  it("one user cannot read, list, attach or delete another user's note", async () => {
    const created = await callTool("create_note", { title: "Alice's secret", body: "Supplier price list" }, ALICE);
    const id = created.structuredContent.id as string;

    const read = await callTool("get_note", { id }, BOB);
    expect(read.isError).toBe(true);

    const list = await callTool("list_notes", {}, BOB);
    expect(list.structuredContent.notes.map((n: { id: string }) => n.id)).not.toContain(id);

    const resource = await rpc("resources/read", { uri: `note://${id}` }, BOB);
    expect(resource.error).toBeDefined();

    const deleted = await callTool("delete_note", { id }, BOB);
    expect(deleted.isError).toBe(true);

    // Alice still has it.
    const mine = await callTool("get_note", { id }, ALICE);
    expect(mine.structuredContent.title).toBe("Alice's secret");
  });

  it("keeps the same user's notes apart across companies", async () => {
    const aliceInOtherCompany: Identity = { ...ALICE, orgId: "org-other" };
    const created = await callTool("create_note", { title: "Company A only", body: "x" }, ALICE);
    const read = await callTool("get_note", { id: created.structuredContent.id }, aliceInOtherCompany);
    expect(read.isError).toBe(true);
  });

  it("stores notes under org:<orgId>:user:<userId>:note:<id>", async () => {
    const created = await callTool("create_note", { title: "Key check", body: "x" }, BOB);
    const key = `org:${BOB.orgId}:user:${BOB.userId}:note:${created.structuredContent.id}`;
    expect(await env.NOTES.get(key)).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Roles: the admin-only tool checks the role on every call.
// ---------------------------------------------------------------------------
describe("list_company_members (admin only)", () => {
  beforeAll(async () => {
    const now = new Date().toISOString();
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare(`INSERT OR IGNORE INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('u1','Ayesha','ayesha@shop.test',0,?,?)`).bind(now, now),
      env.AUTH_DB.prepare(`INSERT OR IGNORE INTO "user" (id, name, email, emailVerified, createdAt, updatedAt) VALUES ('u2','Bilal','bilal@shop.test',0,?,?)`).bind(now, now),
      env.AUTH_DB.prepare(`INSERT OR IGNORE INTO organization (id, name, slug, createdAt) VALUES ('org-shop','Shop','shop',?)`).bind(now),
      env.AUTH_DB.prepare(`INSERT OR IGNORE INTO member (id, organizationId, userId, role, createdAt) VALUES ('m1','org-shop','u1','admin',?)`).bind(now),
      env.AUTH_DB.prepare(`INSERT OR IGNORE INTO member (id, organizationId, userId, role, createdAt) VALUES ('m2','org-shop','u2','member',?)`).bind(now),
    ]);
  });

  it("lists the company's members for an admin", async () => {
    const admin: Identity = { userId: "u1", orgId: "org-shop", role: "admin", clientId: "t" };
    const result = await callTool("list_company_members", {}, admin);
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.members.map((m: { email: string }) => m.email)).toEqual(["ayesha@shop.test", "bilal@shop.test"]);
  });

  it("returns a 403-style error for a member", async () => {
    const member: Identity = { userId: "u2", orgId: "org-shop", role: "member", clientId: "t" };
    const result = await callTool("list_company_members", {}, member);
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("403");
  });
});

// ---------------------------------------------------------------------------
// The protected endpoint and discovery documents.
// ---------------------------------------------------------------------------
describe("/mcp without a token", () => {
  it("answers 401 with a WWW-Authenticate header pointing at the resource metadata", async () => {
    const res = await worker("/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get("www-authenticate")).toContain("resource_metadata=");
  });

  it("refuses a made-up token", async () => {
    const res = await worker("/mcp", {
      method: "POST",
      headers: { authorization: "Bearer not-a-real-token", "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    expect(res.status).toBe(401);
  });

  it("publishes protected-resource metadata for /mcp", async () => {
    const res = await worker("/.well-known/oauth-protected-resource/mcp");
    expect(res.status).toBe(200);
    const meta = (await res.json()) as { resource: string; authorization_servers: string[] };
    expect(meta.resource).toBe(`${BASE}/mcp`);
    expect(meta.authorization_servers.length).toBe(1);
  });

  it("publishes authorization-server metadata with CIMD on and DCR off", async () => {
    const prm = (await (await worker("/.well-known/oauth-protected-resource/mcp")).json()) as { authorization_servers: string[] };
    const issuer = new URL(prm.authorization_servers[0]);
    const res = await worker(`/.well-known/oauth-authorization-server${issuer.pathname === "/" ? "" : issuer.pathname}`);
    expect(res.status).toBe(200);
    const meta = (await res.json()) as Record<string, unknown>;
    expect(meta.client_id_metadata_document_supported).toBe(true);
    expect(meta.registration_endpoint).toBeUndefined();
    expect(meta.code_challenge_methods_supported).toContain("S256");
  });
});

// ---------------------------------------------------------------------------
// Sign-up gives every user a personal company, with them as its admin.
// ---------------------------------------------------------------------------
async function signUp(email: string, name: string): Promise<string> {
  const res = await worker("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ email, password: "correct-horse-battery", name }),
  });
  expect(res.status).toBe(200);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  expect(cookie).toContain("session_token");
  return cookie;
}

describe("sign-up", () => {
  it("creates a personal company with the new user as admin and makes it active", async () => {
    const cookie = await signUp("sara@example.com", "Sara");
    const user = await env.AUTH_DB.prepare(`SELECT id FROM "user" WHERE email = ?`).bind("sara@example.com").first<{ id: string }>();
    const member = await env.AUTH_DB.prepare(`SELECT organizationId, role FROM member WHERE userId = ?`).bind(user!.id).first<{ organizationId: string; role: string }>();
    expect(member?.role).toBe("admin");

    const session = await (await worker("/api/auth/get-session", { headers: { cookie } })).json() as { session: { activeOrganizationId: string } };
    expect(session.session.activeOrganizationId).toBe(member!.organizationId);
  });
});

// ---------------------------------------------------------------------------
// The whole OAuth flow, as Claude or ChatGPT runs it, with a CIMD client.
// ---------------------------------------------------------------------------
const CLIENT_ID = "https://client.example.com/oauth/client.json";
const REDIRECT_URI = "https://client.example.com/callback";

function mockClientMetadata() {
  const realFetch = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url === CLIENT_ID) {
      return Response.json(
        {
          client_id: CLIENT_ID,
          client_name: "Test MCP client",
          redirect_uris: [REDIRECT_URI],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
        },
        { headers: { "cache-control": "max-age=3600" } },
      );
    }
    return realFetch(input, init);
  });
}

async function pkce() {
  const verifier = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/[+/=]/g, "").slice(0, 43);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
  const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return { verifier, challenge };
}

describe("OAuth flow end to end", () => {
  it("signs in, consents, gets a token for /mcp carrying the company, and uses the notes tools", async () => {
    mockClientMetadata();
    const cookie = await signUp("omar@example.com", "Omar");
    const { verifier, challenge } = await pkce();

    // 1. The client sends the browser to /authorize.
    const authorize = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: "openid offline_access",
      state: "xyz",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: `${BASE}/mcp`,
    });
    const auth = await worker(`/api/auth/oauth2/authorize?${authorize}`, { headers: { cookie }, redirect: "manual" });
    const toConsent = new URL(auth.headers.get("location") ?? "", BASE);
    expect(toConsent.pathname).toBe("/consent");

    // 2. The user presses Allow on /consent.
    const consent = await worker("/api/auth/oauth2/consent", {
      method: "POST",
      headers: { cookie, origin: BASE, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ accept: true, oauth_query: toConsent.search.slice(1) }),
    });
    expect(consent.status).toBe(200);
    const back = new URL(((await consent.json()) as { url: string }).url);
    expect(back.origin + back.pathname).toBe(REDIRECT_URI);
    expect(back.searchParams.get("state")).toBe("xyz");
    const code = back.searchParams.get("code")!;

    // 3. The client trades the code for tokens.
    const tokenRes = await worker("/api/auth/oauth2/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: REDIRECT_URI,
        client_id: CLIENT_ID,
        code_verifier: verifier,
        resource: `${BASE}/mcp`,
      }),
    });
    expect(tokenRes.status).toBe(200);
    const tokens = (await tokenRes.json()) as { access_token: string; refresh_token?: string };
    const claims = JSON.parse(atob(tokens.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    expect(claims.aud).toContain(`${BASE}/mcp`);
    expect(typeof claims.org_id).toBe("string");

    // 4. The client calls /mcp with the token.
    const call = (method: string, params: Record<string, unknown>) =>
      worker("/mcp", {
        method: "POST",
        headers: {
          host: "localhost:8787",
          authorization: `Bearer ${tokens.access_token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: crypto.randomUUID(), method, params }),
      });
    const parse = async (res: Response) => {
      const text = await res.text();
      return JSON.parse(text.startsWith("{") ? text : text.split("data: ")[1]);
    };

    const created = await parse(await call("tools/call", { name: "create_note", arguments: { title: "Omar's note", body: "From a real token" } }));
    expect(created.result.isError).toBeFalsy();
    const omarsNoteId = created.result.structuredContent.id;
    const key = `org:${claims.org_id}:user:${claims.sub}:note:${omarsNoteId}`;
    expect(await env.NOTES.get(key)).not.toBeNull();

    // Omar is the admin of his personal company.
    const members = await parse(await call("tools/call", { name: "list_company_members", arguments: {} }));
    expect(members.result.structuredContent.members[0].email).toBe("omar@example.com");

    // 5. Removed from the company: the same valid token stops working at once.
    await env.AUTH_DB.prepare(`DELETE FROM member WHERE userId = ?`).bind(claims.sub).run();
    const afterRemoval = await call("tools/call", { name: "list_notes", arguments: {} });
    expect(afterRemoval.status).toBe(403);
  });
});

describe("login page path", () => {
  it("sends a signed-out user to /login, and signing in there continues to /consent", async () => {
    mockClientMetadata();
    await signUp("zara@example.com", "Zara");
    const { challenge } = await pkce();
    const authorize = new URLSearchParams({
      response_type: "code",
      client_id: CLIENT_ID,
      redirect_uri: REDIRECT_URI,
      scope: "openid offline_access",
      state: "s1",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource: `${BASE}/mcp`,
    });
    // No cookie: the user is not signed in.
    const auth = await worker(`/api/auth/oauth2/authorize?${authorize}`, { redirect: "manual" });
    const toLogin = new URL(auth.headers.get("location") ?? "", BASE);
    expect(toLogin.pathname).toBe("/login");

    // What the login page's script does: sign in with the signed query attached.
    const signIn = await worker("/api/auth/sign-in/email", {
      method: "POST",
      headers: { origin: BASE, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ email: "zara@example.com", password: "correct-horse-battery", oauth_query: toLogin.search.slice(1) }),
    });
    expect(signIn.status).toBe(200);
    const next = (await signIn.json()) as { url?: string };
    expect(new URL(next.url ?? "", BASE).pathname).toBe("/consent");
  });
});

// ---------------------------------------------------------------------------
// The CIMD fetcher refuses redirects and private hosts, but lets 304 through.
// ---------------------------------------------------------------------------
describe("fetchClientMetadataResource", () => {
  for (const status of [301, 302, 303, 307, 308]) {
    it(`does not follow a ${status} redirect`, async () => {
      const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status, headers: { location: "https://evil.example/" } }));
      const res = await fetchClientMetadataResource("https://client.example.com/client.json");
      expect(res.status).toBe(status);
      expect(spy).toHaveBeenCalledTimes(1);
      expect((spy.mock.calls[0][1] as RequestInit).redirect).toBe("manual");
    });
  }

  it("passes 304 Not Modified through for cache revalidation", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 304 }));
    const res = await fetchClientMetadataResource("https://client.example.com/client.json", { headers: { "if-none-match": '"v1"' } });
    expect(res.status).toBe(304);
  });

  it("refuses http, IP addresses and localhost", async () => {
    for (const url of ["http://client.example.com/c.json", "https://127.0.0.1/c.json", "https://[::1]/c.json", "https://localhost/c.json", "https://10.0.0.5/c.json"]) {
      await expect(fetchClientMetadataResource(url)).rejects.toThrow(/only public HTTPS/);
    }
  });
});
