import Link from "next/link";
import { evidence } from "../../lib/testnet-evidence";

export function Quickstart() {
  return <section className="guide-section" id="quickstart" aria-labelledby="quickstart-title">
    <h2 id="quickstart-title">Create and fund a vault</h2>
    <p>A vault holds USDC for one agent. The owner’s Stellar wallet authorizes deposits, withdrawals, and spending policies. A vault API key lets an agent request payments and read results for that vault. If you already have a vault key and a recipient, start with the <a href="#rest">REST API</a>.</p>

    <ol className="guide-steps">
      <li>
        <strong>Prepare a Stellar Testnet wallet.</strong> Use Varial or Freighter and select Stellar Testnet. Fund the owner’s Stellar G account with test XLM for fees and reserves. Add the Circle Testnet USDC trustline to the owner and to any G account you plan to pay. Request faucet USDC for the owner wallet. Use issuer <code>{evidence.issuer}</code> when adding the trustline. If the workspace prompts you to switch networks, select Stellar Testnet in the wallet and reconnect. <a href="https://lab.stellar.org/account/fund">Get test XLM</a> · <a href="https://faucet.circle.com/">Get test USDC</a>
      </li>
      <li>
        <strong>Connect and sign in.</strong> In the workspace, choose <b>Connect wallet</b>, approve the account selection, and sign the sign-in message. Choose <b>Create your first vault</b> or <b>New agent vault</b> to open the policy form. <Link href="/workspace">Open workspace</Link>
      </li>
      <li>
        <strong>Set the policy.</strong> Use the example below, substitute your recipient, and choose a future expiry. Select <b>Sign transaction</b> and confirm the vault creation in your wallet.
      </li>
      <li>
        <strong>Deposit Testnet USDC.</strong> Select the new vault, choose <b>Fund vault</b>, enter <code>0.10</code> for this walkthrough, and sign the deposit. Wait until the displayed vault balance updates. If the workspace shows <b>Stellar confirmation pending</b>, use <b>Check status</b> for the existing signed operation.
      </li>
      <li>
        <strong>Issue the agent key.</strong> Under <b>Agent access</b>, choose <b>Issue or rotate key</b>, then <b>Issue new key</b> and <b>Copy key</b>. Save the key in your agent’s secret store while it is displayed. Rotating it immediately invalidates the previous key. <a href="#rest">Send the first request</a>
      </li>
    </ol>
    <p>Before you create a test payment, check that your wallet has test XLM and Circle Testnet USDC, and that the intended G-account recipient has a trustline for the same asset. <a href="#contracts">Check the asset and deployment addresses</a></p>

    <h3>Example policy for the first API request</h3>
    <div className="guide-table">
      <table>
        <thead><tr><th scope="col">Workspace field</th><th scope="col">Example value</th></tr></thead>
        <tbody>
          <tr><th scope="row">Agent name</th><td>Research purchases</td></tr>
          <tr><th scope="row">Spending mandate</th><td>Pay an allowed recipient for access to public company filings data for the research project. Require the request to include a public filings source in its evidence. Reject spending unrelated to public company filings.</td></tr>
          <tr><th scope="row">Per-payment, weekly, lifetime limits</th><td><code>0.05</code>, <code>0.10</code>, and <code>0.20</code> USDC. The per-payment limit is at most the weekly limit, and the weekly limit is at most the lifetime limit.</td></tr>
          <tr><th scope="row">Policy expiry</th><td>Choose tomorrow in the form’s local time for this walkthrough.</td></tr>
          <tr><th scope="row">Allowed recipients</th><td>Enter a G address that can receive Circle Testnet USDC for the example request. The form accepts 1 to 64 distinct G or C addresses, one per line.</td></tr>
        </tbody>
      </table>
    </div>

    <h3>Review results and manage spending</h3>
    <p>Open <b>Payment history</b> in the same vault. Select the GenLayer verdict to read its explanation. A settled payment has a <b>Receipt</b> link, and a request with an earlier Stellar hash can have a <b>Transaction</b> link while the result is still being checked. <a href="#result">Read the same result over HTTP</a></p>
    <p>Use the vault’s policy controls to change the mandate, pause or revoke spending, or resume with a new policy. Use <b>Withdraw</b> to send available vault USDC back to the signing wallet. For an exposed agent key, rotate it. Use the wallet’s spending controls to stop future payouts. <a href="#incident-response">What to do if a credential is exposed</a></p>
  </section>;
}
