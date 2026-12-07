'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// The program's course host, set for every session at once (the same save as Sessions › For every session).
// "shared" is the host every session has ('' when sessions differ or nobody is named); "mixed" when they differ.
export default function CourseHost({ series, shared = '', mixed = false, all = '', editable = false, suggestions = [] }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(shared);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const shown = mixed ? `${all} (differs by session)` : shared || '—';
  if (!editable) return <>{shown}</>;
  if (!editing) return (<>
    {shown} <button type="button" className="chip" onClick={() => { setV(shared); setMsg(''); setEditing(true); }}>{shared || mixed ? 'Change' : 'Add a course host'}</button>
    {msg && <span className="hint"> {msg}</span>}
  </>);
  const save = async e => {
    e.preventDefault();
    if (mixed && !confirm('Sessions have different hosts now. Give every session this host?')) return;
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'shared', series, changes: { 'Course Host': v.trim() }, before: { 'Course Host': shared } }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.errors?.['Course Host'] || j?.error || 'Couldn’t save. Try again.');
    setEditing(false); setMsg(j.message || 'Saved.'); router.refresh();
  };
  return (
    <form className="pg-host-form" onSubmit={save}>
      <input aria-label="Course host for every session" list="ch-names" value={v} onChange={e => setV(e.target.value)} placeholder="Name(s), comma-separated" autoFocus disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') setEditing(false); }} />
      <datalist id="ch-names">{suggestions.map(n => <option key={n} value={n} />)}</datalist>
      <div className="bar">
        <button className="chip primary" disabled={busy}>{busy ? 'Saving…' : 'Save for every session'}</button>
        <button type="button" className="chip" disabled={busy} onClick={() => setEditing(false)}>Cancel</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
      <p className="hint">The host gets the reminder emails for every session. To give one session a different host, use Sessions › Modules.</p>
    </form>);
}
