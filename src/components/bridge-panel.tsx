import { ArrowLeftRight, ArrowUpRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { messageFrom, ownerApi } from "../lib/api";
import { bridgeProgress, transactionLink, verifiedExplorerUrl, withdrawalQuoteExpired, type BridgeDirection, type BridgeOwnerOperation, type BridgeRoute, type BridgeTransfer } from "../lib/bridge";
import type { BridgeAuthorization } from "../lib/owner-authorization";
import { amountUnits, formatAmount } from "../lib/values";
import { BridgeDialog } from "./bridge-dialog";

const stellarExplorer = "https://stellar.expert/explorer/testnet/tx/{hash}";

function TransferProgress({ transfer, route, onContinue, locked }: { transfer: BridgeTransfer; route?: BridgeRoute; onContinue: () => void; locked: boolean }) {
  const deposit = transfer.direction === "deposit";
  const from = deposit ? route?.transactionExplorer : stellarExplorer;
  const to = deposit ? stellarExplorer : route?.transactionExplorer;
  const source = transfer.sourceTransactionHash ? (from ? transactionLink(from, transfer.sourceTransactionHash) : undefined) ?? verifiedExplorerUrl(transfer.sourceExplorerUrl) : undefined;
  const destination = transfer.destinationTransactionHash ? (to ? transactionLink(to, transfer.destinationTransactionHash) : undefined) ?? verifiedExplorerUrl(transfer.destinationExplorerUrl) : undefined;
  const expired = withdrawalQuoteExpired(transfer);
  const status = expired ? "Withdrawal quote expired" : bridgeProgress[transfer.status === "complete" && !destination ? "minting" : transfer.status];
  const sourceVerified = transfer.status === "minting" || transfer.status === "complete";
  return <li className="bridge-transfer">
    <div><h3>{deposit ? "Deposit" : "Withdrawal"} · {route?.label ?? "External Testnet"}</h3><p>{formatAmount(transfer.amount)} USDC</p></div>
    <div className="bridge-transfer-status">
      <p role="status">{status}</p>
      <div className="bridge-receipts">
        {source ? <a href={source} target="_blank" rel="noreferrer">{sourceVerified ? "Source receipt" : "Source transaction"} <ArrowUpRight size={14} aria-hidden="true" /></a> : null}
        {destination ? <a href={destination} target="_blank" rel="noreferrer">{transfer.status === "complete" ? "Destination receipt" : "Destination transaction"} <ArrowUpRight size={14} aria-hidden="true" /></a> : null}
      </div>
      {!expired && transfer.status === "awaiting_signature" && (transfer.deposit || transfer.ownerOperation) ?
        <button type="button" className="button secondary small" disabled={locked} onClick={onContinue}>Continue transfer</button> : null}
    </div>
  </li>;
}

type Props = {
  vaultId: string; balance: string; revoked: boolean; locked: boolean; ownerBusy: string; onSettled: () => void;
  sign: (operation: BridgeOwnerOperation, intent: BridgeAuthorization, close: () => void) => Promise<void>;
};

export function BridgePanel({ vaultId, balance, revoked, locked, ownerBusy, onSettled, sign }: Props) {
  const [routes, setRoutes] = useState<BridgeRoute[]>([]);
  const [transfers, setTransfers] = useState<BridgeTransfer[]>([]);
  const [dialog, setDialog] = useState<{ direction: BridgeDirection; transferId?: string }>();
  const [routeError, setRouteError] = useState("");
  const [transferError, setTransferError] = useState("");
  const [revision, setRevision] = useState(0);
  const submissionRevision = useRef(0);

  useEffect(() => {
    const load = new AbortController();
    void ownerApi.bridgeRoutes(load.signal).then(({ routes }) => {
      if (!load.signal.aborted) {
        setRoutes(routes);
        setRouteError("");
      }
    }, (failure) => { if (!load.signal.aborted) setRouteError(messageFrom(failure)); });
    return () => load.abort();
  }, [revision]);

  useEffect(() => {
    const load = new AbortController();
    let timer: number | undefined;
    let completed = new Set<string>();
    let initial = true;
    async function refresh() {
      const requestedRevision = submissionRevision.current;
      try {
        const list = await ownerApi.bridgeTransfers(vaultId, load.signal);
        if (load.signal.aborted || submissionRevision.current !== requestedRevision) return;
        const confirmed = list.filter(({ status, destinationTransactionHash }) => status === "complete" && destinationTransactionHash);
        if (!initial && confirmed.some(({ id }) => !completed.has(id))) onSettled();
        completed = new Set(confirmed.map(({ id }) => id));
        initial = false;
        setTransfers(list);
        setTransferError("");
      } catch (failure) {
        if (!load.signal.aborted) setTransferError(messageFrom(failure));
      } finally {
        if (!load.signal.aborted) timer = window.setTimeout(() => void refresh(), 8_000);
      }
    }
    void refresh();
    return () => { load.abort(); window.clearTimeout(timer); };
  }, [onSettled, revision, vaultId]);

  const selectable = (direction: BridgeDirection) => routes.filter((route) => direction === "deposit" ? route.depositEnabled : route.withdrawEnabled);
  const deposit = selectable("deposit");
  const withdraw = selectable("withdraw");
  const shownRoutes = dialog ? selectable(dialog.direction) : [];
  const dialogTransfer = transfers.find(({ id }) => id === dialog?.transferId);
  const originalRoute = dialogTransfer && routes.find(({ domain }) => domain === dialogTransfer.domain);
  const dialogRoutes = originalRoute && !shownRoutes.some(({ domain }) => domain === originalRoute.domain)
    ? [originalRoute, ...shownRoutes] : shownRoutes;
  const error = routeError || transferError;

  function updateTransfer(entry: BridgeTransfer) {
    submissionRevision.current++;
    setTransfers((current) => [entry, ...current.filter(({ id }) => id !== entry.id)]);
    setDialog((current) => current && { ...current, transferId: entry.id });
  }

  return <section className="panel bridge-panel" aria-labelledby="bridge-title">
    <div className="section-heading"><span className="section-icon"><ArrowLeftRight size={20} aria-hidden="true" /></span>
      <div><h2 id="bridge-title">Cross-chain USDC</h2><p>Transfer USDC between this vault and a supported Circle CCTP test network.</p></div>
    </div>
    <div className="button-row">
      <button className="button secondary" type="button" disabled={locked || revoked || !deposit.length} onClick={() => setDialog({ direction: "deposit" })}>Fund from another chain</button>
      <button className="button secondary" type="button" disabled={locked || !amountUnits(balance) || !withdraw.length} onClick={() => setDialog({ direction: "withdraw" })}>Withdraw to another chain</button>
    </div>
    {error ? <div className="notice error" role="alert"><p>{error}</p><button type="button" className="button secondary small"
      onClick={() => { setRouteError(""); setTransferError(""); setRevision((value) => value + 1); }}>Retry bridge</button></div> : null}
    {routes.length && !deposit.length && !withdraw.length ? <p className="muted">Bridge routes are unavailable on this workspace.</p> : null}
    {routes.length && !withdraw.length ? <p className="muted">Cross-chain withdrawals are disabled until the destination route is verified live. Funding from an external chain remains available where enabled.</p> : null}
    {transfers.length ? <ul className="bridge-transfers">{transfers.map((transfer) => <TransferProgress key={transfer.id} transfer={transfer}
      route={routes.find(({ domain }) => domain === transfer.domain)} locked={locked} onContinue={() => setDialog({ direction: transfer.direction, transferId: transfer.id })} />)}</ul> : null}
    {dialog ? <BridgeDialog direction={dialog.direction} transfer={dialogTransfer} routes={dialogRoutes} vaultId={vaultId} balance={balance}
      ownerBusy={ownerBusy} onClose={() => setDialog(undefined)} sign={sign} onUpdate={updateTransfer} /> : null}
  </section>;
}
