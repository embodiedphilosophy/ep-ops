'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Wisdom drafts (lib/ops/adsdrafts.js, /api/ops/ads-wisdom). Off by default. A draft is a paused copy; nothing here starts an ad.
export default function WisdomSettings() {
  const [d, setD] = useState(null), [f, setF] = useState(null), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const take = j => { setD(j); setF({ on: j.on, lead_days: String(j.lead_days), skip: j.skip, template: j.template, retarget_template: j.retarget_template }); };
  useEffect(() => { fetch('/api/ops/ads-wisdom').then(r => r.json().then(j => (r.ok ? take(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.')); }, []);
  const save = async () => {
    setBusy(true); setErr(''); setOk('');
    try {
      const r = await fetch('/api/ops/ads-wisdom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }), j = await r.json().catch(() => ({}));
      if (r.ok) { take(j); setOk('Saved.'); } else setErr(j.error || 'That didn’t save. Nothing was changed.');
    } catch { setErr('That didn’t save. Nothing was changed.'); }
    setBusy(false);
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  if (d.db === false) return <section className="ads-panel"><p className="ads-mode warn" role="status"><b>The Ads database can’t be reached.</b> {d.dbReason}</p></section>;
  const set = k => e => setF({ ...f, [k]: e.target.value });
  return (
    <div className="ads">
      <section className="ads-panel" aria-label="Wisdom School drafts">
        <div className="ph"><h2>Draft the Wisdom School campaigns ahead?</h2>{d.at && <span className="sub">Saved by {d.by}</span>}</div>
        <p className="sub">Each monthly lecture gets a campaign that runs the two weeks before it, and a 7-day retargeting campaign for people who bought the drop-in. Each morning, once a lecture is within the lead time below, Ops makes a <b>paused</b> copy of your template campaign in Meta and puts a “planned” row on the Calendar. You check the ads, then set it to “built”. Nothing here starts an ad.{!d.live && ' Live changes are off, so for now only the Calendar rows are made.'}</p>
        <label className="chk"><input type="checkbox" checked={f.on} onChange={e => setF({ ...f, on: e.target.checked })} /> Make drafts automatically</label>
        <label>Days before a campaign starts to make its draft<input id="w-lead" inputMode="numeric" value={f.lead_days} onChange={set('lead_days')} /></label>
        <label>Template campaign for the lecture (its number in Meta)<input id="w-template" value={f.template} onChange={set('template')} /></label>
        <label>Template campaign for retargeting<input id="w-retarget" value={f.retarget_template} onChange={set('retarget_template')} /></label>
        <label>Lectures to skip (dates like 2027-03-16, separated by spaces)<input id="w-skip" value={f.skip} onChange={set('skip')} /></label>
        <div className="rt-actions"><button type="button" className="chip primary" disabled={busy} onClick={save}>Save</button></div>
        {ok && <p className="sub" role="status">{ok}</p>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
