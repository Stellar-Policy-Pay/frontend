import { afterEach, expect, it, vi } from "vitest";
import { ApiError, ownerApi } from "../src/lib/api";
import { GET, POST } from "../src/app/api/[...path]/route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("retries confirmation with the identical signed envelope and exposes backend failures", async () => {
  const signed = { id: "op-1", signedXdr: "same-signed-envelope" };
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ success: true, data: { status: "pending" } }))
    .mockResolvedValueOnce(Response.json({ success: true, data: { status: "confirmed", vaultId: "vault1" } }))
    .mockResolvedValueOnce(Response.json({ success: false, error: { code: "NO_SESSION", message: "Connect your wallet." } }, { status: 401 }));
  vi.stubGlobal("fetch", fetch);

  await expect(ownerApi.confirm(signed)).resolves.toEqual({ status: "pending" });
  await expect(ownerApi.confirm(signed)).resolves.toEqual({ status: "confirmed", vaultId: "vault1" });
  expect(fetch.mock.calls.slice(0, 2)).toEqual([1, 2].map(() => ["/api/owner/confirm", expect.objectContaining({ method: "POST", body: JSON.stringify(signed) })]));
  await expect(ownerApi.session()).rejects.toMatchObject({ name: "ApiError", status: 401, code: "NO_SESSION" });
});

it("reports a malformed upstream response without echoing the upstream payload", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>private debug output</html>", { status: 502 })));
  await expect(ownerApi.config()).rejects.toThrow(ApiError);
  await expect(ownerApi.config()).rejects.toThrow("The workspace server could not complete this request.");
});

it("proxies authenticator data while preserving the actual origin and HttpOnly response cookie", async () => {
  vi.stubEnv("BACKEND_URL", "http://127.0.0.1:4000");
  const cookie = "spp_session=local-test-session; Path=/; HttpOnly; SameSite=Strict";
  const fetch = vi.fn().mockResolvedValue(Response.json({ success: true, data: { address: "owner" } }, { headers: { "Set-Cookie": cookie } }));
  vi.stubGlobal("fetch", fetch);
  const res = await POST(new Request("http://localhost:3000/api/auth/verify", {
    method: "POST",
    body: "{\"signature\":\"fixture\"}",
    headers: { Origin: "http://localhost:3000", Cookie: "another_session=value", "Content-Type": "application/json" },
  }), { params: Promise.resolve({ path: ["auth", "verify"] }) });

  expect(res.headers.get("set-cookie")).toBe(cookie);
  expect(res.headers.get("cache-control")).toBe("no-store");
  const [url, init] = fetch.mock.calls[0] as [URL, RequestInit];
  expect(url.href).toBe("http://127.0.0.1:4000/api/auth/verify");
  expect(new Headers(init.headers).get("origin")).toBe("http://localhost:3000");
  expect(new Headers(init.headers).get("cookie")).toBe("another_session=value");
  expect(await new Response(init.body).text()).toBe("{\"signature\":\"fixture\"}");
});

it("rejects path traversal and reports an unreachable backend", async () => {
  const input = new Request("http://localhost:3000/api/config");
  const fetch = vi.fn().mockRejectedValue(new Error("private infrastructure detail"));
  vi.stubGlobal("fetch", fetch);

  await expect(GET(input, { params: Promise.resolve({ path: ["owner", "..", "config"] }) })).resolves.toMatchObject({ status: 404 });
  expect(fetch).not.toHaveBeenCalled();
  const response = await GET(input, { params: Promise.resolve({ path: ["config"] }) });
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ success: false, error: { code: "BACKEND_UNAVAILABLE" } });
});
