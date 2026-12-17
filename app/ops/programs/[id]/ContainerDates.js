'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Program Details › Dates, for a program with no sessions of its own: the start date (when it begins for students) and the launch date (when
// promotion of the whole begins). Saved in Ops only; the sheet is not changed.
export default function ContainerDates({ series, start = '', launch = '', updated = '', editable }) {
  const router = useRouter();
  const [s, setS] = useState(start), [l, setL] = useState(launch), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'launch-date', series, start_date: s, launch_date: l, before: updated }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setMsg('Saved'); router.refresh(); } else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  return (
    <div className="pc-launch">
      <label htmlFor="pc-start">Start date <small>(when it begins)</small></label>
      <input id="pc-start" type="date" value={s} disabled={!editable} onChange={e => setS(e.target.value)} />
      <label htmlFor="pc-launch">Launch date <small>(when promotion begins)</small></label>
      <input id="pc-launch" type="date" value={l} disabled={!editable} onChange={e => setL(e.target.value)} />
      {editable && <button type="button" className="ph-sbtn" disabled={busy || (s === start && l === launch)} onClick={save}>Save</button>}{msg && <span role="status">{msg}</span>}</div>);
}
