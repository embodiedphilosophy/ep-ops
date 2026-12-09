'use client';
import { useEffect, useState } from 'react';

// The one-hour email, approved by a person (Programs › Sessions › "Set up"). Starts from the reminder rule's wording, laid out
// like EP's hand-made reminders (lib/ops/hourtree.js): every part editable, with a preview of the email exactly as it will
// arrive; shows the session's start time (change it, or add it if it's missing: it's saved on the session) and the send time
// worked out from it (an hour before; change it if you need to).
// "Approve and schedule" makes the email in Kit already scheduled, so nobody has to go into Kit to check it
// (app/api/ops/email/reminders › hour-approve, lib/ops/reminders.js › approveHour). ids: one session, or several in turn.
const TZ = 'America/New_York';
// ET wall-clock ↔ the instant (works across daylight-saving changes)
const offsetMin = (date, hm) => { const g = new Date(`${date}T${hm}:00Z`), ny = new Date(g.toLocaleString('en-US', { timeZone: TZ })); return Math.round((g - ny) / 60000); };
const etIso = (date, hm) => (date && /^\d{1,2}:\d{2}$/.test(hm || '')) ? new Date(Date.parse(`${date}T${hm.padStart(5, '0')}:00Z`) + offsetMin(date, hm.padStart(5, '0')) * 60000).toISOString() : '';
const etParts = iso => { if (!iso) return { date: '', hm: '' }; const d = new Date(iso); return { date: d.toLocaleDateString('en-CA', { timeZone: TZ }), hm: d.toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }; };
// "10am ET" ↔ "10:00"
const toHm = t => { const m = String(t || '').toLowerCase().match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/); if (!m) return ''; let h = +m[1]; if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0; return `${String(h).padStart(2, '0')}:${m[2] || '00'}`; };
const toText = hm => { if (!hm) return ''; const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h >= 12 ? 'pm' : 'am'} ET`; };
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
// The parts of the email, in the order they appear (lib/ops/hourtree.js › DEFAULT_TEMPLATE)
const PARTS = [
  ['subject', 'Subject', 'line'], ['preview', 'Preview text (shown after the subject in the inbox)', 'line'],
  ['eyebrow', 'Small heading', 'line'], ['heading', 'Big heading', 'line'], ['greeting', 'Greeting', 'line'],
  ['intro', 'Opening paragraph', 'text'], ['button', 'Button', 'line'],
  ['checklist', '“Before we start” list (one item per line; leave empty for none)', 'text'],
  ['closing', 'After the button', 'text'], ['signoff', 'Sign-off', 'line'], ['name', 'Signed by', 'line'], ['title_line', 'Their title', 'line'],
  ['trouble', '“Trouble joining?” note (leave empty for none)', 'line'],
];

export default function HourDialog({ ids, onClose, onDone }) {
  const [i, setI] = useState(0);
  const [d, setD] = useState(null);       // the draft from the server
  const [f, setF] = useState(null);       // what's in the boxes
  const [sendTouched, setSendTouched] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState([]);   // lines saying what was scheduled
  const id = ids[i];

  useEffect(() => {
    let off = false;
    setD(null); setF(null); setErr(''); setSendTouched(false);
    (async () => {
      const res = await fetch('/api/ops/email/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'hour-draft', id }) }).catch(() => null);
      const j = await res?.json().catch(() => ({}));
      if (off) return;
      if (!res?.ok) { setErr(j?.error || 'Couldn’t open this email. Try again.'); setD({ id }); return; }
      const hm = toHm(j.time), send = etParts(j.send_at);
      setD(j); setF({ t: j.template, start: hm, send_date: send.date || j.date, send_hm: send.hm, save_wording: false });
    })();
    return () => { off = true; };
  }, [id]);
  // Esc closes
  useEffect(() => { const k = e => { if (e.key === 'Escape' && !busy) onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [busy, onClose]);

  const set = (k, v) => setF(x => {
    const n = { ...x, [k]: v };
    // a new start time moves the send time with it, unless someone has set the send time by hand
    if (k === 'start' && !sendTouched && d?.minutes_before && v) { const p = etParts(new Date(Date.parse(etIso(d.date, v)) - d.minutes_before * 60000).toISOString()); n.send_date = p.date; n.send_hm = p.hm; }
    return n;
  });
  const setPart = (k, v) => setF(x => ({ ...x, t: { ...x.t, [k]: v } }));
  const next = () => { if (i + 1 < ids.length) setI(i + 1); else onClose(); };
  // The preview: the real email, built on the server from what's in the boxes (a moment after typing stops)
  const [pv, setPv] = useState(null);
  useEffect(() => {
    if (!f || !d?.id) return;
    const h = setTimeout(async () => {
      const res = await fetch('/api/ops/email/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'hour-preview', id: d.id, template: f.t, time: toText(f.start), send_at: etIso(f.send_date, f.send_hm) }) }).catch(() => null);
      const j = await res?.json().catch(() => null);
      if (res?.ok && j) setPv(j);
    }, 450);
    return () => clearTimeout(h);
  }, [f, d?.id]);

  async function approve() {
    setBusy('approve'); setErr('');
    const res = await fetch('/api/ops/email/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
      action: 'hour-approve', id, template: f.t, time: toText(f.start), send_at: etIso(f.send_date, f.send_hm), save_wording: f.save_wording }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy('');
    if (!res?.ok) return setErr(j?.error || 'Couldn’t schedule it. Nothing was sent. Try again.');
    const p = etParts(j.send_at);
    const line = `${d.title}: scheduled in Kit for ${longDay(p.date)} at ${toText(p.hm)}${j.time_changed ? ' (session time saved)' : ''}.`;
    setDone(x => [...x, line]);
    onDone?.(line);
    next();
  }

  const sendIso = f ? etIso(f.send_date, f.send_hm) : '', startIso = f && d?.date ? etIso(d.date, f.start) : '';
  const warn = !f ? '' : !f.start ? 'Add the session’s start time.' : !sendIso ? 'Choose when the email goes out.'
    : Date.parse(sendIso) >= Date.parse(startIso) ? 'The email has to go out before the session starts.' : Date.parse(sendIso) < Date.now() + 5 * 60000 ? 'The send time has to be in the future.' : '';
  const gap = sendIso && startIso ? Math.round((Date.parse(startIso) - Date.parse(sendIso)) / 60000) : null;

  return (
    <div className="pg-zoom-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="pg-zoom-mail hd" role="dialog" aria-modal="true" aria-label="One-hour email" onSubmit={e => { e.preventDefault(); if (!warn) approve(); }}>
        <h2>One-hour email{ids.length > 1 ? ` · ${i + 1} of ${ids.length}` : ''}</h2>
        {!d ? <p className="pg-zoom-msg">Opening…</p> : !f ? <>
          <p className="pg-zoom-msg err" role="alert">{err}</p>
          <div className="pg-zoom-row pg-zoom-end"><button type="button" onClick={onClose}>Close</button>{ids.length > 1 && <button type="button" className="go" onClick={next}>Skip to the next</button>}</div>
        </> : <>
          <p className="pg-zoom-to"><b>{d.title}</b> · {longDay(d.date)}</p>
          <p className="pg-zoom-to"><b>To</b> {d.rule.audience} <span className="pg-zoom-msg">(rule “{d.rule.name}”)</span></p>
          <div className="hd-times">
            <label>Session starts (ET)<input type="time" value={f.start} onChange={e => set('start', e.target.value)} required aria-label="Session start time, Eastern" /></label>
            <label>Email goes out (ET)
              <span className="hd-pair">
                <input type="date" value={f.send_date} onChange={e => { setSendTouched(true); set('send_date', e.target.value); }} aria-label="Send date, Eastern" />
                <input type="time" value={f.send_hm} onChange={e => { setSendTouched(true); set('send_hm', e.target.value); }} aria-label="Send time, Eastern" />
              </span></label>
          </div>
          <span className="pg-zoom-msg">{!d.time ? 'The session had no start time: the one you set is saved on it. ' : f.start !== toHm(d.time) ? 'The new start time is saved on the session when you approve. ' : ''}{gap != null && gap > 0 ? `Goes out ${gap >= 60 && gap % 60 === 0 ? `${gap / 60} hour${gap === 60 ? '' : 's'}` : `${gap} minutes`} before the start.` : ''}</span>
          <div className="hd-cols">
            <div className="hd-parts">
              {PARTS.map(([k, label, kind]) => kind === 'text'
                ? <label key={k}>{label}<textarea rows={k === 'intro' ? 5 : 3} value={f.t[k] ?? ''} maxLength={3000} onChange={e => setPart(k, e.target.value)} /></label>
                : <label key={k}>{label}<input type="text" value={f.t[k] ?? ''} maxLength={400} onChange={e => setPart(k, e.target.value)} /></label>)}
              <span className="pg-zoom-msg">These fill themselves in: {'{title}'}, {'{kind}'}, {'{program}'}, {'{soon}'}, {'{Day’s}'}, {'{day}'}, {'{date}'}, {'{time}'}, {'{uk}'}, {'{end}'}, {'{end_uk}'}, {'{with}'}, {'{teachers}'}, {'{first name}'}. **Bold**, *italic* and [a link](https://…) work too. The button opens {d.zoom ? <a href={d.zoom} target="_blank" rel="noopener">the session’s Zoom link</a> : 'the Zoom link (none yet: add it under Links › Join)'}, and its meeting ID goes under it.</span>
            </div>
            <div className="hd-preview" aria-label="Preview">
              <p className="hd-inbox"><b>{pv?.subject || '…'}</b> <span>{pv?.preview_text || ''}</span></p>
              {pv?.html ? <iframe title="The email as it will arrive" srcDoc={`<!doctype html><html><body style="margin:0;background:#EFE8D3">${pv.html}</body></html>`} sandbox="" /> : <p className="pg-zoom-msg">Building the preview…</p>}
            </div>
          </div>
          <label className="hd-check"><input type="checkbox" checked={f.save_wording} onChange={e => set('save_wording', e.target.checked)} /> Use this wording for every session this rule covers</label>
          {(err || warn) && <span className="pg-zoom-msg err" role="alert">{err || warn}</span>}
          <div className="pg-zoom-row pg-zoom-end">
            <button type="button" disabled={!!busy} onClick={onClose}>Cancel</button>
            {ids.length > 1 && <button type="button" disabled={!!busy} onClick={next}>Skip this one</button>}
            <button type="submit" className="go" disabled={!!busy || !!warn || !d.zoom}>{busy ? 'Scheduling in Kit…' : 'Approve and schedule'}</button>
          </div>
        </>}
        {done.length > 0 && <ul className="hd-done">{done.map(x => <li key={x}>{x}</li>)}</ul>}
      </form>
    </div>);
}
