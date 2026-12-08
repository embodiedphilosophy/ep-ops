'use client';
import { useEffect, useState } from 'react';
import FloorLine from './FloorLine';

// Ads › Overview: the first page of Ads. It answers three questions in order — is anything wrong, what is waiting for me, are the ads on pace —
// and shows how the parts of Ads fit together. It only reads (the safety net's last check, Ops' own campaigns, suggestions, experiments, the floor);
// every button that changes anything lives on the page it links to.
const STEPS = [
  ['Launch', 'In a program’s Launch tab, switch on “Run Meta ads for this launch”.', '/ops/programs?view=launches'],
  ['Review', 'Ops builds a draft campaign. You check the words, pictures and budget, then launch it.', '/ops/ads?view=campaigns'],
  ['Watch', 'The safety net checks the whole Meta account every hour and tells you if money is at risk.', '/ops/ads?view=settings&part=safety'],
  ['Learn', 'Results show which pictures, words and audiences work.', '/ops/ads?view=works'],
  ['Next', 'Ops suggests what to try next. A person always decides.', '/ops/ads?view=next'],
];
const TONE = { red: 'bad', amber: 'warn', green: 'good', grey: 'calm' };
const ago = iso => { if (!iso) return ''; const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? `${m} minute${m === 1 ? '' : 's'} ago` : `${Math.round(m / 60)} hour${Math.round(m / 60) === 1 ? '' : 's'} ago`; };
const get = url => fetch(url).then(r => r.json().then(j => (r.ok ? j : null))).catch(() => null);

export default function Overview({ director }) {
  const [safe, setSafe] = useState(undefined), [ops, setOps] = useState(undefined), [sug, setSug] = useState(undefined), [exp, setExp] = useState(undefined);
  useEffect(() => {
    get('/api/ops/ads-safety').then(setSafe);
    get('/api/ops/ads').then(setOps);
    get('/api/ops/ads-suggestions').then(setSug);
    get('/api/ops/ads-experiments').then(setExp);
  }, []);

  const wrong = (safe?.board || []).filter(b => b.status === 'red' || b.status === 'amber').sort((a, b) => (a.status === 'red' ? 0 : 1) - (b.status === 'red' ? 0 : 1));
  const camps = ops?.campaigns || [], drafts = camps.filter(c => c.status === 'draft'), live = camps.filter(c => c.status === 'live');
  const cards = sug?.cards?.length || 0, proposals = exp?.proposals?.length || 0, running = exp?.running?.length || 0;
  const waiting = [
    ...drafts.map(c => ({ key: c.id, text: <>Draft to review: <a href={`/ops/ads/${c.id}`}>{c.name}</a></> })),
    ...(cards ? [{ key: 'sug', text: <><a href="/ops/ads?view=next">{cards} suggestion{cards === 1 ? '' : 's'}</a> ready to become a draft</> }] : []),
    ...(proposals ? [{ key: 'exp', text: <><a href="/ops/ads?view=next&part=experiments">{proposals} test{proposals === 1 ? '' : 's'}</a> worth running</> }] : []),
  ];
  const loading = x => x === undefined;

  return (
    <div className="ads ads-overview">
      <section className="ads-panel" aria-label="Is anything wrong?">
        <div className="ph"><h2>Is anything wrong?</h2>{safe?.last_ok_at && <span className="sub">The safety net checked {ago(safe.last_ok_at)}</span>}</div>
        {loading(safe) ? <p className="ops-empty">Reading the safety net…</p>
          : !safe ? <p className="hint err" role="alert">Couldn’t read the safety net just now. <a href="/ops/ads?view=settings&part=safety">Open it</a></p>
          : !wrong.length ? <p className="ads-mode good" role="status"><b>All clear.</b> Nothing in the ad account needs a look.</p>
          : <ul className="ov-list">{wrong.map(b => (
              <li key={b.id}><span className={`ads-pill ${TONE[b.status]}`}>{b.status === 'red' ? 'Needs a look' : 'Worth a look'}</span>
                <span><b>{b.title}.</b> {b.headline}</span></li>))}
              <li className="more"><a href="/ops/ads?view=settings&part=safety">Open the safety net for the details and what to do</a></li></ul>}
      </section>

      <section className="ads-panel" aria-label="What is waiting for you">
        <div className="ph"><h2>What is waiting for you</h2></div>
        {loading(ops) || loading(sug) || loading(exp) ? <p className="ops-empty">Looking…</p>
          : !waiting.length ? <p className="ops-empty">Nothing is waiting. New drafts appear here when a launch has ads switched on.</p>
          : <ul className="ov-list">{waiting.map(w => <li key={w.key}><span>{w.text}</span></li>)}</ul>}
        {!loading(ops) && <p className="sub">{live.length ? `${live.length} campaign${live.length === 1 ? '' : 's'} built in Ops ${live.length === 1 ? 'is' : 'are'} running. ` : 'No campaign built in Ops is running yet. '}
          {running ? `${running} test${running === 1 ? ' is' : 's are'} running. ` : ''}<a href="/ops/ads?view=campaigns">See every campaign, including the ones made in Meta</a></p>}
      </section>

      <FloorLine director={director} />

      <section className="ads-panel" aria-label="How Ads works">
        <div className="ph"><h2>How Ads works</h2><span className="sub">Each step is a tab. Nothing is sent to Meta until a person presses a button.</span></div>
        <ol className="ov-steps">{STEPS.map(([t, d, href], i) => <li key={t}><a href={href}><span className="n">{i + 1}</span><b>{t}</b></a><p>{d}</p></li>)}</ol>
        <p className="sub">How much Ops may change in Meta by itself, and the switch that stops all of it, are in <a href="/ops/ads?view=settings&part=autonomy">Settings › Autonomy</a>.</p>
      </section>
    </div>);
}
