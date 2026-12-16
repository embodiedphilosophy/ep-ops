'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { WINDOWS, workStarts, weeksToLaunch } from '@/lib/ops/plan';

const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

// "Change" on the Plan: the Launch date and the planning window. The Start date is the first session (changed in Structure).
export default function PlanEditor({ series, start, launch, launchSaved, window: win }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [l, setL] = useState(launch), [w, setW] = useState(win || 0);
  const [near, setNear] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  if (!open) return <button type="button" className="chip" onClick={() => setOpen(true)}>Change</button>;
  const save = async confirm => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'plan', series, launch_date: l, window: w || '', before: { launch_date: launchSaved ? launch : '' }, confirm }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (j?.needsConfirm) { setNear(j.near); return setMsg(j.message); }
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setOpen(false); router.refresh();
  };
  return (
    <form className="pd-plan-edit" onSubmit={e => { e.preventDefault(); save(!!near); }}>
      <label>Launch date <input type="date" value={l} max={start} onChange={e => { setL(e.target.value); setNear(null); }} required /></label>
      <div className="pd-seg" role="group" aria-label="Planning window">
        {WINDOWS.map(x => <button key={x} type="button" className={w === x ? 'on' : undefined} aria-pressed={w === x} onClick={() => setW(w === x ? 0 : x)}>{x} month{x === 1 ? '' : 's'}</button>)}
      </div>
      <span className="sub">{w ? `Work starts ${day(workStarts(l, w))} · ${weeksToLaunch(l, w)} weeks to launch.` : 'No window chosen: every task template is used.'} Moving the launch moves its open tasks by the same days.</span>
      {near && <ul className="pd-near">{near.map(n => <li key={n.id}>{n.name} · now due {day(n.to)}</li>)}</ul>}
      <div className="bar">
        <button className="chip primary" disabled={busy}>{busy ? 'Saving…' : near ? 'Yes, move them' : 'Save'}</button>
        <button type="button" className="chip" onClick={() => { setOpen(false); setNear(null); setMsg(''); }}>Cancel</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
    </form>);
}
