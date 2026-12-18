'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { REPEATS } from '@/lib/ops/repeat';

const plusDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
const when = n => n === 0 ? 'on the day of the session' : `${Math.abs(n)} day${Math.abs(n) === 1 ? '' : 's'} ${n < 0 ? 'before' : 'after'} the session`;

async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, j: j || {} };
}

// "+ Task" opens a pop-up: a task for anyone on the team, due when you say, optionally tied to an event. It can repeat
// (lib/ops/repeat.js: ticking one off makes the next), and people who edit workflows can also add it as a step of a kind of
// program (Program Design › Workflows, the Task Templates tab) so every future session of that kind gets it.
// team: names; me: the signer-in's name (the default owner); events: [{ id, label, date, track }] coming up;
// workflows: whether this person may add workflow steps.
export default function AddTask({ team = [], me = '', events = [], event = '', compact = false, workflows = false }) {
  const router = useRouter();
  const blank = () => ({ name: '', who: team.includes(me) ? me : team[0] || '', due: plusDays(1), event, note: '', repeat: '' });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [tpl, setTpl] = useState({ on: false, track: '', assign_to: '', offset: '' });
  const [kinds, setKinds] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  const setT = k => e => setTpl(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const ev = events.find(e => e.id === f.event);

  // Load the kinds of program the first time "Add to a workflow" is ticked
  useEffect(() => {
    if (!tpl.on || kinds) return;
    fetch('/api/ops/workflows').then(r => r.json()).then(j => setKinds(j.kinds ? j : { error: j.error || 'Couldn’t load the kinds of program' }))
      .catch(() => setKinds({ error: 'Couldn’t load the kinds of program' }));
  }, [tpl.on, kinds]);
  // With an event picked, the workflow step follows it: its kind of program, and the due date's distance from the session
  useEffect(() => {
    if (!tpl.on || !ev) return;
    setTpl(s => ({ ...s, track: s.track || ev.track || '', offset: String(daysBetween(ev.date, f.due)) }));
  }, [tpl.on, ev?.id, f.due]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const esc = e => { if (e.key === 'Escape' && !busy) setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, busy]);

  const start = () => { setF(blank()); setTpl({ on: false, track: '', assign_to: '', offset: '' }); setErr(''); setDone(''); setOpen(true); };
  if (!open) return <button className={compact ? 'chip' : 'chip primary'} onClick={start}>+ Task</button>;

  const offset = tpl.offset === '' ? null : Number(tpl.offset);
  const tplReady = !tpl.on || (tpl.track && (tpl.assign_to || f.who) && Number.isInteger(offset));
  const save = async e => {
    e.preventDefault();
    if (!tplReady) return setErr('Finish the workflow step, or untick “Add to a workflow”.');
    setBusy(true); setErr('');
    const t = await post('/api/ops/task', { action: 'create', ...f });
    if (!t.ok) { setBusy(false); return setErr(t.j.error || 'Couldn’t add the task. Try again.'); }
    let msg = 'Task added.';
    if (tpl.on) {
      const w = await post('/api/ops/workflows', { action: 'add', step: { track: tpl.track, task: f.name, assign_to: tpl.assign_to || f.who, offset_days: String(offset), details: f.note } });
      if (!w.ok) {
        setBusy(false); router.refresh();
        return setErr(`The task is added, but the workflow step wasn’t: ${Object.values(w.j.errors || {})[0] || w.j.error || 'try again from Program Design › Workflows'}.`);
      }
      msg = `Task added, and it’s now a step in the workflow. ${w.j.message || ''}`;
    }
    setBusy(false); setDone(msg); router.refresh();
    setTimeout(() => setOpen(false), 1400);
  };

  return (
    <div className="pg-zoom-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
      <form className="pg-zoom-mail ops-addtask-pop" role="dialog" aria-modal="true" aria-label="New task" onSubmit={save}>
        <h2>New task</h2>
        <label>Task<input value={f.name} onChange={set('name')} placeholder="e.g. Upload the session 2 readings" required autoFocus /></label>
        <div className="at-two">
          <label>Owner<select aria-label="Owner" value={f.who} onChange={set('who')}>{team.map(n => <option key={n}>{n}</option>)}</select></label>
          <label>{f.repeat ? 'First due' : 'Due'}<input type="date" value={f.due} onChange={set('due')} required /></label>
        </div>
        <div className="pg-zoom-row at-quick">
          {[[0, 'Today'], [1, 'Tomorrow'], [7, 'In a week']].map(([n, l]) => <button key={n} type="button" className="chip" onClick={() => setF(s => ({ ...s, due: plusDays(n) }))}>{l}</button>)}
        </div>
        {events.length > 0 && (
          <label>Event<select aria-label="Event" value={f.event} onChange={set('event')}><option value="">None</option>{events.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}</select></label>
        )}
        <label>Note<textarea rows={2} value={f.note} onChange={set('note')} placeholder="Optional: links, what done looks like" /></label>

        <fieldset className="at-part">
          <label>Repeat
            <select aria-label="Repeat" value={f.repeat} onChange={set('repeat')}>
              <option value="">Doesn’t repeat</option>
              {Object.entries(REPEATS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
          {f.repeat && <span className="pg-zoom-msg">When it’s ticked off, the next one appears for {f.who.split(' ')[0] || 'them'}, due on the next date. Stop it any time from the task.</span>}
        </fieldset>

        {workflows && (
          <fieldset className="at-part">
            <label className="hd-check"><input type="checkbox" checked={tpl.on} onChange={setT('on')} /> Also add it to a workflow, so every session of that kind gets this task</label>
            {tpl.on && (kinds?.error ? <span className="pg-zoom-msg err">{kinds.error}</span> : !kinds ? <span className="pg-zoom-msg">Loading the kinds of program…</span> : <>
              <div className="at-two">
                <label>Kind of program
                  <select aria-label="Kind of program" value={tpl.track} onChange={setT('track')} required>
                    <option value="">Pick one…</option>
                    {kinds.kinds.map(k => <option key={k.track} value={k.track}>{k.name}</option>)}
                  </select>
                </label>
                <label>Who does it
                  <select aria-label="Who does it" value={tpl.assign_to || f.who} onChange={setT('assign_to')}>
                    {[...new Set([f.who, ...kinds.who])].filter(Boolean).map(n => <option key={n}>{n}</option>)}
                  </select>
                </label>
              </div>
              <label>When, in days from the session (minus = before)
                <input type="number" min={-365} max={365} step={1} value={tpl.offset} onChange={setT('offset')} placeholder="e.g. -7" required />
              </label>
              <span className="pg-zoom-msg">
                {Number.isInteger(offset) ? `Due ${when(offset)}. ` : ''}
                {ev ? 'Worked out from the event you picked. ' : ''}
                New steps become tasks the next morning, for sessions in the next 30 days. Edit or remove it in Program Design › Workflows.
              </span>
            </>)}
          </fieldset>
        )}

        {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
        {done && <span className="pg-zoom-msg ok" role="status">{done}</span>}
        <div className="pg-zoom-row pg-zoom-end">
          <button type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
          <button type="submit" className="go" disabled={busy || !!done}>{busy ? 'Adding…' : 'Add task'}</button>
        </div>
      </form>
    </div>
  );
}
