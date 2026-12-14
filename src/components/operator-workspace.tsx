"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, messageFrom, ownerApi, testnetPassphrase, type NetworkConfig, type OwnerSession } from "../lib/api";
import { signInWithPasskey } from "../lib/passkey-session";
import { connectWallet, signLogin } from "../lib/wallet";
import { SignedInWorkspace } from "./signed-in-workspace";
import { NetworkNotes, Welcome, WorkspaceShell } from "./workspace-view";

const telegramPairingKey = "stellar-policy-pay:telegram-pairing";
const telegramCodePattern = /^[A-Za-z0-9_-]{43}$/;
const telegramPairingLifetime = 5 * 60_000;

function saveTelegramCode(code?: string) {
  try {
    if (code) sessionStorage.setItem(telegramPairingKey, JSON.stringify({ code, expiresAt: Date.now() + telegramPairingLifetime }));
    else sessionStorage.removeItem(telegramPairingKey);
  } catch { /* Pairing still works in the current page when storage is unavailable. */ }
}

function restoreTelegramCode() {
  try {
    const saved: { code?: unknown; expiresAt?: unknown } | null = JSON.parse(sessionStorage.getItem(telegramPairingKey) ?? "null");
    if (typeof saved?.code === "string" && telegramCodePattern.test(saved.code) &&
        typeof saved.expiresAt === "number" && saved.expiresAt > Date.now()) return saved.code;
  } catch { /* An unreadable handoff cannot be restored. */ }
  saveTelegramCode();
}

export function OperatorWorkspace() {
  const [config, setConfig] = useState<NetworkConfig>();
  const [identity, setIdentity] = useState<{ session?: OwnerSession; signInNotice?: string }>({});
  const { session, signInNotice } = identity;
  const [busy, setBusy] = useState("Checking session…");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [passkeyPending, setPasskeyPending] = useState(false);
  const [telegramCode, setTelegramCode] = useState<string>();

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("telegram");
    if (code === null) {
      const saved = restoreTelegramCode();
      if (saved) setTelegramCode(saved);
      return;
    }
    const pairing = telegramCodePattern.test(code) ? code : undefined;
    setTelegramCode(pairing);
    saveTelegramCode(pairing);
    url.searchParams.delete("telegram");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  useEffect(() => {
    const load = new AbortController();
    void Promise.allSettled([ownerApi.config(load.signal), ownerApi.session(load.signal)]).then(([settings, restored]) => {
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
      if (restored.status === "fulfilled") setIdentity({ session: restored.value });
      else if (!(restored.reason instanceof ApiError && restored.reason.status === 401)) setError(messageFrom(restored.reason));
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
      setIdentity({ session });
      setPasskeyPending(false);
    } catch (failure) {
      setError(messageFrom(failure));
    } finally {
      setBusy("");
    }
  }

  async function passkey(mode: "register" | "login") {
    const settings = config?.fullOrbit?.passkeys;
    if (!settings || busy) return;
    setBusy(mode === "register" ? "Creating passkey…" : "Signing in…");
    setError("");
    try {
      const session = await signInWithPasskey(mode, settings);
      setPasskeyPending(session.status === "pending");
      if (session.status === "ready") setIdentity({ session });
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
      setIdentity({});
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setIdentity({});
      else setError(messageFrom(failure));
    } finally {
      setBusy("");
    }
  }

  const onSessionLost = useCallback((previous: OwnerSession, signInNotice: string) => {
    setIdentity((current) => current.session === previous ? { signInNotice } : current);
  }, []);

  function dismissTelegram() {
    setTelegramCode(undefined);
    saveTelegramCode();
  }

  const failureNotice = error || signInNotice;
  const alert = failureNotice ? <div className="notice error" role="alert"><span>{failureNotice}</span>{config ? null : <button className="button secondary small" type="button" onClick={() => { setError(""); setBusy("Checking connection…"); setRetry((n) => n + 1); }}>Retry</button>}</div> : null;
  if (session && config) return <SignedInWorkspace key={session.address} session={session} config={config} logout={logout} logoutBusy={Boolean(busy)} alert={alert} onSessionLost={onSessionLost}
    telegramCode={telegramCode} dismissTelegram={dismissTelegram} />;

  return <WorkspaceShell>
    {alert}
    {telegramCode && config?.fullOrbit?.telegramBot ? <p className="notice pending">Sign in to link your Telegram chat.</p> : null}
    {passkeyPending ? <p className="notice pending" role="status">Smart account setup is pending. Wait a few seconds, then sign in with your passkey.</p> : null}
    <Welcome signedIn={false} disabled={!config} busy={busy} onAction={login}
      onPasskey={config?.fullOrbit?.passkeys ? passkey : undefined} passkeyPending={passkeyPending} />
    <NetworkNotes config={config} />
  </WorkspaceShell>;
}
