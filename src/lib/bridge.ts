import type { PreparedOperation } from "./api";
import { amountUnits, formatAmount, positiveAmount } from "./values";

export type BridgeDirection = "deposit" | "withdraw";
export type BridgeFamily = "evm" | "solana" | "aptos" | "starknet" | "sui";
export type BridgeRoute = {
  domain: number;
  label: string;
  family: BridgeFamily;
  chainId?: number;
  usdc: string;
  tokenMessenger: string;
  transactionExplorer: string;
  depositEnabled: boolean;
  withdrawEnabled: boolean;
};

type TransferFields = { domain: number; amount: string; idempotencyKey: string };
export type BridgeRequest = TransferFields & ({ direction: "deposit"; sourceAddress: string } | { direction: "withdraw"; recipient: string });
export type BridgeStatus = "awaiting_signature" | "awaiting_attestation" | "minting" | "complete" | "failed" | "verification_failed";
export type BridgeQuote = { amountUnits: string; netAmountUnits: string; maxFeeUnits: string };
export type EvmCall = { to: string; data: string; value: "0x0" };
export type DepositPlan = {
  intent: { sourceAddress: string; destinationAddress: string };
} & ({ family: "evm"; chainId: number; approval: EvmCall; burn: EvmCall } | { family: Exclude<BridgeFamily, "evm">; burn: unknown; approval?: unknown });
export type BridgeOwnerOperation = PreparedOperation & { mintRecipient: string; maxFeeUnits: string; validUntil: number };

export type BridgeTransfer = {
  id: string;
  vaultId: string;
  direction: BridgeDirection;
  domain: number;
  amount: string;
  status: BridgeStatus;
  quote: BridgeQuote;
  deposit?: DepositPlan;
  ownerOperation?: BridgeOwnerOperation;
  sourceAddress?: string;
  destinationAddress?: string;
  sourceTransactionHash?: string;
  destinationTransactionHash?: string;
  sourceExplorerUrl?: string;
  destinationExplorerUrl?: string;
  error?: string;
};

export function withdrawalQuoteExpired(transfer: BridgeTransfer) {
  return transfer.direction === "withdraw" && (transfer.error === "CCTP_QUOTE_EXPIRED" ||
    (transfer.status === "awaiting_signature" && Boolean(transfer.ownerOperation && transfer.ownerOperation.validUntil * 1000 <= Date.now())));
}

export function bridgeAmount(value: string) {
  const amount = positiveAmount(value);
  if (amountUnits(amount)! % 10n !== 0n) throw new Error("Use up to six decimal places for a cross-chain transfer.");
  return amount;
}

export function formatCctpUnits(units: string) {
  if (!/^\d{1,38}$/.test(units)) return "Unavailable";
  const value = units.padStart(7, "0");
  return formatAmount(`${value.slice(0, -6)}.${value.slice(-6)}`);
}

export function transactionLink(template: string, hash: string) {
  if (!template.includes("{hash}")) return undefined;
  return verifiedExplorerUrl(template.replace("{hash}", encodeURIComponent(hash)));
}

export function verifiedExplorerUrl(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

export function bridgeRecipientBytes(family: BridgeFamily, address: string) {
  if (family === "solana") {
    const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
    if (!address || address.length > 44) throw new Error("Enter a valid Solana USDC token account.");
    let value = 0n;
    for (const character of address) {
      const digit = alphabet.indexOf(character);
      if (digit < 0) throw new Error("Enter a valid Solana USDC token account.");
      value = value * 58n + BigInt(digit);
    }
    const bytes = value.toString(16);
    const zeroBytes = /^1*/.exec(address)![0].length;
    if (value === 0n || Math.ceil(bytes.length / 2) + zeroBytes !== 32) throw new Error("Enter a valid Solana USDC token account.");
    return `0x${bytes.padStart(64, "0")}`;
  }
  const pattern = family === "evm" ? /^0x[\da-f]{40}$/i : /^0x[\da-f]{1,64}$/i;
  if (!pattern.test(address) || BigInt(address) === 0n) throw new Error("Enter a valid address for the selected chain.");
  return `0x${address.slice(2).toLowerCase().padStart(64, "0")}`;
}

export const bridgeProgress: Record<BridgeStatus, string> = {
  awaiting_signature: "Awaiting signature",
  awaiting_attestation: "Waiting for Circle attestation",
  minting: "Minting USDC",
  complete: "Verified on destination",
  failed: "Transfer failed",
  verification_failed: "Receipt verification failed",
};
