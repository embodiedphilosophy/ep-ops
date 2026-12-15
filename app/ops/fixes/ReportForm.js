'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// "Report a problem": what isn't working, what's needed, where, and how urgent. Saving makes the fixer's task and opens the report.
export default function ReportForm({ systems, urgencies, open: startOpen = false }) {
  const router = useRouter();
  const blank = { title: '', description: '', needed: '', system: 'website', urgency: 'week', page_url: '', screenshot: '' };
  const [open, setOpen] = useState(startOpen), [f, setF] = useState(blank), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const go = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await fetch('/api/ops/fixes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'report', fix: f }) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) return setMsg(j.error || 'That didn’t send. Try again shortly.');
    router.push(`/ops/fixes/${j.id}?sent=1`);
  };
  if (!open) return <p><button className="chip primary" onClick={() => setOpen(true)}>+ Report a problem</button></p>;
  return (
    <form className="ops-form ll-form fx-form" onSubmit={go}>
      <h2 className="hb-h">Report a problem</h2>
      <label>What isn’t working, in a line<input value={f.title} onChange={set('title')} maxLength={160} required placeholder="e.g. Replay from Saturday’s Open Session isn’t in Circle" /></label>
      <label>What did you see? What were you trying to do?<textarea rows={4} value={f.description} onChange={set('description')} required
        placeholder="What happened, when, and for whom. Paste any error message exactly." /></label>
      <label>What’s needed, if you know<textarea rows={2} value={f.needed} onChange={set('needed')} placeholder="e.g. The replay posted in the Sādhana School space, and the two students who asked told it’s up" /></label>
      <div className="row">
        <label>Where is it?<select value={f.system} onChange={set('system')}>{systems.map(s => <option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
        <label>How urgent?<select value={f.urgency} onChange={set('urgency')}>{urgencies.map(u => <option key={u.key} value={u.key}>{u.label}</option>)}</select></label>
      </div>
      <div className="row">
        <label>The page’s address, if there is one<input type="url" value={f.page_url} onChange={set('page_url')} placeholder="https://…" /></label>
        <label>A screenshot link, if you have one<input type="url" value={f.screenshot} onChange={set('screenshot')} placeholder="A Drive or Dropbox link" /></label>
      </div>
      {f.urgency === 'blocked' && <p className="hint fx-warn">If students can’t pay, pause any ads and emails pointing at it now (the Handbook’s break-fix playbook), then send this.</p>}
      <div className="bar"><button className="chip primary" disabled={busy}>{busy ? 'Sending…' : 'Send to be fixed'}</button>
        <button type="button" className="chip" onClick={() => { setOpen(false); setF(blank); }}>Cancel</button>{msg && <span className="hint" role="alert">{msg}</span>}</div>
    </form>);
}
