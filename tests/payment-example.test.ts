import { spawn } from "node:child_process";
import { mkdtemp, open, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

const script = fileURLToPath(new URL("../public/examples/pay-and-wait.mjs", import.meta.url));
const origin = "https://stellar-policy-pay.vercel.app";
const id = "0x" + "1".repeat(64);
const transactionHash = "2".repeat(64);
const testKey = "spp_" + "a".repeat(43);
const requestBody = '{\n  "amount": "0.01", "idempotencyKey": "purchase-001"\n}\n';

type ExpectedCall = {
  path: string;
  method?: "GET" | "POST";
  requestBody?: string;
  status?: number;
  response: unknown;
};

async function runExample(args: string[], calls: ExpectedCall[]) {
  const directory = await mkdtemp(join(tmpdir(), "stellar-payment-example-"));
  try {
    const bodyPath = join(directory, "payment.json");
    await writeFile(bodyPath, requestBody);
    const preload = `
      import { strict as assert } from "node:assert";
      const calls = ${JSON.stringify(calls)};
      let index = 0;
      globalThis.fetch = async (url, init) => {
        const expected = calls[index++];
        assert.ok(expected, "Unexpected extra API invocation");
        assert.equal(String(url), ${JSON.stringify(origin)} + expected.path);
        assert.equal(init?.method ?? "GET", expected.method ?? "GET");
        assert.equal(new Headers(init?.headers).get("authorization"), "Bearer " + process.env.SPP_AGENT_API_KEY);
        assert.equal(init?.body?.toString(), expected.requestBody);
        if (expected.method === "POST") assert.equal(new Headers(init?.headers).get("content-type"), "application/json");
        return Response.json(expected.response, { status: expected.status ?? 200 });
      };
      process.on("exit", () => assert.equal(index, calls.length, "Expected API calls were skipped"));
    `;
    const fixture = "data:text/javascript," + encodeURIComponent(preload);
    const stdoutPath = join(directory, "stdout");
    const stderrPath = join(directory, "stderr");
    const stdout = await open(stdoutPath, "w");
    const stderr = await open(stderrPath, "w");
    let code: number | string;
    try {
      code = await new Promise<number | string>((resolve, reject) => {
        const child = spawn(process.execPath, ["--import", fixture, script, ...args.map((arg) => arg === "payment.json" ? bodyPath : arg)], {
          env: { ...process.env, SPP_AGENT_API_KEY: testKey, SPP_BASE_URL: "" },
          stdio: ["ignore", stdout.fd, stderr.fd],
          signal: AbortSignal.timeout(5_000),
        });
        child.once("error", reject);
        child.once("close", (code, signal) => resolve(code ?? signal ?? "process interrupted"));
      });
    } finally {
      await Promise.all([stdout.close(), stderr.close()]);
    }
    return { code, stdout: await readFile(stdoutPath, "utf8"), stderr: await readFile(stderrPath, "utf8") };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function payment(status: string, hash?: string) {
  return { success: true, data: { id, status, transactionHash: hash } };
}

it("sends the exact saved request once and returns a settled receipt", async () => {
  const result = await runExample(["payment.json"], [
    { path: "/api/v1/payments", method: "POST", requestBody, status: 202, response: payment("queued") },
    { path: "/api/v1/payments/" + id, response: payment("settled", transactionHash) },
  ]);

  expect(result.code, result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ id, status: "settled", transactionHash });
});

it("resumes by ID and reports a receipt that still needs verification", async () => {
  const result = await runExample(["--status", id], [
    { path: "/api/v1/payments/" + id, response: payment("verification_failed", transactionHash) },
  ]);

  expect(result.code, result.stderr).toBe(2);
  expect(JSON.parse(result.stdout)).toMatchObject({ id, status: "verification_failed", transactionHash });
  expect(result.stderr).toContain("Check the transaction");
});

it("tells the caller to recover a 503 using the same file without resubmitting", async () => {
  const result = await runExample(["payment.json"], [
    {
      path: "/api/v1/payments", method: "POST", requestBody, status: 503,
      response: { success: false, error: { code: "UPSTREAM_UNAVAILABLE" } },
    },
  ]);

  expect(result.code, result.stderr).toBe(2);
  expect(result.stderr).toContain("same saved file with its original idempotencyKey");
});
