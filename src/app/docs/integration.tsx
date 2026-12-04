import { evidence } from "../../lib/testnet-evidence";
import { CodeExample } from "./code-example";

const checkKey = String.raw`export SPP_BASE_URL=https://stellar-policy-pay.vercel.app
read -r -s -p 'Vault API key: ' SPP_AGENT_API_KEY
printf '\n'
export SPP_AGENT_API_KEY

curl --fail-with-body -sS "$SPP_BASE_URL/api/v1/payments" \
  -H "Authorization: Bearer $SPP_AGENT_API_KEY" | jq .`;

const prepareRequest = String.raw`read -r -p 'Allowed Stellar recipient: ' SPP_RECIPIENT
read -r -p 'Unique purchase reference: ' SPP_ORDER_ID

(
  set -o noclobber
  jq -n --arg recipient "$SPP_RECIPIENT" --arg orderId "$SPP_ORDER_ID" '{
    recipient: $recipient,
    amount: "0.01",
    service: "Public company filings data",
    purpose: "Retrieve public company facts for the research project",
    evidence: "Public source: https://www.sec.gov/search-filings/edgar-application-programming-interfaces",
    idempotencyKey: $orderId
  }' > payment.json
)`;

const submitPayment = String.raw`curl --fail-with-body -sS "$SPP_BASE_URL/api/v1/payments" \
  -H "Authorization: Bearer $SPP_AGENT_API_KEY" \
  -H "Content-Type: application/json" \
  --data-binary @payment.json \
  --dump-header submission.headers --output submission.json \
  --write-out 'HTTP %{http_code}\n'
jq . submission.json`;

const readPayment = String.raw`SPP_PAYMENT_ID=$(jq -er 'select(.success == true) | .data.id' submission.json) &&
curl --fail-with-body -sS "$SPP_BASE_URL/api/v1/payments/$SPP_PAYMENT_ID" \
  -H "Authorization: Bearer $SPP_AGENT_API_KEY" \
  --dump-header status.headers --output status.json \
  --write-out 'HTTP %{http_code}\n'
jq . status.json`;

const verifyPayment = String.raw`tx=$(jq -er '.data | select(.status == "settled") | .transactionHash
  | strings | select(test("^[0-9a-f]{64}$"))' status.json) &&
curl --fail-with-body -sS "https://horizon-testnet.stellar.org/transactions/$tx/operations" \
  | jq '._embedded.records[]
    | select(.transaction_successful)
    | .asset_balance_changes[]
    | select(.asset_code == "USDC" and .type == "transfer")
    | {asset_issuer, from, to, amount}'`;

const payment = {
  id: evidence.request,
  vaultId: evidence.vault,
  treasuryId: evidence.vault,
  agentId: evidence.vault,
  recipient: evidence.recipient,
  amount: "0.01",
  amountUnits: "100000",
  service: "SEC EDGAR public company data API",
  purpose: "Retrieve public company facts for the research project",
  policyVersion: 1,
  createdAt: "2026-11-28T23:35:27.260Z",
  expiresAt: "2026-11-29T00:35:27.000Z",
};

const example = (data: object) => JSON.stringify({ success: true, data }, null, 2);

export function AgentIntegration() {
  return <>
    <section className="guide-section" id="rest" aria-labelledby="rest-title">
      <h2 id="rest-title">REST API</h2>
      <p>Use Bash with <code>curl</code> and <code>jq</code>, or send the same method, headers, and JSON from your own client. The hosted base URL is <code>https://stellar-policy-pay.vercel.app</code>. Ask the vault owner for its API key, the exact permitted recipient, and the spending rules for your purchase.</p>

      <h3>1. Check access to the vault</h3>
      <p>The bearer key has an <code>spp_</code> prefix and is scoped to one vault. Keep it in a private environment variable or your secret store. This example prompts for it with terminal echo disabled. A new vault returns <code>{'{ "success": true, "data": [] }'}</code>.</p>
      <CodeExample title="Check your vault key" text={checkKey} />

      <h3>2. Save the exact request</h3>
      <p>Use the recipient you added to the policy and a unique purchase reference, such as <code>filings-order-0001</code>. The sample matches the policy in the wallet walkthrough. Adapt the amount, service, purpose, and evidence to your purchase. Use a separate file or directory for each purchase and keep that file for recovery. <a href="#quickstart">Example vault policy</a></p>
      <CodeExample title="Create payment.json" text={prepareRequest} />

      <h3>3. Submit the saved request</h3>
      <p>HTTP <code>202 Accepted</code> returns the payment record. Save <code>data.id</code> to look it up. A new request usually starts at <code>queued</code>. A repeated submission can return a later status for the same ID.</p>
      <CodeExample title="Submit a payment" text={submitPayment} />
      <CodeExample title="HTTP 202 response example" text={example({ ...payment, status: "queued" })} />
      <div className="guide-note">
        <strong>Keep the same file after a timeout.</strong>
        <p>When submission times out or returns HTTP 503, it may already be saved. Run the submission command again with the same <code>payment.json</code> and idempotency key to recover its ID. <a href="#lifecycle">Recovery instructions</a></p>
      </div>
    </section>

    <section className="guide-section" id="result" aria-labelledby="result-title">
      <h2 id="result-title">Read the result</h2>
      <p>Use the returned <code>data.id</code> in <code>GET /api/v1/payments/&lt;id&gt;</code> with the same vault key. Repeat the lookup about every five seconds while it is pending. On HTTP 429, wait for the number of seconds in <code>Retry-After</code>. This example reads the ID from <code>submission.json</code>.</p>
      <CodeExample title="Read payment status" text={readPayment} />
      <p>Continue polling for <code>queued</code>, <code>evaluating</code>, <code>awaiting_finality</code>, <code>approved</code>, and <code>executing</code>. Count the payout as complete at <code>settled</code> with its Stellar transaction hash. In the workspace, open the same vault’s <b>Payment history</b> and use the receipt link to inspect the transfer. <a href="#lifecycle">All statuses and next actions</a></p>
      <CodeExample title="Settled response example" text={example({ ...payment, status: "settled", decision: "approved", genlayerHash: evidence.review, transactionHash: evidence.payout })} />
      <h3>Verify the returned transaction</h3>
      <p>Read the transaction’s successful operations. Compare the Circle issuer, the vault that sent the transfer, the recipient, and the amount with the API result. Keep the original request ID and the Stellar hash in your purchase record. The example above uses the hosted Testnet payout’s references. <a href="#verification">Full proof with both chain references</a></p>
      <CodeExample title="Verify your payment on Horizon" text={verifyPayment} />
    </section>
  </>;
}
