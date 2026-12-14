type WalletSubmission = { status: "sending" } | { status: "sponsored"; bundleId: string } | { status: "broadcast"; hash: string };

export const evmTransactionHash = /^0x[\da-f]{64}$/i;
export const walletActivityMessage = "Check your source wallet for the transaction ID, then track this deposit.";
const submissionKey = (transferId: string) => `stellar-policy-pay:cctp:${transferId}`;

export function walletSubmission(transferId: string): WalletSubmission | undefined {
  try {
    const stored = window.localStorage.getItem(submissionKey(transferId));
    if (stored === null) return;
    const value: Partial<{ status: string; bundleId: string; hash: string }> | null = JSON.parse(stored);
    if (value?.status === "sponsored" && typeof value.bundleId === "string" && value.bundleId.length > 0 && value.bundleId.length <= 256) {
      return { status: "sponsored", bundleId: value.bundleId };
    }
    if (value?.status === "broadcast" && typeof value.hash === "string" && evmTransactionHash.test(value.hash)) {
      return { status: "broadcast", hash: value.hash };
    }
  } catch {
    // An unreadable submission does not make a second deposit safe.
  }
  return { status: "sending" };
}

export function saveWalletSubmission(transferId: string, submission?: WalletSubmission) {
  try {
    if (submission) window.localStorage.setItem(submissionKey(transferId), JSON.stringify(submission));
    else window.localStorage.removeItem(submissionKey(transferId));
  } catch {
    throw new Error("This browser could not save your wallet’s progress. Check your source wallet before continuing.");
  }
}
