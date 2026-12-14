import { StrKey } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { evmTransactionHash, saveWalletSubmission, walletActivityMessage, walletSubmission } from "./bridge-journal";
import type { BridgeRoute, BridgeTransfer, EvmCall } from "./bridge";
import { amountUnits } from "./values";

type Wallet = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };
const addressPattern = /^0x[\da-f]{40}$/i;
const quantityPattern = /^0x[\da-f]{1,64}$/i;
const stellarCctpDomain = 27n;
const forwarderAddress = "CA66Q2WFBND6V4UEB7RD4SAXSVIWMD6RA4X3U32ELVFGXV5PJK4T4VSZ";
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const addressWord = (address: string) => address.slice(2).toLowerCase().padStart(64, "0");
const delay = () => new Promise((resolve) => window.setTimeout(resolve, 2500));

function wallet() {
  const provider = (window as Window & { ethereum?: Wallet }).ethereum;
  if (!provider?.request) throw new Error("Open this workspace in an EVM wallet browser or use a prepared transfer in your own wallet.");
  return provider;
}

async function walletAccount(provider: Wallet, requestAccess = false) {
  const accounts = await provider.request({ method: requestAccess ? "eth_requestAccounts" : "eth_accounts" });
  const address = Array.isArray(accounts) ? accounts[0] : undefined;
  if (typeof address !== "string" || !addressPattern.test(address)) throw new Error("Select an EVM account in your wallet.");
  return address;
}

function currentChain(provider: Wallet) {
  return provider.request({ method: "eth_chainId" }).then((id) => typeof id === "string" && /^0x[\da-f]+$/i.test(id) ? Number(BigInt(id)) : undefined);
}

export function connectEvmWallet() {
  return walletAccount(wallet(), true);
}

export function verifyEvmDeposit(transfer: BridgeTransfer, route: BridgeRoute, address: string) {
  const plan = transfer.deposit;
  const gross = amountUnits(transfer.amount);
  if (transfer.direction !== "deposit" || !plan || route.family !== "evm" || plan.family !== "evm" ||
      !route.depositEnabled || route.domain !== transfer.domain || route.chainId !== plan.chainId ||
      !addressPattern.test(address) || plan.intent.sourceAddress.toLowerCase() !== address.toLowerCase() ||
      plan.intent.destinationAddress !== transfer.vaultId || !StrKey.isValidContract(transfer.vaultId) ||
      !addressPattern.test(route.usdc) || !addressPattern.test(route.tokenMessenger) || !evmTransactionHash.test(transfer.id) ||
      !gross || gross <= 0n || gross % 10n !== 0n || !/^\d{1,38}$/.test(transfer.quote.maxFeeUnits) ||
      !/^\d{1,38}$/.test(transfer.quote.amountUnits) || !/^\d{1,38}$/.test(transfer.quote.netAmountUnits))
    throw new Error("The prepared deposit does not match this transfer.");

  const amount = BigInt(transfer.quote.amountUnits);
  const fee = BigInt(transfer.quote.maxFeeUnits);
  if (amount !== gross / 10n || fee >= amount || BigInt(transfer.quote.netAmountUnits) !== amount - fee)
    throw new Error("The prepared deposit does not match this quote.");
  const hook = word(BigInt(transfer.vaultId.length)) + Buffer.from(transfer.vaultId, "ascii").toString("hex") + transfer.id.slice(2).toLowerCase();
  const forwarder = Buffer.from(StrKey.decodeContract(forwarderAddress)).toString("hex");
  const approve = `0x095ea7b3${addressWord(route.tokenMessenger)}${word(amount)}`;
  const burn = "0x779b432d" + word(amount) + word(stellarCctpDomain) + forwarder + addressWord(route.usdc) +
    forwarder + word(fee) + word(2000n) + word(256n) + word(BigInt(hook.length / 2)) + hook.padEnd(Math.ceil(hook.length / 64) * 64, "0");
  if (plan.approval.to.toLowerCase() !== route.usdc.toLowerCase() || plan.burn.to.toLowerCase() !== route.tokenMessenger.toLowerCase() ||
      plan.approval.value !== "0x0" || plan.burn.value !== "0x0" ||
      plan.approval.data.toLowerCase() !== approve || plan.burn.data.toLowerCase() !== burn) {
    throw new Error("The prepared contract calls do not match this deposit.");
  }
  return plan;
}

async function sendCall(provider: Wallet, from: string, call: EvmCall) {
  const hash = await provider.request({ method: "eth_sendTransaction", params: [{ from, ...call }] });
  if (typeof hash !== "string" || !evmTransactionHash.test(hash)) throw new Error("The wallet did not return a transaction hash. Check your wallet’s activity before retrying.");
  return hash;
}

async function waitForApproval(provider: Wallet, hash: string, chainId: number) {
  for (let check = 0; check < 24; check++) {
    if (await currentChain(provider) !== chainId) throw new Error("Switch back to the source network to continue.");
    const receipt = await provider.request({ method: "eth_getTransactionReceipt", params: [hash] }) as { status?: string } | null;
    if (receipt?.status === "0x1") return;
    if (receipt?.status === "0x0") throw new Error("The USDC approval failed in the source wallet.");
    await delay();
  }
  throw new Error("USDC approval is still pending. Check your wallet’s activity before retrying.");
}

async function compatiblePaymaster(provider: Wallet, from: string, chainId: string, domain: number) {
  const configuration = process.env.NEXT_PUBLIC_SPP_CCTP_PAYMASTERS;
  if (!configuration) return;
  try {
    const value = (JSON.parse(configuration) as Record<string, unknown>)[String(domain)];
    if (typeof value !== "string") return;
    const endpoint = new URL(value);
    if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.hash) return;
    const capabilities = await provider.request({ method: "wallet_getCapabilities", params: [from, [chainId]] }) as Record<string, {
      atomic?: {status?: unknown}; paymasterService?: {supported?: unknown};
    }> | null;
    const chain = capabilities?.[chainId];
    if (chain?.atomic?.status === "supported" && chain.paymasterService?.supported === true) return endpoint.href;
  } catch { /* An unavailable capability check occurs before any signing. */ }
}

async function sponsoredBundle(provider: Wallet, from: string, chainId: string, url: string, transferId: string, calls: EvmCall[]) {
  const result = await provider.request({
    method: "wallet_sendCalls", params: [{ version: "2.0.0", id: transferId, chainId, from,
      atomicRequired: true, calls, capabilities: { paymasterService: { url } } }],
  }) as { id?: unknown } | string | null;
  const id = typeof result === "string" ? result : result?.id;
  if (typeof id !== "string" || !id || id.length > 256) throw new Error("Check your wallet for the sponsored transfer status.");
  return id;
}

async function waitForBundle(provider: Wallet, chainId: string, id: string) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const progress = await provider.request({ method: "wallet_getCallsStatus", params: [id] }) as {
      status?: number; chainId?: string; receipts?: {status?: string; transactionHash?: string}[];
    } | null;
    if (progress?.chainId && progress.chainId !== chainId) throw new Error("The wallet returned a receipt from a different network.");
    if (progress?.status === 200) {
      const hashes = new Set((progress.receipts ?? []).map((receipt) =>
        receipt.status === "0x1" && receipt.transactionHash && evmTransactionHash.test(receipt.transactionHash) ? receipt.transactionHash : undefined));
      const [hash] = hashes;
      if (hashes.size === 1 && hash) return hash;
      throw new Error("The wallet did not return one confirmed atomic transfer. Check your wallet activity.");
    }
    if ((progress?.status ?? 0) >= 400) throw new Error("The sponsored transfer failed. Check your wallet activity before retrying.");
    await delay();
  }
  throw new Error("The sponsored transfer is still pending. Track its transaction ID from your wallet activity.");
}

async function gasNotice(provider: Wallet, from: string, call: EvmCall, domain: number) {
  try {
    const [limit, price] = await Promise.all([
      provider.request({ method: "eth_estimateGas", params: [{ from, ...call }] }),
      provider.request({ method: "eth_gasPrice" }),
    ]);
    if (typeof limit === "string" && typeof price === "string" && quantityPattern.test(limit) && quantityPattern.test(price)) {
      const digits = (BigInt(limit) * BigInt(price)).toString().padStart(19, "0");
      const fractional = digits.slice(-18).replace(/0+$/, "");
      const fee = digits.slice(0, -18) + (fractional ? "." + fractional : "");
      return `Estimated gas fee ${fee} ${domain === 26 ? "USDC" : "native tokens"}.`;
    }
  } catch { /* The wallet can still quote a fee immediately before approval. */ }
  return "Review the network fee in your wallet before signing.";
}

async function submitFromWallet(transferId: string, send: () => Promise<string>) {
  if (walletSubmission(transferId)) throw new Error(walletActivityMessage);
  saveWalletSubmission(transferId, { status: "sending" });
  try {
    return await send();
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === 4001) saveWalletSubmission(transferId);
    throw error;
  }
}

async function sendDeposit(transfer: BridgeTransfer, route: BridgeRoute, update: (message: string) => void) {
  const { id } = transfer;
  const submission = walletSubmission(id);
  if (submission?.status === "broadcast") return submission.hash;
  if (submission?.status === "sending") throw new Error(walletActivityMessage);
  if (transfer.status !== "awaiting_signature" || !route.chainId) throw new Error("This deposit is no longer ready to sign.");
  const provider = wallet();
  const chainId = `0x${route.chainId.toString(16)}`;
  const recordBroadcast = (hash: string) => {
    saveWalletSubmission(id, { status: "broadcast", hash });
    return hash;
  };
  if (submission?.status === "sponsored") {
    update("Checking the sponsored transfer in your wallet…");
    return recordBroadcast(await waitForBundle(provider, chainId, submission.bundleId));
  }

  const from = await walletAccount(provider, true);
  const plan = verifyEvmDeposit(transfer, route, from);
  if (await currentChain(provider) !== plan.chainId) {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
    if (await currentChain(provider) !== plan.chainId) throw new Error(`Switch your wallet to ${route.label} to continue.`);
  }
  const paymaster = await compatiblePaymaster(provider, from, chainId, route.domain);
  if (paymaster) {
    update("Confirm the sponsored approval and burn in your wallet.");
    const bundleId = await submitFromWallet(id, () => sponsoredBundle(provider, from, chainId, paymaster, id, [plan.approval, plan.burn]));
    saveWalletSubmission(id, { status: "sponsored", bundleId });
    return recordBroadcast(await waitForBundle(provider, chainId, bundleId));
  }
  update(`Approve USDC in your wallet. ${await gasNotice(provider, from, plan.approval, route.domain)}`);
  const approval = await sendCall(provider, from, plan.approval);
  update("Waiting for USDC approval…");
  await waitForApproval(provider, approval, plan.chainId);
  if ((await walletAccount(provider)).toLowerCase() !== from.toLowerCase() || await currentChain(provider) !== plan.chainId) {
    throw new Error("Return to the original wallet account and source network to continue.");
  }
  update(`Confirm the CCTP transfer in your wallet. ${await gasNotice(provider, from, plan.burn, route.domain)}`);
  return recordBroadcast(await submitFromWallet(id, () => sendCall(provider, from, plan.burn)));
}

export async function sendEvmDeposit(transfer: BridgeTransfer, route: BridgeRoute, update: (message: string) => void) {
  const locks = window.navigator?.locks;
  if (!locks) return sendDeposit(transfer, route, update);
  return locks.request(`stellar-policy-pay:cctp:${transfer.id}`, { ifAvailable: true }, (lock) => {
    if (!lock) throw new Error("Check this deposit in the other tab where your wallet is open.");
    return sendDeposit(transfer, route, update);
  });
}
