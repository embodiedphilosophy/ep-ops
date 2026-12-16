'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { HIDE } from '@/lib/ops/moments';

// Tidy up: hide an entry that isn't a program or was cancelled ("hide"), or bring it back ("show"). Only the dashboard's own list changes; the schedule,
// the website and Circle are untouched. To cancel something for real, open it and use Cancel event.
export default function HidePick({ mode = 'hide', k, title = '' }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async body => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    setBusy(false);
    if (res?.ok) router.refresh(); else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  if (mode === 'show') return <button type="button" className="pt-take" disabled={busy} onClick={() => run({ action: 'unhide', key: k })}>Show again{msg && ` (${msg})`}</button>;
  return <span className="tu-hide">{HIDE.map(([v, t]) => <button key={v} type="button" className="pt-take" disabled={busy} onClick={() => run({ action: 'hide', key: k, reason: v, title })}>{t}</button>)}{msg && <em role="alert">{msg}</em>}</span>;
}
