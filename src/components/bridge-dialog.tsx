import { useRef, useState, type FormEvent } from "react";
import { ApiError, messageFrom, ownerApi } from "../lib/api";
import { bridgeAmount, bridgeRecipientBytes, formatCctpUnits, withdrawalQuoteExpired, type BridgeDirection, type BridgeOwnerOperation, type BridgeRequest, type BridgeRoute, type BridgeTransfer } from "../lib/bridge";
import { walletActivityMessage, walletSubmission } from "../lib/bridge-journal";
import type { BridgeAuthorization } from "../lib/owner-authorization";
import { amountUnits, formatAmount } from "../lib/values";
import { Modal } from "./operation-dialog";

type Props = {
  direction: BridgeDirection; vaultId: string; balance: string; routes: BridgeRoute[];
  transfer?: BridgeTransfer; ownerBusy: string; onClose: () => void; onUpdate: (transfer: BridgeTransfer) => void;
  sign: (operation: BridgeOwnerOperation, intent: BridgeAuthorization, close: () => void) => Promise<void>;
};

function sameAddress(a: string, b: string, route: BridgeRoute) {
  return bridgeRecipientBytes(route.family, a) === bridgeRecipientBytes(route.family, b);
}

export function BridgeDialog({ direction, vaultId, balance, routes, transfer: prepared, ownerBusy, onClose, onUpdate, sign }: Props) {
  const [domain, setDomain] = useState(prepared?.domain ?? routes.find(({ domain }) => domain === 6)?.domain ?? routes[0]?.domain);
  const [address, setAddress] = useState("");
  const [sourceHash, setSourceHash] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const running = useRef(false);
  const request = useRef<{ draft: string; idempotencyKey: string }>(null);
  const route = routes.find((candidate) => candidate.domain === domain);
  const deposit = direction === "deposit";
  const expired = prepared && withdrawalQuoteExpired(prepared);
  const pending = busy || ownerBusy;
  const recipient = prepared?.destinationAddress ?? address;
  const submission = prepared?.deposit?.family === "evm" ? walletSubmission(prepared.id) : undefined;
  const broadcastHash = submission?.status === "broadcast" ? submission.hash : undefined;
  const trackingHash = broadcastHash ?? sourceHash;

  async function run(label: string, action: () => Promise<void>) {
    if (running.current || pending) return;
    running.current = true;
    setBusy(label);
    setError("");
    try {
      await action();
    } catch (failure) {
      if (failure instanceof ApiError && failure.code === "CCTP_QUOTE_EXPIRED") request.current = null;
      setError(messageFrom(failure));
    } finally {
      running.current = false;
      setBusy("");
    }
  }

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void run("Preparing transfer…", async () => {
      if (!route) throw new Error("Choose an available chain.");
      const amount = bridgeAmount(String(data.get("amount") ?? ""));
      if (!deposit && amountUnits(amount)! > amountUnits(balance)!) {
        throw new Error("Enter an amount within the current vault balance.");
      }
      const destination = address.trim();
      bridgeRecipientBytes(route.family, destination);
      const input = direction === "deposit" ? { direction, sourceAddress: destination } : { direction, recipient: destination };
      const draft = JSON.stringify([input, route.domain, amount]);
      if (request.current?.draft !== draft) request.current = { draft, idempotencyKey: crypto.randomUUID() };
      const body: BridgeRequest = { ...input, amount, domain: route.domain, idempotencyKey: request.current.idempotencyKey };
      const result = await ownerApi.prepareBridge(vaultId, body);
      const counterpart = result.direction === "deposit" ? result.deposit?.intent.sourceAddress : result.destinationAddress;
      if (result.vaultId !== vaultId || result.direction !== direction || result.domain !== route.domain ||
          amountUnits(result.amount) !== amountUnits(amount) || !counterpart || !sameAddress(counterpart, destination, route)) {
        throw new Error("The quote does not match the transfer you requested.");
      }
      onUpdate(result);
    });
  }

  async function track(transfer: BridgeTransfer, hash: string) {
    const result = await ownerApi.submitBridge(vaultId, transfer.id, hash);
    onUpdate(result);
    onClose();
  }

  function payFromWallet() {
    void run("Opening source wallet…", async () => {
      if (!prepared || !route) return;
      const hash = await (await import("../lib/bridge-wallet")).sendEvmDeposit(prepared, route, setBusy);
      setSourceHash(hash);
      setBusy("Saving the source transaction…");
      await track(prepared, hash);
    });
  }

  function signWithdrawal() {
    void run("Preparing passkey confirmation…", async () => {
      const operation = prepared?.ownerOperation;
      if (!route || !prepared || !operation || operation.validUntil * 1000 <= Date.now()) {
        throw new Error("This withdrawal is no longer ready to sign. Prepare a new quote.");
      }
      if (bridgeRecipientBytes(route.family, recipient) !== operation.mintRecipient.toLowerCase() ||
          BigInt(operation.maxFeeUnits) !== BigInt(prepared.quote.maxFeeUnits) * 10n) {
        throw new Error("The authorization does not match the withdrawal quote.");
      }
      await sign(operation, {
        type: "bridge_withdraw", vaultId, domain: route.domain, amount: prepared.amount,
        transferId: prepared.id, mintRecipient: operation.mintRecipient,
        maxFeeUnits: operation.maxFeeUnits, validUntil: operation.validUntil,
      }, onClose);
    });
  }

  const title = deposit ? "Fund from another chain" : "Withdraw to another chain";
  return <Modal title={title} busy={Boolean(pending)} onClose={onClose}>
    {prepared && route ? <>
      <div className="dialog-fields">
        <p className="dialog-copy">{deposit ? `${route.label} to Stellar Testnet` : `Stellar Testnet to ${route.label}`}</p>
        <dl className="bridge-quote">
          <div><dt>Transfer amount</dt><dd>{formatCctpUnits(prepared.quote.amountUnits)} USDC</dd></div>
          <div><dt>Maximum CCTP fee</dt><dd>{formatCctpUnits(prepared.quote.maxFeeUnits)} USDC</dd></div>
          <div><dt>Minimum delivered</dt><dd>{formatCctpUnits(prepared.quote.netAmountUnits)} USDC</dd></div>
          <div><dt>Network fees</dt><dd>{deposit ? "Check source gas or sponsorship in your wallet" : "Sponsored by Stellar Policy Pay"}</dd></div>
          <div><dt>Destination</dt><dd><code>{deposit ? vaultId : recipient}</code></dd></div>
        </dl>
        {expired ? <p role="status">This withdrawal quote expired. Close it and request a fresh quote.</p>
          : prepared.status !== "awaiting_signature" ? <p role="status">The transfer was already submitted. Follow its progress in the workspace.</p> : null}
        {deposit && prepared.deposit && prepared.status === "awaiting_signature" ? <>
          <p className="dialog-copy">{prepared.deposit.family === "evm"
            ? "Your source wallet approves and sends the Circle transfer. The workspace tracks its arrival on Stellar."
            : `Use the prepared instructions with your ${route.label} wallet. Paste the source transaction ID after sending.`}</p>
          {submission?.status === "sending" ? <p role="status">{walletActivityMessage}</p> : null}
          <details className="bridge-handoff" open={prepared.deposit.family !== "evm" || Boolean(submission) || Boolean(sourceHash)}>
            <summary>Track a transfer sent from your wallet</summary>
            {submission ? null : <a href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(prepared.deposit, null, 2))}`}
              download="cctp-deposit.json" className="button secondary small">Download prepared deposit</a>}
            <label>Source transaction ID<input value={trackingHash} maxLength={128} onChange={(event) => setSourceHash(event.target.value)}
              disabled={Boolean(pending)} readOnly={Boolean(broadcastHash)} /></label>
            <button type="button" className="button secondary small" disabled={Boolean(pending) || !trackingHash.trim()}
              onClick={() => void run("Tracking source transaction…", () => track(prepared, trackingHash.trim()))}>Track source transaction</button>
          </details>
        </> : null}
        {!!error && <p className="form-error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer">
        <button type="button" className="button secondary" disabled={Boolean(pending)} onClick={onClose}>Close</button>
        {!expired && prepared.status === "awaiting_signature" && (deposit
          ? prepared.deposit?.family === "evm" && !trackingHash && submission?.status !== "sending" ? <button type="button" className="button primary" disabled={Boolean(pending)}
            onClick={payFromWallet}>{pending || (submission?.status === "sponsored" ? "Check wallet status" : "Send from EVM wallet")}</button> : null
          : <button type="button" className="button primary" disabled={Boolean(pending) || !prepared.ownerOperation} onClick={signWithdrawal}>{ownerBusy || busy || "Sign with passkey"}</button>)}
      </footer>
    </> : <form onSubmit={review}>
      <fieldset className="dialog-fields" disabled={Boolean(pending)}>
        <p className="dialog-copy">{deposit ? "Deposit Testnet USDC into this vault through Circle CCTP." : `Available to withdraw: ${formatAmount(balance)} USDC. The workspace sponsors the Stellar burn fee.`}</p>
        <label>{deposit ? "Source chain" : "Destination chain"}<select value={domain ?? ""} onChange={(event) => { setDomain(Number(event.target.value)); setAddress(""); }}>
          {routes.map((option) => <option key={option.domain} value={option.domain}>{option.label}</option>)}
        </select></label>
        <label>{deposit ? "Source wallet address" : route?.family === "solana" ? "Recipient USDC token account" : route?.family === "evm" ? "Recipient EVM wallet address" : "Recipient address"}
          <input value={address} maxLength={128} onChange={(event) => setAddress(event.target.value)} required spellCheck={false} autoComplete="off"
            placeholder={deposit ? "Address on the source chain" : route?.family === "evm" ? "0x… 20-byte EVM wallet address" : "Address on the destination chain"}
            aria-describedby={deposit ? undefined : "bridge-recipient-help"} />
        </label>
        {deposit ? null : <p id="bridge-recipient-help" className="field-hint">USDC arrives on {route?.label ?? "the destination chain"} at this exact address. Do not use a Stellar G… or C… address here.</p>}
        {deposit && route?.family === "evm" ? <button className="button secondary small" type="button" onClick={() => void run("Opening EVM wallet…", async () => {
          setAddress(await (await import("../lib/bridge-wallet")).connectEvmWallet());
        })}>Connect EVM wallet</button> : null}
        <label>Amount (USDC)<input name="amount" inputMode="decimal" maxLength={40} placeholder="0.00" required /></label>
        {!!error && <p className="form-error" role="alert">{error}</p>}
      </fieldset>
      <footer className="dialog-footer">
        <button type="button" className="button secondary" disabled={Boolean(pending)} onClick={onClose}>Cancel</button>
        <button type="submit" className="button primary" disabled={Boolean(pending) || !route}>{pending || "Review transfer"}</button>
      </footer>
    </form>}
  </Modal>;
}
