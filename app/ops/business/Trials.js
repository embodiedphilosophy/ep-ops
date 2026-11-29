'use client';
import { useEffect, useState } from 'react';

// Business › Finance › Free trials (lib/ops/trials.js, /api/ops/trials). Read only. Loads after the page, so a slow Stripe never holds Finance back.
const when = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export default function Trials() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [tries, setTries] = useState(0);
  useEffect(() => {
    let off = false;
    setErr(''); setD(null);
    fetch(`/api/ops/trials${tries ? '?fresh=1' : ''}`).then(async r => { const j = await r.json().catch(() => ({})); if (off) return; if (r.ok) setD(j); else setErr(j.error || 'Couldn’t count the free trials just now. Try again in a moment.'); })
      .catch(() => { if (!off) setErr('Couldn’t reach the dashboard just now. Check your connection and try again.'); });
    return () => { off = true; };
  }, [tries]);

  const head = <h2 className="ops-sub">Free trials</h2>, again = <button type="button" className="btn btn-ghost" onClick={() => setTries(tries + 1)}>Try again</button>;
  if (err) return <section className="bz-panel aac" id="free-trials">{head}<p className="ops-note" role="alert">{err}</p>{again}</section>;
  if (!d) return <section className="bz-panel aac" id="free-trials" aria-busy="true">{head}<p className="ops-empty">Counting the free trials…</p></section>;
  if (!d.ok) return <section className="bz-panel aac" id="free-trials">{head}<p className="ops-note" role="status">{d.note}</p>{d.configured && again}</section>;

  return (
    <section className="bz-panel aac" id="free-trials">
      {head}
      <p className="ops-empty">Free trials started in the last {d.window_days} days, from Stripe (Circle’s paywalls charge through it). A trial costs nothing, so trials never show in the sales above. Data as of {when(d.as_of)}.</p>
      {d.note && <p className="ops-note" role="status">{d.note}</p>}
      {d.products.length === 0 ? <p className="ops-empty">No free trials in the last {d.window_days} days.</p> : d.products.map(p => (
        <div key={p.name}>
          <h3 className="aac-h3">{p.name}</h3>
          <ul className="ops-kpis aac-kpis">
            <li><span className="l">Started this month</span><span className="v">{p.started_this_month}</span><span className="d">{p.started} in the last {d.window_days} days</span></li>
            <li><span className="l">In their trial now</span><span className="v">{p.in_trial + p.leaving}</span><span className="d">{p.leaving ? `${p.leaving} already set to cancel before paying` : 'Not paid yet'}</span></li>
            <li><span className="l">Went on to pay</span><span className="v">{p.finished ? `${p.paid} of ${p.finished}` : '—'}</span><span className="d">{p.finished ? `${p.rate}% of finished trials; ${p.dropped} cancelled before the first charge` : 'No trial has finished yet'}</span></li>
            <li><span className="l">Paying now</span><span className="v">{p.paying_now}</span><span className="d">{p.paid > p.paying_now ? `${p.paid - p.paying_now} paid, then cancelled later` : 'Everyone who paid is still paying'}</span></li>
          </ul>
        </div>))}
    </section>
  );
}
