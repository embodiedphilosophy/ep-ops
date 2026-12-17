'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Pay-what-you-can plan (lib/ops/adsproposals.js, /api/ops/ads-pwyc-plan): Automatic or Ask first.
const at = iso => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '');

export default function PwycPlanSettings() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { fetch('/api/ops/ads-pwyc-plan').then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.')); }, []);
  const save = async auto => {
    if (auto && !confirm('Let Ops change the pay-what-you-can plan by itself?\n\nOn a course’s 8th morning, if it is failing Ops pauses it and moves every later course a week earlier; if it is doing well Ops runs it a week longer and moves every later course a week later. The ads, the schedule and the course pages’ dates all change, and you get an email with an Undo.')) return;
    setBusy(true); setErr('');
    try {
      const r = await fetch('/api/ops/ads-pwyc-plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ auto }) }), j = await r.json().catch(() => ({}));
      if (r.ok) setD(j); else setErr(j.error || 'That didn’t save. Nothing was changed.');
    } catch { setErr('That didn’t save. Nothing was changed.'); }
    setBusy(false);
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  return (
    <div className="ads">
      <section className="ads-panel" aria-label="Pay-what-you-can plan">
        <div className="ph"><h2>Should the pay-what-you-can plan change by itself?</h2>{d.at && <span className="sub">Set by {d.by} · {at(d.at)}</span>}</div>
        <p className="sub">Each pay-what-you-can course is judged once, on its 8th morning, on its last 7 days. <b>Failing</b> (every ad set paused, or under 1.2× after $75 spent): it is paused and every later course moves a week earlier. <b>Doing well</b> (1.5× or more after $75, with at least 3 sales): it runs a week longer and every later course moves a week later. Anything in between runs its two weeks as planned.</p>
        {!d.read && <p className="ads-mode warn" role="status"><b>The Ads database can’t be reached,</b> so for now every change waits for a yes.</p>}
        <p className="ads-mode" role="status"><b>{d.auto ? 'Automatic.' : 'Ask first.'}</b> {d.auto ? `Ops makes the change, emails you and Rebecka, and shows it on Ad Campaigns with an Undo for 14 days.${d.live ? '' : ' Live changes are off, so Meta itself isn’t changed; the schedule and the course pages are.'}` : 'Ops proposes the change on Ad Campaigns and in Today, and nothing moves until someone presses yes.'}</p>
        <div className="rt-actions">
          <button type="button" className={`chip${d.auto ? ' primary' : ''}`} disabled={!d.can_edit || busy || d.auto} onClick={() => save(true)}>Automatic</button>
          <button type="button" className={`chip${d.auto ? '' : ' primary'}`} disabled={!d.can_edit || busy || !d.auto} onClick={() => save(false)}>Ask first</button>
        </div>
        {!d.can_edit && <p className="sub">Directors change this; the Ads role can read it.</p>}
        {err && <p className="hint err" role="alert">{err}</p>}
      </section>
    </div>
  );
}
