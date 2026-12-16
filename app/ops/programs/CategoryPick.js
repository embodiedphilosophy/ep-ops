'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const NEW = '__new__';

// The kind of program this is (Special Events, Wisdom School, a category you add). Saved in Ops only; the sheet and the website are not changed.
// options: [id, label]; guessed: what Ops works out when none is set.
export default function CategoryPick({ k, current = '', options = [], guessed = '' }) {
  const router = useRouter();
  const [v, setV] = useState(current), [name, setName] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'category', key: k, ...(v === NEW ? { new_category: name } : { category: v }) }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setMsg('Saved'); router.refresh(); } else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  return (
    <div className="tu-pick">
      <select aria-label="Category" value={v} onChange={e => setV(e.target.value)}><option value="">{guessed ? `${guessed} (worked out from the title)` : 'No category yet'}</option>{options.map(([id, t]) => <option key={id} value={id}>{t}</option>)}<option value={NEW}>+ A new category…</option></select>
      {v === NEW && <input aria-label="Name of the new category" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Special Events" maxLength={40} />}
      <button type="button" className="ph-sbtn" disabled={busy || (v === NEW && !name.trim()) || (v === current && v !== NEW)} onClick={save}>Save</button>{msg && <span role="status">{msg}</span>}
    </div>);
}
