import { evidence, organization, stellarContract, stellarOperations, stellarTransaction } from "../../lib/testnet-evidence";
import { CodeExample } from "./code-example";

const verifyTransfer = String.raw`tx=${evidence.payout}
curl -fsS "https://horizon-testnet.stellar.org/transactions/$tx/operations" \
  | jq '._embedded.records[]
    | select(.transaction_successful)
    | .asset_balance_changes[]
    | select(.asset_code == "USDC" and .type == "transfer")
    | {asset_code, asset_issuer, from, to, amount}'`;

const releaseNotes = [
  ["contracts", "391bc14", "The preceding contract commit added a regression test that verifies a paid request remains blocked after its marker’s TTL expires."],
  ["backend", "bfe789e", "The preceding backend commit published the hosted payment proof. The hosted worker release added Vercel Queues, stored reconciliation, and a daily recovery trigger."],
  ["frontend", "f260c62", "The previous frontend release added the developer guide and navigation from the landing page and workspace."],
];

export function ContractReference() {
  return <section className="guide-section" id="contracts" aria-labelledby="contracts-title">
    <h2 id="contracts-title">Contract references</h2>
    <dl className="guide-reference">
      <div><dt>Circle Testnet USDC contract</dt><dd><a href={stellarContract(evidence.usdc)}><code>{evidence.usdc}</code></a></dd></div>
      <div><dt>Circle Testnet USDC issuer</dt><dd><code>{evidence.issuer}</code></dd></div>
      <div><dt>Vault WASM hash</dt><dd><code>{evidence.wasm}</code><a href={stellarTransaction(evidence.upload)}>WASM upload transaction</a></dd></div>
      <div><dt>GenLayer reviewer · StudioNet 61999</dt><dd><code>{evidence.reviewer}</code><a href={evidence.deployments}>Reviewer deployment receipt and finality</a></dd></div>
    </dl>
    <p>Each wallet-signed setup transaction instantiates a separate Soroban vault from the uploaded WASM. The owner can call <code>configure</code>, <code>pause</code>, <code>revoke</code>, <code>rotate_executor</code>, and <code>withdraw</code> at the contract interface. Funds arrive through a transfer to the vault address on the configured token contract. The executor calls <code>pay</code> for an eligible request. <a href={organization + "/contracts#integration-and-contract-interface"}>Arguments, authorization, and build commands</a></p>
    <p>Use <code>snapshot</code> to read policy version, limits, balance, and spending. Use <code>is_paid</code> to check the persistent request marker. Weekly limits use 604,800-second ledger timestamp buckets. Policy changes preserve total spend. <a href={organization + "/contracts/blob/main/stellar-vault/src/lib.rs"}>Soroban source</a></p>
  </section>;
}

export function Verification() {
  return <section className="guide-section" id="verification" aria-labelledby="verification-title">
    <h2 id="verification-title">Verify a payment on Stellar</h2>
    <p>In our recorded hosted run, the wallet setup created a vault on Stellar Testnet. The owner deposited <strong>0.08 USDC</strong>. After GenLayer finalized approval, the vault sent <strong>0.01 USDC</strong> to the allowed recipient in ledger <strong>{evidence.ledger}</strong> at {evidence.paidAt}. Circle issued the Testnet asset used in this check.</p>
    <dl className="guide-reference">
      <div><dt>Vault creation</dt><dd><a href={stellarTransaction(evidence.setup)}><code>{evidence.setup}</code></a></dd></div>
      <div><dt>Funding transaction</dt><dd><a href={stellarOperations(evidence.funding)}><code>{evidence.funding}</code></a></dd></div>
      <div><dt>From vault</dt><dd><a href={stellarContract(evidence.vault)}><code>{evidence.vault}</code></a></dd></div>
      <div><dt>To recipient</dt><dd><code>{evidence.recipient}</code></dd></div>
      <div><dt>Approved request ID</dt><dd><code>{evidence.request}</code></dd></div>
      <div><dt>Finalized GenLayer approval</dt><dd><code>{evidence.review}</code></dd></div>
      <div><dt>Stellar payout hash</dt><dd><a href={stellarTransaction(evidence.payout)}><code>{evidence.payout}</code></a></dd></div>
    </dl>
    <p>Check that <code>transaction_successful</code> is true. Under <code>asset_balance_changes</code>, verify the transfer has amount <code>0.0100000</code>, the Circle issuer listed above, and the expected vault and recipient. The backend additionally checks the vault’s <code>paid</code> event against the original request and GenLayer transaction. <a href={stellarOperations(evidence.payout)}>Horizon payout operation</a> · <a href={evidence.record}>Full hosted verification record</a></p>
    <CodeExample title="Inspect the Stellar transfer" text={verifyTransfer} />
    <p>For your own payment, use the hash returned with <code>settled</code> and compare the actual vault, recipient, and amount from your request. The recorded transfer above provides a comparison point for the expected evidence. <a href="#result">Read and verify your result</a></p>
    <p>The same run recorded <code>needs_information</code> for a request without enough support and <code>rejected</code> for an entertainment purchase. Repeating the exact approved request and key returned the same Stellar hash. <a href={organization + "/contracts#verified-payment-and-deployment"}>Contract evidence and chain identifiers</a></p>
  </section>;
}

export function SelfHosting() {
  return <section className="guide-section" id="deployment" aria-labelledby="deployment-title">
    <h2 id="deployment-title">Run the stack locally</h2>
    <p>Clone the three repositories into sibling directories. Use Node.js 22.20 or newer, MongoDB 8, Rust 1.91 or newer, and Stellar CLI 30 or newer.</p>
    <ol className="guide-steps">
      <li><strong>Build and upload the vault.</strong> Use the Rust workspace in <code>contracts</code> to build <code>stellar_vault.wasm</code>. Upload it with a funded Stellar Testnet CLI identity and save the WASM hash. <a href={organization + "/contracts#build-and-test"}>Vault build and upload commands</a></li>
      <li><strong>Set up the API and reviewer.</strong> Copy <code>backend/.env.example</code> to <code>backend/.env</code>. Configure a writable MongoDB collection, a dedicated Stellar executor, the uploaded WASM hash, and a funded StudioNet operator. Run <code>npm ci</code> from <code>backend</code>. Use the deployment script to create its reviewer contract, then set <code>SPP_GENLAYER_CONTRACT</code> and run <code>npm run build</code> and <code>npm start</code>. <a href={organization + "/backend#local-setup"}>Backend environment and reviewer deployment</a></li>
      <li><strong>Start the workspace.</strong> Copy <code>frontend/.env.example</code> to <code>frontend/.env.local</code>. Use <code>BACKEND_URL=http://127.0.0.1:4000</code> and keep the backend’s <code>SPP_APP_ORIGIN</code> equal to <code>http://localhost:3000</code>. Install dependencies and run <code>npm run dev</code> from <code>frontend</code>. <a href={organization + "/frontend#run-locally"}>Frontend setup and checks</a></li>
    </ol>
    <CodeExample title="Check the local API through the frontend" text="curl --fail-with-body -sS http://localhost:3000/api/config" />
    <p>For Vercel, point frontend <code>BACKEND_URL</code> to the deployed API, set backend <code>SPP_APP_ORIGIN</code> to the deployed frontend, and give the API project access to MongoDB and a secret for the daily recovery trigger. The Vercel worker consumes queue messages while the local worker polls MongoDB. <a href={organization + "/backend#deploy-to-vercel"}>Hosted runtime configuration</a></p>
  </section>;
}

export function ReleaseChanges() {
  return <section className="guide-section" id="changes" aria-labelledby="changes-title">
    <h2 id="changes-title">Changes since the previous commits</h2>
    <p>This update adds a complete wallet-to-receipt walkthrough, payment response examples, a published API schema, a plain-text agent guide, and a runnable payment client.</p>
    <ul className="guide-list">
      {releaseNotes.map(([repo, commit, note]) => <li key={repo}><strong>{repo}.</strong> {note} <a href={organization + "/" + repo + "/commit/" + commit}>Commit {commit}</a> · <a href={organization + "/" + repo + "/compare/" + commit + "...main"}>Changes since {commit}</a></li>)}
    </ul>
  </section>;
}
