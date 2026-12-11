// Sign-in for the sales server: Better Auth, with Cloudflare D1 as its database.
//
// Better Auth plays two roles here:
// 1. The OAuth 2.1 authorization server. When someone adds the connector in Claude or
//    ChatGPT, the app is sent here to sign in and gets back an access token.
// 2. The store of users, sessions, companies (organizations) and their members, in D1.
//
// The MCP server (src/index.ts) is the protected resource: it accepts a request only
// with a valid access token issued for its own /mcp URL.
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { jwt, organization } from "better-auth/plugins";
import { mcp } from "@better-auth/mcp";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "./cimd-fetch";

// The settings the auth server needs from the Worker's environment.
export type AuthEnv = {
  AUTH_DB: D1Database;
  BETTER_AUTH_URL: string; // https://learn-mcp-step-05.maryam0099.workers.dev (or http://localhost:8787 locally)
  BETTER_AUTH_SECRET: string; // a long random secret: wrangler secret put / .dev.vars
};

// The MCP endpoint is the "resource" every access token is bound to (its audience).
export const mcpResource = (baseURL: string) => `${baseURL.replace(/\/$/, "")}/mcp`;

// The custom claim that carries the company the user connected as.
export const ORG_CLAIM = "org_id";

// The options are built by a function, so the schema generator
// (scripts/auth-schema.ts) and the Worker share exactly the same plugins.
export function authOptions(db: D1Database, baseURL: string, secret: string) {
  return {
    appName: "Stockroom sales",
    baseURL, // the auth endpoints live under <baseURL>/api/auth
    secret, // signs cookies and the OAuth query; never commit it
    database: db, // Better Auth talks to D1 directly
    emailAndPassword: { enabled: true, minPasswordLength: 8 },

    // The jwt() plugin has its own /token endpoint for session JWTs. MCP access tokens
    // come from /oauth2/token instead, and both are signed with the same key, so the
    // MCP plugin docs say to switch the jwt() one off.
    disabledPaths: ["/token"],

    plugins: [
      // Signs access tokens (JWTs) and publishes the public keys at /api/auth/jwks,
      // so the /mcp endpoint can check a token's signature.
      jwt({ disableSettingJwtHeader: true }),

      // Companies (tenants), members and roles. Whoever creates a company is its admin.
      organization({ creatorRole: "admin" }),

      // The OAuth server for MCP clients. Tokens are bound to our /mcp URL.
      mcp({
        resource: mcpResource(baseURL),
        loginPage: "/login", // where an app sends a user who is not signed in
        consentPage: "/consent", // where the user approves the app
        // Refresh tokens can't be replayed, not even within a few seconds.
        refreshTokenReuseInterval: 0,

        // After sign-in, the consent (and so the token) is tied to the company the user
        // is working in: their session's active organization. Every user has one,
        // because the first sign-in creates a personal company (see databaseHooks).
        postLogin: {
          page: "/login",
          shouldRedirect: async () => false, // nothing to choose yet: one company per user
          consentReferenceId: async ({ session }) => {
            const orgId = session.activeOrganizationId;
            if (typeof orgId !== "string" || !orgId) {
              throw new Error("The session has no active company.");
            }
            return orgId;
          },
        },
        // Put that company into the access token as the org_id claim. The /mcp endpoint
        // reads the company only from this verified claim, never from a tool argument.
        customAccessTokenClaims: async ({ referenceId }) => (referenceId ? { [ORG_CLAIM]: referenceId } : {}),
      }),

      // Client ID Metadata Documents: Claude and ChatGPT identify themselves with an
      // HTTPS URL as their client_id, and we fetch that document (preferred in MCP
      // 2026-07-28). Dynamic Client Registration stays off.
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
    ],
  } satisfies BetterAuthOptions;
}

// Builds the auth server for one Worker environment, with the hooks that give every
// new user a personal company and make it their active company when they sign in.
export function createAuth(env: AuthEnv) {
  const base = authOptions(env.AUTH_DB, env.BETTER_AUTH_URL, env.BETTER_AUTH_SECRET);
  const auth = betterAuth({
    ...base,
    databaseHooks: {
      session: {
        create: {
          // Every new session starts in the user's oldest company. A user who has no
          // company yet (their first sign-in) gets a personal one, with them as admin.
          // This runs here rather than after the user is created, because Better Auth
          // creates the first session before "user created" hooks have finished.
          before: async (session) => {
            const firstCompany = () =>
              env.AUTH_DB.prepare(`SELECT organizationId FROM member WHERE userId = ? ORDER BY createdAt LIMIT 1`)
                .bind(session.userId)
                .first<{ organizationId: string }>();

            let row = await firstCompany();
            if (!row) {
              const user = await env.AUTH_DB.prepare(`SELECT name, email FROM "user" WHERE id = ?`)
                .bind(session.userId)
                .first<{ name: string; email: string }>();
              await auth.api.createOrganization({
                body: {
                  name: `${user?.name || user?.email || "My"}'s company`,
                  slug: `personal-${session.userId.toLowerCase()}`,
                  userId: session.userId,
                },
              });
              row = await firstCompany();
            }
            return { data: { ...session, activeOrganizationId: row?.organizationId ?? null } };
          },
        },
      },
    },
  });
  return auth;
}

export type Auth = ReturnType<typeof createAuth>;
