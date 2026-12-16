'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// "A program made of parts": a program with no sessions of its own (Meditation Pass, Wisdom School) that holds other programs as parts.
export default function NewContainer() {
  const router = useRouter();
  const [open, setOpen] = useState(false), [name, setName] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'container', name }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.ok && j.series) router.push(`/ops/programs/${encodeURIComponent(j.series)}`); else setMsg(j?.error || 'Couldn’t make it.');
  };
  if (!open) return <button type="button" className="ph-sbtn" onClick={() => setOpen(true)}>New program made of parts</button>;
  return (
    <form className="ph-newc" onSubmit={go}>
      <input aria-label="Name of the program" placeholder="e.g. Meditation Pass" value={name} onChange={e => setName(e.target.value)} autoFocus />
      <button type="submit" className="ph-sbtn" disabled={busy || !name.trim()}>Make it</button>
      <button type="button" className="ph-sbtn" onClick={() => setOpen(false)}>Cancel</button>
      {msg && <span role="alert">{msg}</span>}
    </form>);
}
