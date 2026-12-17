'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WHO, DONE, doneLabel, whenLabel, phaseOf, suggestionsFor } from '@/lib/ops/workflows';

// Program Design → Workflows: pick a kind of program on the left; its steps, in date order, on the right. Each step opens in place
// to edit; "Add a step" opens an empty one. Saves through /api/ops/workflows (Task Templates, Change Log, conflict check).
const blank = track => ({ track, task: '', assign_to: '', offset_days: '-7', details: '', done_when: '' });
const FIELDS = ['task', 'assign_to', 'offset_days', 'details', 'done_when'];

export default function WorkflowsEditor({ kinds, start }) {
  const router = useRouter();
  const [track, setTrack] = useState(start);
  const [open, setOpen] = useState(null);        // a step's row, or 'new'
  const kind = kinds.find(k => k.track === track) || kinds[0];
  const phases = [];
  for (const s of kind?.steps || []) { const p = phaseOf(s.offset_days); if (phases[phases.length - 1]?.label !== p) phases.push({ label: p, steps: [] }); phases[phases.length - 1].steps.push(s); }
  const pickKind = t => { setTrack(t); setOpen(null); const u = new URL(window.location.href); u.searchParams.set('track', t); window.history.replaceState(null, '', u); };

  return (
    <div className="wf">
      <nav className="wf-kinds" aria-label="Kinds of program">
        {kinds.map(k => (
          <button key={k.track} type="button" aria-current={k.track === track ? 'true' : undefined} onClick={() => pickKind(k.track)}>
            <span className="n">{k.name}</span>
            <span className="m">{k.track} · {k.steps.length} step{k.steps.length === 1 ? '' : 's'}</span>
          </button>))}
      </nav>
      <section className="wf-steps" aria-label={kind?.name}>
        <div className="wf-head">
          <div>
            <h2>{kind?.name}</h2>
            <p className="hint">{kind?.track === 'ALL' ? 'Teacher steps every session gets once a teacher is named.' : `Counted from each session’s date. The daily job makes these tasks 30 days ahead.`}</p>
          </div>
          {open !== 'new' && <button type="button" className="chip" onClick={() => setOpen('new')}>+ Add a step</button>}
        </div>
        {open === 'new' && <StepForm key={`new-${track}`} step={blank(track)} onDone={() => { setOpen(null); router.refresh(); }} onClose={() => setOpen(null)} />}
        {!kind?.steps.length && open !== 'new' && <p className="ops-empty">No steps yet. Add the first one.</p>}
        {kind && <Suggested kind={kind} onDone={() => router.refresh()} />}
        {phases.map(ph => (
          <div key={ph.label} className="wf-phase">
            <h3>{ph.label}</h3>
            {ph.steps.map(s => open === s.row
              ? <StepForm key={s.row} step={s} onDone={() => { setOpen(null); router.refresh(); }} onClose={() => setOpen(null)} />
              : (
                <button key={s.row} type="button" className="wf-step" onClick={() => setOpen(s.row)} aria-label={`Edit step: ${s.task}`}>
                  <span className="when">{whenLabel(s.offset_days)}</span>
                  <span className="what"><span className="t">{s.task}</span><span className="d">Ticks off: {doneLabel(s)}</span></span>
                  <span className="who">{s.assign_to}</span>
                </button>))}
          </div>))}
      </section>
    </div>
  );
}

function StepForm({ step, onDone, onClose }) {
  const isNew = !step.row;
  const orig = Object.fromEntries(FIELDS.map(k => [k, String(step[k] ?? '')]));
  const n = Number(orig.offset_days) || 0;
  const [vals, setVals] = useState({ ...orig, days: String(Math.abs(n)), side: n > 0 ? 'after' : 'before' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setVals(s => ({ ...s, [k]: v }));
  const offset = () => { const d = String(vals.days).trim(); return /^\d+$/.test(d) ? String(vals.side === 'after' ? Number(d) : -Number(d)) : d; };

  const send = async body => {
    setBusy(true); setMsg(''); setErrors({});
    const res = await fetch('/api/ops/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.status === 409) { setMsg(`${j.error}. Close and open it again to see their version.`); return; }
    if (!res?.ok) { setErrors(j?.errors || {}); setMsg(j?.error || 'Couldn’t save. Try again.'); return; }
    alert(j.message); onDone();
  };
  const save = () => send({ action: isNew ? 'add' : 'save', row: step.row, before: orig,
    step: { track: step.track, task: vals.task, assign_to: vals.assign_to, offset_days: offset(), details: vals.details, done_when: vals.done_when } });
  const remove = () => { if (confirm(`Remove “${step.task}”? Sessions stop getting this step, and its open tasks close the next morning.`)) send({ action: 'remove', row: step.row, before: orig }); };
  const id = k => `wf-${k}-${step.row || 'new'}`;
  const row = (k, label, input, help) => (
    <div className={`row${errors[k] ? ' bad' : ''}`}>
      <label htmlFor={id(k)}>{label}</label>{input}{(errors[k] || help) && <span className="hint">{errors[k] || help}</span>}
    </div>);

  return (
    <form className="ops-edit wf-form" aria-label={isNew ? 'New step' : `Edit step: ${step.task}`} onSubmit={e => { e.preventDefault(); save(); }}>
      {row('task', 'Step', <input id={id('task')} value={vals.task} disabled={busy} onChange={e => set('task', e.target.value)} autoFocus={isNew} />,
        isNew ? 'What needs doing, e.g. “Check the Zoom link”.' : 'Renaming closes the open tasks under the old name and makes new ones.')}
      {row('assign_to', 'Who does it', <><input id={id('assign_to')} list="wf-who" value={vals.assign_to} disabled={busy} onChange={e => set('assign_to', e.target.value)} />
        <datalist id="wf-who">{WHO.map(w => <option key={w} value={w} />)}</datalist></>, 'A role (Teacher, Course Host, Marketing, Media, Director) or a person’s name.')}
      {row('offset_days', 'When', <span className="wf-when">
        <input id={id('offset_days')} inputMode="numeric" aria-label="Days" value={vals.days} disabled={busy} onChange={e => set('days', e.target.value)} />
        <select aria-label="Before or after the session" value={vals.side} disabled={busy} onChange={e => set('side', e.target.value)}>
          <option value="before">days before the session</option><option value="after">days after the session</option></select></span>, '0 = on the day.')}
      {row('done_when', 'Ticks itself off when', <select id={id('done_when')} value={vals.done_when} disabled={busy} onChange={e => set('done_when', e.target.value)}>
        {Object.entries(DONE).map(([k, l]) => <option key={k || 'auto'} value={k}>{l}</option>)}</select>)}
      {row('details', 'Notes on the task', <textarea id={id('details')} rows={2} value={vals.details} disabled={busy} onChange={e => set('details', e.target.value)} />, 'Shown on the task, e.g. “The day after the lecture”.')}
      <div className="bar">
        <button type="submit" className="chip primary" disabled={busy || !vals.task.trim()}>{busy ? 'Saving…' : isNew ? 'Add step' : 'Save step'}</button>
        <button type="button" className="chip" disabled={busy} onClick={onClose}>Close</button>
        {!isNew && <button type="button" className="chip danger" disabled={busy} onClick={remove}>Remove step</button>}
        {msg && <span className="hint" role="status">{msg}</span>}
      </div>
    </form>
  );
}

// Steps the sheet never had, one click each (lib/ops/workflows.js SUGGESTED)
function Suggested({ kind, onDone }) {
  const [busy, setBusy] = useState('');
  const list = suggestionsFor(kind);
  if (!list.length) return null;
  const add = async x => {
    setBusy(x.task);
    const res = await fetch('/api/ops/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add', step: { track: kind.track, details: '', ...x } }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy('');
    if (!res?.ok) { alert(j?.error || 'Couldn’t add it. Try again.'); return; }
    onDone();
  };
  return (
    <div className="wf-suggest" aria-label="Suggested steps">
      <p className="hint">Suggested for this kind of program. Each ticks itself off where Ops can tell it’s done:</p>
      <ul>{list.map(x => (
        <li key={x.task}>
          <span><strong>{x.task}</strong> · {x.assign_to} · {whenLabel(x.offset_days)}{x.done_when !== 'manual' ? ' · ticks itself off' : ''}</span>
          <button type="button" className="chip" disabled={!!busy} onClick={() => add(x)}>{busy === x.task ? 'Adding…' : 'Add'}</button>
        </li>))}</ul>
    </div>
  );
}
