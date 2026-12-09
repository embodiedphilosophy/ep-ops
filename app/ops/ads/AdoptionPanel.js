'use client';
import { useEffect, useState } from 'react';

// Ads › Autonomy › "Campaigns under Ops' rules": every campaign in the Meta account, whether Ops' rules look after it (Not adopted | Recommend only | On), what they would do today in words, and its campaign tag (sales and lead campaigns: real sales or real quiz leads are matched by it).
// Directors change it; the Ads role sees it. lib/ops/adsadopt.js, lib/ops/adsadoptview.js, API /api/ops/ads-adoption.
const API = '/api/ops/ads-adoption';
const MODES = [['none', 'Not adopted'], ['recommend', 'Recommend only'], ['on', 'On']];
const money = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const ret = w => (!w || !w.ret ? '—' : w.ret.type === 'roas' ? `${w.ret.value.toFixed(2)}×` : w.ret.value == null ? 'No leads' : `${money(w.ret.value)} a lead`);
const metaRet = r => (r.d7?.ret ? ret(r.d7) : '—');
const at = iso => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '');
const post = async body => { const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'That didn’t work. Nothing was changed. Try again in a moment.'); return j; };
const FILTERS = [['all', 'All', () => true], ['adopted', 'Under Ops’ rules', r => r.mode !== 'none'], ['none', 'Not adopted', r => r.mode === 'none']];

function Rule({ r, canEdit, run }) {
  const rule = r.rule, cpl = r.metric === 'cpl', [v, setV] = useState({ raise_threshold: rule.raise_threshold, off_threshold: rule.off_threshold, off_min_spend: rule.off_min_spend_cents / 100, raise_pct: rule.raise_pct, raise_every_hours: rule.raise_every_hours });
  const f = (k, label, help) => <label key={k}><span>{label}</span><input type="number" step="any" inputMode="decimal" value={v[k]} disabled={!canEdit} aria-label={`${label} (${r.name})`} onChange={e => setV(x => ({ ...x, [k]: e.target.value }))} />{help && <small>{help}</small>}</label>;
  return (
    <details className="ads-adopt-rule"><summary>Rule numbers</summary>
      <div className="ads-limits">
        {f('raise_threshold', cpl ? 'Raise at (dollars a lead, or less)' : 'Raise at (return, or more)', 'The usual start is 1.5')}
        {f('off_threshold', cpl ? 'Turn off above (dollars a lead)' : 'Turn off below (return)', 'The usual start is 1.2 (sales) or 2.5 (sign-ups)')}
        {f('off_min_spend', 'Not before it has spent (dollars)')}
        {f('raise_pct', 'Raise by (%)')}{f('raise_every_hours', 'At most every (hours)', 'The usual start is 48')}
        {canEdit && <button className="soc-btn small" type="button" onClick={() => run(async () => { const j = await post({ action: 'saveRule', id: r.id, values: v }); return j.changed.length ? 'Rule numbers saved.' : 'Nothing was different.'; })}>Save rule numbers</button>}
      </div>
      <p className="sub">There is no spending ceiling. A raise never goes above what the step’s daily limit allows (Autonomy, above).</p>
    </details>);
}

function Card({ r, canEdit, run, busy }) {
  const [tag, setTag] = useState(r.tag);
  useEffect(() => setTag(r.tag), [r.tag]);
  const choose = m => {
    if (m === r.mode) return;
    if (m === 'on' && !confirm(`Turn “${r.name}” On?\n\nOps will then change its ad sets in Meta itself: turn off ad sets that are not converting, and raise the budget of ad sets that are winning, using the rule numbers shown here. This only happens while the step is On and all three locks above are open. You can switch it back at any time, and every change has a Reverse button.`)) return;
    if (m === 'none' && !confirm(`Stop Ops looking after “${r.name}”?\n\nIts rule numbers and history are kept. Nothing in Meta is changed.`)) return;
    run(async () => { await post({ action: 'setMode', id: r.id, mode: m, confirm: m === 'on' }); return `“${r.name}” is now ${MODES.find(x => x[0] === m)[1]}.`; });
  };
  return (
    <li className="ads-adopt-card" data-id={r.id} data-mode={r.mode}>
      <div className="ph"><b>{r.name}</b><span className={`ads-pill ${r.status === 'active' ? 'good' : 'calm'}`}>{r.status_word}</span></div>
      <p className="sub">{r.goal_word}. Last 7 days: {r.d7 ? money(r.d7.spend_cents) : '—'} spent, return as Meta counts it {metaRet(r)}.{r.adjusted ? ` ${r.adjusted.text}` : ''}</p>
      {r.mode !== 'none' && r.visits && <p className="sub"><b>From click to page:</b> {r.visits.join(' ')}</p>}
      {r.mode !== 'none' && r.would && <p className="ads-adopt-would"><b>Today:</b> {r.would.text}.{r.mode === 'recommend' ? ' (Written down only: this campaign is in Recommend only.)' : ''}</p>}
      {r.adoptable ? (
        canEdit ? <div className="ads-seg" role="group" aria-label={`Mode of ${r.name}`}>{MODES.map(([m, l]) => <button key={m} type="button" aria-pressed={r.mode === m} disabled={busy} onClick={() => choose(m)}>{l}</button>)}</div>
          : <p><b>{r.mode_word}.</b> <span className="sub">Only directors can change this.</span></p>
      ) : <p className="sub"><span className="ads-pill calm">Can’t be adopted</span> {r.why_not}</p>}
      {r.mode !== 'none' && <>
        <p className="sub">{r.mode_word}{r.by ? `, set by ${r.by}, ${at(r.at)}` : ''}.{r.sync ? (r.sync.ok ? ` Last read from Meta ${at(r.sync.at)} (${r.sync.sets} ad set${r.sync.sets === 1 ? '' : 's'}).` : ` Ops couldn’t read it from Meta at the last try: ${r.sync.error}`) : ' Not read from Meta yet: the hourly job reads it within the hour.'}</p>
        {(r.goal === 'Purchase' || r.goal === 'Lead') && (
          <form className="ads-adopt-tag" onSubmit={e => { e.preventDefault(); if (canEdit) run(async () => { const j = await post({ action: 'saveTag', id: r.id, tag }); return j.changed ? (j.tag ? `Campaign tag saved.${j.shared ? ' Another campaign uses the same tag, so its sales can’t be told apart yet.' : ''}` : 'Campaign tag removed.') : 'Nothing was different.'; }); }}>
            <label><span>Campaign tag (the utm_campaign on its ad links; optional)</span>
              <input type="text" value={tag} disabled={!canEdit} maxLength={80} placeholder="for example cyber-week-2026" autoComplete="off" aria-label={`Campaign tag (${r.name})`} onChange={e => setTag(e.target.value)} /></label>
            {canEdit && <button className="soc-btn small" type="submit" disabled={busy}>Save tag</button>}
            <small>{r.tag ? (r.tag_shared ? `Another campaign uses this tag, so real ${r.goal === 'Lead' ? 'leads' : 'sales'} can’t be matched to this one.` : r.goal === 'Lead' ? 'Finished quizzes with this tag adjust its cost per lead, as for campaigns built in Ops.' : 'Real sales with this tag adjust its return, as for campaigns built in Ops.') : 'With no tag the page says “Meta’s number only”: ad sets can still be turned off on Meta’s number, but budgets are never raised.'}</small>
          </form>)}
        <Rule r={r} canEdit={canEdit} run={run} />
        {r.history.length > 0 && <details><summary>History</summary><ul className="ads-notes">{r.history.map((h, i) => <li key={i}>{at(h.at)}: {h.by} changed “{h.what}” from {h.from} to {h.to}.</li>)}</ul></details>}
      </>}
    </li>);
}

export default function Adoption({ canEdit, onChanged }) {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [f, setF] = useState('all');
  const load = () => fetch(API).then(r => r.json().then(j => r.ok ? (setD(j), setErr('')) : setErr(j.error || 'Couldn’t read the campaigns just now.'))).catch(() => setErr('Couldn’t read the campaigns just now.'));
  useEffect(() => { load(); }, []);
  const run = async fn => { setBusy(true); setErr(''); setMsg(''); try { setMsg(await fn()); await load(); onChanged && onChanged(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const adoptAll = () => {
    if (!confirm(`Adopt every running campaign in Recommend only?\n\nOps will start reading ${d.summary.adoptable_running} running campaign${d.summary.adoptable_running === 1 ? '' : 's'} made outside Ops and write down what its rules would do. Nothing in Meta is changed. Campaigns about visits or being seen (no sale or sign-up to judge) are left out. You can change each one afterwards.`)) return;
    run(async () => { const j = await post({ action: 'adoptAll', confirm: true }); return `${j.adopted.length} campaign${j.adopted.length === 1 ? '' : 's'} adopted in Recommend only.${j.skipped.length ? ` ${j.skipped.length} left out (Ops has no automatic rules for them).` : ''}`; });
  };
  const head = <div className="ph"><div><h2 id="campaigns-under-ops">Campaigns under Ops’ rules</h2><p className="sub">Campaigns made in Meta (Cyber Week and the like) can be looked after by the same rules as the ones built here. Each is <b>Not adopted</b>, <b>Recommend only</b> (Ops reads it and writes down what it would do; Meta is never changed) or <b>On</b> (Ops changes its ad sets itself, when the step above is On and the three locks are open). Adopting starts at Recommend only. Ops never changes copy, audiences or pictures.</p></div></div>;
  if (err && !d) return <section className="ads-panel" aria-label="Campaigns under Ops’ rules">{head}<p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel" aria-label="Campaigns under Ops’ rules">{head}<p className="ops-empty">Reading your campaigns…</p></section>;
  if (d.db === false) return <section className="ads-panel" aria-label="Campaigns under Ops’ rules">{head}<p className="ads-mode bad" role="alert">The dashboard’s database can’t be used right now, so adoption can’t be shown or changed. While it is out, Ops changes nothing by itself.</p></section>;
  const rows = d.rows.filter((FILTERS.find(x => x[0] === f) || FILTERS[0])[2]);
  return (
    <section className="ads-panel ads-adopt" aria-label="Campaigns under Ops’ rules">
      {head}
      {msg && <p className="hint" role="status">{msg}</p>}{err && <p className="hint err" role="alert">{err}</p>}
      {d.state === 'not_connected' && <p className="ads-mode warn" role="status"><b>Meta isn’t connected yet.</b> {d.message.replace(/^Meta isn’t connected yet:\s*/, '')}</p>}
      {d.state === 'error' && !d.rows.length && <p className="ads-mode bad" role="alert"><b>Meta couldn’t be read just now.</b> {d.message}</p>}
      {(d.notes || []).map(n => <p key={n} className="ads-mode warn" role="status">{n}</p>)}
      {d.summary && d.rows.length > 0 && <>
        <p className="sub" role="status">{d.summary.campaigns} campaign{d.summary.campaigns === 1 ? '' : 's'} in your account: {d.summary.on} On, {d.summary.recommend} Recommend only, {d.summary.none} not adopted.</p>
        <ul className="ads-adopt-scopes">{d.scopes.map(s => <li key={s.id} className="sub"><b>{s.title}</b> acts on: {s.word.toLowerCase()}.</li>)}</ul>
        {canEdit && d.summary.adoptable_running > 0 && <div><button className="soc-btn" type="button" disabled={busy} onClick={adoptAll}>Adopt all {d.summary.adoptable_running} running campaign{d.summary.adoptable_running === 1 ? '' : 's'} in Recommend only</button></div>}
        <div className="ads-seg" role="group" aria-label="Show">{FILTERS.map(([k, l, fn]) => <button key={k} type="button" aria-pressed={f === k} onClick={() => setF(k)}>{l} <span className="n">{d.rows.filter(fn).length}</span></button>)}</div>
        {!rows.length ? <p className="ops-empty">Nothing in this list.</p> : <ul className="ads-adopt-list">{rows.map(r => <Card key={r.id} r={r} canEdit={canEdit} run={run} busy={busy} />)}</ul>}
      </>}
      {d.state === 'ok' && !d.rows.length && <p className="ops-empty">No campaigns in this ad account yet.</p>}
    </section>);
}
