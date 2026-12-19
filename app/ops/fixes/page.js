import Shell, { opsUser } from '../Shell';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';
import { loadFixes } from '@/lib/ops/fixes';
import { SYSTEMS, URGENCIES, systemOf, urgencyOf, isOpenFix, pill, sheetUrl, holdsFixerRole } from '@/lib/ops/fixmath';
import { loadTeam } from '@/lib/calendar';
import { FEEDBACK } from '@/lib/ops/store';
import { getAway } from '@/lib/ops/away';
import { todayET } from '@/lib/events';
import ReportForm from './ReportForm';
import SheetSync from './SheetSync';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tech Issues — Embodied Philosophy', robots: { index: false, follow: false } };

const one = v => (Array.isArray(v) ? v[0] : v) || '';
const day = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' }); };
const SHOW = { open: ['Open', f => isOpenFix(f)], jake: ['Needs Jake', f => f.status === 'Needs Jake'], done: ['Fixed', f => f.status === 'Fixed' || f.status === 'Not needed'], all: ['All', () => true] };

// Errors & Fixes: report what isn't working (everyone on the team), and the list of what's been reported and where each one stands
export default async function FixesPage({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = await searchParams, show = SHOW[one(sp.show)] ? one(sp.show) : 'open', mine = one(sp.mine) === '1', lead = isDirectorOrGM(user);
  const [all, away, team] = await Promise.all([loadFixes(), getAway(todayET()), loadTeam().catch(() => [])]);
  // Names the person new reports go to: the Tech Issues role holder, else whoever covers while Jake is away (fixmath.js fixerFor)
  const holder = team.find(holdsFixerRole)?.name || (away.on && away.covering) || '';
  const fixer = holder ? holder.split(' ')[0] : 'the team';
  const shown = all.filter(SHOW[show][1]).filter(f => !mine || f.reported_by === user.name)
    .sort((a, b) => (show === 'open' ? (a.urgency === 'blocked') === (b.urgency === 'blocked') ? 0 : a.urgency === 'blocked' ? -1 : 1 : 0));
  const q = o => { const p = new URLSearchParams(); const v = { show, mine: mine ? '1' : '', ...o }; for (const [k, x] of Object.entries(v)) if (x && !(k === 'show' && x === 'open')) p.set(k, x); const s = p.toString(); return `/ops/fixes${s ? `?${s}` : ''}`; };
  const count = k => all.filter(SHOW[k][1]).length;

  return (
    <Shell user={user} current="fixes" title="Tech Issues" eyebrow="Support"
      desc={`Something not working, or something that didn’t go through? Report it here. It goes straight onto ${fixer === 'the team' ? 'the fixer’s' : `${fixer}’s`} task list, with everything needed to fix it with Claude.`}>
      <ReportForm systems={SYSTEMS.map(s => ({ key: s.key, label: s.label }))} urgencies={URGENCIES.map(u => ({ key: u.key, label: u.label }))} open={one(sp.new) === '1'} />
      <SheetSync href={sheetUrl(FEEDBACK())} lead={lead} />
      <div className="ll-filters fx-filters">
        {Object.entries(SHOW).map(([k, [label]]) => <a key={k} className={`chip${show === k ? ' on' : ''}`} href={q({ show: k })} aria-current={show === k ? 'true' : undefined}>{label}{k !== 'all' && count(k) ? ` (${count(k)})` : ''}</a>)}
        <span className="sep" />
        <a className={`chip${mine ? ' on' : ''}`} href={q({ mine: mine ? '' : '1' })}>{mine ? 'Everyone’s' : 'Just mine'}</a>
      </div>
      {shown.length === 0 ? <p className="ops-empty">{show === 'open' ? 'Nothing is waiting to be fixed.' : 'Nothing here.'}</p> : (
        <ul className="ll-list fx-list">{shown.map(f => (
          <li key={f.id} className={f.urgency === 'blocked' && isOpenFix(f) ? 'urgent' : ''}>
            <a className="t" href={`/ops/fixes/${f.id}`}>
              <span className={pill(f.status)}>{f.status}</span> <b>{f.title}</b>
              {f.urgency === 'blocked' && isOpenFix(f) && <span className="fx-pill wait"> Students blocked</span>}
              <small>{[systemOf(f.system).label.split(' (')[0], `reported by ${f.reported_by || 'someone'} ${day(f.reported_at)}`, isOpenFix(f) && lead ? `with ${f.fixer}` : '', isOpenFix(f) ? urgencyOf(f.urgency).label : ''].filter(Boolean).join(' · ')}</small>
            </a>
          </li>))}</ul>)}
    </Shell>);
}
