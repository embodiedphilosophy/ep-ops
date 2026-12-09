'use client';
import { useState } from 'react';

// "Connect an existing page" (Jake, 9 Dec 2026): some landing pages are made by hand or elsewhere (Heart of Recognition). Paste
// its link and the program card shows it like any other page. Also changes or takes off a link already connected.
export default function ConnectPage({ series, current = '', onDone, onCancel }) {
  const [link, setLink] = useState(current), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const post = async body => {
    setBusy(true); setErr('');
    const res = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ series, ...body }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setErr(j?.error || 'Couldn’t reach the dashboard. Try again.'); return null; }
    return j;
  };
  const connect = async e => {
    e.preventDefault();
    const j = await post({ action: 'connect', link: link.trim() });
    if (j) onDone?.(j.url, j.message);
  };
  const disconnect = async () => {
    if (!window.confirm('Take this link off the program? The page itself stays where it is.')) return;
    const j = await post({ action: 'disconnect' });
    if (j) onDone?.('', j.message);
  };
  return (
    <form className="lp-connect" onSubmit={connect}>
      <label className="lp-f wide">The landing page’s link
        <input type="url" value={link} placeholder="https://www.embodiedphilosophy.com/…" onChange={e => setLink(e.target.value)} disabled={busy} autoFocus />
      </label>
      <div className="lp-connect-do">
        <button type="submit" className="chip small primary" disabled={busy || !link.trim() || link.trim() === current}>{busy ? 'Saving…' : current ? 'Save the new link' : 'Connect'}</button>
        {current && <button type="button" className="chip small" onClick={disconnect} disabled={busy}>Take the link off</button>}
        {onCancel && <button type="button" className="chip small" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
      {err && <p className="hint err" role="alert">{err}</p>}
    </form>);
}
