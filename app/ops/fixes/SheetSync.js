'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// The line under the report button: the feedback sheet this list is joined to, and (for directors) "Sync with the sheet now".
// The sync also runs by itself every hour.
export default function SheetSync({ href, lead }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg('');
    const r = await fetch('/api/ops/fixes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'sync' }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.message || j.error || 'That didn’t work. Try again shortly.');
    const bits = [j.imported && `${j.imported} new from the sheet`, j.closed && `${j.closed} closed because they were ticked resolved`,
      j.added && `${j.added} from Ops added to the sheet`, j.mirrored && `${j.mirrored} sheet rows brought up to date`].filter(Boolean);
    setMsg(bits.length ? `Done: ${bits.join(', ')}.` : 'Everything already matches.');
    router.refresh();
  };
  return (
    <p className="fx-sheet">
      Joined to the <a href={href} target="_blank" rel="noopener noreferrer">feedback sheet</a> (the team form and Elena’s review list): new rows arrive here every hour,
      ticking a row resolved there closes it here, and what’s done here is written back there.
      {lead && <> <button type="button" className="chip" onClick={go} disabled={busy}>{busy ? 'Syncing…' : 'Sync now'}</button></>}
      {msg && <span className="fx-sheet-msg" role="status"> {msg}</span>}
    </p>);
}
