import { afterEach, expect, it, vi } from "vitest";
import { ApiError, messageFrom, ownerApi } from "../src/lib/api";
import { GET, POST } from "../src/app/api/[...path]/route";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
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

it.each(["192.0.2.4", "2001:db8::4"])("passes a trusted Vercel client address %s to the backend", async (ip) => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("BACKEND_URL", "https://backend.example");
  const proxyCredential = ["local", "test", "credential", "for", "proxy", "only", "123456"].join("-");
  vi.stubEnv("BACKEND_PROXY_TOKEN", proxyCredential);
  const fetch = vi.fn().mockResolvedValue(Response.json({ success: true, data: {} }, { headers: { "x-spp-proxy-token": proxyCredential } }));
  vi.stubGlobal("fetch", fetch);
  const result = await GET(new Request("https://workspace.example/api/config", {
    headers: { "x-vercel-forwarded-for": ip },
  }), { params: Promise.resolve({ path: ["config"] }) });

  const forwarded = new Headers(fetch.mock.calls[0][1].headers);
  expect(forwarded.get("x-spp-client-ip")).toBe(ip);
  expect(forwarded.get("x-spp-proxy-token")).toBe(proxyCredential);
  expect(result.headers.get("x-spp-proxy-token")).toBeNull();
});

it.each([
  ["1", "", "local-test-token-for-proxy-only-123456"],
  ["1", "192.0.2.4, 192.0.2.5", "local-test-token-for-proxy-only-123456"],
  ["1", "192.0.2.4:80", "local-test-token-for-proxy-only-123456"],
  ["1", "fe80::1%eth0", "local-test-token-for-proxy-only-123456"],
  ["1", "192.0.2.4", ""],
  ["1", "192.0.2.4", "not a proxy token"],
  ["", "192.0.2.4", "local-test-token-for-proxy-only-123456"],
  ["1", "192.0.2.4", "local-test-token-for-proxy-only-123456", "http://127.0.0.1:4000"],
])("omits proxy identity for incomplete or invalid deployment inputs (%s, %s)", async (vercel, ip, token, backendUrl?: string) => {
  vi.stubEnv("VERCEL", vercel);
  vi.stubEnv("BACKEND_URL", backendUrl ?? "https://backend.example");
  vi.stubEnv("BACKEND_PROXY_TOKEN", token);
  const fetch = vi.fn().mockResolvedValue(Response.json({ success: true, data: {} }));
  vi.stubGlobal("fetch", fetch);
  await GET(new Request("https://workspace.example/api/config", {
    headers: {
      ...(ip ? { "x-vercel-forwarded-for": ip } : {}),
      "x-spp-client-ip": "192.0.2.8", "x-spp-proxy-token": "fixture-browser-header",
    },
  }), { params: Promise.resolve({ path: ["config"] }) });

  const forwarded = new Headers(fetch.mock.calls[0][1].headers);
  expect(forwarded.get("x-spp-client-ip")).toBeNull();
  expect(forwarded.get("x-spp-proxy-token")).toBeNull();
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

it("forwards payment headers only for the x402 merchant route", async () => {
  const fetch = vi.fn().mockImplementation(async () => new Response(null, { status: 402, headers: {
    "Payment-Required": "quote-xdr", "Payment-Response": "receipt",
  } }));
  vi.stubGlobal("fetch", fetch);
  const merchant = await GET(new Request("http://localhost:3000/api/demo/x402/data", {
    headers: { "Payment-Signature": "payment-payload" },
  }), { params: Promise.resolve({ path: ["demo", "x402", "data"] }) });
  expect(merchant.status).toBe(402);
  expect(merchant.headers.get("Payment-Required")).toBe("quote-xdr");
  expect(merchant.headers.get("Payment-Response")).toBe("receipt");
  expect(new Headers(fetch.mock.calls[0][1].headers).get("Payment-Signature")).toBe("payment-payload");

  const config = await GET(new Request("http://localhost:3000/api/config", {
    headers: { "Payment-Signature": "payment-payload" },
  }), { params: Promise.resolve({ path: ["config"] }) });
  expect(config.headers.get("Payment-Required")).toBeNull();
  expect(new Headers(fetch.mock.calls[1][1].headers).get("Payment-Signature")).toBeNull();
});

it("quotes and tracks only a transfer scoped to the chosen vault, using the saved idempotency key", async () => {
  const vault = "one vault";
  const id = "transfer/only";
  const input = { direction: "deposit", sourceAddress: "buyer", domain: 6, amount: "2.5", idempotencyKey: "same-quote-after-timeout" } as const;
  const sourceHash = `0x${"0a".repeat(32)}`;
  const pending = { id, vaultId: vault, direction: input.direction, status: "awaiting_attestation", sourceTransactionHash: sourceHash };
  const envelope = (data: unknown) => Response.json({ success: true, data });
  const fetch = vi.fn()
    .mockResolvedValueOnce(envelope({ routes: [{ domain: 6, label: "Base Sepolia", depositEnabled: true }] }))
    .mockResolvedValueOnce(envelope({ id, status: "awaiting_signature" }))
    .mockResolvedValueOnce(envelope(pending))
    .mockResolvedValueOnce(envelope([pending]))
    .mockResolvedValueOnce(envelope(pending));
  vi.stubGlobal("fetch", fetch);
  const signal = new AbortController().signal;
  await expect(ownerApi.bridgeRoutes(signal)).resolves.toMatchObject({ routes: [{ domain: 6, depositEnabled: true }] });
  await expect(ownerApi.prepareBridge(vault, input)).resolves.toMatchObject({ id, status: "awaiting_signature" });
  await expect(ownerApi.submitBridge(vault, id, sourceHash)).resolves.toEqual(pending);
  await expect(ownerApi.bridgeTransfers(vault, signal)).resolves.toEqual([pending]);
  await expect(ownerApi.bridgeTransfer(vault, id, signal)).resolves.toEqual(pending);
  expect(fetch.mock.calls.map(([path, req]) => [path, req.body && JSON.parse(req.body)])).toEqual([
    ["/api/owner/bridge/routes", undefined],
    ["/api/owner/agents/one%20vault/bridge-transfers", input],
    ["/api/owner/agents/one%20vault/bridge-transfers/transfer%2Fonly/submit", { sourceTransactionHash: sourceHash }],
    ["/api/owner/agents/one%20vault/bridge-transfers", undefined],
    ["/api/owner/agents/one%20vault/bridge-transfers/transfer%2Fonly", undefined],
  ]);
});

it("sends the correct owner or pairing request data and preserves C-account authorization for confirmation", async () => {
  const calls: Array<[string, string | undefined, unknown]> = [];
  vi.stubGlobal("fetch", vi.fn((path: string, req: RequestInit) => {
    calls.push([path, req.method, req.body && JSON.parse(String(req.body))]);
    return Promise.resolve(Response.json({ success: true, data: { status: "confirmed" } }));
  }));
  const policy = { mandate: "Allowed forecasts", perPayment: "1", daily: "3", weekly: "5", lifetime: "20", recipients: ["recipient"], validUntil: "2099-01-01T00:00:00Z" };
  const action = { type: "configure", ...policy } as const;
  const signed = { id: "setup", signedAuthEntry: "owner-only-auth-entry" };
  await ownerApi.challenge("classic");
  await ownerApi.verify("classic", "challenge", "signature");
  await ownerApi.create({ name: "Forecast agent", ...policy });
  await ownerApi.action("VAULT", action);
  await ownerApi.confirm(signed);
  await ownerApi.credentials("VAULT");
  await ownerApi.vaults();
  await ownerApi.detail("VAULT");
  await ownerApi.pairTelegram("one-time-code");
  await ownerApi.unlinkTelegram();
  await ownerApi.logout();
  expect(calls).toEqual([
    ["/api/auth/challenge", "POST", { address: "classic" }],
    ["/api/auth/verify", "POST", { address: "classic", challengeId: "challenge", signature: "signature" }],
    ["/api/owner/setup", "POST", { name: "Forecast agent", ...policy }],
    ["/api/owner/agents/VAULT/actions", "POST", action],
    ["/api/owner/confirm", "POST", signed],
    ["/api/owner/agents/VAULT/credentials", "POST", undefined],
    ["/api/owner/agents", undefined, undefined],
    ["/api/owner/agents/VAULT", undefined, undefined],
    ["/api/owner/telegram/pair", "POST", { code: "one-time-code" }],
    ["/api/owner/telegram/unlink", "POST", {}],
    ["/api/auth/logout", "POST", undefined],
  ]);
});

it("sends the displayed owner for workspace setup and Telegram linking through the proxy", async () => {
  const address = "GBYBJXVCEQL5DYT5DNFFBUPBDE7EQLUCXZY47H75PZPK5SRYVETD73ZB";
  const policy = { name: "Forecast agent", mandate: "Allowed forecasts", perPayment: "1", weekly: "5", lifetime: "20", recipients: [address], validUntil: "2099-01-01T00:00:00Z" };
  const requests = vi.fn().mockImplementation((path: string, init: RequestInit) => POST(
    new Request(`http://localhost:3000${path}`, init), { params: Promise.resolve({ path: path.slice(5).split("/") }) },
  ));
  const upstream = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ success: true, data: {} })));
  vi.stubGlobal("fetch", vi.fn((path: string | URL, init: RequestInit) => typeof path === "string" ? requests(path, init) : upstream(path, init)));

  await ownerApi.create(policy, address);
  await ownerApi.pairTelegram("fixture-chat-code", address);
  await ownerApi.unlinkTelegram(address);
  await ownerApi.unlinkTelegram();

  const expectedOwners = [address, address, address, null];
  expect(requests.mock.calls.map(([, init]) => new Headers(init.headers).get("x-spp-expected-owner"))).toEqual(expectedOwners);
  expect(upstream.mock.calls.map(([, init]) => new Headers(init.headers).get("x-spp-expected-owner"))).toEqual(expectedOwners);
});

it("distinguishes cancelled, offline, and timed-out requests without leaking transport errors", async () => {
  const failure = new Error("transport detail");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));
  await expect(ownerApi.config()).rejects.toMatchObject({ status: 503, code: "NETWORK_ERROR" });
  await expect(ownerApi.config(AbortSignal.abort())).rejects.toBe(failure);
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
  await expect(ownerApi.config()).rejects.toMatchObject({ status: 504, code: "TIMEOUT" });
  expect(messageFrom(failure)).toBe("transport detail");
  expect(messageFrom("private text")).toBe("Something went wrong. Try again.");
});
