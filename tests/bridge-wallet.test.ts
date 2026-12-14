import { afterEach, expect, it, vi } from "vitest";
import { connectEvmWallet, sendEvmDeposit, verifyEvmDeposit } from "../src/lib/bridge-wallet";
import { approvalHash, chain, depositHash, owner, route, transfer } from "./fixtures/evm-deposit";

function provider(options: { sponsored?: boolean; rejects?: boolean; interruptStatus?: boolean; interruptBurn?: boolean; rejectBurn?: boolean; approvalPending?: boolean } = {}) {
  const entries = new Map<string, string>();
  const request = vi.fn(async ({ method, params }: { method: string; params?: unknown[] }): Promise<unknown> => {
    if (method === "eth_accounts" || method === "eth_requestAccounts") return [owner];
    if (method === "eth_chainId") return chain;
    if (method === "wallet_getCapabilities") return options.sponsored
      ? { [chain]: { atomic: { status: "supported" }, paymasterService: { supported: true } } } : {};
    if (method === "wallet_sendCalls") {
      if (options.rejects) throw new Error("Wallet rejected the bundle.");
      return { id: "wallet-bundle" };
    }
    if (method === "wallet_getCallsStatus") {
      if (options.interruptStatus && request.mock.calls.filter(([input]) => input.method === method).length === 1) throw new Error("Wallet status request interrupted.");
      return { chainId: chain, status: 200, receipts: [{ status: "0x1", transactionHash: depositHash }] };
    }
    if (method === "eth_estimateGas") return "0x5208";
    if (method === "eth_gasPrice") return "0x3b9aca00";
    if (method === "eth_getTransactionReceipt") {
      if (options.approvalPending && request.mock.calls.filter(([input]) => input.method === method).length === 1) return null;
      return { status: "0x1" };
    }
    if (method === "eth_sendTransaction") {
      const to = (params?.[0] as { to: string } | undefined)?.to;
      if (to === route.usdc) return approvalHash;
      const burns = request.mock.calls.filter(([input]) => input.method === method && (input.params?.[0] as { to: string } | undefined)?.to === route.tokenMessenger);
      if (options.interruptBurn) throw new Error("Wallet response interrupted.");
      if (options.rejectBurn && burns.length === 1) throw Object.assign(new Error("User rejected the transfer."), { code: 4001 });
      return depositHash;
    }
    throw new Error("Unexpected wallet call");
  });
  vi.stubGlobal("window", { ethereum: { request }, setTimeout, localStorage: {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  } });
  return request;
}

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("asks a compatible EVM wallet for a sponsored atomic approval and burn", async () => {
  vi.stubEnv("NEXT_PUBLIC_SPP_CCTP_PAYMASTERS", JSON.stringify({ 6: "https://sponsor.example/base" }));
  const request = provider({ sponsored: true });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).resolves.toBe(depositHash);
  expect(request).toHaveBeenCalledWith({ method: "wallet_sendCalls", params: [expect.objectContaining({
    chainId: chain, atomicRequired: true, from: owner,
    capabilities: { paymasterService: { url: "https://sponsor.example/base" } },
  })] });
  expect(request.mock.calls.some(([input]) => input.method === "eth_sendTransaction")).toBe(false);
});

it("shows estimated fees before an ordinary wallet sends each transaction", async () => {
  const request = provider();
  const messages: string[] = [];
  await expect(sendEvmDeposit(transfer, route, message => messages.push(message))).resolves.toBe(depositHash);
  expect(messages).toContain("Approve USDC in your wallet. Estimated gas fee 0.000021 native tokens.");
  expect(messages).toContain("Confirm the CCTP transfer in your wallet. Estimated gas fee 0.000021 native tokens.");
  expect(request.mock.calls.filter(([input]) => input.method === "eth_sendTransaction")).toHaveLength(2);
});

it("does not sign an ordinary burn if the sponsored request failed", async () => {
  vi.stubEnv("NEXT_PUBLIC_SPP_CCTP_PAYMASTERS", JSON.stringify({ 6: "https://sponsor.example/base" }));
  const request = provider({ sponsored: true, rejects: true });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toThrow("Wallet rejected");
  expect(request.mock.calls.some(([input]) => input.method === "eth_sendTransaction")).toBe(false);
  expect(() => verifyEvmDeposit({ ...transfer, quote: { ...transfer.quote, netAmountUnits: "1249999" } }, route, owner)).toThrow();
});

it("checks the saved wallet bundle after an interrupted sponsored status request", async () => {
  vi.stubEnv("NEXT_PUBLIC_SPP_CCTP_PAYMASTERS", JSON.stringify({ 6: "https://sponsor.example/base" }));
  const request = provider({ sponsored: true, interruptStatus: true });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toThrow("Wallet status request interrupted");
  await expect(sendEvmDeposit(transfer, route, vi.fn())).resolves.toBe(depositHash);
  expect(request.mock.calls.filter(([input]) => input.method === "wallet_sendCalls")).toHaveLength(1);
  expect(request.mock.calls.filter(([input]) => input.method === "wallet_getCallsStatus").map(([input]) => input.params)).toEqual([["wallet-bundle"], ["wallet-bundle"]]);
});

it("prevents a second burn when an ordinary wallet loses its broadcast response", async () => {
  const request = provider({ interruptBurn: true });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toThrow("Wallet response interrupted");
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toThrow("Check your source wallet");
  expect(request.mock.calls.filter(([input]) => input.method === "eth_sendTransaction")).toHaveLength(2);
});

it("allows a new attempt after the wallet explicitly rejects the burn", async () => {
  const request = provider({ rejectBurn: true });
  await expect(connectEvmWallet()).resolves.toBe(owner);
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toMatchObject({ code: 4001 });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).resolves.toBe(depositHash);
  expect(request.mock.calls.filter(([input]) => input.method === "eth_sendTransaction")).toHaveLength(4);
});

it("waits for the approval receipt before asking the wallet to burn", async () => {
  vi.useFakeTimers();
  const request = provider({ approvalPending: true });
  const pending = expect(sendEvmDeposit(transfer, route, vi.fn())).resolves.toBe(depositHash);
  await vi.advanceTimersByTimeAsync(0);
  expect(request.mock.calls.filter(([input]) => input.method === "eth_sendTransaction")).toHaveLength(1);
  await vi.runAllTimersAsync();
  await pending;
  expect(request.mock.calls.filter(([input]) => input.method === "eth_getTransactionReceipt")).toHaveLength(2);
});

it("leaves wallet signing to the tab that already holds the transfer lock", async () => {
  const request = provider();
  const lock = vi.fn((_name: string, _options: object, callback: (value: null) => unknown) => callback(null));
  vi.stubGlobal("window", { ...window, navigator: { locks: { request: lock } } });
  await expect(sendEvmDeposit(transfer, route, vi.fn())).rejects.toThrow("the other tab");
  expect(request).not.toHaveBeenCalled();
  expect(lock).toHaveBeenCalledWith(`stellar-policy-pay:cctp:${transfer.id}`, { ifAvailable: true }, expect.any(Function));
});
