'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';

const plusDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
const addHour = t => { const [h, m] = t.split(':').map(Number); return `${String(Math.min(h + 1, 23)).padStart(2, '0')}:${String(h >= 23 ? 59 : m).padStart(2, '0')}`; };
const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
// How a repeating meeting reads, from its first day (the same rule lib/ops/teamcal.js sends Google)
const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const NTH = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', '-1': 'last' };
const dayOf = date => WEEKDAY[new Date(`${date}T12:00:00Z`).getUTCDay()];
const nthOf = date => { const d = Number(String(date).slice(8, 10)); return d > 28 ? -1 : Math.ceil(d / 7); };
const repeatLabel = (r, date) => !date ? '' : r === 'weekly' ? `Every week on ${dayOf(date)}` : r === 'fortnightly' ? `Every 2 weeks on ${dayOf(date)}`
  : r === 'monthly' ? `Every month on the ${NTH[nthOf(date)]} ${dayOf(date)}` : r === 'weekdays' ? 'Every weekday (Monday to Friday)' : 'Doesn’t repeat';
const niceDay = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

// "+ Meeting" (This Week, beside "+ Task"): a meeting on the team Google Calendar. Pick teammates or type any email addresses;
// Google sends each guest its own invitation, and the meeting then shows in Ops for everyone invited (lib/ops/teamcal.js).
// team: [{ name, email }] of the staff; me: the signer-in's email.
export default function AddMeeting({ team = [], me = '' }) {
  const router = useRouter();
  const blank = () => ({ title: '', date: plusDays(1), start: '10:00', end: '11:00', guests: [], meet: true, note: '', repeat: '', until: '' });
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(blank);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const set = k => e => setF(s => ({ ...s, [k]: e.target.value }));
  const others = team.filter(t => t.email && t.email !== me);
  const has = e => f.guests.includes(e);
  const toggle = e => setF(s => ({ ...s, guests: has(e) ? s.guests.filter(g => g !== e) : [...s.guests, e] }));

  // Typed addresses go in on Enter, comma or leaving the box; anything that isn't an address stays in the box
  const take = () => {
    const parts = typed.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    const good = parts.filter(x => EMAIL.test(x)), bad = parts.filter(x => !EMAIL.test(x));
    if (good.length) setF(s => ({ ...s, guests: [...new Set([...s.guests, ...good])] }));
    setTyped(bad.join(', '));
    if (bad.length) setErr(`“${bad[0]}” doesn’t look like an email address.`); else setErr('');
  };

  useEffect(() => {
    if (!open) return;
    const esc = e => { if (e.key === 'Escape' && !busy) setOpen(false); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open, busy]);

  const start = () => { setF(blank()); setTyped(''); setErr(''); setDone(null); setOpen(true); };
  if (!open) return <button className="chip" onClick={start}>+ Meeting</button>;

  const save = async e => {
    e.preventDefault();
    const extra = typed.split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
    const bad = extra.find(x => !EMAIL.test(x));
    if (bad) return setErr(`“${bad}” doesn’t look like an email address.`);
    const guests = [...new Set([...f.guests, ...extra])];
    if (f.end <= f.start) return setErr('The meeting has to end after it starts.');
    if (f.repeat && f.until && f.until < f.date) return setErr('The last meeting can’t be before the first.');
    setBusy(true); setErr('');
    const res = await fetch('/api/ops/meeting', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, guests }) }).catch(() => null);
    const j = (await res?.json().catch(() => ({}))) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t add the meeting. Try again.');
    setF(s => ({ ...s, guests })); setTyped('');
    setDone(j); router.refresh();
  };

  return (
    <div className="pg-zoom-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}>
      <form className="pg-zoom-mail ops-addtask-pop" role="dialog" aria-modal="true" aria-label="New meeting" onSubmit={save}>
        <h2>New meeting</h2>
        {done ? <>
          <span className="pg-zoom-msg ok" role="status">
            Added to the team calendar{f.repeat ? `, ${repeatLabel(f.repeat, f.date).replace(/^E/, 'e')}${f.until ? ` until ${niceDay(f.until)}` : ''}` : ''}.{f.guests.length ? ` Google is emailing an invitation to ${f.guests.length === 1 ? f.guests[0] : `${f.guests.length} guests`}.` : ''}
          </span>
          {done.meet && <span className="pg-zoom-msg">Google Meet: <a href={done.meet} target="_blank" rel="noreferrer">{done.meet.replace(/^https:\/\//, '')}</a></span>}
          <div className="pg-zoom-row pg-zoom-end">
            {done.link && <a className="chip" href={done.link} target="_blank" rel="noreferrer">Open in Google Calendar</a>}
            <button type="button" className="go" onClick={() => setOpen(false)}>Done</button>
          </div>
        </> : <>
          <label>Meeting<input value={f.title} onChange={set('title')} placeholder="e.g. Weekly team check-in" required autoFocus /></label>
          <label>Day<input type="date" value={f.date} onChange={set('date')} required /></label>
          <div className="at-two">
            <label>Starts (ET)<input type="time" value={f.start} onChange={e => { const v = e.target.value; setF(s => ({ ...s, start: v, end: s.end <= v ? addHour(v) : s.end })); }} required /></label>
            <label>Ends (ET)<input type="time" value={f.end} onChange={set('end')} required /></label>
          </div>
          <div className="at-two">
            <label>Repeats<select value={f.repeat} onChange={set('repeat')}>
              {['', 'weekly', 'fortnightly', 'monthly', 'weekdays'].map(r => <option key={r} value={r}>{repeatLabel(r, f.date)}</option>)}
            </select></label>
            {f.repeat && <label>Until <small>(leave empty to keep going)</small><input type="date" value={f.until} min={f.date} onChange={set('until')} /></label>}
          </div>
          <fieldset className="at-part">
            <legend>Invite</legend>
            {others.length > 0 && <div className="pg-zoom-row">
              {others.map(t => <button key={t.email} type="button" className={has(t.email) ? 'chip on' : 'chip'} aria-pressed={has(t.email)} onClick={() => toggle(t.email)}>{t.name}</button>)}
            </div>}
            <label>Other email addresses
              <input value={typed} onChange={e => setTyped(e.target.value)} onBlur={take} placeholder="name@example.com, another@example.com"
                onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); take(); } }} />
            </label>
            {f.guests.filter(g => !others.some(t => t.email === g)).length > 0 && <div className="pg-zoom-row">
              {f.guests.filter(g => !others.some(t => t.email === g)).map(g => <button key={g} type="button" className="chip on" title="Remove" onClick={() => toggle(g)}>{g} ×</button>)}
            </div>}
            <span className="pg-zoom-msg">You’re added too. Google emails each guest an invitation they can accept or decline.</span>
          </fieldset>
          <label className="hd-check"><input type="checkbox" checked={f.meet} onChange={e => setF(s => ({ ...s, meet: e.target.checked }))} /> Add a Google Meet link</label>
          <label>Note<textarea rows={2} value={f.note} onChange={set('note')} placeholder="Optional: agenda, links" /></label>
          {err && <span className="pg-zoom-msg err" role="alert">{err}</span>}
          <div className="pg-zoom-row pg-zoom-end">
            <button type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
            <button type="submit" className="go" disabled={busy}>{busy ? 'Adding…' : 'Add meeting'}</button>
          </div>
        </>}
      </form>
    </div>
  );
}
