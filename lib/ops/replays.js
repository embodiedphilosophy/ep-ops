// Replay watch: the replay of every recorded session is made by Make (Zoom recording → trim + EP trailer → Vimeo →
// Circle player). Each scenario reports back to /api/ops/replay-report as it finishes its step, which writes
// Event Details › Replay Status ("vimeo · 2026-11-23T20:12:16Z") and, at the end, Replay Link (the Circle post or lesson).
// Ops only watches: a session whose replay hasn't reached Circle 24 hours after it ended is a problem, and stays one
// until it is fixed, with the last step the automation reached.
import { loadCalendar, loadTemplates } from '../calendar';
import { updateRow, ensureColumns, TABLES } from './store';
import { refreshSite } from './refresh';

export const LIMIT_HOURS = 24;
// The automation reports back from this date; older sessions were posted by hand and aren't watched
export const WATCH_FROM = '2026-11-01';
export const STAGES = ['recording', 'vimeo', 'circle'];

// "vimeo · 2026-11-23T20:12:16Z" → { stage: 'vimeo', at: '2026-11-23T20:12:16Z' }
export function parseStatus(s) {
  const [stage = '', at = ''] = String(s || '').split('·').map(x => x.trim());
  return STAGES.includes(stage.toLowerCase()) ? { stage: stage.toLowerCase(), at } : { stage: '', at: '' };
}
export const statusText = (stage, at = new Date().toISOString()) => `${stage} · ${at.replace(/\.\d+Z$/, 'Z')}`;

// A wall-clock time in New York as a real instant
function etInstant(date, h, m) {
  const guess = new Date(`${date}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00Z`);
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(guess).map(x => [x.type, x.value]));
  const shown = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

// When the session ended: its date (or last day) + Time ("7pm ET", "12:30 PM") + Duration (minutes, 90 if blank).
// No readable time → the end of that day in New York.
export function sessionEnd(e) {
  const date = e.end_date || e.date, t = String(e.time || '').toLowerCase().match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (!t) return etInstant(date, 23, 59);
  let h = +t[1] % 12; if (t[3] === 'pm') h += 12; if (!t[3] && +t[1] === 12) h = 12;
  const mins = parseInt(e.duration_minutes, 10) || 90;
  return new Date(etInstant(date, h, +(t[2] || 0)).getTime() + mins * 60000);
}

const WHY = {
  '': 'No recording came through from Zoom. Check the session was recorded to the cloud, then the Make scenario “EP Zoom recording → trim + EP trailer”.',
  recording: 'The Zoom recording arrived but never reached Vimeo. Check the Make scenario “EP trimmed recording → Vimeo”.',
  vimeo: 'It is on Vimeo but hasn’t reached Circle. Check the Make scenario “EP recording → Circle player” (its alerts go to Motion too).',
  circle: 'The Circle step ran but didn’t send back where the replay is. Check it in Circle, then paste its link here.',
};

// The recorded tracks the automation makes replays for. These used to be read from the "Upload replay to Vimeo" rows on Task Templates;
// those manual tasks were dropped on 17 Dec 2026 (Make does it all), so the list lives here. REPLAY_TRACKS (comma-separated) overrides it.
export const REPLAY_TRACKS = ['MM', 'LRL'];
export const replayTracks = (tpls = []) => new Set([
  ...(process.env.REPLAY_TRACKS ? process.env.REPLAY_TRACKS.split(',') : REPLAY_TRACKS).map(t => t.trim().toUpperCase()).filter(Boolean),
  ...tpls.filter(t => /vimeo|replay|video id/i.test(t.task)).map(t => String(t.track).toUpperCase()),
]);

// Sessions of the recorded tracks, from WATCH_FROM on, not cancelled, still without a replay.
// late: over LIMIT_HOURS since the session ended (a problem); the rest are on their way.
export async function replayWatch({ now = new Date() } = {}) {
  const [cal, tpls] = await Promise.all([loadCalendar(), loadTemplates()]);
  const tracks = replayTracks(tpls);
  const late = [], coming = [];
  for (const e of cal) {
    if (!tracks.has(e.track) || e.date < WATCH_FROM || e.replay_link || e.video_id || /cancel/i.test(e.status)) continue;
    const end = sessionEnd(e); if (end > now) continue;
    const { stage, at } = parseStatus(e.replay_status), due = new Date(end.getTime() + LIMIT_HOURS * 3600000);
    (due <= now ? late : coming).push({ ...e, stage, stage_at: at, due: due.toISOString(), why: WHY[stage] });
  }
  const byDate = (a, b) => a.date.localeCompare(b.date);
  return { late: late.sort(byDate), coming: coming.sort(byDate) };
}

// A step of the replay automation is done: Event Details › Replay Status (never moved backwards) and, for circle, Replay
// Link. Used by /api/ops/replay-report (Make) and the Circle player job (lib/ops/recordingplayer.js).
// → { ok, unchanged? } or throws (a ConflictError if the row changed a moment ago; an Error with .status 404 if no such session)
export async function recordReplayStage(id, stage, link = '', who = 'Make (replay automation)') {
  const ev = (await loadCalendar({ fresh: true, includeCancelled: true })).find(e => e.sched_id === id);
  if (!ev) { const e = new Error(`${id} isn’t on the Calendar`); e.status = 404; throw e; }
  const cur = parseStatus(ev.replay_status), changes = {};
  if (STAGES.indexOf(stage) >= STAGES.indexOf(cur.stage)) changes['Replay Status'] = statusText(stage);
  if (stage === 'circle' && link) changes['Replay Link'] = link;
  if (!Object.keys(changes).length) return { ok: true, unchanged: true };
  await ensureColumns(TABLES.details.title, ['Replay Link', 'Replay Status'], { headerRow: TABLES.details.headerRow });
  const before = { 'Replay Status': ev.replay_status || '', ...('Replay Link' in changes ? { 'Replay Link': ev.replay_link || '' } : {}) };
  await updateRow('details', id, changes, { before, who });
  refreshSite();
  return { ok: true };
}
