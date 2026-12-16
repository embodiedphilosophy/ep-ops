'use client';
import { useState } from 'react';
import { remindersOf } from '@/lib/ops/onboarding';

const fmt = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const dueNote = s => (s.kind === 'done' ? (s.doneOn ? `Done ${fmt(s.doneOn)}` : 'Done') : s.kind === 'soon' ? 'Coming soon' : s.kind === 'untracked' ? `Due ${fmt(s.due)} · not tracked here yet`
  : `Due ${fmt(s.due)}${s.late ? ` · ${s.late} day${s.late === 1 ? '' : 's'} late` : ''}`);

// Step 3 · Teachers: what the teacher goes through, each step with a due date staff can change (saved as it is changed), the reminders
// planned around the next step, and a sample of one of them. Nothing is emailed from here: sending starts from the Teacher Outreach thread.
export default function Onboarding({ series, name, title, steps: first, startUpdated, editable, today }) {
  const [steps, setSteps] = useState(first), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState('');
  const now = steps.find(s => s.kind === 'open') || steps.find(s => s.kind !== 'done') || steps[0];
  const hi = steps.find(s => s.kind === 'open') || null;
  const setDue = async (key, due) => {
    setSteps(v => v.map(s => (s.key === key ? { ...s, due: due || s.def, late: s.kind === 'open' && (due || s.def) < today ? Math.round((Date.parse(today) - Date.parse(due || s.def)) / 864e5) : 0 } : s)));
    setMsg('');
    const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'onboarding', series, due: { [key]: due }, before: upd }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setUpd(j.updated_at || ''); setMsg('Saved'); } else setMsg(j.error || 'Could not save');
  };
  const rem = hi ? remindersOf(hi.due) : [];
  const first1 = name ? name.split(' ')[0] : '';
  return (
    <div className="pt">
      <div className="pt-main">
        <section className="pf-panel pt-card">
          <div className="pt-top"><span>Your course</span><b className="pt-course">{title}</b></div>
          <div className="pt-steps">
            {steps.map(s => (
              <div key={s.key} className={`pt-step ${s.kind}${hi && s.key === hi.key ? ' cur' : ''}`}>
                <span className="pt-dot">{s.kind === 'done' ? '✓' : s.n}</span>
                <span className="pt-t"><b>{s.title}</b><br /><span className={s.late ? 'late' : undefined}>{dueNote(s)}</span></span>
                {editable && s.kind !== 'done' && s.kind !== 'soon' && <input type="date" className="pt-date" aria-label={`Due date for ${s.title}`} value={s.due} onChange={e => setDue(s.key, e.target.value)} />}
              </div>))}
          </div>
          <div className="pt-now"><span className="pt-k">{now.kind === 'done' ? 'All steps done' : `Step ${now.n} of ${steps.length} · about ${now.mins} minutes`}</span><b>{now.title}</b><span>{now.text}</span></div>
          {msg && <span className="pt-msg" role="status">{msg}</span>}
        </section>
      </div>
      <aside className="pt-side">
        <section className="pf-panel"><h2>Reminders, automatically</h2>
          {hi ? <>{rem.map(x => <div key={x.when} className="pt-rem"><span>{x.when}</span><span>{fmt(x.on)}</span></div>)}
            <span className="pt-note">For “{hi.title}”. Planned, not sending yet: they show here first, and each email will link straight to the step.</span></>
            : <span className="pt-note">Nothing is waiting on {first1 || 'the teacher'} right now.</span>}</section>
        {hi && <section className="pf-panel"><h2>The 3-days-late email</h2>
          <div className="pt-mail"><div className="pt-from">From <b>EP Admin</b> · team@embodiedphilosophy.com<br />Subject <b>Your course page is waiting on one thing</b></div>
            <div className="pt-body"><span>Hi {first1 || 'there'},</span><span>The step “{hi.title}” was due on {fmt(hi.due)}. It’s what we build your landing page and promotion from, so everything after it is waiting.</span>
              <span>It takes about {hi.mins} minutes.</span><span className="pt-btn">Finish this step</span></div></div></section>}
      </aside>
    </div>);
}
