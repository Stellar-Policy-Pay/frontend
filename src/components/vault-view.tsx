import { ArrowDownToLine, ArrowUpFromLine, ArrowUpRight, BarChart3, History, KeyRound, LockKeyhole, Pause, PencilLine, RefreshCw, ShieldCheck, Wallet } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { Payment, Policy, VaultDetail } from "../lib/api";
import { destinationSummaries } from "../lib/chains";
import { amountUnits, dateLabel, formatAmount, formatUnits, shorten } from "../lib/values";
import { PaymentBadge, paymentStatusLabels, Payments } from "./payments";
import { VaultBadge } from "./workspace-view";

export type DialogKind = "create" | "fund" | "withdraw" | "configure" | "pause" | "revoke" | "credentials";
type Section = "funding" | "policy" | "history" | "stats";
const sections: Array<{ id: Section; label: string; icon: typeof Wallet }> = [
  { id: "funding", label: "Funding & access", icon: Wallet },
  { id: "policy", label: "Policy", icon: ShieldCheck },
  { id: "history", label: "Request history", icon: History },
  { id: "stats", label: "Statistics", icon: BarChart3 },
];

export function VaultView({ detail, onAction, onRefresh, refreshing, locked, bridgePanel, onReplace }: {
  detail: VaultDetail; onAction: (kind: DialogKind) => void; onRefresh: () => void; refreshing: boolean; locked: boolean;
  bridgePanel?: ReactNode;
  onReplace?: () => void;
}) {
  const [section, setSection] = useState<Section>("funding");
  const { agent, policy, balance, dailySpent, weeklySpent, totalSpent, payments } = detail;
  const revoked = agent.status === "revoked";
  return <>
    <header className="vault-heading">
      <div><div className="vault-title"><h1>{agent.name}</h1><VaultBadge status={agent.status} /></div>
        <a className="address-link" title={agent.vaultId} href={`https://stellar.expert/explorer/testnet/contract/${encodeURIComponent(agent.vaultId)}`} target="_blank" rel="noreferrer"><code>{shorten(agent.vaultId)}</code><ArrowUpRight size={14} aria-hidden="true" /></a>
      </div>
      <button className="button secondary" type="button" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} aria-hidden="true" />{refreshing ? "Refreshing…" : "Refresh"}</button>
    </header>
    <nav className="workspace-tabs" role="tablist" aria-label="Vault sections">
      {sections.map(({ id, label, icon: Icon }) => <button key={id} id={`vault-tab-${id}`} type="button" role="tab"
        aria-selected={section === id} aria-controls={`vault-panel-${id}`} className={section === id ? "active" : ""}
        onClick={() => setSection(id)}><Icon size={16} aria-hidden="true" />{label}
        {id === "history" && payments.length ? <span className="tab-count">{payments.length}</span> : null}</button>)}
    </nav>
    <div id={`vault-panel-${section}`} role="tabpanel" aria-labelledby={`vault-tab-${section}`} className="vault-tab-panel">
      {section === "funding" ? <>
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
        <div className="vault-panels funding-panels">
          <AccessPanel status={agent.status} locked={locked} onAction={onAction} />
          <section className="panel funding-panel" aria-labelledby="funding-title">
            <div className="section-heading"><span className="section-icon"><Wallet size={20} aria-hidden="true" /></span>
              <div><h2 id="funding-title">Funding & withdrawal</h2><p>Stellar transfers and Circle CCTP routes</p></div>
            </div>
            <p className="muted">Fund this vault from your signed-in wallet, return USDC to it, or move USDC across supported test networks. Cross-chain withdrawals require a passkey vault and an enabled CCTP route.</p>
            <p className="field-hint">Sending USDC to an EVM or other-chain wallet? Add it under <strong>Policy → Cross-chain destinations</strong> so the agent can pay it over CCTP, or use <strong>Withdraw to another chain</strong> below for an owner withdrawal.</p>
            <a className="text-link" href="/docs#quickstart">Funding walkthrough <ArrowUpRight size={14} aria-hidden="true" /></a>
          </section>
        </div>
        {bridgePanel}
      </> : null}
      {section === "policy" ? <PolicyPanel detail={detail} disabled={locked} onAction={onAction} onReplace={onReplace} /> : null}
      {section === "history" ? <Payments payments={payments} /> : null}
      {section === "stats" ? <StatsPanel detail={detail} /> : null}
    </div>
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
  const destinations = policy.destinations ?? [];
  const summaries = destinationSummaries(destinations);
  const legacy = policy.bridgeEnabled === false;
  return <>
    <dl className="policy-facts">
      <div><dt>Per payment</dt><dd>{formatAmount(policy.perPayment)} USDC</dd></div>
      <div><dt>Expires</dt><dd><time dateTime={policy.validUntil}>{dateLabel(policy.validUntil)}</time></dd></div>
    </dl>
    <details className="recipient-list"><summary>Allowed recipients <span>{policy.recipients.length}</span></summary>
      <ul>{policy.recipients.map((recipient) => <li key={recipient}><code>{recipient}</code></li>)}</ul>
    </details>
    <details className="recipient-list"><summary>Cross-chain destinations <span>{summaries.length}</span></summary>
      {summaries.length ? <ul>{summaries.map((destination) => <li key={`${destination.label}:${destination.address}`}><strong>{destination.label}</strong> <code>{destination.address}</code></li>)}</ul>
        : legacy ? <p className="muted">This legacy vault contract does not support cross-chain destinations.</p>
          : <p className="muted">No cross-chain destinations configured. Add one when editing the policy so the agent can deliver USDC on another CCTP chain.</p>}
    </details>
  </>;
}

function PolicyPanel({ detail, disabled, onAction, onReplace }: {
  detail: VaultDetail; disabled: boolean; onAction: (kind: DialogKind) => void; onReplace?: () => void;
}) {
  const { agent, policy } = detail;
  const expired = new Date(policy.validUntil).getTime() <= Date.now();
  const legacy = policy.bridgeEnabled === false;
  const editLabel = agent.status === "paused" ? "Resume with policy" : agent.status === "revoked" ? "Reactivate with policy" : "Edit policy";
  return <section className="panel" aria-labelledby="policy-title">
    <div className="section-heading"><span className="section-icon"><ShieldCheck size={20} aria-hidden="true" /></span>
      <div><h2 id="policy-title">Spending policy</h2><p>Version {policy.version}{expired ? " · Expired" : ""}</p></div>
      <button className="button secondary small" type="button" disabled={disabled} onClick={() => onAction("configure")}><PencilLine size={15} aria-hidden="true" />{editLabel}</button>
    </div>
    {policy.synchronized === false ? <p className="notice pending" role="status">The on-chain policy changed. Review and save the policy in this workspace before the agent submits new payments.</p> : null}
    {legacy ? <div className="notice pending" role="note"><div><strong>Legacy vault contract</strong><p>This vault cannot store cross-chain destinations. You can still edit Stellar limits and recipients, or create a new CCTP-enabled vault, withdraw this balance, and fund the new vault.</p></div>
      {onReplace ? <button className="button secondary small" type="button" disabled={disabled} onClick={onReplace}>Create CCTP-enabled vault</button> : null}</div> : null}
    <div className="mandate"><h3>Mandate</h3><p>{policy.textAvailable === false ? "Mandate text is unavailable for this on-chain version." : policy.mandate}</p></div>
    <PolicyMeta policy={policy} />
    <div className="policy-upgrade-note"><strong>Upgrading the policy</strong><p>Policy edits create a new on-chain version after the owner signs. The agent must use the new limits and allowlist immediately after confirmation.</p></div>
  </section>;
}

function AccessPanel({ status, locked, onAction }: { status: VaultDetail["agent"]["status"]; locked: boolean; onAction: (kind: DialogKind) => void }) {
  return <section className="panel access-panel" aria-labelledby="access-title">
    <div className="section-heading"><span className="section-icon"><KeyRound size={20} aria-hidden="true" /></span><div><h2 id="access-title">Agent API keys</h2><p>Credentials and vault controls</p></div></div>
    {status === "revoked" ? <p className="muted">Vault spending is revoked. You can still withdraw the balance.</p> : <>
      <p className="muted">Issue a vault-scoped key for your agent. Rotating it immediately invalidates the previous key.</p>
      <button className="button secondary" type="button" disabled={locked} onClick={() => onAction("credentials")}><KeyRound size={16} aria-hidden="true" />Issue or rotate key</button>
      <div className="access-controls">
        {status === "active" ? <button className="button text-button" type="button" disabled={locked} onClick={() => onAction("pause")}><Pause size={15} aria-hidden="true" />Pause</button> : null}
        <button className="button text-button danger" type="button" disabled={locked} onClick={() => onAction("revoke")}><LockKeyhole size={15} aria-hidden="true" />Revoke</button>
      </div>
    </>}
  </section>;
}

function StatsPanel({ detail }: { detail: VaultDetail }) {
  const { payments, policy, dailySpent, weeklySpent, totalSpent } = detail;
  const units = (value: string) => amountUnits(value) ?? 0n;
  const byStatus = new Map<Payment["status"], number>();
  let settledUnits = 0n;
  let settledCount = 0;
  let last30Units = 0n;
  let last30Count = 0;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  for (const payment of payments) {
    byStatus.set(payment.status, (byStatus.get(payment.status) ?? 0) + 1);
    if (payment.status === "settled") {
      settledCount++;
      settledUnits += units(payment.amount);
      if (new Date(payment.createdAt).getTime() >= cutoff) last30Units += units(payment.amount);
    }
    if (new Date(payment.createdAt).getTime() >= cutoff) last30Count++;
  }
  const terminal = ["settled", "rejected", "failed", "verification_failed", "expired"].reduce((total, status) => total + (byStatus.get(status as Payment["status"]) ?? 0), 0);
  const successRate = terminal ? Math.round((settledCount / terminal) * 1000) / 10 : 0;
  const pending = payments.filter(payment => !["settled", "rejected", "failed", "verification_failed", "expired"].includes(payment.status)).length;
  return <section className="panel stats-panel" aria-labelledby="stats-title">
    <div className="section-heading"><span className="section-icon"><BarChart3 size={20} aria-hidden="true" /></span>
      <div><h2 id="stats-title">Agent statistics</h2><p>Request outcomes and spending velocity</p></div>
    </div>
    <div className="stat-grid">
      <article className="stat-card"><span>Total requests</span><strong>{payments.length}</strong><small>{last30Count} in the last 30 days</small></article>
      <article className="stat-card"><span>Settled volume</span><strong>{formatUnits(settledUnits)}</strong><small>USDC lifetime</small></article>
      <article className="stat-card"><span>Success rate</span><strong>{successRate}%</strong><small>{settledCount} of {terminal} terminal requests</small></article>
      <article className="stat-card"><span>Last 30 days</span><strong>{formatUnits(last30Units)}</strong><small>USDC settled</small></article>
      <article className="stat-card"><span>Pending</span><strong>{pending}</strong><small>Queued, evaluating, or settling</small></article>
      <article className="stat-card"><span>Failed / rejected</span><strong>{(byStatus.get("failed") ?? 0) + (byStatus.get("verification_failed") ?? 0)} / {byStatus.get("rejected") ?? 0}</strong><small>Needs owner review</small></article>
    </div>
    <div className="stats-columns">
      <div><h3>Spending by window</h3>
        {policy.daily !== undefined && dailySpent !== undefined ? <Usage label="Daily spend" spent={dailySpent} limit={policy.daily} /> : null}
        <Usage label="Weekly spend" spent={weeklySpent} limit={policy.weekly} />
        <Usage label="Lifetime spend" spent={totalSpent} limit={policy.lifetime} />
      </div>
      <div><h3>Status breakdown</h3>
        {payments.length === 0 ? <p className="muted">No requests yet.</p> : <ul className="status-breakdown">
          {[...byStatus.entries()].sort((left, right) => right[1] - left[1]).map(([status, count]) => <li key={status}><PaymentBadge status={status} /><span>{count}</span><small>{paymentStatusLabels[status]}</small></li>)}
        </ul>}
      </div>
    </div>
  </section>;
}
