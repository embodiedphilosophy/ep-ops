'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Email Promotions: "Skip" on an unscheduled draft puts it away in Ops (the same as "put away" in Every email in Kit): it leaves this list and
// the calendar, nothing is deleted and Kit isn't changed. An Undo brings it straight back. POST /api/ops/email { action: archive | restore }.
const send = async (action, id) => {
  const r = await fetch('/api/ops/email', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, kit_ids: [id], note: action === 'archive' ? 'Skipped in Email Promotions' : '', confirm: true }) });
  const j = await r.json().catch(() => ({})); if (!r.ok || !j.changed) throw new Error(j.error || 'That didn’t go through. Nothing was changed.');
};

export default function SkipEmail({ id, subject }) {
  const [state, setState] = useState(''), [err, setErr] = useState(''), router = useRouter();
  const go = async action => {
    setErr(''); setState('busy');
    try { await send(action, id); setState(action === 'archive' ? 'skipped' : ''); if (action === 'restore') router.refresh(); }
    catch (e) { setErr(e.message); setState(action === 'archive' ? '' : 'skipped'); }
  };
  if (state === 'skipped') return <span className="mk-skip">Skipped. <button type="button" className="mk-link" onClick={() => go('restore')}>Undo</button>{err && <span className="sub" role="alert">{err}</span>}</span>;
  return (<>
    <button type="button" className="mk-link" disabled={state === 'busy'} onClick={() => go('archive')} aria-label={`Skip “${subject}”`} title="Take it off this list and the calendar. Kit isn’t changed; you can Undo.">Skip</button>
    {err && <span className="sub" role="alert">{err}</span>}
  </>);
}
