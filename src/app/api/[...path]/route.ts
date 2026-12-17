import { isIP } from "node:net";

type Context = { params: Promise<{ path: string[] }> };

const requestHeaders = ["authorization", "content-length", "content-type", "cookie", "origin", "sec-fetch-site", "x-spp-expected-owner"];

export const maxDuration = 60;
export const dynamic = "force-dynamic";

function failure(status: number, code: string, message: string) {
  return Response.json({ success: false, error: { code, message } }, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

async function proxy(request: Request, context: Context) {
  const { path } = await context.params;
  if (path.some((segment) => !/^[A-Za-z0-9_.-]+$/.test(segment) || [".", ".."].includes(segment))) {
    return failure(404, "NOT_FOUND", "This endpoint does not exist.");
  }
  const merchant = path.join("/") === "demo/x402/data";
  const headers = new Headers();
  for (const name of merchant ? [...requestHeaders, "payment-signature"] : requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  try {
    const upstream = new URL(`/api/${path.join("/")}`, process.env.BACKEND_URL ?? "http://127.0.0.1:4000");
    upstream.search = new URL(request.url).search;
    const proxyToken = process.env.BACKEND_PROXY_TOKEN;
    const clientIp = request.headers.get("x-vercel-forwarded-for");
    if (process.env.VERCEL === "1" && upstream.protocol === "https:" && proxyToken && /^[A-Za-z0-9_-]{32,128}$/.test(proxyToken) &&
        clientIp && !clientIp.includes("%") && isIP(clientIp)) {
      headers.set("x-spp-client-ip", clientIp);
      headers.set("x-spp-proxy-token", proxyToken);
    }
    const init: RequestInit & { duplex: "half" } = {
      method: request.method,
      headers,
      body: request.method === "POST" ? request.body : undefined,
      duplex: "half",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]),
    };
    const response = await fetch(upstream, init);
    const forwarded = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    const responseHeaders = ["content-type", "retry-after", "www-authenticate", "x-request-id"];
    if (merchant) responseHeaders.push("payment-required", "payment-response");
    for (const name of responseHeaders) {
      const value = response.headers.get(name);
      if (value !== null) forwarded.set(name, value);
    }
    for (const cookie of response.headers.getSetCookie()) forwarded.append("set-cookie", cookie);
    return new Response(response.body, { status: response.status, headers: forwarded });
  } catch {
    return failure(503, "BACKEND_UNAVAILABLE", "The workspace server is temporarily unavailable. Try again.");
  }
}

export const GET = proxy;
export const POST = proxy;
