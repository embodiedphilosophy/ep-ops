'use client';
import { useState, useEffect, useCallback } from 'react';

// Programs › Sessions: one row per session, with its teacher, its course host and (staff) whether its one-hour
// reminder email is in Kit. Missing ones can be made from here (lib/ops/reminders.js › setUpHour).
const WORD = {
  scheduled: ['ok', 'Scheduled'], sent: ['ok', 'Sent'], draft: ['soon', 'Draft in Kit'], missing: ['risk', 'Not set up'],
  blocked: ['risk', 'Can’t set up yet'], norule: ['none', 'No reminder rule'], past: ['none', 'Past'],
};
const at = iso => iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET' : '';

export default function SessionsTable({ rows, programHost = '', reminders = false }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const ids = rows.map(r => r.id).filter(Boolean);
  const load = useCallback(async (fresh = false) => {
    if (!reminders || !ids.length) return;
    const res = await fetch(`/api/ops/email/reminders?events=${ids.join(',')}${fresh ? '&fresh=1' : ''}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t check the reminder emails.');
    setData(j);
  }, [reminders, ids.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const st = id => data?.status?.[id];
  const missing = ids.filter(id => st(id)?.state === 'missing');
  const setUp = async list => {
    const drafts = list.some(id => !st(id)?.scheduleable);
    if (!confirm(`Make the one-hour reminder email in Kit for ${list.length === 1 ? 'this session' : `${list.length} sessions`}? ${drafts ? 'The reminder rule is set to make drafts, so they won’t send until someone schedules them in Kit.' : 'They’ll be scheduled to send an hour before each session.'}`)) return;
    setBusy(list.length === 1 ? list[0] : 'all'); setMsg('');
    const res = await fetch('/api/ops/email/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'setup-hour', ids: list, confirm: true }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy('');
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t set them up. Try again.');
    setMsg(`${j.made ? `Made ${j.made} in Kit.` : 'Nothing new to make.'}${j.skipped?.length ? ` Not made: ${j.skipped.join('; ')}` : ''}`);
    await load(true);
  };

  return (<>
    <div className="pg-scroll"><table className="pg-table pg-sessions">
      <thead><tr><th>#</th><th>Date</th><th>Session</th><th>Teacher</th><th>Course host</th>{reminders && <th>One-hour email</th>}</tr></thead>
      <tbody>{rows.map((r, i) => {
        const s = st(r.id), [cls, word] = WORD[s?.state] || ['none', data ? '—' : 'Checking…'];
        return (
          <tr key={r.id || i}>
            <td>{i + 1}</td><td className="pg-when">{r.when}</td><td><b>{r.title}</b></td>
            <td className="pg-fac">{r.teachers || <span className="none">No teacher yet</span>}</td>
            <td className="pg-fac">{r.host || <span className="none">{programHost ? '—' : 'No host yet'}</span>}</td>
            {reminders && <td className="pg-fac">
              <span className={`ops-status ${cls}`}>{word}</span>
              {s?.send_at && ['scheduled', 'sent', 'draft'].includes(s.state) && s.state !== 'draft' && <span className="sub"> {at(s.send_at)}</span>}
              {s?.kit_url && <> <a href={s.kit_url} target="_blank" rel="noopener">Open in Kit</a></>}
              {s?.state === 'missing' && data?.canSetUp && <> <button type="button" className="chip" disabled={!!busy} onClick={() => setUp([r.id])}>{busy === r.id ? 'Making…' : 'Set up'}</button></>}
              {s?.why && <span className="sub"> · {s.why}</span>}
              {s?.state === 'norule' && <span className="sub"> · <a href="/ops/settings?view=templates&s=reminders">Add one in Student reminders</a></span>}
            </td>}
          </tr>);
      })}</tbody></table></div>
    {reminders && (missing.length > 1 && data?.canSetUp || msg || data?.kitError) && (
      <div className="pg-hour-bar">
        {missing.length > 1 && data?.canSetUp && <button type="button" className="chip primary" disabled={!!busy} onClick={() => setUp(missing)}>{busy === 'all' ? 'Making…' : `Set up the ${missing.length} missing one-hour emails`}</button>}
        {(msg || data?.kitError) && <span className="hint">{msg || data.kitError}</span>}
      </div>)}
  </>);
}
