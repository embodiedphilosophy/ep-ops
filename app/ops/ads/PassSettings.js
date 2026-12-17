'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Meditation Pass (lib/ops/adspass.js, /api/ops/ads-pass). Nothing here starts or stops an ad.
export default function PassSettings() {
  const [d, setD] = useState(null), [f, setF] = useState(null), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const take = j => { setD(j); setF({ target: j.target ? String(j.target) : '', max: j.max ? String(j.max) : '', min_spend: String(j.min_spend), template_ad: j.template_ad, adset: j.adset }); };
  useEffect(() => { fetch('/api/ops/ads-pass').then(r => r.json().then(j => (r.ok ? take(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.')); }, []);
  const save = async () => {
    setBusy(true); setErr(''); setOk('');
    try {
      const r = await fetch('/api/ops/ads-pass', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }), j = await r.json().catch(() => ({}));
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
      <section className="ads-panel" aria-label="Meditation Pass">
        <div className="ph"><h2>What should a Meditation Pass drop-in or trial cost?</h2>{d.at && <span className="sub">Saved by {d.by}</span>}</div>
        <p className="sub">Each morning a running Pass campaign on the Calendar is judged on its last 7 days: money spent divided by drop-ins ($9.99) plus free trials started. Over the most it should cost, Ops asks you whether to pause it; nothing is paused without your yes. Until both amounts are set it isn’t judged.</p>
        <label>Target cost for each (dollars)<input id="p-target" inputMode="decimal" value={f.target} onChange={set('target')} /></label>
        <label>The most it should cost (dollars)<input id="p-max" inputMode="decimal" value={f.max} onChange={set('max')} /></label>
        <label>Spend before judging (dollars)<input id="p-min" inputMode="decimal" value={f.min_spend} onChange={set('min_spend')} /></label>
        <p className="sub">Each week from Wednesday, Ops drafts “This Monday with [teacher]” for the coming Meditation Monday and asks you. Yes makes a paused copy of the template ad in the Pass ad set.{!d.live && ' Live changes are off, so for now nothing is made in Meta.'}</p>
        <label>Template ad (its number in Meta)<input id="p-template" value={f.template_ad} onChange={set('template_ad')} /></label>
        <label>Meditation Pass ad set (its number in Meta)<input id="p-adset" value={f.adset} onChange={set('adset')} /></label>
        <div className="rt-actions"><button type="button" className="chip primary" disabled={busy} onClick={save}>Save</button></div>
        {ok && <p className="sub" role="status">{ok}</p>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
