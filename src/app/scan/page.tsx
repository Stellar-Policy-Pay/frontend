import type { Metadata } from "next";
import { Explorer } from "../../components/explorer";
import "../explorer.css";

export const metadata: Metadata = {
  title: "Request explorer · Stellar Policy Pay",
  description: "Trace agent payment requests, GenLayer verdicts, and Stellar or CCTP settlement receipts.",
};

export default function ScanPage() {
  return <Explorer />;
}
