'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Tidy up: several programs that carry a program's name as a label but aren't inside it (every month of Meditation Mondays, say) filed under it in one go.
// Only the link on each Course Library entry changes; sessions, dates and teachers stay exactly where they are.
export default function BulkParts({ parent, title, series }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'partof-many', parent, series }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (res?.ok) router.refresh(); else setMsg(j?.error || 'Couldn’t do that.');
  };
  return <span><button type="button" className="ph-sbtn" disabled={busy} onClick={go}>{busy ? 'Filing…' : `Make all ${series.length} parts of ${title}`}</button>{msg && <span role="alert"> {msg}</span>}</span>;
}
