import { ArrowUpRight, ListChecks } from "lucide-react";
import type { Payment } from "../lib/api";
import { dateLabel, formatAmount, shorten } from "../lib/values";

export const paymentStatusLabels: Record<Payment["status"], string> = {
  queued: "Queued",
  evaluating: "Evaluating",
  awaiting_finality: "Awaiting verdict",
  approved: "Approved",
  executing: "Settling",
  awaiting_settlement: "Awaiting settlement",
  settled: "Settled",
  rejected: "Rejected",
  needs_information: "Needs information",
  expired: "Expired",
  failed: "Failed",
  verification_failed: "Verification failed",
};

export function PaymentBadge({ status }: { status: Payment["status"] }) {
  return <span className={`badge payment-${status}`}><span aria-hidden="true" />{paymentStatusLabels[status]}</span>;
}

function Evidence({ payment }: { payment: Payment }) {
  if (!payment.decision && !payment.genlayerHash) return <span className="muted">—</span>;
  return <details className="payment-verdict">
    <summary>{payment.decision ? paymentStatusLabels[payment.decision] : "Pending"}</summary>
    {payment.reason ? <p>{payment.reason}</p> : null}
    {payment.genlayerHash ? <p>GenLayer transaction <code>{payment.genlayerHash}</code></p> : null}
    <p>Policy version {payment.policyVersion}</p>
  </details>;
}

function PaymentRow({ payment }: { payment: Payment }) {
  const isSettled = payment.status === "settled";
  const linkLabel = isSettled ? "Receipt" : "Transaction";
  return <tr>
    <th scope="row"><strong>{payment.service}</strong><small>{payment.purpose}</small><time dateTime={payment.createdAt}>{dateLabel(payment.createdAt)}</time></th>
    <td><code title={payment.recipient}>{shorten(payment.recipient)}</code></td>
    <td className="payment-amount">{formatAmount(payment.amount)} <span>USDC</span></td>
    <td><Evidence payment={payment} /></td>
    <td><PaymentBadge status={payment.status} />{payment.reason && !payment.decision && !payment.genlayerHash ? <small>{payment.reason}</small> : null}</td>
    <td>{payment.transactionHash && /^[a-fA-F0-9]{64}$/.test(payment.transactionHash)
      ? <a className="receipt" href={`https://stellar.expert/explorer/testnet/tx/${payment.transactionHash}`} target="_blank" rel="noreferrer" aria-label={`Stellar ${linkLabel.toLowerCase()} for ${payment.service}`} title={payment.transactionHash}>{linkLabel} <ArrowUpRight size={14} aria-hidden="true" /></a>
      : <span className="muted">—</span>}</td>
  </tr>;
}

export function Payments({ payments }: { payments: Payment[] }) {
  return <section className="panel history" aria-labelledby="payments-title">
    <div className="section-heading"><span className="section-icon"><ListChecks size={21} aria-hidden="true" /></span>
      <div><h2 id="payments-title">Payment history</h2><p>GenLayer verdicts and Stellar settlement receipts</p></div>
    </div>
    {payments.length === 0
      ? <p className="history-empty">No payment requests for this vault yet.</p>
      : <div className="table-scroll" tabIndex={0} role="region" aria-label="Payments">
        <table><thead><tr><th scope="col">Request</th><th scope="col">Recipient</th><th scope="col">Amount</th><th scope="col">GenLayer verdict</th><th scope="col">Payment status</th><th scope="col">Stellar</th></tr></thead>
          <tbody>{payments.map((payment) => <PaymentRow key={payment.id} payment={payment} />)}</tbody>
        </table>
      </div>}
  </section>;
}
