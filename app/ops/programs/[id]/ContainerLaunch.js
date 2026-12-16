'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// A program made of parts: the day its own promotion begins (the Launch date). Saved in Ops only; the sheet is not changed.
export default function ContainerLaunch({ series, current = '', updated = '', editable }) {
  const router = useRouter();
  const [v, setV] = useState(current), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'launch-date', series, launch_date: v, before: updated }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setMsg('Saved'); router.refresh(); } else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  return (
    <div className="pc-launch"><label htmlFor="pc-launch">Launch date <small>(when promotion begins)</small></label>
      <input id="pc-launch" type="date" value={v} disabled={!editable} onChange={e => setV(e.target.value)} />
      {editable && <button type="button" className="ph-sbtn" disabled={busy || v === current} onClick={save}>Save</button>}{msg && <span role="status">{msg}</span>}</div>);
}
