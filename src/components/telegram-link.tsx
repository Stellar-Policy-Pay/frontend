import { ArrowUpRight, Send } from "lucide-react";
import { useState } from "react";
import { messageFrom, ownerApi } from "../lib/api";

export function TelegramLink({ bot, code, owner, dismiss, onUnauthorized }: {
  bot: string; code?: string; owner: string; dismiss: () => void; onUnauthorized: (failure: unknown) => boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const username = bot.replace(/^@/, "");
  const url = /^[A-Za-z0-9_]{5,32}$/.test(username) ? `https://t.me/${username}` : undefined;

  async function changeLink(pairing?: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = pairing ? await ownerApi.pairTelegram(pairing, owner) : await ownerApi.unlinkTelegram(owner);
      dismiss();
      setNotice(result.linked ? "Telegram chat connected." : "Telegram chat disconnected.");
    } catch (failure) {
      if (!onUnauthorized(failure)) setError(messageFrom(failure));
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel telegram-panel" aria-labelledby="telegram-title">
    <div className="section-heading"><span className="section-icon"><Send size={19} aria-hidden="true" /></span>
      <div><h2 id="telegram-title">Telegram</h2><p>Check your vaults and recent payments in a private chat.</p></div>
    </div>
    {code ? <p className="muted">This link connects the Telegram chat to the account currently signed in.</p> : null}
    {error ? <p className="notice error" role="alert">{error}</p> : null}
    {notice ? <p className="notice success" role="status">{notice}</p> : null}
    <div className="button-row">
      {code ? <>
        <button type="button" className="button primary" disabled={busy} onClick={() => void changeLink(code)}>{busy ? "Linking…" : "Link Telegram chat"}</button>
        <button type="button" className="button secondary" disabled={busy} onClick={() => { dismiss(); setError(""); }}>Dismiss</button>
      </> : <>
        {url ? <a className="button secondary" href={url} target="_blank" rel="noreferrer">Open Telegram <ArrowUpRight size={14} aria-hidden="true" /></a> : null}
        <button type="button" className="button secondary" disabled={busy} onClick={() => void changeLink()}>{busy ? "Disconnecting…" : "Disconnect Telegram"}</button>
      </>}
    </div>
  </section>;
}
