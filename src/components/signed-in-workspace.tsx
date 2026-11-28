import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, messageFrom, ownerApi, type NetworkConfig, type SignedOperation, type VaultDetail, type VaultSummary } from "../lib/api";
import { signOwnerTransaction } from "../lib/wallet";
import { CredentialsDialog, OperationDialog, type OperationInput } from "./operation-dialog";
import { VaultView, type DialogKind } from "./vault-view";
import { NetworkNotes, Welcome, WorkspaceShell } from "./workspace-view";

type Notice = { tone: "success" | "error"; message: string };

const completed = { create: "Agent vault created.", fund: "Vault funded.", withdraw: "USDC withdrawn.", configure: "Spending policy updated.", pause: "Vault paused.", revoke: "Vault spending revoked.", rotate_executor: "Executor rotated." };
const terminalConfirmationErrors = new Set(["OWNER_TRANSACTION_FAILED", "OWNER_VERIFICATION_FAILED", "PREPARATION_EXPIRED", "SIGNED_XDR_CHANGED"]);
type Pending = { signed: SignedOperation; completion: string; created: boolean };

function useConfirmation({ onConfirmed }: { onConfirmed: (createdVaultId?: string) => void }) {
  const active = useRef(false);
  const [pending, setPending] = useState<Pending>();
  const [busy, setBusy] = useState("");
  const [pollError, setPollError] = useState("");
  const [notice, setNotice] = useState<Notice>();

  const confirm = useCallback(async (operation: Pending) => {
    setBusy("Checking Stellar confirmation…");
    setPollError("");
    try {
      const result = await ownerApi.confirm(operation.signed);
      if (result.status === "pending") return;
      if (result.status !== "confirmed") throw new Error("The workspace server has not confirmed this transaction. Check its status again.");
      setPending(undefined);
      setNotice({ tone: "success", message: operation.completion });
      onConfirmed(operation.created ? result.vaultId : undefined);
    } catch (failure) {
      if (failure instanceof ApiError && (terminalConfirmationErrors.has(failure.code) || [400, 403, 404, 410, 422].includes(failure.status))) {
        setPending(undefined);
        setNotice({ tone: "error", message: failure.message });
        onConfirmed();
      } else {
        setPollError(messageFrom(failure));
      }
    } finally {
      active.current = false;
      setBusy("");
    }
  }, [onConfirmed]);

  const retry = useCallback(() => {
    if (active.current || !pending) return;
    active.current = true;
    void confirm(pending);
  }, [confirm, pending]);

  useEffect(() => {
    if (!pending || busy || pollError) return;
    const timer = window.setTimeout(retry, 7000);
    return () => window.clearTimeout(timer);
  }, [busy, pending, pollError, retry]);

  async function submit(input: OperationInput, signing: { vaultId?: string; address: string; passphrase: string }, close: () => void) {
    if (active.current || pending) return;
    active.current = true;
    setNotice(undefined);
    setBusy("Preparing transaction…");
    try {
      const prepared = "name" in input ? await ownerApi.create(input) : await ownerApi.action(signing.vaultId!, input);
      setBusy("Confirm in your wallet…");
      const signedXdr = await signOwnerTransaction(prepared.xdr, signing.address, signing.passphrase);
      const created = "name" in input;
      const operation = { signed: { id: prepared.id, signedXdr }, completion: completed[created ? "create" : input.type], created };
      setPending(operation);
      close();
      await confirm(operation);
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  return { pending, busy, pollError, notice, retry, submit };
}

function useVaults() {
  const [list, setList] = useState<VaultSummary[]>();
  const [detail, setDetail] = useState<VaultDetail>();
  const [selected, setSelected] = useState<string>();
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [listError, setListError] = useState("");
  const [detailError, setDetailError] = useState("");
  const vaultId = list?.find((vault) => vault.vaultId === selected)?.vaultId ?? list?.[0]?.vaultId;

  useEffect(() => {
    const load = new AbortController();
    void ownerApi.vaults(load.signal).then((value) => {
      if (load.signal.aborted) return;
      setList(value);
      setSelected((current) => current ?? value[0]?.vaultId);
    }, (failure) => {
      if (!load.signal.aborted) { setListError(messageFrom(failure)); setRefreshing(false); }
    });
    return () => load.abort();
  }, [revision]);

  useEffect(() => {
    if (!vaultId) return;
    const load = new AbortController();
    let timer: number | undefined;
    async function loadVault(id: string, initial: boolean) {
      try {
        if (initial || document.visibilityState === "visible") {
          const value = await ownerApi.detail(id, load.signal);
          if (!load.signal.aborted) { setDetail(value); setDetailError(""); }
        }
      } catch (failure) {
        if (!load.signal.aborted) setDetailError(messageFrom(failure));
      } finally {
        if (!load.signal.aborted) {
          setRefreshing(false);
          timer = window.setTimeout(() => void loadVault(id, false), 12_000);
        }
      }
    }
    void loadVault(vaultId, true);
    return () => { window.clearTimeout(timer); load.abort(); };
  }, [vaultId, revision]);

  const refresh = useCallback((createdVaultId?: string) => {
    if (createdVaultId) setSelected(createdVaultId);
    setListError("");
    setDetailError("");
    setRevision((current) => current + 1);
  }, []);

  return { list, detail: detail?.agent.vaultId === vaultId ? detail : undefined, vaultId, select: setSelected,
    refreshing, error: listError || detailError, refresh,
    refreshVisible: () => { setRefreshing(true); refresh(); },
  };
}

export function SignedInWorkspace({ address, config, logout, logoutBusy, alert }: {
  address: string; config: NetworkConfig; logout: () => void; logoutBusy: boolean; alert: ReactNode;
}) {
  const vaults = useVaults();
  const [dialog, setDialog] = useState<DialogKind>();
  const operation = useConfirmation({ onConfirmed: vaults.refresh });
  const locked = Boolean(operation.busy || operation.pending || logoutBusy);
  const close = () => setDialog(undefined);

  return <WorkspaceShell address={address} logout={logout} logoutBusy={logoutBusy || Boolean(operation.busy)}
    list={vaults.list} selected={vaults.vaultId} canCreate={Boolean(vaults.list?.length)} createDisabled={locked} create={() => setDialog("create")} select={vaults.select}>
    {alert}
    {operation.notice ? <p className={`notice ${operation.notice.tone}`} role={operation.notice.tone === "error" ? "alert" : "status"}>{operation.notice.message}</p> : null}
    {operation.pending ? <div className="notice pending" role="status">
      <div><strong>Stellar confirmation pending</strong><p>{operation.pollError || "Checking the signed transaction on Stellar."}</p></div>
      <button className="button secondary small" type="button" disabled={Boolean(operation.busy)} onClick={operation.retry}>{operation.busy ? "Checking…" : "Check status"}</button>
    </div> : null}
    {vaults.error ? <div className="notice error" role="alert"><p>{vaults.error}</p><button className="button secondary small" type="button" onClick={() => vaults.refresh()}>Retry</button></div> : null}
    {vaults.detail ? <VaultView detail={vaults.detail} onAction={setDialog} locked={locked} onRefresh={vaults.refreshVisible} refreshing={vaults.refreshing} />
      : vaults.list?.length === 0 ? <Welcome signedIn onAction={() => setDialog("create")} disabled={locked} />
      : <div className="loading-view"><h1>Agent vaults</h1>{vaults.error ? null : <p role="status">Loading {vaults.vaultId ? "vault" : "your vaults"}…</p>}</div>}
    <NetworkNotes config={config} />
    {dialog === "credentials" && vaults.detail ? <CredentialsDialog vaultId={vaults.detail.agent.vaultId} onClose={close} /> : null}
    {dialog && dialog !== "credentials" ? <OperationDialog kind={dialog} detail={vaults.detail} busy={operation.busy} onClose={close}
      onSubmit={(input) => operation.submit(input, { vaultId: vaults.vaultId, address, passphrase: config.networkPassphrase }, close)} /> : null}
  </WorkspaceShell>;
}
