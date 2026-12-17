'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Auto-start (lib/ops/adsautostart.js, /api/ops/ads-autostart): one switch. Off by default.
const at = iso => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '');

export default function AutostartSettings() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { fetch('/api/ops/ads-autostart').then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.')); }, []);
  const save = async on => {
    if (on && !confirm('Start planned campaigns by themselves?\n\nOn a campaign’s start day, if it is paused in Meta and passes every check (landing page live, checkout open, pixel active, inside your ceilings), Ops turns it on and emails you with a Stop link. Anything that fails a check stays paused and you are told why.')) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/ops/ads-autostart', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) }), j = await r.json().catch(() => ({}));
      if (r.ok) setD(j); else setErr(j.error || 'That didn’t save. Nothing was changed.');
    } catch { setErr('That didn’t save. Nothing was changed.'); }
    setBusy(false);
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  if (d.db === false) return <section className="ads-panel"><p className="ads-mode warn" role="status"><b>The Ads database can’t be reached.</b> {d.dbReason}</p></section>;
  return (
    <div className="ads">
      <section className="ads-panel" aria-label="Auto-start">
        <div className="ph"><h2>Start planned campaigns by themselves?</h2>{d.at && <span className="sub">Set by {d.by} · {at(d.at)}</span>}</div>
        <p className="sub">Each morning at about 8:30, a campaign on the Calendar whose start day has come, and that is paused in Meta, is started when its landing page is live, its checkout is inside its pay-what-you-can window, the pixel saw a visit in the last 24 hours, and starting it keeps you inside your daily and monthly ceilings. Otherwise it stays paused and you are emailed the reason. Every start has a Stop link.</p>
        <p className="ads-mode" role="status"><b>{d.on ? 'On' : 'Off'}.</b> {d.on ? (d.live ? 'Campaigns that pass are really started in Meta.' : 'Live changes are off, so Ops only records what it would have started; Meta isn’t changed.') : 'Nothing starts by itself. The morning email still says which campaigns would have, and which are held.'}{!d.ceilings && ' Your daily and monthly ceilings aren’t both set (Settings › Safety net), so every campaign is held until they are.'}</p>
        <div className="rt-actions">
          <button type="button" className={`chip${d.on ? '' : ' primary'}`} disabled={!d.can_edit || busy || d.on} onClick={() => save(true)}>Switch on</button>
          <button type="button" className={`chip${d.on ? ' primary' : ''}`} disabled={!d.can_edit || busy || !d.on} onClick={() => save(false)}>Switch off</button>
        </div>
        {!d.can_edit && <p className="sub">Directors switch this; the Ads role can read it.</p>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
