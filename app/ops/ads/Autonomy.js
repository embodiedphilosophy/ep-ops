'use client';
import { useEffect, useRef, useState } from 'react';
import Adoption from './AdoptionPanel';
import MakePanel from './MakePanel';
import FloorLine from './FloorLine';

const API = '/api/ops/ads-autonomy';
const STATES = [['off', 'Off'], ['recommend', 'Recommend only'], ['on', 'On']];
const MEANS = { off: 'Ops does not look at this and records nothing.', recommend: 'Ops works out what it would do and writes it down as “would have”. Nothing is changed in Meta.', on: 'Ops changes Meta itself, but only while all three locks above are open.' };
const at = iso => iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '';
const call = async body => { const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'That didn’t work. Try again in a moment.'); return j; };
const LABELS = { good: 'Good call', bad: 'Bad call', too_early: 'Too early to say', held_up: 'Held up', faded: 'Faded' };

function Track({ step }) {
  const t = step.track, ks = Object.keys(t.counts);
  return (
    <div className="ads-track" role="group" aria-label={`Track record: ${step.title}`}>
      <h4>{t.simple ? 'What it has done' : 'Track record'}</h4>
      {t.simple ? <p className="sub">{t.did} done, {t.would} written down as “would have”. Each one is listed below with what it was based on.</p> : !t.enough ? <p className="sub">Not enough decisions yet ({t.n} looked at so far; it shows numbers from 10).{t.waiting ? ` ${t.waiting} more ${t.waiting === 1 ? 'is' : 'are'} waiting for three days to pass.` : ''}</p> : (
        <p className="sub">{t.n} decisions looked at, three days after each. {ks.map(k => `${t.rates[k]}% ${LABELS[k].toLowerCase()} (${t.counts[k]})`).join(', ')}. A rough guide, never a promise.</p>)}
      {t.last.length > 0 && <details><summary>The last {t.last.length} decision{t.last.length === 1 ? '' : 's'}, with their numbers</summary>
        <ul className="ads-notes">{t.last.map(x => <li key={x.id}>{x.text}</li>)}</ul></details>}
    </div>);
}

function Step({ step, canEdit, busy, ask, setLimit, saveLimits, limitVals, scopes, setScope }) {
  return (
    <section className="ads-panel ads-step" aria-label={step.title}>
      <div className="ph"><h2>{step.title}</h2><span className={`ads-pill ${step.effective === 'on' ? 'good' : 'calm'}`}>{step.effective === step.state ? STATES.find(s => s[0] === step.state)[1] : `${STATES.find(s => s[0] === step.state)[1]}, acting as Recommend only`}</span></div>
      {step.has_scope && <p className="sub"><b>Where it acts:</b> {step.scope_text}</p>}
      {!step.has_scope && <p className="sub"><b>This step never changes anything in Meta.</b></p>}
      <p className="sub">{step.does}</p>
      {canEdit ? (
        <div className="ads-seg" role="group" aria-label={`State of ${step.title}`}>{STATES.map(([v, l]) => <button key={v} type="button" aria-pressed={step.state === v} disabled={busy} onClick={() => step.state !== v && ask(step, v)}>{l}</button>)}</div>
      ) : <p><b>{STATES.find(s => s[0] === step.state)[1]}.</b> <span className="sub">Only directors can change this.</span></p>}
      <p className="sub">{(step.means || MEANS)[step.state]}{step.by ? ` Set by ${step.by}, ${at(step.at)}.` : ' This is the starting state; nobody has changed it.'}</p>
      {canEdit && step.has_scope && <div className="ads-seg" role="group" aria-label={`Where ${step.title} acts`}>{scopes.map(sc => <button key={sc.id} type="button" aria-pressed={step.scope === sc.id} disabled={busy} onClick={() => step.scope !== sc.id && setScope(step, sc)}>{sc.id === 'ops_made' ? 'Built in Ops only' : 'Built in Ops and adopted'}</button>)}</div>}
      {step.has_scope && !step.scope_set && <p className="sub">{step.scope === 'all_campaigns' ? 'This follows the campaigns you have adopted: once something is adopted, a step reaches it. Choose “Built in Ops only” to keep it away from them.' : 'Nothing is adopted yet, so this is “Built in Ops only”. Once you adopt a campaign below, it widens by itself (you can choose).'}</p>}
      <ul className="ads-kpis" aria-label={`Today: ${step.title}`}>
        <li><span className="l">Changes made today</span><span className="v">{step.today.made}</span></li>
        <li><span className="l">Would have done today</span><span className="v">{step.today.would}</span></li>
        <li><span className="l">Held back by a limit today</span><span className="v">{step.today.held}</span></li>
      </ul>
      {step.limit_defs.length > 0 && <div className="ads-limits" role="group" aria-label={`Limits: ${step.title}`}>
        <h4>Limits</h4>
        {step.limit_defs.map(f => (
          <label key={f.key}><span>{f.label}</span>
            {canEdit ? <input type="number" min={f.min} max={f.max} step="1" inputMode="numeric" value={limitVals[f.key] ?? step.limits[f.key]} aria-label={f.label} onChange={e => setLimit(step.id, f.key, e.target.value)} /> : <b>{step.limits[f.key]}</b>}</label>))}
        {canEdit && <button className="soc-btn small" type="button" disabled={busy} onClick={() => saveLimits(step)}>Save limits</button>}
      </div>}
      <Track step={step} />
    </section>);
}

export default function Autonomy() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [pending, setPending] = useState(null), [vals, setVals] = useState({});
  const dlg = useRef(null);
  const load = () => fetch(API + (typeof location !== 'undefined' && /[?&]fresh=1/.test(location.search) ? '?fresh=1' : '')).then(r => r.json().then(j => r.ok ? (setD(j), setErr('')) : setErr(j.error || 'Couldn’t read the autonomy page'))).catch(() => setErr('Couldn’t read the autonomy page'));
  useEffect(() => { load(); }, []);
  useEffect(() => { const el = dlg.current; if (!el) return; if (pending && !el.open) el.showModal(); if (!pending && el.open) el.close(); }, [pending]);
  if (err && !d) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Reading the autonomy page…</p>;
  if (d.db === false) return <p className="ads-mode bad" role="alert"><b>The dashboard’s database can’t be used right now.</b> The autonomy controls are kept there, so this page has nothing to show until it can. While it is out, Ops changes nothing by itself.</p>;
  const run = async fn => { setBusy(true); setErr(''); setMsg(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const ask = (step, state) => (state === 'on' ? setPending({ step, state }) : run(async () => { await call({ action: 'setState', step: step.id, state }); setMsg(`“${step.title}” is now ${STATES.find(s => s[0] === state)[1]}.`); }));
  const confirmOn = () => { const p = pending; setPending(null); run(async () => { await call({ action: 'setState', step: p.step.id, state: 'on', confirm: true }); setMsg(`“${p.step.title}” is now On.`); }); };
  const kill = on => run(async () => { await call({ action: 'kill', on }); setMsg(on ? 'All automatic changes are paused. Every step now only recommends.' : 'Automatic changes can work again, each step in its own state.'); });
  const saveLimits = step => run(async () => { const j = await call({ action: 'saveLimits', step: step.id, values: vals[step.id] || {} }); setVals(v => ({ ...v, [step.id]: {} })); setMsg(j.changed.length ? 'Limits saved.' : 'Nothing was different.'); });
  const setScope = (step, sc) => run(async () => { await call({ action: 'setScope', step: step.id, scope: sc.id }); setMsg(`“${step.title}” now acts on: ${sc.word.toLowerCase()}.`); });
  const setLimit = (id, k, v) => setVals(x => ({ ...x, [id]: { ...(x[id] || {}), [k]: v } }));
  return (
    <div className="ads ads-autonomy">
      {msg && <p className="hint" role="status">{msg}</p>}{err && <p className="hint err" role="alert">{err}</p>}
      <FloorLine director={d.can_edit} />
      <section className="ads-panel" aria-label="The three locks">
        <div className="ph"><h2>The three locks</h2><span className={`ads-pill ${d.locks_open ? 'good' : 'warn'}`}>{d.locks_open ? 'All three open' : 'At least one closed'}</span></div>
        <p className="sub">A step set to On changes Meta only while all three locks are open. With any one closed, Ops still works out and writes down what it would do, and changes nothing.</p>
        <ul className="ads-lamps">{d.lamps.map(l => <li key={l.id} className={`ads-lamp ${l.open ? 'open' : 'closed'}`}><span className="ads-dot" aria-hidden="true" /><div><b>{l.name}: {l.open ? 'open' : 'closed'}</b><p className="sub">{l.text}</p></div></li>)}</ul>
      </section>
      <section className={`ads-panel ads-kill ${d.kill.on ? 'on' : ''}`} aria-label="Pause all automatic changes">
        <div className="ph"><h2>Pause all automatic changes</h2><span className={`ads-pill ${d.kill.on ? 'bad' : 'good'}`}>{d.kill.on ? 'Paused' : 'Not paused'}</span></div>
        <p className="sub">{d.kill.on ? `Switched on by ${d.kill.by}, ${at(d.kill.at)}. ${d.kill.why} Every step only recommends until a director switches this off.` : 'While this is on, every step behaves as Recommend only, whatever its own state says. Use it whenever you are unsure.'}</p>
        {d.can_edit ? <div><button className={`soc-btn small ${d.kill.on ? '' : 'danger'}`} type="button" disabled={busy} onClick={() => kill(!d.kill.on)}>{d.kill.on ? 'Let automatic changes work again' : 'Pause all automatic changes'}</button></div> : <p className="sub">Only directors can press this.</p>}
      </section>
      {d.steps.map(s => <Step key={s.id} step={s} canEdit={d.can_edit} busy={busy} ask={ask} setLimit={setLimit} saveLimits={saveLimits} limitVals={vals[s.id] || {}} scopes={d.scopes} setScope={setScope} />)}
      <Adoption canEdit={d.can_edit} onChanged={load} />
      <MakePanel />
      <section className="ads-panel" aria-label="Who changed what">
        <div className="ph"><h2>Who changed what</h2></div>
        {!d.history.length ? <p className="ops-empty">Nothing has been changed on this page yet. Every step is in its starting state, Recommend only.</p> : <ul className="ads-notes">{d.history.map((h, i) => <li key={i}>{at(h.at)}: {h.by} changed “{h.what}” from {h.from} to {h.to}.</li>)}</ul>}
      </section>
      <dialog ref={dlg} className="ads-dialog" aria-label="Turn a step on" onCancel={() => setPending(null)}>
        {pending && <div role="document">
          <h3>Turn on “{pending.step.title}”?</h3>
          <p>{pending.step.does}</p>
          {!pending.step.has_scope && <p>{pending.step.on_text}</p>}
          {pending.step.has_scope && <p><b>Where:</b> {pending.step.scope_text}</p>}
          {pending.step.has_scope && <p>This only changes Meta while all three locks are open (the back-office jobs, the Meta safety switch, and Make’s Ad Agent not on AUTO). With any one closed it only recommends. You can switch it back, or press “Pause all automatic changes”, at any time. Your name and the time are recorded.</p>}
          {!pending.step.has_scope && <p>You can switch it back, or press “Pause all automatic changes”, at any time. Your name and the time are recorded.</p>}
          <div className="soc-act"><button className="soc-btn" type="button" onClick={confirmOn}>Yes, turn it on</button><button className="soc-btn small" type="button" onClick={() => setPending(null)}>Cancel</button></div>
        </div>}
      </dialog>
    </div>);
}
