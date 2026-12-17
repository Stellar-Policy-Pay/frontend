import { Activity, ArrowDownToLine, ArrowLeftRight, ArrowUpRight, BookOpen, Box, ChevronRight, CircleHelp, Fingerprint, Layers3, LogOut, Plus, ShieldCheck, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { NetworkConfig, VaultSummary, VaultStatus } from "../lib/api";
import { shorten } from "../lib/values";

export function NetworkBadge() {
  return <span className="network-badge" aria-label="Stellar Testnet"><span aria-hidden="true" />Stellar Testnet</span>;
}

export function VaultBadge({ status }: { status: VaultStatus }) {
  const labels = { active: "Active", paused: "Paused", revoked: "Revoked" };
  return <span className={`badge ${status}`}><span aria-hidden="true" />{labels[status]}</span>;
}

type ShellProps = {
  address?: string;
  logout?: () => void;
  logoutBusy?: boolean;
  list?: VaultSummary[];
  selected?: string;
  canCreate?: boolean;
  createDisabled?: boolean;
  create?: () => void;
  select?: (id: string) => void;
  children: ReactNode;
};

export function WorkspaceShell({ address, logout, logoutBusy, list, selected, canCreate, createDisabled, create, select, children }: ShellProps) {
  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to workspace</a>
      <aside className="sidebar" aria-label="Agent workspace">
        <Link className="brand" href="/" aria-label="Stellar Policy Pay home">
          <Image className="brand-mark" src="/aperture.svg" width={36} height={36} alt="" />
          <span>Stellar Policy Pay<small>Vault workspace</small></span>
        </Link>
        <nav className="vault-nav" aria-label="Agent vaults">
          <div className="vault-nav-heading"><Layers3 size={16} aria-hidden="true" /><h2>Agent vaults</h2>{list ? <span>{list.length}</span> : null}</div>
          {list?.length ? <ul>{list.map((vault) => <li key={vault.vaultId}>
            <button className="vault-nav-item" type="button" aria-current={vault.vaultId === selected ? "true" : undefined} onClick={() => select?.(vault.vaultId)}>
              <Box size={16} aria-hidden="true" /><span>{vault.name}</span><i className={`nav-dot ${vault.status}`} aria-hidden="true" /><span className="sr-only">{vault.status}</span>
            </button>
          </li>)}</ul> : <p>{address ? "Your vaults appear here." : "Connect a wallet to view your vaults."}</p>}
          {canCreate ? <button className="sidebar-create" type="button" disabled={createDisabled} onClick={create}><Plus size={17} aria-hidden="true" />New agent vault</button> : null}
        </nav>
        <div className="sidebar-footer"><a href="#network"><CircleHelp size={16} aria-hidden="true" />Network &amp; funding</a></div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} aria-hidden="true" /><strong>Vaults</strong></div>
          <div className="topbar-actions">
            <Link className="workspace-docs-link" href="/scan" aria-label="Public request explorer"><Activity size={15} aria-hidden="true" /><span>Explorer</span></Link>
            <Link className="workspace-docs-link" href="/docs" aria-label="Developer documentation"><BookOpen size={15} aria-hidden="true" /><span>Docs</span></Link>
            <NetworkBadge />
            {address ? <div className="wallet-chip"><Wallet size={16} aria-hidden="true" /><code title={address}>{shorten(address)}</code><button type="button" className="icon-button" onClick={logout} disabled={logoutBusy} aria-label="Sign out" title="Sign out"><LogOut size={16} aria-hidden="true" /></button></div> : null}
          </div>
        </header>
        <main id="main" className="main-content" tabIndex={-1}>{children}</main>
      </div>
    </div>
  );
}

export function Welcome({ signedIn, busy, disabled, onAction, onPasskey, passkeyPending }: {
  signedIn: boolean; busy?: string; disabled?: boolean; onAction: () => void;
  onPasskey?: (mode: "register" | "login") => void; passkeyPending?: boolean;
}) {
  return <>
    <section className="welcome" aria-labelledby="welcome-title">
      <div className="orbital" aria-hidden="true"><span /><span /><span /><i /><i /><i /></div>
      <div className="welcome-content">
        <h1 id="welcome-title">Agent vaults</h1>
        <p>Give each agent a USDC vault with its own spending rules. Review the GenLayer verdict and track settlement on Stellar.</p>
        {onPasskey ? <div className="welcome-actions">
          {passkeyPending ? null : <button className="button primary" type="button" disabled={disabled || Boolean(busy)} onClick={() => onPasskey("register")}><Fingerprint size={18} aria-hidden="true" />Create passkey</button>}
          <button className={`button ${passkeyPending ? "primary" : "on-dark"}`} type="button" disabled={disabled || Boolean(busy)} onClick={() => onPasskey("login")}>Sign in with passkey</button>
          <button className="button on-dark" type="button" disabled={disabled || Boolean(busy)} onClick={onAction}>Connect wallet</button>
        </div> : <button className="button primary" type="button" disabled={disabled || Boolean(busy)} onClick={onAction}>
          {signedIn ? <Plus size={18} aria-hidden="true" /> : <Wallet size={18} aria-hidden="true" />}
          {busy || (signedIn ? "Create your first vault" : "Connect wallet")}
        </button>}
        {onPasskey && busy ? <p className="wallet-note" role="status">{busy}</p> : null}
        {signedIn ? null : <p className="wallet-note">{onPasskey ? "Create a Stellar smart account with your device, or connect an existing Testnet wallet." : "Use Varial or Freighter on Stellar Testnet."}</p>}
      </div>
    </section>
    <section className="setup" aria-labelledby="setup-title">
      <h2 id="setup-title">Set up an agent vault</h2>
      <ol className="setup-steps" role="list">
        <li><span className="step-icon"><ShieldCheck size={21} aria-hidden="true" /></span><h3>Set a spending policy</h3><p>Write the mandate and set the allowed recipients, spend limits, and expiry.</p></li>
        <li><span className="step-icon"><ArrowDownToLine size={21} aria-hidden="true" /></span><h3>Fund with test USDC</h3><p>Sign the transfer from your Stellar wallet into the agent’s vault.</p></li>
        <li><span className="step-icon"><ArrowLeftRight size={21} aria-hidden="true" /></span><h3>Give the agent access</h3><p>Issue a key for the vault and review each requested payment here.</p></li>
      </ol>
    </section>
  </>;
}

export function NetworkNotes({ config }: { config?: NetworkConfig }) {
  return <section id="network" className="network-notes" aria-labelledby="network-title">
    <div><h2 id="network-title">Network &amp; funding</h2><p>Add the USDC trustline in your wallet before requesting test USDC. Wallet transactions also need test XLM.</p>
      {config?.usdcIssuer ? <p className="issuer">USDC issuer <code>{config.usdcIssuer}</code></p> : null}
    </div>
    <div className="resource-links">
      <a href="https://lab.stellar.org/account/fund" target="_blank" rel="noreferrer">Get test XLM<ArrowUpRight size={15} aria-hidden="true" /></a>
      <a href="https://faucet.circle.com/" target="_blank" rel="noreferrer">Get test USDC<ArrowUpRight size={15} aria-hidden="true" /></a>
    </div>
  </section>;
}
