'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Ads › Calendar: what Ops proposes, with one press to say yes or no (lib/ops/adsproposals.js, /api/ops/ads-proposals).
const WORDS = {
  'fail-early': { head: p => `${p.campaign} didn’t pass its day-8 check.`, sub: 'Yes pauses it and moves every later pay-what-you-can course a week earlier. No lets it run its full two weeks.', yes: 'Pause it and move the rest up', no: 'Let it run',
    ask: 'Pause this campaign and move every later pay-what-you-can course a week earlier (the ads, the schedule and the site’s pay-what-you-can dates)?', done: j => `Done. ${j.paused} is paused and ${j.moved} later ${j.moved === 1 ? 'course moves' : 'courses move'} a week earlier.` },
  'pass-cost': { head: p => `${p.campaign} costs too much per drop-in or trial.`, sub: 'Yes pauses the campaign. No leaves it running.', yes: 'Pause it', no: 'Leave it running', ask: 'Pause this campaign?', done: j => `Done. ${j.paused} is paused.` },
  'monday-ad': { head: p => `${p.campaign}: this week’s Monday ad is drafted.`, sub: 'Yes puts a paused copy of your template ad in the Meditation Pass ad set; you add the words below in Meta, then switch it on yourself. No skips this week.', yes: 'Make the draft ad', no: 'Skip this week', ask: 'Make a paused copy of the template ad for this week?', done: j => `Done. “${j.ad}” is in the ad set, paused.` },
};
export default function Proposals({ items }) {
  const [busy, setBusy] = useState(0), [msg, setMsg] = useState(''), router = useRouter();
  const go = async (id, decision) => {
    const w = WORDS[items.find(p => p.id === id)?.kind] || WORDS['fail-early'];
    if (decision === 'approve' && !confirm(w.ask)) return;
    setBusy(id); setMsg('');
    try {
      const r = await fetch('/api/ops/ads-proposals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, decision }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setMsg(j.error || 'That didn’t go through. Nothing more was changed.');
      else { setMsg(j.status === 'dismissed' ? 'Dismissed.' : `${w.done(j)}${j.dry ? ' (Live changes are off, so Meta itself wasn’t touched.)' : ''}`); router.refresh(); }
    } catch { setMsg('That didn’t go through. Nothing more was changed.'); }
    setBusy(0);
  };
  if (!items.length && !msg) return null;
  return (
    <section className="ads-panel ads-proposals" aria-label="Waiting for your yes">
      <div className="ph"><h2>Waiting for your yes</h2></div>
      {items.map(p => { const w = WORDS[p.kind] || WORDS['fail-early']; return (
        <div key={p.id} className="ads-proposal">
          <p><b>{w.head(p)}</b> {p.kind === 'monday-ad' ? '' : p.why}</p>
          {p.kind === 'monday-ad' && <p>{(() => { try { const a = JSON.parse(p.plan || '{}'); return <>“{a.headline}”. {a.text}{a.warning && <i> {a.warning}</i>}</>; } catch { return p.why; } })()}</p>}
          <p className="sub">{w.sub}</p>
          <div className="rt-actions">
            <button type="button" className="chip primary" disabled={busy === p.id} onClick={() => go(p.id, 'approve')}>{w.yes}</button>
            <button type="button" className="chip" disabled={busy === p.id} onClick={() => go(p.id, 'dismiss')}>{w.no}</button>
          </div>
        </div>
      ); })}
      {msg && <p className="sub" role="status">{msg}</p>}
    </section>
  );
}
