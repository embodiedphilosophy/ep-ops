'use client';
import { useEffect, useState } from 'react';

const API = '/api/ops/ads-experiments';
const post = async body => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That didn’t work. Try again in a moment.'); return j; };
const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const TONE = { win: 'good', loss: 'bad', inconclusive: 'warn', too_early: 'calm' };
const STATE_WORD = { off: 'Off', recommend: 'Recommend only', on: 'On' };
const num = n => (n.unit === 'ratio' ? `${+Number(n.value).toFixed(2)}×` : n.unit === 'usd' ? `$${Number(n.value).toLocaleString('en-US')}` : String(n.value));

function Evidence({ lines }) { return lines?.length ? <ul className="sug-lines">{lines.map((l, i) => <li key={i}>{l.text} <a href={l.href}>{l.label}</a></li>)}</ul> : null; }

function Actions({ busy, children }) { return <div className="sug-act" aria-busy={!!busy}>{children}</div>; }

export default function Experiments() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState('');
  const load = () => fetch(API).then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the experiments')))).catch(() => setErr('Couldn’t read the experiments'));
  useEffect(() => { load(); }, []);
  if (err && !d) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Reading the experiments…</p>;
  if (!d.ok) return <p className="hint err" role="alert">The experiments can’t be read right now: {d.reason}. Nothing has been lost.</p>;
  const run = async (key, body, ok) => { setErr(''); setMsg(''); setBusy(key); try { const j = await post(body); await load(); setMsg(ok(j)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const readMsg = j => (j.done ? `Read: ${j.verdict.word}. ${j.verdict.text} It is written down under Findings.` : `Not written down yet: ${j.verdict.text}`);
  const auto = ['experiment_reading', 'suggestion_reading'].map(k => d.modes[k]);
  return (
    <div className="ads ads-exp">
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
      {d.notes.map((n, i) => <p key={i} className="ads-mode" role="note">{n}</p>)}
      <section className="ads-panel" aria-label="How this works">
        <div className="ph"><h2>How experiments work</h2></div>
        <p className="sub">An experiment states what you expect, how much it should win by, and the day it is read. Ops proposes experiments from what it already knows; <b>only a person starts one</b> (by building its draft and pressing Launch). When the read date comes Ops only reads the numbers, judged on real sales where they can be matched, and writes down what it found.</p>
        <p className="sub">{auto.map(a => `“${a.title}”: ${STATE_WORD[a.state]}${a.acting !== a.state ? ' (acting as Recommend only)' : ''}`).join(' · ')}. <a href="/ops/campaigns?panel=rules&part=autonomy">Change this in Settings › Detailed controls</a></p>
      </section>

      <section className="ads-panel" aria-label="Proposed experiments">
        <div className="ph"><h2>Proposed</h2><span className="sub">a proposal is a lead to test, not a result</span></div>
        {!d.proposals.length ? <p className="ops-empty">{d.empty}</p> : <ul className="sug-list">{d.proposals.map(p => (
          <li key={p.id} className="sug-card" aria-label={p.hypothesis}>
            <div className="sug-top"><span className="ads-pill">{p.kind === 'audience' ? 'New audiences' : 'Fresh words'}</span><span className="ads-pill calm">From: {p.source_word}</span><span className="sub">Suggestion, not proof</span></div>
            <h3>{p.hypothesis}</h3>
            <p className="sub"><b>Why</b></p><Evidence lines={p.evidence} />
            <div className="sug-box"><b>What happens if you press the button</b><p>{p.plan_text}</p><p className="sub">{p.read_text}</p></div>
            <Actions busy={busy}><button className="soc-btn primary" disabled={!!busy} onClick={() => confirm('Build the test draft?\n\nThis makes an unsent draft: the copy is written once, the pictures are cut, the audiences are chosen. Nothing goes to Meta, and the experiment does not start, until a person reads the draft and presses Launch.') && run(`plan:${p.id}`, { action: 'plan', id: p.id, confirm: true }, () => 'The test draft is ready. Open it, read it, and press Launch when you are happy.')}>{busy === `plan:${p.id}` ? 'Building the draft…' : 'Build the test draft'}</button></Actions>
          </li>))}</ul>}
      </section>

      {d.planned.length > 0 && <section className="ads-panel" aria-label="Waiting to start">
        <div className="ph"><h2>Waiting to start</h2><span className="sub">the draft is built; a person must launch it</span></div>
        <ul className="sug-list">{d.planned.map(e => (
          <li key={e.id} className="sug-card" aria-label={e.hypothesis}><h3>{e.hypothesis}</h3>
            <p className="sub">Planned by {e.planned_by}. {e.gone ? 'Its draft was deleted, so this can’t start; cancel it.' : e.draft_status === 'draft' || e.draft_status === 'sent_paused' ? 'The draft is waiting for a person to read it and press Launch.' : ''}</p>
            <Actions busy={busy}>{!e.gone && <a className="soc-btn primary" href={`/ops/ads/${e.draft_id}`}>Review the draft</a>}<button className="soc-btn" disabled={!!busy} onClick={() => run(`cancel:${e.id}`, { action: 'cancel', id: e.id }, () => 'The experiment was cancelled.')}>Cancel the experiment</button></Actions></li>))}</ul>
      </section>}

      {d.running.length > 0 && <section className="ads-panel" aria-label="Running">
        <div className="ph"><h2>Running</h2></div>
        <ul className="sug-list">{d.running.map(e => (
          <li key={e.id} className="sug-card" aria-label={e.hypothesis}>
            <div className="sug-top"><span className={`ads-pill ${e.due ? 'warn' : 'calm'}`}>{e.due ? 'Read date reached' : `Read on ${day(e.read_date)}`}</span><span className="sub">Started {day(e.started)}, approved by {e.approved_by}</span></div>
            <h3>{e.hypothesis}</h3><p className="sub">{e.now}</p>
            <Actions busy={busy}><a className="soc-btn" href={`/ops/ads/${e.draft_id}`}>Open the campaign</a>
              {e.due && <button className="soc-btn primary" disabled={!!busy} onClick={() => run(`read:${e.id}`, { action: 'read', kind: 'experiment', id: e.id }, readMsg)}>{busy === `read:${e.id}` ? 'Reading…' : 'Read it now'}</button>}
              <button className="soc-btn" disabled={!!busy} onClick={() => confirm('Cancel this experiment? The campaign keeps running; it just will not be read as an experiment.') && run(`cancel:${e.id}`, { action: 'cancel', id: e.id }, () => 'The experiment was cancelled.')}>Cancel the experiment</button></Actions></li>))}</ul>
      </section>}

      {d.reads.length > 0 && <section className="ads-panel" aria-label="Launched suggestions to write up">
        <div className="ph"><h2>Launched suggestions to write up</h2><span className="sub">read two weeks after they started</span></div>
        <ul className="sug-list">{d.reads.map(r => (
          <li key={r.id} className="sug-card" aria-label={r.headline}><h3>{r.headline}</h3>
            <p className="sub">Launched {day(r.launched)} by {r.launched_by}. {r.note}</p>
            <Actions busy={busy}><a className="soc-btn" href={`/ops/ads/${r.draft_id}`}>Open the campaign</a>
              {r.ready && <button className="soc-btn primary" disabled={!!busy} onClick={() => run(`write:${r.id}`, { action: 'read', kind: 'suggestion', id: r.id }, readMsg)}>{busy === `write:${r.id}` ? 'Writing it up…' : 'Write it up'}</button>}</Actions></li>))}</ul>
      </section>}

      <section className="ads-panel" aria-label="Findings">
        <div className="ph"><h2>Findings</h2><span className="sub">what was tried, the numbers and what came of it</span></div>
        {!d.findings.length ? <p className="ops-empty">No findings yet. A finding is written when an experiment is read, and when a launched suggestion has been running for two weeks.</p> : <ul className="sug-list">{d.findings.map(f => (
          <li key={f.id} className="sug-card" aria-label={f.title}>
            <div className="sug-top"><span className={`ads-pill ${TONE[f.verdict]}`}>{f.verdict_word}</span><span className="ads-pill">{f.kind === 'experiment' ? 'Experiment' : 'Launched suggestion'}</span><span className="sub">{day(f.date)}</span></div>
            <h3>{f.title}</h3>
            <p className="sub"><b>Why it was tried.</b> {f.why}</p>
            <p><b>What we found.</b> {f.text}</p>
            {f.numbers?.length > 0 && <ul className="sug-lines" aria-label="The numbers">{f.numbers.map((n, i) => <li key={i}>{n.label}: {num(n)}</li>)}</ul>}
            <p className="sub">Approved (launched) by {f.approved_by || 'a person'}. Read by {f.decided_by || 'a person'}. {f.campaign_id && <a href={`/ops/ads/${f.campaign_id}`}>Open the campaign</a>}</p>
          </li>))}</ul>}
      </section>

      {d.concluded.length > 0 && <details className="ads-panel" aria-label="Finished experiments"><summary>{d.concluded.length} finished experiment{d.concluded.length === 1 ? '' : 's'}</summary>
        <ul className="sug-list">{d.concluded.map(e => <li key={e.id} className="sug-card"><b>{e.hypothesis}</b><p className="sub">{e.verdict_word}, read {day(e.concluded_on)} by {e.concluded_by}.</p></li>)}</ul></details>}

      {d.held.length > 0 && <section className="ads-panel" aria-label="Held back">
        <div className="ph"><h2>Held back</h2><span className="sub">an idea that did not work is not suggested again for {d.suppress_days} days</span></div>
        <ul className="ads-notes">{d.held.map((h, i) => <li key={i}><b>{h.headline}.</b> {h.text}</li>)}</ul>
      </section>}
    </div>);
}
