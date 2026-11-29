'use client';
import { useEffect, useState } from 'react';

// Ads › Autonomy: one compact, read-only line about the revenue floor (what the ads must bring this month, what they have brought, what more spending would take). The full card is on Business › Forecast
// (directors). Nothing here changes a rule: the 1.2× and 1.5× lines stay as they are.
const usd = n => (n == null ? '—' : `$${Math.round(n).toLocaleString('en-US')}`);
const SRC = { real_sales: 'real sales', meta: 'Meta’s number', mixed: 'real sales where matched, Meta’s number for the rest', none: '' };
export default function FloorLine({ director }) {
  const [f, setF] = useState(undefined), [why, setWhy] = useState('');
  useEffect(() => { fetch('/api/ops/ads-floor').then(r => r.json().then(j => { if (!r.ok) throw new Error(j.error); setF(j.floor); setWhy(j.reason || ''); })).catch(e => { setF(null); setWhy(e.message); }); }, []);
  if (f === undefined) return <section className="ads-panel" aria-label="The revenue floor"><p className="ops-empty">Reading the revenue floor…</p></section>;
  if (!f) return <section className="ads-panel" aria-label="The revenue floor"><p className="ads-mode" role="status"><b>The revenue floor.</b> {why || 'Ops couldn’t work it out just now.'}</p></section>;
  const s = f.spend_needed;
  return (
    <section className="ads-panel ads-floor" aria-label="The revenue floor">
      <div className="ph"><h2>The revenue floor</h2><span className={`ads-pill ${f.status === 'behind' ? 'warn' : f.status === 'not_enough_data' ? 'calm' : 'good'}`}>{f.label}</span></div>
      <p className="sub">{f.headline}</p>
      {f.status !== 'not_enough_data' && <ul className="ads-kpis" aria-label="The floor in numbers">
        <li><span className="l">Ads must bring this month</span><span className="v">{usd(f.ads_must_bring)}</span></li>
        <li><span className="l">Brought so far{SRC[f.source] ? ` (${SRC[f.source]})` : ''}</span><span className="v">{usd(f.brought_so_far)}</span></li>
        <li><span className="l">{s?.closes === false ? 'More spending' : 'More ad spend at today’s return'}</span><span className="v">{s?.closes === false ? 'would not close it' : s?.extra != null ? usd(s.extra) : '—'}</span></li>
      </ul>}
      <p className="sub">It only says where the month stands: nothing changes by itself, and the 1.2× and 1.5× rules are as they were.{director ? <> <a href="/ops/business?view=forecast#floor">See the whole floor on Business › Forecast.</a></> : ''}</p>
    </section>);
}
