'use client';
import { useEffect, useState } from 'react';
import './ads.css';

// Room to widen: running offers that look strong, with audiences not yet tried on them. "Draft a wider test" makes a new unsent draft; nothing goes to Meta from here.
const API = '/api/ops/ads-widen';
export default function Widen() {
  const [d, setD] = useState(null), [fl, setFl] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [made, setMade] = useState({});
  useEffect(() => { fetch(API).then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error); setD(j.opportunities); setFl(j.floor || null); })).catch(e => setErr(e.message)); }, []);
  const draft = async o => {
    setBusy(o.campaign_id); setErr('');
    try { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'draft', campaign_id: o.campaign_id, confirm: true }) }), j = await r.json(); if (!r.ok) throw new Error(j.error); setMade(m => ({ ...m, [o.campaign_id]: j })); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  return (
    <section className="ads-panel" aria-label="Room to widen">
      <div className="ph"><h2>Room to widen</h2></div>
      <p className="sub">Offers doing well enough to try on more audiences. Nothing is sent to Meta: “Draft a wider test” only makes a new draft, with audiences this offer hasn’t tried, for you to review.</p>
      {fl && <p className={`ads-mode ${fl.status === 'behind' ? 'warn' : ''}`} role="status"><b>The revenue floor:</b> {fl.headline}{fl.status === 'behind' ? ' The offers below are listed strongest evidence first.' : ''}</p>}
      {err && <p className="hint err" role="alert">{err}</p>}
      {!d && !err && <p className="ops-empty">Looking…</p>}
      {d && !d.length && <p className="ops-empty">Nothing stands out yet. An offer is listed once it has a good return over two weeks, enough spending and sales, room in its budget, and audiences it hasn’t tried.</p>}
      {d && d.length > 0 && <ul className="ads-facts-list">{d.map(o => (
        <li key={o.campaign_id}><div><b>{o.offer}</b><br />{o.evidence}<br /><span className="ads-cap">Audiences not yet tried with it: {o.candidates.map(c => c.name).join(', ')}.</span>
          {made[o.campaign_id] && <><br /><a href={`/ops/ads/${made[o.campaign_id].id}`}>Open the draft</a>. {made[o.campaign_id].notes.join(' ')}</>}</div>
          <button className="soc-btn small" type="button" disabled={busy === o.campaign_id || !!made[o.campaign_id]} onClick={() => draft(o)}>{busy === o.campaign_id ? 'Making…' : made[o.campaign_id] ? 'Drafted' : 'Draft a wider test'}</button></li>))}</ul>}
    </section>);
}
