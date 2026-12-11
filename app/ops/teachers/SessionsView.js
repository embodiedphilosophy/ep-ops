import { loadCalendar } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadInvites, signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { sessionsToFill } from '@/lib/ops/sessionsfill';
import Shell, { opsUser } from '../Shell';

// Teachers › Sessions to fill (I2): who is teaching what in the next 90 days, and what is still open, grouped by program. Read only; "Invite someone"
// opens the invitation form with that program already chosen. Updates itself as people reply, because it reads the same sessions and invitations
// as the Programs list.
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const first = v => (Array.isArray(v) ? v[0] : v) || '';

export default async function SessionsView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  const [cal, invites, profiles, signed] = await Promise.all([loadCalendar().catch(() => []), loadInvites().catch(() => []),
    teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]);
  const all = sessionsToFill(cal, { invites, profiles, signed, today });
  const pick = first(sp.program), onlyOpen = first(sp.open) === '1';
  const groups = all.groups.filter(g => !pick || g.name === pick).map(g => ({ ...g, rows: onlyOpen ? g.rows.filter(r => r.state === 'needs_teacher') : g.rows })).filter(g => g.rows.length);
  const href = o => { const p = new URLSearchParams({ view: 'sessions', ...(pick && { program: pick }), ...(onlyOpen && { open: '1' }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  const t = all.tiles;
  return (
    <Shell user={user} current="teachers" eyebrow="Teachers · sessions to fill" title="Who is teaching what, and what’s still open"
      desc="From the Master Schedule, the next 90 days. It updates itself as people reply.">
      <div className="ops-tiles" aria-label="Counts">
        <div className="ops-tile"><b>{t.confirmed}</b><span>Teacher confirmed</span></div>
        <div className="ops-tile"><b>{t.waiting}</b><span>Waiting on a reply</span></div>
        <div className="ops-tile"><b>{t.open}</b><span>Still open</span></div>
        <div className="ops-tile"><b>{t.soon}</b><span>Open within 30 days</span></div>
      </div>
      <nav className="ops-filters" aria-label="Programs">
        <a href={href({ program: '' })} aria-current={!pick ? 'page' : undefined}>All programs</a>
        {all.groups.map(g => <a key={g.name} href={href({ program: g.name })} aria-current={pick === g.name ? 'page' : undefined}>{g.name}</a>)}
        <a href={href({ open: onlyOpen ? '' : '1' })} aria-current={onlyOpen ? 'page' : undefined}>Only sessions without a confirmed teacher</a>
      </nav>
      {groups.length === 0 && <p className="ops-empty">Every session in the next 90 days has a teacher.</p>}
      {groups.map(g => (
        <section key={g.name} aria-label={g.name} className="sf-group">
          <h2>{g.name} <span>{g.filled} of {g.total} filled</span></h2>
          <ul className="ops-hours-req">{g.rows.map(r => (
            <li key={r.id}>
              <span><span className="sub">{day(r.date)}</span> {r.title}{r.soon && <span className="sub late"> · within 30 days</span>}</span>
              <span><span className={`ops-status ${r.cls}`}>{r.word}</span> <span className="sub">{r.note}</span>
                {editor && r.state === 'needs_teacher' && <> <a className="chip primary" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(r.offering)}`}>Invite someone</a></>}</span>
            </li>))}
          </ul>
        </section>))}
    </Shell>);
}
