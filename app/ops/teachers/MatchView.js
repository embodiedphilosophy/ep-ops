import { loadCalendar } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { canEditEvents } from '@/lib/ops/nav';
import { teacherRows } from '@/lib/ops/teachers';
import { matchNames } from '@/lib/ops/teacherstatus';
import { personHref } from '@/lib/ops/peopledir';
import Shell, { opsUser } from '../Shell';

// Teachers › Match names (a one-time clean-up): teacher names were typed into Programming, and a session points at a teacher by email.
// This lists each typed name that has no email yet, the teacher it probably means, and the sessions it is on. Nothing is linked by guesswork:
// an exact name is shown as matched, anything else waits here for a person. Read only for now: add the email to the session in Programs.
export default async function MatchView() {
  const user = await opsUser(canEditEvents);
  const [cal, rows] = await Promise.all([loadCalendar().catch(() => []), teacherRows({ fresh: false }).catch(() => [])]);
  const all = matchNames(cal, rows.map(r => r.values), todayET());
  const linked = all.filter(x => x.matched), review = all.filter(x => !x.matched);
  return (
    <Shell user={user} current="teachers" eyebrow="Teacher Outreach · People" title="Match names to teachers"
      desc="Sessions that name a teacher but have no email for them yet. An exact name already matches; the rest need a person to look.">
      {review.length === 0 && <p className="ops-empty">Every teacher named on an upcoming session is already linked to an email.</p>}
      {review.length > 0 && (
        <section aria-label="Needs a look">
          <h2 className="late">Needs a look <span>{review.length}</span></h2>
          <ul className="ops-list">{review.map(x => (
            <li key={x.name}>
              <span><b>{x.name}</b> <span className="sub">{x.sessions.length} upcoming session{x.sessions.length === 1 ? '' : 's'}</span></span>
              <span className="sub">{x.candidates.length
                ? <>Could be {x.candidates.map((c, i) => <span key={c.email}>{i ? ', ' : ''}<a href={personHref(c.email)}>{c.name}</a> ({c.why})</span>)}</>
                : 'No one on the Teachers tab looks like this name. Invite them from Invitations, or add their profile.'}</span>
            </li>))}
          </ul>
        </section>)}
      {linked.length > 0 && (
        <section aria-label="Matched">
          <h2>Matched <span>{linked.length}</span></h2>
          <ul className="ops-list">{linked.map(x => (
            <li key={x.name}><span><b>{x.name}</b> <span className="sub">{x.sessions.length} upcoming session{x.sessions.length === 1 ? '' : 's'}</span></span>
              <span className="sub">Same name as <a href={personHref(x.matched.email)}>{x.matched.name}</a>. Add their email to the session to link it.</span></li>))}
          </ul>
        </section>)}
    </Shell>);
}
