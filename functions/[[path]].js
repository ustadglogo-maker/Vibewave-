const API_ORIGIN = "https://vibewave-api-staging.chatza.workers.dev";
const TRUSTED_STAGING_ORIGIN = "https://vibewave-staging.pages.dev";

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const isApiRequest =
    url.pathname === "/health" ||
    url.pathname.startsWith("/api/") ||
    url.pathname.startsWith("/media/");

  if (!isApiRequest) return context.next();

  const target = new URL(url.pathname + url.search, API_ORIGIN);
  const headers = new Headers(request.headers);
  // The Pages Function is the trusted server-side bridge. The browser talks
  // only to its own origin, so the API does not need browser CORS preflight.
  headers.set("Origin", TRUSTED_STAGING_ORIGIN);

  const init = {
    method: request.method,
    headers,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  const upstream = await fetch(new Request(target, init));
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
}
