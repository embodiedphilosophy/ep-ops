'use client';
import { useEffect, useState } from 'react';

const API = '/api/ops/ads-suggestions';
const post = async body => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That didn’t work. Try again in a moment.'); return j; };
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { maximumFractionDigits: 0 });
const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const TONE = { 'well supported': 'good', 'some support': 'calm', early: 'warn' };
const STATUS = { suggested: ['Suggested', 'calm'], built: ['Draft built', 'warn'], waiting: ['Waiting for approval', 'warn'], launched: ['Launched', 'good'] };

function Card({ c, reasons, reload, setMsg, setErr }) {
  const [busy, setBusy] = useState(''), [ask, setAsk] = useState(false), [reason, setReason] = useState('');
  const run = async (key, body, ok) => { setErr(''); setMsg(''); setBusy(key); try { const j = await post(body); await reload(); setMsg(ok(j)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const k = c.contains || {};
  return (
    <li className={`sug-card ${c.status}`} aria-label={c.headline}>
      <div className="sug-top"><span className="ads-pill">{c.kind_label}</span><span className={`ads-pill ${(STATUS[c.waiting ? 'waiting' : c.status] || [])[1]}`}>{(STATUS[c.waiting ? 'waiting' : c.status] || [c.status])[0]}</span>
        <span className={`ads-pill ${TONE[c.confidence.level]}`} title={c.confidence.text}>{c.confidence.label}</span><span className="sub">{c.note}</span></div>
      <h3>{c.headline}</h3>
      {c.dismissed_before && <p className="sub" role="note">You dismissed this on {day(c.dismissed_before.at.slice(0, 10))} ({c.dismissed_before.reason_text}). It is back, lower down the list.</p>}
      <p className="sub sug-why-label"><b>Why</b></p>
      {c.why_worded && <p className="sug-worded">{c.why_worded}</p>}
      <ul className="sug-lines">{c.lines.map((l, i) => <li key={i}>{l.text} <a href={l.href}>{l.label}</a></li>)}</ul>
      <p className="sub">{c.confidence.text}</p>
      <div className="sug-box"><b>What the draft will contain</b>
        <p>{k.text}</p>
        <p className="sub">{k.goal} · {k.structure === 'advantage' ? 'Advantage+' : 'Targeting test, 5 × 5'} · {k.daily_cents ? `${usd(k.daily_cents)} a day to start` : 'budget as before'}{k.dates?.start_date ? ` · ${day(k.dates.start_date)}${k.dates.end_date ? ` to ${day(k.dates.end_date)}` : ''}` : ' · dates to be set'}</p>
        {k.audiences?.length > 0 && <p className="sub">Audiences: {k.audiences.join(' · ')}</p>}</div>
      {c.waiting && <p className="sug-box" role="note"><b>Built by Ops, not by a person.</b> Ops built this draft by itself on {day((c.built_at || '').slice(0, 10))}. Nothing has been sent to Meta. A person has to read the words, look at the pictures and press Launch.</p>}
      <p className="sug-floor" role="note"><b>The revenue floor.</b> {c.floor_line}</p>
      {c.results && <p className="sug-results" role="status"><b>How it is doing.</b> {c.results.text} <a href={`/ops/ads/${c.draft_id}`}>Open the campaign</a></p>}
      <div className="sug-act">
        {c.status === 'suggested' && !ask && <><button className="soc-btn primary" disabled={!!busy} onClick={() => confirm(`Build the draft?\n\nThis makes an unsent draft: the copy is written once, the pictures are cut, the audiences are chosen. Nothing goes to Meta until a person presses Launch.`) && run('build', { action: 'build', id: c.id, confirm: true }, j => j.existing ? 'That draft was already built.' : 'The draft is ready for review.').then(() => {})}>{busy === 'build' ? 'Building the draft…' : 'Build the draft'}</button>
          <button className="soc-btn" disabled={!!busy} onClick={() => setAsk(true)}>Dismiss</button></>}
        {c.status === 'suggested' && ask && <div className="sug-dismiss" role="group" aria-label="Dismiss this suggestion">
          <label>Why? (optional)<select value={reason} onChange={e => setReason(e.target.value)}><option value="">No reason</option>{reasons.map(r => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
          <button className="soc-btn" disabled={!!busy} onClick={() => run('dismiss', { action: 'dismiss', id: c.id, reason }, () => 'Dismissed. It stays hidden for 30 days.')}>Dismiss for 30 days</button>
          <button className="soc-btn" onClick={() => setAsk(false)}>Keep it</button></div>}
        {c.draft_id && c.status === 'built' && <a className="soc-btn primary" href={`/ops/ads/${c.draft_id}`}>{c.sent_paused ? 'Open it: sent to Meta, paused' : 'Review the draft'}</a>}
        {c.status === 'launched' && <a className="soc-btn" href={`/ops/ads/${c.draft_id}`}>Open the campaign</a>}
      </div>
    </li>);
}

export default function Suggestions() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState('');
  const load = () => fetch(API).then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the suggestions')))).catch(() => setErr('Couldn’t read the suggestions'));
  useEffect(() => { load(); }, []);
  if (err && !d) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Working out what is worth trying…</p>;
  if (!d.ok) return <p className="hint err" role="alert">The suggestions can’t be worked out right now: {d.reason}. Nothing has been lost.</p>;
  const open = d.cards.filter(c => c.status === 'suggested'), waiting = d.cards.filter(c => c.status === 'built' && c.waiting), built = d.cards.filter(c => c.status === 'built' && !c.waiting), done = d.cards.filter(c => c.status === 'launched');
  const props = { reasons: d.reasons, reload: load, setMsg, setErr };
  return (
    <div className="ads">
      <section className="ads-panel sug-floorbar" aria-label="Where the month stands"><div className="ph"><h2>Where the month stands</h2></div><p>{d.floor_line}</p></section>
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
      {d.notes.map((n, i) => <p key={i} className="ads-mode" role="note">{n}</p>)}
      <section className="ads-panel" aria-label="Suggested">
        <div className="ph"><h2>To try</h2><span className="sub">best first · a suggestion is a lead to look at, not proof</span></div>
        {!open.length ? <p className="ops-empty">{d.empty}</p> : <ul className="sug-list">{open.map(c => <Card key={c.id} c={c} {...props} />)}</ul>}
      </section>
      {waiting.length > 0 && <section className="ads-panel" aria-label="Waiting for approval"><div className="ph"><h2>Waiting for approval</h2><span className="sub">built by Ops; only a person can launch</span></div><ul className="sug-list">{waiting.map(c => <Card key={c.id} c={c} {...props} />)}</ul></section>}
      {built.length > 0 && <section className="ads-panel" aria-label="Drafts built"><div className="ph"><h2>Drafts waiting for you</h2></div><ul className="sug-list">{built.map(c => <Card key={c.id} c={c} {...props} />)}</ul></section>}
      {done.length > 0 && <section className="ads-panel" aria-label="Launched"><div className="ph"><h2>Launched</h2><span className="sub">with how each is doing</span></div><ul className="sug-list">{done.map(c => <Card key={c.id} c={c} {...props} />)}</ul></section>}
      {d.held?.length > 0 && <section className="ads-panel" aria-label="Held back"><div className="ph"><h2>Held back</h2><span className="sub">an idea that did not work in a test is not suggested again for 90 days</span></div><ul className="ads-notes">{d.held.map((h, i) => <li key={i}><b>{h.headline}.</b> {h.text}</li>)}</ul></section>}
      {d.hidden.length > 0 && <details className="ads-panel" aria-label="Dismissed"><summary>{d.hidden.length} dismissed (hidden for 30 days)</summary>
        <ul className="sug-list">{d.hidden.map(h => <li key={h.id} className="sug-card"><b>{h.headline}</b><p className="sub">{h.reason_text}. Back on {day(h.back_on)}.</p>
          <button className="soc-btn" onClick={async () => { try { await post({ action: 'restore', id: h.id }); await load(); } catch (e) { setErr(e.message); } }}>Put it back</button></li>)}</ul></details>}
    </div>);
}
