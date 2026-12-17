"use client";

import {
  Activity, ArrowLeft, ArrowUpRight, CheckCircle2, CircleAlert, CircleDollarSign, Clock3, Copy, ExternalLink,
  Hash, Layers3, RefreshCw, Search, ShieldCheck, XCircle,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { explorerApi, messageFrom, type ExplorerPayment } from "../lib/api";
import { dateLabel, formatAmount, shorten } from "../lib/values";

const statusLabels: Record<string, string> = {
  queued: "Queued",
  evaluating: "Evaluating",
  awaiting_finality: "Awaiting verdict",
  approved: "Approved",
  executing: "Settling",
  bridging: "Bridging",
  awaiting_settlement: "Awaiting settlement",
  settled: "Settled",
  rejected: "Rejected",
  needs_information: "Needs information",
  expired: "Expired",
  failed: "Failed",
  verification_failed: "Verification failed",
};

function statusLabel(status: string) {
  return statusLabels[status] ?? status.replaceAll("_", " ");
}

function paidLabel(payment: ExplorerPayment) {
  if (payment.paid) return "Paid";
  if (["rejected", "failed", "expired", "verification_failed"].includes(payment.status)) return "Not paid";
  if (payment.status === "bridging") return "Bridging";
  return "Pending";
}

function shortHash(value?: string) {
  if (!value) return "—";
  return value.length > 22 ? `${value.slice(0, 10)}…${value.slice(-8)}` : value;
}

function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* Clipboard can be unavailable in embedded browsers. */ }
  }
  return <button type="button" className="explorer-copy" onClick={copy} aria-label={`Copy ${label}`}>
    <Copy size={13} aria-hidden="true" />{copied ? "Copied" : "Copy"}
  </button>;
}

function TransactionLink({ hash, href, label }: { hash?: string; href?: string; label: string }) {
  if (!hash && !href) return <span className="explorer-muted">Not available</span>;
  return <span className="explorer-tx">
    <code title={hash}>{shortHash(hash)}</code>
    {href ? <a href={href} target="_blank" rel="noreferrer" aria-label={`Open ${label} on explorer`}>Open <ExternalLink size={13} aria-hidden="true" /></a> : null}
  </span>;
}

function PaymentCard({ payment, onOpen }: { payment: ExplorerPayment; onOpen: (id: string) => void }) {
  const destination = payment.destinationLabel ?? payment.destinationChain ?? "Stellar Testnet";
  const crossChain = (payment.destinationDomain ?? 27) !== 27;
  const verdict = payment.decision ?? (["approved", "settled", "executing", "bridging"].includes(payment.status) ? "approved" : undefined);
  return <button type="button" className={`explorer-card ${payment.paid ? "is-paid" : ""}`} onClick={() => onOpen(payment.id)}>
    <span className="explorer-card-glow" aria-hidden="true" />
    <span className="explorer-card-top">
      <span className={`explorer-pill status-${payment.status}`}><i aria-hidden="true" />{statusLabel(payment.status)}</span>
      <span className={`explorer-pill ${payment.paid ? "paid" : "unpaid"}`}>{payment.paid ? <CheckCircle2 size={13} aria-hidden="true" /> : <XCircle size={13} aria-hidden="true" />}{paidLabel(payment)}</span>
    </span>
    <span className="explorer-card-heading">
      <span><strong>{payment.service}</strong><small>{payment.purpose}</small></span>
      <span className="explorer-amount">{formatAmount(payment.amount)} <em>USDC</em></span>
    </span>
    <span className="explorer-card-meta">
      <span><Layers3 size={14} aria-hidden="true" />{crossChain ? `Stellar → ${destination}` : "Stellar Testnet"}</span>
      <span><Clock3 size={14} aria-hidden="true" /><time dateTime={payment.createdAt}>{dateLabel(payment.createdAt)}</time></span>
    </span>
    {payment.reason ? <span className="explorer-reason">{payment.reason}</span> : null}
    <span className="explorer-card-foot">
      <span><Hash size={13} aria-hidden="true" /><code title={payment.id}>{shortHash(payment.id)}</code></span>
      <span className="explorer-open">Inspect request <ArrowUpRight size={15} aria-hidden="true" /></span>
    </span>
    {verdict ? <span className="explorer-verdict-chip"><ShieldCheck size={12} aria-hidden="true" />Verdict: {verdict.replaceAll("_", " ")}</span> : null}
  </button>;
}

function RequestDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const [payment, setPayment] = useState<ExplorerPayment>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    setPayment(undefined);
    setError("");
    setLoading(true);
    explorerApi.get(id, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPayment(result);
    }).catch((failure) => {
      if (!controller.signal.aborted) setError(messageFrom(failure));
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [id]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sourceHash = payment?.bridge?.sourceTransactionHash ?? payment?.transactionHash;
  const destinationHash = payment?.bridge?.destinationTransactionHash;
  const sourceHref = payment?.bridge?.sourceExplorerUrl ?? payment?.sourceExplorerUrl;
  const destinationHref = payment?.bridge?.destinationExplorerUrl ?? payment?.destinationExplorerUrl;
  const destination = payment?.destinationLabel ?? payment?.destinationChain ?? "Stellar Testnet";

  return <div className="explorer-detail-backdrop" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <aside className="explorer-detail" role="dialog" aria-modal="true" aria-labelledby="explorer-detail-title">
      <div className="explorer-detail-head">
        <button type="button" className="explorer-back" onClick={onClose}><ArrowLeft size={16} aria-hidden="true" />Back to requests</button>
        {payment ? <span className={`explorer-pill ${payment.paid ? "paid" : "unpaid"}`}>{payment.paid ? <CheckCircle2 size={13} aria-hidden="true" /> : <XCircle size={13} aria-hidden="true" />}{paidLabel(payment)}</span> : null}
      </div>
      {loading ? <div className="explorer-detail-state"><RefreshCw className="spin" size={22} aria-hidden="true" /><p>Loading request proof…</p></div> : null}
      {error ? <div className="explorer-detail-state error"><CircleAlert size={22} aria-hidden="true" /><p>{error}</p><button type="button" className="explorer-secondary" onClick={onClose}>Close</button></div> : null}
      {payment ? <div className="explorer-detail-body">
        <p className="explorer-eyebrow">Payment request</p>
        <h2 id="explorer-detail-title">{payment.service}</h2>
        <p className="explorer-detail-purpose">{payment.purpose}</p>
        <div className="explorer-detail-amount">{formatAmount(payment.amount)} <span>USDC</span></div>
        <div className="explorer-detail-badges">
          <span className={`explorer-pill status-${payment.status}`}><i aria-hidden="true" />{statusLabel(payment.status)}</span>
          {payment.decision ? <span className="explorer-pill neutral"><ShieldCheck size={13} aria-hidden="true" />GenLayer: {payment.decision.replaceAll("_", " ")}</span> : null}
          {payment.paid ? <span className="explorer-pill paid"><CircleDollarSign size={13} aria-hidden="true" />Paid out</span> : <span className="explorer-pill unpaid">No payout</span>}
        </div>

        <section className="explorer-detail-section">
          <h3>Verdict</h3>
          <dl className="explorer-facts">
            <div><dt>Decision</dt><dd>{payment.decision ? payment.decision.replaceAll("_", " ") : "Pending review"}</dd></div>
            <div><dt>Reason</dt><dd>{payment.reason || "No reason recorded yet."}</dd></div>
            {payment.denialCode ? <div><dt>Denial code</dt><dd><code>{payment.denialCode}</code></dd></div> : null}
            <div><dt>Policy version</dt><dd>{payment.policyVersion}</dd></div>
            <div><dt>GenLayer transaction</dt><dd>{payment.genlayerHash ? <span className="explorer-hash"><code title={payment.genlayerHash}>{shortHash(payment.genlayerHash)}</code><CopyValue value={payment.genlayerHash} label="GenLayer transaction hash" /></span> : <span className="explorer-muted">Not recorded</span>}</dd></div>
          </dl>
        </section>

        <section className="explorer-detail-section">
          <h3>Route</h3>
          <dl className="explorer-facts">
            <div><dt>Source</dt><dd>Stellar Testnet (domain 27)</dd></div>
            <div><dt>Destination</dt><dd>{destination}{payment.destinationDomain !== undefined ? <small> · domain {payment.destinationDomain}</small> : null}</dd></div>
            <div><dt>Recipient</dt><dd><span className="explorer-hash"><code title={payment.destinationAddress ?? payment.recipient}>{shortHash(payment.destinationAddress ?? payment.recipient)}</code><CopyValue value={payment.destinationAddress ?? payment.recipient} label="recipient address" /></span></dd></div>
            {payment.bridge ? <div><dt>Bridge state</dt><dd>{payment.bridge.status.replaceAll("_", " ")}{payment.bridge.error ? ` · ${payment.bridge.error}` : ""}</dd></div> : null}
            {payment.bridge?.netAmountUnits ? <div><dt>Net delivered</dt><dd>{Number(payment.bridge.netAmountUnits) / 1_000_000} USDC</dd></div> : null}
          </dl>
        </section>

        <section className="explorer-detail-section">
          <h3>Settlement proof</h3>
          <dl className="explorer-facts">
            <div><dt>Source transaction</dt><dd><TransactionLink hash={sourceHash} href={sourceHref} label="source transaction" /></dd></div>
            <div><dt>Destination transaction</dt><dd><TransactionLink hash={destinationHash} href={destinationHref} label="destination transaction" /></dd></div>
            <div><dt>Request ID</dt><dd><span className="explorer-hash"><code title={payment.id}>{shortHash(payment.id)}</code><CopyValue value={payment.id} label="request ID" /></span></dd></div>
            <div><dt>Created</dt><dd>{dateLabel(payment.createdAt)}</dd></div>
            <div><dt>Expires</dt><dd>{dateLabel(payment.expiresAt)}</dd></div>
          </dl>
        </section>
        {!payment.paid ? <p className="explorer-no-payout"><CircleAlert size={16} aria-hidden="true" />This request has no confirmed payout. Only a settled request with a verified settlement transaction counts as paid.</p> : null}
      </div> : null}
    </aside>
  </div>;
}

export function Explorer() {
  const [payments, setPayments] = useState<ExplorerPayment[]>([]);
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const request = new URLSearchParams(window.location.search).get("request");
    if (request) setSelected(request);
  }, []);

  const load = useCallback((signal?: AbortSignal, search = submitted) => {
    setLoading(true);
    setError("");
    explorerApi.list(signal, search || undefined, 60).then((rows) => {
      if (!signal?.aborted) setPayments(rows);
    }).catch((failure) => {
      if (!signal?.aborted) setError(messageFrom(failure));
    }).finally(() => {
      if (!signal?.aborted) setLoading(false);
    });
  }, [submitted]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    const timer = window.setInterval(() => { if (!selected) load(undefined); }, 20_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [load, revision, selected]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    if (/^(?:0x)?[0-9a-fA-F]{64}$/.test(trimmed) && !payments.some((payment) => payment.id === trimmed)) {
      setSelected(trimmed.startsWith("0x") ? trimmed.toLowerCase() : `0x${trimmed.toLowerCase()}`);
      return;
    }
    setSubmitted(trimmed);
    setRevision((value) => value + 1);
  }

  const stats = useMemo(() => ({
    total: payments.length,
    paid: payments.filter((payment) => payment.paid).length,
    pending: payments.filter((payment) => !["settled", "rejected", "failed", "expired", "verification_failed"].includes(payment.status)).length,
  }), [payments]);

  return <div className="explorer-page">
    <header className="explorer-header">
      <Link className="explorer-brand" href="/" aria-label="Stellar Policy Pay home">
        <Image src="/aperture.svg" width={34} height={34} alt="" />
        <span>Stellar Policy Pay</span>
      </Link>
      <nav aria-label="Explorer navigation">
        <Link href="/">Home</Link>
        <Link href="/workspace">Workspace</Link>
        <Link href="/docs">Docs</Link>
        <Link href="/scan" aria-current="page">Explorer</Link>
      </nav>
      <Link className="explorer-cta" href="/workspace">Open workspace <ArrowUpRight size={15} aria-hidden="true" /></Link>
    </header>

    <main className="explorer-main">
      <section className="explorer-hero">
        <div className="explorer-hero-copy">
          <p className="explorer-eyebrow"><Activity size={14} aria-hidden="true" />Public request explorer</p>
          <h1>Every agent request,<br /><span>verifiable on-chain.</span></h1>
          <p>Search by request ID or service. Inspect the GenLayer verdict, recipient chain, and the exact Stellar or CCTP settlement proof behind every payout decision.</p>
        </div>
        <div className="explorer-stats" aria-label="Explorer summary">
          <div><span>Requests shown</span><strong>{stats.total}</strong></div>
          <div><span>Paid out</span><strong>{stats.paid}</strong></div>
          <div><span>In progress</span><strong>{stats.pending}</strong></div>
        </div>
      </section>

      <form className="explorer-search" onSubmit={search} role="search">
        <Search size={19} aria-hidden="true" />
        <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search by request ID, service, or purpose…" aria-label="Search requests" maxLength={120} />
        <button type="submit" className="explorer-search-button">Search</button>
        <button type="button" className="explorer-refresh" onClick={() => { setSubmitted(""); setQuery(""); setRevision((value) => value + 1); }} aria-label="Clear search and refresh"><RefreshCw size={17} aria-hidden="true" /></button>
      </form>

      {error ? <div className="explorer-error" role="alert"><CircleAlert size={18} aria-hidden="true" /><span>{error}</span><button type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button></div> : null}

      <div className="explorer-section-heading">
        <div><h2>{submitted ? `Results for “${submitted}”` : "Latest requests"}</h2><p>Click any request to inspect its verdict and settlement proof.</p></div>
        {loading ? <span className="explorer-loading"><RefreshCw className="spin" size={15} aria-hidden="true" />Refreshing…</span> : null}
      </div>

      {!loading && !error && payments.length === 0 ? <div className="explorer-empty">
        <span><Search size={25} aria-hidden="true" /></span>
        <h2>No requests found</h2>
        <p>{submitted ? "Try a different request ID, service name, or purpose." : "Requests submitted through the agent API will appear here as soon as they are recorded."}</p>
        {submitted ? <button type="button" className="explorer-secondary" onClick={() => { setSubmitted(""); setQuery(""); setRevision((value) => value + 1); }}>Show latest requests</button> : null}
      </div> : <div className="explorer-grid">
        {payments.map((payment) => <PaymentCard key={payment.id} payment={payment} onOpen={setSelected} />)}
      </div>}
    </main>

    <footer className="explorer-footer">
      <span>Stellar Policy Pay · Public testnet explorer</span>
      <Link href="/docs">API reference <ArrowUpRight size={13} aria-hidden="true" /></Link>
    </footer>
    {selected ? <RequestDetail id={selected} onClose={() => setSelected(undefined)} /> : null}
  </div>;
}
