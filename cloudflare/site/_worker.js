// An optional second front door for Vuoro on Cloudflare's free plan (Cloudflare Pages).
// Phones talk only to Cloudflare; this file passes each request on to the Vuoro server and sends the answer
// back. There is no copy of the app or of any data here, so updating the server updates this address too.
//
// PROXY_KEY is a secret shared with the server (~/vuoro/vuoro.env). It proves that the phone's address below
// comes from here, so wrong codes lock only the phone that typed them (see the server's vuoro.pb.js).
const SERVER = "https://your-vuoro-address.example";
// Only what the app uses. PocketBase's admin screen and admin API stay on the server's own address.
const API = /^\/api\/(vuoro\/[\w-]+|collections\/(users|shifts|punches|transfers)\/[\w\/-]+)$/;

const problem = (status, message) => new Response(JSON.stringify({ status, message }), {
  status, headers: { "content-type": "application/json", "cache-control": "no-store" },
});

export default {
  async fetch(request, env) {
    if (!env.PROXY_KEY) return problem(500, "Vuoro is not set up on this address yet.");
    const url = new URL(request.url);
    let path;
    try { path = decodeURIComponent(url.pathname); } catch { return problem(404, "Not found."); }
    if (path.startsWith("/_") || (path.startsWith("/api") && !API.test(path))) return problem(404, "Not found.");

    const headers = new Headers(request.headers);
    // The app and the server look like one site from here, so the server's cross-site check doesn't apply.
    for (const h of ["origin", "host", "x-forwarded-for", "x-real-ip"]) headers.delete(h);
    headers.set("x-vuoro-ip", request.headers.get("cf-connecting-ip") || "");
    headers.set("x-vuoro-key", env.PROXY_KEY);
    try {
      const res = await fetch((env.ORIGIN || SERVER) + url.pathname + url.search, {
        method: request.method,
        headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
        redirect: "manual",
      });
      // 520 and up is Cloudflare saying it couldn't reach the server; the app retries on 502.
      if (res.status >= 520) return problem(502, "The Vuoro server didn't answer.");
      return new Response(res.body, res);
    } catch {
      return problem(502, "The Vuoro server didn't answer.");
    }
  },
};
