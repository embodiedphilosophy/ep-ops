'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Under each booking: start the Zoom meeting as host, copy the join link for the mentee, or cancel (Calendly emails the mentee the reason)
export default function OneToOneActions({ uuid, joinUrl, who }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false), [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [gone, setGone] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(joinUrl); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setErr('Couldn’t copy. The link is: ' + joinUrl); } };
  const cancel = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    const res = await fetch('/api/ops/one-to-ones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'cancel', uuid, reason }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setErr(j?.error || 'That didn’t go through'); return; }
    setGone(true); setTimeout(() => router.refresh(), 6000); // leave the note up for a moment before the booking drops off the list
  };
  if (gone) return <div className="ops-o2o-acts" role="status"><span>Cancelled. Calendly has emailed {who || 'the mentee'} with your note, and they can book another time.</span></div>;
  return (
    <div className="ops-o2o-acts">
      {joinUrl ? (<>
        <a className="btn" href={`/api/ops/one-to-ones?start=${encodeURIComponent(uuid)}`} target="_blank" rel="noopener">Start as host</a>
        <button type="button" className="chip" onClick={copy}>{copied ? 'Copied' : 'Copy join link'}</button>
      </>) : <span className="ops-muted">No Zoom link on this booking. Check the event type’s location in Calendly is Zoom.</span>}
      {!cancelling && <button type="button" className="chip" onClick={() => setCancelling(true)}>Cancel…</button>}
      {cancelling && (
        <form onSubmit={cancel} className="ops-o2o-cancel">
          <label htmlFor={`why-${uuid}`}>A line for {who || 'the mentee'}: Calendly emails it to them with the cancellation, and they can book another time.</label>
          <textarea id={`why-${uuid}`} rows={2} value={reason} onChange={e => setReason(e.target.value)} required />
          <div><button type="submit" className="btn" disabled={busy || !reason.trim()}>{busy ? 'Cancelling…' : 'Cancel this one-to-one'}</button> <button type="button" className="chip" onClick={() => { setCancelling(false); setErr(''); }}>Keep it</button></div>
        </form>
      )}
      {err && <p className="ops-note" role="alert">{err}</p>}
    </div>
  );
}
