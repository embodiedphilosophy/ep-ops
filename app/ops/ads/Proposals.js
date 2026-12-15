'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Ads › Calendar: what Ops proposes, with one press to say yes or no (lib/ops/adsproposals.js, /api/ops/ads-proposals).
export default function Proposals({ items }) {
  const [busy, setBusy] = useState(0), [msg, setMsg] = useState(''), router = useRouter();
  const go = async (id, decision) => {
    if (decision === 'approve' && !confirm('Pause this campaign and move every later pay-what-you-can course a week earlier (the ads, the schedule and the site’s pay-what-you-can dates)?')) return;
    setBusy(id); setMsg('');
    try {
      const r = await fetch('/api/ops/ads-proposals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, decision }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'That didn’t go through. Nothing more was changed.');
      else { setMsg(j.status === 'dismissed' ? 'Dismissed. It will run on as planned.' : `Done. ${j.paused} is paused and ${j.moved} later ${j.moved === 1 ? 'course moves' : 'courses move'} a week earlier.${j.dry ? ' (Live changes are off, so Meta itself wasn’t touched.)' : ''}`); router.refresh(); }
    } catch { setMsg('That didn’t go through. Nothing more was changed.'); }
    setBusy(0);
  };
  if (!items.length && !msg) return null;
  return (
    <section className="ads-panel ads-proposals" aria-label="Waiting for your yes">
      <div className="ph"><h2>Waiting for your yes</h2></div>
      {items.map(p => (
        <div key={p.id} className="ads-proposal">
          <p><b>{p.campaign} didn’t pass its day-8 check.</b> {p.why}</p>
          <p className="sub">Yes pauses it and moves every later pay-what-you-can course a week earlier. No lets it run its full two weeks.</p>
          <div className="rt-actions">
            <button type="button" className="chip primary" disabled={busy === p.id} onClick={() => go(p.id, 'approve')}>Pause it and move the rest up</button>
            <button type="button" className="chip" disabled={busy === p.id} onClick={() => go(p.id, 'dismiss')}>Let it run</button>
          </div>
        </div>
      ))}
      {msg && <p className="sub" role="status">{msg}</p>}
    </section>
  );
}
