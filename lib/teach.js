import { readRange, writeRange, appendRows, toObjects, colLetter } from './google';
import { loadCalendar, loadTemplates, loadTeam, PROFILES_TAB } from './calendar';
import { todayET, emailsOf } from './events';
import { addDays, eventIdFromTag, names } from './ops/tasks';
import { listTasks, completeTask } from './ops/taskstore';
import { photoKey, getAllTeachers } from './content';

// Teacher onboarding data lives in two tabs of the EP-Programming-Calendar sheet (CALENDAR_SHEET_ID):
//   Teachers: one row per teacher (keyed by email)
//   Course Pages:     one row per offering (keyed by offering = the Master Schedule Series, or the event ID)
const SHEET = () => process.env.CALENDAR_SHEET_ID;
export const PROFILE_COLS = ['email', 'name', 'role', 'bio', 'photo_url', 'status', 'updated_on', 'onboarded_on', 'onb_skip', 'onb_sessions', 'onb_returning', 'onb_draft', 'onb_terms', 'onb_offer'];
// The onboarding steps staff have left out for one teacher (Dec 18 2026), on their Teachers row: onb_skip, step keys joined with " | ".
// Welcome and the closing "All set" (which marks them onboarded) can't be left out by design: All set is always there; Welcome can be.
export const SKIPPABLE = ['welcome', 'agreement', 'profile', 'course', 'space', 'promote', 'dashboard', 'emails'];
// "circle" was the Teaching space step's key before it held the Zoom link too (Dec 19 2026)
export const skipsOf = p => String(p?.onb_skip || '').split('|').map(s => s.trim().toLowerCase()).map(k => k === 'circle' ? 'space' : k).filter(k => SKIPPABLE.includes(k));
export const PAGE_COLS = ['offering', 'slug', 'track', 'teacher_emails', 'title', 'subtitle', 'summary', 'explore', 'audience',
  'readings_mode', 'readings', 'promo_1', 'promo_2', 'promo_3', 'promo_clip', 'status', 'submitted_on',
  'circle_space_id', 'circle_status', 'live_notified_on', 'onb_drop', 'onb_program', 'onb_page_url', 'onb_circle', 'onb_zoom', 'onb_mode', 'onb_titles', 'onb_promo', 'onb_promo_sets', 'onb_promo_words'];
// Each offering's onboarding, set in Ops (Dec 18 2026) on its Course Pages row: onb_drop (what the teacher doesn't owe, task names joined
// with " | "), onb_program (the program name they see), onb_page_url (the offering already has its page: the course page steps are skipped
// and this link is shown), onb_circle ("off": no Circle step; they teach on Zoom)
export const ONB_COLS = ['onb_drop', 'onb_program', 'onb_page_url', 'onb_circle'];
// Settings for one teacher in one offering (Dec 19 2026, Jake: "I don't want to save for all of open sessions or all of practicum, I just want
// to save for this"), on their Teachers row (onb_offer, JSON keyed by offering): program (the name they see), drop (what they don't owe), zoom and
// circle ('off'/'on'/''), each only when set for them; and their teaching assignment: summary (its title), description and docs ([{ name, url }]);
// hide: left out of this onboarding (unticked in Ops, Dec 19 2026): they still teach it and get its reminders, onboarding just doesn't ask about it.
// The program's own settings (its Course Pages row) hold for every teacher without their own.
export const OWN_KEYS = ['program', 'drop', 'zoom', 'circle'];
const text = (v, n) => String(v ?? '').trim().slice(0, n);
export function cleanOffer(x = {}) {
  const out = {};
  if (x.program !== undefined) out.program = text(x.program, 80);
  if (x.drop !== undefined) out.drop = (Array.isArray(x.drop) ? x.drop : []).map(d => text(d, 120).replace(/\|/g, '/')).filter(Boolean).slice(0, 30);
  for (const k of ['zoom', 'circle']) if (x[k] !== undefined) out[k] = ['on', 'off'].includes(x[k]) ? x[k] : '';
  if (x.summary) out.summary = text(x.summary, 300);
  if (x.description) out.description = text(x.description, 4000);
  if (x.hide === true) out.hide = true;
  if (x.apart === true) out.apart = true;
  if (x.join) out.join = text(x.join, 200);
  const docs = (Array.isArray(x.docs) ? x.docs : []).map(d => ({ name: text(d?.name, 140), url: text(d?.url, 600) })).filter(d => d.name && /^https:\/\/\S+$/.test(d.url)).slice(0, 20);
  if (docs.length) out.docs = docs;
  return out;
}
export function parseOffers(raw) {
  try { const o = JSON.parse(String(raw || '')); return o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cleanOffer(v)])) : {}; }
  catch { return {}; }
}
// One request, several offerings (Dec 19 2026, Jake: "Two Tongues is a single Workshop with two sessions"): offerings with the same title starting
// within a week of each other (Two Tongues as an Open Session on the Saturday and a Practicum on the Sunday) are one item in onboarding.
// Staff can join others (join: the same token on each) or keep same-titled ones apart (apart). → { [offering key]: group id }
const titleKey = o => String(o.talk || o.title || '').toLowerCase().replace(/\s*[—–:(].*$/, '').replace(/[^a-z0-9]+/g, ' ').trim();
export function groupOfferings(offs = [], own = {}) {
  const out = {}, days = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
  for (const o of offs) if (own[o.key]?.join) out[o.key] = `join:${own[o.key].join}`;
  const free = offs.filter(o => !out[o.key] && !own[o.key]?.apart).sort((a, b) => String(a.start).localeCompare(String(b.start)));
  for (const o of free) {
    if (out[o.key]) continue;
    out[o.key] = o.key;
    const k = titleKey(o);
    if (!k) continue;
    for (const x of free) if (!out[x.key] && titleKey(x) === k && days(x.start, o.start) <= 7) out[x.key] = o.key;
  }
  for (const o of offs) out[o.key] ||= o.key;
  return out;
}
export const hasOwn = mine => !!mine && OWN_KEYS.some(k => mine[k] !== undefined);
// An offering's Course Pages row as this teacher sees it: their own settings over the program's
export function withOwn(page, mine, key) {
  if (!hasOwn(mine)) return page;
  return { ...(page || { offering: key }), ...(mine.program !== undefined ? { onb_program: mine.program } : {}), ...(mine.drop !== undefined ? { onb_drop: mine.drop.join(' | ') } : {}),
    ...(mine.zoom !== undefined ? { onb_zoom: mine.zoom } : {}), ...(mine.circle !== undefined ? { onb_circle: mine.circle } : {}) };
}
export const droppedOf = p => String(p?.onb_drop || '').split('|').map(s => s.trim()).filter(Boolean);
export const pageLink = p => String(p?.onb_page_url || '').trim();
// The course page is done: sent by the teacher, published, or the offering has its own page already
// Course or session (Dec 19 2026): a teacher of a session inside a larger program (Meditation Resolution 2027) gives only their session's title and
// description ('session'); anyone else writes the offering's course page ('course'). Set per offering in Ops (onb_mode); blank = by its shape.
export const pageMode = (o, p) => { const m = lower(p?.onb_mode); return m === 'course' || m === 'session' ? m : o?.whole ? 'session' : 'course'; };
// The program's title options a teacher with no title yet chooses from (one per line, set in Ops)
export const titleOptions = p => String(p?.onb_titles || '').split('\n').map(s => s.trim()).filter(Boolean);
// The sessions a teacher has sent their title and description for (their Teachers row: onb_sessions, session IDs joined with " | ")
export const sessionsSent = prof => new Set(String(prof?.onb_sessions || '').split('|').map(s => s.trim()).filter(Boolean));
export const sessionDone = (o, prof) => sessionsSent(prof).has(o.talk_id || o.key);
export const pageDone = p => ['submitted', 'published'].includes(lower(p?.status)) || !!pageLink(p);

const lower = s => String(s || '').trim().toLowerCase();
export const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70);

// ---------- generic tab store ----------
async function readTab(tab, { fresh = true } = {}) {
  // To column AZ: the Teachers tab passed column Z in Dec 2026 (onb_skip landed in AA), and a read that stopped at Z lost every left-out step
  const values = await readRange(SHEET(), `'${tab}'!A1:AZ2000`, { fresh });
  return { head: (values[0] || []).map(h => String(h).trim()), rows: toObjects(values) };
}

// Insert or update the row whose `key` column equals `value`. Only the given fields change.
async function upsert(tab, cols, key, value, fields) {
  const { head, rows } = await readTab(tab);
  if (!head.length) throw new Error(`The "${tab}" tab is missing its header row (${cols.join(', ')})`);
  const keys = head.map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  const existing = rows.find(r => lower(r[key]) === lower(value));
  const merged = { ...(existing || {}), [key]: value, ...fields };
  const line = keys.map(k => merged[k] ?? '');
  if (existing) await writeRange(SHEET(), `'${tab}'!A${existing._row}:${colLetter(keys.length - 1)}${existing._row}`, [line]);
  else await appendRows(SHEET(), `'${tab}'!A1`, [line]);
  return merged;
}

// ---------- profiles ----------
export async function loadProfiles({ fresh = true } = {}) {
  try { return (await readTab(PROFILES_TAB, { fresh })).rows.filter(r => r.email); } catch { return []; }
}
export async function profileFor(email) {
  return (await loadProfiles()).find(p => lower(p.email) === lower(email)) || null;
}
export const saveProfile = (email, fields) => upsert(PROFILES_TAB, PROFILE_COLS, 'email', lower(email), { ...fields, updated_on: todayET() });

// Teachers already on the public Teachers page (EP Website sheet) count as "on file" too, matched by name
export async function siteTeacher(name) {
  if (!name) return null;
  return (await getAllTeachers()).find(t => photoKey(t.name) === photoKey(name)) || null;
}

// ---------- course pages ----------
export async function loadPages({ fresh = true } = {}) {
  try { return (await readTab('Course Pages', { fresh })).rows.filter(r => r.offering); } catch { return []; }
}
export const savePage = (offering, fields) => upsert('Course Pages', PAGE_COLS, 'offering', offering, fields);

// ---------- Circle Groups tab: which Circle access group(s) each offering's teachers join ----------
// Columns: offering (Master Schedule Series, or the event ID), circle_access_group_ids (comma-separated), name
export async function circleGroupsFor(offering) {
  try {
    const row = (await readTab('Circle Groups')).rows.find(r => lower(r.offering) === lower(offering));
    return String(row?.circle_access_group_ids || '').split(/[\s,]+/).filter(Boolean);
  } catch { return []; }
}

// ---------- offerings: the Master Schedule rows a teacher is assigned to, grouped by series ----------
export const offeringKey = ev => ev.series || ev.id;

// The program a session belongs to, when it is one part of a larger whole (Dec 19 2026, Jake: Meditation Resolution 2027 is the program,
// "Patañjali’s map of the mind" the talk): its Program Design name, else the title of the row standing for the whole program (a row in the
// same series that spans several days, lib/ops/umbrella.js). → ev => name ('' for a session that is its own program)
const bare = t => String(t || '').replace(/\s*\([^)]*\)\s*$/, '').replace(/\s{2,}/g, ' ').trim();
export function wholes(cal) {
  const top = new Map();
  for (const e of cal || []) if (e.series && e.end_date && e.end_date !== e.date && !top.has(e.series)) top.set(e.series, bare(e.public_title || e.title));
  return ev => {
    const multi = ev.end_date && ev.end_date !== ev.date;
    return String(ev.program_name || '').trim() || (!multi && ev.series && top.get(ev.series)) || '';
  };
}
// A session's own title within its program: its module title, else its title without the program's name in front
export const talkTitle = (ev, whole) => String(ev.module_title || '').trim()
  || String(ev.title || '').replace(new RegExp(`^${whole.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*[:—–-]\\s*`, 'i'), '').trim() || ev.title;

export async function offeringsFor(email, { fresh = false } = {}) {
  const e = lower(email), today = todayET();
  const cal = await loadCalendar({ fresh });
  const groups = new Map();
  for (const ev of cal) {
    if (!emailsOf(ev).includes(e) || (ev.end_date || ev.date) < today) continue;
    const k = offeringKey(ev);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(ev);
  }
  const wholeOf = wholes(cal);
  return [...groups.entries()].map(([key, evs]) => {
    evs.sort((a, b) => a.date.localeCompare(b.date));
    const f = evs[0], last = evs[evs.length - 1], whole = wholeOf(f);
    // A session (or a few) inside a larger program (Meditation Resolution 2027): the program is one level of words, the talk another
    const talk = whole && evs.length === 1 ? talkTitle(f, whole) : '';
    return {
      key, track: f.track, program: f.program, title: f.title, host: f.host, price: f.price, time: f.time,
      teachers: f.teachers, course_host: f.course_host, registration_url: f.registration_url, summary: f.summary,
      start: f.date, end: last.end_date || last.date, series: f.series || '',
      whole, talk, talk_id: talk ? (f.sched_id || f.id) : '',
      // A session without a Zoom link of its own takes the program's (a link on another session of the same series), as the reminder emails do
      sessions: evs.map(s => ({ id: s.id, sched_id: s.sched_id || '', date: s.date, end_date: s.end_date, time: s.time, title: s.title,
        zoom_link: s.zoom_link || (s.series && cal.find(e => e.series === s.series && e.zoom_link)?.zoom_link) || '' })),
    };
  }).sort((a, b) => a.start.localeCompare(b.start));
}

// Anyone named in Teacher/Host Emails on an upcoming row can sign in as a teacher
export async function isTeacherEmail(email) {
  if (!email) return false;
  return (await offeringsFor(email).catch(() => [])).length > 0 || !!(await profileFor(email).catch(() => null));
}

// ---------- what a teacher owes, from the Task Templates tab ----------
const isTeacherRow = t => /^teacher$/i.test(String(t.assign_to).trim());
export const kindOf = task => /blurb|promotional/i.test(task) ? 'promo' : /reading/i.test(task) ? 'readings'
  : /slide/i.test(task) ? 'slides' : /bio|headshot/i.test(task) ? 'bio' : /title|description/i.test(task) ? 'confirm' : 'other';

// Circle is the teaching space for these tracks (all tracks once everything moves to Circle: CIRCLE_TRACKS=ALL)
export const circleTracks = () => String(process.env.CIRCLE_TRACKS || 'SS,SSWW,EVENT').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
export const usesCircle = track => circleTracks().includes('ALL') || circleTracks().includes(String(track).toUpperCase());
// The offering's Circle space, as set in Ops: 'on' (any track), 'off', or blank for its track's default (Dec 19 2026, Teaching space)
export const circleOn = (track, v) => { const x = String(v || '').trim().toLowerCase(); return x === 'on' ? true : x === 'off' ? false : usesCircle(track); };

// Program Design › Copy can be made in house (Jacob, 17 Dec 2026): then the teacher isn't asked for the promotional blurbs. The choice is on the
// program's entry: the offering's own (its Series), or for an event that belongs to a program (Wisdom School's lectures), that program's.
async function madeBy(offering) {
  try {
    const { entryFor } = await import('./ops/programentry'), { listMoments } = await import('./ops/offerings');
    const own = await entryFor(offering.program || offering.key).catch(() => null);
    if (own?.made_by) return own.made_by;
    const sids = new Set((offering.sessions || []).map(s => s.sched_id).filter(Boolean));
    const m = sids.size ? (await listMoments()).find(x => sids.has(x.sid)) : null;
    return m ? (await entryFor(m.program).catch(() => null))?.made_by || {} : {};
  } catch { return {}; }
}

// track|step → days before the session the teacher is first emailed (Workflows column R), as a lookup
const stepSlug = x => String(x).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
async function askDaysMap() {
  try {
    const { readWorkflows } = await import('./ops/workflowstab');
    const m = new Map((await readWorkflows()).steps.filter(s => s.active && Number(s.ask_days) > 0 && isTeacherRow(s)).map(s => [`${s.track}|${stepSlug(s.task)}`, Number(s.ask_days)]));
    return t => m.get(`${String(t.track).toUpperCase()}|${stepSlug(t.task)}`) || 0;
  } catch { return () => 0; }
}

export async function deliverables(offering, { hasProfile, page = null, all = false, skip = [] }) {
  const tpls = (await loadTemplates()).filter(isTeacherRow)
    .filter(t => t.track.toUpperCase() === offering.track || t.track.toUpperCase() === 'ALL');
  // Steps that email the teacher ahead (Workflows › Email the teacher, lib/ops/teacherasks.js): shown in onboarding with the emails to expect
  const askOf = await askDaysMap();
  const house = (await madeBy(offering)).copy === 'house';
  // A teacher whose bio step or course page step is left out doesn't owe what those steps collect
  // In session mode (a talk inside a larger program) they give their session's title and description but write no promo blurbs
  const session = pageMode(offering, page) === 'session';
  const drop = all ? [] : droppedOf(page), linked = (!session && !!pageLink(page)) || (!all && skip.includes('course'));
  if (session && !all) drop.push(...tpls.filter(t => kindOf(t.task) === 'promo').map(t => t.task));
  if (!all && skip.includes('profile')) hasProfile = true;
  return tpls.filter(t => !(kindOf(t.task) === 'bio' && hasProfile) && !(house && kindOf(t.task) === 'promo') && !drop.includes(t.task) && !(linked && !all && ['confirm', 'promo'].includes(kindOf(t.task)))).map(t => {
    const off = Number(t.offset_days) || 0, kind = kindOf(t.task);
    const perSession = offering.sessions.length > 1 && ['readings', 'slides', 'other'].includes(kind);
    return {
      task: t.task, kind, details: t.details || '', offset: off, perSession,
      due: addDays(offering.start, off),
      dues: perSession ? offering.sessions.map(s => addDays(s.date, off)) : [addDays(offering.start, off)],
      // ask: days before the session they're first emailed for it (0 = no emails); askOn: that day for the first session
      ask: askOf(t), askOn: askOf(t) ? addDays(offering.start, -askOf(t)) : '',
    };
  }).sort((a, b) => a.due.localeCompare(b.due));
}

// ---------- Motion: close the tasks onboarding has just covered ----------
// Only the teacher's own tasks (labelled with their name) for this offering's sessions, matching `kinds`.
export async function completeTasks({ name, sessionIds, kinds }) {
  if (!name) return { completed: 0 };
  let tasks = [];
  try { tasks = await listTasks({ fresh: true }); } catch (e) { return { completed: 0, error: e.message }; }
  const ids = new Set(sessionIds);
  const mine = tasks.filter(t => !t.completed && t.labels.some(l => photoKey(l) === photoKey(name))
    && (!ids.size || ids.has(eventIdFromTag(t.description))) && kinds.includes(kindOf(t.name.split(' — ')[0])));
  let completed = 0; const errors = [];
  for (const t of mine) { try { await completeTask(t.id); completed++; } catch (e) { errors.push(e.message); } }
  return { completed, errors };
}

// ---------- Team tab: teachers are added once they finish onboarding ----------
export async function addToTeam({ name, email }) {
  const team = await loadTeam({ fresh: true });
  const row = team.find(t => t.email.trim() === lower(email));
  if (row) {
    if (!row.welcomed_on) await writeRange(SHEET(), `'Team'!F${row._row}`, [[todayET()]]);
    return 'already on the Team tab';
  }
  await appendRows(SHEET(), "'Team'!A1", [[name, lower(email), 'teacher', 'Teacher', 'TRUE', todayET(), 'Added by teacher onboarding']]);
  return 'added to the Team tab';
}

// Does this person still have onboarding to do?
// The invitation an onboarding is about leads it (Dec 19 2026, Jake: Mary was invited to Meditation Resolution, but her onboarding and its
// email opened on her next Meditation Mondays, the first session on the calendar). Everything built from the first offering (the invitation
// email, the program words, the bio step) then speaks of the event she was last invited to; her other sessions still follow it.
// invites: Faculty Invitations rows. offering keys there are `event:<sched_id>` or `series:<series>`.
const LIVE_INVITE = ['accepted', 'signed', 'sent', 'asked'];
export function leadWithInvitation(offerings, invites, email) {
  const e = lower(email);
  const latest = (invites || []).filter(r => lower(r.email) === e && LIVE_INVITE.includes(r.status) && r.offering)
    .sort((a, b) => String(b.responded_at || b.created_at || '').localeCompare(String(a.responded_at || a.created_at || '')));
  for (const inv of latest) {
    const [kind, id] = [String(inv.offering).split(':')[0], String(inv.offering).slice(String(inv.offering).indexOf(':') + 1)];
    const i = offerings.findIndex(o => kind === 'series' ? o.series === id : kind === 'event' && (o.sessions || []).some(s => s.sched_id === id || s.id === id));
    if (i >= 0) return [offerings[i], ...offerings.filter((_, j) => j !== i)];
  }
  return offerings;
}

export async function onboardingState(email) {
  const [found, profile, pages, invites] = await Promise.all([offeringsFor(email), profileFor(email), loadPages(),
    import('./ops/faculty').then(m => m.loadInvites()).catch(() => [])]);
  const own = parseOffers(profile?.onb_offer);
  // all: everything they're on; offerings: what this onboarding is about (staff can untick some in Ops)
  const all = leadWithInvitation(found, invites, email), offerings = all.filter(o => !own[o.key]?.hide);
  const byKey = Object.fromEntries(pages.map(p => [p.offering, p]));
  // Their own settings for an offering (onb_offer) over the program's
  for (const o of offerings) if (hasOwn(own[o.key])) byKey[o.key] = withOwn(byKey[o.key], own[o.key], o.key);
  const skip = skipsOf(profile);
  // With the course page step left out for them, no course page is waiting on them
  const pending = skip.includes('course') ? [] : offerings.filter(o => pageMode(o, byKey[o.key]) === 'session' ? !sessionDone(o, profile) : !pageDone(byKey[o.key]));
  return { offerings, all, profile, pages: byKey, own, pending, skip, needed: !profile?.onboarded_on || pending.length > 0 };
}

export { names, addDays };
