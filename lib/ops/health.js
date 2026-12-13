// The weekly health check (Today for Matt and directors, and a Handbook page): seven plain checks, each green, amber, red or grey, with a link
// to fix it. Every check reads through the cached readers the rest of Ops already uses (light sheet reads, a saved state, Kit's two-minute
// snapshot, Zendesk with a four-second limit), and the whole result is kept for ten minutes, so opening Today never fires a fresh round of reads
// and a slow neighbour never holds the page up. The grading rules are in healthmath.js. Reads only: nothing here sends, schedules or changes anything.
import { loadIssues, nextSunday, addDays } from '../scaffolding';
import { getBroadcast } from '../kit';
import { loadCalendar } from '../calendar';
import { reminderRows, todayET } from '../events';
import { loadTeam } from '../calendar';
import { recipientsFor } from './teacherreminder';
import { remindersBetween, reminderLogAvailable, LOG_START } from './reminderlog';
import { hourStatus } from './reminders';
import { evId } from './emailkit';
import { replayWatch } from './replays';
import { getWatchState } from './adswatch';
import { parseLog, METRICS_SHEET } from './adsmake';
import { readRange } from '../google';
import { zendeskConfigured, listQueue } from './support';
import { CHECKS, gradeScaffolding, gradeTeacherReminders, gradeHourEmails, gradeReplays, gradeAdsSafetyNet, gradeAdAgent, gradeSupport, worst } from './healthmath';

export const TTL_MS = 10 * 60 * 1000;
const within = (p, ms = 4000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('too slow')), ms))]);

const kitState = b => (b.published_at ? 'sent' : b.send_at ? 'scheduled' : 'draft');
async function scaffolding(today) {
  const sunday = nextSunday(addDays(today, 1)), issue = (await loadIssues({ fresh: false })).find(i => i.send_date === sunday) || null;
  const id = (String(issue?.kit_draft || '').match(/campaigns\/(\d+)/) || [])[1];
  let kit = null;
  if (id) { try { const b = await within(getBroadcast(id)); kit = b ? { state: kitState(b), send_at: b.send_at || b.published_at || '' } : null; } catch { kit = 'unreadable'; } }
  return gradeScaffolding({ today, sunday, issue, kit });
}
async function teacherReminders(today) {
  if (!reminderLogAvailable()) return gradeTeacherReminders({ checked: false });
  const from = addDays(today, -7), [cal, team, log] = await Promise.all([reminderRows(), loadTeam(), within(remindersBetween(from, today))]);
  const byEmail = Object.fromEntries(team.filter(t => t.email).map(t => [t.email.trim(), t]));
  let sent = 0, failed = 0, missed = 0;
  for (const ev of cal) {
    if (ev.date < from || ev.date > addDays(today, 7) || /cancel/i.test(String(ev.status || ''))) continue;
    const id = ev.id || ev.sched_id, mine = log.filter(r => r.event_id === id && r.session_date === ev.date);
    for (const [email] of recipientsFor(ev, byEmail)) for (const [k, off] of [['week', -7], ['day', -1], ['today', 0]]) {
      const due = addDays(ev.date, off); if (due > today || due < LOG_START || due < from) continue;
      const recs = mine.filter(r => r.stage === k && r.email === email);
      if (recs.some(r => r.ok)) sent++; else if (recs.some(r => !r.ok)) failed++; else if (due < today) missed++;
    }
  }
  return gradeTeacherReminders({ checked: true, sent, failed, missed });
}
async function hourEmails(today) {
  const until = addDays(today, 7), cal = await loadCalendar();
  const ev = cal.filter(e => e.date >= today && e.date <= until && !/cancel/i.test(String(e.status || '')));
  const { status, kitError } = ev.length ? await hourStatus(ev.map(evId)) : { status: {}, kitError: '' };
  return gradeHourEmails({ today, kitError, sessions: ev.map(e => ({ date: e.date, title: e.title, state: status[String(evId(e)).toUpperCase()]?.state || 'norule', why: status[String(evId(e)).toUpperCase()]?.why || '' })) });
}
async function replays() { const r = await replayWatch(); return gradeReplays({ late: r.late.length, coming: r.coming.length }); }
async function safetyNet() { return gradeAdsSafetyNet({ state: await getWatchState() }); }
async function adAgent(today) {
  let rows = null;
  try { const p = parseLog(await readRange(METRICS_SHEET(), "'Agent Log'!A1:N2000")); rows = p.ok ? p.rows : null; } catch { rows = null; }
  return gradeAdAgent({ rows, today });
}
async function support() {
  if (!zendeskConfigured()) return gradeSupport({ state: 'off' });
  try {
    const [{ TABS, onePerPerson }, queue] = await Promise.all([import('@/app/ops/helpdesk/SupportView'), within(listQueue())]);
    const people = onePerPerson(queue.filter(TABS[0].test).sort((a, b) => Date.parse(a.updated) - Date.parse(b.updated)));
    return gradeSupport({ state: 'ok', n: people.length, oldest: people[0]?.updated || '' });
  } catch { return gradeSupport({ state: 'down' }); }
}

const RUN = { scaffolding, reminders: teacherReminders, hours: hourEmails, replays, safetynet: safetyNet, agent: adAgent, support };
const FAILED = { level: 'unknown', line: 'This couldn’t be checked just now.' };

let cache = null, inflight = null;
// → { at (ISO), level (the worst of them), items: [{ key, name, level, line, fix, fixLabel, help }] }. fresh: skip the ten-minute memory (the Check again button).
export async function getHealth({ fresh = false, now = Date.now() } = {}) {
  if (!fresh && cache && now - cache.t < TTL_MS) return cache.value;
  if (!fresh && inflight) return inflight;
  const run = (async () => {
    const today = todayET();
    const items = await Promise.all(CHECKS.map(async c => ({ ...c, ...(await RUN[c.key](today).catch(e => { console.error('Health check', c.key, e.message); return FAILED; })) })));
    const value = { at: new Date().toISOString(), level: worst(items), items };
    cache = { t: Date.now(), value };
    return value;
  })().finally(() => { inflight = null; });
  inflight = run;
  return run;
}
