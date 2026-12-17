'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Members (lib/ops/adsexclude.js, /api/ops/ads-members). Off by default.
export default function MembersSettings() {
  const [d, setD] = useState(null), [f, setF] = useState(null), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const take = j => { setD(j); setF({ on: j.on, audience_id: j.audience_id }); };
  useEffect(() => { fetch('/api/ops/ads-members').then(r => r.json().then(j => (r.ok ? take(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.')); }, []);
  const save = async () => {
    setBusy(true); setErr(''); setOk('');
    try {
      const r = await fetch('/api/ops/ads-members', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(f) }), j = await r.json().catch(() => ({}));
      if (r.ok) { take(j); setOk('Saved.'); } else setErr(j.error || 'That didn’t save. Nothing was changed.');
    } catch { setErr('That didn’t save. Nothing was changed.'); }
    setBusy(false);
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  if (d.db === false) return <section className="ads-panel"><p className="ads-mode warn" role="status"><b>The Ads database can’t be reached.</b> {d.dbReason}</p></section>;
  return (
    <div className="ads">
      <section className="ads-panel" aria-label="Members">
        <div className="ph"><h2>Keep members out of new ad sets?</h2>{d.at && <span className="sub">Saved by {d.by}</span>}</div>
        <p className="sub">Every ad set Ops makes from now on (Send to Meta, “add an ad set” on Live, and the Wisdom School drafts) excludes your members audience, so people who already belong aren’t shown ads. Ad sets that already exist aren’t changed.{!d.live && ' Live changes are off, so for now nothing is sent to Meta.'}</p>
        <label className="chk"><input type="checkbox" checked={f.on} onChange={e => setF({ ...f, on: e.target.checked })} /> Exclude members</label>
        <label>Members audience (its number in Meta)<input id="m-audience" value={f.audience_id} onChange={e => setF({ ...f, audience_id: e.target.value })} /></label>
        <div className="rt-actions"><button type="button" className="chip primary" disabled={busy} onClick={save}>Save</button></div>
        {ok && <p className="sub" role="status">{ok}</p>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
