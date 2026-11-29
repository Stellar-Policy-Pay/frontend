// Node.js 22.12+. Set SPP_AGENT_API_KEY to the workspace's vault key.
// Usage: node pay-and-wait.mjs payment.json
// Resume: node pay-and-wait.mjs --status 0x...
// Exit 0 = settled with a Stellar hash, 1 = error or terminal nonsettlement,
// 2 = unconfirmed outcome. Recover using the same ID or saved file.

import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";

const idPattern = /^0x[0-9a-f]{64}$/;
const hashPattern = /^[0-9a-f]{64}$/;
const pendingStatuses = new Set(["queued", "evaluating", "awaiting_finality", "approved", "executing"]);
const outcomes = new Map([
  ["rejected", "The review rejected this request. Read the explanation in the vault workspace."],
  ["needs_information", "Read the requested evidence in the workspace. Use a fresh key for a revised request."],
  ["expired", "Check the request and policy expiry in the workspace."],
  ["failed", "Check the payment and any returned transaction hash before submitting another request."],
]);
const key = process.env.SPP_AGENT_API_KEY || "";
const paymentsPath = "/api/v1/payments";
const requestTimeoutMs = 15_000;
const pollIntervalMs = 5_000;
const pollWindowMs = 5 * 60_000;

function redact(value) {
  return key ? value.replaceAll(key, "[redacted]") : value;
}

function appOrigin() {
  const url = URL.parse(process.env.SPP_BASE_URL || "https://stellar-policy-pay.vercel.app");
  const loopback = url?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!url || (url.protocol !== "https:" && !loopback) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    throw new Error("Set SPP_BASE_URL to the app's HTTPS origin or a local HTTP loopback origin.");
  }
  return url.origin;
}

async function savedRequest(path) {
  const body = await readFile(path).catch(() => { throw new Error("Could not read the saved payment file."); });
  let payload;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    throw new Error("Use a valid UTF-8 JSON payment file.");
  }
  if (typeof payload?.idempotencyKey !== "string" || !payload.idempotencyKey.trim()) {
    throw new Error("Save a stable idempotencyKey in the payment file before submitting.");
  }
  return body;
}

function retryDelay(header) {
  if (!header) return pollIntervalMs;
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isNaN(delay) ? pollIntervalMs : Math.max(1000, delay);
}

async function request(url, { body, timeoutMs = requestTimeoutMs } = {}) {
  const headers = { accept: "application/json", authorization: "Bearer " + key };
  if (body !== undefined) headers["content-type"] = "application/json";
  let response;
  try {
    response = await fetch(url, {
      method: body === undefined ? "GET" : "POST",
      headers,
      body,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { error: "Connection to the payment API failed or timed out.", uncertain: true };
  }

  const payload = await response.json().catch(() => null);
  const delayMs = retryDelay(response.headers.get("retry-after"));
  if (!response.ok) {
    const code = typeof payload?.error?.code === "string" ? " " + payload.error.code : "";
    const message = typeof payload?.error?.message === "string" ? " · " + payload.error.message : "";
    return {
      error: "HTTP " + response.status + code + message,
      uncertain: response.status === 408 || response.status === 429 || response.status >= 500,
      delayMs,
    };
  }
  const data = payload?.data;
  if (response.status !== (body === undefined ? 200 : 202) || payload?.success !== true ||
      typeof data?.id !== "string" || !idPattern.test(data.id) || typeof data.status !== "string") {
    return { error: "The API returned an unexpected payment response.", uncertain: true, delayMs };
  }
  return { payment: data, delayMs };
}

function printPayment(payment) {
  if (payment) console.log(redact(JSON.stringify(payment, null, 2)));
}

function reportOutcome(payment) {
  printPayment(payment);
  if (payment.status === "settled" && typeof payment.transactionHash === "string" && hashPattern.test(payment.transactionHash)) {
    return 0;
  }
  const message = outcomes.get(payment.status);
  if (message) {
    console.error(message);
    return 1;
  }
  console.error("The outcome needs verification. Check the transaction in the workspace before creating another payment.");
  return 2;
}

async function watch(origin, id, payment) {
  const deadline = Date.now() + pollWindowMs;
  while (Date.now() < deadline) {
    if (payment && !pendingStatuses.has(payment.status)) return reportOutcome(payment);
    const remainingMs = Math.max(1, deadline - Date.now());
    const result = await request(origin + paymentsPath + "/" + id, { timeoutMs: Math.min(requestTimeoutMs, remainingMs) });
    if (result.payment?.id === id) {
      payment = result.payment;
      if (!pendingStatuses.has(payment.status)) return reportOutcome(payment);
    } else if (result.payment || (result.error && !result.uncertain)) {
      console.error(redact(result.error || "The response belongs to a different payment ID."));
      console.error("Resume the same request with --status " + id);
      return result.payment ? 2 : 1;
    } else if (result.error) {
      console.error(redact(result.error));
    }
    const waitMs = Math.min(result.delayMs ?? pollIntervalMs, deadline - Date.now());
    if (waitMs > 0) await sleep(waitMs);
  }
  printPayment(payment);
  console.error("The local polling window ended. Resume with --status " + id);
  return 2;
}

async function main(args) {
  const resume = args[0] === "--status";
  if (resume ? args.length !== 2 || !idPattern.test(args[1]) : args.length !== 1 || args[0].startsWith("--")) {
    throw new Error("Usage: node pay-and-wait.mjs payment.json or node pay-and-wait.mjs --status 0x...");
  }
  if (!/^spp_[A-Za-z0-9_-]{43}$/.test(key)) {
    throw new Error("Set SPP_AGENT_API_KEY to your vault's agent key.");
  }
  const origin = appOrigin();
  if (resume) return watch(origin, args[1]);

  const result = await request(origin + paymentsPath, { body: await savedRequest(args[0]) });
  if (result.error) {
    console.error(redact(result.error));
    if (result.uncertain) {
      console.error("Retry the same saved file with its original idempotencyKey to recover the request ID.");
    }
    return result.uncertain ? 2 : 1;
  }
  console.error("Payment request " + result.payment.id);
  return watch(origin, result.payment.id, result.payment);
}

process.exitCode = await main(process.argv.slice(2)).catch((error) => {
  console.error(redact(error instanceof Error ? error.message : "The payment example could not run."));
  return 1;
});
