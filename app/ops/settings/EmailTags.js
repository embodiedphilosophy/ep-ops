'use client';
import { useEffect, useState } from 'react';

// Settings › Templates › Email link tags: one switch. Off (the starting state) changes nothing in any email. See lib/ops/emailtags.js.
const API = '/api/ops/launch-results';
export default function EmailTags() {
  const [s, setS] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { fetch(`${API}?setting=email_tags`).then(r => r.json().then(j => (r.ok ? setS(j) : setErr(j.error || 'Couldn’t read this setting')))).catch(() => setErr('Couldn’t read this setting')); }, []);
  const save = async on => {
    setBusy(true); setErr(''); setMsg(''); setS(x => ({ ...x, on }));   // the box moves at once; it goes back if the save fails
    try { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_email_tags', on }) }), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Couldn’t save that'); setMsg(on ? 'Switched on. Emails made or sent to Kit from now on carry the tags.' : 'Switched off. Emails go to Kit exactly as before.'); }
    catch (e) { setErr(e.message); setS(x => ({ ...x, on: !on })); } finally { setBusy(false); }
  };
  return (
    <section className="soc-panel" aria-label="Email link tags">
      <div className="ph"><h2>Tag email links so launch results can follow them</h2></div>
      <p>When this is on, each link to an Embodied Philosophy page in an email made in Ops for a launch carries a small tag saying which launch and which email it came from. Launch results can then show what each email brought in. Links to other sites (a Zoom link, say) are never touched, and a link that already has a tag keeps it.</p>
      <p className="sub">It only affects emails made or updated in Ops <b>after</b> you switch it on. Emails already in Kit stay as they are. Nothing is sent by switching this on.</p>
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
      {!s ? (err ? null : <p className="ops-empty">Reading…</p>) : (
        <label className="em-sw"><input type="checkbox" checked={s.on} disabled={busy || !s.canEdit} onChange={e => save(e.target.checked)} /> Tag email links so launch results can follow them {s.canEdit ? '' : '(only people who edit email can change this)'}</label>)}
    </section>);
}
