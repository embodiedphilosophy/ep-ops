'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FIELDS, WHERE, STATUSES, whereOf } from '@/lib/ops/eventfields';
import { Warnings } from './CalendarInfo';

// Programs → Calendar: an event chip that opens a pop-up with the session's details, for the people who edit events.
// Move it (the Date field) or cancel it here too, so nobody has to open the sheet to take a session off.
// It saves through the same /api/ops/event as the program page's drawer (Schedule + Event Details, conflict check,
// Change Log, website refresh), so the title, subtitle and description reach the website within a minute.
// The website shows Public Title as the title, Public Note as the subtitle and Summary as the description.
const SHOWN = [
  ['Public Title', 'Title'],
  ['Public Note', 'Subtitle'],
  ['Summary', 'Description'],
  ['Time', 'Time'],
  ['Teachers & Hosts', 'Teachers'],
  ['Zoom Type', 'Where it happens'],
  ['Zoom Link', 'Zoom link'],
  ['Website', 'Show on the website'],
  ['Status', 'Status'],
];
const HELP = {
  'Public Title': 'What the website calls this session. Blank uses the track’s name.',
  'Public Note': 'One short line under the title, e.g. the question the lecture asks.',
  'Summary': 'A few sentences for the website.',
};
const field = key => FIELDS.find(f => f.key === key);
const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// children: what the chip shows, if not just the title (the Master Schedule calendar adds the time)
export default function CalendarEvent({ id, date, track, title, cls, href, warn = [], assign = null, children }) {
  const router = useRouter();
  const dlg = useRef(null);
  const [open, setOpen] = useState(false);
  const [orig, setOrig] = useState(null);
  const [vals, setVals] = useState({});
  const [day, setDay] = useState(date);
  const [locked, setLocked] = useState([]);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);

  const load = async (keep = false) => {
    setBusy(true); if (!keep) setMsg(''); setErrors({}); if (!keep) setOrig(null);
    const res = await fetch(`/api/ops/event?id=${encodeURIComponent(id)}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setMsg(j?.error || 'Couldn’t load this session. Try again.'); return; }
    setOrig(j.values); setVals(j.values); setLocked(j.locked || []);
  };
  const start = () => { setOpen(true); setDay(date); load(); };
  const close = () => { setOpen(false); setMsg(''); };

  const changed = orig ? SHOWN.map(([k]) => k).filter(k => String(vals[k] ?? '') !== String(orig[k] ?? '')) : [];
  const moving = day && day !== date;
  const count = changed.length + (moving ? 1 : 0);

  const save = async () => {
    setBusy(true); setMsg(''); setErrors({});
    const notes = [];
    if (changed.length) {
      const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, changes: Object.fromEntries(changed.map(k => [k, vals[k]])), before: Object.fromEntries(changed.map(k => [k, orig[k]])) }) }).catch(() => null);
      const j = await res?.json().catch(() => ({}));
      if (res?.status === 409) { setBusy(false); setOrig(o => ({ ...o, ...j.conflict })); setVals(v => ({ ...v, ...j.conflict })); setMsg(`${j.error}. Their version is shown now; make your change again.`); return; }
      if (!res?.ok) { setBusy(false); setErrors(j?.errors || {}); setMsg(j?.error || 'Couldn’t save. Try again.'); return; }
      notes.push(`Saved ${j.written?.length || 0} change${j.written?.length === 1 ? '' : 's'}.${j.note || ''}`);
    }
    if (moving) {
      const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'move', id, date: day }) }).catch(() => null);
      const j = await res?.json().catch(() => ({}));
      if (!res?.ok) { setBusy(false); setMsg(`${notes.join(' ')} The date didn’t change: ${j?.error || 'try again'}.`.trim()); if (changed.length) load(true); return; }
      notes.push(j.message || `Moved to ${day}.`);
    }
    setBusy(false);
    if (!moving) await load(true);
    setMsg(`${notes.join(' ')} The website updates within a minute.`);
    router.refresh();
  };

  // Cancel, through the same action as the program page's "Cancel this session": off the website, reminders and the
  // newsletter, its open tasks closed, logged, and restorable from Program Design → Cancelled. Not a delete: nothing leaves the sheet.
  const cancel = async () => {
    if (busy || !confirm(`Cancel “${(orig?.['Public Title']) || title}” on ${nice(date)}? It comes off the calendar, the website, reminders and the newsletter, and its open tasks are closed. You can restore it from Program Design → Cancelled.`)) return;
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', id }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setMsg(j?.error || 'Couldn’t cancel. Try again.'); return; }
    close(); alert(j.message || 'Cancelled.'); router.refresh();
  };

  const set = (k, v) => setVals(s => ({ ...s, [k]: v }));
  const input = (key, idAttr) => {
    const f = field(key), v = vals[key] ?? '', dis = busy || locked.includes(key);
    if (f.type === 'where') return <select id={idAttr} value={whereOf(v, track)} disabled={dis} onChange={e => set(key, e.target.value)}>{WHERE.map(w => <option key={w.value} value={w.value}>{w.label}</option>)}</select>;
    if (f.type === 'bool') return <select id={idAttr} value={String(v).toUpperCase()} disabled={dis} onChange={e => set(key, e.target.value)}><option value="">Track default</option><option value="TRUE">Yes</option><option value="FALSE">No</option></select>;
    if (f.type === 'status') return <select id={idAttr} value={v} disabled={dis} onChange={e => set(key, e.target.value)}>{[...new Set([v, ...STATUSES])].map(s => <option key={s} value={s}>{s || '—'}</option>)}</select>;
    if (f.type === 'textarea') return <textarea id={idAttr} rows={4} value={v} disabled={dis} onChange={e => set(key, e.target.value)} />;
    return <input id={idAttr} value={v} disabled={dis} placeholder={key === 'Public Title' ? title : undefined} onChange={e => set(key, e.target.value)} />;
  };
  // The Zoom link only matters when the session isn't in Circle
  const hide = key => key === 'Zoom Link' && whereOf(vals['Zoom Type'], track) === 'circle' && !vals['Zoom Link'];

  return (<>
    <button type="button" className={`ev ${cls}`} title={title} onClick={start}>{children || title}</button>
    <dialog ref={dlg} className="pg-pop" aria-label={`Edit ${title}`} onCancel={close} onClose={() => setOpen(false)}>
      {open && (
        <form className="ops-edit" onSubmit={e => { e.preventDefault(); save(); }}>
          <div className="pg-pop-head">
            <div><span className="sub">{nice(date)} · {track}</span><h3>{(orig?.['Public Title']) || title}</h3></div>
            <button type="button" className="chip" aria-label="Close" onClick={close}>✕</button>
          </div>
          <Warnings warn={warn} />
          {assign}
          {!orig ? <p className="hint">{busy ? 'Loading…' : msg}</p> : (<>
            <div className={`row${moving ? ' changed' : ''}`}>
              <label htmlFor={`pop-date-${id}`}>Date</label>
              <input id={`pop-date-${id}`} type="date" value={day} disabled={busy} onChange={e => setDay(e.target.value)} />
              {moving && <span className="hint">Moves from {nice(date)} to {nice(day)}. Its open tasks move too.</span>}
            </div>
            {SHOWN.filter(([k]) => !hide(k)).map(([k, label]) => {
              const idAttr = `pop-${k.replace(/\W+/g, '-')}-${id}`, help = errors[k] || (locked.includes(k) ? 'Filled in automatically' : HELP[k] || field(k).help);
              return (
                <div key={k} className={`row${errors[k] ? ' bad' : ''}${changed.includes(k) ? ' changed' : ''}`}>
                  <label htmlFor={idAttr}>{label}</label>
                  {input(k, idAttr)}
                  {help && <span className="hint">{help}</span>}
                </div>);
            })}
            <div className="bar">
              <button type="submit" className="chip primary" disabled={busy || !count}>{busy ? 'Saving…' : count ? `Save ${count} change${count === 1 ? '' : 's'}` : 'No changes'}</button>
              <button type="button" className="chip" disabled={busy} onClick={() => { setVals(orig); setDay(date); setErrors({}); setMsg(''); }}>Reset</button>
              <a className="chip" href={href}>Open the full page</a>
              {!/cancel/i.test(orig?.Status || '') && <button type="button" className="chip danger pg-pop-cancel" disabled={busy} onClick={cancel}>Cancel this session</button>}
              {msg && <span className="hint" role="status">{msg}</span>}
            </div>
          </>)}
        </form>)}
    </dialog>
  </>);
}
