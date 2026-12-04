import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { organization } from "../../lib/testnet-evidence";
import { Architecture, PaymentLifecycle } from "./architecture";
import { Automation, McpIntegration } from "./automation";
import { AgentIntegration } from "./integration";
import { PaymentReference } from "./payment-reference";
import { Quickstart } from "./quickstart";
import { ContractReference, ReleaseChanges, SelfHosting, Verification } from "./reference";
import { WhyPolicy } from "./why-policy";
import "./docs.css";

export const metadata: Metadata = {
  title: "Developer documentation · Stellar Policy Pay",
  description: "Give agents scoped payment access, configure a Soroban USDC vault, and verify payouts on Stellar Testnet.",
};

const contents = [
  ["why-policy", "Why agents need spending limits"],
  ["quickstart", "Wallet quickstart"],
  ["rest", "REST API"],
  ["result", "Read the result"],
  ["lifecycle", "Statuses and retries"],
  ["http-reference", "API fields and errors"],
  ["automation", "Agent integration"],
  ["mcp", "MCP integration"],
  ["architecture", "Architecture"],
  ["incident-response", "Credential exposure"],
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
          <p>Give an agent a USDC budget and keep wallet signing authority with its owner. Create a Stellar Testnet vault, submit a payment request through REST or MCP, and verify what moved on-chain.</p>
          <div className="guide-intro-links"><a href="#quickstart">Set up a vault</a><a href="#rest">Make your first request</a><a href="#automation">Integrate an agent</a></div>
        </div>
        <WhyPolicy />
        <Quickstart />
        <AgentIntegration />
        <PaymentLifecycle />
        <PaymentReference />
        <Automation />
        <McpIntegration />
        <Architecture />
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
