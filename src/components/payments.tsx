import { ArrowUpRight, ListChecks } from "lucide-react";
import type { Payment } from "../lib/api";
import { dateLabel, formatAmount, shorten } from "../lib/values";

const stellarTransactionExplorer = "https://stellar.expert/explorer/testnet/tx";

export const paymentStatusLabels: Record<Payment["status"], string> = {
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
  const explorer = payment.explorerUrl ?? payment.sourceExplorerUrl ??
    (payment.transactionHash ? `${stellarTransactionExplorer}/${payment.transactionHash}` : undefined);
  const destination = payment.destinationLabel ?? payment.destinationChain;
  const network = payment.destinationExplorerUrl && destination && payment.destinationDomain !== 27 ? destination : "Stellar";
  return <tr>
    <th scope="row"><strong>{payment.service}</strong><small>{payment.purpose}</small><time dateTime={payment.createdAt}>{dateLabel(payment.createdAt)}</time></th>
    <td><code title={payment.recipient}>{shorten(payment.recipient)}</code>{destination && payment.destinationDomain !== 27 ? <small>{destination}</small> : null}</td>
    <td className="payment-amount">{formatAmount(payment.amount)} <span>USDC</span></td>
    <td><Evidence payment={payment} /></td>
    <td><PaymentBadge status={payment.status} />{payment.reason && !payment.decision && !payment.genlayerHash ? <small>{payment.reason}</small> : null}</td>
    <td>{explorer
      ? <a className="receipt" href={explorer} target="_blank" rel="noreferrer" aria-label={`${network} ${linkLabel.toLowerCase()} for ${payment.service}`} title={payment.transactionHash ?? payment.bridge?.destinationTransactionHash}>{linkLabel} <ArrowUpRight size={14} aria-hidden="true" /></a>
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
