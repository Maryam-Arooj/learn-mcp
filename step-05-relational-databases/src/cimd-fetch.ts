// How the auth server fetches a client's Client ID Metadata Document (CIMD).
//
// When Claude or ChatGPT connects, its client_id is an HTTPS URL, for example
// https://chatgpt.com/oauth/client.json. Better Auth's cimd() plugin fetches that
// document to learn the client's name and redirect URIs. The plugin asks the
// application for the fetch function, because the safety rules depend on the runtime.
//
// On Cloudflare Workers:
// - Outbound fetch() runs on Cloudflare's network, which cannot reach private
//   addresses (10.x, 192.168.x, 127.x and so on), so a document can't make the
//   Worker call into a private network.
// - We still refuse anything that is not plain HTTPS to a public host name:
//   no IP literals, no localhost, no credentials in the URL.
// - We never follow redirects. redirect: "manual" hands the 3xx response back,
//   and the cimd() plugin rejects it. 304 Not Modified is not a redirect: the
//   plugin uses it to revalidate a cached document, so it passes through.
import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function isPublicHttpsUrl(url: URL): boolean {
  if (url.protocol !== "https:") return false;
  if (url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) return false;
  // IPv4 literal (1.2.3.4) or IPv6 literal ([::1]): refuse, a real client uses a host name.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":") || host.startsWith("[")) return false;
  // A public host name has at least one dot.
  return host.includes(".");
}

export const fetchClientMetadataResource: ClientMetadataResourceFetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (!isPublicHttpsUrl(url)) {
    throw new Error(`Refusing to fetch client metadata from ${url.origin}: only public HTTPS host names are allowed.`);
  }
  const response = await fetch(url, { ...init, redirect: "manual" });
  if (REDIRECT_STATUSES.has(response.status)) {
    // Hand the redirect back unread; the cimd() plugin treats it as a failure.
    return new Response(null, { status: response.status, headers: response.headers });
  }
  return response;
};

// Exported for tests.
export { isPublicHttpsUrl, REDIRECT_STATUSES };
