'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Delete a program that holds nothing (no events, nothing in its Curriculum). Only its entry in Ops goes; no sheet, event or page is touched.
export default function DeleteProgram({ series, title }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    if (!confirm(`Delete “${title}”? It holds no events and nothing in its Curriculum. This can’t be undone.`)) return;
    setBusy(true); setMsg('');
    const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'delete-program', series }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setMsg(j?.error || 'Couldn’t delete it. Try again.');
    router.push('/ops/programs');
  };
  return (
    <section className="pf-panel pc-promo"><h2>Delete this program</h2>
      <p className="pc-note">It has no events and nothing in its Curriculum, so nothing else is affected.</p>
      <div><button type="button" className="chip danger" disabled={busy} onClick={go}>{busy ? 'Deleting…' : 'Delete this program'}</button>{msg && <span className="pk-msg" role="alert"> {msg}</span>}</div>
    </section>);
}
