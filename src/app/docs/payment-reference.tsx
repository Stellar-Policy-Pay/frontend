import { CodeExample } from "./code-example";

const endpoints = [
  ["GET", "/api/config", "Public", "200", "Network, passphrase, Stellar RPC URL, USDC issuer and contract, and executor address."],
  ["POST", "/api/v1/payments", "Vault key", "202", "Submit JSON or recover an existing request with its saved payload and key."],
  ["GET", "/api/v1/payments", "Vault key", "200", "One array of retained requests for the vault, newest first."],
  ["GET", "/api/v1/payments/{id}", "Vault key", "200", "One payment record. Use a lowercase 0x-prefixed, 32-byte hex ID."],
];

const requestFields = [
  ["recipient", "Required. A valid Stellar G account or Soroban C address in the vault’s allowlist. A Stellar G account needs the Circle Testnet USDC trustline."],
  ["amount", 'Required. A positive decimal string with up to seven fractional digits, such as "0.01". Use decimal notation.'],
  ["service", "Required. Name the service or purchase category, up to 2,000 characters after trimming."],
  ["purpose", "Required. State what the purchase accomplishes under the mandate, up to 2,000 characters after trimming."],
  ["evidence", "Optional text, up to 10,000 characters. Give the reviewer a public source or redacted reference that supports the request. The assembled request must fit within 12,000 UTF-8 bytes."],
  ["idempotencyKey", "Required. A stable purchase reference, 1 to 128 characters after trimming. Put it in the JSON body and save it with the payload."],
];

const responseFields = [
  ["id", "Payment request ID used for status lookups. It starts with 0x followed by 64 lowercase hex digits."],
  ["vaultId, treasuryId, agentId", "Three fields identifying the same Soroban vault address."],
  ["recipient, service, purpose", "The payment destination and the submitted purchase description."],
  ["amount, amountUnits", 'USDC as a decimal string and as an integer base-unit string. For example, "0.01" and "100000" represent the same amount.'],
  ["policyVersion", "The vault policy version bound to the payment when it was accepted."],
  ["status", "The current stage or terminal outcome. Use settled as the success condition."],
  ["decision", "Optional GenLayer verdict. It can be approved, rejected, or needs_information."],
  ["genlayerHash", "Optional GenLayer transaction hash. It can appear while the verdict is pending."],
  ["transactionHash", "Optional Stellar transaction hash of 64 lowercase hex digits. It can appear before Stellar confirms the transfer."],
  ["createdAt, expiresAt", "ISO 8601 timestamps. The authorization window is capped by the earlier of the policy expiry or one hour after submission."],
];

const errors = [
  ["400", "INVALID_JSON · INVALID_INPUT · INVALID_AMOUNT · REQUEST_TOO_LARGE", "Correct the JSON, fields, or amount. Shorten the purchase context if it exceeds the review size limit."],
  ["401", "INVALID_API_KEY", "Check the Bearer header and use a current key from the intended vault. The previous key stops working after rotation."],
  ["404", "PAYMENT_NOT_FOUND", "Check the request ID, its vault key, and your saved record. The lookup also returns 404 for another vault’s payment."],
  ["409", "IDEMPOTENCY_CONFLICT", "The key already belongs to a request with different inputs. Recover that request using its original JSON."],
  ["409", "RECIPIENT_DENIED · PAYMENT_LIMIT · WEEKLY_BUDGET · LIFETIME_BUDGET · INSUFFICIENT_FUNDS", "Ask the owner to check the recipient, caps, or balance. Pending requests can reserve capacity."],
  ["409", "VAULT_INACTIVE · POLICY_EXPIRED · POLICY_CHANGED · VAULT_MISMATCH · EXECUTOR_CHANGED", "Ask the owner to inspect the vault, current policy, and executor configuration."],
  ["413 · 415", "BODY_TOO_LARGE · JSON_REQUIRED", "Send an application/json body within the HTTP size limit of 144,000 bytes."],
  ["429", "RATE_LIMITED", "Wait the number of seconds in Retry-After. The vault limit is 120 API calls per minute across submissions and reads."],
  ["503", "Temporarily unavailable", "If the payment ID is known, retry its status lookup. If submission outcome is unknown, resend the original file with the same idempotency key."],
];

const errorExample = JSON.stringify({
  success: false,
  error: {
    code: "RECIPIENT_DENIED",
    message: "The recipient is outside the mandate allowlist.",
  },
}, null, 2);

export function PaymentReference() {
  return <section className="guide-section" id="http-reference" aria-labelledby="http-reference-title">
    <h2 id="http-reference-title">API fields and errors</h2>
    <p>Send <code>Authorization: Bearer &lt;vault key&gt;</code> on agent endpoints and <code>Content-Type: application/json</code> when submitting. Successful responses use <code>{'{ "success": true, "data": ... }'}</code>. <a href="/openapi.json">OpenAPI JSON</a></p>
    <div className="guide-table">
      <table>
        <caption>Routes</caption>
        <thead><tr><th scope="col">Method</th><th scope="col">Path</th><th scope="col">Access</th><th scope="col">Success</th></tr></thead>
        <tbody>{endpoints.map(([method, path, access, code, result]) => <tr key={method + path}>
          <td>{method}</td><th scope="row"><code>{path}</code></th><td>{access}</td><td><code>{code}</code> · {result}</td>
        </tr>)}</tbody>
      </table>
    </div>

    <div className="guide-table">
      <table>
        <caption>Submission JSON</caption>
        <thead><tr><th scope="col">Field</th><th scope="col">Value</th></tr></thead>
        <tbody>{requestFields.map(([field, value]) => <tr key={field}><th scope="row"><code>{field}</code></th><td>{value}</td></tr>)}</tbody>
      </table>
    </div>
    <p>The request schema rejects unknown fields. The review sends the mandate, service, purpose, and evidence to GenLayer StudioNet. Use purchase context that can be shared with the reviewer.</p>

    <div className="guide-table">
      <table>
        <caption>Payment records returned by POST, GET by ID, and GET list</caption>
        <thead><tr><th scope="col">Field</th><th scope="col">Meaning</th></tr></thead>
        <tbody>{responseFields.map(([field, meaning]) => <tr key={field}><th scope="row"><code>{field}</code></th><td>{meaning}</td></tr>)}</tbody>
      </table>
    </div>
    <p>Agents receive the structured decision. The wallet owner can read its explanation in <b>Payment history</b>. Keep your own receipt records. Resolved requests become eligible for pruning 90 days after creation.</p>

    <h3>Handle HTTP errors</h3>
    <p>Application errors return <code>success: false</code> and an <code>error</code> object. Use <code>error.code</code> to decide what to do. A GenLayer rejection is a payment status returned by a successful lookup. An input or policy error can stop a request before review. If a submission times out or returns HTTP 503, recover by looking up the existing ID or retrying the original payload and idempotency key. <a href="#lifecycle">Recovery by payment status</a></p>
    <CodeExample title="HTTP 409 error example" text={errorExample} />
    <div className="guide-table">
      <table>
        <caption>Client recovery by HTTP status</caption>
        <thead><tr><th scope="col">HTTP</th><th scope="col">Code or condition</th><th scope="col">Next action</th></tr></thead>
        <tbody>{errors.map(([status, code, guidance]) => <tr key={status + code}>
          <th scope="row"><code>{status}</code></th><td><code>{code}</code></td><td>{guidance}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
