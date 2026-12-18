import type {
  AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON,
} from "@simplewebauthn/browser";
import type { BridgeRequest, BridgeRoute, BridgeTransfer } from "./bridge";

export type PasskeyConfig = {
  rpId: string;
  rpName: string;
  walletWasmHash: string;
  webauthnVerifierAddress: string;
  deployerAddress: string;
};

export type NetworkConfig = {
  network: "stellar:testnet";
  networkPassphrase: string;
  rpcUrl: string;
  usdcIssuer: string;
  usdcContract: string;
  executor?: string;
  fullOrbit?: { passkeys?: PasskeyConfig; bridge?: boolean; telegramBot?: string; x402?: boolean; v3?: boolean };
};

export const testnetPassphrase = "Test SDF Network ; September 2015";

export type VaultStatus = "active" | "paused" | "revoked";
export type VaultSummary = { vaultId: string; name: string; status: VaultStatus };
export type PolicyInput = {
  mandate: string;
  perPayment: string;
  daily?: string;
  weekly: string;
  lifetime: string;
  validUntil: string;
  recipients: string[];
  destinations?: string[];
};
export type PolicyDestination = { domain: number; chain: string; label: string; family: string; address: string };
export type Policy = Omit<PolicyInput, "destinations"> & {
  version: string | number;
  textAvailable?: boolean;
  synchronized?: boolean;
  bridgeEnabled?: boolean;
  destinations?: PolicyDestination[];
};

export type PaymentStatus = "queued" | "evaluating" | "awaiting_finality" | "approved" | "executing" | "bridging" | "awaiting_settlement" | "settled" | "rejected" | "needs_information" | "expired" | "failed" | "verification_failed";
export type Verdict = "approved" | "rejected" | "needs_information";
export type Payment = {
  id: string;
  vaultId?: string;
  recipient: string;
  amount: string;
  amountUnits?: string;
  service: string;
  purpose: string;
  policyVersion: number | string;
  status: PaymentStatus;
  createdAt: string;
  expiresAt: string;
  decision?: Verdict;
  paid?: boolean;
  denialCode?: string;
  genlayerHash?: string;
  transactionHash?: string;
  reason?: string;
  destinationDomain?: number;
  destinationChain?: string;
  destinationLabel?: string;
  destinationFamily?: string;
  destinationAddress?: string;
  mintRecipient?: string;
  route?: { sourceDomain: number; sourceChain: string; destinationDomain: number; destinationChain: string; destinationLabel: string; destinationFamily: string };
  bridge?: {
    status: string;
    transferId: string;
    sourceTransactionHash?: string;
    destinationTransactionHash?: string;
    sourceExplorerUrl?: string;
    destinationExplorerUrl?: string;
    amountUnits: string;
    maxFeeUnits: string;
    netAmountUnits?: string;
    error?: string;
  };
  sourceExplorerUrl?: string;
  destinationExplorerUrl?: string;
  explorerUrl?: string;
  pollUrl?: string;
};
export type ExplorerPayment = Payment & { paid: boolean };
export type VaultDetail = {
  agent: VaultSummary;
  policy: Policy;
  balance: string;
  dailySpent?: string;
  weeklySpent: string;
  totalSpent: string;
  payments: Payment[];
};
export type VaultAction =
  | { type: "fund" | "withdraw"; amount: string }
  | { type: "configure"; expectedVersion?: number } & PolicyInput
  | { type: "pause" | "revoke" }
  | { type: "rotate_executor"; executor: string };
export type PreparedOperation = { id: string; xdr: string; authEntry?: string };
export type SignedOperation = { id: string } & ({ signedXdr: string } | { signedAuthEntry: string });
export type Confirmation = { status: "pending" | "confirmed"; vaultId?: string; transactionHash?: string };
export type OwnerSession = { address: string; credentialId?: string; publicKey?: string };
type PasskeyOptions<Options> = { id: string; options: Options };
type PasskeyVerification = OwnerSession & { status: "ready" | "pending"; credentialId: string };

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const timeout = AbortSignal.timeout(30_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(`/api${path}`, { ...init, signal, cache: "no-store" });
  } catch (error) {
    if (init.signal?.aborted) throw error;
    if (timeout.aborted) throw new ApiError(504, "TIMEOUT", "The workspace server took too long to respond. Try again.");
    throw new ApiError(503, "NETWORK_ERROR", "Could not reach the workspace server. Check your connection and try again.");
  }
  const payload = await response.json().catch(() => null);
  if (response.ok && payload?.success === true) return payload.data as T;
  throw new ApiError(response.status, payload?.error?.code ?? "INVALID_RESPONSE",
    payload?.error?.message ?? "The workspace server could not complete this request.");
}

function post<T>(path: string, body?: unknown, expectedOwner?: string) {
  return api<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(expectedOwner ? { "x-spp-expected-owner": expectedOwner } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function ownerPath(vaultId: string) {
  return `/owner/agents/${encodeURIComponent(vaultId)}`;
}

function bridgePath(vaultId: string, id?: string) {
  return `${ownerPath(vaultId)}/bridge-transfers${id ? `/${encodeURIComponent(id)}` : ""}`;
}

export const ownerApi = {
  config: (signal?: AbortSignal) => api<NetworkConfig>("/config", { signal }),
  session: (signal?: AbortSignal) => api<OwnerSession>("/auth/session", { signal }),
  challenge: (address: string) => post<{ challengeId: string; message: string }>("/auth/challenge", { address }),
  verify: (address: string, challengeId: string, signature: string) => post<{ address: string }>("/auth/verify", { address, challengeId, signature }),
  passkeyRegistrationOptions: () => post<PasskeyOptions<PublicKeyCredentialCreationOptionsJSON>>("/auth/passkey/options", { mode: "register" }),
  passkeyLoginOptions: () => post<PasskeyOptions<PublicKeyCredentialRequestOptionsJSON>>("/auth/passkey/options", { mode: "login" }),
  verifyPasskey: (id: string, response: RegistrationResponseJSON | AuthenticationResponseJSON) => post<PasskeyVerification>("/auth/passkey/verify", { id, response }),
  logout: () => post<unknown>("/auth/logout"),
  pairTelegram: (code: string, expectedOwner?: string) => post<{ linked: true }>("/owner/telegram/pair", { code }, expectedOwner),
  unlinkTelegram: (expectedOwner?: string) => post<{ linked: false }>("/owner/telegram/unlink", {}, expectedOwner),
  vaults: (signal?: AbortSignal) => api<VaultSummary[]>("/owner/agents", { signal }),
  detail: (vaultId: string, signal?: AbortSignal) => api<VaultDetail>(ownerPath(vaultId), { signal }),
  create: (values: PolicyInput & { name: string }, expectedOwner?: string) => post<PreparedOperation>("/owner/setup", values, expectedOwner),
  action: (vaultId: string, values: VaultAction) => post<PreparedOperation>(`${ownerPath(vaultId)}/actions`, values),
  confirm: (signed: SignedOperation) => post<Confirmation>("/owner/confirm", signed),
  credentials: (vaultId: string) => post<{ apiKey: string }>(`${ownerPath(vaultId)}/credentials`),
  bridgeRoutes: (signal?: AbortSignal) => api<{ routes: BridgeRoute[] }>("/owner/bridge/routes", { signal }),
  bridgeTransfers: (vaultId: string, signal?: AbortSignal) => api<BridgeTransfer[]>(bridgePath(vaultId), { signal }),
  bridgeTransfer: (vaultId: string, id: string, signal?: AbortSignal) => api<BridgeTransfer>(bridgePath(vaultId, id), { signal }),
  prepareBridge: (vaultId: string, transfer: BridgeRequest) => post<BridgeTransfer>(bridgePath(vaultId), transfer),
  submitBridge: (vaultId: string, id: string, sourceTransactionHash: string) =>
    post<BridgeTransfer>(`${bridgePath(vaultId, id)}/submit`, { sourceTransactionHash }),
};

export const explorerApi = {
  list: (signal?: AbortSignal, query?: string, limit = 60) =>
    api<ExplorerPayment[]>(`/explorer/requests?limit=${limit}${query ? `&q=${encodeURIComponent(query)}` : ""}`, { signal }),
  get: (id: string, signal?: AbortSignal) => api<ExplorerPayment>(`/explorer/requests/${encodeURIComponent(id)}`, { signal }),
  chains: (signal?: AbortSignal) => api<{ chains: Array<{ domain: number; chain: string; label: string; family: string; spendEnabled: boolean }> }>("/chains", { signal }),
};
