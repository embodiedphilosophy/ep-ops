'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// A program's page: which kind's workflow its tasks come from (lib/ops/kindsteps.js). Its track's own, or a kind added on Tasks & Workflows.
// Changing it saves through /api/ops/task-groups and makes the program's tasks straight away. series: the program's series; kind: its kind now;
// track: its track's kind ({ key, name }); kinds: the added kinds ([{ key, name }])
export default function ProgramKind({ series, kind, track, kinds }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const change = async to => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/task-groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'assign', key: `series:${series}`, kind: to }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t change it. Try again.');
    setMsg('Saved. Its tasks are being made now; they show in a minute.'); router.refresh();
  };
  return (
    <div className="pg-kind">
      <label htmlFor="pg-kind-pick">Workflow</label>
      <select id="pg-kind-pick" value={kind} disabled={busy} onChange={e => change(e.target.value)}>
        <option value={track.key}>{track.name} (its track’s)</option>
        {kinds.map(k => <option key={k.key} value={k.key}>{k.name}</option>)}
      </select>
      <a href={`/ops/tasks?view=workflows&track=${encodeURIComponent(kind)}`}>See its steps</a>
      {msg && <span className="hint" role="status">{msg}</span>}
    </div>
  );
}
