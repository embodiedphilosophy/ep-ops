'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Address book › Add a teacher (Dec 18 2026): a name and an email, so someone new can be chosen in Program Design or written to from here
// before they've taught, been invited or made a profile. Saved on the Teacher Contacts tab (lib/ops/teachercontacts.js).
export default function AddTeacher() {
  const router = useRouter();
  const [open, setOpen] = useState(false), [f, setF] = useState({ name: '', email: '', note: '' }), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = k => e => { setF({ ...f, [k]: e.target.value }); setMsg(''); };
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await fetch('/api/ops/faculty', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'addContact', ...f }) }).catch(() => null);
    const j = (await r?.json().catch(() => ({}))) || {};
    setBusy(false);
    if (!r?.ok) return setMsg(j.error || 'Couldn’t add them. Try again.');
    setMsg(j.message); setF({ name: '', email: '', note: '' }); router.refresh();
  };
  if (!open) return <button type="button" className="sf-btn primary ab-add-open" onClick={() => setOpen(true)}>+ Add a teacher</button>;
  return (
    <form className="ab-add" onSubmit={save}>
      <label>Name <input value={f.name} onChange={set('name')} required autoFocus /></label>
      <label>Email <input type="email" value={f.email} onChange={set('email')} required /></label>
      <label className="wide">Note <span>(optional: who they are, who suggested them)</span><input value={f.note} onChange={set('note')} /></label>
      <div className="ab-add-bar">
        <button className="sf-btn primary" disabled={busy}>{busy ? 'Adding…' : 'Add to the address book'}</button>
        <button type="button" className="sf-btn" onClick={() => { setOpen(false); setMsg(''); }}>Close</button>
        <span role="status" aria-live="polite">{msg}</span>
      </div>
      <p className="ab-add-hint">They can then be chosen in Program Design › Teachers, where they’ll first get a friendly email asking whether they’re interested.</p>
    </form>);
}
