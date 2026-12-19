'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WHO, AUTOMATIC, isAutomatic, PHASE_NAMES, ANCHORS, doneLabel, askLabel, startOf, whenLabel, phaseOf, reachOf, suggestionsFor, STEP_TYPES, anchorName, pbWhen, pbOrdered } from '@/lib/ops/workflows';

// Tasks & Workflows → Workflows (Dec 18 2026: centred on programs): pick a kind of program on the left; on the right its two workflows,
// for the program as a whole (once, from its first session) and for each session (once per session; Program Design sets how many). Each step opens in place
// to edit; "Add a step" opens an empty one. Steps that are off (the tab's suggestions, or switched off) show too, dimmed, so
// they can be switched on. Saves through /api/ops/workflows (the Workflows tab, Change Log, conflict check).
const blank = track => ({ track, task: '', assign_to: '', offset_days: '-7', details: '', phase: '', anchor: 'Each event', only_if: '', active: true, ask_days: '' });
const FIELDS = ['task', 'assign_to', 'offset_days', 'details', 'phase', 'anchor', 'only_if', 'active', 'ask_days'];

export default function WorkflowsEditor({ kinds, playbooks = [], owners = WHO, start }) {
  const router = useRouter();
  const [track, setTrack] = useState(start && !start.startsWith('pb:') ? start : (kinds.find(k => k.track !== 'ALL' && !k.hidden) || kinds[0])?.track);
  const [open, setOpen] = useState(null);        // a step's row, or 'new-whole' / 'new-each' / 'new-all'
  const kind = kinds.find(k => k.track === track) || kinds[0];
  const every = kinds.find(k => k.track === 'ALL');
  const pickKind = t => {
    setTrack(t); setOpen(null);
    const u = new URL(window.location.href); u.searchParams.delete('playbook'); u.searchParams.set('track', t);
    window.history.replaceState(null, '', u);
  };
  const shown = kinds.filter(k => k.track !== 'ALL' && !k.hidden), hidden = kinds.filter(k => k.hidden);
  const kindButton = k => (
    <button key={k.track} type="button" aria-current={k.track === track ? 'true' : undefined} onClick={() => pickKind(k.track)}>
      <span className="n">{k.name}</span>
      <span className="m">{countLine(k)}</span>
    </button>);

  // Left: the kinds of program, nothing else. Right: the chosen kind's whole recipe, in the order it happens
  return (
    <div className="wf">
      <nav className="wf-kinds" aria-label="Kinds of program">
        <span className="wf-group">Kinds of program</span>
        {shown.map(kindButton)}
        <NewKind />
        {hidden.length > 0 && (
          <details className="wf-more" open={hidden.some(k => k.track === track) || undefined}>
            <summary>Hidden kinds <span className="m">{hidden.length}</span></summary>
            {hidden.map(kindButton)}
          </details>
        )}
      </nav>
      {kind && <KindView key={kind.track} kind={kind} every={every} playbooks={playbooks} owners={owners} open={open} setOpen={setOpen} onDone={() => router.refresh()} />}
    </div>
  );
}

// "2 for the whole program · 5 per session · 1 off"
const isWhole = s => s.anchor === 'Whole program';
const isEach = s => !s.anchor || s.anchor === 'Each event';
function countLine(k) {
  const on = k.steps.filter(s => s.active), off = k.steps.length - on.length;
  if (k.track === 'ALL') return `${on.length} step${on.length === 1 ? '' : 's'} for every session with a teacher`;
  const people = on.filter(s => !isAutomatic(s)), auto = on.length - people.length;
  const w = people.filter(isWhole).length, e = people.filter(isEach).length;
  return [k.hidden ? 'hidden' : '', w ? `${w} for the program` : '', e ? `${e} per session` : '', auto ? `${auto} automatic` : '', !w && !e && !auto ? 'no steps yet' : '', off ? `${off} off` : ''].filter(Boolean).join(' · ');
}

// One kind of program: its name (rename), delete or hide it, then its two workflows: for the program as a whole, and around each session
function KindView({ kind, every, playbooks, owners, open, setOpen, onDone }) {
  const whole = kind.steps.filter(isWhole), each = kind.steps.filter(isEach), other = kind.steps.filter(s => !isWhole(s) && !isEach(s));
  const done = () => { setOpen(null); onDone(); };
  const stepList = list => {
    const phases = [];
    for (const s of list) { const p = phaseOf(startOf(s)); if (phases[phases.length - 1]?.label !== p) phases.push({ label: p, steps: [] }); phases[phases.length - 1].steps.push(s); }
    return phases.map(ph => (
      <div key={ph.label} className="wf-phase">
        <h4>{ph.label}</h4>
        {ph.steps.map(s => open === s.row
          ? <StepForm key={s.row} step={s} owners={owners} onDone={done} onClose={() => setOpen(null)} />
          : <StepRow key={s.row} s={s} onOpen={() => setOpen(s.row)} />)}
      </div>));
  };
  const pb = playbooks.find(p => p.id === kind.runup);
  return (
    <section className="wf-steps" aria-label={kind.name}>
      <div className="wf-head">
        <div>
          <Title key={kind.track} name={kind.name} usual={kind.builtIn} body={name => ({ action: 'rename', track: kind.track, name })} onDone={onDone} />
          <p className="hint">The whole recipe for this kind of program, in the order it happens. Every program of this kind built in Program Design gets these as tasks as soon as it’s saved: the steps for the program as a whole once, the steps for each session once per session (Program Design sets how many).</p>
        </div>
        <KindActions kind={kind} onDone={onDone} />
      </div>

      <div className="wf-part">
        <div className="wf-part-head">
          <h3><span className="wf-n">1</span> Before launch</h3>
          <RunupPick kind={kind} playbooks={playbooks} onDone={onDone} />
        </div>
        {pb ? <PlaybookSteps key={pb.id} pb={pb} onDone={onDone} />
          : <p className="hint">No launch run-up: its programs open without a run of launch emails and posts. Pick one above to give it one.</p>}
      </div>

      <div className="wf-part">
        <div className="wf-part-head">
          <h3><span className="wf-n">2</span> For the program as a whole</h3>
          {open !== 'new-whole' && <button type="button" className="chip" onClick={() => setOpen('new-whole')}>+ Add a step</button>}
        </div>
        <p className="hint">Done once per program, counted from its first session: planning, the landing page, promotion.</p>
        {open === 'new-whole' && <StepForm key={`new-whole-${kind.track}`} step={{ ...blank(kind.track), anchor: 'Whole program', offset_days: '-30' }} owners={owners} onDone={done} onClose={() => setOpen(null)} />}
        {!whole.length && open !== 'new-whole' && <p className="ops-empty">No steps for the program as a whole yet.</p>}
        {stepList(whole)}
      </div>

      <div className="wf-part">
        <div className="wf-part-head">
          <h3><span className="wf-n">3</span> For each session</h3>
          {open !== 'new-each' && <button type="button" className="chip" onClick={() => setOpen('new-each')}>+ Add a step</button>}
        </div>
        <p className="hint">Repeated for every session, counted from that session’s date: readings, the Zoom link, the replay. Steps marked ⚙ Automatic are done by a system (Make, Kit, Zoom, Ops) and make no task.</p>
        {open === 'new-each' && <StepForm key={`new-each-${kind.track}`} step={blank(kind.track)} owners={owners} onDone={done} onClose={() => setOpen(null)} />}
        {!each.length && open !== 'new-each' && <p className="ops-empty">No steps for each session yet.</p>}
        {stepList(each)}
        <Suggested kind={kind} onDone={onDone} />
      </div>

      {every && (
        <div className="wf-part wf-shared">
          <div className="wf-part-head">
            <h3><span className="wf-n">4</span> For every program</h3>
            {open !== 'new-all' && <button type="button" className="chip" onClick={() => setOpen('new-all')}>+ Add a step</button>}
          </div>
          <p className="hint">Shared by every kind of program: what each session’s teacher is asked for once they’re named. A change here changes it for all of them.</p>
          {open === 'new-all' && <StepForm key="new-all" step={{ ...blank('ALL'), assign_to: 'Teacher' }} owners={owners} onDone={done} onClose={() => setOpen(null)} />}
          {stepList(every.steps.filter(isEach))}
        </div>
      )}

      {other.length > 0 && (
        <div className="wf-part">
          <div className="wf-part-head"><h3>On the calendar only</h3></div>
          <p className="hint">Counted from a term or month start: shown on the calendar, no tasks.</p>
          {stepList(other)}
        </div>
      )}
    </section>
  );
}

// Which launch run-up this kind's programs follow (the Playbooks tab), chosen here
function RunupPick({ kind, playbooks, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const change = async v => {
    setBusy(true); setErr('');
    const r = await wfPost({ action: 'runup', track: kind.track, playbook: v || 'none' });
    setBusy(false);
    if (!r.ok) return setErr(r.j.error || 'Couldn’t change it. Try again.');
    onDone();
  };
  return (
    <span className="wf-runup">
      <select aria-label="Launch run-up" value={kind.runup || ''} disabled={busy} onChange={e => change(e.target.value)}>
        <option value="">No launch run-up</option>
        {playbooks.map(p => <option key={p.id} value={p.id}>{p.name} run-up</option>)}
      </select>
      {err && <span className="hint err">{err}</span>}
    </span>
  );
}

function StepRow({ s, onOpen }) {
  return (
    <button type="button" className={`wf-step${s.active ? '' : ' off'}${isAutomatic(s) ? ' auto' : ''}`} onClick={onOpen} aria-label={`Edit step: ${s.task}${s.active ? '' : ' (off)'}`}>
      <span className="when">{askLabel(s) ? <>{whenLabel(-Number(s.ask_days))}<br />→ {whenLabel(s.offset_days)}</> : whenLabel(s.offset_days)}{isWhole(s) ? <><br />the first session</> : ''}</span>
      <span className="what"><span className="t">{s.task}</span>
        <span className="d">{!s.active ? `Off${s.source === 'Suggested' ? ' · a suggested step' : ''}` : isAutomatic(s) ? (s.details || 'Runs by itself, no task') : `Ticks off: ${doneLabel(s)}`}{reachOf(s) === 'Calendar only' && isEach(s) ? ' · on the calendar only, no task' : ''}{s.only_if ? ` · only for “${s.only_if}”` : ''}</span>
        {s.active && askLabel(s) && <span className="d">✉ {askLabel(s)}</span>}</span>
      <span className="who">{isAutomatic(s) ? '⚙ Automatic' : s.assign_to}</span>
    </button>);
}

async function wfPost(body) {
  const res = await fetch('/api/ops/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, j: j || {} };
}

// "+ New kind" under the list of kinds
function NewKind() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!open) return <button type="button" className="wf-newkind" onClick={() => { setName(''); setErr(''); setOpen(true); }}>+ New kind of program</button>;
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const r = await wfPost({ action: 'add-kind', name });
    if (!r.ok) { setBusy(false); return setErr(r.j.error || 'Couldn’t add it. Try again.'); }
    window.location.assign(`/ops/tasks?view=workflows&track=${encodeURIComponent(r.j.code)}`);
  };
  return (
    <form className="wf-newkind-form" onSubmit={save}>
      <input aria-label="Name of the new kind" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Seasonal Sādhana" maxLength={60} autoFocus disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }} />
      <div className="row">
        <button type="submit" className="chip primary" disabled={busy || !name.trim()}>{busy ? 'Adding…' : 'Add'}</button>
        <button type="button" className="chip" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
    </form>
  );
}

// Delete a kind added here (its steps go too), or hide a Master Schedule track (its steps switched off), or bring a hidden one back
function KindActions({ kind, onDone }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const on = kind.steps.filter(s => s.active).length;
  const go = async action => {
    setBusy(true); setMsg('');
    const r = await wfPost({ action, track: kind.track });
    setBusy(false); setSure(false);
    if (!r.ok) return setMsg(r.j.error || 'Couldn’t do that. Try again.');
    if (action === 'delete-kind') return window.location.assign('/ops/tasks?view=workflows');
    setMsg(r.j.message || 'Done.'); onDone();
  };
  if (kind.hidden) return <div className="wf-kind-acts"><button type="button" className="chip" disabled={busy} onClick={() => go('show-kind')}>Show it again</button>{msg && <span className="hint">{msg}</span>}</div>;
  const action = kind.added ? 'delete-kind' : 'hide-kind';
  return (
    <div className="wf-kind-acts">
      {!sure ? <button type="button" className="chip" onClick={() => setSure(true)}>{kind.added ? 'Delete this kind' : 'Hide this kind'}</button> : <>
        <span className="hint">{kind.added
          ? `Delete ${kind.name} and its ${kind.steps.length} step${kind.steps.length === 1 ? '' : 's'}? Its programs go back to their track’s workflow, and open tasks made from its steps are closed.`
          : `${kind.name} comes from the Master Schedule, so it can’t be deleted. Hide it and switch off its ${on} step${on === 1 ? '' : 's'}? Its sessions then only get the steps for every program, and open tasks made from its steps are closed. You can show it again from “Hidden kinds”.`}</span>
        <button type="button" className="chip danger" disabled={busy} onClick={() => go(action)}>{busy ? 'Working…' : kind.added ? 'Yes, delete it' : 'Yes, hide it'}</button>
        <button type="button" className="chip" disabled={busy} onClick={() => setSure(false)}>Cancel</button>
      </>}
      {msg && <span className="hint">{msg}</span>}
    </div>
  );
}

function StepForm({ step, owners = WHO, onDone, onClose }) {
  const isNew = !step.row;
  const orig = Object.fromEntries(FIELDS.map(k => [k, k === 'active' ? !!step.active : String(step[k] ?? '')]));
  const n = Number(orig.offset_days) || 0;
  const [vals, setVals] = useState({ ...orig, days: String(Math.abs(n)), side: n > 0 ? 'after' : 'before' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setVals(s => ({ ...s, [k]: v }));
  const offset = () => { const d = String(vals.days).trim(); return /^\d+$/.test(d) ? String(vals.side === 'after' ? Number(d) : -Number(d)) : d; };
  // A step the session's teacher does can email them ahead of the due date (lib/ops/teacherasks.js)
  const teacherStep = /^teacher$/i.test(String(vals.assign_to).trim()) && (vals.anchor || 'Each event') === 'Each event';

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
    step: { track: step.track, task: vals.task, assign_to: vals.assign_to, offset_days: offset(), details: vals.details, phase: vals.phase, anchor: vals.anchor || 'Each event', only_if: vals.only_if, active: vals.active, ask_days: teacherStep ? vals.ask_days : '' } });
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
        <datalist id="wf-who">{[...new Set([...owners, AUTOMATIC])].map(w => <option key={w} value={w} />)}</datalist></>,
        isAutomatic(vals) ? 'Nobody: a system runs it (Make, Kit, Zoom, Ops). It’s shown in the workflow and makes no task. Say what runs it in Details.'
          : `One of ${owners.join(', ')}, or another name. “${AUTOMATIC}” for something a system does by itself.`)}
      {/* A teacher's step: the first email reminder, then the deadline email (the step's due day), in the order the teacher gets them */}
      {teacherStep && row('ask_days', 'First email reminder', <span className="wf-when">
        <input id={id('ask_days')} inputMode="numeric" aria-label="First email reminder, days before the session" placeholder="—" value={vals.ask_days} disabled={busy} onChange={e => set('ask_days', e.target.value.replace(/[^\d]/g, ''))} />
        <span className="hint">days before the session</span></span>,
        String(vals.ask_days).trim() ? 'The session’s teacher is emailed asking for this as soon as they can, with the deadline below.'
          : 'Leave blank for no emails to the teacher about this step.')}
      {row('offset_days', teacherStep ? 'Deadline email' : 'When', <span className="wf-when">
        <input id={id('offset_days')} inputMode="numeric" aria-label={teacherStep ? 'Deadline, days' : 'Days'} value={vals.days} disabled={busy} onChange={e => set('days', e.target.value)} />
        <select aria-label="Before or after the session" value={vals.side} disabled={busy} onChange={e => set('side', e.target.value)}>
          <option value="before">days before the session</option><option value="after">days after the session</option></select></span>,
        teacherStep && String(vals.ask_days).trim() ? 'The deadline: the task is due this day, and the teacher is emailed again if it isn’t in yet. Once it’s in, neither email goes. Only the teacher named on that session gets them; a teacher added late, or behind on several, gets one round-up email instead.'
          : teacherStep ? 'The deadline: the task is due this day. 0 = on the day.' : '0 = on the day.')}
      {row('anchor', 'Counted from', <select id={id('anchor')} value={vals.anchor || 'Each event'} disabled={busy} onChange={e => set('anchor', e.target.value)}>
        {ANCHORS.map(a => <option key={a} value={a}>{a === 'Each event' ? 'Each session' : a === 'Whole program' ? 'The whole program (once, from its first session)' : a === 'Term start' ? 'The start of the term (once per series)' : 'The first session each month'}</option>)}</select>,
        vals.anchor === 'Whole program' ? 'One task for the program as a whole, counted from its first session.'
          : vals.anchor && vals.anchor !== 'Each event' ? 'Steps counted from a term or month start show on the calendar but don’t make tasks.' : '')}
      {row('phase', 'Phase', <select id={id('phase')} value={vals.phase} disabled={busy} onChange={e => set('phase', e.target.value)}>
        <option value="">—</option>{PHASE_NAMES.map(p => <option key={p} value={p}>{p}</option>)}</select>)}
      {row('only_if', 'Only for sessions whose name contains', <input id={id('only_if')} value={vals.only_if} disabled={busy} onChange={e => set('only_if', e.target.value)} />, 'Leave blank for every session.')}
      <div className="row"><span className="lbl">Ticks itself off when</span><span className="hint">{doneLabel({ task: vals.task || ' ' })}. Worked out from the step’s wording.</span></div>
      {row('details', 'Notes on the task', <textarea id={id('details')} rows={2} value={vals.details} disabled={busy} onChange={e => set('details', e.target.value)} />, 'Shown on the task, e.g. “The day after the lecture”.')}
      <label className="wf-on"><input type="checkbox" checked={!!vals.active} disabled={busy} onChange={e => set('active', e.target.checked)} /> On: sessions of this kind get this step</label>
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
          <span><strong>{x.task}</strong> · {isAutomatic(x) ? '⚙ automatic, no task' : x.assign_to} · {whenLabel(x.offset_days)}{!isAutomatic(x) && doneLabel(x) !== 'Someone ticks it' ? ' · ticks itself off' : ''}</span>
          <button type="button" className="chip" disabled={!!busy} onClick={() => add(x)}>{busy === x.task ? 'Adding…' : 'Add'}</button>
        </li>))}</ul>
    </div>
  );
}

// The workflow's name, with a Rename button that edits it in place. usual: a kind's built-in name, so a renamed one can go back to it.
// body(name): what to send to /api/ops/workflows.
function Title({ name, usual = '', body, onDone }) {
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async (e, to = v) => {
    e?.preventDefault();
    if (!String(to).trim() && !usual) return setErr('Give it a name');
    if (String(to).trim() === name) return setEdit(false);
    setBusy(true); setErr('');
    const res = await fetch('/api/ops/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(String(to).trim())) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setErr(j?.error || 'Couldn’t rename it. Try again.');
    setEdit(false); onDone();
  };
  if (!edit) return (
    <div className="wf-title">
      <h2>{name}</h2>
      <button type="button" className="linkish" onClick={() => { setV(name); setErr(''); setEdit(true); }}>Rename</button>
    </div>
  );
  return (
    <form className="wf-title wf-rename" onSubmit={save}>
      <input aria-label="Name" value={v} onChange={e => setV(e.target.value)} maxLength={80} autoFocus disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') setEdit(false); }} />
      <button type="submit" className="chip primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="chip" disabled={busy} onClick={() => setEdit(false)}>Cancel</button>
      {usual && name !== usual && <button type="button" className="linkish" disabled={busy} onClick={() => save(null, '')}>Back to “{usual}”</button>}
      {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
    </form>
  );
}

// A launch run-up (Playbooks tab), inside a kind's page: its steps in order, grouped by the key date they count from; each opens in place
// to edit. A run-up can be shared by several kinds, so a change here changes it for each of them.
function PlaybookSteps({ pb, onDone }) {
  const [open, setOpen] = useState(null); // a step's index, or 'new'
  const steps = pbOrdered(pb), groups = [];
  for (const st of steps) { const label = anchorName(pb, st.anchor); if (groups[groups.length - 1]?.label !== label) groups.push({ label, steps: [] }); groups[groups.length - 1].steps.push(st); }
  const done = () => { setOpen(null); onDone(); };
  return (<>
    <div className="wf-pb-title"><Title key={pb.id} name={pb.name} body={name => ({ action: 'pb-rename', id: pb.id, name, before: pb.name })} onDone={onDone} /></div>
    <div className="wf-pb-head">
      <p className="hint">{pb.about} Counted from {(pb.anchors || []).map(a => a[1].toLowerCase()).join(', ')}. A launch set up from it gets these emails, posts and pages; launches already set up keep their own.</p>
      {open !== 'new' && <button type="button" className="chip" onClick={() => setOpen('new')}>+ Add a step</button>}
    </div>
    {open === 'new' && <PbForm pb={pb} st={{ type: 'email', step: '', anchor: pb.anchors?.[0]?.[0] || 'event', days: -7, time: '09:00' }} onDone={done} onClose={() => setOpen(null)} />}
    {!steps.length && open !== 'new' && <p className="ops-empty">No steps yet. Add the first one.</p>}
    {groups.map(g => (
      <div key={g.label} className="wf-phase">
        <h4>Counted from {g.label.toLowerCase()}</h4>
        {g.steps.map(st => open === st.i
          ? <PbForm key={st.i} pb={pb} st={st} onDone={done} onClose={() => setOpen(null)} />
          : (
            <button key={st.i} type="button" className="wf-step" onClick={() => setOpen(st.i)} aria-label={`Edit step: ${st.step}`}>
              <span className="when">{pbWhen(pb, st)}</span>
              <span className="what"><span className="t">{st.step}</span>{st.type === 'email' && <span className="d">Sends at {st.time || '09:00'} ET{st.audience === 'enrolled' ? ' · to enrolled students' : ''}</span>}</span>
              <span className="who">{STEP_TYPES[st.type] || st.type}</span>
            </button>))}
      </div>))}
  </>);
}

function PbForm({ pb, st, onDone, onClose }) {
  const isNew = st.i === undefined;
  const n = Number(st.days) || 0;
  const [vals, setVals] = useState({ step: st.step || '', type: st.type || 'email', anchor: st.anchor || '', days: String(Math.abs(n)), side: n > 0 ? 'after' : 'before', time: st.time || '09:00' });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setVals(s => ({ ...s, [k]: v }));
  const send = async body => {
    setBusy(true); setMsg(''); setErrors({});
    const res = await fetch('/api/ops/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: pb.id, before: pb.raw, ...body }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.status === 409) { setMsg(`${j.error}. Close and open it again to see their version.`); return; }
    if (!res?.ok) { setErrors(j?.errors || {}); setMsg(j?.error || 'Couldn’t save. Try again.'); return; }
    alert(j.message); onDone();
  };
  const days = () => { const d = String(vals.days).trim(); return /^\d+$/.test(d) ? String(vals.side === 'after' ? Number(d) : -Number(d)) : d; };
  const save = () => send({ action: isNew ? 'pb-add' : 'pb-save', index: st.i, step: { step: vals.step, type: vals.type, anchor: vals.anchor, days: days(), time: vals.type === 'email' ? vals.time : '' } });
  const remove = () => { if (confirm(`Remove “${st.step}” from the ${pb.name} run-up? Launches already set up keep it.`)) send({ action: 'pb-remove', index: st.i }); };
  const id = k => `pb-${k}-${isNew ? 'new' : st.i}`;
  const row = (k, label, input, help) => (
    <div className={`row${errors[k] ? ' bad' : ''}`}>
      <label htmlFor={id(k)}>{label}</label>{input}{(errors[k] || help) && <span className="hint">{errors[k] || help}</span>}
    </div>);
  return (
    <form className="ops-edit wf-form" aria-label={isNew ? 'New launch step' : `Edit launch step: ${st.step}`} onSubmit={e => { e.preventDefault(); save(); }}>
      {row('step', 'Step', <input id={id('step')} value={vals.step} disabled={busy} onChange={e => set('step', e.target.value)} autoFocus={isNew} />)}
      {row('type', 'Kind of step', <select id={id('type')} value={vals.type} disabled={busy} onChange={e => set('type', e.target.value)}>{Object.entries(STEP_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>)}
      {row('days', 'When', <span className="wf-when">
        <input id={id('days')} inputMode="numeric" aria-label="Days" value={vals.days} disabled={busy} onChange={e => set('days', e.target.value)} />
        <select aria-label="Before or after" value={vals.side} disabled={busy} onChange={e => set('side', e.target.value)}><option value="before">days before</option><option value="after">days after</option></select>
        <select id={id('anchor')} aria-label="The date it counts from" value={vals.anchor} disabled={busy} onChange={e => set('anchor', e.target.value)}>{(pb.anchors || []).map(([k, l]) => <option key={k} value={k}>{l.toLowerCase()}</option>)}</select>
      </span>, errors.anchor || '0 = on the day.')}
      {vals.type === 'email' && row('time', 'Sends at (Eastern)', <input id={id('time')} type="time" value={vals.time} disabled={busy} onChange={e => set('time', e.target.value)} />)}
      <div className="bar">
        <button type="submit" className="chip primary" disabled={busy || !vals.step.trim()}>{busy ? 'Saving…' : isNew ? 'Add step' : 'Save step'}</button>
        <button type="button" className="chip" disabled={busy} onClick={onClose}>Close</button>
        {!isNew && <button type="button" className="chip danger" disabled={busy} onClick={remove}>Remove step</button>}
        {msg && <span className="hint" role="status">{msg}</span>}
      </div>
    </form>
  );
}
