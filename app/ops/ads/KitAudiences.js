'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Kit audiences (lib/ops/adskitsync.js, /api/ops/ads-kit-audiences). Only counts are ever shown: no names, no emails.
const WORD = { 'would-send': 'would send', sent: 'sent', 'dry-run': 'dry run', held: 'held', skipped: 'skipped', error: 'problem' };
export default function KitAudiences() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [res, setRes] = useState(null);
  const load = () => fetch('/api/ops/ads-kit-audiences').then(r => r.json().then(j => (r.ok ? (setD(j), setErr('')) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.'));
  useEffect(() => { load(); }, []);
  const go = async action => {
    if (action === 'approve' && !confirm('Approve the first real sync?\n\nFrom now on, each day the people in these Kit tags and segments are sent to Meta as audiences (as scrambled email addresses Meta can match, never as names). Only do this after looking at the dry run. Meta itself still changes only when live changes are switched on.')) return;
    setBusy(action); setErr(''); if (action === 'check' || action === 'sync') setRes(null);
    try {
      const r = await fetch('/api/ops/ads-kit-audiences', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error || 'That didn’t go through. Nothing was sent to Meta.');
      else if (j.result) { setRes(j.result); await load(); } else setD(j);
    } catch { setErr('That didn’t go through. Nothing was sent to Meta.'); }
    setBusy('');
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  if (d.db === false) return <section className="ads-panel"><p className="ads-mode warn" role="status"><b>The Ads database can’t be reached.</b> {d.dbReason}</p></section>;
  const approved = !!d.approved_at;
  return (
    <div className="ads">
      <section className="ads-panel" aria-label="Kit audiences">
        <div className="ph"><h2>Send Kit lists to Meta each day?</h2></div>
        <p className="sub">Each row below is a Kit tag, segment or the whole list. Every day the people in it are sent to Meta as a customer-list audience (as scrambled email addresses, never names) and the audience is replaced, so people who leave Kit leave the audience. “All members” is the one Meta can keep out of new ad sets (Settings › Members). An audience that would shrink by more than half in a day is held, not replaced.</p>
        <p className="ads-mode" role="status"><b>{approved ? 'Approved.' : 'Not approved yet.'}</b> {approved ? `${d.approved_by} approved the first real sync. ${d.live ? 'Live changes are on, so Meta is really updated each day.' : 'Live changes are off, so for now nothing reaches Meta.'}` : 'Until a director approves, Ops only reads Kit and counts people. Nothing is sent to Meta.'} {!d.kit && ' Kit isn’t connected.'}{!d.meta && ' Meta isn’t connected.'}</p>
        <div className="rt-actions">
          <button type="button" className="chip" disabled={!!busy} onClick={() => go('check')}>Check now (dry run)</button>
          <button type="button" className={`chip${d.on ? '' : ' primary'}`} disabled={!!busy || d.on} onClick={() => go('on')}>Switch the daily sync on</button>
          <button type="button" className="chip" disabled={!!busy || !d.on} onClick={() => go('off')}>Switch it off</button>
          {d.can_approve && !approved && <button type="button" className="chip primary" disabled={!!busy} onClick={() => go('approve')}>Approve the first real sync</button>}
          {d.can_approve && approved && <button type="button" className="chip" disabled={!!busy} onClick={() => go('sync')}>Sync now</button>}
          {d.can_approve && approved && <button type="button" className="chip" disabled={!!busy} onClick={() => go('unapprove')}>Withdraw approval</button>}
        </div>
        <p className="sub"><b>The daily sync is {d.on ? 'on' : 'off'}.</b> {!d.can_approve && 'Directors approve the first real sync.'}</p>
        {busy === 'check' && <p className="sub" role="status">Reading Kit…</p>}
        {res && <div role="status"><p className="sub"><b>{res.error || (approved ? 'Result' : 'Dry run: nothing was sent')}</b></p>
          <ul className="ops-ads-list">{(res.results || []).map(r => <li key={r.row}><b>{r.audience}</b><span>{WORD[r.action] || r.action}{r.count != null ? `, ${r.count} people` : ''}</span>{r.why && <small>{r.why}</small>}</li>)}</ul></div>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
