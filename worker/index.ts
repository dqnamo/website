// Sends PostHog's requests through the site's own domain. This only runs for
// /ingest/*: everything else is served straight from the static export.
const API_HOST = "us.i.posthog.com";
const ASSET_HOST = "us-assets.i.posthog.com";

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/ingest/")) {
      return new Response("Not found", { status: 404 });
    }

    const path = url.pathname.slice("/ingest".length);
    const isAsset = path.startsWith("/static/") || path.startsWith("/array/");
    const host = isAsset ? ASSET_HOST : API_HOST;

    const headers = new Headers(request.headers);
    // The site's cookies are none of PostHog's business.
    headers.delete("cookie");
    // PostHog works out the visitor's country from this address.
    const visitorIp = request.headers.get("cf-connecting-ip");
    if (visitorIp) headers.set("x-forwarded-for", visitorIp);

    return fetch(`https://${host}${path}${url.search}`, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
    });
  },
};
