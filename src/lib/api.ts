export type NetworkConfig = {
  network: "stellar:testnet";
  networkPassphrase: string;
  rpcUrl: string;
  usdcIssuer: string;
  usdcContract: string;
};

export const testnetPassphrase = "Test SDF Network ; September 2015";

export type VaultStatus = "active" | "paused" | "revoked";
export type VaultSummary = { vaultId: string; name: string; status: VaultStatus };
export type PolicyInput = {
  mandate: string;
  perPayment: string;
  weekly: string;
  lifetime: string;
  validUntil: string;
  recipients: string[];
};
export type Policy = PolicyInput & { version: string | number };

export type PaymentStatus = "queued" | "evaluating" | "awaiting_finality" | "approved" | "executing" | "settled" | "rejected" | "needs_information" | "expired" | "failed" | "verification_failed";
export type Verdict = "approved" | "rejected" | "needs_information";
export type Payment = {
  id: string;
  recipient: string;
  amount: string;
  service: string;
  purpose: string;
  policyVersion: number | string;
  status: PaymentStatus;
  createdAt: string;
  expiresAt: string;
  decision?: Verdict;
  genlayerHash?: string;
  transactionHash?: string;
  reason?: string;
};
export type VaultDetail = {
  agent: VaultSummary;
  policy: Policy;
  balance: string;
  weeklySpent: string;
  totalSpent: string;
  payments: Payment[];
};
export type VaultAction =
  | { type: "fund" | "withdraw"; amount: string }
  | { type: "configure" } & PolicyInput
  | { type: "pause" | "revoke" }
  | { type: "rotate_executor"; executor: string };
type Prepared = { id: string; xdr: string };
export type SignedOperation = { id: string; signedXdr: string };
export type Confirmation = { status: "pending" | "confirmed"; vaultId?: string; transactionHash?: string };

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

function post<T>(path: string, body?: unknown) {
  return api<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function ownerPath(vaultId: string) {
  return `/owner/agents/${encodeURIComponent(vaultId)}`;
}

export const ownerApi = {
  config: (signal?: AbortSignal) => api<NetworkConfig>("/config", { signal }),
  session: (signal?: AbortSignal) => api<{ address: string }>("/auth/session", { signal }),
  challenge: (address: string) => post<{ challengeId: string; message: string }>("/auth/challenge", { address }),
  verify: (address: string, challengeId: string, signature: string) => post<{ address: string }>("/auth/verify", { address, challengeId, signature }),
  logout: () => post<unknown>("/auth/logout"),
  vaults: (signal?: AbortSignal) => api<VaultSummary[]>("/owner/agents", { signal }),
  detail: (vaultId: string, signal?: AbortSignal) => api<VaultDetail>(ownerPath(vaultId), { signal }),
  create: (values: PolicyInput & { name: string }) => post<Prepared>("/owner/setup", values),
  action: (vaultId: string, values: VaultAction) => post<Prepared>(`${ownerPath(vaultId)}/actions`, values),
  confirm: (signed: SignedOperation) => post<Confirmation>("/owner/confirm", signed),
  credentials: (vaultId: string) => post<{ apiKey: string }>(`${ownerPath(vaultId)}/credentials`),
};
