'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import FacultyPicker from './FacultyPicker';
import { useHourEmails, HourEmail, HourBar } from './SessionsTable';

// One session edited in place (Programs › Wisdom School's monthly lectures and quarterly workshops, Special Events, single
// sessions): its title and description for the website, who teaches and hosts, the date and start time, and its one-hour email
// (the Zoom link sits above it, in the outline's Join row). Saves through /api/ops/event (the same checks, conflict check, Change Log, reminder emails following the
// teachers); a new date moves its open tasks with it.
const FIELDS = [['Public Title', 'Title'], ['Summary', 'Description'], ['Teachers & Hosts', 'Faculty'], ['Course Host', 'Course host'], ['Time', 'Starts (ET)']];

export default function SessionEditor({ id, date, faculty = [], reminders = false, title = '' }) {
  const router = useRouter();
  const [orig, setOrig] = useState(null), [v, setV] = useState(null), [day, setDay] = useState(date || '');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const hour = useHourEmails([id], reminders);
  const load = async () => {
    const res = await fetch(`/api/ops/event?id=${encodeURIComponent(id)}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setErr(j?.error || 'Couldn’t load this session.');
    const o = Object.fromEntries(FIELDS.map(([k]) => [k, String(j.values?.[k] ?? '')]));
    setOrig(o); setV(o);
  };
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !v) return <p className="hint">{err}</p>;
  if (!v) return <p className="hint">Loading…</p>;
  const changed = FIELDS.map(([k]) => k).filter(k => v[k].trim() !== orig[k].trim());
  const moved = day && day !== date;
  const set = k => e => setV(x => ({ ...x, [k]: e?.target ? e.target.value : e }));

  async function save() {
    setBusy(true); setErr(''); setMsg('');
    const lines = [];
    try {
      if (changed.length) {
        const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, changes: Object.fromEntries(changed.map(k => [k, v[k].trim()])), before: Object.fromEntries(changed.map(k => [k, orig[k]])) }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(Object.values(j.errors || {})[0] || j.error || 'Couldn’t save.');
        lines.push(j.message || 'Saved.');
      }
      if (moved) {
        const res = await fetch('/api/ops/event', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'move', id, date: day }) });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j.error || 'Couldn’t move it.');
        lines.push(j.message || `Moved to ${day}.`);
      }
      setMsg(lines.join(' ') || 'Saved.'); await load(); router.refresh();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  }

  return (
    <div className="ol-session">
      <div className="ol-grid">
        <label className="wide">Title (on the website)<input value={v['Public Title']} onChange={set('Public Title')} disabled={busy} maxLength={160} placeholder={title ? `Now shown as “${title}”` : 'The title people see'} /></label>
        <label className="wide">Description<textarea rows={3} value={v.Summary} onChange={set('Summary')} disabled={busy} /></label>
        <label className="wide">Faculty<FacultyPicker label="Faculty" names={faculty} value={v['Teachers & Hosts']} onChange={set('Teachers & Hosts')} disabled={busy} /></label>
        <label>Course host<input value={v['Course Host']} onChange={set('Course Host')} disabled={busy} placeholder="If someone else hosts" /></label>
        <label>Date<input type="date" value={day} onChange={e => setDay(e.target.value)} disabled={busy} /></label>
        <label>Starts (ET)<input value={v.Time} onChange={set('Time')} disabled={busy} placeholder="e.g. 7pm ET" /></label>
      </div>
      {reminders && <p className="hint pg-hour">One-hour email: <HourEmail h={hour} id={id} /></p>}
      <HourBar h={hour} />
      <div className="bar">
        <button type="button" className="chip primary" disabled={busy || (!changed.length && !moved)} onClick={save}>{busy ? 'Saving…' : changed.length || moved ? 'Save' : 'No changes'}</button>
        {(changed.length > 0 || moved) && <button type="button" className="chip" disabled={busy} onClick={() => { setV(orig); setDay(date); }}>Undo</button>}
        {(err || msg) && <span className="hint" role="status">{err || msg}</span>}
      </div>
    </div>);
}
