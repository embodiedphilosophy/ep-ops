'use client';
import { useState } from 'react';

// "Save as a template": keeps this program's shape (sessions, how often, module titles, Foundation answers; never dates or teachers) to start new programs from
export default function SaveTemplate({ series, suggest = '' }) {
  const [open, setOpen] = useState(false), [name, setName] = useState(suggest), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const send = async replace => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'template-save', series, name, replace }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.status === 409 && window.confirm(`${j.error} Save over it?`)) return send(true);
    setMsg(res?.ok ? j.message : j?.error || 'Couldn’t save. Try again.');
    if (res?.ok) setOpen(false);
  };
  if (!open) return <span className="pt-tpl"><button type="button" className="pt-tpl-btn" onClick={() => { setOpen(true); setMsg(''); }}>Save as a template</button>{msg && <em>{msg}</em>}</span>;
  return (
    <form className="pt-tpl" onSubmit={e => { e.preventDefault(); send(false); }}>
      <input aria-label="Name of the template" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Weekly lecture series" maxLength={80} required />
      <button className="pt-tpl-btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      <button type="button" className="pt-tpl-btn" onClick={() => setOpen(false)}>Cancel</button>
      {msg && <em>{msg}</em>}
    </form>);
}
