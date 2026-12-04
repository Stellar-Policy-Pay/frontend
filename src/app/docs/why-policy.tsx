import { evidence } from "../../lib/testnet-evidence";

export function WhyPolicy() {
  return <section className="guide-section" id="why-policy" aria-labelledby="why-policy-title">
    <h2 id="why-policy-title">Why agents need spending limits</h2>
    <p>Agents can already pay for APIs and other priced resources on Stellar. With x402, a service can quote a price when an agent requests a resource, and a Stellar facilitator can verify and settle the stablecoin payment. The owner still has to decide which purchases the agent is authorized to make. <a href="https://stellar.org/blog/foundation-news/x402-on-stellar">Stellar’s x402 announcement</a> · <a href="https://developers.stellar.org/docs/build/agentic-payments/x402/built-on-stellar">Stellar facilitator documentation</a></p>
    <p>A model can hallucinate an amount, misread a recipient, or follow instructions embedded in a tool result. Hand it a wallet private key with spending authority and a bad output can become a signed transaction. In February 2026, the Lobstar Wilde trading agent reportedly made a mistaken transfer on Solana of tokens estimated to be worth about $250,000. <a href="https://cryptonews.com/news/lobstar-ai-crypto-agent-error-rally/">Cryptonews report on Lobstar Wilde</a> · <a href="https://news.google.com/rss/search?q=Lobstar+AI+250000+after%3A2026-02-01+before%3A2026-04-01&amp;hl=en-US&amp;gl=US&amp;ceid=US:en">Reporting indexed by Google News</a></p>
    <h3>Separate the request from the signature</h3>
    <ol className="guide-steps">
      <li><strong>The owner defines the budget.</strong> The owner signs the vault setup and funding, chooses which recipients can be paid, sets spending caps and an expiry, and writes the spending mandate.</li>
      <li><strong>The agent requests a purchase.</strong> A vault-scoped bearer key lets the agent submit a proposed payment and read that vault’s payment records through REST or MCP. The signing keys stay with the owner wallet and the backend executor.</li>
      <li><strong>The backend and vault apply the policy.</strong> The worker checks finalized GenLayer approval for the exact request before signing. Soroban enforces the executor, recipient, caps, expiry, and replay checks when USDC moves. <a href="#architecture">Read the authorization model</a></li>
    </ol>
    <p>For example, give a research agent an allowance for public filings data. Allowlist the provider, set a 0.05 USDC cap per payment, and require evidence that the purchase supports the research task. Soroban enforces the recipient and amount limits, while GenLayer assesses the submitted purpose and evidence. A review can still get the purpose wrong. Use the allowlist and hard caps for limits that must hold on every payout. <a href="#quickstart">Create this example policy</a></p>
    <p>Our hosted Stellar Testnet run moved 0.01 Circle USDC to the authorized recipient after review. It also recorded a rejection and a request for more evidence. <a href="https://stellar.expert/explorer/testnet/tx/4656e117e325f5cf1c5bcc7669af477182f8707533ed225b8916b42eac254013">First verified Stellar payment</a> · <a href={evidence.record}>Hosted verification record</a></p>
  </section>;
}
