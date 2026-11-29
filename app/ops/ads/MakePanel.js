'use client';
import { useEffect, useState } from 'react';

// Ads › Autonomy › "Make and Ops side by side": what Make's Ad Agent did, set beside what Ops would have done (lib/ops/adsmake.js). Read only. It does not say which is right.
const KINDS = [['agree', 'Agree'], ['ops_only', 'Ops only'], ['make_only', 'Make only'], ['different', 'Different action']];
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

export default function MakePanel() {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { fetch('/api/ops/ads-make').then(r => r.json().then(j => r.ok ? setD(j) : setErr(j.error || 'Couldn’t put Make and Ops side by side just now.'))).catch(() => setErr('Couldn’t put Make and Ops side by side just now.')); }, []);
  const head = <div className="ph"><div><h2>Make and Ops side by side</h2><p className="sub">Make’s Ad Agent is the one acting on your ads today. This puts what it did each day next to what Ops’ rules would have done, so you can see how much they agree before handing over. It does not say which is right: they use different lines.</p></div></div>;
  if (err) return <section className="ads-panel" aria-label="Make and Ops side by side">{head}<p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel" aria-label="Make and Ops side by side">{head}<p className="ops-empty">Reading Make’s log…</p></section>;
  if (d.db === false) return <section className="ads-panel" aria-label="Make and Ops side by side">{head}<p className="ads-mode bad" role="alert">The dashboard’s database can’t be used right now, so Ops can’t say what it would have done.</p></section>;
  const r = d.result;
  return (
    <section className="ads-panel ads-make" aria-label="Make and Ops side by side">
      {head}
      <p className={`ads-mode ${d.mode === 'AUTO' || d.mode === 'UNKNOWN' ? 'warn' : 'good'}`} role="status"><b>Make’s mode: {d.mode === 'UNKNOWN' ? 'not readable' : d.mode}.</b> {d.note}</p>
      {d.settings && <p className="sub">Make’s lines today: pauses below {d.settings.pause_below}×, scales at {d.settings.scale_at}× after {d.settings.min_purchases} purchases, no sooner than {d.settings.days_between} days between raises; it waits for ${d.settings.min_spend} spent (${d.settings.no_sale} with no sale). Ops’ starting lines: turns off below 1.2×, raises at 1.5× or better, every 48 hours at most.</p>}
      {!d.log.ok ? <p className="ads-mode bad" role="alert"><b>Make’s log couldn’t be compared.</b> {d.log.note}</p> : r && <>
        <ul className="ads-kpis" aria-label="Agreement over the last 14 days">
          <li><span className="l">Agreement, last {r.window.days} days</span><span className="v">{r.rate == null ? '—' : `${r.rate}%`}</span></li>
          {KINDS.map(([k, l]) => <li key={k}><span className="l">{l}</span><span className="v">{r.counts[k]}</span></li>)}
        </ul>
        {r.total === 0 ? <p className="ops-empty">Nothing to compare yet. Ops has to run its morning rules on campaigns it looks after (built here, or adopted), and Make has to have acted on the same ad sets on the same days.</p> : <p className="sub">{r.total} ad set decision{r.total === 1 ? '' : 's'} compared between {day(r.window.from)} and {day(r.window.to)}, on days Ops ran and only for ad sets under Ops’ rules.</p>}
        <p className="sub">Left out: {r.not_compared.not_under_ops} Make action{r.not_compared.not_under_ops === 1 ? '' : 's'} on ad sets Ops doesn’t look after, {r.not_compared.ops_did_not_run} on days Ops didn’t run, {r.not_compared.step_off} where that step was Off, {r.not_compared.manual} done by a person, {r.not_compared.other} of another kind.</p>
        {r.differences.length > 0 && <details open><summary>Where they differ ({r.differences.length})</summary>
          <ul className="ads-notes">{r.differences.map((x, i) => <li key={i}><b>{day(x.day)}, {x.adset || x.adset_id}</b>{x.campaign ? ` (${x.campaign})` : ''}: {KINDS.find(k => k[0] === x.kind)[1]}.<br />{x.make ? `${x.make.text}. ` : 'Make did nothing. '}{x.ops ? `${x.ops.text}. ` : 'Ops would have done nothing. '}<span className="sub">{x.why}</span></li>)}</ul></details>}
      </>}
    </section>);
}
