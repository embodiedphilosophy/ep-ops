'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// "Check again": runs every check now instead of waiting for the ten-minute memory to expire
export default function RecheckButton() {
  const router = useRouter(), [busy, setBusy] = useState(false);
  return <button className="chip" disabled={busy} onClick={async () => { setBusy(true); await fetch('/api/ops/health', { method: 'POST' }).catch(() => {}); setBusy(false); router.refresh(); }}>{busy ? 'Checking…' : 'Check again'}</button>;
}
