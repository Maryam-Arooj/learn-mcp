// The two pages a person sees while connecting the server in Claude or ChatGPT:
//   /login    sign in or create an account (email and password)
//   /consent  approve the app that asked for access
//
// Both pages are plain HTML with a few lines of script. The script calls Better Auth's
// own endpoints under /api/auth and passes along the signed query ("oauth_query") that
// the authorization server put in the page URL, so Better Auth can carry on with the
// OAuth flow and send the browser back to Claude or ChatGPT.

const STYLE = `
  :root { color-scheme: light dark; font-family: system-ui, sans-serif; }
  body { max-width: 26rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5; }
  h1 { font-size: 1.4rem; margin-bottom: .25rem; }
  p.lead { margin-top: 0; opacity: .75; }
  label { display: block; margin-top: .8rem; font-weight: 600; }
  input { width: 100%; box-sizing: border-box; padding: .55rem; font-size: 1rem; margin-top: .25rem; }
  button { margin-top: 1.1rem; padding: .6rem 1.1rem; font-size: 1rem; cursor: pointer; }
  .row { display: flex; gap: .6rem; }
  .muted { opacity: .7; font-size: .9rem; }
  #error { color: #c0392b; margin-top: 1rem; min-height: 1.2rem; }
  ul { padding-left: 1.2rem; }
`;

// Rebuilds the signed OAuth query from the page URL, the same way Better Auth's
// browser client does: only "sig" and the parameters the signature covers.
const SIGNED_QUERY_SCRIPT = `
  function signedOAuthQuery() {
    const params = new URLSearchParams(location.search);
    if (!params.has("sig")) return undefined;
    const names = new Set(params.getAll("ba_param"));
    if (names.size === 0) return undefined;
    const signed = new URLSearchParams();
    for (const [key, value] of params) {
      if (key === "sig" || key === "ba_param" || names.has(key)) signed.append(key, value);
    }
    return signed.toString();
  }
  async function postJson(path, body) {
    const res = await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ ...body, oauth_query: signedOAuthQuery() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || data.error_description || data.error || "Something went wrong (" + res.status + ").");
    return data;
  }
  function follow(data, fallback) {
    const url = data && (data.url || data.redirectURI || data.redirect_uri);
    if (url) location.href = url; else if (fallback) fallback();
  }
  function showError(e) { document.getElementById("error").textContent = e.message || String(e); }
`;

function page(title: string, body: string, script: string): Response {
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title><style>${STYLE}</style></head>
<body>${body}<p id="error" role="alert"></p>
<script>${SIGNED_QUERY_SCRIPT}${script}</script></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      // The page may not be framed by another site (clickjacking), and only our own
      // inline script runs on it.
      "x-frame-options": "DENY",
      "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });
}

export function loginPage(): Response {
  return page(
    "Sign in to Stockroom sales",
    `<h1>Stockroom sales</h1>
<p class="lead">Sign in to connect your sales data. New here? Fill in your name too and choose "Create account".</p>
<form id="form">
  <label for="name">Name <span class="muted">(only for a new account)</span></label>
  <input id="name" name="name" autocomplete="name">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email" required>
  <label for="password">Password <span class="muted">(at least 8 characters)</span></label>
  <input id="password" name="password" type="password" autocomplete="current-password" minlength="8" required>
  <div class="row">
    <button type="submit" data-action="sign-in">Sign in</button>
    <button type="submit" data-action="sign-up">Create account</button>
  </div>
</form>`,
    `
  document.getElementById("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    showError("");
    const action = event.submitter && event.submitter.dataset.action;
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const name = document.getElementById("name").value.trim() || email.split("@")[0];
    try {
      const data = action === "sign-up"
        ? await postJson("/api/auth/sign-up/email", { name, email, password })
        : await postJson("/api/auth/sign-in/email", { email, password });
      follow(data, () => { document.querySelector(".lead").textContent = "You are signed in. You can close this tab."; });
    } catch (e) { showError(e); }
  });
`,
  );
}

export function consentPage(): Response {
  return page(
    "Allow access to your sales data?",
    `<h1>Allow access?</h1>
<p class="lead"><strong id="client">An app</strong> wants to use your Stockroom sales.</p>
<p>It will be able to:</p>
<ul id="scopes"></ul>
<p class="muted">You can disconnect it at any time from the app's connector settings.</p>
<div class="row">
  <button id="allow">Allow</button>
  <button id="deny">Deny</button>
</div>`,
    `
  const params = new URLSearchParams(location.search);
  const clientId = params.get("client_id") || "";
  try { document.getElementById("client").textContent = new URL(clientId).hostname; }
  catch { document.getElementById("client").textContent = clientId || "An app"; }
  const labels = {
    openid: "Know who you are",
    profile: "See your name",
    email: "See your email address",
    offline_access: "Stay connected without asking you to sign in again",
  };
  const list = document.getElementById("scopes");
  for (const scope of (params.get("scope") || "").split(" ").filter(Boolean)) {
    const li = document.createElement("li");
    li.textContent = labels[scope] || scope;
    list.appendChild(li);
  }
  if (!list.children.length) { const li = document.createElement("li"); li.textContent = "Read your sales data"; list.appendChild(li); }
  async function decide(accept) {
    showError("");
    try { follow(await postJson("/api/auth/oauth2/consent", { accept })); }
    catch (e) { showError(e); }
  }
  document.getElementById("allow").addEventListener("click", () => decide(true));
  document.getElementById("deny").addEventListener("click", () => decide(false));
`,
  );
}
