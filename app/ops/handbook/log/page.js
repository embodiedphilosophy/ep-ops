import Shell, { opsUser } from '../../Shell';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';
import { loadLog } from '@/lib/ops/leavelog';
import { KINDS, AREAS, briefing, money, mayClose, mayEdit } from '@/lib/ops/leavemath';
import { getAway } from '@/lib/ops/away';
import { loadFixes } from '@/lib/ops/fixes';
import { fixSummary } from '@/lib/ops/fixmath';
import { todayET } from '@/lib/events';
import LeaveLog from './LeaveLog';
import CopyButton from './CopyButton';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Leave log — Embodied Philosophy', robots: { index: false, follow: false } };

const day = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
const qs = (sp, o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries({ ...sp, ...o })) if (v) p.set(k, v); const s = p.toString(); return `/ops/handbook/log${s ? `?${s}` : ''}`; };
const one = v => (Array.isArray(v) ? v[0] : v) || '';

// The leave log (everyone on the team adds; the interim lead and directors edit) and Jake's return briefing
export default async function LeaveLogPage({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp0 = await searchParams, sp = { tab: one(sp0.tab), kind: one(sp0.kind), area: one(sp0.area), status: one(sp0.status) };
  const lead = isDirectorOrGM(user), today = todayET(), who = { lead, name: user.name };
  const [all, away] = await Promise.all([loadLog(), getAway(today)]);
  const tab = sp.tab === 'briefing' && lead ? 'briefing' : 'log';
  const status = sp.status === 'Done' || sp.status === 'all' ? sp.status : 'Open';
  const shown = all.filter(e => (!KINDS.includes(sp.kind) || e.kind === sp.kind) && (!AREAS.includes(sp.area) || e.area === sp.area) && (status === 'all' || e.status === status))
    .sort((a, b) => String(b.when).localeCompare(String(a.when))).map(e => ({ ...e, cost: lead ? e.cost : 0, can: { close: mayClose(e, who), edit: mayEdit(e, who) } }));
  const b = tab === 'briefing' ? briefing(all, today) : null;
  // Errors & Fixes since the leave began (or everything, with no start date set) join the briefing
  const fx = b ? fixSummary((await loadFixes()).filter(f => !away.from || String(f.reported_at).slice(0, 10) >= away.from)) : null;
  if (b) b.text = `${b.text}\n\n${fx.text}`;
  const chip = (label, o, on) => <a key={label} className={`chip${on ? ' on' : ''}`} href={qs(sp, o)} aria-current={on ? 'true' : undefined}>{label}</a>;

  return (
    <Shell user={user} current="handbook" title="Leave log" desc={away.on ? `${away.who.split(' ')[0]} is away. Anything the team decides, runs into, or is saving for ${away.who.split(' ')[0]} goes here.` : 'Decisions made, problems met, and things saved for Jake while he is away.'}>
      <p className="ops-meta"><a href="/ops/handbook">← Handbook</a></p>
      {lead && <div className="ll-tabs"><a className={`chip${tab === 'log' ? ' on' : ''}`} href="/ops/handbook/log">The log</a><a className={`chip${tab === 'briefing' ? ' on' : ''}`} href="/ops/handbook/log?tab=briefing">Return briefing</a></div>}
      {tab === 'log' ? (<>
        <div className="ll-filters">
          {chip('Open', { status: '' }, status === 'Open')}{chip('Done', { status: 'Done' }, status === 'Done')}{chip('All', { status: 'all' }, status === 'all')}
          <span className="sep" />
          {chip('Everything', { kind: '' }, !KINDS.includes(sp.kind))}{KINDS.map(k => chip(k === 'Decision' ? 'Decisions' : k === 'Issue' ? 'Issues' : k, { kind: k }, sp.kind === k))}
        </div>
        <LeaveLog entries={shown} lead={lead} me={user.name} today={today} />
      </>) : (
        <div className="ll-brief">
          <p className="ops-meta">{all.length ? `${all.length} entries in the log.` : 'Nothing has been logged yet.'} <CopyButton text={b.text} /></p>
          <h2 className="hb-h">Decisions made</h2>
          {b.decisions.length ? b.decisions.map(g => <div key={g.area}><h3>{g.area}</h3><ul>{g.items.map(e => <li key={e.id}><b>{e.what}</b>{e.detail && <> — {e.detail}</>} <small>{[e.who, day(e.when)].filter(Boolean).join(' · ')}</small></li>)}</ul></div>) : <p className="ops-empty">No decisions recorded.</p>}
          <h2 className="hb-h">Open issues{b.solved ? <small> ({b.solved} already solved)</small> : ''}</h2>
          {b.issues.length ? <ul>{b.issues.map(e => <li key={e.id}><b>{e.what}</b>{e.detail && <> — {e.detail}</>} <small>{[e.area, e.who, day(e.when)].filter(Boolean).join(' · ')}</small></li>)}</ul> : <p className="ops-empty">No open issues.</p>}
          <h2 className="hb-h">Waiting for you</h2>
          {b.waiting.length ? <ul>{b.waiting.map(e => <li key={e.id}><b>{e.what}</b>{e.detail && <> — {e.detail}</>} <small>{[e.area, e.who, day(e.when), e.days ? `${e.days} ${e.days === 1 ? 'day' : 'days'} waiting` : ''].filter(Boolean).join(' · ')}</small></li>)}</ul> : <p className="ops-empty">Nothing is waiting for you.</p>}
          <h2 className="hb-h">Errors & Fixes</h2>
          <p>{fx.total ? `${fx.total} reported, ${fx.fixed.length} fixed, ${fx.open.length} still open, ${fx.jake.length} waiting for you.` : 'Nothing was reported.'} <a href="/ops/fixes?show=all">See them all</a></p>
          {fx.jake.length + fx.open.length > 0 && <ul>{[...fx.jake, ...fx.open].map(f => <li key={f.id}><a href={`/ops/fixes/${f.id}`}><b>{f.title}</b></a> <small>{[f.status, f.reported_by, day(String(f.reported_at).slice(0, 10))].filter(Boolean).join(' · ')}</small></li>)}</ul>}
          <h2 className="hb-h">Money spent: {money(b.total)}</h2>
          {b.spent.length > 0 && <ul>{b.spent.map(e => <li key={e.id}>{e.what} <small>{[day(e.when), money(e.cost)].filter(Boolean).join(' · ')}</small></li>)}</ul>}
          <details className="hb-toc"><summary>The same, as plain text</summary><textarea id="ll-text" readOnly rows={14} defaultValue={b.text} style={{ width: '100%', boxSizing: 'border-box' }} /></details>
        </div>)}
    </Shell>);
}
