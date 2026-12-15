'use client';
import { useCallback, useEffect, useState } from 'react';

const API = '/api/ops/student-emails';
const day = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
const when = iso => iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }) : '';
const post = async body => {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({})) || {};
  if (!res?.ok) throw new Error(j.error || 'That didn’t work. Try again.');
  return j;
};

// What a program's students get, set up in Program Design (lib/ops/studentemails.js): the welcome email (drafted from EP's template,
// editable, sent once it's turned on) and a reminder an hour before every session, scheduled in Kit on its own. Anything that couldn't be
// set up is listed first, in red, with why.
export default function StudentEmails({ series }) {
  const [d, setD] = useState(null), [f, setF] = useState(null), [html, setHtml] = useState(''), [show, setShow] = useState(false);
  const [busy, setBusy] = useState(''), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const load = useCallback(async () => {
    const res = await fetch(`${API}?series=${encodeURIComponent(series)}`, { cache: 'no-store' }).catch(() => null), j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setErr(j.error || 'Couldn’t read the student emails.'); return; }
    setD(j); setHtml(j.html || ''); setF(j.row ? { subject: j.row.subject, preview: j.row.preview, body: j.row.body } : null);
  }, [series]);
  useEffect(() => { load(); }, [load]);
  const act = async (action, extra = {}) => {
    setBusy(action); setErr(''); setMsg('');
    try {
      const j = await post({ action, series, ...extra });
      if (j.html !== undefined) setHtml(j.html);
      if (j.row) { setD(x => ({ ...x, row: j.row })); if (action !== 'save') setF({ subject: j.row.subject, preview: j.row.preview, body: j.row.body }); }
      setMsg(j.message || 'Done.');
      if (action === 'setup') await load();
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  if (!d) return err ? <p className="hint err" role="alert">{err}</p> : <p className="ops-empty">Reading the student emails…</p>;
  const r = d.row, edit = d.canEdit;
  if (!r) return (
    <div className="se-box">
      <p className="ops-empty">This program’s student emails aren’t set up yet. Setting them up names its Kit “Enrolled” tag, drafts the welcome email and schedules a reminder an hour before every session.</p>
      {edit && <button className="soc-btn" disabled={!!busy} onClick={() => act('setup')}>{busy ? 'Setting up…' : 'Set up student emails'}</button>}
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
    </div>);
  const changed = f && (f.subject !== r.subject || f.preview !== r.preview || f.body !== r.body);
  const on = r.state === 'on';
  return (
    <div className="se-box">
      {r.problems.length > 0 && (
        <div className="se-problems" role="alert">
          <b>{r.problems.length === 1 ? 'One thing couldn’t be set up' : `${r.problems.length} things couldn’t be set up`}</b>
          <ul>{r.problems.map((p, i) => <li key={i}>{p.id ? <span className="mono">{day(p.date)} · {p.title}: </span> : null}{p.why}{p.kit_url ? <> <a href={p.kit_url} target="_blank" rel="noreferrer">Open in Kit</a></> : null}</li>)}</ul>
          <span className="sub">The daily check tries again each morning; once the cause is fixed, “Set up again” does it now.</span>
        </div>)}

      <h3>Reminders</h3>
      <p className="sub">Every session gets an email an hour before it starts, with its Zoom link, scheduled in Kit as soon as the session is on the Master Schedule. Each session’s status is in its row under Sessions.{r.last_run ? ` Last checked ${when(r.last_run)}.` : ''}</p>

      <h3>Welcome email <span className={`se-state ${on ? 'on' : ''}`}>{on ? `On since ${when(r.on_at)}` : 'Draft · not sent to anyone yet'}</span></h3>
      <p className="sub">{on ? `Students get it within 15 minutes of being tagged “${r.tag}” in Kit.${r.welcomed ? ` ${r.welcomed} welcomed so far.` : ''}` : `Drafted from EP’s welcome template with this program’s details. Read it, change anything, then turn it on: from then on, everyone tagged “${r.tag}” gets it.`}
        {!r.tag_made && ` The tag isn’t made in Kit yet.`}{r.sequence_url && <> <a href={r.sequence_url} target="_blank" rel="noreferrer">Open in Kit</a></>}</p>
      {f && <div className="se-form">
        <label>Subject<input value={f.subject} disabled={!edit} onChange={e => setF({ ...f, subject: e.target.value })} /></label>
        <label>Preview line<input value={f.preview} disabled={!edit} onChange={e => setF({ ...f, preview: e.target.value })} /></label>
        <label>The letter<textarea rows={11} value={f.body} disabled={!edit} onChange={e => setF({ ...f, body: e.target.value })} /></label>
        <span className="sub">A blank line starts a new paragraph. **Two stars** make words bold. {'{first name}'} becomes each student’s first name.</span>
        {edit && <div className="pg-hour-bar">
          <button className="soc-btn" disabled={!changed || !!busy} onClick={() => act('save', { ...f, before: { subject: r.subject, preview: r.preview, body: r.body } })}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button className="soc-btn small" disabled={!!busy} onClick={async () => { if (!show && changed) { try { setHtml((await post({ action: 'preview', series, ...f })).html); } catch (e) { setErr(e.message); } } setShow(!show); }}>{show ? 'Hide the preview' : 'Preview'}</button>
          {!on && <button className="soc-btn" disabled={changed || !!busy} title={changed ? 'Save your changes first' : ''}
            onClick={() => confirm(`Turn on the welcome email for ${r.program}?\n\nEveryone tagged “${r.tag}” from now on gets it.`) && act('on')}>{busy === 'on' ? 'Turning on…' : 'Turn it on'}</button>}
          <button className="soc-btn small" disabled={!!busy} onClick={() => act('setup')}>{busy === 'setup' ? 'Setting up…' : 'Set up again'}</button>
        </div>}
      </div>}
      {show && html && <iframe className="se-preview" title="Welcome email preview" srcDoc={html} sandbox="" />}
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
    </div>);
}

// The top of Program Design: programs still to come whose student emails aren't all set, worst first
export function StudentEmailIssues() {
  const [issues, setIssues] = useState(null);
  useEffect(() => { fetch(API, { cache: 'no-store' }).then(r => r.json()).then(j => setIssues(j.issues || [])).catch(() => setIssues([])); }, []);
  if (!issues?.length) return null;
  const broken = issues.filter(x => x.problems.length), drafts = issues.filter(x => !x.problems.length);
  return (
    <section className="se-issues" aria-label="Student emails">
      {broken.length > 0 && <div className="se-problems" role="alert">
        <b>Student emails couldn’t be set up for {broken.length === 1 ? 'one program' : `${broken.length} programs`}</b>
        <ul>{broken.map(x => <li key={x.series}><a href={x.href}>{x.program}</a> <span className="sub">(starts {day(x.first)})</span>: {x.problems[0].why}{x.problems.length > 1 ? ` And ${x.problems.length - 1} more.` : ''}</li>)}</ul>
      </div>}
      {drafts.length > 0 && <p className="sub">Welcome email still a draft: {drafts.map((x, i) => <span key={x.series}>{i ? ', ' : ''}<a href={x.href}>{x.program}</a></span>)}. Read it and turn it on before students enrol.</p>}
    </section>);
}
