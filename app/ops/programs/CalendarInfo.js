'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

// Master Schedule calendar (17 Dec 2026): every item opens a pop-up. Sessions open CalendarEvent.js and launch emails and
// steps open MoveItem.js; this file has the other two: your tasks (done, assign, snooze, blocked, comments, through the
// same /api/ops/task as the task list) and everything Ops only shows (team meetings, which live in Google Calendar,
// and launch dates), with the button to where each is changed.
// Warnings: what an item still needs, shown as a ! on the chip and listed at the top of its pop-up.

export function Warnings({ warn }) {
  if (!warn?.length) return null;
  return (
    <div className="sc-warn" role="note">
      <b>Needs attention</b>
      <ul>{warn.map((w, i) => <li key={i}>{w}</li>)}</ul>
    </div>);
}

const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// Who's on it (18 Dec 2026): any calendar item can be given to someone on the team, in its own pop-up. Giving it makes a task
// for them, due that day and tagged [cal:<item id>] so the calendar knows whose it is (programs/Index.js reads the tag back);
// handing it on moves that task; "Nobody" deletes it. It then sits on their task list and Today like any other task.
// x: the calendar item (id, title, sub, date, href, assign = { taskId, who, done } once given)
export function Assign({ x, team }) {
  const router = useRouter();
  const now = x.assign?.who || '';
  const [who, setWho] = useState(now);
  const [state, setState] = useState(''); // '' | saving | saved | error
  const [msg, setMsg] = useState('');
  if (!team?.length || x.task) return null;
  const changed = who !== now;
  const first = n => String(n).split(' ')[0];
  const save = async () => {
    setState('saving'); setMsg('');
    try {
      if (!who) await act({ id: x.assign.taskId, action: 'delete' });
      else if (x.assign?.taskId) await act({ id: x.assign.taskId, action: 'assign', who });
      else await act({ action: 'create', cal: x.id, who, due: x.date,
        name: `${x.title}${x.sub ? ` — ${x.sub.split(' · ')[0]}` : ''}`,
        note: `From the Master Schedule calendar${x.href && x.href.startsWith('/') ? `: ${x.href}` : ''}` });
      setState('saved'); setMsg(who ? `Given to ${first(who)}: it’s on ${first(who)}’s task list now.` : `Taken off ${first(now)}’s list.`);
      router.refresh();
    } catch (e) { setState('error'); setMsg(e.message); }
  };
  return (
    <div className={`row sc-assign${changed ? ' changed' : ''}`}>
      <label htmlFor={`as-${x.id}`}>Who’s on it</label>
      <span className="sc-assign-pick">
        <select id={`as-${x.id}`} value={who} disabled={state === 'saving'} onChange={e => { setWho(e.target.value); setState(''); setMsg(''); }}>
          <option value="">Nobody yet</option>
          {[...new Set([...(now ? [now] : []), ...team])].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        {changed && <button type="button" className="chip primary" disabled={state === 'saving' || state === 'saved'} onClick={save}>{state === 'saving' ? 'Saving…' : who ? `Give to ${first(who)}` : 'Remove'}</button>}
      </span>
      <span className={`hint${state === 'error' ? ' err' : ''}`} role="status">
        {msg || (changed ? (who ? `${first(who)} gets a task for ${nice(x.date)} and an email${now ? `; it comes off ${first(now)}’s list` : ''}.` : `${first(now)}’s task for this is deleted.`)
          : now ? (x.assign.done ? `${first(now)} has marked it done.` : `On ${first(now)}’s task list.`) : '')}
      </span>
    </div>);
}

function usePop() {
  const dlg = useRef(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);
  return { dlg, open, setOpen };
}

function Head({ kicker, title, close }) {
  return (
    <div className="pg-pop-head">
      <div><span className="sub">{kicker}</span><h3>{title}</h3></div>
      <button type="button" className="chip" aria-label="Close" onClick={close}>✕</button>
    </div>);
}

// A task of yours: mark it done, or snooze, hand on, mark blocked, comment
// A task of yours, as one form with one Save (18 Dec 2026, replacing the task list's row of separate buttons, which was cramped here and
// left a changed date or person unsaved unless its own small button was pressed). Due, With, Waiting on and a note are saved together
// through /api/ops/task (snooze / block / unblock / comment / assign, the same actions the task list uses); Mark done and Delete as before.
const tomorrowNY = () => { const d = new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }) + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const in90 = () => { const d = new Date(tomorrowNY() + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 89); return d.toISOString().slice(0, 10); };
async function act(body) {
  const res = await fetch('/api/ops/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  if (!res?.ok) throw new Error(j?.error || 'Couldn’t save, try again');
  return j;
}

export function TaskPop({ task, title, date, warn, team, cls, href, children }) {
  const router = useRouter();
  const { dlg, open, setOpen } = usePop();
  const [state, setState] = useState(''); // '' | saving | saved | done | ask | deleting | deleted | error
  const [msg, setMsg] = useState('');
  const [f, setF] = useState(null);       // the form
  const [comments, setComments] = useState(null);
  const owners = task.labels || [];
  const start = () => ({ due: task.due || date, who: owners.length === 1 ? owners[0] : '', wait: task.blockedOn || '', need: '', note: '' });
  const close = () => setOpen(false);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const o = start();
  const changed = f ? {
    due: f.due && f.due !== o.due, who: !!f.who && f.who !== o.who, wait: f.wait !== o.wait, note: !!f.note.trim(),
  } : {};
  const count = Object.values(changed).filter(Boolean).length;
  const badDue = changed.due && (f.due < tomorrowNY() || f.due > in90());

  const save = async e => {
    e?.preventDefault();
    if (!count || badDue) return;
    setState('saving'); setMsg('');
    const done = [];
    try {
      if (changed.due) { const j = await act({ id: task.id, action: 'snooze', date: f.due }); done.push(`due ${nice(j.due)}`); }
      if (changed.wait) {
        if (f.wait) { await act({ id: task.id, action: 'block', who: f.wait, text: f.need }); done.push(`waiting on ${f.wait.split(' ')[0]}`); }
        else { await act({ id: task.id, action: 'unblock' }); done.push('no longer waiting'); }
      }
      if (changed.note) { await act({ id: task.id, action: 'comment', text: f.note }); done.push('note added'); }
      if (changed.who) { const j = await act({ id: task.id, action: 'assign', who: f.who }); done.push(`now with ${(j.assigned || f.who).split(' ')[0]}`); }
      setState('saved'); setMsg(`Saved: ${done.join(', ')}.`);
      router.refresh();
      setTimeout(close, 1400);
    } catch (err) {
      setState('error'); setMsg(`${done.length ? `Saved ${done.join(', ')}, but ` : ''}${err.message}`);
    }
  };
  const markDone = async () => {
    setState('saving'); setMsg('');
    const res = await fetch('/api/ops/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: task.id }) }).catch(() => null);
    if (res?.ok) { setState('done'); setMsg('Done ✓'); router.refresh(); setTimeout(close, 900); } else { setState('error'); setMsg('Couldn’t mark it done. Try again.'); }
  };
  const remove = async () => {
    setState('deleting');
    const res = await fetch('/api/ops/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: task.id, action: 'delete' }) }).catch(() => null);
    if (res?.ok) { setState('deleted'); setMsg('Deleted.'); router.refresh(); setTimeout(close, 900); } else { setState('error'); setMsg('Couldn’t delete it. Try again.'); }
  };
  const loadComments = async () => {
    setComments('loading');
    const res = await fetch(`/api/ops/task?id=${encodeURIComponent(task.id)}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setComments(res?.ok ? j.comments || [] : []);
  };
  const busy = ['saving', 'deleting'].includes(state), over = ['done', 'deleted', 'saved'].includes(state);
  const id = `tp-${task.id}`;
  return (<>
    <button type="button" className={cls} title={title} onClick={() => { setF(start()); setState(''); setMsg(''); setComments(null); setOpen(true); }}>{children}</button>
    <dialog ref={dlg} className="pg-pop" aria-label={`Task: ${title}`} onCancel={close} onClose={close}>
      {open && f && (
        <form className="ops-edit sc-task" onSubmit={save}>
          <Head kicker="Task" title={title} close={close} />
          <Warnings warn={warn} />
          <div className={`row${changed.due ? ' changed' : ''}${badDue ? ' bad' : ''}`}>
            <label htmlFor={`${id}-due`}>Due</label>
            <input id={`${id}-due`} type="date" value={f.due || ''} min={tomorrowNY()} max={in90()} disabled={busy || over} onChange={e => set('due', e.target.value)} />
            <span className="hint">{badDue ? 'Pick a day from tomorrow, up to three months ahead.' : changed.due ? `Moves from ${nice(o.due)}.` : ''}</span>
          </div>
          <div className={`row${changed.who ? ' changed' : ''}`}>
            <label htmlFor={`${id}-who`}>With</label>
            <select id={`${id}-who`} value={f.who} disabled={busy || over || !team.length} onChange={e => set('who', e.target.value)}>
              {!o.who && <option value="">{owners.length ? owners.join(', ') : 'Nobody yet'}</option>}
              {team.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="hint">{changed.who ? `It moves to ${f.who.split(' ')[0]}, who gets an email${owners.length ? `, and off ${owners.map(n => n.split(' ')[0]).join(', ')}’s list` : ''}.` : owners.length > 1 ? 'Shared between them. Pick one person to hand it to.' : ''}</span>
          </div>
          <div className={`row${changed.wait ? ' changed' : ''}`}>
            <label htmlFor={`${id}-wait`}>Waiting on</label>
            <select id={`${id}-wait`} value={f.wait} disabled={busy || over} onChange={e => set('wait', e.target.value)}>
              <option value="">Nobody</option>
              {team.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="hint">{changed.wait && f.wait ? `${f.wait.split(' ')[0]} gets an email saying you’re waiting.` : ''}</span>
          </div>
          {changed.wait && f.wait && (
            <div className="row changed">
              <label htmlFor={`${id}-need`}>What you need</label>
              <input id={`${id}-need`} value={f.need} placeholder="Optional" disabled={busy || over} onChange={e => set('need', e.target.value)} />
            </div>)}
          <div className={`row${changed.note ? ' changed' : ''}`}>
            <label htmlFor={`${id}-note`}>Add a note</label>
            <textarea id={`${id}-note`} rows={2} value={f.note} placeholder="Optional. Everyone on the task sees it." disabled={busy || over} onChange={e => set('note', e.target.value)} />
            <span className="hint">
              {comments === null ? <button type="button" className="sc-linkbtn" onClick={loadComments}>Show earlier notes</button>
                : comments === 'loading' ? 'Loading…'
                : comments.length === 0 ? 'No notes yet.' : null}
            </span>
          </div>
          {Array.isArray(comments) && comments.length > 0 && <ul className="ops-comments sc-notes">{comments.map(c => <li key={c.id}>{String(c.content).replace(/<[^>]+>/g, '').replace(/\*\*/g, '')}</li>)}</ul>}
          {(state === 'ask' || state === 'deleting') ? (
            <div className="bar">
              <span className="hint">Delete this task for everyone? {/\[ep:/.test(task.description || '') ? 'It came from a workflow, so it’s closed instead of being made again tomorrow.' : 'This can’t be undone.'}</span>
              <button type="button" className="chip sc-del" disabled={busy} onClick={remove}>{state === 'deleting' ? 'Deleting…' : 'Yes, delete it'}</button>
              <button type="button" className="chip" disabled={busy} onClick={() => setState('')}>Keep it</button>
            </div>
          ) : (
            <div className="bar">
              <button type="submit" className="chip primary" disabled={busy || over || !count || badDue}>{state === 'saving' ? 'Saving…' : count ? `Save ${count} change${count === 1 ? '' : 's'}` : 'No changes'}</button>
              <button type="button" className="chip" disabled={busy || over} onClick={markDone}>Mark done</button>
              {href && <a className="chip" href={href}>Open in Tasks</a>}
              {!over && <button type="button" className="chip sc-del" disabled={busy} onClick={() => setState('ask')}>Delete</button>}
              {msg && <span className={`hint${state === 'error' ? ' err' : ''}`} role="status">{msg}</span>}
            </div>)}
        </form>)}
    </dialog>
  </>);
}

// Shown, not changed here: a team meeting (changed in Google Calendar, which sends the invitations), a launch date, or a
// session for someone who doesn't edit events. The button goes to where it is changed.
export function InfoPop({ x, when, cls, assign = null, children }) {
  const { dlg, open, setOpen } = usePop();
  const close = () => setOpen(false);
  const meeting = x.layer === 'meetings';
  const go = meeting ? 'Change it in Google Calendar' : x.layer === 'launches' ? 'Open the launch' : x.layer === 'scaffolding' ? 'Open this issue' : 'Open the full page';
  return (<>
    <button type="button" className={cls} title={x.title} onClick={() => setOpen(true)}>{children}</button>
    <dialog ref={dlg} className="pg-pop" aria-label={x.title} onCancel={close} onClose={close}>
      {open && (
        <div className="ops-edit">
          <Head kicker={[nice(x.date), when].filter(Boolean).join(' · ')} title={x.title} close={close} />
          <Warnings warn={x.warn} />
          {x.sub && <p className="sc-info-sub">{x.sub}</p>}
          {assign}
          {meeting && <p className="hint">Meetings live on the Team Meetings Google Calendar, so Google keeps everyone’s invitation up to date. A change made there shows here within a few minutes.</p>}
          <div className="bar">
            {x.href && <a className="chip primary" href={x.href} target={x.external ? '_blank' : undefined} rel={x.external ? 'noopener' : undefined}>{go}{x.external ? ' ↗' : ''}</a>}
            {x.kit && <a className="chip" href={x.kit} target="_blank" rel="noopener">Open in Kit ↗</a>}
            <button type="button" className="chip" onClick={close}>Close</button>
          </div>
        </div>)}
    </dialog>
  </>);
}
