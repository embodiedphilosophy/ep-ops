'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

// "Add mentor" on One-to-ones: a pop-up that adds a row to Mentee Mentors through the same save as Mentorship › Content
// (/api/ops/site, tab mmentors). Left without a booking link, the save makes the mentor's Calendly page (lib/ops/mentorpage.js)
// and the pop-up says so before the list refreshes.
const FIELDS = [
  ['mentor', 'Name', 'text', 'As mentees will see it, e.g. Mary Reilly Nichols'],
  ['email', 'Sign-in email', 'email', 'The address they sign in to Ops with. They then see their own bookings, Zoom links and times.'],
  ['from', 'From', 'date', 'The first day they hold the one-to-ones. Leave From and To empty for the usual mentor.'],
  ['to', 'To', 'date', 'The last day.'],
  ['booking_url', 'Booking link', 'text', 'Leave empty and Ops makes their booking page on EP’s Calendly (a copy of the monthly 1:1, with no times open until they open some).'],
  ['note', 'Note', 'text', 'Optional, for the team.'],
];

export default function AddMentor() {
  const router = useRouter();
  const dlg = useRef(null), sending = useRef(false);
  const [open, setOpen] = useState(false);
  const [vals, setVals] = useState({});
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { const el = dlg.current; if (!el) return; if (open && !el.open) { el.showModal(); el.querySelector('input')?.focus(); } if (!open && el.open) el.close(); }, [open]);

  const start = () => { setVals({}); setErrors({}); setMsg(''); setDone(''); setOpen(true); };
  const close = () => { if (busy) return; setOpen(false); if (done) router.refresh(); };
  const save = async () => {
    if (sending.current) return;
    const need = {};
    if (!String(vals.mentor || '').trim()) need.mentor = 'Add their name';
    if (vals.from && vals.to && vals.to < vals.from) need.to = 'The last day comes before the first';
    if (Object.keys(need).length) { setErrors(need); return; }
    sending.current = true; setBusy(true); setErrors({}); setMsg('');
    const changes = Object.fromEntries(Object.entries({ ...vals, publish: 'TRUE' }).filter(([, v]) => String(v ?? '').trim()));
    const res = await fetch('/api/ops/site', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tab: 'mmentors', changes }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    sending.current = false; setBusy(false);
    if (!res?.ok) { setErrors(j?.errors || {}); setMsg(j?.error || 'Couldn’t add them. Try again.'); return; }
    setDone(j?.note || `Added ${vals.mentor.trim()}.`);
  };

  return (<>
    <button type="button" className="chip primary ops-add-mentor" onClick={start}>Add mentor</button>
    <dialog ref={dlg} className="pg-pop" aria-label="Add a mentor" onCancel={e => { e.preventDefault(); close(); }}>
      {open && (
        <form className="ops-edit" onSubmit={e => { e.preventDefault(); done ? close() : save(); }}>
          <div className="pg-pop-head">
            <div><span className="sub">One-to-one mentorship windows</span><h3>Add a mentor</h3></div>
            <button type="button" className="chip" aria-label="Close" onClick={close}>✕</button>
          </div>
          {done ? (<>
            <p className="ops-note" role="status">{done}</p>
            <div className="bar"><button type="submit" className="chip primary">Done</button></div>
          </>) : (<>
            {FIELDS.map(([k, label, type, help]) => (
              <div key={k} className={`row${errors[k] ? ' bad' : ''}`}>
                <label htmlFor={`am-${k}`}>{label}</label>
                <input id={`am-${k}`} type={type} value={vals[k] || ''} disabled={busy} onChange={e => setVals(s => ({ ...s, [k]: e.target.value }))} />
                <span className="hint">{errors[k] || help}</span>
              </div>
            ))}
            <div className="bar">
              <button type="submit" className="chip primary" disabled={busy}>{busy ? (vals.booking_url ? 'Adding…' : 'Adding, and making their Calendly page…') : 'Add mentor'}</button>
              <button type="button" className="chip" disabled={busy} onClick={close}>Cancel</button>
              {msg && <span className="hint" role="alert">{msg}</span>}
            </div>
          </>)}
        </form>)}
    </dialog>
  </>);
}
