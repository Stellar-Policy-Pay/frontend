import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, messageFrom, ownerApi, type NetworkConfig, type OwnerSession, type Policy, type PreparedOperation, type SignedOperation, type VaultDetail, type VaultSummary } from "../lib/api";
import type { OwnerAuthorizationIntent } from "../lib/owner-authorization";
import { signOwnerTransaction } from "../lib/wallet";
import { BridgePanel } from "./bridge-panel";
import { CredentialsDialog, OperationDialog, type OperationInput } from "./operation-dialog";
import { TelegramLink } from "./telegram-link";
import { VaultView, type DialogKind } from "./vault-view";
import { NetworkNotes, Welcome, WorkspaceShell } from "./workspace-view";

type Notice = { tone: "success" | "error"; message: string };
type HandleUnauthorized = (failure: unknown) => boolean;

const completed = { create: "Agent vault created.", fund: "Vault funded.", withdraw: "USDC withdrawn.", configure: "Spending policy updated.", pause: "Vault paused.", revoke: "Vault spending revoked.", rotate_executor: "Executor rotated." };
const terminalConfirmationErrors = new Set(["OWNER_TRANSACTION_FAILED", "OWNER_VERIFICATION_FAILED", "PREPARATION_EXPIRED", "SIGNED_XDR_CHANGED"]);
type Pending = { signed: SignedOperation; completion: string; created: boolean };

function useConfirmation({ config, session, onConfirmed, onUnauthorized }: {
  config: NetworkConfig; session: OwnerSession; onConfirmed: (createdVaultId?: string) => void; onUnauthorized: HandleUnauthorized;
}) {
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
      if (onUnauthorized(failure)) return;
      if (failure instanceof ApiError && (failure.status === 503 || failure.status === 429)) {
        setPollError("");
        return;
      }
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
  }, [onConfirmed, onUnauthorized]);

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

  async function submit(prepare: () => Promise<PreparedOperation>, intent: OwnerAuthorizationIntent, completion: string, close: () => void) {
    if (active.current || pending) return;
    active.current = true;
    setNotice(undefined);
    setBusy("Preparing transaction…");
    try {
      const prepared = await prepare();
      const passkey = session.address.startsWith("C");
      setBusy(passkey ? "Confirm with your passkey…" : "Confirm in your wallet…");
      const signed = passkey
        ? await (await import("../lib/passkey-signing")).signPasskeyOwnerOperation(prepared, session, config, intent)
        : { id: prepared.id, signedXdr: await signOwnerTransaction(prepared.xdr, session.address, config.networkPassphrase) };
      const operation = { signed, completion, created: intent.type === "setup" };
      setPending(operation);
      close();
      await confirm(operation);
    } catch (failure) {
      if (!onUnauthorized(failure)) throw failure;
    } finally {
      active.current = false;
      setBusy("");
    }
  }

  return { pending, busy, pollError, notice, retry, submit };
}

function useVaults(onUnauthorized: HandleUnauthorized) {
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
      if (!load.signal.aborted && !onUnauthorized(failure)) { setListError(messageFrom(failure)); setRefreshing(false); }
    });
    return () => load.abort();
  }, [onUnauthorized, revision]);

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
        if (!load.signal.aborted && !onUnauthorized(failure)) setDetailError(messageFrom(failure));
      } finally {
        if (!load.signal.aborted) {
          setRefreshing(false);
          timer = window.setTimeout(() => void loadVault(id, false), 12_000);
        }
      }
    }
    void loadVault(vaultId, true);
    return () => { window.clearTimeout(timer); load.abort(); };
  }, [onUnauthorized, revision, vaultId]);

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

export function SignedInWorkspace({ session, config, logout, logoutBusy, alert, telegramCode, dismissTelegram, onSessionLost }: {
  session: OwnerSession; config: NetworkConfig; logout: () => void; logoutBusy: boolean; alert: ReactNode;
  telegramCode?: string; dismissTelegram: () => void; onSessionLost: (session: OwnerSession, notice: string) => void;
}) {
  const onUnauthorized = useCallback((failure: unknown) => {
    if (!(failure instanceof ApiError && failure.status === 401)) return false;
    if (failure.code === "UNAUTHORIZED") onSessionLost(session, "Your session expired. Sign in again.");
    else if (failure.code === "OWNER_SESSION_CHANGED") onSessionLost(session, "Your owner session changed. Sign in again.");
    else return false;
    return true;
  }, [onSessionLost, session]);
  const vaults = useVaults(onUnauthorized);
  const [dialog, setDialog] = useState<DialogKind>();
  const [createSeed, setCreateSeed] = useState<Policy>();
  const operation = useConfirmation({ config, session, onConfirmed: vaults.refresh, onUnauthorized });
  const locked = Boolean(operation.busy || operation.pending || logoutBusy);
  const close = () => setDialog(undefined);
  const passkey = Boolean(config.fullOrbit?.passkeys && session.address.startsWith("C"));
  const openCreate = (seed?: Policy) => { setCreateSeed(seed); setDialog("create"); };
  const openAction = (kind: DialogKind) => { if (kind === "create") openCreate(); else setDialog(kind); };

  async function submit(input: OperationInput) {
    if ("name" in input) return operation.submit(() => ownerApi.create(input, session.address), { type: "setup", policy: input }, completed.create, close);
    const id = vaults.vaultId;
    if (!id) throw new Error("Choose a vault for this action.");
    try {
      await operation.submit(() => ownerApi.action(id, input), { ...input, vaultId: id }, completed[input.type], close);
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "POLICY_CHANGED") vaults.refresh();
      throw failure;
    }
  }

  return <WorkspaceShell address={session.address} logout={logout} logoutBusy={logoutBusy || Boolean(operation.busy)}
    list={vaults.list} selected={vaults.vaultId} canCreate={Boolean(vaults.list?.length)} createDisabled={locked} create={() => openCreate()} select={vaults.select}>
    {alert}
    {config.fullOrbit?.telegramBot ? <TelegramLink bot={config.fullOrbit.telegramBot} code={telegramCode} owner={session.address}
      dismiss={dismissTelegram} onUnauthorized={onUnauthorized} /> : null}
    {operation.notice ? <p className={`notice ${operation.notice.tone}`} role={operation.notice.tone === "error" ? "alert" : "status"}>{operation.notice.message}</p> : null}
    {operation.pending ? <div className="notice pending" role="status">
      <div><strong>Stellar confirmation pending</strong><p>{operation.pollError || "Checking the signed transaction on Stellar."}</p></div>
      <button className="button secondary small" type="button" disabled={Boolean(operation.busy)} onClick={operation.retry}>{operation.busy ? "Checking…" : "Check status"}</button>
    </div> : null}
    {vaults.error ? <div className="notice error" role="alert"><p>{vaults.error}</p><button className="button secondary small" type="button" onClick={() => vaults.refresh()}>Retry</button></div> : null}
    {vaults.detail ? <VaultView detail={vaults.detail} onAction={openAction} locked={locked} onRefresh={vaults.refreshVisible} refreshing={vaults.refreshing}
      onReplace={vaults.detail.policy.bridgeEnabled === false ? () => openCreate(vaults.detail!.policy) : undefined}
      bridgePanel={vaults.detail.policy.daily && passkey && config.fullOrbit?.bridge ? <BridgePanel key={vaults.detail.agent.vaultId}
        vaultId={vaults.detail.agent.vaultId} balance={vaults.detail.balance} revoked={vaults.detail.agent.status === "revoked"}
        locked={locked} ownerBusy={operation.busy} onSettled={vaults.refresh}
        sign={(prepared, intent, closeDialog) => operation.submit(async () => prepared, intent, "Stellar withdrawal confirmed. Circle will relay the USDC to your destination.", closeDialog)} /> : undefined} />
      : vaults.list?.length === 0 ? <Welcome signedIn onAction={() => openCreate()} disabled={locked} />
      : <div className="loading-view"><h1>Agent vaults</h1>{vaults.error ? null : <p role="status">Loading {vaults.vaultId ? "vault" : "your vaults"}…</p>}</div>}
    <NetworkNotes config={config} />
    {dialog === "credentials" && vaults.detail ? <CredentialsDialog vaultId={vaults.detail.agent.vaultId} onClose={close} /> : null}
    {dialog && dialog !== "credentials" ? <OperationDialog kind={dialog} detail={vaults.detail} busy={operation.busy} onClose={close}
      onSubmit={submit} passkey={passkey} v3={Boolean(config.fullOrbit?.v3)}
      seed={dialog === "create" ? createSeed : undefined}
      prefillName={dialog === "create" && createSeed && vaults.detail ? `${vaults.detail.agent.name} CCTP` : undefined} /> : null}
  </WorkspaceShell>;
}
