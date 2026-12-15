'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// A replay fixed by hand: paste its Circle link and it leaves Today's list (writes Event Details › Replay Link, /api/ops/email/media)
export default function ReplayFix({ id, title }) {
  const [link, setLink] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const router = useRouter();
  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    const res = await fetch('/api/ops/email/media', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'posted', id, link: link.trim() }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) setErr(j.error || 'Couldn’t save that'); else { setMsg(`${title}: replay link saved.`); setLink(''); router.refresh(); }
    setBusy(false);
  };
  return (
    <span className="td-replay-fix">
      <input aria-label={`Circle link for ${title}`} placeholder="Fixed it by hand? Paste the Circle link (https://…)" value={link} onChange={e => setLink(e.target.value)} />
      <button className="chip" disabled={!link.trim() || busy} onClick={save}>Save link</button>
      {err && <span className="hint err" role="alert">{err}</span>}{msg && <span className="hint" role="status">{msg}</span>}
    </span>);
}
