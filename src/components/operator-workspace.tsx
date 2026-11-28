"use client";

import { useEffect, useState } from "react";
import { ApiError, messageFrom, ownerApi, testnetPassphrase, type NetworkConfig } from "../lib/api";
import { connectWallet, signLogin } from "../lib/wallet";
import { SignedInWorkspace } from "./signed-in-workspace";
import { NetworkNotes, Welcome, WorkspaceShell } from "./workspace-view";

export function OperatorWorkspace() {
  const [config, setConfig] = useState<NetworkConfig>();
  const [address, setAddress] = useState<string>();
  const [busy, setBusy] = useState("Checking session…");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const load = new AbortController();
    void Promise.allSettled([ownerApi.config(load.signal), ownerApi.session(load.signal)]).then(([settings, session]) => {
      if (load.signal.aborted) return;
      setBusy("");
      if (settings.status === "fulfilled") {
        if (settings.value.network !== "stellar:testnet" || settings.value.networkPassphrase !== testnetPassphrase) {
          setError("The workspace server must be configured for Stellar Testnet.");
          return;
        }
        setConfig(settings.value);
      } else {
        setError(messageFrom(settings.reason));
        return;
      }
      if (session.status === "fulfilled") setAddress(session.value.address);
      else if (!(session.reason instanceof ApiError && session.reason.status === 401)) setError(messageFrom(session.reason));
    });
    return () => load.abort();
  }, [retry]);

  async function login() {
    if (!config || busy) return;
    setBusy("Connecting wallet…");
    setError("");
    try {
      const account = await connectWallet(config.networkPassphrase);
      const challenge = await ownerApi.challenge(account);
      setBusy("Confirm sign-in in your wallet…");
      const signature = await signLogin(challenge.message, account, config.networkPassphrase);
      const session = await ownerApi.verify(account, challenge.challengeId, signature);
      setAddress(session.address);
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy("");
    }
  }

  async function logout() {
    if (busy) return;
    setBusy("Signing out…");
    setError("");
    try {
      await ownerApi.logout();
      setAddress(undefined);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setAddress(undefined);
      else setError(messageFrom(failure));
    } finally {
      setBusy("");
    }
  }

  const alert = error ? <div className="notice error" role="alert"><span>{error}</span>{config ? null : <button className="button secondary small" type="button" onClick={() => { setError(""); setBusy("Checking connection…"); setRetry((n) => n + 1); }}>Retry</button>}</div> : null;
  if (address && config) return <SignedInWorkspace key={address} address={address} config={config} logout={logout} logoutBusy={Boolean(busy)} alert={alert} />;

  return <WorkspaceShell>
    {alert}
    <Welcome signedIn={false} disabled={!config} busy={busy} onAction={login} />
    <NetworkNotes config={config} />
  </WorkspaceShell>;
}
