import { loadCalendar, loadTemplates } from '../calendar';
import { listTasks, completeTask, updateTask, addComment } from './taskstore';
import { parseTag, names, PLACEHOLDERS, personKey, loadTeam } from './tasks';
import { todayET, zoomLinkOf } from '../events';
import { whereOf } from './eventfields';

// Auto-complete, sheet signals only (Ops Dashboard v2, step 3). A task ticks itself off when the
// calendar sheet already proves it happened. Each Task Templates row gets its rule from the optional
// done_when column, or else from the task's wording:
//   bio       every teacher on the task has a bio and a headshot on the Teachers tab, a bio on the
//             website's Teachers page, or is EP staff on the Team tab (the same rule as the readiness check)
//   title     the event has a Public Title and a Summary, or its course page was submitted
//   blurbs    the course page has promo_1, promo_2 and promo_3
//   readings  the course page says all readings were sent up front (readings_mode all + readings), or none
//   video_id  the event has its replay: a Circle replay link (or, from before the move, a Vimeo Video ID)
//   kit_email a Kit broadcast carrying the event's ID ("[E047] Promo #2") is scheduled or sent within
//             2 days of the task's due date (promo, members, registration and launch emails)
//             (or Publish → Email marked it not needed, or its own Kit draft is scheduled or sent)
//   teacher   a teacher is named on the session ("Invite a teacher")
//   zoom      the session runs in Circle, or its saved Zoom link opens a meeting that is still on EP's Zoom ("Check the
//             Zoom link"); a link from someone else's Zoom can't be checked, so a person ticks that one
//   reminder  Ops's one-hour reminder for the session ("[E047] Reminder · …" in Kit) is scheduled or sent
//   manual    never ticked automatically
// A closed task gets [auto:DATE:rule] in its description; Undo swaps that for [auto-undone], and the
// job leaves such a task alone from then on.
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
const lower = s => String(s || '').trim().toLowerCase();
const filled = v => String(v || '').trim() !== '';
const SENT = ['submitted', 'published'];
// ruleOf (and RULES) live in ./autocomplete-rules.js (pure, so Program Design → Workflows can show them in the browser)
export { ruleOf } from './autocomplete-rules.js';
import { ruleOf } from './autocomplete-rules.js';
const KIT_WINDOW_DAYS = 2;

// Everything the rules read, loaded once per run
export async function loadSignals() {
  const { loadPages, loadProfiles, offeringKey } = await import('../teach');
  const { kitSignals } = await import('../kit');
  const { promoAdjustments } = await import('./promo');
  const { getAllTeachers } = await import('../content');
  const { listUpcoming } = await import('../zoom');
  const [cal, tpls, pages, profiles, kit, promo, site, team] = await Promise.all([
    loadCalendar({ fresh: true }), loadTemplates({ fresh: true }), loadPages().catch(() => []), loadProfiles().catch(() => []),
    kitSignals({ fresh: true }).catch(() => null), // Kit unreachable: kit_email tasks just wait
    promoAdjustments().catch(() => ({})), // Publish → Email: emails marked not needed, Kit drafts built per email
    getAllTeachers().catch(() => []), loadTeam().catch(() => []),
  ]);
  // EP's upcoming Zoom meetings, by meeting number, only when a template asks for the zoom rule (Zoom unreachable: those tasks wait)
  const zoomIds = tpls.some(t => ruleOf(t) === 'zoom')
    ? await listUpcoming().then(ms => new Set(ms.map(m => String(m.id)))).catch(() => null) : null;
  const onFile = new Set([
    ...site.filter(p => p.name && filled(p.bio)).map(p => personKey(p.name)),
    ...team.filter(m => m.name && lower(m.type) !== 'teacher').map(m => personKey(m.name)),
  ]);
  const pageOf = Object.fromEntries(pages.map(p => [p.offering, p]));
  const profileOf = {};
  for (const p of profiles) if (p.name) profileOf[slug(p.name)] = p;
  return {
    events: Object.fromEntries(cal.map(e => [e.id, e])),
    rules: Object.fromEntries(tpls.map(t => [slug(t.task), ruleOf(t)])),
    page: ev => pageOf[offeringKey(ev)],
    profile: name => profileOf[slug(name)],
    onFile: name => onFile.has(personKey(name)),
    kit, promo, zoomIds,
  };
}

// A planned promo email Publish → Email marked "not needed" for this event, or whose own Kit draft (built
// there, maybe moved to another date) is scheduled or sent → a short reason, else ''
export function promoDone(ev, tplSlug, s) {
  const adj = s.promo?.[String(ev.sched_id || '').toUpperCase()];
  if (!adj) return '';
  if (adj.skipped.has(tplSlug)) return 'marked not needed on Publish → Promo emails';
  const id = adj.drafts[tplSlug], b = id && s.kit?.broadcasts.find(x => String(x.id) === id);
  return b?.at ? `Kit has “${b.subject}” ${b.sent ? 'sent' : 'scheduled'}` : '';
}

// Is this template's work already done for this event? → a short reason, or '' when not (yet)
// who: the task's owner slug (a teacher's name), used by the bio rule; due: the task's due date (kit_email)
export function doneBecause(rule, ev, who, s, due) {
  const page = s.page(ev);
  const sent = page && SENT.includes(lower(page.status));
  if (rule === 'bio') {
    const placeholder = !who || PLACEHOLDERS.some(p => slug(p) === who);
    const people = placeholder ? names(ev.teachers) : [who];
    if (!people.length) return '';
    const ok = people.every(n => { const p = s.profile(n); return (p && filled(p.bio) && filled(p.photo_url)) || s.onFile?.(n); });
    return ok ? 'a bio and headshot are already on file' : '';
  }
  if (rule === 'title') {
    if (filled(ev.public_title) && filled(ev.summary)) return 'Public Title and Summary are filled in';
    return sent ? 'the course page was submitted' : '';
  }
  if (rule === 'blurbs') return page && ['promo_1', 'promo_2', 'promo_3'].every(k => filled(page[k])) ? 'all three promo blurbs are on the course page' : '';
  if (rule === 'readings') {
    const mode = lower(page?.readings_mode);
    if (mode === 'none') return 'the course page says there are no readings';
    return mode === 'all' && filled(page?.readings) ? 'all readings were shared up front on the course page' : '';
  }
  if (rule === 'video_id') return filled(ev.replay_link) ? 'the replay link is filled in' : filled(ev.video_id) ? 'the Video ID is filled in' : '';
  if (rule === 'teacher') return names(ev.teachers).length ? `${names(ev.teachers).join(' and ')} ${names(ev.teachers).length === 1 ? 'is' : 'are'} named on the session` : '';
  if (rule === 'zoom') {
    const link = zoomLinkOf(ev);
    if (!link) return whereOf(ev.zoom, ev.track) === 'circle' ? 'the session runs in Circle' : '';
    const id = (link.match(/\/j\/(\d{9,12})/) || [])[1];
    return id && s.zoomIds?.has(id) ? `the saved link opens meeting ${id}, which is on EP’s Zoom` : '';
  }
  if (rule === 'reminder') {
    const b = ev.sched_id && s.kit?.broadcasts.find(b => b.reminder && b.at && b.ids.includes(String(ev.sched_id).toUpperCase()));
    return b ? `Kit has the reminder “${b.subject}” ${b.sent ? 'sent' : 'scheduled'}` : '';
  }
  if (rule === 'kit_email') {
    if (!s.kit || !ev.sched_id || !due) return '';
    const day = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date(iso));
    const near = b => b.at && Math.abs(Date.parse(day(b.at)) - Date.parse(due)) <= KIT_WINDOW_DAYS * 864e5;
    const b = s.kit.broadcasts.find(b => b.ids.includes(ev.sched_id) && near(b));
    return b ? `Kit has “${b.subject}” ${b.sent ? 'sent' : 'scheduled'} for ${day(b.at)}` : '';
  }
  return '';
}

// The reason an open Motion task is done, or '' (wrong kind of task, manual rule, or no signal yet)
export function reasonFor(task, s) {
  if (task.completed || /\[auto-undone\]/.test(task.description)) return '';
  const p = parseTag(task.description);
  if (!p) return '';
  const [eventId, tplSlug] = p.key.split(':');
  const ev = s.events[eventId], rule = s.rules[tplSlug];
  if (!ev || !rule || rule === 'manual') return '';
  const why = (rule === 'kit_email' && promoDone(ev, tplSlug, s)) || doneBecause(rule, ev, p.who, s, task.due);
  return why ? `${rule}: ${why}` : '';
}

// Close every open task whose signal is in. dry: report only, change nothing.
export async function runAutoComplete({ dry = false } = {}) {
  const [tasks, s] = await Promise.all([listTasks({ fresh: true }), loadSignals()]);
  const out = { mode: dry ? 'dry run: nothing was changed' : 'live', closed: [], errors: [], stoppedAtLimit: false };
  const today = todayET();
  for (const t of tasks) {
    const why = reasonFor(t, s);
    if (!why) continue;
    const rule = why.split(':')[0];
    out.closed.push({ id: t.id, task: t.name, why });
    if (dry) continue;
    try {
      await updateTask(t.id, { description: `${t.description}\n\n[auto:${today}:${rule}]` });
      await completeTask(t.id);
      await addComment(t.id, `Done automatically: ${why.slice(rule.length + 2)}.`).catch(() => {});
    } catch (e) {
      if (e.rateLimited) { out.stoppedAtLimit = true; break; }
      out.errors.push(`${t.name}: ${e.message}`);
    }
  }
  return out;
}
