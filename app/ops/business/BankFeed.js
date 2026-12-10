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

// To check, one line per payee (Jake, 10 Dec 2026: no endless list of payments): each with how many, the total and a suggested
// category already picked. Change a category and that payee's payments are filed; "File them all as suggested" files the rest at once.
// Ten payees show; the rest open with "Show all".
function ToCheck({ groups, busy, file }) {
  const [all, setAll] = useState(false), [pick, setPick] = useState({});
  const shown = all ? groups : groups.slice(0, 10), payments = groups.reduce((n, g) => n + g.count, 0);
  const cat = g => pick[g.payee] || g.suggested;
  return (
    <details className="bank-check" open>
      <summary><b>To check:</b> {payments} payment{payments === 1 ? '' : 's'} from {groups.length} payee{groups.length === 1 ? '' : 's'} the feed hadn’t seen filed before</summary>
      <p className="hint">Each payee has a suggested category. Change any that’s wrong (that payee’s payments are filed straight away), then file the rest as suggested. Later payments to the same payee follow what you chose.</p>
      <ul>{shown.map(g => (
        <li key={g.payee}><span><b>{g.payee}</b> · {g.count > 1 ? `${g.count} payments, ` : ''}{usd(g.total)} · {g.first === g.last ? g.first : `${g.first} to ${g.last}`}</span>
          <select aria-label={`Category for ${g.payee}`} value={cat(g)} disabled={busy}
            onChange={e => { setPick(p => ({ ...p, [g.payee]: e.target.value })); file(g.rows.map(row => ({ row, category: e.target.value }))); }}>
            {CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></li>))}</ul>
      {groups.length > 10 && <button type="button" className="chip small" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${groups.length} payees`}</button>}
      <div className="bar"><button type="button" className="chip primary" disabled={busy} onClick={() => file(groups.flatMap(g => g.rows.map(row => ({ row, category: cat(g) }))))}>File them all as suggested</button></div>
    </details>);
}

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
      {s.check?.length > 0 && <ToCheck groups={s.check} busy={!!busy} file={async rows => { if (await post({ action: 'category', rows }, 'category')) load(); }} />}
    </section>);
}
