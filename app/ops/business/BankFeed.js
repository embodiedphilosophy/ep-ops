'use client';
import { useEffect, useState } from 'react';
import { CATEGORIES } from './bankcategories';

// Business › Finance › Bank feed (lib/ops/bankfeed.js), directors only: connect Relay through Plaid's own sign-in window (Ops
// never sees the bank password), see each account's balance and the last sync, sync now, and file the payments the feed
// couldn't place. Plaid's window is loaded from cdn.plaid.com only when Connect is pressed.
const usd = n => `${n < 0 ? '−' : ''}$${Math.abs(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ago = at => { const m = Math.round((Date.now() - Date.parse(at)) / 6e4); return m < 2 ? 'just now' : m < 90 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
const loadPlaid = () => window.Plaid ? Promise.resolve(window.Plaid) : new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'https://cdn.plaid.com/link/v2/stable/link-initialize.js'; s.onload = () => ok(window.Plaid); s.onerror = () => no(new Error('Plaid’s window didn’t load. Check the connection and try again.')); document.head.appendChild(s);
});

export default function BankFeed() {
  const [s, setS] = useState(null), [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const load = async () => { const r = await fetch('/api/ops/bank').catch(() => null); const j = await r?.json().catch(() => null); if (r?.ok) setS(j); else setErr(j?.error || 'Couldn’t read the bank feed.'); };
  useEffect(() => { load(); }, []);
  const post = async (body, what) => {
    setBusy(what); setErr(''); setMsg('');
    const r = await fetch('/api/ops/bank', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy('');
    if (!r?.ok) { setErr(j?.error || 'Couldn’t reach the dashboard. Try again.'); return null; }
    if (j.message) setMsg(j.message);
    return j;
  };
  const connect = async () => {
    setErr(''); setMsg('');
    const j = await post({ action: 'link' }, 'link'); if (!j) return;
    try {
      const Plaid = await loadPlaid();
      setBusy('link');
      Plaid.create({ token: j.linkToken, onSuccess: async (publicToken, meta) => { await post({ action: 'connect', publicToken, institution: meta?.institution?.name || '' }, 'connect'); load(); },
        onExit: (e) => { setBusy(''); if (e?.display_message || e?.error_message) setErr(e.display_message || e.error_message); } }).open();
    } catch (e) { setBusy(''); setErr(e.message); }
  };
  if (!s) return <section className="bz-panel" aria-label="Bank feed"><h2 className="ops-sub">Bank feed</h2><p className="hint">{err || 'Loading…'}</p></section>;
  return (
    <section className="bz-panel bank" aria-label="Bank feed">
      <h2 className="ops-sub">Bank feed</h2>
      {!s.configured ? <p className="fc-sub">Not set up yet. The bank feed reads Relay through Plaid. Once Plaid’s keys are in Vercel (<code>PLAID_CLIENT_ID</code>, <code>PLAID_SECRET</code>), connect Relay here and cash and expenses keep themselves up to date every hour.</p>
        : !s.items.length ? <p className="fc-sub">No bank connected. Connect Relay and every hour Ops writes the balance and each new payment out to the Revenue & Metrics sheet, so cash and operating profit stay current. You sign in to Relay in Plaid’s own window; Ops never sees the password and can’t move money.</p>
        : <p className="fc-sub">Cash and new payments out come from the bank every hour{s.last?.at ? `; last read ${ago(s.last.at)}` : ''}. Money in isn’t added here: sales already come in from Stripe and PayPal.</p>}
      {s.items.map(it => (
        <div key={it.id} className="bank-item">
          <div className="bank-head"><b>{it.institution}</b><span className="sub">connected by {it.connected_by}</span>
            <button type="button" className="chip small" disabled={!!busy} onClick={async () => { if (confirm(`Disconnect ${it.institution}? Cash and expenses stop updating from it. Nothing already in the sheet changes.`)) { await post({ action: 'disconnect', id: it.id }, 'disconnect'); load(); } }}>Disconnect</button></div>
          {it.error && <p className="hint err" role="alert">{it.error}</p>}
          {it.accounts?.length > 0 && <ul className="fc-list">{it.accounts.map(a => <li key={a.id}><span>{a.name}{a.mask ? ` ··${a.mask}` : ''}</span><b>{usd(a.balance)}</b></li>)}</ul>}
        </div>))}
      {s.items.length > 1 && <p><b>Cash across these accounts: {usd(s.cash)}</b></p>}
      <div className="bar">
        {s.configured && <button type="button" className={`chip ${s.items.length ? '' : 'primary'}`} disabled={!!busy} onClick={connect}>{busy === 'link' || busy === 'connect' ? 'Connecting…' : s.items.length ? 'Connect another account' : 'Connect Relay'}</button>}
        {s.items.length > 0 && <button type="button" className="chip primary" disabled={!!busy} onClick={async () => { await post({ action: 'sync' }, 'sync'); load(); }}>{busy === 'sync' ? 'Reading the bank…' : 'Sync now'}</button>}
        {(err || msg) && <span className={`hint${err ? ' err' : ''}`} role="status">{err || msg}</span>}
      </div>
      {s.check?.length > 0 && (
        <div className="bank-check" aria-label="Payments to check">
          <h3>To check ({s.check.length})</h3>
          <p className="hint">The feed hadn’t seen these payees before, so it filed them as Other Expense. Pick where each belongs; the next payment to the same payee follows your choice.</p>
          <ul>{s.check.map(r => (
            <li key={r.row}><span>{r.date} · {r.payee} · {usd(r.amount)} · {r.account}</span>
              <select aria-label={`Category for ${r.payee} on ${r.date}`} defaultValue={r.category} disabled={!!busy}
                onChange={async e => { if (await post({ action: 'category', row: r.row, category: e.target.value }, 'category')) load(); }}>
                {CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></li>))}</ul>
        </div>)}
    </section>);
}
