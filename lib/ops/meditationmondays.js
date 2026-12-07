// Meditation Mondays, off Make (replaces three Make scenarios):
//   freshLink   "Meditation Mondays · weekly fresh Zoom link → Circle event + calendar sheet"  (Mondays, after the session)
//               Next Monday's Circle event (Meditation Mondays · Live, 12pm ET) gets its own new Zoom meeting, unless it
//               has one already; the link also goes on that Monday's row in the calendar sheet (Zoom Link), which is
//               where the website's "we begin in one hour" email and the dashboard read it from.
//   tagMembers  the tagging half of "Meditation Mondays · weekly link email (Kit, 11am ET) + Pass/drop-in tagging"
//               (Monday mornings, before the 11am ET email): last week's "drop-in" Kit tag comes off, this week's
//               drop-in group and the Meditation Pass group in Circle are tagged in Kit. The email itself is the
//               website's /api/meditation-reminder (Make sent a second copy; set MM_REMINDER_TAG_IDS there to include
//               the drop-in tag).
//   cardThumbs  "Meditation Pass · branded card for any replay lesson without a thumbnail"  (every 6 hours)
//               Each replay lesson in the Meditation Pass course ("Mon 9 Nov · Metta with Abha") without a thumbnail
//               gets the website's branded card for its stream, teacher and date.
// Dry runs (say what they would do, change nothing) until MM_JOBS=live and the back-office jobs run here (OPS_LIVE=1).
import { circleCall } from '../circle';
import { addTag, removeTag, upsertSubscriber, tagSubscribers } from '../kit';
import { createMeeting } from '../zoom';
import { loadCalendar } from '../calendar';
import { updateRow } from './store';
import { jobsHere } from '../crongate';
import { refreshSite } from './refresh';

export const isLive = () => process.env.MM_JOBS === 'live' && jobsHere();

const LIVE_SPACE = 2897425;        // Circle: Meditation Mondays · Live (the weekly events)
const PASS_COURSE = 2897426;       // Circle: Meditation Pass course (the replay lessons)
const GROUP = { dropIn: 163429, pass: 162606 };            // Circle access groups
const TAG = { dropIn: 25266398, pass: 24287364 };           // Kit: "Meditation Mondays drop-in", "Member: Meditation Pass"
const SITE = () => (process.env.SITE_URL || 'https://www.embodiedphilosophy.com').replace(/\/$/, '');
const ALT_HOSTS = 'irene@embodiedphilosophy.com;jacob@embodiedphilosophy.com;floss@embodiedphilosophy.com';

// ---- dates (America/New_York) ----
const etDate = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const etWeekday = (d = new Date()) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(d.toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short' }));
const plusDays = (ymd, n) => { const x = new Date(ymd + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// The Monday after today (ET); on a Monday, the one a week on
export const nextMonday = (now = new Date()) => plusDays(etDate(now), ((8 - etWeekday(now)) % 7) || 7);
// 12:00 ET on a day, as the UTC instant Circle uses
export function noonET(ymd) {
  const guess = new Date(`${ymd}T17:00:00Z`);   // 12pm EST
  const h = Number(guess.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false }));
  return new Date(guess.getTime() - (h - 12) * 3600e3);
}
const sameInstant = (a, b) => Math.abs(Date.parse(a) - b.getTime()) < 60e3;

// Every page of a Circle list (records), up to `max` pages
async function circleAll(path, max = 20) {
  const out = [];
  for (let page = 1; page <= max; page++) {
    const r = await circleCall(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    if (r.status >= 300) throw new Error(`Circle ${path.split('?')[0]}: ${r.status}`);
    const recs = r.body?.records || [];
    out.push(...recs);
    if (!r.body?.has_next_page || !recs.length) break;
  }
  return out;
}

// ---- 1. next Monday's own Zoom meeting ----
export async function freshLink({ dry = !isLive(), now = new Date() } = {}) {
  const day = nextMonday(now), start = noonET(day);
  const events = await circleAll(`/events?space_id=${LIVE_SPACE}`);
  const ev = events.find(e => sameInstant(e.starts_at, start));
  const out = { dry, day, found: !!ev };
  if (!ev) return { ...out, note: `No Circle event in Meditation Mondays · Live at 12pm ET on ${day}: no Zoom meeting made.`, needsJacob: true };
  const current = String(ev.virtual_location_url || ev.event_setting_attributes?.virtual_location_url || '');
  let link = /zoom\.us\/j\//i.test(current) ? current : '';
  out.made = !link;
  if (!link) {
    if (dry) return { ...out, note: `Would make a Zoom meeting for ${day} and put it on the Circle event and the calendar sheet.` };
    const m = await createMeeting({
      topic: 'Meditation Mondays', type: 2, start_time: `${day}T12:00:00`, timezone: 'America/New_York', duration: 60,
      agenda: 'Meditation Mondays · Embodied Philosophy (this week only)',
      settings: { approval_type: 2, waiting_room: true, join_before_host: false, mute_upon_entry: true, auto_recording: 'cloud', meeting_authentication: false, host_video: false, participant_video: false, alternative_hosts: ALT_HOSTS, alternative_hosts_email_notification: false },
    });
    link = m.join_url;
    const put = await circleCall(`/events/${ev.id}`, { method: 'PUT', body: { space_id: LIVE_SPACE, event: { event_setting_attributes: { location_type: 'virtual', virtual_location_url: link } } } });
    if (put.status >= 300) throw new Error(`Made the Zoom meeting, but Circle didn't take the link (${put.status})`);
  }
  // The calendar sheet's row for that Monday (the website's reminder email reads the link from there)
  const row = (await loadCalendar({ fresh: true })).find(e => e.track === 'MM' && e.date === day);
  out.sheet = !row ? 'no Meditation Mondays row that day' : row.zoom_link === link ? 'already there' : dry ? 'would write it' : 'written';
  if (row && row.zoom_link !== link && !dry) {
    await updateRow('details', row.sched_id, { 'Zoom Link': link }, { before: { 'Zoom Link': row.zoom_link }, who: 'Meditation Mondays job' });
    try { refreshSite(); } catch { /* outside Next (tests); the site catches up within 5 minutes */ }
  }
  return out;
}

// ---- 2. Kit tags from the Circle groups ----
async function groupEmails(groupId) {
  const recs = await circleAll(`/access_groups/${groupId}/community_members`);
  const out = [];
  for (const r of recs) {
    let email = String(r.email || r.community_member?.email || '').trim().toLowerCase(), first = String(r.first_name || '').trim();
    const id = r.community_member_id || r.community_member?.id;
    if (!email && id) {
      const m = await circleCall(`/community_members/${Number(id)}`);
      email = String(m.body?.email || '').trim().toLowerCase(); first = String(m.body?.first_name || '').trim();
    }
    if (email) out.push({ email, first });
  }
  return out;
}

export async function tagMembers({ dry = !isLive() } = {}) {
  const [lastWeek, dropIns, pass] = await Promise.all([tagSubscribers(TAG.dropIn), groupEmails(GROUP.dropIn), groupEmails(GROUP.pass)]);
  const out = { dry, untagged: lastWeek.length, dropIns: dropIns.length, pass: pass.length, failed: 0 };
  if (dry) return out;
  for (const s of lastWeek) await removeTag(TAG.dropIn, s.id).catch(e => { if (e.status !== 404) out.failed++; });
  for (const [list, tag] of [[dropIns, TAG.dropIn], [pass, TAG.pass]]) {
    for (const p of list) {
      try { await upsertSubscriber(p.email, p.first); await addTag(tag, p.email); } catch { out.failed++; }
    }
  }
  return out;
}

// ---- 3. branded cards for replay lessons ----
// "Mon 9 Nov · Metta with Abha Rajbhandari" (made in the year of `created`) → { stream, teacher, date }
export function cardFacts(name, created) {
  const [when, rest] = String(name || '').split(' · ');
  if (!rest || !/ with /.test(rest)) return null;
  const [stream, ...t] = rest.split(' with ');
  const m = String(when).trim().match(/^[A-Za-z]{3}\s+(\d{1,2})\s+([A-Za-z]{3})/);
  if (!m) return null;
  const mon = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m[2].toLowerCase());
  if (mon < 0) return null;
  const year = String(created || '').slice(0, 4) || String(new Date().getFullYear());
  return { stream: stream.trim(), teacher: t.join(' with ').trim(), date: `${year}-${String(mon + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}` };
}

export async function cardThumbs({ dry = !isLive(), limit = 10 } = {}) {
  const lessons = await circleAll(`/course_lessons?space_id=${PASS_COURSE}`, 3);
  const todo = lessons.map(l => ({ l, f: !l.thumbnail && !l.thumbnail_url && cardFacts(l.name, l.created_at) })).filter(x => x.f);
  const out = { dry, lessons: lessons.length, waiting: todo.length, done: 0, failed: 0 };
  if (dry) return out;
  for (const { l, f } of todo.slice(0, limit)) {
    try {
      const q = new URLSearchParams({ ...f, v: '1' });
      const res = await fetch(`${SITE()}/api/thumb/meditation?${q}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`card ${res.status}`);
      const signed = await uploadToCircle(Buffer.from(await res.arrayBuffer()), 'meditation-mondays-replay.png', 'image/png');
      const put = await circleCall(`/course_lessons/${l.id}`, { method: 'PUT', body: { thumbnail: signed } });
      if (put.status >= 300) throw new Error(`lesson ${put.status}`);
      out.done++;
    } catch { out.failed++; }
  }
  return out;
}

// Circle's direct upload: ask for a slot, send the bytes, get the signed id a record can point at
async function uploadToCircle(bytes, filename, contentType) {
  const { createHash } = await import('node:crypto');
  const checksum = createHash('md5').update(bytes).digest('base64');
  const slot = await circleCall('/direct_uploads', { method: 'POST', body: { blob: { filename, content_type: contentType, byte_size: bytes.length, checksum } } });
  const du = slot.body?.direct_upload;
  if (slot.status >= 300 || !du?.url || !slot.body?.signed_id) throw new Error(`upload slot ${slot.status}`);
  const res = await fetch(du.url, { method: 'PUT', body: bytes, headers: { 'Content-Type': contentType, 'Content-MD5': checksum, ...(du.headers || {}) } });
  if (!res.ok) throw new Error(`upload ${res.status}`);
  return slot.body.signed_id;
}
