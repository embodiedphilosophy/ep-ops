'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Buttons on a pencilled program's page: run the setup again after a failure, or let the program go (asks first)
export default function PencilActions({ id, canRetry, canDrop }) {
  const router = useRouter();
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const go = async (action, ask) => {
    if (ask && !window.confirm(ask)) return;
    setBusy(action); setMsg('');
    const r = await fetch('/api/ops/pencil', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, id }) });
    const j = await r.json().catch(() => ({}));
    setBusy('');
    if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
    if (action === 'drop') return router.push('/ops/programs');
    router.refresh();
  };
  return (
    <div className="bar">
      {canRetry && <button className="chip" disabled={!!busy} onClick={() => go('retry')}>{busy === 'retry' ? 'Setting up…' : 'Run the setup again'}</button>}
      {canDrop && <button className="chip" disabled={!!busy} onClick={() => go('drop', 'Let this pencilled program go? Nothing public was ever made, so nothing needs undoing.')}>Let this go</button>}
      {msg && <span className="hint">{msg}</span>}
    </div>);
}
