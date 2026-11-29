import Link from "next/link";
import { evidence, organization } from "../../lib/testnet-evidence";
import { CodeExample } from "./code-example";

const submitPayment = String.raw`SPP_BASE_URL=https://stellar-policy-pay.vercel.app
# Set SPP_AGENT_API_KEY privately and SPP_RECIPIENT to an allowed address.
jq -n --arg recipient "$SPP_RECIPIENT" '{
  recipient: $recipient,
  amount: "0.01",
  service: "Public filings data API",
  purpose: "Retrieve public company facts for the research project",
  evidence: "Public source: https://www.sec.gov/search-filings/edgar-application-programming-interfaces",
  idempotencyKey: "company-facts-order-001"
}' > payment.json

curl --fail-with-body -sS "$SPP_BASE_URL/api/v1/payments" \
  -H "Authorization: Bearer $SPP_AGENT_API_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @payment.json`;

const readPayment = String.raw`# Set SPP_PAYMENT_ID to data.id from the submission response.
curl --fail-with-body -sS "$SPP_BASE_URL/api/v1/payments/$SPP_PAYMENT_ID" \
  -H "Authorization: Bearer $SPP_AGENT_API_KEY"`;

const mcpConfig = `{
  "mcpServers": {
    "stellar-policy-pay": {
      "command": "node",
      "args": ["/absolute/path/to/backend/dist/mcp/server.js"],
      "env": {
        "AGENTPAY_BASE_URL": "https://stellar-policy-pay.vercel.app",
        "AGENTPAY_API_KEY": "<vault key>"
      }
    }
  }
}`;

const paymentFields = [
  ["recipient", "Required. A Stellar G account or Soroban C address in the vault’s allowlist."],
  ["amount", "Required. A positive USDC decimal string with at most seven fractional digits. For example, 0.01 USDC is 100,000 base units."],
  ["service", "Required. Name the vendor or service, up to 2,000 characters."],
  ["purpose", "Required. Explain what the agent is buying and how it serves the mandate, up to 2,000 characters."],
  ["evidence", "Optional. Support the purchase with a public source URL or redacted reference, up to 10,000 characters. The assembled review request is limited to 12,000 UTF-8 bytes."],
  ["idempotencyKey", "Required. A stable identifier for this purchase, 1–128 characters. Keep it with the saved JSON."],
];

export function Quickstart() {
  return <section className="guide-section" id="quickstart" aria-labelledby="quickstart-title">
    <h2 id="quickstart-title">Create and fund a vault</h2>
    <p>Use a Varial or Freighter wallet set to Stellar Testnet. The hosted app uses faucet-issued Circle Testnet USDC and reviews purchase intent on GenLayer StudioNet.</p>
    <ol className="guide-steps">
      <li><strong>Fund the wallet.</strong> Get Testnet XLM for network fees. Add the Circle Testnet USDC trustline to your Stellar account and to any Stellar G account you plan to pay. Use issuer <code>{evidence.issuer}</code>. <a href="https://lab.stellar.org/account/fund">Get test XLM</a> · <a href="https://faucet.circle.com/">Get test USDC</a></li>
      <li><strong>Create a policy.</strong> Open the workspace, connect the wallet, and sign the sign-in challenge. Choose <b>Create your first vault</b>. Enter the written mandate, recipient addresses, limits, and a future expiry. Sign the Stellar creation transaction. <Link href="/workspace">Open workspace</Link></li>
      <li><strong>Deposit and issue a key.</strong> Select <b>Fund vault</b> and sign the deposit. Once the balance updates, choose <b>Issue or rotate key</b>. Save the key when shown and pass it to your agent as a secret. Issuing a replacement invalidates the previous key.</li>
      <li><strong>Submit a payment and check the receipt.</strong> Send a request through REST or MCP. Open the vault’s payment history to read the GenLayer explanation and follow the Stellar link for a settled request. <a href="#rest">REST example</a> · <a href="#mcp">MCP setup</a></li>
    </ol>
    <div className="guide-note">
      <strong>Write the policy for a specific purchase.</strong>
      <p>For example, allow purchases of public company filings for a research agent and require the data source in the request. Set an actual recipient, a 0.05 USDC per-payment limit, a 0.10 USDC weekly limit, and a 0.20 USDC lifetime limit. Soroban requires per-payment ≤ weekly ≤ lifetime.</p>
    </div>
  </section>;
}

export function AgentIntegration() {
  return <>
    <section className="guide-section" id="rest" aria-labelledby="rest-title">
      <h2 id="rest-title">REST API</h2>
      <p>Use <code>https://stellar-policy-pay.vercel.app</code> as the hosted base URL. Authenticate agent endpoints with <code>Authorization: Bearer &lt;vault key&gt;</code>. The key authorizes requests and reads for a single vault.</p>
      <div className="guide-table">
        <table>
          <caption>Agent endpoints</caption>
          <thead><tr><th scope="col">Method</th><th scope="col">Path</th><th scope="col">Response</th></tr></thead>
          <tbody>
            <tr><td>POST</td><td><code>/api/v1/payments</code></td><td>202 with the request ID and current status.</td></tr>
            <tr><td>GET</td><td><code>/api/v1/payments/:id</code></td><td>200 with the request status and available verdict and transaction fields.</td></tr>
            <tr><td>GET</td><td><code>/api/v1/payments</code></td><td>200 with retained requests for that vault, newest first.</td></tr>
            <tr><td>GET</td><td><code>/api/config</code></td><td>Public network, USDC issuer and contract, and executor address.</td></tr>
          </tbody>
        </table>
      </div>
      <p>Run these examples in Bash with <code>curl</code> and <code>jq</code>. Set the vault key and intended recipient in your environment, then adapt the service, purpose, evidence, and key to your purchase.</p>
      <CodeExample title="Submit a payment" text={submitPayment} />
      <p>Save the original JSON and key. Copy <code>data.id</code> from the response into <code>SPP_PAYMENT_ID</code>, then poll the same ID.</p>
      <CodeExample title="Read payment status" text={readPayment} />
      <p>Successful responses include <code>success: true</code> and <code>data</code>. Errors include <code>success: false</code> and <code>error.code</code> and <code>error.message</code>. The owner can see the review explanation in the workspace. <a href="#lifecycle">See statuses and retry handling</a></p>
      <div className="guide-table">
        <table>
          <caption>Payment request fields</caption>
          <thead><tr><th scope="col">Field</th><th scope="col">How to use it</th></tr></thead>
          <tbody>{paymentFields.map(([field, description]) => <tr key={field}><th scope="row"><code>{field}</code></th><td>{description}</td></tr>)}</tbody>
        </table>
      </div>
    </section>

    <section className="guide-section" id="mcp" aria-labelledby="mcp-title">
      <h2 id="mcp-title">Connect an MCP client</h2>
      <p>Clone the backend, run <code>npm ci</code> and <code>npm run build</code>, and launch the compiled stdio server from your MCP host. Replace the example path and supply the vault key through your host’s private configuration. <a href={organization + "/backend#rest-and-mcp"}>Backend integration</a></p>
      <CodeExample title="MCP host configuration" text={mcpConfig} />
      <dl className="guide-definitions">
        <dt><code>agentpay_request_payment</code></dt><dd>Uses the same submission fields, amount format, and idempotency rules as REST. Returns the request ID.</dd>
        <dt><code>agentpay_payment_status</code></dt><dd>Looks up one existing request by its <code>id</code>.</dd>
        <dt><code>agentpay_payment_history</code></dt><dd>Reads recent vault requests. Set <code>limit</code> from 1 to 100. The default is 20.</dd>
      </dl>
    </section>
  </>;
}
