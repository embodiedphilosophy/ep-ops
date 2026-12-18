import { redirect } from 'next/navigation';
import { cloneElement } from 'react';
import { listTasks } from '@/lib/ops/taskstore';
import { loadTeam, dedupe, visibleTo } from '@/lib/ops/tasks';
import { loadCalendar } from '@/lib/calendar';
import { emailsOf, todayET, zoomLinkOf } from '@/lib/events';
import { joinUrlFor, seriesLinksOf, upcomingMeetings, inCircle } from '@/lib/ops/joinurl';
import { readinessRows, labelOf } from '@/lib/ops/readiness';
import { kitConfigured, tagCounts } from '@/lib/kit';
import { loadPlan } from '@/lib/ops/facultyplan';
import { planProposal, planMatches } from '@/lib/ops/planfill';
import { isTeacher, isStaff, canEditEvents, canEditSite, navFor } from '@/lib/ops/nav';
import { readPlain } from '@/lib/ops/store';
import { parse } from '@/lib/ops/launches';
import { listOfferings, listCurriculumTypes } from '@/lib/ops/offerings';
import { groupOf, libraryFor, readyChecks } from '@/lib/ops/programindex';
import { evId } from '@/lib/ops/emailkit';
import { launchPrefill } from '@/lib/ops/launchprefill';
import { SITE } from '@/lib/siteurl';
import { readLandingPages, pageForProgram } from '@/lib/ops/landingpages';
import Shell, { opsUser } from '../../Shell';
import PencilledPage from '../PencilledPage';
import { isPencilId } from '@/lib/ops/pencilled';
import TaskList from '../../TaskList';
import ZoomLink from '../ZoomLink';
import { zoomMode } from '@/lib/zoomplan';
import SessionEditor from '../SessionEditor';
import LandingEditor from '../LandingEditor';
import { sharedPageOf, sharedPageForTitle } from '@/lib/ops/sharedpages';
import SessionsTable from '../SessionsTable';
import CourseHost from '../CourseHost';
import Fold from '../Fold';
import Promotion from './Promotion';
import Onboarding from './Onboarding';
import Words from './Words';
import Mood from './Mood';
import Curriculum from './Curriculum';
import FillFromPlan from './FillFromPlan';
import { curriculumOf, isOldCurriculum, isWisdom } from '@/lib/ops/curriculum';
import Container from './Container';
import ProgramKind from './ProgramKind';
import { readAssign, kindOfEvent } from '@/lib/ops/taskgroups';
import { customNames } from '@/lib/ops/workflownames';
import { nameOf } from '@/lib/ops/workflows';
import SaveTemplate from './SaveTemplate';
import MadeBy from './MadeBy';
import CategoryPick from '../CategoryPick';
import { listCategories } from '@/lib/ops/offerings';
import { categoryLabel, allCategories } from '@/lib/ops/categories';
import { keyOf } from '@/lib/ops/parts';
import { homesOf, homeFor, isPassTitle } from '@/lib/ops/homes';
import { groupFor } from '@/lib/ops/categories';
import { listMoments } from '@/lib/ops/offerings';
import { kindLabel } from '@/lib/ops/moments';
import { addressBook } from '@/lib/ops/addressbook';
import { loadContacts } from '@/lib/ops/teachercontacts';
import { knownTeachers } from '@/lib/ops/teacherknown';
import { promoOf } from '@/lib/ops/programpromo';
import { draftUrl } from '@/lib/kit';
import { getAllTeachers } from '@/lib/content';
import { moodOf } from '@/lib/ops/mood';
import { wordsOf } from '@/lib/ops/words';
import { stepsOf } from '@/lib/ops/onboarding';
import { loadInvites } from '@/lib/ops/faculty';
import { ViewTabs, Legend, Rail, Tree, TreeNote, Connections, ConnectionNotes } from './Builder';
import { Plan } from './Plan';
import Foundation from './Foundation';
import Structure from './Structure';
import Pages from './Pages';
import { landingFor, landingRows, siteContent } from '@/lib/ops/landing';
import { copyProposal, themeFor } from '@/lib/ops/copyfill';
import { modulesOf, teachersOf } from '@/lib/ops/structure';
import { FORGET } from '@/lib/ops/foundation';
import { getTeachers } from '@/lib/content';
import { entryFor } from '@/lib/ops/programentry';
import { foundationOf } from '@/lib/ops/foundation';
import { planOf, workStarts } from '@/lib/ops/plan';
import { launchRows } from '@/lib/ops/launchtasks';
import { eventIdFromTag } from '@/lib/ops/tasks';
import { buildTree, STEPS, TAB_STEP, dayLabel } from '@/lib/ops/programtree';
import { facultyNames } from '@/lib/ops/facultynames';
import { CancelEvent } from '../../events/EventActions';
import { CircleHome, MakeEntry } from '../ProgramEntry';
import { missingByArea } from '@/lib/ops/library';
import EventEditor from '../../events/EventEditor';
import CirclePanel from '../../events/CirclePanel';
import { ProgramEditor, ProgramTitle } from '../../events/ProgramEditor';
import { Launches, LaunchTimeline } from '../../email/Launches';
import { Media } from '../../email/Media';
import StudentEmails from '../StudentEmails';
import '../../social/social.css';
import '../../email/email.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Program — Embodied Philosophy', robots: { index: false, follow: false } };

// One program, on one page (no tabs): the count cards, then the sessions to edit straight away (title, description, faculty, host,
// and what every session shares) with "Is it ready?", the links and the launch timeline beside them, then tasks and who teaches,
// then Launch, Circle, Recordings and Course Library & Circle folded underneath (each loads when opened).
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const day = (d, year) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' }) : '';
const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const between = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const names = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);
// The course host across the sessions: shared = the one every session has ('' if they differ), all = every name used
const hostOf = all => {
  const each = [...new Set(all.map(e => names(e.course_host).join(', ')))];
  return { shared: each.length === 1 ? each[0] : '', mixed: each.length > 1, all: [...new Set(all.flatMap(e => names(e.course_host)))].join(', ') };
};
// The program's landing page on the website (its /lp/ page), from the website's landing-page feed. Best effort: null when the feed can't be read.
async function landingPageOf(r, all) {
  const { pages } = await readLandingPages().catch(() => ({ pages: [] }));
  return pageForProgram(pages, { series: r.program, firstDay: all[0]?.date });
}

// Promotion: the program's emails from the Email Plan and its lectures' ad campaigns from the Ads Schedule (read only; neither tab is made here)
async function promoFor(c, events) {
  const [plan, ads] = await Promise.all([readPlain('Email Plan', { light: true }).catch(() => null), readPlain('Ads Schedule', { light: true }).catch(() => null)]);
  const p = promoOf({ title: c.title, events, plan: (plan?.rows || []).map(r => r.values), ads: isWisdom(c.title) ? (ads?.rows || []).map(r => r.values) : [] });
  return { ...p, campaigns: isWisdom(c.title) ? p.campaigns : [], emails: p.emails.map(e => ({ ...e, url: e.kit_id ? draftUrl(e.kit_id) : '' })) };
}

// The address book for the Teachers step: everyone who has taught (past events), the website's teachers, and everyone invited
// …and what is already known about each event's teacher: the schedule, the faculty plan for this year (placed, or offered the date), the invitations
async function teachersFor(c, events) {
  const [cal, site, invites, d, contacts] = await Promise.all([loadCalendar().catch(() => []), getAllTeachers().catch(() => []), loadInvites().catch(() => []), loadPlan('', { light: true }).catch(() => null), loadContacts().catch(() => [])]);
  const board = d?.plan && planMatches(d.plan, c.title, c.part_of) ? d.board || [] : [];
  return { book: addressBook({ cal, site, invites, contacts, today: todayET() }), known: knownTeachers({ events, board, invites }), planHref: board.length ? `/ops/teachers?view=planning&plan=${encodeURIComponent(d.plan.id)}` : '' };
}

// Wisdom School Plus adds the Library: the website's Learning Pathways (Website copy › Pathways), the archive of past courses
async function plusLibrary(title) {
  if (!isWisdom(title)) return null;
  const t = await readPlain('Site Pathways', { light: true }).catch(() => null);
  const count = (t?.rows || []).filter(r => String(r.values.title || '').trim() && !/^(false|no|0)$/i.test(String(r.values.publish ?? '').trim())).length;
  return count ? { count, href: '/ops/settings?view=website&s=pathways' } : null;
}

// Wisdom School includes the Meditation Pass: its Curriculum links there instead of listing the meditations
const passFor = (offs, title) => { if (!isWisdom(title)) return null; const o = offs.find(x => /^meditation pass$/i.test(String(x.title || '').trim()) && x.series); return o ? { key: o.series, title: o.title } : null; };

// Copy: what the words already in use could fill in (the year's theme, the landing page's questions, the Email Plan's subject lines). Read only.
async function copyFor(c, events) {
  const shared = sharedPageForTitle(c.title);
  const [themes, promo, own] = await Promise.all([readPlain('Site Annual Themes', { light: true }).catch(() => null), promoFor(c, events),
    shared ? null : landingRows().then(rows => rows.find(r => r.series === c.series && String(r.status).toLowerCase() !== 'linked')).catch(() => null)]);
  const slug = shared?.slug || own?.slug || '';
  const site = slug ? await siteContent(slug) : null;
  return copyProposal({ words: wordsOf(c), theme: themeFor(c.title, (themes?.rows || []).map(r => r.values)), emails: promo.emails,
    page: site?.content ? { name: shared ? `the ${shared.name} page` : 'its landing page', content: site.content } : null });
}

// The faculty plan for this program (Wisdom School's Attention Project), as a preview of what it could fill in; null when there is no such plan
async function fillFor(c) {
  const d = await loadPlan('', { light: true }).catch(() => null);
  if (!d?.plan || !planMatches(d.plan, c.title, c.part_of)) return null;
  return planProposal(d.plan, d.sessions, foundationOf(c));
}

export default async function ProgramPage({ params, searchParams }) {
  const key = decodeURIComponent((await params).id), sp = (await searchParams) || {};
  const user = await opsUser();
  const teacherView = isTeacher(user), staff = isStaff(user), editor = canEditEvents(user);
  if (isPencilId(key)) return staff ? PencilledPage({ id: key, user }) : redirect('/ops/programs'); // a program held as Pencilled (staff only)
  let tasks = [];
  try { tasks = dedupe(await listTasks()); if (teacherView) tasks = visibleTo(user, tasks); } catch { /* the task lists say so when empty */ }
  const find = rows => rows.find(r => r.key === key) || rows.find(r => r.events.some(e => e.sched_id === key || e.id === key));
  let r = find(await readinessRows(user, tasks, { teacherView, weeks: 26 }).catch(() => []));
  r ||= find(await readinessRows(user, tasks, { teacherView, weeks: 104 }).catch(() => []));
  if (r && r.key !== key) redirect(`/ops/programs/${encodeURIComponent(r.key)}${first(sp.tab) ? `?tab=${encodeURIComponent(first(sp.tab))}` : ''}`);
  // The monthly Meditation Mondays programs are gone (Jacob, 18 Dec 2026): an old month's address opens the Meditation Pass, where every Monday is
  if (!r && /^MM-\d{4}-\d{2}$/.test(key)) {
    const pass = (await listOfferings().catch(() => [])).find(o => o.container && o.series && isPassTitle(o.title));
    if (pass) redirect(`/ops/programs/${encodeURIComponent(pass.series)}?step=2`);
  }
  if (!r && staff) {
    // A program made of parts has no sessions of its own, so it has no row above: its page is its entry
    const c = await entryFor(key).catch(() => null);
    if (c?.container) {
      // A program with no sessions of its own (Wisdom School, the Meditation Pass): its events are attached to it, and its Curriculum lists them
      const offs = await listOfferings().catch(() => []), rows = await readinessRows(user, tasks, { teacherView, weeks: 104 }).catch(() => []);
      const evs = rows.flatMap(x => x.events || []);
      const moments = await listMoments().catch(() => []);
      const events = moments.filter(m => keyOf(m.program) === keyOf(key)).map(m => { const e = evs.find(v => v.sched_id === m.sid || v.id === m.sid); return e ? { sid: m.sid, title: e.title || m.title || '', date: e.date || '', time: e.time || '', track: e.track || '', teachers: e.teachers || '', kind: kindLabel(m.kind), kindId: m.kind || 'other', launch: e.launch_date || '' } : null; })
        .filter(Boolean).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
      // The Meditation Pass is its weekly meditations: every Meditation Monday is in its Curriculum, without being attached one by one
      if (isPassTitle(c.title)) {
        const have = new Set(events.map(e => e.sid));
        for (const e of evs) if (String(e.track || '').toUpperCase() === 'MM' && e.sched_id && !have.has(e.sched_id))
          events.push({ sid: e.sched_id, title: e.title || 'Meditation Mondays', date: e.date || '', time: e.time || '', track: 'MM', teachers: e.teachers || '', kind: 'Meditation', kindId: 'meditation', launch: e.launch_date || '' });
        events.sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
      }
      // The programs that live inside this one on Program Design (lib/ops/homes.js): the weekend immersions in Sahṛdaya Upāya, the seasons in a Sādhana School year
      const cats = await listCategories().catch(() => ({ by: new Map(), custom: [] }));
      const homes = homesOf(offs.filter(o => o.container && o.series).map(o => ({ key: o.series, title: o.title })));
      const inside = isPassTitle(c.title) ? [] : rows.filter(x => x.program && homeFor({ ...x, group: groupFor(x, cats.by), series: x.program }, homes) === (c.series || key))
        .map(x => ({ key: x.key, title: x.program_name || x.title, date: x.date, end: x.end_date, count: x.allSessions })).sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const tracks = [...new Set(evs.map(e => String(e.track || '').toUpperCase()).filter(Boolean))].sort();
      const stepQ = Number(first(sp.step) || 0);
      return (
        <Shell user={user} current="programs" eyebrow={<nav className="ops-crumb" aria-label="Breadcrumb"><a href="/ops/programs">Program Design</a><span aria-hidden="true">/</span><span>{c.title}</span></nav>} title={c.title}>
          <Container library={await plusLibrary(c.title)} pass={passFor(offs, c.title)} fill={editor ? await fillFor(c) : null} custom={await listCurriculumTypes().catch(() => [])} entry={c} inside={inside} series={c.series || key} step={first(sp.step) && stepQ >= 0 && stepQ <= 8 ? stepQ : 2} events={events} tracks={tracks} editor={editor} {...(stepQ === 3 && first(sp.step) ? await teachersFor(c, events) : {})} promo={stepQ === 7 && first(sp.step) ? await promoFor(c, events) : null} copy={editor && stepQ === 5 && first(sp.step) ? await copyFor(c, events) : null} />
        </Shell>);
    }
  }
  if (!r) return (
    <Shell user={user} current="programs" title="We can’t find that program">
      <p className="ops-empty">It may be over, or not yours to see. <a href="/ops/programs">Back to everything EP runs</a>, or look in <a href="/ops/programs?show=past">Past events</a>.</p>
    </Shell>);

  const today = todayET(), full = await loadCalendar().catch(() => []);
  const all = (r.program ? full.filter(e => e.series === r.program && !/cancel/i.test(e.status)) : r.events).slice().sort((a, b) => a.date.localeCompare(b.date));
  // upcoming sessions first: a new launch starts on the next one (the Launches wizard offers upcoming sessions)
  const ids = [...all.filter(e => e.date >= today), ...all.filter(e => e.date < today)].map(e => evId(e)).filter(Boolean);
  const catInfo = await listCategories().catch(() => ({ by: new Map(), custom: [] }));
  const group = catInfo.by.get(r.key) || groupOf(r), groupLabel = categoryLabel(group, catInfo.custom);
  const can = { launch: staff, recordings: staff, circle: editor, library: canEditSite(user) };
  const tab = first(sp.tab); // an older ?tab= link opens that part of the page
  const base = `/ops/programs/${encodeURIComponent(key)}`;
  // The builder (staff): the tree is the program's front page; a step opens the part of the page that holds it. Teachers keep their own page.
  const builder = staff && !teacherView;
  const view = ['tree', 'connections', 'timeline', 'checklist'].includes(first(sp.view)) ? first(sp.view) : 'tree';
  const stepQ = first(sp.step) !== '' ? Number(first(sp.step)) : TAB_STEP[tab];
  const step = builder && Number.isInteger(stepQ) && stepQ >= 0 && stepQ <= 8 ? stepQ : null;

  // Launches tied to this program's sessions (read only), and the Email Plan for their counts
  let launch = null;
  if (staff) {
    const l = await readPlain('Launches', { light: true }).catch(() => null);
    const mine = (l?.rows || []).map(x => ({ ...x.values, dates: parse(x.values.dates_json, {}) })).filter(x => x.event_id && ids.includes(String(x.event_id).toUpperCase()));
    launch = mine.find(x => x.status !== 'Done') || mine[0] || null;
  }
  const title = r.title, when = (() => {
    const wd = [...new Set(all.map(e => new Date(`${e.date}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })))];
    const span = all.length > 1 ? `${day(all[0].date)} – ${day(all[all.length - 1].end_date || all[all.length - 1].date, all[all.length - 1].date.slice(0, 4) !== today.slice(0, 4))}` : day(r.date, r.date.slice(0, 4) !== today.slice(0, 4));
    return [`${wd.length === 1 && all.length > 1 ? `${wd[0]}s ` : ''}${span}`, r.events[0]?.time, r.teachers].filter(Boolean).join(' · ');
  })();
  const titleEl = r.program ? <ProgramTitle as="h1" key={`t-${r.key}`} series={r.program} title={title} saved={r.program_name} parent={r.parent} editable={editor} /> : <h1 className="ops-name">{title}</h1>;
  const lp = await landingPageOf(r, all);
  const kinds = launch?.dates?.open ? `Launches ${dayLabel(launch.dates.open, true)} · ` : '';
  const jump = [['modules', 'Sessions'], ...(editor && r.program ? [['settings', 'For every session']] : []), ['ready', 'Is it ready?'], ['tasks', 'Tasks'],
    ...(can.launch ? [['launch', 'Launch']] : []), ...(can.circle ? [['circle', 'Circle']] : []), ...(editor && (r.program || lp?.editable) ? [['landing', 'Landing page']] : []), ...(can.recordings ? [['recordings', 'Recordings']] : []), ...(can.library ? [['library', 'Library']] : [])];
  // "Cancel event" sits at the top for those who edit events: the sessions still to come (all of them for a program)
  const toCancel = editor ? all.filter(e => e.sched_id && e.date >= today).map(e => ({ id: e.sched_id, date: e.date })) : [];
  // The builder's tree: what exists for this program, coloured from the same checks "Is it ready?" runs (nothing is written here)
  let tree = null, planTasks = [], planNow = null;
  // Programs are no longer made of parts (Jacob, 17 Dec 2026): every program uses its own Program Details, Mood board and Copy
  if (builder) {
    const offerings = can.library ? await listOfferings().catch(() => []) : [];
    const se = await readPlain('Program Emails', { light: true }).catch(() => null); // read only: never creates the tab
    const mineRow = r.program && se ? se.rows.find(x => x.values.series === r.program) : null;
    // The Plan: Start date (first session), Launch date and window, and every task of the program, the launch's task steps included
    const plan = planOf(all), lids = (await launchRows({ light: true }).catch(() => [])).filter(l => ids.includes(String(l.event_id || '').toUpperCase())).map(l => l.id);
    planTasks = [...r.tasks, ...tasks.filter(t => lids.includes(eventIdFromTag(t.description)))];
    planNow = plan;
    tree = buildTree({ part: false, kind: groupLabel, r, all, today, lp, launch, plan, planTasks: planTasks.length, mine: libraryFor(r, all, offerings), circleIds: all.filter(e => e.sched_id && inCircle(e)).map(e => e.sched_id),
      studentOn: r.program && se ? mineRow?.values.welcome_state === 'on' : null });
  }
  const onTree = builder && step === null && !['checklist', 'timeline'].includes(view);
  const crumb = (
    <nav className="ops-crumb" aria-label="Breadcrumb"><a href="/ops/programs">Program Design</a><span aria-hidden="true">/</span>{groupLabel && groupLabel !== title && <><span>{groupLabel}</span>{!onTree && <span aria-hidden="true">/</span>}</>}{!onTree && <span>{title}</span>}</nav>);
  // Which kind's workflow its tasks come from (Tasks & Workflows): its track's, or a kind added there
  let kindPick = null;
  if (editor && r.program && all.length) {
    const [assign, names] = await Promise.all([readAssign(), customNames()]);
    const track = String(all[0].track || '').toUpperCase();
    const added = Object.entries(names).filter(([k]) => /^K-/.test(k)).map(([key, name]) => ({ key, name }));
    if (added.length) kindPick = <ProgramKind series={r.program} kind={kindOfEvent(all[0], assign)} track={{ key: track, name: nameOf(track, {}, names) }} kinds={added} />;
  }
  const head = (
    <div className={builder ? 'pd-headside' : 'pg-head-row'}>
      {kindPick}
      {builder ? <span className="pd-count">{tree.ready} of {tree.total} pieces ready</span>
        : <nav className="pg-jump" aria-label="On this page">{jump.map(([k, label]) => <a key={k} href={`#${k}`}>{label}</a>)}</nav>}
      {/* On every view of the program, the builder's overview included, so a session can be taken off without the sheet */}
      {toCancel.length > 0 && <CancelEvent sessions={toCancel} title={title} />}
    </div>);

  // Everything on one page (Jake, 8 Dec 2026: the tabs hid the editing). The sessions are editable straight away; launch, Circle,
  // recordings and the library listing are folded underneath and only load when opened.
  const faculty = editor ? await facultyNames().catch(() => []) : [];
  const sessions = (editor || teacherView) && r.program
    ? <ProgramEditor key={`p-${r.key}-${r.title}-${r.parent}`} series={r.program} reminders={staff && !teacherView} faculty={faculty}
        shown={Object.fromEntries(all.map(e => [evId(e), { teachers: e.teachers || '', host: e.course_host || '' }]))} />
    : teacherView ? <section id="modules" aria-label="Your session"><h2 className="pg-sec">Your session <span className="sub">write or change its title and description, then save</span></h2>
        {all.filter(e => e.sched_id).map(e => <div key={e.sched_id} className="pg-teach-one"><p className="sub">{short(e.date)}{e.time ? ` · ${e.time}` : ''}</p><SessionEditor id={e.sched_id} date={e.date} title={e.title} /></div>)}</section>
    : <section id="modules" aria-label="Sessions"><h2 className="pg-sec">Sessions</h2><SessionsTable reminders={staff} programHost={hostOf(all).shared}
        rows={all.map(e => ({ id: evId(e), when: short(e.date), title: e.module_title || e.title, teachers: e.teachers || '', host: e.course_host || '' }))} /></section>;
  const oneSession = editor && (
    <details className="ops-done pg-one-session" open={!r.program || undefined}>
      <summary>{r.program ? 'Move, cancel or change everything about one session' : 'Change this session'}</summary>
      <EventEditor key={r.key} label={r.program ? 'Edit one session' : undefined} sessions={r.events.filter(e => e.sched_id).map(e => ({ id: e.sched_id, date: e.date, track: e.track, label: `${short(e.date)} · ${e.title}` }))} />
    </details>);

  const folds = [];
  if (can.launch) {
    // "New launch" starts from what the program already knows (playbook, dates, landing page, enrolment tag), so nothing is typed twice.
    // No sign-up link on the sessions: the program's /lp/ page from the website's feed stands in.
    const prefill = launchPrefill({ title, group, track: r.track, sessions: all, full, today, evId });
    if (!prefill.landing_url && lp) { prefill.landing_url = lp.url; prefill.filled = [...(prefill.filled || []), `Landing page: ${lp.url}`]; prefill.unfilled = (prefill.unfilled || []).filter(x => x !== 'the landing page link'); }
    folds.push(<Fold key="launch" id="launch" title="Launch" sub={launch ? `${launch.name} · ${launch.status || 'Planning'}` : 'No launch yet'} open={tab === 'launch'}>
      <Launches scope={{ eventIds: ids, name: title, base: `${base}?tab=launch`, prefill }} /></Fold>);
  }
  if (can.circle) {
    const cids = all.filter(e => e.sched_id && inCircle(e)).map(e => e.sched_id);
    folds.push(<Fold key="circle" id="circle" title="Circle" sub={cids.length ? `${cids.length} session${cids.length === 1 ? '' : 's'} taught in Circle` : 'Not taught in Circle'} open={tab === 'circle'}>
      {cids.length ? <CirclePanel key={`c-${r.key}`} ids={cids} />
        : <p className="ops-empty">None of this program’s sessions are taught in Circle. A session’s “Where it happens” setting (under “Move, cancel or change everything about one session”) decides that.</p>}</Fold>);
  }
  // What the students get: the welcome email and a reminder an hour before each session, set up when the program was made (lib/ops/studentemails.js)
  if (staff && r.program) folds.push(<Fold key="se" id="student-emails" title="Student emails" sub="The welcome email, and a reminder an hour before each session" open={tab === 'student-emails'}>
    <StudentEmails series={r.program} /></Fold>);
  if (can.recordings) folds.push(<Fold key="rec" id="recordings" title="Recordings" sub="Replays of these sessions" open={tab === 'recordings'}><Media only={ids} /></Fold>);
  // The program's landing page: every word, picture, price and link, edited here and shown on the website (lib/ops/landing.js)
  const shared = sharedPageOf(r); // Living Room Lectures: one page for every lecture, its words edited here
  if (editor && shared) folds.push(<Fold key="lp" id="landing" title="Landing page" sub={`${shared.url.replace(/^https?:\/\/(www\.)?/, '')} · ${shared.note}`} open={tab === 'landing'}>
    <LandingEditor key={`lp-${shared.slug}`} series={shared.series} slug={shared.slug} /></Fold>);
  const lpOwner = shared ? '' : r.program || (lp?.editable ? r.events.find(e => e.sched_id)?.sched_id : '');
  if (editor && lpOwner) folds.push(<Fold key="lp" id="landing" title="Landing page" sub={lp ? `${lp.url.replace(/^https?:\/\/(www\.)?/, '')}${lp.editable ? '' : ' · written in code'}` : 'Start one here'} open={tab === 'landing'}>
    {lp && !lp.editable ? <p className="ops-empty">This program’s page (<a href={lp.url} target="_blank" rel="noopener">{lp.url}</a>) is written in the website’s code, so it’s changed there. Pages made here, like The Many Faces of Kālī, can be edited word by word.</p>
      : <LandingEditor key={`lp-${r.key}`} series={lpOwner} slug={lp?.editable && !lp.series ? lp.slug : ''} />}</Fold>);
  if (can.library) folds.push(<Fold key="lib" id="library" title="Course Library & Circle" open={tab === 'library'}>{await Library({ r, all, group })}</Fold>);

  // Wisdom School's yearly teacher plan (Teachers › Faculty plan), shown read-only when this program is the one the plan is for
  const planFor = staff && !teacherView && canEditEvents(user) && r.program ? await loadPlan('', { light: true }).catch(() => null) : null;
  const planOk = planFor?.plan && planMatches(planFor.plan, title, '');
  const planCard = planOk ? (() => { const d = planFor;
    return (<section className="pg-card" aria-label="Faculty plan">
      <div className="pg-card-head"><h2>Faculty plan</h2><a href={`/ops/teachers?view=planning&plan=${encodeURIComponent(d.plan.id)}`}>Open the plan</a></div>
      <p className="sub">{d.plan.name}</p>
      <dl className="pg-dl"><dt>Lecture dates</dt><dd>{d.board.filter(x => x.placed).length} of {d.board.length} have a teacher placed</dd>
        <dt>Invitations</dt><dd>{d.people.filter(x => x.sent_at).length} sent, {d.people.filter(x => x.replied_at).length} replied</dd>
        <dt>This week</dt><dd>{d.steps.length ? `${d.steps.length} step${d.steps.length === 1 ? '' : 's'} waiting` : 'Nothing waiting'}</dd></dl>
    </section>); })() : null;
  const props = { r, all, user, tasks, today, launch, staff, teacherView, editor, base, full, lp, sessions, oneSession, folds, plan: planNow,
    facultyCard: <>{<Faculty all={all} staff={staff} teacherView={teacherView} />}{planCard}</>, isPart: false };
  if (!builder) return (
    <Shell user={user} current="programs" eyebrow={crumb} titleEl={titleEl} desc={when} head={head}>
      {await Overview(props)}
    </Shell>);

  const bar = <div className="pd-bar"><ViewTabs base={base} view={step !== null ? '' : view} /><Legend /></div>;
  // Part of, the category and Save as a template are not on the boards: they sit at the foot of the page
  const tools = <div className="pd-tools">{editor && <div className="pt-partline"><CategoryPick k={r.key} current={catInfo.by.get(r.key) || ''} options={allCategories(catInfo.custom)} guessed={categoryLabel(groupOf(r), catInfo.custom)} /></div>}{editor && r.program && <div className="pt-partline"><SaveTemplate series={r.program} suggest={r.title || ''} /></div>}</div>;
  const bd = (d, y) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(y ? { year: 'numeric' } : {}), timeZone: 'UTC' }).replace(',', '');
  const treeDesc = [planNow?.launch ? `Launches ${bd(planNow.launch, true)}` : '', `first session ${bd(planNow?.start || r.date)}`, planNow?.window ? `${planNow.window}-month plan` : ''].filter(Boolean).join(' · ');
  const desc = builder && ['tree', 'connections', 'timeline'].includes(view) && step === null ? treeDesc : onTree ? treeDesc : when;
  const withRail = (node, cur) => (
    <div className="pd-layout"><Rail base={base} steps={tree.steps} nowN={tree.nowN} current={cur} onOverview={cur === null} /><div className="pd-body">{node}</div></div>);
  let content;
  if (view === 'connections' && step === null) {
    const nav = new Set(navFor(user).map(i => i.key)), has = k => nav.has(k);
    const L = (k, name, href, line1, line2, tone = 'pine') => has(k) && { name, href, line1, line2, tone };
    const t = n => tree.steps.find(x => x.n === n);
    const openT = r.tasks.filter(x => !x.completed), lateT = openT.filter(x => x.due && x.due < today).length;
    const openLine = `${openT.length} open task${openT.length === 1 ? '' : 's'}${lateT ? `, ${lateT} late` : ''}`;
    const piece = (n, lab) => t(n)?.pieces.find(p => p.label.startsWith(lab));
    const postsP = piece(5, 'Social posts');
    const emailsP = piece(5, 'Promo emails');
    const left = [L('home', 'This Week', '/ops', openLine, `${all.length} session${all.length === 1 ? '' : 's'} on the calendar`, 'pine'),
      L('teachers', 'Teacher Outreach', '/ops/teachers', r.teachers || 'No teacher yet', '', 'pine'),
      L('programs', 'Student reminders', '/ops/programs?view=reminders', 'Welcome and one-hour reminders', '', 'pine'),
      L('landing-pages', 'Landing Pages', '/ops/landing-pages', lp ? lp.url.replace(/^https?:\/\/(www\.)?[^/]+/, '') : 'No page yet', '', 'green'),
      L('course-library', 'Course Library', '/ops/course-library', t(6)?.pieces.find(p => p.label === 'Library card')?.state === 'done' ? 'Library card made' : 'Library card to do', 'linked, not absorbed', 'green')].filter(Boolean);
    const right = [L('campaigns', 'Launches', '/ops/emails?view=launches', launch ? `${launch.name}${launch.status ? ` · ${launch.status}` : ''}` : 'No launch yet', '', 'terra'),
      L('publish', 'Social Media', '/ops/publish', postsP ? `${postsP.label.replace('Social posts', 'Posts')} · ${postsP.state === 'done' ? 'all approved' : 'waiting for approval'}` : 'Posts wait here for approval', '', 'terra'),
      L('ads', 'Ad Campaigns', '/ops/campaigns', 'Ads for this program', '', 'terra'),
      L('youtube', 'YouTube', '/ops/youtube', 'Replays and clips', '', 'terra'),
      L('helpdesk', 'Customer Service', '/ops/helpdesk', 'Questions from students', '', 'terra'),
      L('quiz', 'Practice Report', '/ops/quiz', 'How students practise', '', 'terra')].filter(Boolean);
    content = <>{bar}<Connections title={title} left={left} right={right}
      outside={[{ name: 'Kit', line: emailsP && /\d/.test(emailsP.label) ? `tag, ${emailsP.label.replace(/\D+/g, ' ').trim()} promo emails` : 'email' }, { name: 'Circle', line: 'community, live streams' }, { name: 'Zoom', line: 'live sessions' }, { name: 'Meta', line: 'ads' }, { name: 'Website', line: 'embodiedphilosophy.com' }]} /><ConnectionNotes /></>;
  } else if (step === 0 || (step === null && view === 'timeline')) {
    content = <>{bar}{withRail(planNow ? <Plan series={r.program} plan={planNow} tasks={planTasks} today={today} editable={editor && !!r.program} teachers={r.teachers} /> : <p className="ops-empty">This program has no sessions yet.</p>, step === 0 ? 0 : null)}</>;
  } else if (step === 1 && r.program) {
    const entry = await entryFor(r.program);
    const fo = foundationOf(entry || {});
    if (!fo.title) fo.title = title;
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 1 · Program Details</h1></div>
        <a className="pf-next" href={`${base}?step=2`}>Next: structure →</a></div>
      {<Foundation base={base} series={r.program} start={fo} startUpdated={entry?.updated_at || ''} editable={editor} />}
    </>, 1)}</>;
  } else if (step === 6 && r.program) {
    const entry = await entryFor(r.program);
    const page = await landingFor(lpOwner || r.program, lp?.slug || '').catch(() => null);
    const edit = folds.filter(f => ['landing', 'library'].includes(f.props.id)).map(f => cloneElement(f, { open: true, scroll: false }));
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 6 · Pages, checkout and after-purchase</h1></div>
        <a className="pf-next" href={`${base}?step=7`}>Next: promotion →</a></div>
      <div className="pp">
        <Pages title={title} entry={entry} mods={modulesOf(all)} page={page} tag={[...new Set(all.flatMap(e => e.enrolled_tags || []))][0] || ''} previewUrl={page?.preview || ''} pageUrl={page?.url || lp?.url || ''} base={base} />
        <div className="ops-wsp pg-one">{edit}</div>
      </div>
    </>, 6)}</>;
  } else if (step === 4 && r.program) {
    const entry = await entryFor(r.program);
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 4 · Mood board &amp; pictures</h1></div>
        <a className="pf-next" href={`${base}?step=5`}>Next: copy →</a></div>
      {r.program && <MadeBy series={r.program} part="mood" current={entry?.made_by?.mood || 'teacher'} updated={entry?.updated_at || ''} editable={editor} />}
      {<Mood series={r.program} start={moodOf(entry || {})} startUpdated={entry?.updated_at || ''} editable={editor} />}
    </>, 4)}</>;
  } else if (step === 5 && r.program) {
    const entry = await entryFor(r.program);
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 5 · Copy</h1></div>
        <a className="pf-next" href={`${base}?step=6`}>Next: pages →</a></div>
      {r.program && <MadeBy series={r.program} part="copy" current={entry?.made_by?.copy || 'teacher'} updated={entry?.updated_at || ''} editable={editor} />}
      {<Words series={r.program} start={wordsOf(entry || {})} startUpdated={entry?.updated_at || ''} editable={editor} />}
    </>, 5)}</>;
  } else if (step === 3 && r.program) {
    content = <>{bar}{withRail(await TeacherStep({ r, all, title, base, editor, today, plan: planNow, sp }), 3)}</>;
  } else if (step === 2 && r.program) {
    const entry = await entryFor(r.program);
    const mods = modulesOf(all), profiles = await getTeachers().catch(() => []);
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 2 · Curriculum</h1></div>
        <a className="pf-next" href={`${base}?step=3`}>Next: teachers →</a></div>
      {editor && entry && (fill => fill && <FillFromPlan series={r.program} proposal={fill} curriculum={curriculumOf(entry)} updated={entry.updated_at || ''} />)(await fillFor(entry))}
      {<Curriculum wisdom={isWisdom(entry?.title || title)} library={await plusLibrary(entry?.title || title)} pass={passFor(await listOfferings().catch(() => []), entry?.title || title)} old={isOldCurriculum(entry)} series={r.program} start={curriculumOf(entry || {})} custom={await listCurriculumTypes().catch(() => [])} startUpdated={entry?.updated_at || ''} editable={editor} />}
      <Structure series={r.program} mods={mods} opens={entry?.opens || ''} teachers={teachersOf(mods, profiles)} forget={FORGET.map((_, i) => !!(entry?.forget || [])[i])} editable={editor} names={editor ? await facultyNames().catch(() => []) : []} />
    </>, step)}</>;
  } else if ((step === 7 || step === 8) && r.program) {
    const entry = await entryFor(r.program);
    const edit = folds.filter(f => (step === 7 ? ['launch'] : ['student-emails', 'recordings']).includes(f.props.id)).map(f => cloneElement(f, { open: true, scroll: false }));
    content = <>{bar}{withRail(<>
      <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Steps 7–8 · Promotion, delivery and after</h1></div>
        <a className="pf-next" href="#launch">Review and go live →</a></div>
      <Promotion entry={entry} mods={modulesOf(all)} plan={planNow} launch={launch} tag={[...new Set(all.flatMap(e => e.enrolled_tags || []))][0] || ''} lp={lp}
        teachers={all.filter(e => names(e.teachers).length).length} tasks={planTasks.length} />
      <div className="ops-wsp pg-one">{edit}</div>
    </>, step)}</>;
  } else if (step !== null) {
    content = <>{bar}{withRail(await Overview({ ...props, part: step }), step)}</>;
  } else if (view === 'checklist') {
    content = <>{bar}{withRail(await Overview({ ...props }), null)}</>;
  } else {
    content = <>{bar}{withRail(<><Tree base={base} title={title} sub={`${all.length} session${all.length === 1 ? '' : 's'}${r.teachers ? ` · ${r.teachers}` : ''}`} steps={tree.steps} /><TreeNote /></>, null)}</>;
  }
  return (
    <Shell user={user} current="programs" eyebrow={crumb} titleEl={titleEl} desc={desc} head={head}>
      {content}{tools}
    </Shell>);
}

// Step 3 · Teachers (board PDTeacher): the onboarding steps with due dates, set up here. Inviting starts from here and the conversation then lives in Teacher Outreach.
async function TeacherStep({ r, all, title, base, editor, today, plan, sp }) {
  const entry = await entryFor(r.program), mods = modulesOf(all);
  const people = teachersOf(mods, await getTeachers().catch(() => []));
  const pick = people.find(p => p.name === first(sp.t)) || people[0] || null;
  const invites = (await loadInvites().catch(() => [])).filter(i => i.offering === `series:${r.program}` && i.status !== 'cancelled');
  const mine = pick ? invites.find(i => String(i.name).trim().toLowerCase() === pick.name.toLowerCase()) : null;
  const steps = stepsOf({ invite: mine, checks: r.checks, mods, launch: plan?.launch || r.date, saved: entry?.onboard_due || {}, made: entry?.made_by || {}, today });
  const inbox = '/ops/teachers?view=invitations';
  const thread = mine ? `${inbox}&e=${encodeURIComponent(mine.email)}` : invites.length ? `${inbox}&p=${encodeURIComponent(title)}` : '';
  return (<>
    <div className="pf-head"><div><a href={base} className="pf-back">← {title}</a><h1>Step 3 · Teacher onboarding · what {pick ? pick.name.split(' ')[0] : 'your teacher'} sees</h1></div>
      <div className="pt-btns">{editor && <a className="pf-next" href={`${inbox}&for=${encodeURIComponent(`series:${r.program}`)}`}>{invites.length ? 'Write to another teacher' : 'Write to a teacher'}</a>}
        {thread && <a className="pt-ghost" href={thread}>Open the thread in Teacher Outreach</a>}
        <a className="pt-ghost" href="/teach" target="_blank" rel="noreferrer">See the teacher’s page</a></div></div>
    {people.length > 1 && <div className="pt-who">{people.map(p => <a key={p.name} className={p.name === pick.name ? 'on' : undefined} href={`${base}?step=3&t=${encodeURIComponent(p.name)}`}>{p.name}</a>)}</div>}
    {!pick && <p className="pt-note">No teacher is named on this program yet. Invite one and their conversation opens in Teacher Outreach; the steps below are what they’ll go through.</p>}
    {pick && !mine && <p className="pt-note">{pick.name} hasn’t been invited here yet. The invitation starts the conversation in Teacher Outreach.</p>}
    <Onboarding series={r.program} name={pick?.name || ''} title={title} steps={steps} startUpdated={entry?.updated_at || ''} editable={editor} today={today} />
  </>);
}

// part: undefined = the whole page in one go (teachers, anyone not using the builder, and the builder's Checklist tab); a number = that step of the builder
async function Overview({ r, all, user, tasks, today, launch, staff, teacherView, editor, base, full, lp, sessions, oneSession, folds, facultyCard, isPart, plan, part }) {
  // Enrolled = people carrying the program's Enrolled Tag in Kit (the biggest tag if there are several). Staff only; Kit is only read.
  const tagsOf = [...new Set(r.events.flatMap(e => e.enrolled_tags || []))];
  const counts = staff && kitConfigured() && tagsOf.length ? await tagCounts(tagsOf).catch(() => ({})) : {};
  const ns = tagsOf.map(t => counts[t.toLowerCase()]).filter(n => n != null), enrolled = ns.length ? Math.max(...ns) : null;
  const doors = launch?.dates?.open || '';
  const titleDue = r.checks.filter(c => c.key === 'title' && !c.ready).map(c => c.due).sort()[0] || '';
  const titled = all.filter(e => e.module_title || ((!r.program || isPart) && e.public_title)).length; // a weekly sit in a part (a month of Meditation Mondays) is named by its public title, not a module title
  const taught = all.filter(e => names(e.teachers).length).length;
  const teacherLate = r.checks.some(c => c.key === 'teacher' && !c.ready && c.due < today);
  const first = r.date;
  const cards = [
    doors && doors >= today ? { l: 'Days to doors open', n: between(today, doors), c: day(doors, true) }
      : first > today ? { l: 'Days to the first session', n: between(today, first), c: day(first, true) }
      : { l: 'Sessions so far', n: `${all.filter(e => e.date <= today).length} / ${all.length}`, c: r.end_date >= today ? 'Running now' : 'All done' },
    { l: 'Sessions titled', n: `${titled} / ${all.length}`, c: titleDue ? `due ${day(titleDue)}` : titled === all.length ? 'all titled' : '', late: titleDue && titleDue < today },
    { l: 'Sessions with a teacher', n: `${taught} / ${all.length}`, c: taught === all.length ? 'everyone named' : `${all.length - taught} still to name`, late: teacherLate },
    ...(staff ? [{ l: 'Enrolled', n: enrolled ?? '—', c: enrolled != null ? 'in Kit' : tagsOf.length ? 'Kit has no count yet' : 'no Kit tag yet' }] : []),
  ];
  const steps = readyChecks(r.checks, today);
  const teamAll = await loadTeam().catch(() => []);
  const roleNames = {};
  for (const m of teamAll) for (const x of m.roles) (roleNames[x] ||= []).push(m.name);
  const teamNames = teamAll.filter(m => String(m.type).toLowerCase() !== 'teacher').map(m => m.name);
  const hostNames = [...new Set([...(roleNames['Course Host'] || []), ...teamNames])];
  // Join / registration / website, as the old drawer showed them
  const cal = await loadCalendar().catch(() => []), upcoming = await upcomingMeetings();
  // The link shown (and edited here) is the next session's: today's or the soonest still to come
  const ev0 = all.find(e => e.sched_id && (e.end_date || e.date) >= today) || r.events[0], zoom = await joinUrlFor(ev0, seriesLinksOf(cal), upcoming, today);
  const circle = inCircle(ev0), emails = [...new Set(r.events.flatMap(e => emailsOf(e)))];
  const registration = ev0.registration_url || lp?.checkoutUrl || '';
  const missing = r.program ? r.checks.filter(c => !c.ready).sort((a, b) => a.due.localeCompare(b.due)) : [];
  const whole = part === undefined, num = typeof part === 'number';
  const showTiles = whole, showEdit = whole || part === 1 || part === 2, showSide = whole || part === 1 || part === 2 || part === 6 || part === 7;
  const showTwo = part === 3;
  const foldIds = whole ? null : { 2: ['circle'], 6: ['landing', 'library'], 7: ['launch'], 8: ['student-emails', 'recordings'] }[part] || [];
  const shownFolds = (foldIds ? folds.filter(f => foldIds.includes(f.props.id)).map(f => cloneElement(f, { open: true, scroll: false })) : folds);
  if (num && !STEPS[part].built) return (
    <div className="ops-wsp pg-one"><section className="pg-card pd-soon"><div className="pg-card-head"><h2>{STEPS[part].name}</h2><span className="ops-status none">Coming soon</span></div>
      <p className="ops-empty">This step is built in a later update. Until then, nothing is lost: what it will hold is made on the other pages, and it shows on the tree once it exists.</p></section></div>);
  const tasksCard = (
    <section id="tasks" className="pg-card" aria-label="Tasks">
      <div className="pg-card-head"><h2>Tasks</h2><span className="sub">{r.done} of {r.total} done</span></div>
      <TaskList tasks={r.tasks.filter(t => !t.completed).sort((a, b) => (a.due || '9').localeCompare(b.due || '9'))} showWho={!teacherView} team={teamNames} roleNames={roleNames} short
        empty={r.total ? 'Everything is done.' : 'No tasks yet. The daily job makes them about four weeks ahead.'} />
      {r.done > 0 && <details className="ops-done"><summary>Done ({r.done})</summary><TaskList tasks={r.tasks.filter(t => t.completed)} showWho={!teacherView} short done empty="" /></details>}
    </section>);
  const dm = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dfull = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace(',', '');
  const began = plan?.launch && plan.window ? workStarts(plan.launch, plan.window) : '';
  return (
    <div className="ops-wsp pg-one">
      {showTiles && <div className="ops-tiles" role="list">
        {cards.map(c => <div key={c.l} role="listitem" className={`ops-tile${c.late ? ' late' : ''}`}><span className="l">{c.l}</span><span className="n">{c.n}</span><span className="l sub">{c.c || ' '}</span></div>)}
      </div>}
      {whole && staff && plan?.launch && (
        <section className="pg-plan" aria-label="Plan">
          <div><h2>Plan</h2><p>Launch {dfull(plan.launch)}{plan.window ? ` · ${plan.window}-month plan (work ${began && began > today ? 'begins' : 'began'} ${dm(began)})` : ''}</p></div>
          <a className="ph-btn" href={`${base}?step=0`}>Open the plan</a>
        </section>)}
      {(showEdit || showSide) && <div className="pg-main">
        {showEdit && <div className="pg-edit">
          {sessions}
          {part !== 1 && oneSession}
        </div>}
        {showSide && <aside className="pg-side">
        <section id="ready" className="pg-card" aria-label="Is it ready?">
          <div className="pg-card-head"><h2>Is it ready?</h2><span className={`ops-status ${{ red: 'risk', amber: 'soon', green: 'ok', grey: 'none' }[r.status]}`}>{labelOf(r)}</span></div>
          {steps.length === 0 ? <p className="ops-empty">Nothing to check yet.</p> : (
            <ul className="pg-ready">{steps.map(s => <li key={s.label}><span>{s.label}{s.detail && <span className="sub"> · {s.detail}</span>}</span><span className={`ops-status ${s.cls}`}>{s.word}</span></li>)}</ul>)}
          {missing.length > 0 && (
            <details className="ops-done">
              <summary>{missing.length} missing across the sessions</summary>
              <ul className="ops-checks">{missing.map((c, i) => (
                <li key={i} className={c.due < today ? 'late' : 'todo'}><span className="mk" aria-hidden="true" />
                  <span>{c.label}<span className="sub"> · {short(c.event.date)} · {c.detail ? `${c.detail}, ` : ''}due {short(c.due)}{c.field && editor ? ' · fix it in Sessions above' : ''}</span></span></li>))}</ul>
            </details>)}
        </section>
        {whole && facultyCard}
        {whole && tasksCard}
        <section className="pg-card" aria-label="Links">
          <div className="pg-card-head"><h2>Links</h2></div>
          <dl className="pg-dl">
            <dt>Join</dt><dd>{editor && ev0.sched_id ? <ZoomLink key={ev0.sched_id} id={ev0.sched_id} link={circle ? '' : zoom} recipients={emailsOf(ev0)} series={!!ev0.series && all.length > 1} title={r.title}
                own={!!ev0.series && all.length > 1 && zoomMode(ev0.zoom) === 'one-off'} circle={circle} circleLink={circle ? zoom : ''}
                missing={all.filter(e => e.sched_id && !/cancel/i.test(e.status || '') && (e.end_date || e.date) >= today && !zoomLinkOf(e)).length} />
              : zoom ? <>{circle ? 'Circle: ' : ''}<a href={zoom} target="_blank" rel="noopener">{zoom}</a></> : circle ? 'Circle live stream: the event isn’t made yet' : 'Zoom link not set yet'}</dd>
            {r.program && !teacherView && <><dt>Course host</dt><dd><CourseHost series={r.program} {...hostOf(all)} editable={editor} suggestions={hostNames} /></dd></>}
            <dt>Registration</dt><dd>{registration ? <a href={registration} target="_blank" rel="noopener">{registration}</a> : '—'}{!ev0.registration_url && registration && <span className="sub"> · the landing page’s checkout</span>}</dd>
            <dt>Landing page</dt><dd>{lp ? <a href={lp.url} target="_blank" rel="noopener">{lp.url.replace(/^https?:\/\/(www\.)?/, '')}</a> : '—'}</dd>
            <dt>Website</dt><dd>{ev0.website ? <a href={`${SITE}/events`} target="_blank" rel="noopener">Listed on /events</a> : 'Not on the events list'}</dd>
            {!teacherView && emails.length > 0 && <><dt>Reminders go to</dt><dd>{emails.join(', ')}</dd></>}
          </dl>
        </section>
          {launch && (
            <section className="pg-card" aria-label="Launch timeline">
              <div className="pg-card-head"><h2>Launch: {launch.name}</h2><a href={`${base}?tab=launch&id=${launch.id}`}>Open launch</a></div>
              <LaunchTimeline id={launch.id} />
            </section>)}
        </aside>}
      </div>}
      {showTwo && <div className="pg-two">
        {tasksCard}
        {facultyCard}
      </div>}
      {shownFolds}
    </div>);
}

function Faculty({ all, staff, teacherView }) {
  const by = new Map();
  for (const e of all) for (const n of names(e.teachers)) by.set(n, [...(by.get(n) || []), e]);
  const none = all.filter(e => !names(e.teachers).length);
  const emails = [...new Set(all.flatMap(e => emailsOf(e)))];
  return (
    <section className="pg-card" aria-label="Faculty">
      <div className="pg-card-head"><h2>Who teaches</h2>{staff && <a href="/ops/teachers">Open Teachers</a>}</div>
      {by.size === 0 ? <p className="ops-empty">No teacher is named yet.</p> : (
        <table className="pg-table"><thead><tr><th>Teacher</th><th>Sessions</th></tr></thead>
          <tbody>{[...by.entries()].map(([n, es]) => <tr key={n}><td><b>{n}</b></td><td className="pg-fac">{es.length} of {all.length}: {es.map(e => short(e.date)).join(' · ')}</td></tr>)}</tbody></table>)}
      {none.length > 0 && <p className="sub pg-gap">Still to name: {none.map(e => short(e.date)).join(' · ')}. Add a teacher on that session above.</p>}
      {!teacherView && emails.length > 0 && <dl className="pg-dl"><dt>Reminders go to</dt><dd>{emails.join(', ')}</dd></dl>}
    </section>);
}

async function Library({ r, all, group }) {
  const offerings = await listOfferings().catch(() => []);
  const mine = libraryFor(r, all, offerings);
  const ev0 = all.find(e => e.sched_id);
  const AREAS = [['website', 'Website'], ['library', 'Member Library'], ['circle', 'Circle']];
  return (
    <div className="ops-wsp">
      <section className="pg-card" aria-label="Library listing">
        <div className="pg-card-head"><h2>Course Library & Circle</h2><a href="/ops/course-library">Open the Course Library</a></div>
        {mine.length === 0 ? (<>
          <p className="ops-empty">This program has no Course Library entry yet. The entry is one form for its card on the website, its place in the member Library, and its home in Circle.</p>
          <MakeEntry series={r.program || ev0?.sched_id || ''} title={r.program_name || r.title} track={r.track || ev0?.track || ''} teachers={r.teachers || ''} start={ev0?.date || ''} />
        </>) : mine.map(o => {
          const miss = missingByArea(o);
          return (
            <div key={o.offering_id} className="pg-entry">
              <p><b>{o.title || r.title}</b> <span className={`ops-status ${o.status === 'published' ? 'ok' : 'none'}`}>{o.status === 'published' ? 'Live on the website' : o.library === 'only' ? 'Library only' : 'Being built'}</span>{' '}
                <a className="chip" href={`/ops/programs/library/${encodeURIComponent(o.offering_id)}`}>Open the form</a></p>
              <CircleHome id={o.offering_id} initial={o.circle_home || ''} />
              <ul className="pg-ready">{AREAS.map(([k, l]) => <li key={k}><span><b>{l}</b>{miss[k].length > 0 && <span className="sub"> · {miss[k].join(' · ')}</span>}</span>
                <span className={`ops-status ${miss[k].filter(x => !/\(optional\)|until then/.test(x)).length ? 'soon' : 'ok'}`}>{miss[k].filter(x => !/\(optional\)|until then/.test(x)).length ? 'Missing things' : 'Ready'}</span></li>)}</ul>
            </div>);
        })}
      </section>
    </div>);
}
