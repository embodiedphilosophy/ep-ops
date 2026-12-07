'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// "Is it ready?" › Kit tag: fill in the program's tag (worked out from the program) and make it in Kit.
// The daily job does the same for upcoming programs; this is for doing it now.
export default function KitTagFix({ series = '', id = '' }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'kit-tag', ...(series ? { series } : { id }) }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    setMsg(res?.ok ? j.message : j?.error || 'Couldn’t do that. Try again.');
    if (res?.ok) router.refresh();
  };
  return (<>
    <button type="button" className="chip" disabled={busy} onClick={go}>{busy ? 'Making…' : 'Make it'}</button>
    {msg && <span className="sub pg-tagmsg">{msg}</span>}
  </>);
}
