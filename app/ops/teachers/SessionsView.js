import { loadCalendar } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadInvites, signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { sessionsToFill } from '@/lib/ops/sessionsfill';
import Shell, { opsUser } from '../Shell';

// Teachers › Gaps (was Sessions to fill): who is teaching what in the next 90 days, and what is still open, grouped by program. The only place
// these numbers are worked out: the Programs list's teacher line reads the same sessionsToFill() and links here. Read only; "Invite someone"
// opens the invitation form with that program already chosen. Updates itself as people reply, because it reads the same sessions and invitations
// as the Programs list. Laid out as in the Teachers design (program cards with a header, a filled bar, and one row per session).
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const COLOR = { MM: '#B98A3E', LRL: '#2E3F86', WSML: '#20302A', WSQ: '#5B3E78', CHIT: '#8A4B2E' };
const colorOf = c => COLOR[c] || '#A5432A';
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

export default async function SessionsView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  const [cal, invites, profiles, signed] = await Promise.all([loadCalendar().catch(() => []), loadInvites().catch(() => []),
    teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]);
  const all = sessionsToFill(cal, { invites, profiles, signed, today });
  const pick = first(sp.program), onlyOpen = first(sp.open) === '1';
  const groups = all.groups.filter(g => !pick || g.name === pick).map(g => ({ ...g, rows: onlyOpen ? g.rows.filter(r => r.state === 'needs_teacher') : g.rows })).filter(g => g.rows.length);
  const href = o => { const p = new URLSearchParams({ view: 'sessions', ...(pick && { program: pick }), ...(onlyOpen && { open: '1' }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  const t = all.tiles, nextOpen = all.groups.flatMap(g => g.rows).find(r => r.state === 'needs_teacher');
  const end = all.groups.flatMap(g => g.rows).reduce((m, r) => (r.date > m ? r.date : m), today);
  return (
    <Shell user={user} current="teachers" eyebrow="Teacher Outreach" title="Gaps"
      desc={`Which sessions still need a teacher, from the Master Schedule for the next 90 days (${day(today)} – ${day(end)}). Updates itself as people reply.`}
      head={editor && nextOpen ? <a className="sf-btn primary" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(nextOpen.offering)}`}>Invite for the next open session</a> : null}>
      <div className="sf">
        <div className="sf-tiles five" aria-label="Counts">
          <a className="sf-tile hot" href={href({ open: '1' })}><b>{t.soon}</b><span>Open within 30 days</span><i>start with these</i></a>
          <a className="sf-tile" href={href({ open: '1' })}><b>{t.open}</b><span>Still open</span><i>no one asked, declined or draft</i></a>
          <a className="sf-tile" href="/ops/teachers?view=invitations&folder=waiting"><b>{t.waiting}</b><span>Waiting on a reply</span><i>invited, no answer yet</i></a>
          <div className="sf-tile"><b>{t.byHand}</b><span>Added by hand</span><i>named in Programs, never invited here</i></div>
          <div className="sf-tile"><b>{t.confirmed}</b><span>Teacher confirmed</span><i>said yes or signed</i></div>
        </div>
        <nav className="sf-chips" aria-label="Programs">
          <a href={href({ program: '' })} aria-current={!pick ? 'page' : undefined}>All programs</a>
          {all.groups.map(g => <a key={g.name} href={href({ program: g.name })} aria-current={pick === g.name ? 'page' : undefined}>{g.name}</a>)}
        </nav>
        <label className="sf-only"><input type="checkbox" defaultChecked={onlyOpen} disabled />
          <a href={href({ open: onlyOpen ? '' : '1' })}>Only sessions without a confirmed teacher</a></label>
        {groups.length === 0 && <p className="ops-empty">Every session in the next 90 days has a teacher.</p>}
        {groups.map(g => {
          const open = g.rows.filter(r => r.state === 'needs_teacher'), n = open.length;
          return (
            <section key={g.name} className="sf-card" aria-label={g.name}>
              <h2><span className="sf-code" style={{ background: colorOf(g.code) }}>{g.code}</span><em>{g.name}</em>
                <small>{g.filled} of {g.total} filled</small><span className="sf-bar" aria-hidden="true"><i style={{ width: `${(100 * g.filled) / g.total}%` }} /></span></h2>
              <ul>{g.rows.map(r => (
                <li key={r.id}>
                  <span className="sf-date">{day(r.date)}</span>
                  <span className="sf-title">{r.title}{r.soon && <small> · within 30 days</small>}</span>
                  <span className="sf-state"><span className={`sf-pill ${r.state}`}>{r.word}</span> <span className="sf-note">{r.note}</span></span>
                  <span className="sf-act">{editor && (r.state === 'needs_teacher'
                    ? <a className="sf-btn primary" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(r.offering)}`}>Invite someone</a>
                    : r.state === 'invited_waiting' ? <a className="sf-btn" href="/ops/teachers?view=invitations&folder=waiting">Open conversation</a>
                    : r.state === 'added_by_hand' ? <a className="sf-btn" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(r.offering)}`}>Invite formally</a> : null)}</span>
                </li>))}
              </ul>
              {n > 0 && <p className="sf-foot">{n} session{n === 1 ? '' : 's'} open{open[0].date >= today ? ` and the first is in ${days(today, open[0].date)} days` : ''}.</p>}
            </section>);
        })}
      </div>
    </Shell>);
}
