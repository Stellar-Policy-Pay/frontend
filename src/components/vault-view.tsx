import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, KeyRound, LockKeyhole, Pause, PencilLine, RefreshCw, ShieldCheck } from "lucide-react";
import type { Policy, VaultDetail } from "../lib/api";
import { amountUnits, dateLabel, formatAmount, shorten } from "../lib/values";
import { Payments } from "./payments";
import { VaultBadge } from "./workspace-view";

export type DialogKind = "create" | "fund" | "withdraw" | "configure" | "pause" | "revoke" | "credentials";

export function VaultView({ detail, onAction, onRefresh, refreshing, locked }: {
  detail: VaultDetail; onAction: (kind: DialogKind) => void; onRefresh: () => void; refreshing: boolean; locked: boolean;
}) {
  const { agent, policy, balance, dailySpent, weeklySpent, totalSpent, payments } = detail;
  const revoked = agent.status === "revoked";
  return <>
    <header className="vault-heading">
      <div><div className="vault-title"><h1>{agent.name}</h1><VaultBadge status={agent.status} /></div>
        <a className="address-link" title={agent.vaultId} href={`https://stellar.expert/explorer/testnet/contract/${encodeURIComponent(agent.vaultId)}`} target="_blank" rel="noreferrer"><code>{shorten(agent.vaultId)}</code><ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
      <button className="button secondary" type="button" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} aria-hidden="true" />{refreshing ? "Refreshing…" : "Refresh"}</button>
    </header>
    <section className="balance-panel" aria-labelledby="balance-title">
      <div className="balance-main">
        <h2 id="balance-title">Vault balance</h2>
        <p className="balance-amount">{formatAmount(balance)} <span>USDC</span></p>
        <div className="button-row">
          {revoked ? null : <button className="button primary" type="button" disabled={locked} onClick={() => onAction("fund")}><ArrowDownToLine size={17} aria-hidden="true" />Fund vault</button>}
          <button className="button on-dark" type="button" disabled={locked || !amountUnits(balance)} onClick={() => onAction("withdraw")}><ArrowUpFromLine size={17} aria-hidden="true" />Withdraw</button>
        </div>
      </div>
      <div className="balance-usage">
        {policy.daily !== undefined && dailySpent !== undefined ? <Usage label="Daily spend" spent={dailySpent} limit={policy.daily} /> : null}
        <Usage label="Weekly spend" spent={weeklySpent} limit={policy.weekly} />
        <Usage label="Lifetime spend" spent={totalSpent} limit={policy.lifetime} />
      </div>
    </section>
    <div className="vault-panels">
      <PolicyPanel detail={detail} disabled={locked} onAction={onAction} />
      <AccessPanel status={agent.status} locked={locked} onAction={onAction} />
    </div>
    <Payments payments={payments} />
  </>;
}

function Usage({ label, spent, limit }: { label: string; spent: string; limit: string }) {
  const cap = amountUnits(limit) || 1n;
  const usage = Number(((amountUnits(spent) ?? 0n) * 10_000n) / cap) / 100;
  return <div className="usage">
    <h3>{label}</h3>
    <p><strong>{formatAmount(spent)}</strong> / {formatAmount(limit)} USDC</p>
    <progress aria-label={label} max={100} value={Math.min(100, usage)} />
  </div>;
}

function PolicyMeta({ policy }: { policy: Policy }) {
  return <>
    <dl className="policy-facts">
      <div><dt>Per payment</dt><dd>{formatAmount(policy.perPayment)} USDC</dd></div>
      <div><dt>Expires</dt><dd><time dateTime={policy.validUntil}>{dateLabel(policy.validUntil)}</time></dd></div>
    </dl>
    <details className="recipient-list"><summary>Allowed recipients <span>{policy.recipients.length}</span></summary>
      <ul>{policy.recipients.map((recipient) => <li key={recipient}><code>{recipient}</code></li>)}</ul>
    </details>
  </>;
}

function PolicyPanel({ detail, disabled, onAction }: { detail: VaultDetail; disabled: boolean; onAction: (kind: DialogKind) => void }) {
  const { agent, policy } = detail;
  const expired = new Date(policy.validUntil).getTime() <= Date.now();
  const editLabel = agent.status === "paused" ? "Resume with policy" : agent.status === "revoked" ? "Reactivate with policy" : "Edit policy";
  return <section className="panel" aria-labelledby="policy-title">
    <div className="section-heading"><span className="section-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
      <div><h2 id="policy-title">Spending policy</h2><p>Version {policy.version}{expired ? " · Expired" : ""}</p></div>
      <button className="button secondary small" type="button" disabled={disabled} onClick={() => onAction("configure")}><PencilLine size={15} aria-hidden="true" />{editLabel}</button>
    </div>
    {policy.synchronized === false ? <p className="notice pending" role="status">The on-chain policy changed. Review and save the policy in this workspace before the agent submits new payments.</p> : null}
    <div className="mandate"><h3>Mandate</h3><p>{policy.textAvailable === false ? "Mandate text is unavailable for this on-chain version." : policy.mandate}</p></div>
    <PolicyMeta policy={policy} />
  </section>;
}

function AccessPanel({ status, locked, onAction }: { status: VaultDetail["agent"]["status"]; locked: boolean; onAction: (kind: DialogKind) => void }) {
  return <section className="panel access-panel" aria-labelledby="access-title">
    <div className="section-heading"><span className="section-icon"><KeyRound size={20} aria-hidden="true" /></span><div><h2 id="access-title">Agent access</h2><p>Credentials and vault controls</p></div></div>
    {status === "revoked" ? <p className="muted">Vault spending is revoked. You can still withdraw the balance.</p> : <>
      <p className="muted">Issue a vault-scoped key for your agent. Rotating it replaces the previous key.</p>
      <button className="button secondary" type="button" disabled={locked} onClick={() => onAction("credentials")}><KeyRound size={16} aria-hidden="true" />Issue or rotate key</button>
      <div className="access-controls">
        {status === "active" ? <button className="button text-button" type="button" disabled={locked} onClick={() => onAction("pause")}><Pause size={15} aria-hidden="true" />Pause</button> : null}
        <button className="button text-button danger" type="button" disabled={locked} onClick={() => onAction("revoke")}><LockKeyhole size={15} aria-hidden="true" />Revoke</button>
      </div>
    </>}
  </section>;
}
