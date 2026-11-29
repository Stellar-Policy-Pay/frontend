import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { organization } from "../../lib/testnet-evidence";
import { Architecture, PaymentLifecycle } from "./architecture";
import { AgentIntegration, Quickstart } from "./integration";
import { ContractReference, ReleaseChanges, SelfHosting, Verification } from "./reference";
import "./docs.css";

export const metadata: Metadata = {
  title: "Developer documentation · Stellar Policy Pay",
  description: "Set up agent vaults, integrate the REST API or MCP tools, and verify USDC payments on Stellar Testnet.",
};

const contents = [
  ["quickstart", "Wallet quickstart"],
  ["architecture", "Architecture"],
  ["rest", "REST API"],
  ["mcp", "MCP integration"],
  ["lifecycle", "Statuses and retries"],
  ["contracts", "Contract references"],
  ["verification", "Verify a payment"],
  ["deployment", "Run locally"],
  ["changes", "Release changes"],
];

export default function DocsPage() {
  return <div className="guide">
    <a className="skip-link" href="#guide-content">Skip to documentation</a>
    <header className="guide-header">
      <div className="guide-header-inner">
        <Link className="guide-brand" href="/" aria-label="Stellar Policy Pay home">
          <Image src="/aperture.svg" width={34} height={34} alt="" />
          <span>Stellar Policy Pay</span>
        </Link>
        <div className="guide-header-links">
          <a className="guide-source" href={organization}>GitHub <ArrowUpRight size={15} aria-hidden="true" /></a>
          <Link className="guide-workspace-link" href="/workspace">Open workspace <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
      </div>
    </header>

    <div className="guide-layout">
      <aside className="guide-sidebar">
        <nav aria-label="Guide sections">
          <p>On this page</p>
          <ul>{contents.map(([target, label]) => <li key={target}><a href={"#" + target}>{label}</a></li>)}</ul>
        </nav>
      </aside>
      <main id="guide-content" tabIndex={-1}>
        <div className="guide-intro">
          <div className="guide-network"><span />Stellar Testnet</div>
          <h1>Developer documentation</h1>
          <p>Set up a vault for an agent, authorize a spending policy, and trace the first USDC payment from a GenLayer verdict to a Stellar receipt.</p>
          <div className="guide-intro-links"><a href="#quickstart">Set up a vault</a><a href="#rest">Integrate an agent</a><a href="#verification">Inspect the proof</a></div>
        </div>
        <Quickstart />
        <Architecture />
        <AgentIntegration />
        <PaymentLifecycle />
        <ContractReference />
        <Verification />
        <SelfHosting />
        <ReleaseChanges />
      </main>
    </div>
    <footer className="guide-footer">
      <Link href="/">Stellar Policy Pay</Link>
      <a href={organization + "/contracts"}>Contracts</a>
      <a href={organization + "/backend"}>Backend</a>
      <a href={organization + "/frontend"}>Frontend</a>
    </footer>
  </div>;
}
