import { ArrowDown, ArrowRight, Database, Fingerprint, ShieldCheck, Terminal, Wallet } from "lucide-react";
import { organization } from "../../lib/testnet-evidence";

const outcomes = [
  ["queued · evaluating · awaiting_finality", "Keep polling. The worker is registering or reviewing the request on StudioNet."],
  ["approved · executing", "GenLayer approved the request. Keep polling the same ID while Stellar settlement is prepared or checked. A hash can appear during execution."],
  ["settled", "The worker verified the payout event and matching USDC transfer. Reconcile using transactionHash."],
  ["needs_information", "Supply the missing evidence in a new request with a fresh idempotency key."],
  ["rejected · expired", "Check the policy, verdict, and expiry before preparing a new purchase."],
  ["failed · verification_failed", "Inspect the transaction hash, if available, and reconcile the outcome before retrying a purchase."],
];

const ownerRoutes = [
  ["POST /api/auth/challenge", "Send the wallet address. The response contains the one-use challenge ID and message."],
  ["POST /api/auth/verify", "Send the address, challenge ID, and base64 SEP-53 signature to establish the cookie session."],
  ["GET /api/auth/session", "Read the wallet address for the current session."],
  ["POST /api/auth/logout", "End the current wallet session and clear its cookie."],
  ["GET /api/owner/agents", "List vaults owned by the connected wallet."],
  ["GET /api/owner/agents/:id", "Read a vault’s Stellar balance, limits, and payment details."],
  ["POST /api/owner/setup", "Request the prepared XDR and operation ID for creating a vault."],
  ["POST /api/owner/agents/:id/actions", "Prepare a funding, withdrawal, configuration, pause, revocation, or executor rotation transaction."],
  ["POST /api/owner/confirm", "Submit the operation ID and signedXdr. Reuse the same signed envelope if its result is pending."],
  ["POST /api/owner/agents/:id/credentials", "Issue a new vault key. The response contains the key and replaces the prior credential."],
];

export function Architecture() {
  return <section className="guide-section" id="architecture" aria-labelledby="architecture-title">
    <h2 id="architecture-title">How requests become payments</h2>
    <figure className="guide-diagram">
      <div className="guide-diagram-pair">
        <div><Wallet aria-hidden="true" /><strong>Owner wallet</strong><span>Signs a session challenge and vault operations</span></div>
        <div><Terminal aria-hidden="true" /><strong>Agent</strong><span>Uses a vault key over REST or MCP</span></div>
      </div>
      <ArrowDown className="guide-diagram-arrow" aria-hidden="true" />
      <div className="guide-diagram-center"><Database aria-hidden="true" /><strong>Next.js proxy → API and MongoDB</strong><span>Authenticate, reserve capacity, store the request, and wake reconciliation</span></div>
      <ArrowDown className="guide-diagram-arrow" aria-hidden="true" />
      <div className="guide-diagram-pair guide-diagram-chain">
        <div><Fingerprint aria-hidden="true" /><strong>GenLayer StudioNet</strong><span>Finalize a verdict bound to the exact request and policy</span></div>
        <ArrowRight className="guide-diagram-arrow" aria-hidden="true" />
        <div><ShieldCheck aria-hidden="true" /><strong>Stellar Soroban</strong><span>Enforce spending caps, transfer USDC, and emit a receipt</span></div>
      </div>
      <figcaption>The worker reads finalized GenLayer approval, then its Stellar executor signs the payout. The worker confirms the Stellar transaction and its events before the API reports settlement.</figcaption>
    </figure>
    <p>The wallet holds the owner’s signing key. The app sends the prepared XDR to the wallet and forwards the signed envelope to the API. For agent requests, the API checks the latest vault snapshot and reserves capacity for outstanding payments in MongoDB. A hosted Vercel Queues worker persists signed transactions before sending them so retries can reconcile the same transaction. <a href={organization + "/backend#architecture-and-controls"}>Backend architecture and source</a></p>
    <p>The executor verifies that GenLayer finalized an approval for the exact request hash, mandate hash, and current policy version. Soroban independently enforces the executor signature, current version, allowed recipient, expiry, caps, and replay marker. The system trusts the executor to act on the verified GenLayer verdict. Mandate and request context are sent to StudioNet. Share only the material needed for review. <a href={organization + "/contracts#architecture-and-authorization"}>Contract authorization model</a></p>
    <h3>Owner HTTP interface</h3>
    <p>The Next.js proxy preserves the request origin and session cookie. Owner and authentication write requests must come from the configured frontend origin.</p>
    <div className="guide-table">
      <table>
        <caption>Wallet session and owner endpoints</caption>
        <thead><tr><th scope="col">Endpoint</th><th scope="col">Behavior</th></tr></thead>
        <tbody>{ownerRoutes.map(([endpoint, description]) => <tr key={endpoint}><th scope="row"><code>{endpoint}</code></th><td>{description}</td></tr>)}</tbody>
      </table>
    </div>
    <p>After an executor rotation, agent requests require a worker configured with the new executor’s signing key. A signer mismatch returns <code>EXECUTOR_CHANGED</code>. <a href={organization + "/backend/blob/main/src/payments.ts"}>Executor and admission checks</a></p>
  </section>;
}

export function PaymentLifecycle() {
  return <section className="guide-section" id="lifecycle" aria-labelledby="lifecycle-title">
    <h2 id="lifecycle-title">Payment statuses and retries</h2>
    <ol className="guide-lifecycle" aria-label="Successful payment lifecycle">
      <li><strong>Request</strong><code>queued</code></li>
      <li><strong>Review</strong><code>awaiting_finality</code></li>
      <li><strong>Stellar payout</strong><code>approved → executing</code></li>
      <li><strong>Verified receipt</strong><code>settled</code></li>
    </ol>
    <p>A payment request expires after at most one hour, bounded by the vault’s policy expiry. There is a separate verdict and transaction status. A GenLayer approval can arrive before Stellar records a transfer.</p>
    <div className="guide-table">
      <table>
        <caption>Statuses returned by the payment API</caption>
        <thead><tr><th scope="col">Status</th><th scope="col">Next action</th></tr></thead>
        <tbody>{outcomes.map(([status, action]) => <tr key={status}><th scope="row"><code>{status}</code></th><td>{action}</td></tr>)}</tbody>
      </table>
    </div>
    <ul className="guide-list">
      <li>For an interrupted response or HTTP 503, retry the saved payload with the same key. The server returns the original request and its current result.</li>
      <li>For HTTP 409 with <code>IDEMPOTENCY_CONFLICT</code>, restore the original payload or use a new key for a genuinely different purchase. For HTTP 429, honor <code>Retry-After</code>.</li>
      <li>For policy or budget errors such as <code>RECIPIENT_DENIED</code> or <code>WEEKLY_BUDGET</code>, ask the owner to review the policy or available balance.</li>
    </ul>
  </section>;
}
