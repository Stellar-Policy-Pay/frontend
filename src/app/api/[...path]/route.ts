type Context = { params: Promise<{ path: string[] }> };

const requestHeaders = ["authorization", "content-length", "content-type", "cookie", "origin", "sec-fetch-site"];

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
  const headers = new Headers();
  for (const name of requestHeaders) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  try {
    const upstream = new URL(`/api/${path.join("/")}`, process.env.BACKEND_URL ?? "http://127.0.0.1:4000");
    upstream.search = new URL(request.url).search;
    const init: RequestInit & { duplex: "half" } = {
      method: request.method,
      headers,
      body: request.method === "POST" ? request.body : undefined,
      duplex: "half",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(28_000)]),
    };
    const response = await fetch(upstream, init);
    const forwarded = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    for (const name of ["content-type", "retry-after", "www-authenticate"]) {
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
