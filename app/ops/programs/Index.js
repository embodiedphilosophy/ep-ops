import { customNames } from '@/lib/ops/workflownames';
import { listTasks } from '@/lib/ops/taskstore';
import { dedupe, visibleTo } from '@/lib/ops/tasks';
import { loadCalendar } from '@/lib/calendar';
import { todayET, zoomLinkOf, emailsOf } from '@/lib/events';
import { readinessRows } from '@/lib/ops/readiness';
import { StudentEmailIssues } from './StudentEmails';
import { isTeacher, canEditEvents, isStaff, canAds, canEditEmail } from '@/lib/ops/nav';
import { sentIdeas } from '@/lib/ops/adsinsights';
import IdeasStrip from './IdeasStrip';
import { sheetChecks } from '@/lib/ops/sheetchecks';
import { readRange, toObjects } from '@/lib/google';
import { readPlain } from '@/lib/ops/store';
import { parse } from '@/lib/ops/launches';
import { GROUPS, isWeekend, programHref, launchFor, circleOf, readyOf, sections } from '@/lib/ops/programindex';
import { redirect } from 'next/navigation';
import Shell, { opsUser } from '../Shell';
import { AddEvent } from '../events/EventActions';
import { AddProgram } from '../events/ProgramEditor';
import Weekends from './Weekends';
import Home from './Home';
import { Rail } from './[id]/Builder';
import { STEPS } from '@/lib/ops/programtree';
import { listOfferings, listTemplates, listMoments, listHidden, listCategories, listNotes } from '@/lib/ops/offerings';
import { groupFor, groupsFor, categoryLabel } from '@/lib/ops/categories';
import { attachMoments } from '@/lib/ops/moments';
import { stagesOf } from '@/lib/ops/programstages';
import { nest, partKey } from '@/lib/ops/parts';
import { groupRows } from '@/lib/ops/frontgroups';
import { foldIntoHomes } from '@/lib/ops/homes';
import { foundationOf, GENRES } from '@/lib/ops/foundation';
import { facultyNames } from '@/lib/ops/facultynames';
import Outline from './Outline';
import TeacherChip from './TeacherChip';
import { sharedPageOf } from '@/lib/ops/sharedpages';
import { outlineOf, workshopTitle } from '@/lib/ops/programoutline';
import { readLandingPages, pageForProgram } from '@/lib/ops/landingpages';
import { landingRows, pageUrl } from '@/lib/ops/landing';
import { seriesLinksOf, inCircle, circleLinkFor } from '@/lib/ops/joinurl';
import { zoomMode } from '@/lib/zoomplan';
import { evId, kitSnapshot } from '@/lib/ops/emailkit';
import { draftUrl } from '@/lib/kit';
import { loadInvites, signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { statusFor } from '@/lib/ops/teacherstatus';
import { teamMeetingsFor, teamCalendarId } from '@/lib/ops/teamcal';
import { loadTeam } from '@/lib/calendar';
import ScheduleCalendar from './ScheduleCalendar';
import { issueList } from '@/lib/ops/newsletter';
import { scaffoldingItems } from '@/lib/ops/scaffoldcal';
import AddToCalendar from './AddToCalendar';
import { pencilledRows, pencilledHref } from '@/lib/ops/pencilled';
const OUTLINE_CHIPS = ['all', 'sadhana', 'wisdom', 'meditation', 'lrl', 'special'];

// Everything EP runs (EP Ops 2, step 4): the old Programming list as one table, needs attention first, then month by month, with the
// campaigns beside the programs. It reads exactly what the old page read; a row opens the program. The older modes of that page
// (Past, Cancelled, Recently done) are in Older.js; a program opens its own page.
const RANGES = [['8w', 8, '8 weeks'], ['3m', 13, '3 months'], ['6m', 26, '6 months'], ['12m', 52, '12 months']];
const rangeOf = sp => RANGES.find(([k]) => k === sp?.range) || RANGES[2];
const first = v => (Array.isArray(v) ? v[0] : v) || '';
// A link to this same list with a different chip or range: Master Schedule keeps its tab (?view=), Program Design has none
const hrefFor = (mode, tab) => (sp, extra) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ view: mode === 'schedule' && tab !== 'calendar' ? tab : '', range: first(sp?.range), program: first(sp?.program), layout: first(sp?.layout) === 'list' ? 'list' : '', ...extra })) if (v) p.set(k, v);
  const s = p.toString(), base = mode === 'schedule' ? '/ops/schedule' : '/ops/programs';
  return s ? `${base}?${s}` : base;
};
const day = (d, year) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '';
const monthName = m => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const labelOfGroup = k => (GROUPS.find(g => g[0] === k) || [])[1] || '';

// mode 'schedule' (Programming › Master Schedule, Dec 15 2026): layout 'calendar' (the month calendars), '' (every program) or 'sessions'.
// mode 'design' (Program Design › Needs filling in): only the programs still missing something, soonest and most urgent first.
// dataOnly (Today, 17 Dec 2026): return the calendar's items instead of the page, so Today shows the very same calendar
export default async function ProgramsIndex({ searchParams, mode = 'design', layout = '', dataOnly = false }) {
  const sp = (await searchParams) || {};
  // The older lists of Programming: Past, Cancelled, Recently done. One program is its own page now (an old ?event= link is sent there).
  if (first(sp.show)) return (await import('./Older')).default({ searchParams: Promise.resolve(sp) });
  if (first(sp.event)) redirect(`/ops/programs/${encodeURIComponent(first(sp.event))}`);

  const user = await opsUser();
  const teacherView = isTeacher(user), staff = isStaff(user), editor = canEditEvents(user);
  if (mode === 'design' && !staff && !editor) redirect('/ops'); // a teacher's own sessions are on This Week's calendar
  const design = mode === 'design', tab = design ? '' : layout === 'calendar' ? 'calendar' : layout === 'sessions' ? 'sessions' : 'programs';
  const href = hrefFor(mode, tab);
  // Every read that doesn't depend on another starts now, side by side, and is waited for only where it's used (Dec 2026: read one
  // after another, the page waited on each in turn and took 15+ seconds whenever Google was busy)
  const pTasks = listTasks();
  const pLaunches = staff ? readPlain('Launches', { light: true }).catch(() => null) : null;
  const pPlan = staff ? readPlain('Email Plan', { light: true }).catch(() => null) : null;
  const pCal = editor || staff ? loadCalendar().catch(() => []) : Promise.resolve([]);
  const pTracks = editor ? readRange(process.env.CALENDAR_SHEET_ID, "'Track Defaults'!A1:A50").then(v => toObjects(v).map(r => String(r.track).toUpperCase()).filter(Boolean)).catch(() => []) : null;
  const pWho = staff ? Promise.all([loadInvites().catch(() => []), teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]) : null;
  const pHeld = staff ? pencilledRows().catch(() => []) : null;
  const pIdeas = staff && canAds(user) ? sentIdeas().catch(() => []) : null;
  // Master Schedule calendar: team meetings (Google Calendar, only the ones this person is a guest on), from a month back
  const pMeet = !design && layout === 'calendar' ? teamMeetingsFor(user, 380, { back: 35 }).catch(e => ({ meetings: [], error: e.message })) : null;
  // ...and The Scaffolding: each Sunday's send and the Friday it must be finished by (staff)
  const pNews = !design && layout === 'calendar' && staff ? issueList().then(r => r.list).catch(() => []) : null;
  // ...and what Kit itself says was sent or is scheduled (18 Dec 2026: emails sent from Kit, or never put in the Email Plan, were missing).
  // Read only, cached two minutes (lib/ops/emailkit.js).
  const pKit = !design && layout === 'calendar' && staff ? kitSnapshot().catch(() => null) : null;
  let pFaculty = null; const faculty$ = () => (pFaculty ||= facultyNames().catch(() => []));
  pTasks.catch(() => {}); // its failure is reported below, where it's awaited
  let tasks = [], error = '';
  try { tasks = dedupe(await pTasks); if (teacherView) tasks = visibleTo(user, tasks); } catch (e) { error = e.message; }
  const [, weeks0, rangeLabel0] = rangeOf(sp);
  // Sādhana School, Wisdom School, Meditation Pass, Living Room Lectures and Special Events show as an outline (seasons; years; events), a year ahead; ?layout=list for the table
  // All (Jake, 9 Dec 2026): every program by start date, or every session by day (?by=session), each unfolding to edit. Staff only;
  // a teacher keeps the table of their own sessions.
  // One switch above the list (Jake, 9 Dec 2026: two rows of view buttons were confusing): Programs (the outline), Sessions (every
  // session by day, each unfolding on its own), Calendar. ?layout=list still gives the old table (campaigns, teachers, and links).
  // (the Year timeline was removed on Dec 15 2026: Jake found it messy; ?layout=year opens the calendar)
  const view = design || (tab === 'programs' && first(sp.layout) === 'list') ? 'list' : tab === 'calendar' ? 'calendar' : tab === 'sessions' ? 'sessions' : '';   // ?layout=list: the plain table with launches and Circle
  const useOutline = !design && (staff || editor) && OUTLINE_CHIPS.includes(first(sp.program) || 'all') && view !== 'calendar' && view !== 'list';
  const bySession = view === 'sessions';
  const long = useOutline || design || view === 'calendar'; // the outline and "Needs filling in" look a year ahead
  const weeks = long ? Math.max(weeks0, 56) : weeks0, rangeLabel = long ? '12 months' : rangeLabel0;
  const pLp = useOutline && editor ? readLandingPages().catch(() => ({ pages: [] })) : null, pLpRows = useOutline && editor ? landingRows().catch(() => []) : null;
  if (useOutline && editor) faculty$();
  const rows = await readinessRows(user, tasks, { teacherView, weeks }).catch(e => { error ||= e.message; return []; });
  const today = todayET();

  // Launches and their emails (read only; a missing tab just means no launches yet), staff only
  let launches = [], plan = [];
  if (staff) {
    const l = await pLaunches;
    launches = (l?.rows || []).map(r => ({ ...r.values, dates: parse(r.values.dates_json, {}), steps: parse(r.values.steps_json, []) }));
    plan = (await pPlan)?.rows.map(r => r.values) || [];
  }
  const fullCal = editor ? await pCal : [];
  const pastPrograms = editor ? (() => {
    const by = new Map();
    for (const e of fullCal) if (e.series && e.track !== 'MM') { const p = by.get(e.series) || { series: e.series, name: e.program_name || e.title.split(':')[0].trim(), track: e.track, first: e.date, count: 0 }; p.count++; if (e.date < p.first) p.first = e.date; by.set(e.series, p); }
    return [...by.values()].filter(p => p.count > 1).sort((a, b) => b.first.localeCompare(a.first)).map(p => ({ ...p, label: `${p.name} (${p.first.slice(0, 7)}, ${p.count} sessions)` }));
  })() : [];
  const tracks = editor ? await pTracks : [];
  // Kinds added on Tasks & Workflows, for "+ Add program" › Workflow (lib/ops/kindsteps.js)
  const addedKinds = editor ? Object.entries(await customNames()).filter(([k]) => /^K-/.test(k)).map(([key, name]) => ({ key, name })) : [];
  const templates = editor ? await listTemplates().catch(() => []) : [];

  // The rows, each with its launch, Circle state and group. Launches that belong to no program (Cyber Week, the Practice Report) are
  // campaigns: they live in Marketing › Campaigns since Dec 15 2026, not here.
  // Who is teaching each program (staff only; read only, light cached reads): invitations on file, the Teachers tab, and who has signed
  const [invites, profiles, signed] = staff ? await pWho : [[], [], new Set()];
  // The category set in Ops (Special Events, or one added), else the one worked out from the title and track
  const cats = await listCategories().catch(() => ({ by: new Map(), custom: [] }));
  const labelOf = k => labelOfGroup(k) || categoryLabel(k, cats.custom);
  const programs = rows.map(r => ({ ...r, group: groupFor(r, cats.by), groups: groupsFor(r, cats.by), launch: staff ? launchFor(r, launches, plan) : null, circle: staff ? circleOf(r) : null,
    teacher: staff ? statusFor(r, { invites, profiles, signed, today }) : null }));
  // Programs held as Pencilled (waiting on one teacher's yes): not on the Master Schedule, so listed here
  const held = staff ? (await pHeld).filter(r => r.status === 'pencilled') : [];
  const chip = ['all', ...GROUPS.slice(1).map(g => g[0]), ...cats.custom.map(c => c[0])].includes(first(sp.program)) ? first(sp.program) : 'all';
  const inChip = chip === 'all' ? programs : programs.filter(r => r.groups.includes(chip));
  // Needs filling in: a program that hasn't ended and is still missing something (its next check), the "Is it ready?" rule
  const shown = design ? inChip.filter(r => r.nextCheck && r.phase !== 'ended') : inChip;
  const count = k => k === 'all' ? programs.length : programs.filter(r => r.groups.includes(k)).length;
  const calendar = view === 'calendar';
  const { attention, months } = sections(shown, today);
  const sub = r => r.program ? `${labelOf(r.group) || r.track} · ${r.allSessions} sessions` : `${labelOf(r.group) || r.track}${r.events.length > 1 ? ` · ${r.events.length} sessions` : ''}`;
  const dates = r => !r.date ? 'No dates yet' : r.end_date && r.end_date !== r.date ? `${day(r.date)} – ${day(r.end_date, r.end_date.slice(0, 4) !== today.slice(0, 4))}` : day(r.date, r.date.slice(0, 4) !== today.slice(0, 4));
  const target = r => programHref(r.key);
  // The outline: every item with what it needs to unfold and be edited in place
  let outline = null, outlineFaculty = [];
  if (useOutline) {
    const seriesLinks = seriesLinksOf(fullCal);
    // Each program's landing page (the website feed), so a card can edit it in place
    const lpPages = editor ? (await pLp).pages : [];
    const lpRows = editor ? await pLpRows : []; // drafts aren't on the website's list yet
    const landingOf = (r, ev0) => {
      if (!editor) return null;
      const sh = sharedPageOf(r); // Living Room Lectures: one page for every lecture
      if (sh) return { owner: sh.series, slug: sh.slug, url: sh.url, shared: sh.note };
      const lp = pageForProgram(lpPages, { series: r.program, firstDay: r.events.find(e => e.sched_id)?.date || r.date });
      const owner = r.program || (lp?.editable ? ev0?.sched_id : '') || ev0?.sched_id || '';
      const row = owner && lpRows.find(x => x.series === owner);
      if (row && String(row.status).toLowerCase() === 'linked') return { owner, slug: '', url: row.link, linked: true };
      if (row) return { owner, slug: '', url: pageUrl(row.slug), draft: String(row.status).toLowerCase() !== 'live' };
      if (lp && !lp.editable) return { url: lp.url, code: true };
      return owner ? { owner, slug: lp?.editable && !lp.series ? lp.slug : '', url: lp?.url || '' } : null;
    };
    const item = r => {
      const coming = r.events.filter(e => e.sched_id && !/cancel/i.test(e.status || '') && (e.end_date || e.date) >= today), ev0 = coming[0] || r.events.find(e => e.sched_id);
      const link = ev0 ? (zoomLinkOf(ev0) || (ev0.series && seriesLinks[ev0.series]) || '') : '', circle = ev0 ? inCircle(ev0) : false;
      return {
        key: r.key, title: r.title, label: r.label || '', date: r.date || '', when: dates(r), teachers: r.teachers || '',
        // a multi-day row standing for the whole program (Meditation Resolution) isn't counted as one of its sessions
        count: (r.program ? r.allSessions : r.events.length) - (r.events.length > 1 ? r.events.filter(e => e.end_date && e.end_date !== e.date).length : 0),
        ready: readyOf(r), teacher: r.teacher, href: programHref(r.key), program: r.program || '', sessionId: !r.program && ev0 ? ev0.sched_id : '',
        shown: Object.fromEntries(r.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])), landing: landingOf(r, ev0),
        zoom: ev0 ? { id: ev0.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev0) : '', recipients: emailsOf(ev0), series: !!ev0.series && r.events.length > 1,
          own: !!ev0.series && r.events.length > 1 && zoomMode(ev0.zoom) === 'one-off', missing: coming.filter(e => !zoomLinkOf(e)).length } : null,
      };
    };
    // Meditation Pass: a month of Mondays, edited together (the program editor, for just those sessions)
    const monthItem = m => {
      const coming = m.events.filter(e => (e.end_date || e.date) >= today), names = [...new Set(m.events.flatMap(e => String(e.teachers || '').split(',').map(x => x.trim()).filter(Boolean)))];
      const open = m.events.filter(e => !String(e.teachers || '').trim()).length;
      return { key: m.key, title: m.title, label: '', date: m.date, when: `${m.events.length} Monday${m.events.length === 1 ? '' : 's'}: ${m.events.map(e => Number(e.date.slice(8))).join(', ')}`,
        count: 0, teachers: names.join(', '), href: '', ids: m.events.map(e => e.sched_id),
        ready: !coming.length ? { word: 'Done', cls: 'ok', next: '' } : open ? { word: `${open} to name`, cls: 'soon', next: `Teacher to name on ${open} Monday${open === 1 ? '' : 's'}` } : { word: 'Teachers named', cls: 'ok', next: '' },
        teacher: staff ? statusFor({ events: m.events }, { invites, profiles, signed, today }) : null,
        shown: Object.fromEntries(m.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])), zoom: null };
    };
    // All › by session: one session, edited on its own (a program's session through the program editor, so its module title stays its own)
    const sessionItem = ({ ev, row: r }) => {
      const link = zoomLinkOf(ev) || (ev.series && seriesLinks[ev.series]) || '', circle = inCircle(ev);
      const wd = new Date(`${ev.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      const wk = r.program && isWeekend(r) ? `${workshopTitle(ev)} (SS Workshop)` : '';
      return { key: `s-${ev.sched_id}`, title: wk ? `${/practicum/i.test(`${ev.internal_title || ''} ${ev.title || ''} ${r.title}`) ? 'Practicum' : 'Open Session'}: ${workshopTitle(ev)}` : ev.module_title || ev.title, label: wk || (r.program ? r.title : (labelOf(r.group) || '')), date: ev.date,
        when: `${wd}${ev.time ? ` · ${ev.time}` : ''}`, count: 0, teachers: ev.teachers || '', href: programHref(r.key),
        ready: (ev.end_date || ev.date) < today ? { word: 'Done', cls: 'ok', next: '' } : String(ev.teachers || '').trim() ? { word: 'Teacher named', cls: 'ok', next: '' } : { word: 'Teacher to name', cls: 'soon', next: '' },
        ids: r.program ? [ev.sched_id] : null, sessionId: r.program ? '' : ev.sched_id,
        teacher: staff ? statusFor({ events: [ev] }, { invites, profiles, signed, today }) : null,
        shown: { [evId(ev)]: { teachers: ev.teachers || '', host: ev.course_host || '' } },
        zoom: { id: ev.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev) : '', recipients: emailsOf(ev), series: false, own: false, missing: zoomLinkOf(ev) ? 0 : 1 } };
    };
    // A weekend workshop: its Open Session and Practicum, edited together
    const weekendItem = w => {
      const done = w.events.every(e => (e.end_date || e.date) < today), open = w.events.filter(e => !String(e.teachers || '').trim()).length;
      const names = [...new Set(w.events.flatMap(e => String(e.teachers || '').split(',').map(x => x.trim()).filter(Boolean)))];
      const ev0 = w.events[0], link = zoomLinkOf(ev0) || (ev0.series && seriesLinks[ev0.series]) || '', circle = inCircle(ev0);
      return { key: w.key, title: w.title, label: 'Sādhana School', date: w.date, when: w.events.map(e => new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })).join(' & '),
        count: 0, teachers: names.join(', '), href: '', ids: w.events.map(e => e.sched_id),
        ready: done ? { word: 'Done', cls: 'ok', next: '' } : open ? { word: 'Teacher to name', cls: 'soon', next: '' } : { word: 'Teachers named', cls: 'ok', next: '' },
        teacher: staff ? statusFor({ events: w.events }, { invites, profiles, signed, today }) : null,
        shown: Object.fromEntries(w.events.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }])),
        zoom: { id: ev0.sched_id, link: circle ? '' : link, circle, circleLink: circle ? circleLinkFor(ev0) : '', recipients: emailsOf(ev0), series: false, own: false, missing: zoomLinkOf(ev0) ? 0 : 1 } };
    };
    // A season with its "Enrollment opens" session inside it (lib/ops/programoutline.js foldEnrollment)
    const programItem = r => {
      const it = item(r);
      if (!r.enrollment?.length) return it;
      return { ...it, when: `${it.when} · enrollment opens ${r.enrollment.map(e => day(e.date)).join(', ')}`,
        children: r.enrollment.map(e => ({ ...item(e), label: 'Enrollment opens' })), childrenTitle: 'Also part of this season' };
    };
    // The Living Room Lectures, or the Wisdom School monthly lectures, as one card: each lecture unfolds inside it (lib/ops/programoutline.js collect)
    const collectionItem = c => {
      const on = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
      const kids = c.rows.map(r => ({ ...item(r), label: on(r.date) }));
      const n = Math.max(0, c.rows.findIndex(r => (r.end_date || r.date) >= today)), ahead = c.rows.filter(r => (r.end_date || r.date) >= today).length;
      const shared = kids.find(k => k.landing?.shared)?.landing || null; // the Living Room Lectures share one page: shown once, on the card
      const nk = kids[n];
      return { key: c.key, title: c.title, label: '', date: c.date, count: 0, teachers: '', href: '', zoom: null, collection: true,
        when: ahead ? `Next ${day(c.rows[n].date, c.rows[n].date.slice(0, 4) !== today.slice(0, 4))} · ${ahead} lecture${ahead === 1 ? '' : 's'} to come` : `${kids.length} lectures`,
        ready: ahead ? { ...nk.ready, next: nk.ready.next ? `Next lecture: ${nk.ready.next}` : '' } : { word: 'Done', cls: 'ok', next: '' },
        landing: shared, children: shared ? kids.map(k => ({ ...k, landing: null })) : kids, childrenTitle: '' };
    };
    const o = outlineOf(chip, shown, { bySession, today });
    outline = o && { sections: o.sections.map(sec => ({ ...sec, groups: sec.groups.map(g => ({ ...g, items: g.items.map(x => x.month ? monthItem(x) : x.weekend ? weekendItem(x) : x.ev ? sessionItem(x) : x.collection ? collectionItem(x) : programItem(x)) })) })) };
    outlineFaculty = editor ? await faculty$() : [];
  }

  const row = r => {
    const rd = readyOf(r);
    return (
      <tr key={r.key}>
        <td><a className="pg-name" href={target(r)}>{r.title}</a><span className="sub">{sub(r)}</span></td>
        <td className="pg-when">{dates(r)}</td>
        <td className="pg-fac">{r.teachers || 'To confirm'}{r.teacher && <><br /><TeacherChip t={r.teacher} /></>}</td>
        <td><span className={`ops-status ${rd.cls}`}>{rd.word}</span>{rd.next && <span className="sub pg-next">{rd.next}</span>}{r.late > 0 && <span className="sub pg-next late">{r.late} task{r.late === 1 ? '' : 's'} late</span>}</td>
        {staff && <td>{r.launch ? <a href={`/ops/emails?view=launches&id=${encodeURIComponent(r.launch.id)}`}>{r.launch.text}</a> : <span className="none">—</span>}</td>}
        {staff && <td>{r.circle ? <span className={`pg-circle ${r.circle.state}`}>{r.circle.text}</span> : <span className="none">—</span>}</td>}
      </tr>);
  };
  // Ideas from Ads (Ads PR 5): read from the dashboard's own database, only for directors and the Ads role, and only if the Ads tables exist (reading makes none)
  const ideas = staff && canAds(user) ? await pIdeas : [];
  const pick = ideas.find(i => i.id === first(sp.idea));
  const cols = staff ? 6 : 4;
  // Master Schedule: one Add event (a session, a meeting or anything else). Programs are added in Program Design.
  const head = design
    ? (editor && <div className="pg-add"><AddEvent tracks={tracks} /><AddProgram key={pick?.id || 'blank'} tracks={tracks} kinds={addedKinds} past={pastPrograms} templates={templates} initial={pick ? { name: pick.title, parent: pick.parent, track: pick.track } : null} /></div>)
    : (staff || editor) && <div className="pg-add"><AddToCalendar tracks={tracks} canSession={editor} calendarId={teamCalendarId()} today={today} /></div>;

  // The calendar's items (Master Schedule › calendar): sessions, the team meetings this person is invited to, their own open
  // tasks, and (staff) launch dates and promo emails. Each layer can be hidden on the page (ScheduleCalendar.js).
  // What needs something shows as a ! on the item itself (17 Dec 2026, replacing the "N things on the Calendar look off" list there):
  // Schedule mistakes (sheetchecks.js), a session's readiness checks that are overdue or due within a week, and late tasks.
  const issues = editor ? sheetChecks(fullCal) : [];
  let calItems = [], calLayers = [], meetError = '', calTeam = [];
  if (calendar) {
    const tone = { red: 'risk', amber: 'soon', green: 'ok', grey: 'none' };
    const byId = {};
    for (const x of issues) for (const id of x.ids) (byId[id] ||= []).push(x.text);
    const week = new Date(Date.parse(today) + 7 * 864e5).toISOString().slice(0, 10);
    const by = d => d < today ? `was due ${day(d)}` : d === today ? 'due today' : `due ${day(d)}`;
    for (const r of shown) {
      const nextUp = r.events.find(e => e.date && (e.end_date || e.date) >= today);
      // The program's first session (Today's "Coming up" › Program starts). Only real multi-session programs count: weekly drop-ins
      // (Meditation Mondays) and one-off events never "start", and a program already running doesn't start again in this window.
      const firstDay = r.program ? r.first_date : null;
      for (const e of r.events) {
        if (!e.date) continue;
        const warn = [...(e.sched_id ? byId[e.sched_id] || [] : [])];
        if (staff && (e.end_date || e.date) >= today) for (const c of r.checks || []) {
          if (c.ready || !c.due || c.due > week || c.event?.sched_id !== e.sched_id || c.event?.date !== e.date) continue;
          warn.push(`${c.label}${c.detail ? `: ${c.detail}` : ''} (${by(c.due)})`);
        }
        if (e === nextUp && r.late > 0) warn.push(`${r.late} task${r.late === 1 ? '' : 's'} for this program ${r.late === 1 ? 'is' : 'are'} late`);
        calItems.push({ id: `s-${e.sched_id || r.key}-${e.date}`, layer: 'sessions', date: e.date, endDate: e.end_date || '', time: e.time || '',
          title: r.program ? r.title : e.title, sub: [r.program && e.module_title, e.teachers].filter(Boolean).join(' · '), href: target(r), cls: tone[r.status] || '',
          warn, edit: editor && e.sched_id ? { id: e.sched_id, date: e.date, track: e.track } : null, programStart: e.date === firstDay });
      }
    }
    const meet = await pMeet;
    meetError = meet?.error || '';
    for (const m of meet?.meetings || []) calItems.push({ id: `m-${m.id}`, layer: 'meetings', date: m.date, start: m.start, end: m.end, title: m.title, sub: m.who ? `With ${m.who}` : '', href: m.link || '', external: true });
    for (const t of visibleTo({ ...user, director: false }, tasks)) {
      const due = String(t.due || '').slice(0, 10);
      if (t.completed || !/^\d{4}-\d{2}-\d{2}$/.test(due)) continue;
      const late = due < today ? Math.round((Date.parse(today) - Date.parse(due)) / 864e5) : 0;
      calItems.push({ id: `t-${t.id}`, layer: 'tasks', date: due, title: t.name, sub: late ? 'Late' : 'Due', href: staff ? '/ops/tasks?view=all' : '/ops', cls: late ? 'risk' : '',
        warn: [late && `${late === 1 ? '1 day' : `${late} days`} late`, t.blockedOn && `Waiting on ${t.blockedOn}`].filter(Boolean),
        task: { id: t.id, due, labels: t.labels || [], blockedOn: t.blockedOn || '' } });
    }
    if (staff) {
      const nameOf = id => launches.find(l => l.id === id)?.name || '';
      for (const l of launches) {
        if (/cancel/i.test(l.status || '')) continue;
        for (const [k, d] of Object.entries(l.dates || {})) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) continue;
          const what = { open: 'enrollment opens', close: 'enrollment closes', event: '', term: 'term starts', launch: 'launch' }[k] ?? k.replace(/_/g, ' ');
          calItems.push({ id: `l-${l.id}-${k}`, layer: 'launches', date: d, title: what ? `${l.name}: ${what}` : l.name, sub: l.status || 'Planning', href: `/ops/emails?view=launches&id=${encodeURIComponent(l.id)}` });
        }
      }
      // A program made of parts promotes as a whole on its own launch date
      for (const o of await listOfferings().catch(() => [])) {
        if (!o.container || !o.series || !/^\d{4}-\d{2}-\d{2}$/.test(String(o.launch_date || ''))) continue;
        calItems.push({ id: `pc-${o.series}-launch`, layer: 'launches', date: o.launch_date, title: `Launch: ${o.title || o.series}`, sub: 'Promotion begins · Program Design', href: `/ops/programs/${encodeURIComponent(o.series)}?step=7` });
      }
      // The rest of each launch's steps (social posts, landing page, tasks, ads); its emails are already here from the Email Plan
      const STEP = { social: 'Post', page: 'Page', task: 'Task', ads: 'Ad' };
      for (const l of launches) {
        if (/cancel/i.test(l.status || '')) continue;
        (l.steps || []).forEach((st, i) => {
          if (!STEP[st.type] || !/^\d{4}-\d{2}-\d{2}$/.test(String(st.date || ''))) return;
          calItems.push({ id: `ls-${l.id}-${i}`, layer: 'launches', date: st.date, time: st.time || '', title: `${STEP[st.type]}: ${st.step || st.type}`, sub: [nameOf(l.id), st.done ? 'Done' : ''].filter(Boolean).join(' · '),
            href: `/ops/emails?view=launches&id=${encodeURIComponent(l.id)}`, done: !!st.done,
            move: canEditEmail(user) ? { launch: l.id, kind: 'step', ref: i, date: st.date } : null });
        });
      }
      // Program Design's launch dates (the day promotion begins), one per program, so the calendar and the program's page agree
      const seenLaunch = new Set();
      for (const r of shown) {
        const d = r.events.map(e => e.launch_date).find(x => /^\d{4}-\d{2}-\d{2}$/.test(String(x || '')));
        if (!d || seenLaunch.has(r.key)) continue;
        seenLaunch.add(r.key);
        calItems.push({ id: `pd-${r.key}-launch`, layer: 'launches', date: d, title: `Launch: ${r.title}`, sub: 'Promotion begins · Program Design', href: target(r) });
      }
      // Kit has the last word on an email's state and send date; the Email Plan only knows what Ops last recorded
      const kitSnap = await pKit;
      const kitById = new Map((kitSnap?.broadcasts || []).map(b => [String(b.id), b]));
      const kitState = b => !b ? '' : /abort|cancel/i.test(b.status || '') ? '' : b.published_at || b.status === 'completed' || b.status === 'sending' ? 'Sent' : b.send_at ? 'Scheduled' : '';
      const kitWhen = b => { const iso = b.published_at || b.send_at; if (!iso) return null; const t = new Date(iso);
        return { date: t.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), start: t.toLocaleTimeString('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false }) }; };
      const planned = new Set();
      for (const p0 of plan) {
        const b = p0.kit_id ? kitById.get(String(p0.kit_id)) : null, ks = kitState(b), kw = ks ? kitWhen(b) : null;
        if (p0.kit_id) planned.add(String(p0.kit_id));
        const p = ks ? { ...p0, status: ks, planned_date: kw?.date || p0.planned_date } : p0;
        const d = String(p.planned_date || '').slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || /not needed|skip/i.test(p.status || '')) continue;
        calItems.push({ id: `e-${p.id}`, layer: 'launches', date: d, ...(kw ? { start: kw.start } : { time: p.planned_time_et || '' }), title: `Email: ${p.step || p.type || 'promo'}`, sub: [nameOf(p.launch_id), p.status].filter(Boolean).join(' · '),
          href: p.launch_id ? `/ops/emails?view=launches&id=${encodeURIComponent(p.launch_id)}` : '/ops/emails?view=launches', done: p.status === 'Sent', kit: p.kit_id ? draftUrl(p.kit_id) : '', email: p.id || '',
          move: canEditEmail(user) && !['Scheduled', 'Sent'].includes(p.status) ? { launch: p.launch_id || '', kind: 'email', ref: p.id, date: d } : null });
      }
      // Every other email Kit has sent or scheduled (made straight in Kit, a reminder, a one-off): the calendar shows it too
      const kitFrom = new Date(Date.parse(today) - 180 * 864e5).toISOString().slice(0, 10);
      for (const b of kitById.values()) {
        const ks = kitState(b), kw = ks && kitWhen(b);
        if (!kw || planned.has(String(b.id)) || kw.date < kitFrom) continue;
        calItems.push({ id: `k-${b.id}`, layer: 'launches', date: kw.date, start: kw.start, title: `Email: ${b.subject || '(no subject)'}`,
          sub: ks === 'Sent' ? 'Sent from Kit' : 'Scheduled in Kit', done: ks === 'Sent', kit: draftUrl(b.id) });
      }
      if (kitSnap?.error) calItems.push({ id: 'k-error', layer: 'launches', date: today, title: 'Kit emails may be missing', sub: kitSnap.error, warn: [kitSnap.error] });
    }
    if (staff) calItems.push(...scaffoldingItems((await pNews) || [], today));
    calLayers = ['sessions', 'meetings', 'tasks', ...(staff ? ['launches', 'scaffolding'] : [])];
    if (staff) calTeam = (await loadTeam().catch(() => [])).filter(m => String(m.type).toLowerCase() !== 'teacher').map(m => m.name);
  }
  // Who's on it (18 Dec 2026): a calendar item given to someone from its pop-up (CalendarInfo.js Assign) is a task tagged
  // [cal:<item id>]. The item shows who has it, and that task isn't drawn a second time on the My tasks layer.
  if (staff && calItems.length) {
    const byItem = new Map();
    for (const t of tasks) {
      const m = /\[cal:([^\]]+)\]/.exec(t.description || '');
      if (m && (!byItem.has(m[1]) || byItem.get(m[1]).completed)) byItem.set(m[1], t);
    }
    const shown = new Set();
    for (const x of calItems) {
      const t = byItem.get(x.id);
      if (!t || x.task) continue;
      shown.add(t.id);
      const who = (t.labels || []).join(', ');
      x.assign = { taskId: t.id, who, done: !!t.completed };
      if (who) x.sub = [x.sub, `With ${who.split(' ')[0]}`].filter(Boolean).join(' · ');
    }
    if (shown.size) calItems = calItems.filter(x => !(x.task && shown.has(x.task.id)));
  }
  if (dataOnly) return { items: calItems, layers: calLayers, team: calTeam, meetError, error };
  // Sahṛdaya Upāya: the coming weekend workshops as one outline to edit (titles, descriptions, faculty), Saturday and Sunday side by side
  const weekendSeries = chip === 'sahridaya' && editor ? [...new Set(programs.filter(r => isWeekend(r) && r.program && (r.end_date || r.date) >= today).map(r => r.program))] : [];
  const faculty = weekendSeries.length ? await faculty$() : [];

  if (design) {
    // Designing a new program happens inside the same page every program uses: the steps down the left, the form as Step 0. The other steps open once it is saved.
    if (editor && first(sp.new)) {
      return (
        <Shell user={user} current="programs" title="New program" desc="Start with the launch and plan. The other steps open as soon as you save.">
          <div className="pd-layout">
            <Rail steps={STEPS.map(s => ({ ...s, state: 'todo', pieces: [] }))} nowN={0} current={0} onOverview={false} locked />
            <div className="pd-body"><AddProgram key={pick?.id || 'new'} inline focusFrom={!!first(sp.from)} tracks={tracks} kinds={addedKinds} past={pastPrograms} templates={templates}
              initial={pick ? { name: pick.title, parent: pick.parent, track: pick.track } : null} /></div>
          </div>
        </Shell>);
    }
    // Program Design's front page (board PDHome): each program with its 8 stages, the next thing it needs, and the ideas waiting. Each program sits
    // inside the one it belongs to (lib/ops/homes.js): the Mondays in the Meditation Pass, the weekend immersions in Sahṛdaya Upāya, the seasons in their Sādhana School year.
    const [offerings, feed, moments, hiddenList, notes] = await Promise.all([listOfferings().catch(() => []), readLandingPages().catch(() => ({ pages: [] })), listMoments().catch(() => []), listHidden().catch(() => []), listNotes().catch(() => new Map())]);
    const hidden = new Set(hiddenList.map(h => h.key));
    // who plans it is answered once, on the top program (Sādhana School), and every part under it shares that answer
    const plannedBy = o => o?.planned_by || ''; // programs are no longer parts of other programs (17 Dec 2026)
    const entryOf = r => offerings.find(o => partKey(r) && String(o.series || '').toLowerCase() === partKey(r).toLowerCase());
    const genre = o => (GENRES.find(g => g[0] === o?.genre) || [])[1] || '';
    const built = shown.filter(r => !hidden.has(r.key)).map(r => {
      const o = entryOf(r), fo = o ? foundationOf(o) : null, ev0 = r.events.find(e => e.sched_id) || r.events[0];
      const hasPage = !!pageForProgram(feed.pages || [], { series: r.program, firstDay: ev0?.date || r.date });
      return { key: r.key, group: r.group, track: r.track, note: notes.get(r.key) || '', sid: r.events.length === 1 ? r.events[0].sched_id || '' : '', series: partKey(r),  title: r.title, href: target(r), sub: sub(r), shape: genre(o) || '—', by: plannedBy(o, offerings),
        stages: stagesOf({ r, entry: o, hasPage, launch: r.launch, circle: r.circle, today }),
        next: r.nextCheck ? `${r.nextCheck.label}${r.nextCheck.detail ? ` (${r.nextCheck.detail})` : ''}` : '', launch: r.events.map(e => e.launch_date).find(Boolean) || '', date: r.date || '' };
    });
    const pencilled = held.map(h => ({ key: h.id, title: h.name, href: pencilledHref(h.id), sub: `${h.count} session${h.count === 1 ? '' : 's'} · held, nothing public yet`, shape: '—', by: 'teacher',
      stages: ['h', '', '', '', '', '', '', ''], next: 'Waiting on the teacher’s yes', launch: '', tentative: true, date: h.start || '' }));
    const list = [...pencilled, ...groupRows({ rows: foldIntoHomes(attachMoments({ rows: nest({ rows: built, offerings: offerings.map(o => ({ ...o, part_of: '' })), notes }), moments })), label: labelOf })].sort((a, b) => (a.tentative ? 0 : 1) - (b.tentative ? 0 : 1) || String(a.date).localeCompare(String(b.date)));
    return (
      <Shell user={user} current="programs">
        {error && <p className="ops-note">Couldn’t load everything right now ({error}).</p>}
        {editor && <StudentEmailIssues />}
        <Home rows={list} editor={editor} tracks={tracks} past={pastPrograms} templates={templates} pick={pick}
          ideas={ideas.map(i => ({ id: i.id, title: i.title, from: `from Ads${i.audience ? ` · ${i.audience}` : ''}` }))} openAll={first(sp.open) === 'all'} feedHref={list[0]?.href && !list[0].tentative ? `${list[0].href}?view=connections` : ''} />
        <nav className="pg-more" aria-label="Older sessions">
          {editor && <a href="/ops/tasks?view=workflows">Workflows</a>}
          {editor && <a href="/ops/programs?show=past">Past events</a>}
          {editor && <a href="/ops/retreats">Retreat bookings</a>}
          {editor && <a href="/ops/programs/consolidate">Tidy up programs</a>}
          {editor && <a href="/ops/programs?show=cancelled">Cancelled sessions</a>}
          <a href="/ops/programs?show=done">Recently done</a>
        </nav>
      </Shell>);
  }

  return (
    <Shell user={user} current={design ? 'programs' : 'schedule'} head={head}
      title={design ? 'Needs filling in' : 'Calendar'}
      eyebrow={design ? `Program Design · the next ${rangeLabel}` : calendar ? `Programming${teacherView ? ' · your events' : ''}` : `Programming · next ${rangeLabel}${teacherView ? ', your events' : ''}`}
      desc={design ? 'Programs still being built, with what each one is missing. Open one to fill it in. Everything else is on the Calendar.'
        : calendar ? 'Sessions, meetings, your tasks and launches. Open anything to edit it.' : bySession ? 'Every session, day by day. Open one to edit it.' : 'Everything coming up, soonest first. Open anything to edit it.'}>
      {error && <p className="ops-note">Couldn’t load everything right now ({error}).</p>}
      {issues.length > 0 && !calendar && (
        <details className="ops-sheetchecks">
          <summary>{issues.length} thing{issues.length === 1 ? '' : 's'} on the Calendar look{issues.length === 1 ? 's' : ''} off</summary>
          <ul>{issues.map((x, i) => <li key={i}><span className="trk">{x.kind}</span> {x.key ? <a href={programHref(x.key)}>{x.text}</a> : x.text}</li>)}</ul>
        </details>)}
      {staff && !calendar && (
        <nav className="pg-chips" aria-label="Which programs">
          {[...GROUPS, ...cats.custom].map(([k, label]) => <a key={k} href={href(sp, { program: k === 'all' ? '' : k })} aria-current={chip === k ? 'page' : undefined}>{label}{k !== 'all' && count(k) > 0 && <span className="n">{count(k)}</span>}</a>)}
        </nav>)}
      {held.length > 0 && (
        <section className="pg-held" aria-label="Pencilled programs">
          <h2>Pencilled <span>{held.length}</span></h2>
          <ul className="ops-hours-req">{held.map(h => (
            <li key={h.id}><span><a className="pg-name" href={pencilledHref(h.id)}>{h.name}</a> <span className="sub">{day(h.start, true)} · {h.count} session{h.count === 1 ? '' : 's'} · held, nothing public yet</span></span>
              <span><span className="ops-status none">Pencilled · waiting on the teacher’s yes</span> <a className="chip" href={`/ops/teachers?view=invitations&for=${encodeURIComponent(`pencil:${h.id}`)}`}>Open invitation</a></span></li>))}
          </ul>
        </section>)}
      {design && editor && <StudentEmailIssues />}
      <IdeasStrip ideas={ideas} user={user} />
      {weekendSeries.length > 0 && <Weekends series={weekendSeries} today={today} faculty={faculty} />}
      {outline ? <Outline outline={outline} today={today} faculty={outlineFaculty} editor={editor} staff={staff} />
        : shown.length === 0 ? <p className="ops-empty pg-empty">{design ? `Nothing is missing anything in the next ${rangeLabel}.` : chip === 'all' ? `No events in the next ${rangeLabel}.` : `Nothing here in the next ${rangeLabel}.`}</p>
        : calendar ? <>{meetError && <p className="ops-note">Team meetings couldn’t load: {meetError}</p>}<ScheduleCalendar items={calItems} layers={calLayers} team={calTeam} today={today} initialMode={first(sp.cal)} initialDate={first(sp.d)} /></> : (
          <div className="pg-scroll"><table className="pg-table">
            <thead><tr><th>Program</th><th>Dates</th><th>Faculty</th><th>Ready?</th>{staff && <th>Launch</th>}{staff && <th>Circle</th>}</tr></thead>
            {attention.length > 0 && <tbody><tr className="pg-group"><th colSpan={cols} scope="colgroup">Needs attention</th></tr>{attention.map(row)}</tbody>}
            {months.map(m => <tbody key={m.month}><tr className="pg-group"><th colSpan={cols} scope="colgroup">{monthName(m.month)}</th></tr>{m.rows.map(row)}</tbody>)}
          </table></div>)}
      <nav className="pg-more" aria-label="Range and older sessions">
        {!long && <><span>Show the next</span>
        {RANGES.map(([k, , label]) => <a key={k} href={href(sp, { range: k })} aria-current={rangeOf(sp)[0] === k ? 'page' : undefined}>{label}</a>)}</>}
        {long && !calendar && <span>The coming 12 months</span>}
        <span className="gap" aria-hidden="true" />
        {editor && <a href="/ops/tasks?view=workflows">Workflows</a>}
        {editor && <a href="/ops/programs?show=past">Past events</a>}
        {editor && <a href="/ops/retreats">Retreat bookings</a>}
        {editor && <a href="/ops/programs?show=cancelled">Cancelled sessions</a>}
        <a href="/ops/programs?show=done">Recently done</a>
      </nav>
    </Shell>
  );
}
