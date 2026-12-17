'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { launchesOf, daysBefore, ADS_MIN_DAYS } from '@/lib/ops/launchdates';

const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
// Program Details › Dates: the start date, and the launch dates worked out from it (newsletter 2 months before, ads and emails 3 weeks before,
// at least 2 weeks). Either launch date can be moved by hand. Saved in Ops only; the sheet is not changed.
export default function ContainerDates({ series, saved = {}, updated = '', editable }) {
  const router = useRouter();
  const [f, setF] = useState({ start_date: saved.start_date || '', launch_newsletter: saved.launch_newsletter || '', launch_ads: saved.launch_ads || '' });
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [dirty, setDirty] = useState(false);
  const l = launchesOf(f);
  const set = (k, v) => { setF({ ...f, [k]: v }); setDirty(true); setMsg(''); };
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'launch-date', series, ...f, before: updated }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setMsg('Saved'); setDirty(false); router.refresh(); } else setMsg((await res?.json().catch(() => ({})))?.error || 'Couldn’t save that.');
  };
  const Launch = ({ k, label, value, def, why }) => (
    <div className="cd-launch"><span><b>{label}</b> <small>{why}</small></span>
      <input type="date" className="pf-in" aria-label={label} value={value} disabled={!editable} onChange={e => set(k, e.target.value)} />
      <small>{day(value)} · {daysBefore(value, l.start)} days before{value !== def ? <> · moved by hand {editable && <button type="button" className="pf-add" onClick={() => set(k, '')}>Back to {day(def)}</button>}</> : ''}</small></div>);
  return (
    <div className="cd">
      <label className="cd-start" htmlFor="pc-start"><b>Start date</b> <small>(when it begins)</small>
        <input id="pc-start" type="date" className="pf-in" value={f.start_date} disabled={!editable} onChange={e => set('start_date', e.target.value)} /></label>
      {l.start ? <>
        <p className="pc-note">The launch dates follow from the start date.</p>
        <Launch k="launch_newsletter" label="Weekly Scaffolding newsletter" why="from 2 months before" value={l.newsletter} def={l.newsletterDefault} />
        <Launch k="launch_ads" label="Ads and emails" why={`from 3 weeks before, at least ${ADS_MIN_DAYS} days`} value={l.ads} def={l.adsDefault} />
        {l.ads > l.latestAds && <p className="pk-msg" role="alert">Ads and emails need to start by {day(l.latestAds)}.</p>}
      </> : <p className="pc-note">Choose the start date, and the launch dates follow from it.</p>}
      {editable && <div className="cd-acts"><button type="button" className="ph-sbtn" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>{msg && <span role="status">{msg}</span>}</div>}
    </div>);
}
