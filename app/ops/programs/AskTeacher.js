'use client';
import { useState } from 'react';

// "Send to the teacher to edit", beside a session's description (lib/ops/teacherask.js): the session's teachers get an email
// with the title and description as drafted and a button straight to the session on their faculty dashboard. Shows when it
// was last sent, and when the teacher saved their edits (which are already in the boxes above by then).
const day = iso => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';

export default function AskTeacher({ id, ask: first = null, dirty = false, hasTeacher = true }) {
  const [ask, setAsk] = useState(first);
  const [open, setOpen] = useState(false), [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const send = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ask', id, note }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t send it. Try again.');
    setAsk(j.ask); setOpen(false); setNote(''); setMsg(j.message);
  };
  const status = ask && (ask.edited_at ? `${ask.edited_by || ask.names} edited it on ${day(ask.edited_at)}`
    : `Sent to ${ask.names} on ${day(ask.sent_at)} · no edits yet`);
  return (
    <div className="ask-t">
      {status && <span className={`hint${ask.edited_at ? ' ask-done' : ''}`}>{status}</span>}
      {!open && <button type="button" className="chip small" disabled={busy || dirty || !hasTeacher} onClick={() => { setOpen(true); setMsg(''); }}
        title={dirty ? 'Save your changes first, so the teacher sees them' : !hasTeacher ? 'Name a teacher first' : undefined}>
        {ask ? 'Send to the teacher again' : 'Send to the teacher to edit'}</button>}
      {dirty && !open && <span className="hint">Save first, so they see your draft.</span>}
      {open && (
        <div className="ask-t-form">
          <textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="A note for them (optional)" aria-label="A note for the teacher" disabled={busy} maxLength={1000} />
          <div className="bar">
            <button type="button" className="chip primary" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
            <button type="button" className="chip" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
          </div>
        </div>)}
      {msg && <span className="hint" role="status">{msg}</span>}
    </div>);
}
