'use client';
import { useEffect, useRef, useState } from 'react';
import { AddEvent } from '../events/EventActions';

// Master Schedule › Add event (Dec 15 2026): a session on the schedule (the same form as before, for people who edit events),
// or a meeting or other event that isn't part of a program. Meetings and other events live on the Team Meetings Google
// Calendar: Google Calendar opens with this filled in, so Google sends the invitations, and the event shows on the
// Master Schedule for everyone who's a guest. Ops writes nothing to Google itself.
const KINDS = [['session', 'Session'], ['meeting', 'Meeting'], ['other', 'Other event']];
const stamp = (d, t) => `${d.replace(/-/g, '')}T${t.replace(':', '')}00`;
const plusHour = t => { const [h, m] = t.split(':').map(Number); return `${String(Math.min(23, h + 1)).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };

export default function AddToCalendar({ tracks, canSession, calendarId, today }) {
  const dlg = useRef(null);
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState(canSession ? 'session' : 'meeting');
  const [f, setF] = useState({ title: '', date: today, start: '10:00', end: '11:00', allDay: false, guests: '', details: '' });
  const set = k => e => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value,
    ...(k === 'start' && e.target.value ? { end: plusHour(e.target.value) } : {}) }));
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) el.showModal(); if (!open && el.open) el.close(); }, [open]);

  const google = () => {
    const q = new URLSearchParams({ action: 'TEMPLATE', text: f.title, ctz: 'America/New_York',
      dates: f.allDay ? `${f.date.replace(/-/g, '')}/${(() => { const x = new Date(`${f.date}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10).replace(/-/g, ''); })()}` : `${stamp(f.date, f.start)}/${stamp(f.date, f.end || plusHour(f.start))}` });
    if (f.details) q.set('details', f.details);
    const guests = f.guests.split(/[\s,;]+/).filter(x => x.includes('@'));
    if (guests.length) q.set('add', guests.join(','));
    if (calendarId) q.set('src', calendarId);
    window.open(`https://calendar.google.com/calendar/render?${q}`, '_blank', 'noopener');
    setOpen(false);
  };
  const ok = f.title.trim() && f.date && (f.allDay || (f.start && (!f.end || f.end > f.start)));

  return (<>
    <button type="button" className="chip primary" onClick={() => setOpen(true)}>+ Add event</button>
    <dialog ref={dlg} className="pg-pop" aria-label="Add an event" onCancel={() => setOpen(false)} onClose={() => setOpen(false)}>
      {open && (
        <div className="ops-edit">
          <div className="pg-pop-head">
            <div><span className="sub">Master Schedule</span><h3>Add an event</h3></div>
            <button type="button" className="chip" aria-label="Close" onClick={() => setOpen(false)}>✕</button>
          </div>
          <div className="sc-kinds" role="group" aria-label="What kind of event">
            {KINDS.filter(([k]) => k !== 'session' || canSession).map(([k, label]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{label}</button>)}
          </div>
          {kind === 'session' ? (<>
            <p className="hint">A session of a program, on the Master Schedule. It reaches the website and Circle from there.</p>
            <AddEvent tracks={tracks} startOpen onCancel={() => setOpen(false)} />
          </>) : (
            <form onSubmit={e => { e.preventDefault(); if (ok) google(); }}>
              <p className="hint">{kind === 'meeting'
                ? 'A team meeting. Google Calendar opens with this filled in: check it’s on the Team Meetings calendar, then save. Google sends the invitations, and the meeting shows here for everyone invited.'
                : 'Anything else on the team’s calendar: a recording day, a deadline, time off. Google Calendar opens with this filled in: save it on the Team Meetings calendar and it shows here.'}</p>
              <div className="row"><label htmlFor="ac-title">Title</label><input id="ac-title" value={f.title} onChange={set('title')} placeholder={kind === 'meeting' ? 'e.g. Weekly team check-in' : 'e.g. Studio recording day'} required /></div>
              <div className="row"><label htmlFor="ac-date">Date</label><input id="ac-date" type="date" value={f.date} onChange={set('date')} required /></div>
              <div className="row"><label htmlFor="ac-allday">All day</label><input id="ac-allday" type="checkbox" checked={f.allDay} onChange={set('allDay')} /></div>
              {!f.allDay && <div className="row"><label htmlFor="ac-start">Time (New York)</label>
                <span className="sc-times"><input id="ac-start" type="time" value={f.start} onChange={set('start')} required /> to <input aria-label="Ends" type="time" value={f.end} onChange={set('end')} /></span></div>}
              <div className="row"><label htmlFor="ac-guests">Invite</label><input id="ac-guests" value={f.guests} onChange={set('guests')} placeholder="Email addresses, comma-separated" /></div>
              <div className="row"><label htmlFor="ac-details">Notes</label><textarea id="ac-details" rows={3} value={f.details} onChange={set('details')} /></div>
              <div className="bar">
                <button className="chip primary" disabled={!ok}>Open in Google Calendar</button>
                <button type="button" className="chip" onClick={() => setOpen(false)}>Cancel</button>
              </div>
            </form>)}
        </div>)}
    </dialog>
  </>);
}
