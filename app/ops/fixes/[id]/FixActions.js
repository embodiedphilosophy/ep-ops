'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Moving a fix on: I'm on it, Fixed (with a line of notes), Needs Jake, Not needed, Reopen; and the notes and the link to the fix
export default function FixActions({ id, status, notes: n0, link: l0, can, lead }) {
  const router = useRouter();
  const [notes, setNotes] = useState(n0 || ''), [link, setLink] = useState(l0 || ''), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const call = async action => {
    setBusy(action); setMsg('');
    const r = await fetch('/api/ops/fixes', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, id, fix: lead ? { notes, link } : {}, before: { status } }) });
    const j = await r.json().catch(() => ({}));
    setBusy('');
    if (!r.ok) return setMsg(j.error || 'That didn’t save. Try again shortly.');
    setMsg(action === 'note' ? 'Saved.' : ''); router.refresh();
  };
  const open = status === 'New' || status === 'Working on it';
  const b = (action, label, primary) => <button key={action} className={`chip${primary ? ' primary' : ''}`} disabled={!!busy} onClick={() => call(action)}>{busy === action ? 'Saving…' : label}</button>;
  return (
    <div className="fx-actions">
      {lead && (
        <div className="ops-form">
          <label>Notes: what was wrong, and what was done<textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Paste Claude’s last line here" /></label>
          <label>Link to the fix, if there is one<input type="url" value={link} onChange={e => setLink(e.target.value)} placeholder="The pull request, the Make run…" /></label>
        </div>)}
      <div className="bar">
        {lead && open && status === 'New' && b('start', 'I’m on it')}
        {lead && open && b('fixed', 'Mark fixed', true)}
        {lead && open && b('jake', 'Needs Jake')}
        {lead && b('note', 'Save notes')}
        {open && can.withdraw && b('withdraw', lead ? 'Not needed' : 'It’s fine now: not needed')}
        {!open && (lead || (can.reopen && status === 'Not needed')) && b('reopen', 'Reopen')}
        {msg && <span className="hint" role="alert">{msg}</span>}
      </div>
    </div>);
}
