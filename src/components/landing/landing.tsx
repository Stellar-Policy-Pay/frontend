"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Iris } from "./iris";
import { evidence, organization, stellarTransaction } from "../../lib/testnet-evidence";
import { stages } from "./stages";
import { useRing } from "./use-ring";

function StagePlate({ index, className = "" }: { index: number; className?: string }) {
  const { icon: Icon, code, shade } = stages[index]!;
  return <span className={`stage-plate ${className}`} style={{ "--plate-light": shade } as CSSProperties} aria-hidden="true">
    <span className="plate-screw one" /><span className="plate-screw two" />
    <span className="plate-centre"><Icon strokeWidth={1.35} /></span>
    <span className="plate-code">{code}</span>
  </span>;
}

export function Landing() {
  const ring = useRing();
  const [detail, setDetail] = useState<number | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const drawer = useRef<HTMLDialogElement>(null);
  const stage = stages[ring.active]!;
  const selected = detail === null ? null : stages[detail];

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 40);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  useEffect(() => {
    if (detail !== null && !drawer.current?.open) drawer.current?.showModal();
  }, [detail]);

  return <div className="spp-landing">
    <a className="spp-skip" href="#workflow">Skip to workflow</a>
    <header className={`spp-header ${scrolled ? "is-scrolled" : ""}`}>
      <a className="spp-brand" href="#top">
        {/* The local mark rotates with the canvas dial. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img ref={ring.brand} src="/aperture.svg" width="40" height="40" alt="" />
        <span>Stellar Policy Pay</span>
      </a>
      <nav aria-label="Main navigation">
        <a href="#workflow">Workflow</a>
        <a href="#integration">Integrate</a>
        <Link href="/scan">Explorer</Link>
        <Link href="/docs">Docs</Link>
        <a href={organization}>GitHub <ArrowUpRight size={13} aria-hidden="true" /></a>
      </nav>
      <Link className="spp-button" href="/workspace">Open workspace <ArrowUpRight size={17} aria-hidden="true" /></Link>
    </header>

    <main id="top">
      <section ref={ring.section} className="hero-track" aria-label="Agent payment workflow">
        <div ref={ring.stage} className="hero-stage">
          <div className="hero-starfield" aria-hidden="true" />
          <canvas ref={ring.disc} className="lens-disc" aria-hidden="true" />
          <canvas ref={ring.ticks} className="lens-ticks" aria-hidden="true" />
          <div className="hero-index" aria-hidden="true"><i /><span key={stage.code}>{stage.code}</span></div>
          <div className="ring-objects" {...ring.pointer}>
            {stages.map((item, index) => <button
              key={item.name}
              ref={(node) => { ring.objects.current[index] = node; }}
              className={`ring-object ${ring.active === index ? "is-active" : ""}`}
              type="button"
              disabled={!ring.ready}
              tabIndex={-1}
              aria-label={item.name}
              onClick={() => {
                if (ring.blockClick.current) { ring.blockClick.current = false; return; }
                if (ring.active === index) setDetail(index);
                else ring.select(index);
              }}
            >
              <StagePlate index={index} />
              <span className="ring-accessory chip-one" aria-hidden="true">{item.tags[0]}</span>
              <span className="ring-accessory chip-two" aria-hidden="true"><span />{item.code}</span>
              <span className="ring-corner top-left" /><span className="ring-corner top-right" />
              <span className="ring-corner bottom-left" /><span className="ring-corner bottom-right" />
              <span className="visual-focus" aria-hidden="true" />
              <span className="ring-view" aria-hidden="true">View details</span>
            </button>)}
          </div>
          <div className="hero-shade" aria-hidden="true" />
          <div className="hero-copy">
            <div className="hero-progress" aria-label={`Stage ${ring.active + 1} of ${stages.length}`}>
              <span>{String(ring.active + 1).padStart(2, "0")}</span>
              <i><b style={{ width: `${100 * (ring.active + 1) / stages.length}%` }} /></i>
              <span>06</span>
            </div>
            <div key={stage.name} className="hero-story">
              <p className="spp-label">{stage.name}</p>
              <div className="hero-heading-mask"><h1>{stage.title}</h1></div>
              <p className="hero-description">{stage.description}</p>
              <div className="hero-tags">{stage.tags.map((tag) => <span key={tag}>{tag}</span>)}</div>
            </div>
            <div className="hero-actions">
              <Link href="/workspace" className="spp-button">Open workspace <ArrowUpRight size={17} aria-hidden="true" /></Link>
              <button type="button" className="spp-button spp-outline" disabled={!ring.ready} onClick={() => setDetail(ring.active)}>View stage details</button>
            </div>
          </div>
          <div className="hero-controls" role="group" aria-label="Rotate through payment stages"
            onKeyDown={(event) => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              ring.select(ring.active + (event.key === "ArrowRight" ? 1 : -1));
            }}>
            {stages.map((item, index) => <button key={item.name} type="button" disabled={!ring.ready} className={index === ring.active ? "is-current" : ""} aria-label={`Go to ${item.name}`} aria-current={index === ring.active ? "step" : undefined} onClick={() => ring.select(index)}><span /></button>)}
          </div>
          <div className="hero-bottom">
            <span className="spp-network"><i /> Stellar Testnet</span>
            <span className={`ring-hint ${ring.interacted ? "used" : ""}`}>Scroll or drag to turn the ring <ArrowDown size={14} aria-hidden="true" /></span>
            <div className="ring-buttons">
              <button type="button" aria-label="Previous stage" disabled={!ring.ready || !ring.active} onClick={() => ring.select(ring.active - 1)}><ArrowLeft size={17} aria-hidden="true" /></button>
              <button type="button" aria-label="Next stage" disabled={!ring.ready || ring.active === stages.length - 1} onClick={() => ring.select(ring.active + 1)}><ArrowRight size={17} aria-hidden="true" /></button>
            </div>
          </div>
        </div>
      </section>

      <section className="spp-section workflow-section" id="workflow" aria-labelledby="workflow-heading">
        <div>
          <p className="spp-label">Payment controls</p>
          <h2 id="workflow-heading">Set the limits.<br />Review the intent.<br />Verify the payout.</h2>
          <p className="spp-copy">You define what the agent can buy. Soroban checks the recipient and spending limits at settlement, while GenLayer reviews the purpose against your written mandate.</p>
          <ul className="control-list">
            <li><Check size={17} aria-hidden="true" />Separate funds and permissions for each agent</li>
            <li><Check size={17} aria-hidden="true" />Pause spending or withdraw with your wallet</li>
            <li><Check size={17} aria-hidden="true" />Inspect the decision and the Stellar transaction</li>
          </ul>
        </div>
        <Iris />
      </section>

      <section className="spp-section instrument-section" aria-labelledby="instrument-heading">
        <h2 id="instrument-heading">From vault to receipt.</h2>
        <div className="instrument-grid">
          {stages.map((item, index) => <button key={item.name} className="instrument-row" type="button" onClick={() => setDetail(index)}>
            <StagePlate index={index} />
            <span><strong>{item.name}</strong><small>{item.tags.join(" · ")}</small></span>
            <ArrowUpRight size={18} aria-hidden="true" />
          </button>)}
        </div>
      </section>

      <section className="spp-section integration-section" id="integration" aria-labelledby="integration-heading">
        <div>
          <p className="spp-label">For agent builders</p>
          <h2 id="integration-heading">Open a vault.<br />Connect an agent.</h2>
          <p className="spp-copy">Sign in with a Stellar wallet, fund a vault with Circle Testnet USDC, and issue a key for your agent. The REST API and MCP tools submit requests and retrieve the decision and receipt.</p>
          <Link href="/workspace" className="spp-button">Open workspace <ArrowUpRight size={17} aria-hidden="true" /></Link>
        </div>
        <div className="integration-links">
          <Link href="/docs#rest"><span><strong>Connect with REST or MCP</strong><small>Setup and request examples</small></span><ArrowUpRight aria-hidden="true" size={19} /></Link>
          <a href={stellarTransaction(evidence.payout)}><span><strong>Inspect a settled transfer</strong><small>0.01 Circle USDC on Stellar Testnet</small></span><ArrowUpRight aria-hidden="true" size={19} /></a>
          <a href={evidence.record}><span><strong>Read the testnet deployment record</strong><small>Review references, vaults, and receipts</small></span><ArrowUpRight aria-hidden="true" size={19} /></a>
        </div>
      </section>
    </main>

    <footer className="spp-footer">
      <p className="footer-wordmark" aria-hidden="true">Stellar Policy Pay</p>
      <div><span>Stellar Policy Pay</span><Link href="/scan">Explorer</Link><Link href="/docs">Documentation</Link><a href={organization}>Source on GitHub <ArrowUpRight size={14} aria-hidden="true" /></a><a href="https://developers.stellar.org/docs/networks">Stellar Testnet <ArrowUpRight size={14} aria-hidden="true" /></a></div>
    </footer>

    <dialog ref={drawer} className="stage-drawer" aria-labelledby="drawer-heading" onClose={() => setDetail(null)} onClick={(event) => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
      {selected && detail !== null ? <div className="drawer-body">
        <button type="button" className="stage-close" aria-label="Close stage details" onClick={() => drawer.current?.close()}><X aria-hidden="true" /></button>
        <p className="spp-label">Stage {detail + 1} / {stages.length}</p>
        <div className="drawer-turntable"
          onPointerMove={(event) => {
            const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
            event.currentTarget.style.setProperty("--tilt-x", `${(0.5 - (event.clientY - top) / height) * 20}deg`);
            event.currentTarget.style.setProperty("--tilt-y", `${((event.clientX - left) / width - 0.5) * 24}deg`);
          }}
          onPointerLeave={(event) => { event.currentTarget.style.removeProperty("--tilt-x"); event.currentTarget.style.removeProperty("--tilt-y"); }}>
          <StagePlate index={detail} />
        </div>
        <h2 id="drawer-heading">{selected.name}</h2>
        <p className="spp-copy">{selected.description}</p>
        <dl>{selected.details.map(([term, definition]) => <div key={term}><dt>{term}</dt><dd>{definition}</dd></div>)}</dl>
        <Link className="spp-button" href="/workspace">Open workspace <ArrowUpRight size={17} aria-hidden="true" /></Link>
      </div> : null}
    </dialog>
  </div>;
}
