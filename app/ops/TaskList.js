'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { REPEATS, REPEAT_SHORT } from '@/lib/ops/repeat';
import { EventOptions } from './AddTask';
import { originLabel } from '@/lib/ops/taskorigin';
const fmt = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'No date';
// Days a due date is behind today in New York (the dashboard's day, as todayET), 0 when not late
const todayNY = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const daysLate = d => { if (!d) return 0; const n = Math.round((Date.parse(todayNY()) - Date.parse(d)) / 864e5); return n > 0 ? n : 0; };
const firstNames = list => list.map(n => n.split(' ')[0]).join(', ');
// "[Marketing] Promo email #1" → role "Marketing", text "Promo email #1"
const splitRole = name => { const m = String(name).match(/^\[([^\]]+)\]\s*/); return m ? [m[1], name.slice(m[0].length)] : ['', name]; };

async function post(body) {
  const res = await fetch('/api/ops/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  if (!res?.ok) throw new Error(j?.error || 'Couldn’t save, try again');
  return j;
}

// One task's actions: assign to someone else, snooze, blocked, comments
function Actions({ t, team, assign, canDelete = false, events = [], workflows = false, kinds = [], onChange }) {
  const router = useRouter();
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [who, setWho] = useState('');
  const [to, setTo] = useState('');
  const [note, setNote] = useState('');
  const [comments, setComments] = useState(null);
  const [text, setText] = useState('');
  const [until, setUntil] = useState('');
  const today = new Date().toISOString().slice(0, 10);
  const run = async (label, body, after) => {
    setBusy(label); setErr('');
    try { const j = await post({ id: t.id, ...body }); after?.(j); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const loadComments = async () => {
    setComments('loading');
    const res = await fetch(`/api/ops/task?id=${encodeURIComponent(t.id)}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setComments(res?.ok ? j.comments : []);
  };
  return (
    <div className="ops-act">
      {assign ? (
        <div className="row">
          <span className="lbl">Assign to</span>
          <select value={to} onChange={e => setTo(e.target.value)}>
            <option value="">Choose…</option>
            {team.filter(n => !(t.labels.length === 1 && t.labels[0] === n)).map(n => <option key={n}>{n}</option>)}
          </select>
          <button className="chip" disabled={!to || !!busy} onClick={() => run('assign', { action: 'assign', who: to }, j => onChange({ assigned: j.assigned || to }))}>Assign</button>
          {assign === 'triage' && <span className="hint">Teachers: add them in the Calendar and the task moves to them on the next sync.</span>}
        </div>
      ) : null}
      <div className="row">
        <span className="lbl">Snooze</span>
        {[[1, '1 day'], [3, '3 days'], [7, '1 week']].map(([d, l]) => (
          <button key={d} className="chip" disabled={!!busy} onClick={() => run('snooze', { action: 'snooze', days: d }, j => onChange({ due: j.due }))}>{l}</button>
        ))}
        <input type="date" value={until} min={today} onChange={e => setUntil(e.target.value)} aria-label="Snooze until" style={{ flex: '0 0 auto' }} />
        <button className="chip" disabled={!until || !!busy} onClick={() => run('snooze', { action: 'snooze', date: until }, j => onChange({ due: j.due }))}>Snooze to date</button>
      </div>
      <div className="row">
        <span className="lbl">Blocked</span>
        {t.blockedOn ? (
          <button className="chip" disabled={!!busy} onClick={() => run('unblock', { action: 'unblock' }, () => onChange({ blockedOn: '' }))}>Clear block (waiting on {t.blockedOn.split(' ')[0]})</button>
        ) : (<>
          <select value={who} onChange={e => setWho(e.target.value)} aria-label="Waiting on">
            <option value="">Waiting on…</option>
            {team.map(n => <option key={n}>{n}</option>)}
          </select>
          <input value={note} onChange={e => setNote(e.target.value)} placeholder="What do you need? (optional)" />
          <button className="chip" disabled={!who || !!busy} onClick={() => run('block', { action: 'block', who, text: note }, j => onChange({ blockedOn: j.blockedOn }))}>Mark blocked</button>
        </>)}
      </div>
      {t.repeat && (
        <div className="row">
          <span className="lbl">Repeats</span>
          <span className="hint">{t.repeatUntil
            ? `${REPEATS[t.repeat] || 'Yes'}, until ${fmt(t.repeatUntil)}. Stopping it removes the ones still to come.`
            : `${REPEATS[t.repeat] || 'Yes'}: ticking it off makes the next one.`}</span>
          <button className="chip" disabled={!!busy} onClick={() => run('norepeat', { action: 'norepeat' }, () => { onChange({ repeat: '', repeatUntil: '' }); if (t.repeatUntil) router.refresh(); })}>Stop repeating</button>
        </div>
      )}
      <div className="row col">
        {comments === null ? <button className="chip" onClick={loadComments}>Show comments</button>
          : comments === 'loading' ? <span className="hint">Loading comments…</span>
          : comments.length === 0 ? <span className="hint">No comments yet.</span>
          : <ul className="ops-comments">{comments.map(c => <li key={c.id}>{c.content.replace(/<[^>]+>/g, '').replace(/\*\*/g, '')}</li>)}</ul>}
        <div className="row">
          <input value={text} onChange={e => setText(e.target.value)} placeholder="Add a comment" />
          <button className="chip" disabled={!text.trim() || !!busy} onClick={() => run('comment', { action: 'comment', text }, () => {
            setComments(c => [...(Array.isArray(c) ? c : []), { id: Date.now(), content: `You: ${text}` }]); setText('');
          })}>Post</button>
        </div>
      </div>
      {canDelete && events.length > 0 && !(t.createdBy === '' && /\[ep:/.test(t.description || '')) && <LinkTo t={t} events={events} />}
      {workflows && ((t.origin?.type === 'hand' && t.origin.kind) || t.origin?.justMade) && <ToWorkflow t={t} kinds={kinds} onDone={o => onChange({ origin: { ...o, justMade: true } })} />}
      {canDelete && <Delete t={t} onGone={many => onChange({ deleted: true, many })} />}
      {busy && <span className="hint">Saving…</span>}
      {err && <span className="hint err">{err}</span>}
    </div>
  );
}

// "Make this a workflow step": a task someone added that should happen every time a program of this kind runs. It becomes a step of
// the kind's workflow, timed as it is now from its session (or, for a whole-program task, from the program's first session), and this task
// becomes that step's task, so nothing is doubled. kinds: [{ key, name }]
function ToWorkflow({ t, kinds, onDone }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(t.origin.kind);
  const [owner, setOwner] = useState('person');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const days = t.due && t.origin.eventDate ? Math.round((Date.parse(`${t.due}T12:00:00Z`) - Date.parse(`${t.origin.eventDate}T12:00:00Z`)) / 864e5) : null;
  const when = days === null ? '' : days === 0 ? 'on the day of' : `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} ${days < 0 ? 'before' : 'after'}`;
  const save = async () => {
    setBusy(true); setErr('');
    try { const j = await post({ id: t.id, action: 'to-workflow', kind, owner, whole: t.origin.whole }); setDone(`Added to the ${j.kindName} workflow.`); onDone({ type: 'workflow', kind: j.kind, kindName: j.kindName }); }
    catch (e) { setErr(e.message); }
    setBusy(false);
  };
  if (done) return <div className="row"><span className="lbl">Workflow</span><span className="hint">{done} Every program of that kind gets it from now on.</span></div>;
  return (
    <div className="row">
      <span className="lbl">Workflow</span>
      {!open ? <button className="chip" onClick={() => setOpen(true)}>Make this a workflow step…</button> : <>
        <span className="hint">Every program of this kind will get “{t.name.split(' — ')[0].replace(/^\[[^\]]+\]\s*/, '')}”, {when} {t.origin.whole ? 'its first session (once for the whole program)' : 'each session'}.</span>
        <select aria-label="Kind of program" value={kind} disabled={busy} onChange={e => setKind(e.target.value)}>{kinds.map(k => <option key={k.key} value={k.key}>{k.name}</option>)}</select>
        <select aria-label="Who does it" value={owner} disabled={busy} onChange={e => setOwner(e.target.value)}>
          <option value="person">{t.labels[0] || 'Its owner'}</option><option value="Teacher">The session’s teacher</option><option value="Course Host">The course host</option>
        </select>
        <button className="chip" disabled={busy} onClick={save}>{busy ? 'Adding…' : 'Add to the workflow'}</button>
        <button className="chip" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </>}
      {err && <span className="hint err">{err}</span>}
    </div>
  );
}

// Put the task under a program as a whole, or one of its sessions, or take it off (events: the grouped picker's options).
// Not for a task a workflow made: that one belongs to its session.
function LinkTo({ t, events }) {
  const router = useRouter();
  const now = (String(t.description || '').match(/\[prog:([^\]]+)\]/) || [])[1] ? `prog:${t.description.match(/\[prog:([^\]]+)\]/)[1]}`
    : (String(t.description || '').match(/\[ep:([^:\]]+):/) || [])[1] || '';
  const [to, setTo] = useState(now);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const save = async () => {
    setBusy(true); setErr('');
    try { await post({ id: t.id, action: 'link', event: to }); router.refresh(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="row">
      <span className="lbl">Program</span>
      <select aria-label="Program or session" value={to} disabled={busy} onChange={e => setTo(e.target.value)}>
        <option value="">Not tied to a session</option>
        {now && !events.some(e => e.id === now) && <option value={now}>Where it is now</option>}
        <EventOptions events={events} />
      </select>
      <button className="chip" disabled={busy || to === now} onClick={save}>{busy ? 'Moving…' : 'Move'}</button>
      {err && <span className="hint err">{err}</span>}
    </div>
  );
}

// Delete this task, or this task and every open one like it (the rest of a repeating series, or the same task on other sessions:
// lib/ops/tasklike.js). A task a workflow made can't come back if its step is switched off too, which is offered (ticked) when known.
const shortDate = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
function Delete({ t, onGone }) {
  const [ask, setAsk] = useState('');   // '' | 'one' | 'like'
  const [like, setLike] = useState(null); // null | 'loading' | { count, by, name, first, last, step } | { error }
  const [stepOff, setStepOff] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const findLike = async () => {
    setAsk('like'); setErr(''); setLike('loading');
    const res = await fetch(`/api/ops/task?like=${encodeURIComponent(t.id)}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setLike(res?.ok ? j : { error: j?.error || 'Couldn’t look for tasks like it. Try again.' });
  };
  const go = async action => {
    setBusy(true); setErr('');
    try { const j = await post({ id: t.id, action, ...(action === 'delete-like' ? { step: !!like?.step && stepOff } : {}) }); onGone(action === 'delete-like' ? j.count : 1); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div className="row">
      <span className="lbl">Delete</span>
      {!ask && <>
        <button className="chip" onClick={() => setAsk('one')}>This task</button>
        <button className="chip" onClick={findLike}>All like it…</button>
      </>}
      {ask === 'one' && <>
        <span className="hint">Delete this task? This can’t be undone.</span>
        <button className="chip danger" disabled={busy} onClick={() => go('delete')}>{busy ? 'Deleting…' : 'Yes, delete it'}</button>
        <button className="chip" disabled={busy} onClick={() => setAsk('')}>Cancel</button>
      </>}
      {ask === 'like' && (like === 'loading' ? <span className="hint">Looking for tasks like it…</span> : like?.error ? <span className="hint err">{like.error}</span> : like && <>
        <span className="hint">
          {like.count === 1 ? 'It’s the only open one. ' : `${like.count} open tasks${like.by === 'series' ? ' in this repeating series' : like.by === 'step' && like.step ? ` “${like.name}” in the ${like.step.kind} workflow` : ` called “${like.name}”`}, ${shortDate(like.first)}${like.last !== like.first ? ` to ${shortDate(like.last)}` : ''}. `}
          This can’t be undone.
        </span>
        {like.step && <label className="hd-check"><input type="checkbox" checked={stepOff} onChange={e => setStepOff(e.target.checked)} /> Also switch off “{like.step.task}” in the {like.step.kind} workflow, so new sessions don’t get it</label>}
        <button className="chip danger" disabled={busy} onClick={() => go('delete-like')}>{busy ? 'Deleting…' : like.count === 1 ? 'Yes, delete it' : `Yes, delete all ${like.count}`}</button>
        <button className="chip" disabled={busy} onClick={() => { setAsk(''); setLike(null); }}>Cancel</button>
      </>)}
      {err && <span className="hint err">{err}</span>}
    </div>
  );
}

// short: the list sits under its event's heading, so drop the " — Event (date)" part of each name
export default function TaskList({ tasks, empty, showWho, done, team = [], roleNames = {}, assign = false, short = false, canDelete = false, events = [], workflows = false, kinds = [] }) {
  const [state, setState] = useState({});
  const [open, setOpen] = useState('');
  const [patch, setPatch] = useState({});
  const [gone, setGone] = useState({});
  // After a tick saves, re-read the page so its counts ("0 of 7 done", Today's badge) catch up
  const router = useRouter();
  if (!tasks.length) return <p className="ops-empty">{empty}</p>;
  const complete = async id => {
    setState(s => ({ ...s, [id]: 'saving' }));
    const res = await fetch('/api/ops/complete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }).catch(() => null);
    setState(s => ({ ...s, [id]: res?.ok ? 'done' : 'error' }));
    if (res?.ok) router.refresh();
  };
  // Untick: reopen the task (on the open list it goes back to normal; on the done list it shows as reopened)
  const reopen = async id => {
    setState(s => ({ ...s, [id]: 'saving' }));
    try { await post({ id, action: 'reopen' }); setState(s => ({ ...s, [id]: done ? 'undone' : '' })); router.refresh(); }
    catch { setState(s => ({ ...s, [id]: 'error' })); }
  };
  // The most common move after Done, one click from the row (the rest stay behind ⋯)
  const bump = async t => {
    setState(s => ({ ...s, [t.id]: 'saving' }));
    try { const j = await post({ id: t.id, action: 'snooze', days: 1 }); setPatch(s => ({ ...s, [t.id]: { ...(s[t.id] || {}), due: j.due } })); setState(s => ({ ...s, [t.id]: '' })); }
    catch { setState(s => ({ ...s, [t.id]: 'error' })); }
  };
  const who = labels => labels.map(l => roleNames[l]?.length ? `${l} (${firstNames(roleNames[l])})` : l).join(', ');
  return (
    <ul className="ops-tasks">
      {tasks.filter(t0 => !gone[t0.id]).map(t0 => {
        const t = { ...t0, ...(patch[t0.id] || {}) };
        // Handed to someone else: a short note in its place, then it leaves the list
        if (t.assigned) return <li key={t.id} className="is-moved is-handed"><div className="main"><span className="n">Moved to {t.assigned}: {splitRole(short ? t.name.split(' — ')[0] : t.name)[1]}</span></div></li>;
        const st = done ? (['undone', 'saving', 'error'].includes(state[t.id]) ? state[t.id] : 'done') : state[t.id];
        const moved = t.assigned || (t.due !== t0.due && t.due);
        const [role, rest] = splitRole(short ? t.name.split(' — ')[0] : t.name);
        // The owner column already names the role when showWho is on
        const showRole = role && !(showWho && t.labels.includes(role));
        return (
          <li key={t.id} className={[st === 'done' ? 'is-done' : '', t.blockedOn ? 'is-blocked' : '', moved ? 'is-moved' : ''].join(' ')}>
            <div className="main">
              <label>
                <input type="checkbox" checked={st === 'done'} disabled={st === 'saving'} onChange={() => (st === 'done' ? reopen(t.id) : complete(t.id))} />
                <span className="n">{showRole && <span className="role">{role}</span>}{rest}{t.escalated && <span className="esc"> · {t.escalated}</span>}</span>
              </label>
              <span className="meta">
                {!done && st !== 'done' && daysLate(t.due) ? <span className="late">{daysLate(t.due) === 1 ? '1 day late' : `${daysLate(t.due)} days late`}</span> : fmt(t.due)}
                {t.assigned ? ` · now with ${t.assigned}` : showWho && t.labels.length ? ` · ${who(t.labels)}` : ''}
                {t.blockedOn && <span className="blk"> · Waiting on {t.blockedOn.split(' ')[0]}</span>}
                {t.repeat && <span className="rep"> · {REPEAT_SHORT[t.repeat] || 'Repeats'}{t.repeatUntil ? ` until ${fmt(t.repeatUntil)}` : ''}</span>}
                {t.origin && <span className="org"> · {t.origin.type === 'workflow' && workflows
                  ? <a href={`/ops/tasks?view=workflows&track=${encodeURIComponent(t.origin.kind)}`}>{originLabel(t.origin)}</a> : originLabel(t.origin)}</span>}
                {st === 'error' ? ' · couldn’t save, try again' : ''}
                {done && t.auto && st !== 'undone' && <span className="auto"> · Done · auto</span>}
                {done && st === 'undone' && ' · reopened'}
                {!done && st !== 'done' && !t.blockedOn && (
                  <span className="quick"><button className="more" disabled={st === 'saving'} onClick={() => bump(t)}>+1 day</button></span>
                )}
                {!done && st !== 'done' && (
                  <button className="more" aria-expanded={open === t.id} aria-label="Task actions" onClick={() => setOpen(o => o === t.id ? '' : t.id)}>⋯</button>
                )}
              </span>
            </div>
            {open === t.id && <Actions t={t} team={team} assign={assign} canDelete={canDelete && !done} events={events} workflows={workflows && !done} kinds={kinds} onChange={p => {
              setPatch(s => ({ ...s, [t.id]: { ...(s[t.id] || {}), ...p } }));
              if (p.assigned) { setOpen(''); setTimeout(() => setGone(g => ({ ...g, [t.id]: true })), 4000); }
              // Deleted: it leaves the list now; the others like it go when the page re-reads
              if (p.deleted) { setOpen(''); setGone(g => ({ ...g, [t.id]: true })); router.refresh(); }
            }} />}
          </li>
        );
      })}
    </ul>
  );
}
