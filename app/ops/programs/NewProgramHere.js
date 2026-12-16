'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Tidy up › make a new program on the spot, optionally inside another (Christian Mysticism inside Wisdom School 2026: The Pilgrimage Project).
// It starts empty and holds parts; sessions are added later. Only a Course Library entry is made.
export default function NewProgramHere({ options = [] }) {
  const router = useRouter();
  const [name, setName] = useState(''), [parent, setParent] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'container', name, parent }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.ok) { setName(''); setMsg(`Made “${name.trim()}”.`); router.refresh(); } else setMsg(j?.error || 'Couldn’t make it.');
  };
  return (
    <form className="tu-new" onSubmit={go}>
      <input aria-label="Name of the new program" placeholder="e.g. Christian Mysticism" value={name} onChange={e => setName(e.target.value)} maxLength={120} />
      <select aria-label="Which program it belongs to" value={parent} onChange={e => setParent(e.target.value)}><option value="">On its own</option>{options.map(o => <option key={o.key} value={o.key}>Part of {o.title}</option>)}</select>
      <button type="submit" className="ph-sbtn" disabled={busy || !name.trim()}>Make it</button>{msg && <span role="status">{msg}</span>}
    </form>);
}
