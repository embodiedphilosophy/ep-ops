import { redirect } from 'next/navigation';
import { listTasks } from '@/lib/ops/taskstore';
import { loadCalendar } from '@/lib/calendar';
import { meetingsFor, loadTeam, dedupe, needsOwner, needsYouFor, groupByEvent, addDays, ESCALATE_DAYS } from '@/lib/ops/tasks';
import { eventOptions, staffNames } from '@/lib/ops/pickers';
import AddTask from './AddTask';
import AddMeeting from './AddMeeting';
import { withOrigins } from '@/lib/ops/taskoriginread';
import { waitingOnYou, kindsLine } from '@/lib/ops/waiting';
import { overnightLog } from '@/lib/ops/overnight';
import { todayET } from '@/lib/events';
import { onboardingState } from '@/lib/teach';
import { upcomingSocial } from '@/lib/social';
import { getNote } from '@/lib/ops/note';
import { oneToOnes } from '@/lib/ops/onetoones';
import { isStaff, isTeacher, canEditSite, canApproveSocial, canSupport, isDirectorOrGM, canEditEvents, canEditEmail } from '@/lib/ops/nav';
import { getAway, thisWeeksDuties } from '@/lib/ops/away';
import { AwayBanner, Duties } from './today/Away';
import Health from './today/Health';
import Replays from './today/Replays';
import PlanWeek from './today/PlanWeek';
import { Suspense } from 'react';
import { zendeskConfigured, listQueue } from '@/lib/ops/support';
import { readinessRows, atRisk } from '@/lib/ops/readiness';
import Shell, { opsUser } from './Shell';
import TaskList from './TaskList';
import Note from './Note';
import { TaskPop } from './programs/CalendarInfo';
import { flagOf } from './SocialGrid';
import { TABS as SUPPORT_TABS, onePerPerson, ago } from './helpdesk/SupportView';
import Board from './today/Board';
import ProgramsIndex from './programs/Index';
import { getHealth } from '@/lib/ops/health';
import Waiting from './today/Waiting';
import Overnight from './today/Overnight';

const dayLong = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).replace(',', '');
const shortDate = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const weekday = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
const plain = n => String(n || '').replace(/ — .+\(\d{4}-\d{2}-\d{2}\)$/, '').replace(/^\[[^\]]+\]\s*/, '');
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// Good morning / afternoon / evening, by the dashboard's clock (New York)
const greeting = () => { const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/New_York' })); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
// A slow neighbour (Zendesk) never holds the page up
const within = (p, ms = 4000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('too slow')), ms))]);

export const dynamic = 'force-dynamic';

// Today (EP Ops 2, step 9): count cards, what is waiting on your yes (from every area), what is happening this week, and what changed
// overnight. Everything is read from what the other places already read; each card and list shows only what this person may open or decide.
export default async function Home({ searchParams }) {
  const user = await opsUser();
  const sp = await searchParams;
  // Teachers finish onboarding first (bio, headshot, course page, Circle, dashboard tour)
  if (isTeacher(user) && !sp?.skip) {
    const st = await onboardingState(user.email).catch(() => null);
    if (st?.needed) redirect('/teach');
  }
  // All tasks is this page's full list (/ops/tasks?view=all, Dec 18 2026); Workflows (Programming) shapes the recurring work
  const allTeam = await loadTeam().catch(() => []);
  // Directors can look at Today as any one person
  const viewing = user.director && sp?.person ? allTeam.find(t => t.name === sp.person) || user : user;
  const asUser = viewing === user ? user : { ...viewing, director: false };
  const own = viewing === user;
  // A guest mentor (Mary Reilly Nichols) sees their next one-to-ones here too, with a link to the full list
  const myO2o = user.mentor && !user.director && own ? await within(oneToOnes({ days: 45, mentorEmail: user.email })).catch(() => null) : null;

  let all = [], error = '';
  try { all = dedupe(await listTasks()); } catch (e) { error = e.message; }
  const triageOn = user.director && own;
  // Needs you: the same list the sidebar badge counts. Nobody-owns-it and week-late work lives in Tasks
  // (the cards at the top link there), so Today stays one list.
  const { b, blocked, list: needsYou } = needsYouFor(asUser, all);
  const later = b.upcoming.filter(t => t.due <= addDays(todayET(), 35) && !blocked.includes(t)).length;
  const cal = await loadCalendar().catch(() => []);
  // Where each task came from (a workflow, added by someone…), shown on its line
  const shownTasks = await withOrigins(needsYou, cal).catch(() => needsYou);
  const groups = groupByEvent(shownTasks, cal);

  const roleNames = {};
  for (const m of allTeam) for (const r of m.roles) (roleNames[r] ||= []).push(m.name);
  const teamNames = staffNames(allTeam);
  const cutoff = addDays(todayET(), -ESCALATE_DAYS);
  const veryLate = triageOn ? all.filter(t => !t.completed && !needsOwner(t) && t.due && t.due <= cutoff) : [];
  const listProps = { showWho: false, team: teamNames, roleNames, short: true, assign: isStaff(user), canDelete: isStaff(user), events: isStaff(user) ? eventOptions(cal) : [] };

  // The Social Engine's upcoming posts are read once and shared by the "Waiting on your yes" list and the posts line
  const socialP = isStaff(asUser) ? upcomingSocial(60).catch(() => null) : Promise.resolve(null);
  const decides = own && isStaff(user) && (canEditSite(user) || canApproveSocial(user));
  const away = await getAway(todayET());
  const lead = own && isDirectorOrGM(user) && away.on, duties = lead ? await thisWeeksDuties(todayET()) : null;
  const [joinable, teaching, note, social, waiting, rows, support, log] = await Promise.all([
    meetingsFor(asUser, 0, { all: isStaff(asUser) }).then(l => l.filter(m => m.join_url)).catch(() => []), // today's sessions with a Zoom link
    // A teacher's own sessions in the next three weeks, each with its Zoom link (Dec 19 2026: as onboarding's dashboard tour promises)
    isTeacher(asUser) ? meetingsFor(asUser, 21).catch(() => []) : [],
    getNote(),
    socialP,
    decides ? waitingOnYou(user, { social: socialP, leave: !away.on }).catch(() => []) : [],
    triageOn ? readinessRows(user, all).catch(() => []) : [],
    own && isStaff(user) && canSupport(user) ? supportCount() : null,
    triageOn ? overnightLog({ people: allTeam, me: user, titleOf: id => cal.find(e => e.sched_id === id)?.title || '' }) : null,
  ]);
  const director = allTeam.find(m => m.director);
  const first = (viewing.name || 'there').split(' ')[0];
  const socialLine = social && !social.error && social.posts.length
    ? (() => { const n = social.posts.slice(0, 9).filter(p => flagOf(p)).length, m = Math.min(9, social.posts.length); return n ? `Social: ${n} of ${m} posts still need images` : `Social: the next ${m} posts are ready`; })()
    : '';

  // ---- the count cards: only the ones this person may open ----
  const cards = [];
  const waitN = waiting.reduce((n, w) => n + (w.count || 1), 0);
  if (decides) cards.push({ key: 'waiting', label: 'Waiting on your yes', n: waitN, detail: kindsLine(waiting) || 'Nothing is waiting', href: '#waiting' });
  const nextTask = b.thisWeek.find(t => t.due) || b.thisWeek[0];
  const tasksHref = !isStaff(asUser) ? '#needs-you' : own ? '/ops/tasks?view=all' : `/ops/tasks?who=${encodeURIComponent(viewing.name)}`;
  const nThisWeek = b.thisWeek.length + blocked.length;
  cards.push({ key: 'tasks', label: own ? 'Your tasks this week' : `${first}’s tasks this week`, n: nThisWeek, href: tasksHref,
    detail: nextTask ? `Next: ${clip(plain(nextTask.name), 34)}${nextTask.due ? `, ${weekday(nextTask.due)}` : ''}` : 'Nothing due this week' });
  const oldest = b.pastDue[0];
  const lateDays = oldest ? Math.round((Date.parse(todayET()) - Date.parse(oldest.due)) / 864e5) : 0;
  cards.push({ key: 'late', label: 'Late', n: b.pastDue.length, late: b.pastDue.length > 0, tone: b.pastDue.length ? 'late' : '', href: triageOn ? '/ops/tasks?show=late' : tasksHref,
    detail: triageOn && veryLate.length ? `${plural(veryLate.length, 'task')} a week or more late across the team` : oldest ? `Oldest: ${clip(plain(oldest.name), 28)}, ${plural(lateDays, 'day')}` : 'Nothing is late' });
  if (support) cards.push({ key: 'helpdesk', label: 'Customer Service to answer', n: support.n, href: '/ops/helpdesk?view=support&tab=reply',
    detail: support.off ? 'Zendesk isn’t connected here yet' : support.down ? 'Zendesk didn’t answer just now' : support.n ? `Oldest asked ${ago(support.oldest)}` : 'Nobody is waiting' });
  if (triageOn) {
    const risk = rows.filter(atRisk);
    cards.push({ key: 'risk', label: 'Programs at risk', n: risk.length, late: risk.length > 0, tone: risk.length ? 'late' : '', href: '/ops/programs', detail: risk[0] ? clip(risk[0].title, 40) : 'Nothing at risk' });
    const unowned = all.filter(needsOwner).length;
    cards.push({ key: 'owner', label: 'Tasks need an owner', n: unowned, late: unowned > 0, tone: unowned ? 'late' : '', href: '/ops/tasks?show=unowned', detail: unowned ? 'Hand them to someone in All tasks' : 'Every task has an owner' });
  }
  const things = waitN + needsYou.length;

  // One-off tasks and team meetings are added here (Dec 2026: "+ Meeting" replaced the All tasks link, still a click away from each task)
  const staffPeople = allTeam.filter(m => String(m.type).toLowerCase() !== 'teacher' && m.email).map(m => ({ name: m.name, email: m.email }));
  const add = isStaff(user) && own && <><AddTask team={teamNames} me={user.name} events={eventOptions(cal)} workflows={canEditEvents(user)} /><AddMeeting team={staffPeople} me={user.email} /></>;
  // "+ Task" sits on the calendar's bar, after Month / Week / Day (Board → ScheduleCalendar actions)
  const head = user.director && (<>
    {user.director && <form className="ops-view" action="/ops">
      <label>View as{' '}
        <select name="person" defaultValue={sp?.person || ''}>
          <option value="">Me</option>
          {allTeam.filter(t => t.email !== user.email).map(t => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
      </label>
      <button className="chip">Show</button>
    </form>}
  </>);

  // The calendar (the same one as Programming › Calendar, for the signed-in person) loads on its own; the drawer doesn't wait for it
  const calendar = ProgramsIndex({ searchParams: Promise.resolve({}), mode: 'schedule', layout: 'calendar', dataOnly: true })
    .catch(e => ({ items: [], layers: [], team: [], error: e.message }));
  const lead$ = own && isDirectorOrGM(user);
  const healthN = lead$ ? getHealth().then(h => h.items.filter(i => i.level === 'bad' || i.level === 'warn').length).catch(() => 0) : null;
  const late = new Set(b.pastDue);
  const firstFew = needsYou.slice(0, 4);

  // Needs you: the counts as one line, then what waits on your yes and your tasks (as before)
  const needs = <>
    {cards.length > 0 && <ul className="tb-counts">{cards.filter(c => c.key !== 'tasks').map(c => (
      <li key={c.key}><a href={c.href} className={c.tone === 'late' ? 'late' : ''}><b>{c.n ?? '–'}</b> {c.label}</a></li>))}
    </ul>}
    {lead && <Duties duties={duties} away={away} user={user} />}
    {decides && <Waiting items={waiting} />}
    <section className="td-panel" id="needs-you">
      <h2 className={b.pastDue.length ? 'late' : ''}>Your tasks <span>{needsYou.length}</span></h2>
      {needsYou.length === 0 ? <p className="ops-empty">Nothing overdue or due this week.</p> : groups.map(g => (
        <div className="ops-group" key={g.key || 'other'}>
          <h3>{g.title} <span>{g.date ? `· ${shortDate(g.date)} ` : ''}— {g.tasks.length} task{g.tasks.length === 1 ? '' : 's'}</span></h3>
          <TaskList tasks={g.tasks} {...listProps} short={!!g.key} empty="" />
        </div>
      ))}
      {later > 0 && <p className="ops-more"><a href={own ? '/ops/tasks?view=all' : `/ops/tasks?who=${encodeURIComponent(viewing.name)}`}>{later} more in the next 4 weeks →</a></p>}
      {socialLine && <p className="ops-more"><a href="/ops/publish">{socialLine} →</a></p>}
    </section>
    {myO2o && (
      <section className="td-panel" id="one-to-ones">
        <h2>Your one-to-ones <span>{myO2o.items.length}</span></h2>
        {myO2o.items.length === 0 ? <p className="ops-empty">Nothing booked with you yet.</p> : <ul className="ops-o2o-slots">{myO2o.items.slice(0, 4).map(x => <li key={x.uuid}>{new Date(x.start).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })} UK · {x.name || x.email}</li>)}</ul>}
        <p className="ops-more"><a href="/ops/mentorship?view=one-to-ones">Summaries, Zoom links and Start as host →</a></p>
      </section>
    )}
    {isTeacher(user) && <p className="ops-more"><a href="/ops/staff">Contacts and your teacher guide →</a></p>}
  </>;

  // Health: the checks, replays, next week's plan and (directors) what happened overnight
  const healthBody = (lead$ || (own && isStaff(user))) && <>
    {lead$ && <Suspense fallback={<section className="td-panel td-health" id="health"><h2>Health this week</h2><p className="ops-meta">Checking…</p></section>}><Health /></Suspense>}
    {own && isStaff(user) && <Suspense fallback={null}><Replays canFix={canEditEmail(user)} /></Suspense>}
    {own && canEditEvents(user) && <Suspense fallback={null}><PlanWeek /></Suspense>}
    {log && <Overnight log={log} />}
  </>;

  // Under today's calendar items: the director's note, and the first few things due or late
  const todayExtra = <>
    {joinable.length > 0 && <ul className="tb-join">{joinable.map(m => (
      <li key={m.id}><span>{m.time ? `${m.time} · ` : ''}{m.title}</span><a className="join" href={m.join_url} target="_blank" rel="noopener">Join</a></li>))}
    </ul>}
    {teaching.length > 0 && <div className="tb-teach"><h3>{own ? 'Your teaching' : `${first}’s teaching`} · next three weeks</h3>
      <ul className="tb-join">{teaching.map(m => (
        <li key={m.id}><span><b>{shortDate(m.date)}{m.time ? ` · ${m.time}` : ''}</b> {m.title}</span>
          {m.join_url ? <a className="join" href={m.join_url} target="_blank" rel="noopener">Zoom link</a> : <span className="tb-teach-wait">Zoom link on its way</span>}</li>))}
      </ul></div>}
    <Note note={note} editable={user.director && own} author={(director?.name || 'Jacob').split(' ')[0]} />
    {firstFew.length > 0 && <div className="tb-due">
      <h3>Due or late{own ? '' : ` · ${first}`}</h3>
      <ul>{firstFew.map(t => <li key={t.id}><TaskPop task={t} title={plain(t.name)} date={t.due} warn={[]} team={teamNames} cls="tb-due-open" href="/ops/tasks?view=all"><span>{clip(plain(t.name), 60)}</span><small className={late.has(t) ? 'late' : ''}>{t.due ? (late.has(t) ? `late · ${shortDate(t.due)}` : shortDate(t.due)) : ''}</small></TaskPop></li>)}</ul>
    </div>}
    {waitN > 0 && <p className="tb-wait">{plural(waitN, 'thing')} waiting on your yes · {kindsLine(waiting)}</p>}
  </>;

  return (
    <Shell user={user} current="home" desc={own ? (things ? `${plural(things, 'thing')} ${things === 1 ? 'needs' : 'need'} you this week.` : 'Nothing needs you this week.') : 'What needs them this week.'}
      eyebrow={own ? dayLong(todayET()) : 'Viewing as'} title={own ? `${greeting()}, ${first}` : viewing.name} head={head || null}>
      <AwayBanner away={away} />
      {error && <p className="ops-note">Couldn’t load tasks right now ({error}).</p>}
      <Board calendar={calendar} today={todayET()} needs={needs} needsN={things} health={healthBody || null} healthN={healthN} todayExtra={todayExtra} add={add || null} launches={isStaff(user)}
        calMode={/^(month|week|day)$/.test(String(sp?.cal || '')) ? String(sp.cal) : ''} calDay={/^\d{4}-\d{2}-\d{2}$/.test(String(sp?.d || '')) ? String(sp.d) : ''} />
    </Shell>
  );
}

// Students who need a reply: the Support tab's own "Needs a reply" list (the Zendesk queue, one line per person)
async function supportCount() {
  if (!zendeskConfigured()) return { off: true };
  try {
    const queue = await within(listQueue());
    const people = onePerPerson(queue.filter(SUPPORT_TABS[0].test).sort((a, b) => Date.parse(a.updated) - Date.parse(b.updated)));
    return { n: people.length, oldest: people[0]?.updated };
  } catch (e) { console.error('Today, support queue', e.message); return { down: true }; }
}
