'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const label = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const ZONES = ['Europe/London', 'Europe/Dublin', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles'];

// A mentor's open times (Ops → One-to-ones). Mentees can book only what is opened here: it is written to the mentor's Calendly booking
// page as "Custom hours". The booking window's days are listed first; any other day in the mentor's dates can be added.
export default function HoursEditor({ mentor, initial, win, today, forOther = false }) {
  const router = useRouter();
  const first = [mentor.from, today].filter(Boolean).sort().pop(), last = mentor.to || '';
  const inRange = d => d >= first && (!last || d <= last);
  const winDays = [];
  if (win) for (let d = win.from; d <= win.to; d = addDays(d, 1)) if (inRange(d)) winDays.push(d);
  const [days, setDays] = useState(() => {
    const o = {};
    for (const d of winDays) o[d] = (initial?.days?.[d] || []).map(i => ({ ...i }));
    for (const [d, iv] of Object.entries(initial?.days || {})) if (d >= today && iv.length) o[d] = iv.map(i => ({ ...i }));
    return o;
  });
  const [tz, setTz] = useState(initial?.timezone || 'Europe/London');
  const [extra, setExtra] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const zones = [...new Set([tz, ...ZONES])];
  const set = (d, f) => { setDays(o => ({ ...o, [d]: f(o[d] || []) })); setMsg(''); };
  const save = async () => {
    setBusy(true); setErr(''); setMsg('');
    const res = await fetch('/api/ops/one-to-ones', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'hours', mentor: forOther ? mentor.email : undefined, timezone: tz, days }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) { setErr(j?.error || 'That didn’t go through'); return; }
    const open = Object.values(days).some(iv => iv.length);
    setMsg(open ? 'Saved. Mentees can book these times now, and Circle shows booking as open.' : 'Saved. No times are open, so mentees can’t book yet.');
    router.refresh();
  };
  const list = Object.keys(days).sort();
  return (
    <div className="ops-hours">
      {initial?.weekly && <p className="ops-note">This booking page still has weekly hours from Calendly. Saving here switches them off, so only the times below can be booked.</p>}
      <label className="ops-hours-tz">Times are in <select value={tz} onChange={e => { setTz(e.target.value); setMsg(''); }}>{zones.map(z => <option key={z} value={z}>{z.replace('_', ' ')}</option>)}</select></label>
      {list.length === 0 && <p className="ops-empty">No days yet. Add a day below.</p>}
      <ul className="ops-hours-days">
        {list.map(d => (
          <li key={d}>
            <span className="d">{label(d)}{win && d >= win.from && d <= win.to ? '' : ' · extra day'}</span>
            <div className="iv">
              {days[d].length === 0 && <span className="closed">Closed</span>}
              {days[d].map((i, k) => (
                <span key={k} className="one">
                  <input type="time" aria-label={`${label(d)} from`} value={i.from} onChange={e => set(d, iv => iv.map((x, n) => n === k ? { ...x, from: e.target.value } : x))} />
                  <span>to</span>
                  <input type="time" aria-label={`${label(d)} to`} value={i.to} onChange={e => set(d, iv => iv.map((x, n) => n === k ? { ...x, to: e.target.value } : x))} />
                  <button type="button" className="chip" aria-label={`Remove these hours on ${label(d)}`} onClick={() => set(d, iv => iv.filter((_, n) => n !== k))}>×</button>
                </span>
              ))}
              <button type="button" className="chip" onClick={() => set(d, iv => [...iv, iv.length ? { from: iv[iv.length - 1].to, to: '' } : { from: '18:00', to: '21:00' }])}>+ Add hours</button>
            </div>
          </li>
        ))}
      </ul>
      <div className="ops-hours-add">
        <label>Add another day <input type="date" value={extra} min={first} max={last || undefined} onChange={e => setExtra(e.target.value)} /></label>
        <button type="button" className="chip" disabled={!extra || !inRange(extra) || days[extra]} onClick={() => { set(extra, () => [{ from: '18:00', to: '21:00' }]); setExtra(''); }}>Add</button>
      </div>
      <div className="ops-hours-save"><button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save times'}</button>{msg && <span role="status">{msg}</span>}</div>
      {err && <p className="ops-note" role="alert">{err}</p>}
    </div>
  );
}
