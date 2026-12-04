import { ArrowDown, ArrowRight, Database, Fingerprint, ShieldCheck, Terminal, Wallet } from "lucide-react";
import { organization } from "../../lib/testnet-evidence";

const outcomes = [
  ["queued", "Pending", "The request is saved and waiting for the worker. Keep polling the same ID."],
  ["evaluating", "Pending", "The worker is preparing or registering the review on GenLayer. Keep polling."],
  ["awaiting_finality", "Pending", "The review was submitted to GenLayer. Wait for the finalized verdict."],
  ["approved", "Pending", "GenLayer approved the request. The worker still needs to prepare the Stellar payout."],
  ["executing", "Pending", "The worker recorded a Stellar transaction hash and is submitting or checking the transaction."],
  ["settled", "Terminal", "The worker verified the vault event and matching USDC transfer. Record transactionHash as the receipt."],
  ["needs_information", "Terminal", "Read the owner’s review explanation. Submit revised evidence under a new key if the purchase is still needed."],
  ["rejected", "Terminal", "Review the verdict and the current policy with the owner before making a new request."],
  ["expired", "Terminal", "The request’s authorization window elapsed. Check the policy and current purchase intent before resubmitting."],
  ["failed", "Terminal", "Read the owner’s details and reconcile any recorded transaction hash before considering a replacement."],
  ["verification_failed", "Terminal", "Settlement could not be verified. Ask the owner to reconcile the transaction and check the ledger before considering a replacement."],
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
    <h3 id="incident-response">Respond to credential exposure</h3>
    <ul className="guide-list">
      <li><strong>Agent key exposed.</strong> Rotate the key in the workspace. That removes the old key’s API access, and already accepted requests can still be in flight. If a suspicious request was accepted, sign a pause or revocation, confirm it on Stellar, and reconcile any recorded transaction hash.</li>
      <li><strong>Executor key exposed.</strong> Pause or revoke every vault that trusts the signer and confirm the change on Stellar. Check ledger transfers directly, since the signer can authorize an eligible payout outside the API. An owner can withdraw remaining funds or rotate to a new executor. Before resuming, verify the replacement signer and reconcile the current policy and spend. <a href={organization + "/backend#credential-scope-and-incident-response"}>Operator recovery guide</a></li>
    </ul>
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
    <p>The authorization window lasts up to one hour and is capped by the vault’s policy expiry. An already submitted Stellar transaction can still need reconciliation. Use the payment status to decide whether to keep polling or record the outcome.</p>
    <div className="guide-table">
      <table>
        <caption>Statuses returned by the payment API</caption>
        <thead><tr><th scope="col">Status</th><th scope="col">Stage</th><th scope="col">Next action</th></tr></thead>
        <tbody>{outcomes.map(([status, stage, action]) => <tr key={status}><th scope="row"><code>{status}</code></th><td>{stage}</td><td>{action}</td></tr>)}</tbody>
      </table>
    </div>
    <ul className="guide-list">
      <li>Once you have an ID, resume with its GET endpoint. If a submission timed out or returned HTTP 503 before you saved the ID, retry the saved JSON and key to recover the existing record.</li>
      <li>For HTTP 409 with <code>IDEMPOTENCY_CONFLICT</code>, restore the original payload and key. Reserve a new key for a distinct purchase or for a revised request after the reviewer asks for evidence.</li>
      <li>For HTTP 429, wait for <code>Retry-After</code>. Keep a polling deadline in the client and persist the request ID so a later run can continue.</li>
    </ul>
  </section>;
}
