'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// A short description under a program's name, such as "Fall SS Term 2026". Saved in Ops only; the title, the sheet and the website are not changed.
export default function DescribePick({ k, current = '' }) {
  const router = useRouter();
  const [v, setV] = useState(current), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'describe', key: k, text: v }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setMsg('Saved'); router.refresh(); } else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  return (
    <div className="tu-pick">
      <input aria-label="Short description" value={v} onChange={e => setV(e.target.value)} placeholder="e.g. Fall SS Term 2026" maxLength={80} />
      <button type="button" className="ph-sbtn" disabled={busy || v.trim() === current.trim()} onClick={save}>Save</button>{msg && <span role="status">{msg}</span>}
    </div>);
}
