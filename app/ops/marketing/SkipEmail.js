'use client';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Email Promotions: "Skip" removes an email from this list at once (and from the calendar), with an Undo in a note at the bottom of the screen. A draft is put away in Ops (Kit isn't
// changed). A scheduled email is first unscheduled in Kit, so it won't go out, after a confirm; Undo schedules it again for the same time if
// that is still ahead. Sent emails have no Skip. POST /api/ops/email { action: skip | unskip }.
const send = async (action, id) => {
  const r = await fetch('/api/ops/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, kit_id: id, confirm: true }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That didn’t go through. Nothing was changed.');
  return j;
};

export default function SkipEmail({ id, subject, scheduled = false, when = '' }) {
  const [state, setState] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState(''), me = useRef(null);
  const row = show => { const tr = me.current?.closest('tr'); if (tr) tr.hidden = !show; };
  const skip = async () => {
    if (scheduled && !confirm(`Skip “${subject}”?\n\nIt is scheduled in Kit${when ? ` for ${when}` : ''}. Skipping unschedules it there, so it won’t go out. Undo schedules it again for the same time.`)) return;
    setErr(''); setState('busy');
    try { const j = await send('skip', id); setMsg(`“${subject}” ${j.unscheduled ? 'skipped and unscheduled in Kit' : 'skipped'}.`); setState('skipped'); row(false); }
    catch (e) { setErr(e.message); setState(''); }
  };
  const undo = async () => {
    setErr(''); setState('undoing');
    try { const j = await send('unskip', id); row(true); setMsg(j.past ? 'Back. Its send time has passed, so it is a draft now: schedule it in Kit.' : j.rescheduled ? 'Back, and scheduled in Kit again.' : ''); setState(''); }
    catch (e) { setErr(e.message); setState('skipped'); }
  };
  return (<span ref={me}>
    {(state === 'skipped' || state === 'undoing') && me.current?.closest('.mk') && createPortal(   // outside the hidden row, so it shows
      <span className="mk-toast" role="status">{msg} <button type="button" className="mk-link" disabled={state === 'undoing'} onClick={undo}>Undo</button>{err && <span role="alert"> {err}</span>}</span>, me.current.closest('.mk'))}
    {state === '' && msg && <span className="mk-skip" role="status">{msg} </span>}
    <button type="button" className="mk-link" disabled={state === 'busy' || state === 'undoing'} onClick={skip} aria-label={`Skip “${subject}”`} title={scheduled ? 'Unschedule it in Kit and take it off this list. You can Undo.' : 'Take it off this list and the calendar. Kit isn’t changed; you can Undo.'}>Skip</button>
    {state === '' && err && <span className="sub" role="alert">{err}</span>}
  </span>);
}
