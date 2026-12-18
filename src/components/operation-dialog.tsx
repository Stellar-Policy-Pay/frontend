import { Copy, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { messageFrom, ownerApi, type Policy, type PolicyInput, type VaultAction, type VaultDetail } from "../lib/api";
import { destinationInputLines } from "../lib/chains";
import { amountUnits, formatAmount, localDateTime, makePolicy, positiveAmount } from "../lib/values";
import type { DialogKind } from "./vault-view";

export type OperationInput = VaultAction | (PolicyInput & { name: string });

const actionLabels = {
  create: "Create agent vault",
  fund: "Fund vault",
  withdraw: "Withdraw USDC",
  configure: "Edit spending policy",
  pause: "Pause spending",
  revoke: "Revoke spending",
  credentials: "Vault API key",
};

export function Modal({ title, busy, onClose, children }: { title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element?.showModal();
    return () => {
      if (element?.open) element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  return <dialog ref={dialog} className="action-dialog" aria-labelledby="action-title" onCancel={(event) => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <header className="dialog-heading"><h2 id="action-title">{title}</h2>
      <button type="button" className="icon-button" aria-label="Close dialog" disabled={busy} onClick={onClose}><X size={21} aria-hidden="true" /></button>
    </header>
    {children}
  </dialog>;
}

const caps = [
  { name: "perPayment", label: "Per-payment limit", initial: "5" },
  { name: "daily", label: "Daily limit", initial: "10" },
  { name: "weekly", label: "Weekly limit", initial: "25" },
  { name: "lifetime", label: "Lifetime limit", initial: "100" },
] as const;

function PolicyFields({ policy, create, daily, destinationsEnabled, prefillName }: {
  policy?: Policy; create: boolean; daily: boolean; destinationsEnabled: boolean; prefillName?: string;
}) {
  const expires = new Date(policy?.validUntil ?? Date.now() + 30 * 86_400_000);
  const destinations = destinationInputLines(policy?.destinations ?? []).join("\n");
  return <>
    {create ? <label>Agent name<input name="name" maxLength={80} defaultValue={prefillName} placeholder="e.g. Weather researcher" required /></label> : null}
    <label>Spending mandate<textarea name="mandate" defaultValue={policy?.mandate} rows={3} required placeholder="e.g. Pay for weather APIs for the daily forecast report." /></label>
    <div className="limit-fields">
      {caps.filter(({ name }) => daily || name !== "daily").map(({ name, label, initial }) => <label key={name}>{label} <span className="muted">(USDC)</span><input name={name} inputMode="decimal" maxLength={40} defaultValue={policy?.[name] ?? (name === "daily" ? policy?.weekly : undefined) ?? initial} required /></label>)}
    </div>
    {daily ? <p className="field-hint">Daily spend resets at 00:00 UTC.</p> : null}
    <label>Policy expiry <span className="muted">(local time)</span><input name="validUntil" type="datetime-local" step="1" defaultValue={localDateTime(expires)} required /></label>
    <label>Allowed recipients<textarea name="recipients" defaultValue={policy?.recipients.join("\n")} rows={2} required placeholder="One Stellar G… or C… address per line" maxLength={3700} aria-describedby="recipient-help" /></label>
    <p id="recipient-help" className="field-hint">Between 1 and 64 Stellar G… or C… addresses. These settle directly on Stellar.</p>
    {destinationsEnabled ? <>
      <label>Cross-chain destinations <span className="muted">(optional)</span><textarea name="destinations" defaultValue={destinations} rows={2} placeholder={"0x… (all CCTP EVM chains)\nsolana-devnet:…"} maxLength={3700} aria-describedby="destination-help" /></label>
      <p id="destination-help" className="field-hint">Paste one EVM <code>0x…</code> address per line to allow it on every supported CCTP EVM chain, including Arbitrum Sepolia. Use <code>chain:address</code> only for chain-specific or non-EVM destinations (Solana, Sui, Aptos, Starknet).</p>
    </> : <p className="field-hint">Cross-chain destinations require the V3 vault contract. This legacy vault can still update Stellar recipients and limits.</p>}
  </>;
}

function inputFor(kind: Exclude<DialogKind, "credentials">, data: FormData, detail?: VaultDetail, draft?: Policy): OperationInput {
  const value = (key: string) => String(data.get(key) ?? "");
  if (kind === "create" || kind === "configure") {
    const daily = data.has("daily") ? value("daily") : undefined;
    const policy = makePolicy({ mandate: value("mandate"), perPayment: value("perPayment"), daily, weekly: value("weekly"), lifetime: value("lifetime"), validUntil: value("validUntil"), recipients: value("recipients"), destinations: value("destinations") || undefined });
    if (kind === "configure") {
      const expectedVersion = Number(draft?.version);
      if (!Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 0xffffffff) {
        throw new Error("Close this draft and refresh the vault to get the current policy version.");
      }
      return { type: "configure", expectedVersion, ...policy };
    }
    const name = value("name").trim();
    if (!name) throw new Error("Enter an agent name.");
    return { name, ...policy };
  }
  if (kind === "fund" || kind === "withdraw") {
    const amount = positiveAmount(value("amount"));
    if (kind === "withdraw" && detail && amountUnits(amount)! > amountUnits(detail.balance)!) {
      throw new Error("Enter an amount within the current vault balance.");
    }
    return { type: kind, amount };
  }
  return { type: kind };
}

function OperationFields({ kind, detail, draft, seed, resuming, passkey, v3, destinationsEnabled, prefillName }: {
  kind: Exclude<DialogKind, "credentials">; detail?: VaultDetail; draft?: Policy; seed?: Policy; resuming: boolean;
  passkey: boolean; v3: boolean; destinationsEnabled: boolean; prefillName?: string;
}) {
  if (kind === "create" || kind === "configure") return <>
    {resuming ? <p className="dialog-copy">Signing this policy reopens the vault for the agent to request payments.</p> : null}
    <PolicyFields policy={kind === "create" ? seed : draft} create={kind === "create"}
      daily={kind === "create" ? (passkey || v3) : draft?.daily !== undefined}
      destinationsEnabled={destinationsEnabled} prefillName={kind === "create" ? prefillName : undefined} />
  </>;
  if (kind === "fund" || kind === "withdraw") return <>
    <p className="dialog-copy">{kind === "fund" ? `Transfer test USDC from your ${passkey ? "smart account" : "signed-in wallet"} to this vault.` : `Return USDC to your ${passkey ? "smart account" : "signed-in wallet"}. Vault balance is ${formatAmount(detail?.balance ?? "0")} USDC.`}</p>
    <label>Amount (USDC)<input name="amount" inputMode="decimal" maxLength={40} placeholder="0.00" required /></label>
  </>;
  const revoking = kind === "revoke";
  return <>
    <p className="dialog-copy">{revoking ? "Revoking stops agent spending and invalidates the current policy. You can still withdraw the remaining balance." : "Pausing blocks agent payments. You can resume by signing a new policy."}</p>
    {revoking ? <label className="check-field"><input type="checkbox" required />Revoke agent spending for this vault</label> : null}
  </>;
}

export function OperationDialog({ kind, detail, busy, onSubmit, onClose, passkey = false, v3 = false, seed, prefillName }: {
  kind: Exclude<DialogKind, "credentials">; detail?: VaultDetail; busy: string; onSubmit: (input: OperationInput) => Promise<void>; onClose: () => void;
  passkey?: boolean;
  v3?: boolean;
  seed?: Policy;
  prefillName?: string;
}) {
  const [error, setError] = useState("");
  const [draft] = useState(() => kind === "configure" ? detail?.policy : undefined);
  const status = detail?.agent.status;
  const reopening = kind === "configure" && (status === "paused" || status === "revoked");
  const destinationsEnabled = kind === "create" ? v3 : (detail?.policy.bridgeEnabled ?? v3);
  const title = reopening ? (status === "revoked" ? "Reactivate with policy" : "Resume with policy")
    : kind === "create" && seed ? "Create CCTP-enabled vault" : actionLabels[kind];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    try {
      await onSubmit(inputFor(kind, new FormData(event.currentTarget), detail, draft));
    } catch (failure) {
      setError(messageFrom(failure));
    }
  }
  return <Modal title={title} busy={Boolean(busy)} onClose={onClose}>
    <form onSubmit={submit}>
      <fieldset className="dialog-fields" disabled={Boolean(busy)}><OperationFields kind={kind} detail={detail} draft={draft} seed={seed}
        resuming={reopening} passkey={passkey} v3={v3} destinationsEnabled={destinationsEnabled} prefillName={prefillName} /></fieldset>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <footer className="dialog-footer"><button type="button" className="button secondary" disabled={Boolean(busy)} onClick={onClose}>Cancel</button>
        <button type="submit" className={`button ${kind === "revoke" ? "danger-button" : "primary"}`} disabled={Boolean(busy)}>{busy || (passkey ? "Sign with passkey" : "Sign transaction")}</button>
      </footer>
    </form>
  </Modal>;
}

export function CredentialsDialog({ vaultId, onClose }: { vaultId: string; onClose: () => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const secret = useRef<HTMLInputElement>(null);
  async function issue() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const credentials = await ownerApi.credentials(vaultId);
      setKey(credentials.apiKey);
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(key);
      setCopied(true);
    } catch {
      secret.current?.focus();
      secret.current?.select();
      setError("The key is selected. Use your clipboard shortcut to copy it.");
    }
  }
  return <Modal title={actionLabels.credentials} busy={busy} onClose={onClose}>
    <div className="dialog-fields">
      <p className="dialog-copy">{key ? "Copy this key now. It is shown only once." : "Issue a key for this vault. If a key already exists, it stops working immediately."}</p>
      {key ? <label>API key<input ref={secret} name="api-key" value={key} readOnly /></label> : null}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
    </div>
    <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>{key ? "Done" : "Cancel"}</button>
      {key ? <button type="button" className="button primary" onClick={copy}><Copy size={16} aria-hidden="true" />{copied ? "Copied" : "Copy key"}</button>
        : <button type="button" className="button primary" disabled={busy} onClick={issue}>{busy ? "Issuing key…" : "Issue new key"}</button>}
    </footer>
  </Modal>;
}
