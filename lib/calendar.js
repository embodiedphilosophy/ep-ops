import { googleConfigured, readRange, toObjects } from './google';

// The Master Schedule (EP-Programming-Calendar) is the ONE calendar: website events, Zoom meetings,
// teacher reminders and Motion tasks all read it. It is a read-only view built by formulas from the
// Schedule + Event Details tabs (matched by the event ID in column AB) — edit those tabs, never this one. Per-row columns override the Track Defaults tab:
// Time, Website, Public Title, Teachers, Course Host, Zoom (blank | one-off | series), Duration,
// Registration URL, Video ID, Summary, Series, Public Note, Host Label, Zoom Link, Teacher/Host Emails, Enrolled Tag.
// A multi-day event keeps its date range in the Event name, e.g. "Navaratri  (Oct 11–Oct 20)".
// Vercel: CALENDAR_SHEET_ID
export const calendarConfigured = () => !!process.env.CALENDAR_SHEET_ID && googleConfigured();
const SHEET = () => process.env.CALENDAR_SHEET_ID;
// The tab of teacher bios and headshots written by /teach onboarding (it used to be called "Teacher Profiles")
export const PROFILES_TAB = 'Teachers';
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const HOST = { MM: 'Wisdom School', WSML: 'Wisdom School', WSQ: 'Wisdom School', LRL: 'Living Room Lectures', CHIT: 'CHITHEADS Live', SS: 'Sādhana School', SSWW: 'Sādhana School', EVENT: 'Seasonal immersion' };
const yes = v => String(v || '').trim().toUpperCase() === 'TRUE';

function normDate(s) {
  s = String(s || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // 8/3/2026
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  // A date the sheet holds as a bare number (46701 is 2027-11-10): days since 30 Dec 1899, Google Sheets' day zero.
  // Without this the session had no date and vanished from the website and the dashboard (9 Dec 2026: E163 and E182–E184).
  if (/^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 80000) return new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 864e5).toISOString().slice(0, 10);
  return '';
}
// "(Oct 11–Oct 19)" in the event name → end date
function rangeEnd(title, start) {
  const m = String(title).match(/\(([A-Za-z]{3})\s*(\d{1,2})\s*[–-]\s*([A-Za-z]{3})\s*(\d{1,2})\)/);
  if (!m) return '';
  let y = Number(start.slice(0, 4));
  const sm = MONTHS[m[1].toLowerCase()], em = MONTHS[m[3].toLowerCase()];
  if (em < sm) y += 1;
  return `${y}-${String(em).padStart(2, '0')}-${String(m[4]).padStart(2, '0')}`;
}
const cleanTitle = t => String(t).replace(/\s*\[PROPOSED\]\s*/i, ' ').replace(/\s*\([A-Za-z]{3}\s*\d{1,2}\s*[–-]\s*[A-Za-z]{3}\s*\d{1,2}\)\s*$/, '').trim();

// Cancelled rows (Status = Cancelled) are left out everywhere: website, reminders, tasks, Zoom, newsletter.
// includeCancelled: the dashboard's Cancelled list, to restore one.
export async function loadCalendar({ fresh = false, includeCancelled = false } = {}) {
  const [sched, defs, details] = await Promise.all([
    readRange(SHEET(), "'Master Schedule'!A4:AB1000", { fresh }),
    readRange(SHEET(), "'Track Defaults'!A1:T50", { fresh }),
    // Columns the Master Schedule formulas don't carry (the Circle sync's own), read by ID from Event Details
    readRange(SHEET(), "'Event Details'!A4:AZ3000", { fresh }).catch(() => []),
  ]);
  const D = Object.fromEntries(toObjects(defs).map(d => [d.track, d]));
  const X = Object.fromEntries(toObjects(details).filter(d => d.id).map(d => [d.id, d]));
  const seen = {};
  return toObjects(sched).map(r => {
    const date = normDate(r.date);
    const track = String(r.track || '').toUpperCase();
    if (!date || !track) return null;
    const d = D[track] || {};
    let id = `${date}-${track.toLowerCase()}`;
    seen[id] = (seen[id] || 0) + 1; if (seen[id] > 1) id += `-${seen[id]}`;
    return {
      id, date, end_date: rangeEnd(r.event, date), track,
      title: r.public_title || d.public_title || cleanTitle(r.event), internal_title: r.event,
      time: r.time || d.time || '', program: d.program || '', series: r.series || d.series || '',
      price: d.price_label || r.access || '', host: r.host_label || HOST[track] || '',
      note: r.public_note || d.public_note || '', zoom_registration: r.zoom_registration || d.zoom_registration || '',
      teachers: r.teachers || '', course_host: r.course_host || '',
      zoom: r.zoom ? r.zoom : (d.zoom || ''), duration_minutes: r.duration || d.duration || '',
      // Zoom Link straight from Event Details (where the dashboard saves it), so a stale or broken Master Schedule formula can't hide it
      zoom_link: String(X[r.id]?.zoom_link || r.zoom_link || '').trim(), teacher_host_emails: r.teacher_host_emails || r.emails || '',
      public_title: r.public_title || '', public_note: r.public_note || '', registration_url: r.registration_url || '', video_id: r.video_id || '', summary: r.summary || '',
      website: r.website ? yes(r.website) : yes(d.website),
      owner: r.teacher_owner || '', audience: r.audience || '', access: r.access || '', promo_starts: r.promo_starts || '',
      status: r.status || '', notes: r.notes || '', publish: 'TRUE', _row: r._row + 3, sched_id: r.id || '',
      // Circle sync (lib/ops/circlesync.js): the event link(s), one per day, and what it last sent
      circle_event: X[r.id]?.circle_event || '', circle_sync: X[r.id]?.circle_sync || '',
      // Standalone courses (lib/ops/circlecourse.js): the session's lesson ID(s) in its Circle course space
      circle_lesson: X[r.id]?.circle_lesson || '',
      // Programs (a course, certificate or season of several sessions sharing one Series): the program's
      // name and this session's module title, kept on Event Details (dashboard-only columns; the website reads
      // Public Title and Summary, which the dashboard fills from them)
      program_name: X[r.id]?.program_name || '', module_title: X[r.id]?.module_title || '',
      parent_program: X[r.id]?.parent_program || '',
      // The program's plan (lib/ops/plan.js): the day promotion starts and the planning window in months (blank = none chosen)
      launch_date: String(X[r.id]?.launch_date || '').trim(), plan_window: String(X[r.id]?.plan_window || '').trim(),
      // Where the recording lives once the session is over (a Circle post or lesson)
      replay_link: X[r.id]?.replay_link || '',
      // How far the replay automation (Make: Zoom → trim → Vimeo → Circle) has got: "vimeo · 2026-11-23T20:12:16Z" (lib/ops/replays.js)
      replay_status: X[r.id]?.replay_status || '',
      // The Sunday "This Week at EP" post (ops Social): show = always listed, hide = never, blank = by the track's newsletter rule
      this_week: String(X[r.id]?.this_week || '').trim().toLowerCase(),
      host_label: r.host_label || '',
      // Weekly Scaffolding newsletter (Track Defaults newsletter columns; Enrolled Tag adds tags for one row)
      newsletter: String(d.newsletter || 'show').trim().toLowerCase(),
      enrolled_tags: [...String(d.enrolled_tags || '').split(','), ...String(r.enrolled_tag || '').split(',')].map(s => s.trim()).filter(Boolean),
      enrolled_label: d.enrolled_label || '', enrolled_url: d.enrolled_url || '',
      open_label: d.open_label || '', open_url: d.open_url || '', button_color: d.button_color || '',
    };
  }).filter(Boolean).filter(e => includeCancelled || !/cancel/i.test(e.status));
}

// The Team tab has its own cache tag (TEAM_TAG), so the many saves elsewhere don't make every page re-read it to know who is signed in;
// Settings → Team expires it on save. The last list read is kept, so a moment when Google is busy never signs anyone out.
export const TEAM_TAG = 'team';
let lastTeam = null;
export async function loadTeam({ fresh = false } = {}) {
  let rows;
  try { rows = toObjects(await readRange(SHEET(), "'Team'!A1:Z300", { fresh, tags: [TEAM_TAG] })); }
  catch (e) { if (lastTeam) { console.error('Team read failed, using the last list', e.message); return lastTeam; } throw e; }
  return (lastTeam = rows.filter(r => r.name && String(r.active).toUpperCase() !== 'FALSE').map(r => ({
    ...r, email: r.email.toLowerCase(),
    roles: String(r.roles || '').split(',').map(s => s.trim()).filter(Boolean),
    director: String(r.type).toLowerCase() === 'director',
  })));
}

export async function loadTemplates({ fresh = false } = {}) {
  return toObjects(await readRange(SHEET(), "'Task Templates'!A1:H500", { fresh })).filter(t => t.track && t.task);
}
