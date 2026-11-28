import { Aperture, ArrowDownToLine, Box, Fingerprint, ScanLine, SlidersHorizontal } from "lucide-react";

export const stages = [
  {
    title: "Put agent spending in focus.",
    name: "Soroban vaults",
    code: "VAULT",
    icon: Box,
    shade: "220 100% 65%",
    description: "Give each AI agent a dedicated USDC vault. You keep control of the funds, set the rules, and see what was paid.",
    tags: ["Stellar", "Soroban", "USDC"],
    details: [
      ["Owner", "Your Stellar wallet signs vault creation, policy changes, and withdrawals."],
      ["Agent", "A vault-specific API key lets the agent request payments and read its own history."],
      ["Operator", "A separate executor account submits eligible payments to the vault."],
    ],
  },
  {
    title: "Fund one agent at a time.",
    name: "USDC funding",
    code: "FUND",
    icon: ArrowDownToLine,
    shade: "226 89% 72%",
    description: "Deposit Circle Testnet USDC from a Stellar wallet. The vault balance comes from the ledger.",
    tags: ["Circle Testnet USDC", "Wallet signed"],
    details: [
      ["Asset", "The vault accepts the configured Stellar Asset Contract for Circle Testnet USDC."],
      ["Prerequisites", "Add the USDC trustline and keep a small amount of Testnet XLM for fees."],
      ["Withdrawal", "Your wallet can authorize a withdrawal of the vault’s available balance."],
    ],
  },
  {
    title: "Set the spending rules.",
    name: "On-chain controls",
    code: "LIMIT",
    icon: SlidersHorizontal,
    shade: "207 86% 68%",
    description: "Allow specific recipients, cap transactions and weekly spend, and choose when authority expires.",
    tags: ["Allowlist", "Spend caps", "Expiry"],
    details: [
      ["Limits", "Soroban checks the recipient, per-payment cap, weekly budget, lifetime budget, and expiry."],
      ["Versions", "A policy change invalidates payout attempts prepared under the previous version."],
      ["Pause", "The owner can pause spending, revoke authority, or update the policy."],
    ],
  },
  {
    title: "Review the request.",
    name: "GenLayer review",
    code: "REVIEW",
    icon: Aperture,
    shade: "242 89% 71%",
    description: "GenLayer reads the request against your written mandate. You can inspect its verdict before checking the payout.",
    tags: ["StudioNet", "Written mandate"],
    details: [
      ["Request", "The agent supplies the intended recipient, amount, service, and purpose."],
      ["Review", "GenLayer evaluates the request against the owner’s mandate and records a reason."],
      ["Binding", "The executor checks that the finalized decision references the exact request and policy hashes."],
    ],
  },
  {
    title: "Settle in USDC.",
    name: "Stellar settlement",
    code: "SETTLE",
    icon: Fingerprint,
    shade: "214 97% 56%",
    description: "An approved request can move USDC from the vault to an allowed Stellar recipient once its on-chain checks pass.",
    tags: ["On-chain transfer", "Request IDs"],
    details: [
      ["Enforcement", "The Soroban contract checks the active policy again when the executor submits a payment."],
      ["Retry", "Submitting the same request and idempotency key returns the original payment."],
      ["Receipt", "The service checks for a matching payout event and transfer from the USDC asset contract."],
    ],
  },
  {
    title: "Follow the funds.",
    name: "Stellar receipts",
    code: "RECEIPT",
    icon: ScanLine,
    shade: "201 82% 72%",
    description: "Trace a payment from the original agent request to the GenLayer verdict and confirmed Stellar transaction.",
    tags: ["Payment history", "Ledger receipts"],
    details: [
      ["Workspace", "See payment status, decisions, and Stellar Explorer links in the vault’s history."],
      ["Agents", "Use the REST API or MCP tools to request payments and poll for receipts."],
      ["Rejected requests", "The review explanation remains visible in the owner’s history."],
    ],
  },
] as const;

export type Stage = (typeof stages)[number];

export const repositories = "https://github.com/Stellar-Policy-Pay";
export const deployedProof = "https://github.com/Stellar-Policy-Pay/backend/blob/main/docs/deployments/hosted-testnet.json";
