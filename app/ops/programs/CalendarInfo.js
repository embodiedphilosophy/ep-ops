'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Actions } from '../TaskList';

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
export function TaskPop({ task, title, date, warn, team, cls, href, children }) {
  const router = useRouter();
  const { dlg, open, setOpen } = usePop();
  const [state, setState] = useState('');
  const [t, setT] = useState(task);
  const close = () => setOpen(false);
  const remove = async () => {
    setState('deleting');
    const res = await fetch('/api/ops/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id, action: 'delete' }) }).catch(() => null);
    setState(res?.ok ? 'deleted' : 'error');
    if (res?.ok) { router.refresh(); setTimeout(close, 900); }
  };
  const done = async () => {
    setState('saving');
    const res = await fetch('/api/ops/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t.id }) }).catch(() => null);
    setState(res?.ok ? 'done' : 'error');
    if (res?.ok) { router.refresh(); setTimeout(close, 900); }
  };
  return (<>
    <button type="button" className={cls} title={title} onClick={() => { setT(task); setState(''); setOpen(true); }}>{children}</button>
    <dialog ref={dlg} className="pg-pop" aria-label={`Task: ${title}`} onCancel={close} onClose={close}>
      {open && (
        <div className="ops-edit">
          <Head kicker={`Task · due ${nice(t.due || date)}${t.labels.length ? ` · ${t.labels.join(', ')}` : ''}`} title={title} close={close} />
          <Warnings warn={warn} />
          <div className="bar sc-task-bar">
            <button type="button" className="chip primary" disabled={state === 'saving' || state === 'done'} onClick={done}>{state === 'done' ? 'Done ✓' : state === 'saving' ? 'Saving…' : 'Mark done'}</button>
            {href && <a className="chip" href={href}>Open in Tasks</a>}
            {!['done', 'deleted', 'ask'].includes(state) && <button type="button" className="chip sc-del" onClick={() => setState('ask')}>Delete</button>}
            {state === 'error' && <span className="hint err" role="status">Couldn’t save that. Try again.</span>}
          </div>
          {(state === 'ask' || state === 'deleting') && (
            <div className="bar sc-task-bar">
              <span className="hint">Delete this task for everyone? {/\[ep:/.test(t.description || '') ? 'It came from a workflow, so it’s closed instead of being made again tomorrow.' : 'This can’t be undone.'}</span>
              <button type="button" className="chip sc-del" disabled={state === 'deleting'} onClick={remove}>{state === 'deleting' ? 'Deleting…' : 'Yes, delete it'}</button>
              <button type="button" className="chip" disabled={state === 'deleting'} onClick={() => setState('')}>Keep it</button>
            </div>)}
          {state === 'deleted' && <p className="hint" role="status">Deleted.</p>}
          {!['done', 'deleted'].includes(state) && <Actions t={t} team={team} assign={team.length > 0} onChange={p => {
            setT(x => ({ ...x, ...p }));
            if (p.assigned || p.due) router.refresh();
            if (p.assigned) setTimeout(close, 1200);
          }} />}
          {t.assigned && <p className="hint" role="status">Now with {t.assigned}.</p>}
        </div>)}
    </dialog>
  </>);
}

// Shown, not changed here: a team meeting (changed in Google Calendar, which sends the invitations), a launch date, or a
// session for someone who doesn't edit events. The button goes to where it is changed.
export function InfoPop({ x, when, cls, children }) {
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
