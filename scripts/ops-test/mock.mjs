// Local stand-in for Google (token, Sheets, Calendar) with synthetic data, a GET-only proxy to Motion,
// and a blocker for every other outbound service. Any write attempt is logged and refused.
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const PORT = 4555;
const LOG = process.env.MOCK_LOG || '/dev/stdout';
const log = (...a) => fs.appendFileSync(LOG, a.join(' ') + '\n');

// ---------- synthetic sheet data (same column layout as EP-Programming-Calendar) ----------
const ex = n => n.toLowerCase().split(' ')[0] + '@example.com';
const team = [
  ['name', 'email', 'type', 'roles', 'active', 'welcomed_on', 'notes'],
  ['Jacob Kyle', 'jacob@embodiedphilosophy.com', 'director', 'Director, Marketing, Media, Social, Ads', 'TRUE', '', ''],
  ['Irene Barber', ex('Irene'), 'manager', 'General Manager', 'TRUE', '', ''],
  ['Matt Bramble', ex('Matt'), 'manager', 'Interim Operations Lead, Ads', 'TRUE', '', ''],
  ['Floss Harry', ex('Floss'), 'projects', 'Project Manager, Course Host', 'TRUE', '', ''],
  ['Ichha Nihalani', ex('Ichha'), '', 'Customer Happiness Manager', 'TRUE', '', ''],
  ['Rebecka Oberg', ex('Rebecka'), 'marketing', 'Marketing Assistant, Marketing, Media, Social, Ads', 'TRUE', '', ''],
  ['Carolyn Boucher', ex('Carolyn'), 'contractor', 'Publisher', 'TRUE', '', ''],
  ['Stephanie Corigliano', ex('Stephanie'), 'contractor', 'Approver, Payroll', 'TRUE', '', ''],
  ['Creator Cleo', ex('Cleo'), 'contractor', 'Creator', 'TRUE', '', ''],
  ['Viewer Vera', ex('Vera'), 'contractor', 'Viewer', 'TRUE', '', ''],
  ['Abha Rajbhandari', ex('Abha'), 'teacher', 'Teacher', 'TRUE', '2026-09-01', ''],
  ['Mary Reilly Nichols', ex('Mary'), 'teacher', 'Teacher', 'TRUE', '', ''],
  ['Ryan LeMere', ex('Ryan'), 'teacher', 'Teacher', 'TRUE', '', ''],
];
const defaults = [
  ['track', 'program', 'website', 'public_title', 'time', 'duration', 'price_label', 'series', 'zoom', 'notes', 'public_note', 'zoom_registration', 'audience', 'newsletter'],
  ['MM', 'wisdom', 'TRUE', 'Meditation Mondays', '12pm ET', '60', 'Members', 'meditation-mondays', '', '', 'Live on Zoom, recorded', 'each', 'Meditation Pass', 'show'],
  ['WSML', 'wisdom', 'TRUE', 'Wisdom School Monthly Lecture', '', '90', 'Members', '', '', '', 'Live on Zoom, recorded', '', 'WS members', 'show'],
  ['WSQ', 'wisdom', 'TRUE', '', '', '120', 'Members', '', '', '', '', '', 'WS members', 'show'],
  ['LRL', 'lrl', 'TRUE', '', '', '90', 'Free', '', '', '', 'Live on Zoom, recorded', '', 'Public', 'show'],
  ['CHIT', 'chitheads', 'TRUE', '', '', '75', 'Free', '', '', '', '', '', 'Public', 'show'],
  ['SS', 'sadhana', 'FALSE', '', '9am ET', '90', 'Enrolled', '', '', '', '', 'once', 'SS students', 'enrolled_only'],
  ['SSWW', 'sadhana', 'TRUE', '', '', '240', '', '', '', '', '', '', 'Public', 'show'],
  ['EVENT', 'seasonal', 'TRUE', '', '', '90', '', '', '', '', '', '', 'Public', 'show'],
  ['LAUNCH', '', 'FALSE', '', '', '', '', '', '', 'Internal only', '', '', 'Public', 'hide'],
];
const H = ['Date', 'Day', 'Wk', 'Track', 'Event', 'Teacher / Owner', 'Audience', 'Access', 'Promo Starts', 'Status', 'Notes', 'Time', 'Website', 'Public Title', 'Teachers', 'Course Host', 'Zoom', 'Duration', 'Registration URL', 'Video ID', 'Summary', 'Series', 'Public Note', 'Host Label', 'Zoom Link', 'Teacher/Host Emails', 'Enrolled Tag', 'ID'];
const ev = (date, track, event, o = {}) => {
  const row = Object.fromEntries(H.map(h => [h, '']));
  Object.assign(row, { Date: date, Track: track, Event: event, Status: 'Not started' }, o);
  return H.map(h => row[h]);
};
const T = (who) => ({ Teachers: who, 'Teacher/Host Emails': who.split(',').map(s => ex(s.trim())).join(', ') });
const soon = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
// The Saturday w weeks from now (plus extra days: 1 = its Sunday)
const sat = (w, extra = 0) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + ((6 - d.getUTCDay() + 7) % 7 || 7) + (w - 1) * 7 + extra); return d.toISOString().slice(0, 10); };
const schedule = [H,
  // two upcoming public events with every fact the program cards need, for the template tests
  ev(soon(2), 'LRL', 'Living Room Lecture: Recognition in practice', { ...T('Jacob Kyle'), Time: '1pm ET', Website: 'TRUE', 'Registration URL': 'https://enroll.embodiedphilosophy.com/lrl-recognition', ID: 'E901' }),
  ev(soon(4), 'CHIT', 'CHITHEADS Live with Mary Reilly Nichols', { ...T('Mary Reilly Nichols'), Time: '3pm ET', Website: 'TRUE', 'Registration URL': 'https://enroll.embodiedphilosophy.com/chit', ID: 'E902' }),
  ev('2026-09-22', 'LRL', 'Living Room Lecture: Where do I begin?', { ...T('Jacob Kyle'), Time: '9am ET', Website: 'TRUE', Status: 'Done' }),
  ev('2026-09-28', 'MM', 'Meditation Monday'),
  ev('2026-09-30', 'LAUNCH', 'ENROLLMENT OPENS — Fall 2026', { 'Teacher / Owner': 'Marketing' }),
  ev(soon(40), 'LAUNCH', 'Enrollment opens — Winter 2027', { 'Teacher / Owner': 'Marketing' }),
  ev('2026-10-05', 'MM', 'Meditation Monday', T('Mary Reilly Nichols')),
  ev('2026-10-06', 'WSML', 'Wisdom School Monthly Lecture', { ...T('Abha Rajbhandari'), Time: '7pm ET', 'Public Title': 'The Return with Wisdom', 'Host Label': 'Wisdom School' }),
  ev('2026-10-11', 'EVENT', 'The Nine Nights — Śāradīya Navaratri  (Oct 11–Oct 20)', { ...T('Jacob Kyle, Tova Olsson'), Time: '9am ET', Website: 'TRUE', 'Public Title': 'Song of the Goddess: Navarātri with the Devī Gītā', Zoom: 'series', Status: 'Live', 'Registration URL': 'https://enroll.embodiedphilosophy.com/navaratri-2026' }),
  ev('2026-10-12', 'MM', 'Meditation Monday', { ...T('Floss Harry'), Time: '12pm ET', Status: 'Live' }),
  ev('2026-10-15', 'CHIT', 'CHITHEADS Live', { Website: 'FALSE' }),
  ev('2026-10-18', 'SS', 'Sādhana School — Orientation 2026–27', { ...T('Jacob Kyle'), 'Course Host': 'Floss Harry', Time: '12pm ET', Website: 'TRUE', 'Public Title': 'Orientation: Sādhana School 2026-2027' }),
  ev('2026-10-19', 'MM', 'Meditation Monday', T('Mary Reilly Nichols')),
  ev('2026-10-21', 'SS', 'Sādhana School — Fall 2026 wk 1', { ...T('Jacob Kyle'), 'Course Host': 'Floss Harry', 'Public Title': 'The Heart of Recognition', Zoom: 'series', Series: 'sadhana-fall-2026' }),
  ev('2026-10-26', 'MM', 'Meditation Monday', T('Abha Rajbhandari')),
  ev('2026-10-28', 'SS', 'Sādhana School — Fall 2026 wk 2', { ...T('Jacob Kyle'), 'Course Host': 'Floss Harry', 'Public Title': 'The Heart of Recognition', Series: 'sadhana-fall-2026' }),
  ev('2026-10-28', 'WSML', 'Wisdom School Monthly Lecture (makeup)', T('Ryan LeMere')),
  ev('2026-11-02', 'MM', 'Meditation Monday'),
  ev('2026-11-03', 'WSML', 'Wisdom School Monthly Lecture', { ...T('Ryan LeMere'), Time: '6pm ET', 'Public Title': 'The Circle Reopens' }),
  ev('2026-11-04', 'SS', 'Sādhana School — Fall 2026 wk 3', { 'Public Title': 'The Heart of Recognition', Series: 'sadhana-fall-2026' }),
  ev('2026-11-07', 'WSQ', 'WS Quarterly — Weekend Seminar'),
  ev('2026-11-09', 'MM', 'Meditation Monday'),
  ev('2026-11-11', 'SS', 'Sādhana School — Fall 2026 wk 4', { 'Public Title': 'The Heart of Recognition', Series: 'sadhana-fall-2026' }),
  ev('2026-11-16', 'MM', 'Meditation Monday'),
  ev('2026-11-18', 'SS', 'Sādhana School — Fall 2026 wk 5', { Series: 'sadhana-fall-2026' }),
  ev('2026-11-19', 'CHIT', 'CHITHEADS Live'),
  ev('2026-11-23', 'MM', 'Meditation Monday'),
  ev('2026-11-25', 'SS', 'Sādhana School — Fall 2026 wk 6', { Series: 'sadhana-fall-2026' }),
  ev('2026-12-01', 'WSML', 'Wisdom School Monthly Lecture', { 'Public Title': 'Sanctifying the World' }),
  ev('2026-12-05', 'SSWW', 'SS Weekend Workshop — Winter on-ramp', T('Jacob Kyle')),
  ev('2026-11-14', 'EVENT', 'Spanda Intensive  (Nov 14–Nov 15)', { ...T('Tova Olsson'), Time: '10am ET', 'Public Title': 'Spanda Intensive', Summary: 'Two mornings with the Spanda Kārikās.' }),
  ev(soon(37), 'EVENT', 'Meditation Resolution 2027', { ...T('Floss Harry'), Time: '12pm ET', Website: 'TRUE', 'Registration URL': 'https://enroll.embodiedphilosophy.com/resolution', Price: '$0' }),
  // Media: two Meditation Mondays that have happened in the last month, so there are recordings to post
  ev(soon(-3), 'MM', 'Meditation Monday', { ...T('Floss Harry'), Time: '12pm ET', Website: 'TRUE' }),
  ev(soon(-10), 'MM', 'Meditation Monday', { ...T('Floss Harry'), Time: '12pm ET', Website: 'TRUE' }),
  // Reminder rules (Teachers & Email phase 3): sessions with and without a Zoom link
  ev(soon(3), 'SS', 'Sādhana School — Fall 2026 wk 7', { ...T('Jacob Kyle'), Time: '12pm ET', Website: 'TRUE', 'Zoom Link': 'https://us02web.zoom.us/j/81234567890' }),
  ev(soon(5), 'EVENT', 'Open Session 3 — Tasting the Real', { ...T('Floss Harry'), Time: '6pm ET', Website: 'TRUE', 'Zoom Link': 'https://us02web.zoom.us/j/82345678901' }),
  ev(soon(6), 'EVENT', 'Practicum: sitting with doubt', { ...T('Floss Harry'), Time: '1pm ET', Website: 'TRUE' }),
  ev(soon(8), 'WSML', 'Wisdom School Monthly Lecture: Return', { ...T('Abha Rajbhandari'), Time: '7pm ET', Website: 'TRUE', 'Zoom Link': 'https://us02web.zoom.us/j/83456789012' }),
  // "Create Zoom link" (app/api/ops/zoom): a Wisdom School pathway on Zoom with no link yet, three weekly sessions
  ...[2, 3, 4].map((w, k) => ev(sat(w, 4), 'WS', `Inner Pilgrimage ${k + 1}`, { ...T('Mary Reilly Nichols'), Time: '7pm ET', Series: 'ws-inner-pilgrimage', Website: 'TRUE' })),
  // A program with a multi-day row standing for it (its website listing) and its own sessions, two on one day (Meditation Resolution's shape)
  ev(soon(90), 'EVENT', 'Test Symposium  (Mar 01–Mar 02)', { Series: 'test-symposium', Website: 'TRUE', 'Public Title': 'Test Symposium' }),
  ev(soon(90), 'EVENT', 'Test Symposium — lecture', { Series: 'test-symposium', Time: '2pm ET', 'Zoom Link': 'https://us02web.zoom.us/j/82204960968' }),
  ev(soon(90), 'EVENT', 'Test Symposium — meditation', { Series: 'test-symposium', Time: '9am ET', 'Zoom Link': 'https://us02web.zoom.us/j/82204960969' }),
  // A talk inside a larger program, with its own teacher (onboarding's "Your session" step and the program's word levels: onboarding-session.cjs)
  ev(soon(95), 'EVENT', 'Test Retreat  (Apr 01–Apr 03)', { Series: 'test-retreat', Website: 'TRUE', 'Public Title': 'Test Retreat 2027' }),
  ev(soon(95), 'EVENT', 'Test Retreat 2027: Lecture: The map of attention', { ...T('Sam Speaker'), Series: 'test-retreat', Time: '2pm ET', ID: 'E951', Summary: 'An hour on attention in the Yoga Sūtra, and what it asks of someone who practises today.', 'Zoom Link': 'https://us02web.zoom.us/j/82204960970' }),
  // A session today (New York), so Faculty can invite to it and Finance › To pay counts it as taught (faculty.cjs)
  ev(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date()), 'LRL', 'Living Room Lecture: Taught Today', { ...T('Abha Rajbhandari'), Time: '12am ET', 'Zoom Link': 'https://us02web.zoom.us/j/82204960967' }),
  // A date the sheet holds as a bare day number (Google's serial, as the real sheet had on 9 Dec 2026): it must still show
  ev(String(Math.round((Date.parse(soon(75)) - Date.UTC(1899, 11, 30)) / 864e5)), 'LRL', 'Living Room Lecture: A Number for a Date', { ...T('Jacob Kyle'), Time: '7pm ET', Website: 'TRUE', 'Zoom Link': 'https://us02web.zoom.us/j/82204960966' }),
  // A coming Sādhana School season (Programs › Sādhana School outline: the seasons)
  ...[0, 1, 2].map(k => ev(soon(50 + 7 * k), 'SS', `The Many Faces of Kālī wk ${k + 1}`, { ...T('Jacob Kyle'), Time: '9am ET', Series: 'ss-winter-2027', Website: 'TRUE', 'Zoom Link': 'https://us02web.zoom.us/j/82204960965' })),
  // Sahṛdaya Upāya weekend workshops (Programs › Sahṛdaya Upāya outline): a Saturday Open Session and a Sunday Practicum series, three weekends
  ...[1, 5, 9].flatMap((w, k) => [
    ev(sat(w), 'SSWW', `Open Session ${k + 1}`, { ...(k ? {} : T('Jacob Kyle')), Time: '10am ET', Series: 'ss-open-sessions', Website: 'TRUE' }),
    ev(sat(w, 1), 'SSWW', `Practicum ${k + 1}`, { ...(k ? {} : T('Jacob Kyle')), Time: '10am ET', Series: 'su-practicum', 'Zoom Link': 'https://us02web.zoom.us/j/80000000001' }),
  ]),
  // Faculty planning (faculty-planning.cjs; MOCK_PLAN_2027=1 only, so other flows keep their counts): Wisdom School's 2027 lectures
  // (Jan 12, then the first Tuesday) and every Monday from January to June 2027
  ...(process.env.MOCK_PLAN_2027 ? [
    ...['2027-01-12', '2027-02-02', '2027-03-02', '2027-04-06', '2027-05-04', '2027-06-01', '2027-07-06', '2027-08-03', '2027-09-07', '2027-10-05', '2027-11-02', '2027-12-07']
      .map(d => ev(d, 'WSML', 'Wisdom School Monthly Lecture', { Time: '6pm ET', 'Host Label': 'Wisdom School' })),
    ...Array.from({ length: 26 }, (_, k) => new Date(Date.UTC(2027, 0, 4 + 7 * k)).toISOString().slice(0, 10)).filter(d => d < '2027-07-01')
      .map(d => ev(d, 'MM', 'Meditation Monday', { Time: '12pm ET' })),
  ] : []),
];
const templates = [
  ['track', 'task', 'assign_to', 'offset_days', 'details'],
  ['ALL', 'Send bio and headshot (if not already on file)', 'Teacher', '-28', 'Done in teacher onboarding'],
  ['WSML', 'Confirm lecture title and description', 'Teacher', '-21', ''],
  ['WSML', 'Members email #1', 'Marketing', '-10', ''],
  ['LRL', 'Start ad ramp and open registration', 'Marketing', '-21', ''],
  ['MM', 'Upload replay to Vimeo', 'Media', '1', ''],
  ['SS', 'Send readings for the session', 'Teacher', '-7', ''],
  ['SS', 'Send slides as a PDF', 'Teacher', '1', ''],
  ['SS', 'Post recording and materials in Circle', 'Course Host', '1', ''],
  ['EVENT', 'Promo email #1', 'Marketing', '-35', ''],
];
// The Workflows tab, where the steps really live (header row 4; Task Templates above is a FILTER over it on the real sheet).
// Program, When and Goes to are formulas on the real sheet: here they are plain values.
const wfRow = (on, cadence, track, phase, task, owner, days, extra = {}) => [on ? 'TRUE' : 'FALSE', cadence, track, '', phase, task, owner, String(days), '', extra.anchor || 'Each event', extra.only || '', extra.details || '', on ? 'Current' : 'Suggested',
  !on ? 'Off' : (extra.anchor || 'Each event') === 'Each event' && !extra.only ? 'Dashboard + calendar' : 'Calendar only'];
const workflows = [
  ['Workflows'], ['Edit the steps for every program here.'], ['Anchor: Each event = every date on the schedule.'],
  ['Active', 'Cadence', 'Track', 'Program', 'Phase', 'Task', 'Owner (role)', 'Days from event', 'When', 'Anchor', 'Only if event name contains', 'Details', 'Source', 'Goes to', '', 'Owner option', 'Dashboard role'],
  [...wfRow(true, 'All', 'ALL', 'Faculty', 'Send bio and headshot (if not already on file)', 'Teacher', -28, { details: 'Done in teacher onboarding' }), '', 'Teacher', 'Teacher'],
  [...wfRow(false, 'Monthly', 'WSML', 'Faculty', 'Invite lecturer and confirm date', 'Jacob', -120), '', 'Course Host', 'Course Host'],
  [...wfRow(true, 'Monthly', 'WSML', 'Faculty', 'Confirm lecture title and description', 'Teacher', -21), '', 'Jacob', 'Director'],
  [...wfRow(true, 'Monthly', 'WSML', 'Promote', 'Members email #1', 'Jacob + Rebecka', -10), '', 'Floss', 'Project Manager'],
  [...wfRow(true, 'Weekly', 'MM', 'Follow-up', 'Upload replay to Vimeo', 'Floss', 1), '', 'Jacob + Rebecka', 'Marketing'],
  wfRow(true, 'Quarterly', 'SS', 'Deliver', 'Send readings for the session', 'Teacher', -7),
  wfRow(false, 'Annual', 'SS', 'Plan', 'Set the year title, semester themes and calendar', 'Jacob', -180, { anchor: 'Term start', only: 'Orientation' }),
  wfRow(true, 'Annual', 'EVENT', 'Promote', 'Promo email #1', 'Jacob + Rebecka', -35),
  ['FALSE'], ['FALSE'], ['FALSE'],
];
const note = [['note', 'updated_by', 'updated_on'], ['Navaratri is live — keep replays moving. Sādhana School orientation Oct 18: Circle space ready by Friday.', 'Jacob Kyle', '2026-10-06']];
const resources = [['group', 'title', 'url', 'teachers'],
  ['Handbooks', 'Team handbook', 'https://example.com/handbook', 'FALSE'],
  ['Handbooks', 'Teacher guide', 'https://example.com/teacher-guide', 'TRUE'],
  ['Brand', 'Logo and colours', 'https://example.com/brand', 'FALSE'],
  ['Tools', 'Motion', 'https://app.usemotion.com', 'FALSE']];
const dayNow = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); // relative to the real today (the social plan's window)
const day = n => { const d = new Date('2026-10-08T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const WP = ['post_id', 'week_of', 'publish_date', 'publish_time_ET', 'platforms', 'pillar', 'format', 'linked_event', 'quote_id', 'quote_text', 'quote_source', 'image_id', 'image_url', 'preview', 'caption', 'hashtags', 'link', 'status', 'jake_notes', 'posted_at', 'post_links', 'error', 'quote_check', 'ig_feed_id', 'ig_story_id', 'facebook_id', 'linkedin_id', 'image_review'];
const ST = ['Posted', 'Approved', 'Proposed', 'Proposed', 'Needs edit', 'Proposed', 'Skip', 'Proposed', 'Failed', 'Proposed'];
const weekly = [WP, ...Array.from({ length: 10 }, (_, i) => { const o = { post_id: `P${100 + i}`, week_of: i < 5 ? '2026-10-05' : '2026-10-12', publish_date: dayNow(i - 3), publish_time_ET: i % 3 ? '11:00' : '09:00',
  platforms: i % 3 ? 'IG Feed, FB' : 'IG Story', pillar: ['Content', 'Practice', 'Marketing'][i % 3], format: 'Single image', linked_event: i % 4 === 2 ? 'The Nine Nights — Śāradīya Navaratri  (Oct 11–Oct 19) — 2026-10-11' : '',
  quote_id: i % 2 ? `Q${i}` : '', quote_text: i % 2 ? 'The Self is the light by which all is seen.' : '', quote_source: i % 2 ? 'Kṣemarāja' : '', image_id: `IMG${i % 4}`, image_url: '', caption: ['Nine nights of the Goddess begin on Sunday.\n\nJoin us live.', 'What is recognition?', 'A verse for tonight.', 'Meditation Mondays: join us at noon.'][i % 4],
  hashtags: '#tantra #yoga', link: 'https://embodiedphilosophy.com/events', status: ST[i], jake_notes: ST[i] === 'Needs edit' ? 'Shorter please' : '', quote_check: i % 2 ? 'Verbatim' : '', error: ST[i] === 'Failed' ? 'Instagram rejected the image size' : '', image_review: i % 3 ? 'Kept' : '' };
  return WP.map(h => o[h] ?? ''); })];
// A week of upcoming feed posts, counted from today, so the grid preview has something to show (9am listed after 11am on purpose)
const ahead = n => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
['Suggested reading', 'Quote on an image', 'Teacher video', 'South Asian art', 'Sanskrit translation', 'Carousel: educational'].forEach((t, i) => weekly.push(WP.map(h => ({
  post_id: `SP-UP-${i}`, publish_date: ahead(1 + Math.floor(i / 2)), publish_time_ET: i % 2 ? '9:00' : '11:00', platforms: 'IG Feed, FB', pillar: t, format: 'Single image', image_id: `IMG${i % 4}`,
  caption: `Upcoming post ${i}: ${t}.`, hashtags: i === 0 ? '#a #b #c #d #e #f' : '#tantra', status: 'Proposed', image_review: 'Kept' })[h] ?? '')));
const imgLib = [['image_id', 'file_name', 'drive_file_id', 'public_url', 'preview', 'folder', 'program', 'tags', 'type', 'drive_link', 'year', 'reuse_ok', 'times_used', 'last_used', 'source_file_id', 'has_text', 'category', 'hidden', 'deity', 'license', 'artist', 'date', 'source_institution', 'commons_page', 'credit_line', 'style_family', 'style'],
  // 150 pictures so the picker's paging (60 at a time) is exercised; 5 can't be reused, 6 is hidden
  ...Array.from({ length: 150 }, (_, i) => [`IMG${i}`, `kali-${i}.jpg`, `DRIVEFILE${i}abcdefghijklmnopq`, `https://picsum.photos/seed/ep${i}/400/500`, '', 'Archive', 'Sadhana', 'deity, kali', 'Archive', '', '2024', i === 5 ? 'FALSE' : 'TRUE', '2', '2026-09-01', '', i % 5 === 0 ? 'TRUE' : 'FALSE', 'Deity art', i === 6 ? 'TRUE' : 'FALSE', ['Kālī', 'Gaṇeśa', 'Durgā', 'Śiva'][i % 4], i % 7 === 0 ? '' : 'Public domain', 'Kalighat painter', '19th c.', 'Wellcome Collection', 'https://commons.wikimedia.org/wiki/File:ep' + i, i % 3 === 0 ? '' : 'Kalighat painting, Wellcome Collection (public domain)',
    // styles (Dec 2026): three families, two styles in the first; every 10th (i % 10 === 9) not sorted yet
    i % 10 === 9 ? '' : ['Traditional Indian Art', 'Traditional Indian Art', 'Photography', 'Abstract & Texture'][i % 4],
    i % 10 === 9 ? '' : ['Indian Painting – Kalighat & Folk', 'Calendar Art & Prints', 'Photography – Nature & Place', 'Dark Textures & Backgrounds'][i % 4]])]; // every 5th has words on it (Promo Images)
const siteTabs = {
  'Site Links & Prices': [['key', 'value', "where it's used"], ['wisdom_join', 'https://school.example.com/checkout?o=1', '"Become a member" buttons (Wisdom School annual offer)'], ['wisdom_price', '$297', 'Wisdom School yearly price'], ['tarka', 'https://tarka.example.com', 'Tarka links'], ['events_source', 'calendar', 'Where events come from']],
  'Site Stats': [['number', 'label', 'order', 'notes'], ['100,000+', 'In the community', '1'], ['2015', 'Teaching since', '2', 'Founded']],
  'Site Pathways': [['order', 'question', 'title', 'description', 'courses', 'link', 'publish', 'ce_hours'], ['1', 'What does yoga teach?', 'Classical Yoga', 'The classical sources, read closely.', 'Course A; Course B', 'https://example.com/p1', 'TRUE', '12'], ['2', 'Hidden?', 'Draft pathway', 'Not ready', '', '', 'FALSE', '']],
  'Site Seasons': [['key', 'program', 'school_year', 'title', 'texts', 'description', 'start_date', 'end_date', 'meeting', 'publish'], ['Fall 2026', 'sadhana', '2026–27', 'The Heart of Recognition', 'Pratyabhijñā-hṛdaya', 'The foundation.', '2026-10-21', '2026-12-09', 'Wednesdays', 'TRUE']],
  'Site Annual Themes': [['year', 'title', 'tagline', 'description', 'months', 'publish'], ['2026', 'The Pilgrimage Project', 'Every tradition knows the journey.', 'A year-long journey.', 'January | The Call; February | The Threshold', 'TRUE']],
  'Site Teachers': [['name', 'role', 'bio', 'photo_url', 'order', 'publish'], ['Jacob Kyle', 'Founding Director', 'Teaches Sādhana School.', '', '1', 'TRUE'], ['Guest Teacher', 'Guest', 'A visiting teacher.', 'https://example.com/g.jpg', '9', 'FALSE']],
  'Site Testimonials': [['quote', 'name', 'role', 'program', 'publish'], ['A place that treated me like a thinker.', 'Maya R.', 'Yoga teacher', 'home', 'TRUE']],
};
// The old EP Website tabs that "Bring it over" copies (by their sheet id there)
const oldSite = { 1001: siteTabs['Site Teachers'], 1002: siteTabs['Site Testimonials'] };
delete siteTabs['Site Teachers']; delete siteTabs['Site Testimonials'];
const sheetIds = {}; let nextSheet = 5000;
const kitDrafts = [];
const lw = { broadcasts: [] };
const kitSeqs = [];
const kitTags = [{ id: 1, name: 'Navaratri 2026' }, { id: 2, name: 'Member: Wisdom School' }, { id: 3, name: 'Enrolled · Fall 2026' }];
// Weekly Scaffolding issues relative to today: two went out (published in Kit), one never did
const sunday = k => { const d = new Date(Date.now() + (((7 - new Date().getUTCDay()) % 7) + 7 * k) * 864e5); return d.toISOString().slice(0, 10); };
const scaffIssues = [[sunday(-3), 'Sent', '7', 'Gathering the threads', 'A quiet week', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'https://app.kit.com/campaigns/301/draft'],
  [sunday(-2), 'Draft', '8', 'Never finished', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
  [sunday(-1), 'Sent', '9', 'What the body knows', 'Notes from the week', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 'https://app.kit.com/campaigns/302/draft']];
// Kit as it was on 25 Nov (Teachers & Email tests): drafts with no event ID, stale drafts, the two Meditation Monday reminders for one day, a linked promo
const kdate = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10) + 'T16:00:00Z';
const kitExtra = [
  ...[['1', 'The year turns'], ['2', 'What are you keeping?'], ['3', 'What are you ready to release?'], ['4', 'One small practice']].map(([n, t], i) => ({ id: 200 + i, subject: `Road to Resolution ${n}: ${t}`, description: `Road to Resolution ${n}`, send_at: null, published_at: null, created_at: kdate(-9) })),
  { id: 210, subject: 'WR1 reminder', description: '', send_at: null, published_at: null, created_at: kdate(-40) },
  { id: 211, subject: 'WR2 reminder', description: '', send_at: null, published_at: null, created_at: kdate(-40) },
  { id: 212, subject: '[NEEDS CONTENT] The Weekly Scaffolding No. 5', description: '', send_at: null, published_at: null, created_at: kdate(-20) },
  { id: 213, subject: 'Test email', description: '', send_at: null, published_at: null, created_at: kdate(-60) },
  { id: 220, subject: 'Meditation Monday begins in one hour', description: `[MM-REMINDER ${kdate(5).slice(0, 10)}]`, send_at: kdate(5), published_at: null, created_at: kdate(-3) },
  { id: 221, subject: 'Meditation Monday today at 12pm ET', description: '', send_at: kdate(5), published_at: null, created_at: kdate(-3) },
  { id: 301, subject: 'Gathering the threads', description: `Weekly Scaffolding ${sunday(-3)}`, send_at: kdate(-21), published_at: kdate(-21), created_at: kdate(-25) },
  { id: 302, subject: 'What the body knows', description: `Weekly Scaffolding ${sunday(-1)}`, send_at: kdate(-7), published_at: kdate(-7), created_at: kdate(-12) },
  { id: 230, subject: 'Join us: Recognition in practice', description: '[{LRL}] Promo #1 · LRL · everyone', send_at: kdate(1), published_at: null, created_at: kdate(-5) },
  { id: 231, subject: 'Last week’s lecture', description: '[{LRL}] Promo #0', send_at: kdate(-10), published_at: kdate(-10), created_at: kdate(-12) },
];

// EP Support KB (Entries, Handoffs) and a Zendesk stand-in for the Support page
const kbEntries = [['ID', 'Replaces', 'Topic', 'Programs', 'Platform', 'Question', 'Other phrasings', 'Public answer', 'Ether notes', 'Hand to Ichha when', 'Public', 'Status', 'Owner', 'Last reviewed', 'Open question'],
  ['c04', 'A02', 'Your Course Dashboard', 'All', 'Circle', 'I paid, but my course isn\'t in my dashboard.', 'Paid but no access; course missing after purchase', 'Sign out and back in, and check you\'re signed in with the email you paid with. If it\'s still missing, our team will add it for you.', 'Several of these came from Meta ad checkouts.', 'Always.', 'Yes', 'Draft', 'Ichha', '2026-10-15', ''],
  ['b01', 'A09', 'Billing, refunds & cancelling', 'All', '', 'Can I get a refund?', 'Refund policy; money back', 'Courses and certificate programs: a full refund within 30 days of purchase.', 'Never say a refund has been made.', 'A course within 30 days.', 'Yes', 'Live', 'Jacob', '2026-10-15', '']];
const kbHandoffs = [['Time (UTC)', 'Zendesk ticket', 'Entry used', 'Topic', 'Gap (no entry)', 'Summary for Ichha', 'Test run'],
  [new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 16).replace('T', ' '), '9102', 'none', 'other', 'Yes', 'Asks whether the Devī Gītā course has a reading list in Spanish.', '']];
const zdUsers = [{ id: 1, name: 'Maya Rivers', email: 'maya@example.com', role: 'end-user' }, { id: 2, name: 'PayPal', email: 'service@paypal.com', role: 'end-user' }, { id: 3, name: 'Ichha Nihalani', email: 'ichha@embodiedphilosophy.com', role: 'agent' }, { id: 4, name: 'Sam Lee', email: 'sam@example.com', role: 'end-user' }];
const zdTickets = [
  { id: 9101, subject: '[Chat · c04] dashboard: Paid for Wisdom School but the course is not showing', status: 'new', requester_id: 1, created_at: new Date(Date.now() - 5 * 36e5).toISOString(), updated_at: new Date(Date.now() - 5 * 36e5).toISOString() },
  { id: 9100, subject: 'Refund for Navaratri?', status: 'open', requester_id: 4, created_at: new Date(Date.now() - 30 * 36e5).toISOString(), updated_at: new Date(Date.now() - 26 * 36e5).toISOString() },
  { id: 9099, subject: 'You received a payment', status: 'new', requester_id: 2, created_at: new Date(Date.now() - 8 * 36e5).toISOString(), updated_at: new Date(Date.now() - 8 * 36e5).toISOString() },
];
const zdComments = { 9101: [{ id: 1, author_id: 1, public: true, created_at: zdTickets[0].created_at, plain_body: 'Hi, I paid for Wisdom School yesterday but nothing shows in my dashboard. My email is maya@example.com.' }],
  9100: [{ id: 2, author_id: 4, public: true, created_at: zdTickets[1].created_at, plain_body: 'I joined Navaratri last week but cannot make the times. Can I get a refund?' }, { id: 3, author_id: 3, public: false, created_at: zdTickets[1].updated_at, plain_body: 'Bought 6 days ago, within 30 days.' }],
  9099: [{ id: 4, author_id: 2, public: true, created_at: zdTickets[2].created_at, plain_body: 'You received a payment of $27.00.' }] };
// Mentee Step Status: a few ticks by the synthetic mentees (no Mentee Schedule tab on purpose: the page then uses the seed in data/mentee-year.json)
const stepStatus = [['email', 'circle_member_id', 'step_id', 'status', 'done_at', 'note', 'updated_by', 'updated_at'],
  ...['maya', 'sam', 'lee'].map(n => [n + '@mentee.test', '', 's-2026-11-start-your-project-notebook', 'done', '2026-11-27T19:00:00Z', '', 'mentee', '2026-11-27T19:00:00Z']),
  ['priya@mentee.test', '', 'r-q1-1', 'done', '2026-11-20T10:00:00Z', '', 'mentee', '2026-11-20T10:00:00Z'],
  ['maya@mentee.test', '', '1to1-2026-11', 'summary', '', 'I want to work on how I open a class.', 'mentee', '2026-11-21T10:00:00Z'],
  // "This month" ticks and skips (m:<YYYY-MM>:<key>): the Progress tab and the student reports
  ['maya@mentee.test', '', 'm:2026-11:buddy', 'skipped', '', '', 'mentee', '2026-11-24T10:00:00Z'],
  ['sam@mentee.test', '', 'm:2026-11:buddy', 'done', '2026-11-23T10:00:00Z', '', 'mentee', '2026-11-23T10:00:00Z'],
  ['lee@mentee.test', '', 'm:2026-11:reflection', 'done', '2026-11-22T10:00:00Z', 'auto', 'mentee', '2026-11-22T10:00:00Z']];
// Mentee Books: the reading list (Ops → Mentee year edits these rows from the month list)
const menteeBooks = [['month', 'starts', 'theme', 'kind', 'title', 'author', 'audio', 'note', 'search', 'asin', 'publish'],
  ['1', '2026-10-21', 'The Condition of Education', 'required', 'Education’s End', 'Anthony Kronman', '', '', '', '', 'TRUE'],
  ['2', '2026-11-16', 'Modern Yoga', 'required', 'The Truth of Yoga', 'Daniel Simpson', '', 'Starts after the first immersion weekend.', '', '', 'TRUE'],
  ['2', '2026-11-16', 'Modern Yoga', 'suggested', 'Yoga Body', 'Mark Singleton', '', '', '', '', 'TRUE']];
// Settings → Sahṛdaya Upāya → One-to-one mentors (lib/mentee/mentors.js): the guest mentor holds the next window and January
const menteeMentors = [['mentor', 'email', 'from', 'to', 'booking_url', 'note', 'publish'],
  ['Mary Reilly Nichols', ex('Mary'), '2026-12-01', '2027-01-31', 'https://calendly.com/embodied-philosophy/sahrdaya-upaya-1-1-with-mary', 'Guest mentor', 'TRUE']];
const tabs = { 'Mentee Step Status': stepStatus, 'Mentee Mentors': menteeMentors, 'Mentee Books': menteeBooks, 'Entries': kbEntries, 'Handoffs': kbHandoffs, 'catalog': [['offering_id', 'status', 'programme', 'card_label', 'kind', 'format', 'depth', 'topics', 'title', 'teachers', 'cover_url', 'price_label', 'checkout_url', 'access', 'requires', 'unlock_note', 'length', 'next_date', 'next_session', 'ce_hours', 'description', 'included', 'sessions', 'published_at', 'updated_at']], ...siteTabs, 'Ops Note': undefined, 'Team': team, 'Track Defaults': defaults, 'Master Schedule': schedule, 'Task Templates': templates, 'Workflows': workflows,'Weekly Plan': weekly, 'Image Library': imgLib,
  'Post History': [['ig_media_id', 'posted_at', 'media_type', 'caption', 'permalink', 'like_count', 'comments_count', 'archived_image_id', 'pillar', 'notes'], ...Array.from({ length: 70 }, (_, i) => [`M${i}`, dayNow(-i * 3 - 1) + 'T15:00:00Z', 'IMAGE', `Post number ${i}: a verse and a painting.`, 'https://instagram.com/p/x' + i, String(200 - i), String(i % 9), '', 'Content', ''])],
  'Quote Library': [['quote_id', 'quote', 'author', 'work', 'publication', 'location', 'source_link', 'themes', 'pillar_fit', 'verified', 'added_by', 'times_used', 'last_used', 'devanagari', 'translation'],
    ['Q1', 'The Self is the light by which all is seen.', 'Kṣemarāja', 'Pratyabhijñāhṛdayam', '', '', '', 'recognition', 'Content', 'TRUE', 'Jacob', '3', '2026-09-01', '', ''],
    ['Q2', 'Consciousness is the world.', 'Abhinavagupta', 'Tantrāloka', '', '', '', 'nondual', 'Practice', 'FALSE', 'Jacob', '0', '', '', ''],
    ['Q3', 'oṃ gaṃ gaṇapataye namaḥ ||', 'Traditional', 'Gaṇapati mantra', '', '', '', 'mantra', 'Practice', 'TRUE', 'Jacob', '0', '', 'ॐ गं गणपतये नमः ॥', 'Salutations to Gaṇeśa, the lord of the troops, remover of obstacles.'],
    ['Q4', 'To love the world or leave it: this is the question every contemplative tradition asks in its own way, and Tantra answers it by refusing the choice. The world is not an obstacle to what is real; it is the very shape that reality takes when it wants to be known, felt, tasted and loved by those who have woken up inside it.', 'Jacob Kyle', 'To Love the World or Leave It', 'Tarka 2', '', '', 'love', 'Content', 'TRUE', 'Jacob', '0', '', '', '']],
  'Caption Bank': [['snippet_id', 'type', 'program', 'text', 'source', 'approved', 'notes'], ['C1', 'cta', 'sadhana', 'Join us live this week.', '', 'TRUE', '']],
  'Rules': [['setting', 'value', 'notes'], ['Feed posts per week', '5', 'Instagram feed'], ['Approval deadline', 'Sunday 18:00 ET', '']],
  'Image Categories': [['category', 'use_in_auto_pick', 'notes'], ['Deity art', 'TRUE', '']],
  'Archive Sources': [['folder_id', 'name', 'include', 'last_synced', 'images_added'], ['F1', 'Ryan graphics', 'TRUE', '2026-10-01', '40']],
  'Teachers': [['email', 'name', 'role', 'bio', 'photo_url', 'status', 'updated_on', 'onboarded_on', 'short_bio', 'pronouns', 'credentials', 'links_json', 'preferred_name', 'photo_alt', 'photo_credit', 'focal_x', 'focal_y', 'photo_versions_json', 'bio_updated_on', 'live_bio', 'live_photo_url', 'review_note', 'review_by', 'review_at', 'hidden'],
    ['abha@example.com', 'Abha Rajbhandari', 'Guest teacher', 'Abha teaches the Wisdom School monthly lecture and has studied the Devī traditions for twenty years.', 'http://localhost:4555/photo/abha.png', 'submitted', '2026-10-05', ''],
    ['nataraj@example.com', 'Nataraj Chaitanya', 'Faculty', 'Nataraj has taught Kashmir Shaivism for many years and leads the Sādhana School reading groups.', 'http://localhost:4555/photo/nataraj.png', 'approved', '2025-06-01', '2025-06-01', '', '', '', '', '', '', '', '', '', '', '2025-06-01', 'Nataraj has taught Kashmir Shaivism for many years and leads the Sādhana School reading groups.', 'http://localhost:4555/photo/nataraj.png'],
    ['onika@example.com', 'Onika Ramsey', 'Faculty', 'Onika teaches embodied practice and writes on the body in the tantric traditions.', 'http://localhost:4555/photo/onika.png', 'approved', '2026-10-20', '2026-10-20', 'Onika teaches embodied practice and writes on the body in tantric traditions.', 'she/her', '', '', '', '', '', '', '', '', '2026-10-20', 'Onika teaches embodied practice and writes on the body in the tantric traditions.', 'http://localhost:4555/photo/onika.png'],
    ['mary@example.com', 'Mary Reilly Nichols', 'Faculty', 'Mary teaches the poetry and philosophy of the Spanda tradition and hosts the CHITHEADS conversations every month.', 'http://localhost:4555/photo/mary-new.png', 'submitted', '2026-11-20', '2026-09-01', '', '', '', '', '', '', '', '', '', '', '2026-09-01', 'Mary teaches the poetry and philosophy of the Spanda tradition.', 'http://localhost:4555/photo/mary.png'],
    ['test@example.com', 'Test Teacher', '', 'x', '', 'on file', '2026-01-01', '']],
  'Course Pages': [['offering', 'slug', 'track', 'teacher_emails', 'title', 'subtitle', 'summary', 'explore', 'audience', 'status', 'circle_space_id'], ['sadhana-fall-2026', 'heart-of-recognition', 'SS', 'jacob@example.com, abha@example.com', 'The Heart of Recognition', 'Fall Sādhana 2026', 'Kṣemarāja’s little masterpiece, read closely over eight weeks.', 'Weekly live seminar\nRecordings of every session\nReading guide', 'Students of yoga and Indian philosophy', 'submitted', '2002'], ['E003', 'old-course', 'EVENT', 'x@example.com', 'An earlier course', '', '', '', '', 'published', ''], ['mm-nov-2026', 'mm-nov', 'MM', 'abha@example.com', 'Meditation Mondays: November', '', 'A month of Monday practice.', 'Live sit every Monday', '', 'submitted', '']],
  // Circle event sync: which Circle space each program's live sessions go in
  'Circle Groups': [['offering', 'circle_access_group_ids', 'name', 'circle_event_space_id'], ['sadhana-fall-2026', '7', 'SS 26-27 · Fall', '3001'], ['SS', '', 'Sādhana School · Live', '3001']],
  'Weekly Scaffolding': [['Send Date', 'Status', 'Issue No', 'Subject', 'Preview Text', 'Events Intro', 'Reflection Headline', 'Reflection Body', 'Reflection URL', 'Sanskrit Devanagari', 'Sanskrit IAST', 'Sanskrit Translation', 'Sanskrit Source', 'Video Title', 'Video Meta', 'Video Caption', 'Video URL', 'Video Thumbnail', 'Tarka Issue', 'Tarka Title', 'Tarka Author', 'Tarka Teaser', 'Tarka URL', 'PS', 'Kit Draft', 'Built At', 'Notes', 'Pilgrimage Title', 'Pilgrimage Body', 'Pilgrimage URL', 'Pilgrimage Button'],
    ['2026-10-11', 'Draft', '1', 'The Nine Nights begin', 'Navaratri starts Sunday'], ['2026-10-18', 'Draft', '2'], ['2026-10-25', 'Draft', '3'],
    ...scaffIssues],
  'Event Details': [['ID']] };

// ---------- team calendar (Google Calendar events) ----------
const at = (n, h) => `${day(n)}T${String(h).padStart(2, '0')}:00:00-04:00`;
const meetings = [
  { id: 'm1', summary: 'Weekly team sync', start: { dateTime: at(1, 10) }, end: { dateTime: at(1, 11) }, hangoutLink: 'https://meet.google.com/abc-defg-hij', attendees: team.slice(1, 5).map(r => ({ email: r[1], displayName: r[0], responseStatus: 'accepted' })) },
  { id: 'm2', summary: 'Navaratri check-in', start: { dateTime: at(3, 14) }, end: { dateTime: at(3, 14) }, attendees: [team[1], team[3]].map(r => ({ email: r[1], displayName: r[0], responseStatus: 'accepted' })) },
  { id: 'm3', summary: 'Marketing planning', start: { dateTime: at(6, 11) }, end: { dateTime: at(6, 12) }, attendees: [team[1], team[4]].map(r => ({ email: r[1], displayName: r[0], responseStatus: 'accepted' })) },
];

// ---------- writable Schedule + Event Details; Master Schedule rebuilt from them, like the real formulas ----------
const SCHED_H = ['ID', 'Date', 'Day', 'Track', 'Event', 'Teachers & Hosts', 'Time', 'Status', 'Promo Starts', 'Notes', 'Owner (plan)', 'Audience'];
const DET_H = ['ID', 'Date', 'Track', 'Event', 'Series', 'Teacher/Host Emails', 'Public Title', 'Host Label', 'Website', 'Registration URL', 'Summary', 'Price Label', 'Public Note', 'Zoom Type', 'Zoom Link', 'Live Duration', 'Vimeo Video ID', 'Course Host', 'Enrolled Tag'];
const ms = schedule.slice(1).map((r, i) => ({ ...Object.fromEntries(H.map((h, j) => [h, r[j]])), ID: 'E' + String(i + 1).padStart(3, '0') }));
const idOf = t => ms.find(m => String(m.Event).includes(t))?.ID; // Kit's mock descriptions name events by what the schedule really calls them
for (const k of kitExtra) k.description = k.description.replace('{LRL}', idOf('Recognition in practice'));
tabs['Schedule'] = [['Schedule'], ['How to use'], ['Next ID'], SCHED_H, ...ms.map(o => [o.ID, o.Date, '', o.Track, o.Event, o.Teachers, o.Time, o.Status, o['Promo Starts'], o.Notes, o['Teacher / Owner'], o.Audience])];
tabs['Event Details'] = [['Event Details'], ['How to use'], [], DET_H, ...ms.filter((_, i) => i !== 3).map(o => [o.ID, '', '', '', o.Series, o['Teacher/Host Emails'], o['Public Title'], o['Host Label'], o.Website, o['Registration URL'], o.Summary, '', o['Public Note'], o.Zoom, o['Zoom Link'], o.Duration, o['Video ID'], o['Course Host'], o['Enrolled Tag']])];
const objs = (t, hr) => { const h = tabs[t][hr - 1]; return tabs[t].slice(hr).filter(r => r[0]).map(r => Object.fromEntries(h.map((k, j) => [k, r[j] ?? '']))); };
function computed(tab) {
  if (tab === 'Event Details') { // Date/Track/Event come from Schedule by ID
    const sc = Object.fromEntries(objs('Schedule', 4).map(o => [o.ID, o]));
    return tabs[tab].map((r, i) => i < 4 || !r[0] ? r : [r[0], sc[r[0]]?.Date || '', sc[r[0]]?.Track || '', sc[r[0]]?.Event || '', ...r.slice(4)]);
  }
  if (tab === 'Master Schedule') {
    const det = Object.fromEntries(objs('Event Details', 4).map(o => [o.ID, o]));
    return [H, ...objs('Schedule', 4).map(s => { const d = det[s.ID] || {};
      const o = { Date: s.Date, Track: s.Track, Event: s.Event, 'Teacher / Owner': s['Owner (plan)'], Audience: s.Audience, 'Promo Starts': s['Promo Starts'], Status: s.Status, Notes: s.Notes, Time: s.Time,
        Website: d.Website, 'Public Title': d['Public Title'], Teachers: s['Teachers & Hosts'], 'Course Host': d['Course Host'], Zoom: d['Zoom Type'], Duration: d['Live Duration'], 'Registration URL': d['Registration URL'],
        'Video ID': d['Vimeo Video ID'], Summary: d.Summary, Series: d.Series, 'Public Note': d['Public Note'], 'Host Label': d['Host Label'], 'Zoom Link': d['Zoom Link'], 'Teacher/Host Emails': d['Teacher/Host Emails'], 'Enrolled Tag': d['Enrolled Tag'], ID: s.ID };
      return H.map(h => o[h] ?? ''); })];
  }
  return tabs[tab];
}
const colIdx = L => [...L].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const parseRange = r => { const [t, a = 'A1'] = r.split('!'); const m = a.match(/^([A-Z]+)(\d+)?/); return { tab: t.replace(/^'|'$/g, ''), col: colIdx(m[1]), row: Number(m[2] || 1) }; };
function setCells(range, values) {
  const { tab, col, row } = parseRange(range);
  if (!tabs[tab]) throw new Error('no tab ' + tab);
  if (grid[tab] && row - 1 + values.length > grid[tab]) throw new Error('exceeds grid limits');
  if (col + Math.max(0, ...values.map(l => l.length)) > colsOf(tab)) throw new Error(`exceeds grid limits (columns) on ${tab}`);
  values.forEach((line, i) => line.forEach((v, j) => { if (v === null) return; const R = tabs[tab][row - 1 + i] ||= []; while (R.length < col + j) R.push(''); R[col + j] = v; }));
  log('WROTE', range, JSON.stringify(values).slice(0, 160));
}
const body = req => new Promise(r => { let b = ''; req.on('data', c => b += c); req.on('end', () => r(b ? JSON.parse(b) : {})); });

// Ads PR 5 (Audience insights): synthetic purchases in Circle and Kit and a few sent emails, each carrying MARKER names and addresses so a test can prove none of them ever leaves.
// ins is changed by GET /__insights?kit=ok|fail|401|403|404|429&circle=ok|fail|none|401|403|429&bad=0|1&broadcasts=0|1 (kit=fail: purchases and stats answer 500; circle=none: Circle can't list purchases (404)).
const anthropicLog = [];
const whyMode = { mode: 'good' };
const ins = { kit: 'ok', circle: 'ok', bad: false, broadcasts: false };
// Ads outside research (lib/ops/adsresearch.js): a stand-in for Anthropic's web search tool, in the documented response shape (server_tool_use, web_search_tool_result, text blocks with citations).
// research is changed by GET /__research?mode=good|bad|empty|fail|searcherror|pause&sug=good|bad|empty|fail (mode: the search answer. good: eight sourced statements across the six questions (a to f); bad: those plus one of every kind the code must drop;
// empty: "NOTHING_FOUND"; fail: HTTP 500; searcherror: the search tool itself reports an error; pause: the first answer stops with pause_turn and the second finishes it.
// sug: the SECOND request (no web tool: the suggestions, kind "outside_suggestions"), written from what it is sent. good: four suggestions; bad: those plus seven the code must drop; empty: none; fail: HTTP 500; slow: answers after 1.5 s.) Every request is kept in anthropicLog.
// The pages' dates are worked out from today (so the tests do not go stale): research.d14 is the day 14 days ago as a page writes it ("14 November 2026"), research.bad14 a different day of that month.
const MONTHN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ago = n => new Date(Date.now() - n * 864e5);
const dfmt = n => `${ago(n).getUTCDate()} ${MONTHN[ago(n).getUTCMonth()]} ${ago(n).getUTCFullYear()}`;
const pageAge = n => `${MONTHN[ago(n).getUTCMonth()]} ${ago(n).getUTCDate()}, ${ago(n).getUTCFullYear()}`;   // the way the search tool writes page_age
const research = { mode: 'good', sug: 'good', calls: 0, d14: dfmt(14), d200: dfmt(200), bad14: `${(ago(14).getUTCDate() % 27) + 2} ${MONTHN[ago(14).getUTCMonth()]} ${ago(14).getUTCFullYear()}`, year: ago(0).getUTCFullYear() };
const YR = ago(0).getUTCFullYear();
const RS = [
  { url: 'https://www.facebook.com/business/help/mock-policy', title: 'About ad policy updates for education advertisers', page_age: pageAge(14), cite: `From ${dfmt(14)}, ads for online courses will show the course provider’s name in the ad.` },   // new policy: recent
  { url: 'https://www.wordstream.com/blog/mock-benchmarks', title: 'Facebook ad benchmarks by industry', page_age: pageAge(45), cite: `Education advertisers on Meta paid an average cost per click of $1.72 in ${YR}, the benchmark found.` },   // an ad cost benchmark
  { url: 'https://searchengineland.com/mock-black-friday-costs', title: 'Meta ad costs during Black Friday week', page_age: pageAge(9), cite: 'Meta CPMs rose 18% in the week of Black Friday compared with the week before.' },   // this season
  { url: 'https://example-blog.invalid/mock-post', title: 'A blog that is not on the list', page_age: '', cite: 'Meta raised its prices by 40% on 2 February.' },
  { url: 'https://transparency.meta.com/policies/ad-standards/mock-health', title: 'Ad standards: before-and-after images', page_age: '', cite: 'Ads must not include before-and-after images that imply a result; ads with them are rejected.' },   // standing policy: no date at all
  { url: 'https://developers.facebook.com/blog/post/mock-old', title: 'Attribution window update', page_age: pageAge(200), cite: `From ${dfmt(200)} the default attribution window for sign-up ads is seven days.` },   // an old page
  { url: 'https://www.thinkific.com/blog/mock-free-class-funnel', title: 'Free class funnels for course creators', page_age: pageAge(40), cite: `Thinkific found that 24% of people who attended a free class bought a course within a week in ${YR}.` },   // (a) what works
  { url: 'https://kajabi.com/blog/mock-webinar-funnel', title: 'Webinar funnel results', page_age: pageAge(70), cite: `Kajabi reports that creators who used a webinar funnel had a 12% sign-up conversion in ${YR}.` },   // (a) a second, independent source
  { url: 'https://www.yogaalliance.org/mock-teacher-training-demand', title: 'Demand for teacher training', page_age: pageAge(100), cite: `Yoga Alliance reports that searches for meditation teacher training were 31% higher in ${YR} than in ${YR - 1}.` },   // (b) demand
  { url: 'https://www.podia.com/articles/mock-payment-plans', title: 'Payment plans and course sales', page_age: pageAge(30), cite: `Podia reports that creators offering payment plans saw 22% higher course sales in ${YR}.` },   // (c) pricing
  { url: 'https://developers.facebook.com/blog/post/mock-attribution', title: 'New attribution option for sign-up ads', page_age: pageAge(20), cite: `From ${dfmt(20)}, advertisers can choose a one-day click attribution window for sign-up ads.` },   // (e) what Meta changed
  { url: 'https://www.thinkific.com/blog/mock-old-pricing', title: 'Pricing a course (an older post)', page_age: pageAge(400), cite: 'Thinkific reports that bundles raised the average order by 19% in 2024.' },   // a page more than a year old
];
const researchAnswer = mode => {
  const C = (i, text) => ({ type: 'text', text, citations: [{ type: 'web_search_result_location', url: RS[i].url, title: RS[i].title, encrypted_index: 'x', cited_text: RS[i].cite }] });
  const search = [{ type: 'server_tool_use', id: 'srvtoolu_mock1', name: 'web_search', input: { query: 'meta ads policy education' } }, { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_mock1', content: RS.map(r => ({ type: 'web_search_result', url: r.url, title: r.title, page_age: r.page_age, encrypted_content: 'mock-encrypted' })) }];
  const gap = { type: 'text', text: '\n\n' };
  const good = [C(6, `(a) Thinkific reports that 24% of people who attended a free class bought a course within a week in ${YR}.`), gap, C(7, `(a) Kajabi reports that creators who used a webinar funnel had a 12% sign-up conversion in ${YR}.`), gap,
    C(8, `(b) Yoga Alliance reports that searches for meditation teacher training were 31% higher in ${YR} than in ${YR - 1}.`), gap, C(9, `(c) Podia reports that creators offering payment plans saw 22% higher course sales in ${YR}.`), gap,
    C(1, `(d) WordStream reports an average cost per click of $1.72 for education advertisers on Meta in ${YR}.`), gap, C(2, '(d) Search Engine Land reports that Meta CPMs rose 18% in the week of Black Friday compared with the week before.'), gap,
    C(10, `(e) Meta says that from ${dfmt(20)} advertisers can choose a one-day click attribution window for sign-up ads.`), gap, C(0, `(f) Meta says that from ${dfmt(14)} ads for online courses show the course provider’s name.`)];
  if (mode === 'empty') return [...search.slice(0, 1), { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_mock1', content: [] }, { type: 'text', text: 'NOTHING_FOUND' }];
  if (mode === 'searcherror') return [search[0], { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_mock1', content: { type: 'web_search_tool_result_error', error_code: 'unavailable' } }, { type: 'text', text: 'NOTHING_FOUND' }];
  const cite = i => ({ type: 'web_search_result_location', url: RS[i].url, title: RS[i].title, cited_text: RS[i].cite });
  const T = (text, i) => [{ type: 'text', text: '\n\n' }, { type: 'text', text, citations: [cite(i)] }];
  if (mode === 'bad') return [...search, ...good,
    ...T(`(f) Meta says that from ${dfmt(14)} ads for online courses show the course provider’s name.`, 0),   // a duplicate
    { type: 'text', text: '\n\n' }, { type: 'text', text: '(f) Meta says the Learning Hub page confirms a new fee.', citations: [{ type: 'web_search_result_location', url: 'https://www.facebook.com/business/never-returned', title: 'Never returned', cited_text: 'a new fee' }] },   // an address the search never returned
    ...T('(d) WordStream reports an average cost per lead of $4.80 for wellness advertisers.', 1),   // a number that is not in the source
    ...T(`(f) Meta says from ${research.bad14} ads for online courses show the course provider’s name.`, 0),   // a date that is not in the source
    ...T('(f) Meta says advertisers should add the course provider’s name to every online course ad.', 0),   // advice
    ...T('(f) Meta says the course provider’s name appears on online course ads because trust matters.', 0),   // a reason
    ...T('(e) Meta announced a brand new way to schedule reels for creators.', 0),   // words that are not in the source
    ...T('(d) A blog says Meta raised its prices by 40% on 2 February.', 3),   // a site not on the list
    { type: 'text', text: '\n\nMeta will almost certainly change every rule in 2027, and nobody knows why.\n\n' },   // no source at all
    { type: 'text', text: '(f) Meta says courses show a name.', citations: [{ type: 'web_search_result_location', url: RS[0].url, title: RS[0].title, cited_text: '' }] },   // a source with no text
    ...T('(f) Meta’s ad standards list before-and-after images as content that gets ads rejected.', 4),   // standing policy with no date: not recent
    ...T(`(e) Meta says the default attribution window for sign-up ads is seven days from ${dfmt(200)}.`, 5),   // a page 200 days old, for a question about what is new
    ...T(`(f) Meta says that from ${dfmt(14)} ads for online courses show the course provider’s name,`, 0),   // cut off mid-sentence (ends in a comma)
    ...T(`Meta says that from ${dfmt(14)} ads for online courses will show the course provider’s name in the ad.`, 0),   // does not say which question it answers
    ...T('(c) Thinkific reports that bundles raised the average order by 19% in 2024.', 11)];   // a page more than a year old, for a question about what is working now
  return [...search, ...good];
};
// The SECOND request of a look (the suggestions, kind "outside_suggestions"): written only from what it was sent. Good = four suggestions that pass the checks (ids and numbers copied from what it was sent);
// bad = those plus seven that must be dropped (an id that does not exist, a number in none of its sources, an outside claim in none of them, a promise, no outside statement, a duplicate, a number of ours that was not given).
const suggestionsAnswer = (asked, mode) => {
  const ss = asked.statements || [], ours = asked.ours || [], by = rx => ss.find(x => rx.test(x.text))?.id, e1 = ours[0], eOf = e => (e ? [e.id] : []), eSay = e => (e ? ` In our own numbers, ${e.label}: ${e.text}.` : '');
  const [freeClass, webinar, demand, plans, cpc, cpm, attribution] = [/free class/, /webinar/, /teacher training/, /payment plans/, /cost per click/, /CPMs/, /attribution window/].map(by);
  if (mode === 'empty') return { suggestions: [] };
  const good = [
    { headline: 'Try a free-class funnel before the next course opens', kind: 'ad angle', why: `Thinkific reports that 24% of free class attendees bought a course, and Kajabi reports a 12% sign-up conversion for webinar funnels.${eSay(e1)}`, try: 'Offer one free class to the email list before the next course and note how many attendees sign up.', outside_ids: [freeClass, webinar], ep_ids: eOf(e1) },
    { headline: 'Worth watching ad costs closely over the holiday weeks', kind: 'timing', why: 'Search Engine Land reports that Meta CPMs rose 18% in the week of Black Friday, and WordStream reports an average cost per click of $1.72 for education advertisers on Meta. Meta says advertisers can choose a one-day click attribution window for sign-up ads.', try: 'Check the cost per click each morning this week and pause the weakest ad if it climbs.', outside_ids: [cpm, cpc, attribution], ep_ids: eOf(e1) },
    { headline: 'Offer a payment plan on the next course', kind: 'offer', why: `Podia reports that creators offering payment plans saw 22% higher course sales.${eSay(e1)}`, try: 'Add a payment plan option to one upcoming course page and compare sign-ups with the last course.', outside_ids: [plans], ep_ids: eOf(e1) },
    { headline: 'Consider a short meditation teacher training intensive', kind: 'course idea', why: `Yoga Alliance reports that searches for meditation teacher training were 31% higher than the year before.`, try: 'Ask the email list one question about a short teacher training intensive and count the replies.', outside_ids: [demand], ep_ids: [] },
  ];
  if (mode !== 'bad') return { suggestions: good };
  return { suggestions: [...good,
    { headline: 'Try a webinar funnel for the quiz takers', kind: 'strategy', why: 'Kajabi reports a 12% sign-up conversion for webinar funnels.', try: 'Run one webinar and count the sign-ups.', outside_ids: ['s999'], ep_ids: [] },   // an id that does not exist
    { headline: 'Try a second free class funnel with a replay', kind: 'ad angle', why: 'Thinkific reports that 45% of free class attendees bought a course.', try: 'Send the replay to everyone who registered.', outside_ids: [freeClass], ep_ids: [] },   // a number in none of its sources
    { headline: 'Try influencer takeovers on reels', kind: 'strategy', why: 'Thinkific reports that free class attendees bought a course. Hootsuite found that influencer takeovers attract younger viewers on reels.', try: 'Invite one teacher to take over the account for a day.', outside_ids: [freeClass], ep_ids: [] },   // an outside claim in none of its sources
    { headline: 'Try payment plans that will double course sales', kind: 'offer', why: 'Podia reports that creators offering payment plans saw 22% higher course sales.', try: 'Add a payment plan to one course page.', outside_ids: [plans], ep_ids: [] },   // a promise
    { headline: 'Try a teacher training waitlist', kind: 'course idea', why: 'Yoga Alliance reports that searches for meditation teacher training were 31% higher than the year before.', try: 'Open a waitlist page and count sign-ups.', outside_ids: [], ep_ids: eOf(e1) },   // no outside statement
    { ...good[2] },   // a duplicate
    { headline: 'Try a payment plan for our best seller', kind: 'offer', why: `Podia reports that creators offering payment plans saw 22% higher course sales. In our own numbers, ${e1 ? e1.label : 'the best seller'} is 73%.`, try: 'Add a payment plan to the best seller.', outside_ids: [plans], ep_ids: eOf(e1) },   // a number of ours that was not given
  ] };
};
const daysAgo = (n, h = 10) => new Date(Date.now() - n * 864e5 + (h - 12) * 36e5).toISOString();
const MARK = 'Marker';   // every made-up buyer is called "<Source> Marker Buyer N", with an address at example.invalid
const buyProducts = [['Kali: the dark mother', 150], ['Meditation Pass', 20], ['Spanda Intensive', 45], ['Sādhana School: Fall 2026', 495]];
const circlePurchases = Array.from({ length: 22 }, (_, i) => { const [name, price] = buyProducts[i % 4], n = i < 13 ? 1 + (i % 6) : 8 + (i % 6); return { id: 7000 + i, status: 'paid', created_at: daysAgo(n), amount_cents: price * 100, currency: 'usd', paywall: { id: 300 + (i % 4), name }, utm_campaign: i % 3 === 0 ? 'kali-winter-2027' : '', member: { id: 800 + i, name: `Circle ${MARK} Buyer ${i}`, email: `circle.marker.buyer.${i}@example.invalid` } }; });
const kitPurchases = Array.from({ length: 16 }, (_, i) => { const [name, price] = buyProducts[(i + 1) % 4], n = i < 9 ? 1 + (i % 6) : 8 + (i % 6); return { id: 6000 + i, status: 'paid', transaction_id: `KITTXN-MARKER-${i}`, transaction_time: daysAgo(n), total: price, currency: 'USD', email_address: `kit.marker.buyer.${i}@example.invalid`, subscriber: { id: 900 + i, first_name: `Kit ${MARK} Buyer ${i}`, email_address: `kit.marker.buyer.${i}@example.invalid` }, utm_campaign: i % 4 === 0 ? 'kali-winter-2027' : '', products: [{ pid: 40 + ((i + 1) % 4), name, quantity: 1, unit_price: price, sku: '' }] }; });
const kitSent = [{ id: 31, subject: '[E002] Promo #3', published_at: daysAgo(2), r: 1000, o: 42, c: 6.5 }, { id: 32, subject: '[E002] Promo #4', published_at: daysAgo(4), r: 900, o: 38, c: 5 }, { id: 33, subject: 'A note from the week before', published_at: daysAgo(9), r: 1000, o: 30, c: 3 }];
// Real sales for the ads rules (GET /__sales?reset=1 | ?add=kit|circle&utm=tag&count=3&cents=10000&day=2026-11-20 | ?untagged=1): extra purchases tagged for a test campaign, each with a MARKER
// buyer address that must never leave; untagged=1 strips the campaign tag from the built-in purchases (tagging "not working").
const extraSales = { kit: [], circle: [], untagged: false };
const webVisits = { visits: [], events: [], fail: 0 };
const extraLeads = { rows: [], fail: false };
const siteTags = { rows: [], fail: false };
const salesOf = (list, extra) => [...list.map(p => (extraSales.untagged ? { ...p, utm_campaign: '' } : p)), ...extra];
// The customer ledger (Ads › Customer value; lib/ops/adscustomers.js). A designed set of buyers, set by POST /__ledger { kit: [spec], circle: [spec], pageSize, delayMs, circleMissing } (GET /__ledger?reset=1 clears it,
// ?stats=1 says how many requests each source has had). spec = { who, ago (days before today, New York), cents, product, utm, src, med, status ('paid' | 'refunded' | 'failed'), currency, id, noEmail }.
// While it is set, Kit's /purchases and Circle's paywall_purchases answer from it, a page at a time (Kit by an `after` cursor, Circle by `page`). Every buyer is "Ledger Marker <who>" at ledger.marker.<who>@example.invalid:
// a test searches every stored row, answer, page and log line for those words.
const ledger = { kit: null, circle: null, pageSize: 0, delayMs: 0, circleMissing: false, requests: { kit: 0, circle: 0 } };
const nyAgo = n => { const t = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' }), d = new Date(`${t}T17:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString(); };   // 17:00 UTC of the New York day n days ago: noon or one o'clock in New York, the same calendar day
const ledgerKit = (x, i) => ({ id: 20000 + i, status: x.status || 'paid', ...(x.id === '' ? {} : { transaction_id: x.id || `LEDGER-MARKER-KIT-${i}` }), transaction_time: nyAgo(x.ago), total: x.cents / 100, currency: x.currency || 'USD',
  ...(x.noEmail ? {} : { email_address: `ledger.marker.${x.who}@example.invalid`, subscriber: { id: 5000 + i, first_name: `Ledger Marker ${x.who}`, email_address: `ledger.marker.${x.who}@example.invalid` } }),
  utm_campaign: x.utm || '', utm_source: x.src || '', utm_medium: x.med || '', products: [{ pid: 40, name: x.product || 'Meditation Pass', quantity: 1, unit_price: x.cents / 100 }] });
const ledgerCircle = (x, i) => ({ id: x.id || 30000 + i, status: x.status || 'paid', created_at: nyAgo(x.ago), amount_cents: x.cents, currency: String(x.currency || 'USD').toLowerCase(), paywall: { id: 300, name: x.product || 'Meditation Pass' },
  utm_campaign: x.utm || '', utm_source: x.src || '', utm_medium: x.med || '', member: x.noEmail ? { id: 8000 + i, name: `Ledger Marker ${x.who}` } : { id: 8000 + i, name: `Ledger Marker ${x.who}`, email: `ledger.marker.${x.who}@example.invalid` } });
// The revenue sheet's Transactions tab (also Ads › Customer value, the primary source). There is NO such tab until a test sets one: POST /__txns { values: [[row 1], [row 2], [headings], ...data], delayMs, status } sets the whole tab
// (the test builds every row, so it can shuffle columns or drop a heading); status 403 makes every read of it a refusal; GET /__txns?reset=1 removes the tab again; GET /__txns says how many reads it has had and what range each asked for.
// The fake buyers carry MARKER addresses (*.marker@example.invalid) and a Stripe customer id and notes, none of which may ever be kept.
const txns = { delayMs: 0, status: 0, reads: [] };
const tabsOriginal = {};   // what /__tabs replaced, so GET /__tabs?reset=1 can put it back
const pause = ms => new Promise(r => setTimeout(r, ms));
const circleData = {
  spaces: [
    { id: 2001, name: 'Meditation Mondays: November', slug: 'mm-nov', space_type: 'course', status: 'published', cover_image_url: 'http://localhost:4555/img/cover.png' },
    { id: 2002, name: 'The Heart of Recognition', slug: 'heart', space_type: 'course', status: 'published', cover_image_url: '' },
    { id: 2003, name: 'Spanda Karikas: a close reading', slug: 'spanda', space_type: 'course', status: 'draft', cover_image_url: '' },
    { id: 2004, name: 'Community chat', slug: 'chat', space_type: 'discussion' },
    { id: 3001, name: 'Sādhana School · Live Sessions', slug: 'ss-live', space_type: 'event' },
  ],
  // Circle events (Admin API v2 shape: time and length under event_setting_attributes)
  events: [
    { id: 9001, name: 'Orientation (made by hand)', status: 'published', url: 'https://ss.example.com/c/ss-live/orientation', space: { id: 3001, name: 'Sādhana School · Live Sessions' }, event_setting_attributes: { starts_at: '2026-10-18T16:00:00.000Z', duration_in_seconds: 5400 } },
  ],
  sections: [], lessons: [],
  paywalls: [
    { id: 301, name: 'Meditation Mondays', prices: [{ amount: 15, currency: 'usd', interval: 'month' }], checkout_url: 'https://ss.example.com/checkout/301', space_ids: [2001] },
    { id: 302, name: 'Fall 2026 season', prices: [{ amount: 495, currency: 'usd', interval: 'one_time' }], checkout_url: 'https://ss.example.com/checkout/302', space_ids: [2002] },
  ],
};
if (process.env.MOCK_NOCATALOG) delete tabs.catalog;
// The EP Revenue & Metrics System sheet (Business › Finance reads it; any sheet id serves these tabs). Synthetic: January to the current month of the current year.
// The Ad Agent mode is AUTO so Today's "waiting on your yes" list stays as it was.
{
  const now = new Date(), yr = now.getFullYear(), cur = now.getMonth() + 1, ms = Array.from({ length: 12 }, (_, i) => `${yr}-${String(i + 1).padStart(2, '0')}`);
  const row = (name, f) => [name, ...ms.map((m, i) => f(i + 1, i + 1 <= cur))];
  const usd = n => `$${n.toLocaleString('en-US')}`;
  tabs['P&L'] = [['EP P&L'], ['Line', ...ms],
    ['REVENUE'], row('Sādhana School', (n, past) => past ? usd(8000 + n * 500) : '-'), row('Wisdom School', (n, past) => past ? usd(3000 + n * 200) : '-'), row('Meditation Pass', (n, past) => past ? usd(900 + n * 40) : '-'),
    row('Gross revenue', (n, past) => past ? usd(11900 + n * 740) : '-'), row('Refunds', (n, past) => past ? `($${200 + n * 5})` : '-'), row('Processor fees', (n, past) => past ? `($${350 + n * 10})` : '-'),
    row('Net revenue', (n, past) => past ? usd(11000 + n * 700) : '-'), row('Meta ad spend', (n, past) => past ? usd(2500 + n * 60) : '-'), row('Net revenue after ads', (n, past) => past ? usd(8500 + n * 640) : '-'),
    row('Total operating expenses', (n, past) => past && !(process.env.MOCK_BANK_STOPS && n > Number(process.env.MOCK_BANK_STOPS)) ? usd(6000) : '-'),   // MOCK_BANK_STOPS=9: no bank expenses after September row('Net operating profit', (n, past) => past ? usd(2500 + n * 640) : '-'),
    row('Budgeted revenue', n => usd(12000 + n * 600)), row('Budgeted ad spend', () => usd(2400))];
  tabs.Budget = [['EP Budget'], ['Line', 'Maps to', 'Type', ...ms],
    ['Sādhana School – Full Year', 'Sādhana School', 'Revenue', ...ms.map((m, i) => usd(7000 + i * 300))], ['Wisdom School – Annual', 'Wisdom School', 'Revenue', ...ms.map((m, i) => usd(3500 + i * 100))],
    ['Meta ads', '', 'Ad spend', ...ms.map(() => usd(2400))]];
  tabs.Config = [['Revenue-after-ads goal', '$1,000,000'], ['ROAS target', '1.5x'], ['Ad spend ceiling', '28%']];
  tabs.Overview = [['Revenue after ads, all months', '$85,000'], ['Months to goal', '40'], ['Relay balance', '$52,000'], ['Balance as of', process.env.MOCK_BANK_STOPS ? `${yr}-${String(process.env.MOCK_BANK_STOPS).padStart(2, '0')}-28` : `${yr}-${String(cur).padStart(2, '0')}-01`], ['Runway', '5']];
  tabs['Ad Agent'] = [['Mode (AUTO or RECOMMEND ONLY)', 'AUTO'], ['Pause below ROAS', '1.5'], ['Scale at ROAS', '2'], ['Min spend before judging ($)', '40'], ['No-sale cutoff spend ($)', '75'], ['Min purchases before scaling', '3'], ['Days between budget raises', '2'], [],
    ['Ad Set ID', 'Ad set', 'Campaign', 'Product', 'Objective', 'Spend', 'Purchases', 'Value', 'ROAS', 'Leads', 'CPL', '', '', 'Tier', 'Action', 'Why', 'Status'],
    ['a1', 'Meditation · warm audience', 'Mondays', 'Meditation Pass', '', '420', '11', '660', '1.57', '', '', '', '', 'WINNER', 'Scale +20%', 'Above target for 3 days', 'ACTIVE'],
    ['a2', 'Wisdom School · cold', 'Wisdom', 'Wisdom School', '', '300', '2', '200', '0.67', '', '', '', '', 'LOSING', 'Pause', 'Below the pause line', 'PAUSED']];
}
// Make's Ad Agent writes one row per action to the Agent Log tab (header names as on the real sheet; the tests fill the rows with PUT, dated relative to today)
tabs['Agent Log'] = [['Log ID', 'Timestamp', 'Ad Set ID', 'Ad Set', 'Campaign', 'Action', 'Status Before', 'Status After', 'Budget Before (cents)', 'Budget After (cents)', 'Reason', 'Reversed', 'Reversed At', 'Today\'s changes (read by the daily digest — don\'t edit)']];
const hiddenTabs = {};   // GET /__tab?name=Agent Log&gone=1 hides a tab (the sheet answers "unable to parse range"), gone=0 brings it back
const grid = {};
// Column grid like Google's: a tab is as wide as its widest row (at least 26); writing past it is a 400
const cgrid = {};
const colsOf = t => (cgrid[t] ??= Math.max(26, ...(tabs[t] || []).map(r => r.length)));
const readLog = [];
const calendlyCancelled = new Set(), calendlyHours = {}, calendlyMade = [];
const zoomState = { scopes: true, meetings: [{ id: 84444444444, topic: 'Sahṛdaya Upāya 1:1 (guest mentor)', type: 2, join_url: 'https://us02web.zoom.us/j/84444444444', start_url: 'https://us02web.zoom.us/s/84444444444?zak=mock' }] };
// Gusto (lib/ops/gusto.js, GUSTO_API_BASE=$M/gusto): OAuth, contractors, contractor payment groups. Synthetic people only.
// Every token use is checked; refresh tokens work once (as at Gusto). GUSTO CREATE / GUSTO CANCEL lines in the log are the only "payments".
const gustoState = { access: new Set(), refresh: new Set(), groups: [], expireNext: false, contractors: [
  { uuid: 'gc-steph', first_name: 'Stephanie', last_name: 'Corigliano', email: 'steph.mock@example.invalid', wage_type: 'Fixed', hourly_rate: '0.00', is_active: true, onboarded: true, payment_method: 'Direct Deposit', type: 'Individual' },
  { uuid: 'gc-floss', first_name: 'Floss', last_name: 'Harry', email: 'floss@embodiedphilosophy.com', wage_type: 'Hourly', hourly_rate: '30.00', is_active: true, onboarded: true, payment_method: 'Direct Deposit', type: 'Individual' },
  { uuid: 'gc-abha', first_name: 'Abha', last_name: 'Rajbhandari', email: 'abha.other@example.invalid', wage_type: 'Fixed', hourly_rate: '0.00', is_active: true, onboarded: true, payment_method: 'Check', type: 'Individual' },
  { uuid: 'gc-mary', first_name: 'Mary', last_name: 'Reilly-Nichols', email: 'mary.other@example.invalid', wage_type: 'Hourly', hourly_rate: '50.00', is_active: true, onboarded: true, payment_method: 'Direct Deposit', type: 'Individual' },
  { uuid: 'gc-jk', first_name: 'Jacob', last_name: 'Parkinson', email: 'jk.other@example.invalid', wage_type: 'Fixed', hourly_rate: '0.00', is_active: true, onboarded: true, payment_method: 'Direct Deposit', type: 'Individual' },
  { uuid: 'gc-gone', first_name: 'Old', last_name: 'Contractor', email: 'old@example.invalid', wage_type: 'Fixed', hourly_rate: '0.00', is_active: false, onboarded: true, payment_method: 'Direct Deposit', type: 'Individual' },
] };
const send = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };

const gradientPng = (w = 1200, h = 800) => {
        const rows = [];
        for (let y = 0; y < h; y++) { const r = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++) { r[1 + x * 3] = (x * 255 / w) | 0; r[2 + x * 3] = (y * 255 / h) | 0; r[3 + x * 3] = ((x / 60 | 0) + (y / 60 | 0)) % 2 ? 200 : 90; } rows.push(r); }
        const crc = b => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } c = 0xffffffff; for (const x of b) c = t[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
        const chunk = (ty, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(ty), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
        const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
        const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
        
        return png;
      };
// Stripe trial subscriptions for the Free trials card: times are relative to now (days), customers are made-up ids. Expected (trials.mjs): Meditation Pass 7 started, 1 in trial,
// 1 set to cancel in trial, 5 finished: 3 paid (2 paying now, 1 paid then left), 2 dropped (60%); Wisdom School 3 started, 3 finished, 1 paid; a subscription with no trial is ignored.
const stripeMock = { status: 0, reads: 0 };
const stripeSubs = () => {
  const now = Math.floor(Date.now() / 1000), d = n => now - n * 86400;
  const sub = (i, prod, startedDaysAgo, status, extra = {}) => ({ id: `sub_mock${String(i).padStart(3, '0')}`, object: 'subscription', customer: `cus_mock${i}`, status, created: d(startedDaysAgo), trial_start: d(startedDaysAgo), trial_end: d(startedDaysAgo - 7), ended_at: null, canceled_at: null, cancel_at_period_end: false, items: { data: [{ price: { product: prod } }] }, ...extra });
  return [
    sub(1, 'prod_MP', 1, 'trialing'),
    sub(2, 'prod_MP', 3, 'trialing', { cancel_at_period_end: true }),
    sub(3, 'prod_MP', 10, 'canceled', { canceled_at: d(4), ended_at: d(3) }),        // ended at the trial's end: dropped
    sub(4, 'prod_MP', 20, 'canceled', { canceled_at: d(16), ended_at: d(15) }),
    sub(5, 'prod_MP', 30, 'active'),
    sub(6, 'prod_MP', 45, 'active'),
    sub(7, 'prod_MP', 50, 'canceled', { canceled_at: d(10), ended_at: d(9) }),       // paid a month, then left
    sub(8, 'prod_WS', 25, 'canceled', { canceled_at: d(19), ended_at: d(18) }),
    sub(9, 'prod_WS', 26, 'canceled', { canceled_at: d(20), ended_at: d(19) }),
    sub(10, 'prod_WS', 26, 'active'),
    { ...sub(11, 'prod_WS', 12, 'active'), trial_start: null, trial_end: null },         // no trial: not counted
  ];
};
const resendSent = [];
// The team mailbox (Gmail API): what has arrived, and what the app sent as team@. /gmail/__inject adds a teacher's email.
const gmailIn = [], gmailSent = [];
const busy429 = { n: 0 };
let quizMode = 'ok';
const quizKeys = { leads: [], fingerprint: undefined };
const stripeQuiz = { subs: [], noCustomers: false };
http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const p = url.pathname;
  try {
    // The quiz site (Quiz place, lib/ops/quizadmin.js): GET /quiz/api/admin/insights answers quiz-fixture.json when x-ep-key is the throwaway test key, else 404 (as the real site does).
    // /__quiz?mode=down makes it answer 500; mode=ok puts it back. Read only; nothing about a person is in the fixture.
    if (p === '/__quiz') { quizMode = url.searchParams.get('mode') || 'ok'; return send(res, 200, { mode: quizMode }); }
    if (p === '/quiz/api/admin/insights') {
      if (req.headers['x-ep-key'] !== 'mock-quiz-key-not-real') { res.writeHead(404); return res.end('Not found'); }
      if (quizMode === 'down') return send(res, 500, { error: 'down' });
      const fx = JSON.parse(fs.readFileSync(new URL('./quiz-fixture.json', import.meta.url), 'utf8'));
      return send(res, 200, { ...fx, filter: Object.fromEntries(url.searchParams) });
    }
    // The quiz's leads as match keys (Return on quiz ads, lib/ops/quizreturn.js): POST /__quizkeys { leads: [{ addr, at, source, campaign, content }], fingerprint? } sets them; the mock turns each
    // synthetic address into its match key with the same derivation as the quiz site. GET /quiz/api/admin/lead-keys answers like the real site (404 without the key).
    if (p === '/__stripequiz' && req.method === 'POST') { const b = await body(req); stripeQuiz.subs = b.subs || []; stripeQuiz.noCustomers = !!b.noCustomers; return send(res, 200, { subs: stripeQuiz.subs.length }); }
    if (p === '/__quizkeys' && req.method === 'POST') { const b = await body(req); quizKeys.leads = b.leads || []; quizKeys.fingerprint = b.fingerprint; return send(res, 200, { leads: quizKeys.leads.length }); }
    if (p === '/quiz/api/admin/lead-keys') {
      if (req.headers['x-ep-key'] !== 'mock-quiz-key-not-real') { res.writeHead(404); return res.end('Not found'); }
      if (quizMode === 'down') return send(res, 500, { error: 'down' });
      const sk = crypto.createHash('sha256').update('ep-quiz-match-v1:mock-quiz-key-not-real').digest(), mac = t => crypto.createHmac('sha256', sk).update(t).digest('hex');
      return send(res, 200, { days: 400, fingerprint: quizKeys.fingerprint ?? mac('fingerprint').slice(0, 12), leads: quizKeys.leads.map(l => ({ k: mac(`person|${String(l.addr).trim().toLowerCase()}`), at: l.at, source: l.source || '', medium: l.medium || '', campaign: l.campaign || '', content: l.content || '' })) });
    }
    if (p === '/token' && req.method === 'POST') return send(res, 200, { access_token: 'mock', expires_in: 3600 });
    // Sheet-read counter for the tests (EP Ops 2 step 9): GET /__reads lists every sheet read since the last GET /__reads?reset=1
    if (p === '/__setrows' && req.method === 'POST') { const b = await body(req); tabs[b.tab] = b.rows; delete grid[b.tab]; delete cgrid[b.tab]; return send(res, 200, { rows: b.rows.length }); }   // tests: replace a whole tab (the Agent Log rows, dated relative to today)
    if (p === '/__tab') { const n = url.searchParams.get('name'); if (url.searchParams.get('gone') === '1' && tabs[n]) { hiddenTabs[n] = tabs[n]; delete tabs[n]; } if (url.searchParams.get('gone') === '0' && hiddenTabs[n]) { tabs[n] = hiddenTabs[n]; delete hiddenTabs[n]; } return send(res, 200, { hidden: Object.keys(hiddenTabs) }); }
    // Real leads for the ads rules (lib/ops/adsrealleads.js reads REPORT_TEST_LEADS_URL = this mock's /__leads/rows, test only): finished-quiz totals per day and campaign tag.
    // GET /__leads?reset=1 | ?add=1&utm=tag&count=3&day=2026-11-20 | ?fail=1 (the rows address answers 503, the quiz "unreadable") | ?fail=0. Counts only, as the real view gives.
    if (p === '/__leads') {
      if (url.searchParams.get('reset')) { extraLeads.rows = []; extraLeads.fail = false; }
      if (url.searchParams.has('fail')) extraLeads.fail = url.searchParams.get('fail') === '1';
      if (url.searchParams.get('add')) extraLeads.rows.push({ day: url.searchParams.get('day') || daysAgo(1).slice(0, 10), utm_campaign: String(url.searchParams.get('utm') || '').toLowerCase(), count: Number(url.searchParams.get('count')) || 1 });
      return send(res, 200, { rows: extraLeads.rows.length, fail: extraLeads.fail });
    }
    if (p === '/__leads/rows') return extraLeads.fail ? send(res, 503, { error: 'mock: the quiz is unreadable' }) : send(res, 200, { rows: extraLeads.rows });
    // The website's matched Kit sales (lib/ops/sitepurchasetags.js → SITE_URL/api/ads/purchase-tags, x-ep-key = ADS_TAGS_KEY). GET /__sitetags?reset=1 | ?add=1&utm=&product=&count=&cents=&day= | ?fail=1|0
    if (p === '/__sitetags') {
      if (url.searchParams.get('reset')) { siteTags.rows = []; siteTags.fail = false; }
      if (url.searchParams.has('fail')) siteTags.fail = url.searchParams.get('fail') === '1';
      if (url.searchParams.get('add')) siteTags.rows.push({ day: url.searchParams.get('day') || daysAgo(1).slice(0, 10), product: url.searchParams.get('product') || 'Meditation Pass', utm_campaign: url.searchParams.get('utm') || '', count: Number(url.searchParams.get('count')) || 1, cents: Number(url.searchParams.get('cents')) || 1000 });
      return send(res, 200, { rows: siteTags.rows.length, fail: siteTags.fail });
    }
    if (p === '/site/api/ads/purchase-tags') {
      if (req.headers['x-ep-key'] !== 'mock-ads-tags-key') return send(res, 404, 'Not found');
      if (siteTags.fail) return send(res, 503, { ok: false });
      const from = url.searchParams.get('from'), to = url.searchParams.get('to');
      return send(res, 200, { ok: true, rows: siteTags.rows.filter(r => r.day >= from && r.day <= to) });
    }
    // Vercel Web Analytics (lib/ops/pagevisits.js: VERCEL_API_BASE = this mock's /vercel, VERCEL_ANALYTICS_TOKEN = mock-vercel-token).
    // GET /__visits?reset=1 | ?add=visit&utm=&content=&visitors= | ?add=event&name=checkout_click&utm=&content=&visitors=&count= | ?fail=401|402|0
    if (p === '/__visits') {
      if (url.searchParams.get('reset')) { webVisits.visits = []; webVisits.events = []; webVisits.fail = 0; }
      if (url.searchParams.has('fail')) webVisits.fail = Number(url.searchParams.get('fail')) || 0;
      const add = url.searchParams.get('add'), q = k => url.searchParams.get(k) || '';
      if (add === 'visit') webVisits.visits.push({ utmCampaign: q('utm'), utmContent: q('content'), visitors: Number(q('visitors')) || 1, pageviews: Number(q('visitors')) || 1 });
      if (add === 'event') webVisits.events.push({ eventName: q('name') || 'checkout_click', utmCampaign: q('utm'), utmContent: q('content'), visitors: Number(q('visitors')) || 1, count: Number(q('count')) || Number(q('visitors')) || 1 });
      return send(res, 200, { visits: webVisits.visits.length, events: webVisits.events.length });
    }
    const va = p.match(/^\/vercel\/v1\/query\/web-analytics\/(visits|events)\/aggregate$/);
    if (va) {
      if (req.headers.authorization !== 'Bearer mock-vercel-token' || webVisits.fail === 401) return send(res, 401, { error: { code: 'forbidden' } });
      if (webVisits.fail === 402) return send(res, 402, { error: { code: 'payment_required', message: 'Web Analytics Plus is required' } });
      const by = url.searchParams.getAll('by'), f = url.searchParams.get('filter') || '';
      let rows = va[1] === 'visits' ? webVisits.visits : webVisits.events;
      if (/utmContent ne ''/.test(f)) rows = rows.filter(r => r.utmContent);
      if (/eventName eq 'checkout_click'/.test(f)) rows = rows.filter(r => r.eventName === 'checkout_click');
      rows = rows.filter(r => r.utmCampaign);
      const groups = new Map();
      for (const r of rows) { const k = by.map(b => r[b] ?? '').join('|'); const g = groups.get(k) || Object.fromEntries(by.map(b => [b, r[b] ?? ''])); g.visitors = (g.visitors || 0) + r.visitors; if (va[1] === 'visits') g.pageviews = (g.pageviews || 0) + r.pageviews; else g.count = (g.count || 0) + r.count; groups.set(k, g); }
      return send(res, 200, { version: 1, data: [...groups.values()] });
    }
    if (p === '/__sales') {
      if (url.searchParams.get('reset')) { extraSales.kit = []; extraSales.circle = []; extraSales.untagged = false; }
      if (url.searchParams.get('untagged')) extraSales.untagged = url.searchParams.get('untagged') === '1';
      const src = url.searchParams.get('add');
      if (src) for (let i = 0; i < (Number(url.searchParams.get('count')) || 1); i++) { const n = 100 + extraSales.kit.length + extraSales.circle.length, at = url.searchParams.get('day') ? `${url.searchParams.get('day')}T17:00:00Z` : daysAgo(1), usd = (Number(url.searchParams.get('cents')) || 10000) / 100, utm = url.searchParams.get('utm') || '';
        extraSales[src].push(src === 'kit' ? { id: 9000 + n, status: 'paid', transaction_time: at, total: usd, currency: 'USD', email_address: `kit.sales.marker.${n}@example.invalid`, utm_campaign: utm, products: [{ pid: 41, name: 'Meditation Pass', quantity: 1, unit_price: usd }] }
          : { id: 9500 + n, status: 'paid', created_at: at, amount_cents: usd * 100, paywall: { id: 301, name: 'Meditation Pass' }, utm_campaign: utm, member: { id: 7000 + n, name: `Circle ${MARK} Sales ${n}`, email: `circle.sales.marker.${n}@example.invalid` } }); }
      return send(res, 200, { kit: extraSales.kit.length, circle: extraSales.circle.length, untagged: extraSales.untagged });
    }
    // Stripe (Business › Finance › Free trials, lib/ops/trials.js): read only. Made-up trial subscriptions; /__stripe?status=401|403|429|500 makes every read answer that status (0 = normal).
    if (p === '/__stripe') { stripeMock.status = Number(url.searchParams.get('status')) || 0; stripeMock.reads = url.searchParams.get('reset') ? 0 : stripeMock.reads; return send(res, 200, stripeMock); }
    if (p.startsWith('/stripe/v1/')) {
      stripeMock.reads += 1;
      if (req.method !== 'GET') { log('BLOCKED stripe', req.method, p); return send(res, 405, { error: { message: 'read only' } }); }
      if (req.headers.authorization !== 'Bearer mock-stripe-key') return send(res, 401, { error: { message: 'bad key' } });
      if (stripeMock.status) return send(res, stripeMock.status, { error: { message: 'mock refusal' } });
      // Quiz revenue (lib/ops/quizreturn.js) asks with expand[]=data.customer: then only the trials set by POST /__stripequiz { subs: [{ addr, created, status, trial_start, trial_end, product }], noCustomers }
      // are listed, each with its customer's synthetic address; noCustomers: true answers 403, as a key without Read on Customers does.
      if (p === '/stripe/v1/subscriptions' && url.searchParams.getAll('expand[]').includes('data.customer')) {
        if (stripeQuiz.noCustomers) return send(res, 403, { error: { message: 'mock: no customers permission' } });
        return send(res, 200, { object: 'list', data: stripeQuiz.subs.map((s, i) => ({ id: `sub_q${i}`, status: s.status, created: s.created, trial_start: s.trial_start, trial_end: s.trial_end, ended_at: s.ended_at || null, canceled_at: s.canceled_at || null, cancel_at_period_end: false, customer: { id: `cus_q${i}`, email: s.addr }, plan: { product: { id: 'prod_MP', name: s.product || 'Meditation Pass' } } })), has_more: false });
      }
      if (p === '/stripe/v1/subscriptions') {
        const all = stripeSubs(), after = url.searchParams.get('starting_after'), at = after ? all.findIndex(x => x.id === after) + 1 : 0, page = all.slice(at, at + 5);   // small pages so paging is exercised
        return send(res, 200, { object: 'list', data: page, has_more: at + 5 < all.length });
      }
      if (p === '/stripe/v1/products') { const ids = url.searchParams.getAll('ids[]'); return send(res, 200, { object: 'list', data: [['prod_MP', 'Meditation Pass'], ['prod_WS', 'Wisdom School Monthly · 7-day trial']].filter(([id]) => ids.includes(id)).map(([id, name]) => ({ id, name })), has_more: false }); }
      return send(res, 404, { error: { message: 'not found' } });
    }
    if (p === '/__txns') {
      if (req.method === 'POST') { const b = await body(req); tabs.Transactions = (b.values || []).map(r => [...r]); txns.delayMs = Number(b.delayMs) || 0; txns.status = Number(b.status) || 0; txns.reads = []; }
      if (url.searchParams.get('reset')) { tabs.Transactions = undefined; txns.delayMs = 0; txns.status = 0; txns.reads = []; }
      return send(res, 200, { set: !!tabs.Transactions, rows: tabs.Transactions?.length || 0, reads: txns.reads });
    }
    // Any tab of the books, set by a test: POST /__tabs { tabs: { 'Budget': [[row], ...], 'Expenses': null (removes it) } }; GET /__tabs?reset=1 puts back what the mock started with.
    // (Forecast tests: Budget, Expenses, Ad Spend, Prior Years 2022-2025, Transactions, Payroll People. The tab's own rows are the test's; the mock only serves them.)
    if (p === '/__tabs') {
      if (req.method === 'POST') { const b = await body(req); for (const [name, rows] of Object.entries(b.tabs || {})) { if (!(name in tabsOriginal)) tabsOriginal[name] = tabs[name]; tabs[name] = rows ? rows.map(r => [...r]) : undefined; delete grid[name]; delete cgrid[name]; } }
      if (url.searchParams.get('reset')) { for (const [name, rows] of Object.entries(tabsOriginal)) { tabs[name] = rows; delete grid[name]; delete cgrid[name]; delete tabsOriginal[name]; } }
      return send(res, 200, { changed: Object.keys(tabsOriginal) });
    }
    if (p === '/__ledger') {
      if (req.method === 'POST') { const b = await body(req); ledger.kit = (b.kit || []).map(ledgerKit); ledger.circle = (b.circle || []).map(ledgerCircle); ledger.pageSize = Number(b.pageSize) || 0; ledger.delayMs = Number(b.delayMs) || 0; ledger.circleMissing = !!b.circleMissing; ledger.requests = { kit: 0, circle: 0 }; }
      if (url.searchParams.get('reset')) { ledger.kit = null; ledger.circle = null; ledger.pageSize = 0; ledger.delayMs = 0; ledger.circleMissing = false; ledger.requests = { kit: 0, circle: 0 }; }
      return send(res, 200, { set: !!ledger.kit, kit: ledger.kit?.length || 0, circle: ledger.circle?.length || 0, requests: ledger.requests });
    }
    if (p === '/__research') { for (const [k, v] of url.searchParams) research[k] = v; research.calls = 0; return send(res, 200, research); }
    if (p === '/__launchworld') {   // Launch results: POST { broadcasts: [{ id, subject, description, published_at, r, o, c }] } adds sent Kit emails with their stats (r recipients, o open %, c click %); GET ?reset=1 removes them
      if (req.method === 'POST') { const b = await body(req); lw.broadcasts = (b.broadcasts || []).map(x => ({ ...x })); }
      if (url.searchParams.get('reset')) lw.broadcasts = [];
      return send(res, 200, { broadcasts: lw.broadcasts.length });
    }
    if (p === '/__insights') { for (const [k, v] of url.searchParams) ins[k] = k === 'bad' || k === 'broadcasts' ? v === '1' : v; return send(res, 200, ins); }
    if (p === '/__why') { whyMode.mode = url.searchParams.get('mode') || 'good'; return send(res, 200, whyMode); }
    if (p === '/__anthropic-log') { const out = anthropicLog.slice(); if (url.searchParams.get('reset')) anthropicLog.length = 0; return send(res, 200, out); }
    if (p === '/__reads') { const out = { total: readLog.length, reads: readLog.slice() }; if (url.searchParams.get('reset')) readLog.length = 0; return send(res, 200, out); }
    if (p.startsWith('/gusto/')) {
      const G = gustoState, q = p.slice(6);
      if (q === '/__state') { if (req.method === 'POST') { const b = await body(req); if (b.expireNext) G.expireNext = true; if (b.reset) { G.groups = []; } } return send(res, 200, { groups: G.groups, access: G.access.size }); }
      if (q === '/oauth/authorize') { const back = new URL(url.searchParams.get('redirect_uri')); back.searchParams.set('code', 'mock-code'); back.searchParams.set('state', url.searchParams.get('state')); res.writeHead(302, { Location: back.toString() }); return res.end(); }
      if (q === '/oauth/token') {
        const b = await body(req);
        if (b.client_secret !== 'mock-gusto-secret') return send(res, 401, { error: 'invalid_client' });
        if (b.grant_type === 'authorization_code' && b.code !== 'mock-code') return send(res, 400, { error: 'invalid_grant' });
        if (b.grant_type === 'refresh_token') { if (!G.refresh.has(b.refresh_token)) return send(res, 400, { error: 'invalid_grant' }); G.refresh.delete(b.refresh_token); log('GUSTO REFRESH'); }
        const n = Math.random().toString(36).slice(2), access = 'ga-' + n, refresh = 'gr-' + n; G.access.add(access); G.refresh.add(refresh);
        return send(res, 200, { access_token: access, refresh_token: refresh, expires_in: G.expireNext ? (G.expireNext = false, 1) : 7200 });
      }
      const tok = String(req.headers.authorization || '').replace('Bearer ', '');
      if (!G.access.has(tok)) return send(res, 401, { message: 'unauthorized' });
      if (q === '/v1/token_info') return send(res, 200, { resource: { type: 'Company', uuid: 'gco-mock' } });
      if (q === '/v1/companies/gco-mock') return send(res, 200, { uuid: 'gco-mock', name: 'Embodied Philosophy LLC (mock)' });
      if (q === '/v1/companies/gco-mock/contractors') { const pg = Number(url.searchParams.get('page') || 1); return send(res, 200, pg === 1 ? G.contractors : []); }
      const check = b => {
        const errs = [];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b.check_date || '')) errs.push({ error_key: 'check_date', message: 'Check date is invalid.' });
        else if (b.check_date < new Date().toISOString().slice(0, 10)) errs.push({ error_key: 'check_date', message: 'Check date must be in the future.' });
        for (const cp of b.contractor_payments || []) {
          const c = G.contractors.find(x => x.uuid === cp.contractor_uuid);
          if (!c) errs.push({ error_key: 'contractor_uuid', message: 'Contractor not found.' });
          else if (c.wage_type === 'Hourly' && cp.wage) errs.push({ error_key: 'wage', message: 'Hourly contractors cannot have a wage.' });
          else if (c.wage_type === 'Fixed' && cp.hours) errs.push({ error_key: 'hours', message: 'Fixed contractors cannot have hours.' });
        }
        const amount = (b.contractor_payments || []).reduce((s, cp) => { const c = G.contractors.find(x => x.uuid === cp.contractor_uuid); return s + Number(cp.wage || 0) + Number(cp.hours || 0) * Number(c?.hourly_rate || 0) + Number(cp.bonus || 0); }, 0);
        return { errs, totals: { amount: amount.toFixed(2), debit_amount: amount.toFixed(2) } };
      };
      if (q === '/v1/companies/gco-mock/contractor_payment_groups/preview' && req.method === 'POST') {
        const b = await body(req), { errs, totals } = check(b); log('GUSTO PREVIEW', b.check_date, (b.contractor_payments || []).length, totals.amount);
        return errs.length ? send(res, 422, { errors: errs }) : send(res, 200, { uuid: null, check_date: b.check_date, debit_date: b.check_date, totals, submission_blockers: [], contractor_payments: b.contractor_payments });
      }
      if (q === '/v1/companies/gco-mock/contractor_payment_groups' && req.method === 'POST') {
        const b = await body(req), { errs, totals } = check(b);
        if (errs.length) return send(res, 422, { errors: errs });
        const had = G.groups.find(x => x.creation_token === b.creation_token);
        if (had) return send(res, 422, { errors: [{ error_key: 'creation_token', message: 'duplicate creation token' }] });
        const grp = { uuid: 'gpg-' + (G.groups.length + 1), status: 'Unfunded', check_date: b.check_date, debit_date: b.check_date, creation_token: b.creation_token, totals, contractor_payments: b.contractor_payments.map(x => ({ ...x, may_cancel: true, status: 'Unfunded' })) };
        G.groups.push(grp); log('GUSTO CREATE', grp.uuid, b.check_date, totals.amount, b.contractor_payments.map(x => `${x.contractor_uuid}:${x.wage || `${x.hours}h+${x.bonus || 0}`}`).join(' '));
        return send(res, 201, grp);
      }
      const one = q.match(/^\/v1\/contractor_payment_groups\/([^/]+)$/);
      if (one) {
        const grp = G.groups.find(x => x.uuid === one[1]); if (!grp) return send(res, 404, { message: 'not found' });
        if (req.method === 'DELETE') { grp.status = 'Cancelled'; log('GUSTO CANCEL', grp.uuid); return send(res, 204, {}); }
        return send(res, 200, grp);
      }
      return send(res, 404, { message: 'mock gusto: ' + q });
    }
    // Zoom (lib/zoom.js, ZOOM_API_BASE=$M/zoom, ZOOM_OAUTH_BASE=$M/zoomauth): sign-in, the host's meetings, create / read / update.
    // POST /zoom/__scopes {ok:false} makes every call answer like a Zoom app missing its meeting scopes (code 4711).
    if (p.startsWith('/zoomauth/')) return send(res, 200, { access_token: 'mock-zoom', expires_in: 3600 });
    if (p.startsWith('/zoom/')) {
      if (p === '/zoom/__scopes') { zoomState.scopes = (await body(req)).ok !== false; log('ZOOM SCOPES', zoomState.scopes); return send(res, 200, {}); }
      if (!zoomState.scopes) return send(res, 400, { code: 4711, message: 'Invalid access token, does not contain scopes:[meeting:read:list_meetings, meeting:read:list_meetings:admin].' });
      const occ = m => m.type === 8 ? (m.dates || []).map((d, i) => ({ occurrence_id: String(1000 + i), start_time: `${d}T15:00:00Z`, status: 'available' })) : undefined;
      const view = m => ({ ...m, occurrences: occ(m) });
      if (/^\/zoom\/users\/[^/]+\/meetings$/.test(p) && req.method === 'GET') return send(res, 200, { meetings: zoomState.meetings.map(view) });
      if (/^\/zoom\/users\/[^/]+\/meetings$/.test(p) && req.method === 'POST') {
        const b = await body(req), id = 90000000000 + zoomState.meetings.length + 1;
        const start = b.start_time.slice(0, 10), end = b.recurrence?.end_date_time?.slice(0, 10);
        const dates = []; if (b.type === 8) for (let d = start; d < end; d = new Date(Date.parse(d + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10)) if (String(b.recurrence.weekly_days).split(',').includes(String(new Date(d + 'T12:00:00Z').getUTCDay() + 1))) dates.push(d);
        const m = { id, ...b, dates, join_url: `https://us02web.zoom.us/j/${id}` }; zoomState.meetings.push(m);
        log('ZOOM CREATE', id, b.topic, b.type, b.agenda?.split('\n').pop());
        return send(res, 201, view(m));
      }
      const one = p.match(/^\/zoom\/meetings\/(\d+)$/);
      if (one) {
        const m = zoomState.meetings.find(x => String(x.id) === one[1]); if (!m) return send(res, 404, { code: 3001, message: 'Meeting does not exist' });
        if (req.method === 'GET') return send(res, 200, view(m));
        if (req.method === 'PATCH') { Object.assign(m, await body(req)); log('ZOOM UPDATE', m.id); return send(res, 204, {}); }
        if (req.method === 'DELETE') { log('ZOOM DELETE OCCURRENCE', m.id); return send(res, 204, {}); }
      }
      return send(res, 404, {});
    }
    // Calendly (read only): the one-to-one bookings and what each invitee wrote (lib/mentee/calendly.js, CALENDLY_API_BASE=$M/calendly)
    if (p.startsWith('/calendly/')) {
      const iso = h => new Date(Date.now() + h * 3600e3).toISOString();
      const ET = 'http://localhost:' + PORT + '/calendly/event_types/d1488024-05b7-4573-bd2f-24fe13a83e43'; // the app builds this from CALENDLY_API_BASE
      if (p === '/calendly/users/me') return send(res, 200, { resource: { uri: 'https://api.calendly.com/users/U1' } });
      const inv = p.match(/^\/calendly\/scheduled_events\/([^/]+)\/invitees$/);
      if (inv) return send(res, 200, { collection: [inv[1] === 'MOCKEV1' ? { name: 'Maya Rose', email: 'maya@example.test', questions_and_answers: [{ question: 'What would you like to work on, discuss, or what are you struggling with?', answer: 'I keep tasking my students ("relax your belly"). I want to rewrite three cues and bring them. Also: how to choose a talk topic.', position: 0 }] } : inv[1] === 'MOCKEV2' ? { name: 'Sam Tolliver', email: 'sam@example.test', questions_and_answers: [] } : { name: 'Priya Nair', email: 'priya@example.test', questions_and_answers: [{ question: 'What would you like to work on, discuss, or what are you struggling with?', answer: 'The group for my offering: a studio has said yes but wants a different weekend.', position: 0 }] }] });
      // The guest mentor's event type on the same account (Settings → One-to-one mentors), and one booking with her (MOCKEV4)
      const GUEST = 'http://localhost:' + PORT + '/calendly/event_types/aa11bb22-guest-1to1';
      const types = [{ uri: ET, name: 'Sahṛdaya Upāya Monthly 1:1 Mentorship', scheduling_url: 'https://calendly.com/embodied-philosophy/sah-daya-upaya-monthly-1-1-mentorship', active: true, duration: 45, color: '#8247f5', locations: [{ kind: 'zoom_conference' }],
        custom_questions: [{ name: 'What would you like to work on, discuss, or what are you struggling with?', type: 'text', position: 0, enabled: true, required: true, answer_choices: [], include_other: false }] },
        { uri: GUEST, name: 'Sahṛdaya Upāya 1:1 (guest mentor)', scheduling_url: 'https://calendly.com/embodied-philosophy/sahrdaya-upaya-1-1-with-mary', active: true, duration: 45 }, ...calendlyMade];
      // A new mentor's booking page (Settings → One-to-one mentors, a row with no link): POST makes it; MOCK_CALENDLY_NOQUESTIONS=1 refuses custom_questions (as Calendly might)
      if (p === '/calendly/event_types' && req.method === 'POST') {
        const b = await body(req);
        if (process.env.MOCK_CALENDLY_READONLY) { log('CALENDLY EVENT TYPE REFUSED'); return send(res, 403, { title: 'Permission Denied' }); }
        if (b.custom_questions && process.env.MOCK_CALENDLY_NOQUESTIONS) return send(res, 400, { title: 'Invalid Argument', message: 'custom_questions is not allowed' });
        const slug = String(b.name).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        const made = { uri: 'http://localhost:' + PORT + '/calendly/event_types/made-' + (calendlyMade.length + 1), name: b.name, scheduling_url: 'https://calendly.com/embodied-philosophy/' + slug, active: !!b.active, duration: b.duration, locations: b.locations, custom_questions: b.custom_questions || [] };
        calendlyMade.push(made);
        log('CALENDLY EVENT TYPE CREATED', b.name, 'duration:' + b.duration, 'locations:' + (b.locations || []).map(l => l.kind).join(','), 'questions:' + (b.custom_questions || []).length, 'active:' + !!b.active);
        return send(res, 201, { resource: made });
      }
      const oneType = p.match(/^\/calendly\/event_types\/([^/]+)$/);
      if (oneType) { const t = types.find(x => x.uri.endsWith('/' + oneType[1])); return t ? send(res, 200, { resource: t }) : send(res, 404, {}); }
      if (p === '/calendly/event_types') return send(res, 200, { collection: types });
      const cx = p.match(/^\/calendly\/scheduled_events\/([^/]+)\/cancellation$/);
      if (cx && req.method === 'POST') { const b = await body(req); if (process.env.MOCK_CALENDLY_READONLY) { log('CALENDLY CANCEL REFUSED', cx[1]); return send(res, 403, { title: 'Permission Denied' }); } calendlyCancelled.add(cx[1]); log('CALENDLY CANCEL', cx[1], String(b.reason || '').split('\n')[0]); return send(res, 201, { resource: { canceler_type: 'host' } }); }
      // The guest mentor's open times (Custom hours): read, replace (every rule at once, as Calendly does), and the free times they give
      if (p === '/calendly/event_type_availability_schedules') {
        const et = url.searchParams.get('event_type') || '';
        calendlyHours[et] ||= { timezone: 'Europe/London', rules: [] };   // a new booking page with no hours: nothing can be booked yet
        if (req.method === 'GET') return send(res, 200, { collection: [{ event_type: et, availability_setting: 'host', availability_rule: calendlyHours[et] }] });
        if (req.method === 'PATCH') {
          if (process.env.MOCK_CALENDLY_READONLY) { log('CALENDLY HOURS REFUSED'); return send(res, 403, { title: 'Permission Denied' }); }
          const b = await body(req); calendlyHours[et] = b.availability_rule;
          log('CALENDLY HOURS', et.split('/').pop(), b.availability_rule.timezone, b.availability_rule.rules.filter(r => r.type === 'date').map(r => r.date + ' ' + r.intervals.map(i => i.from + '-' + i.to).join(',')).join('; '), 'weekly:' + b.availability_rule.rules.filter(r => r.type === 'wday' && r.intervals.length).length);
          return send(res, 200, { resource: { event_type: et, availability_setting: 'host', availability_rule: b.availability_rule } });
        }
      }
      if (p === '/calendly/event_type_available_times') {
        const et = url.searchParams.get('event_type') || '';
        if (et !== GUEST) return send(res, 200, { collection: [76, 100, 124].map(h => ({ status: 'available', start_time: iso(h), scheduling_url: 'https://calendly.com/embodied-philosophy/sah-daya-upaya-monthly-1-1-mentorship/x' })) });
        const lo = url.searchParams.get('start_time') || '', hi = url.searchParams.get('end_time') || '';
        const free = ((calendlyHours[et] || {}).rules || []).filter(r => r.type === 'date').flatMap(r => r.intervals.map(i => `${r.date}T${i.from}:00Z`)).filter(t => t >= lo.slice(0, 19) && t <= hi.slice(0, 19));
        return send(res, 200, { collection: free.map(t => ({ status: 'available', start_time: t, scheduling_url: 'https://calendly.com/embodied-philosophy/sahrdaya-upaya-1-1-with-mary/x' })) });
      }
      if (p === '/calendly/scheduled_events') return send(res, 200, { collection: [['MOCKEV1', 30, ET], ['MOCKEV2', 54, ET], ['MOCKEV3', 120, ET], ['MOCKEV4', 72, GUEST]].filter(([id]) => !calendlyCancelled.has(id)).map(([id, h, et]) => ({ uri: 'https://api.calendly.com/scheduled_events/' + id, event_type: et, start_time: iso(h), end_time: iso(h + 0.75), location: { join_url: id === 'MOCKEV4' ? 'https://us02web.zoom.us/j/84444444444' : 'https://zoom.example/j/' + id } })) });
      return send(res, 404, {});
    }
    // Google's reads-a-minute limit: GET /__sheets429?n=5 makes the next 5 value reads answer 429 (program-busy.cjs)
    if (p === '/__sheets429') { busy429.n = Number(url.searchParams.get('n') || 0); return send(res, 200, busy429); }
    if (p.startsWith('/v4/spreadsheets/')) {
      if (req.method === 'GET' && p.includes('/values/') && busy429.n > 0) { busy429.n--; log('SHEETS 429'); return send(res, 429, { error: { message: "Quota exceeded for quota metric 'Read requests'" } }); }
      if (process.env.MOCK_READONLY && req.method !== 'GET') { log('BLOCKED sheet write', req.method, decodeURIComponent(p)); return send(res, 403, { error: 'writes blocked' }); }
      if (req.method === 'GET' && !p.includes('/values')) { const names = Object.keys(tabs).filter(t => tabs[t]); return send(res, 200, { sheets: names.map((t, i) => ({ properties: { sheetId: 900 + i, title: t, gridProperties: { rowCount: (grid[t] ??= tabs[t].length), columnCount: colsOf(t) } } })) }); }
      const cp = p.match(/\/sheets\/(\d+):copyTo$/);
      if (cp) { const src = oldSite[cp[1]]; if (!src) return send(res, 404, {}); const id = nextSheet++, t = `Copy of ${cp[1]}`; tabs[t] = src.map(r => [...r]); sheetIds[id] = t; log('COPIED TAB', cp[1], '→', t); return send(res, 200, { sheetId: id, title: t }); }
      if (p.endsWith(':batchUpdate') && !p.includes('/values')) { const b = await body(req); for (const q of b.requests || []) if (q.updateSheetProperties) { const { sheetId, title } = q.updateSheetProperties.properties; const old = sheetIds[sheetId]; tabs[title] = tabs[old]; delete tabs[old]; log('RENAMED TAB', old, '→', title); } for (const q of b.requests || []) if (q.appendDimension) { const t = Object.keys(tabs).filter(t => tabs[t])[q.appendDimension.sheetId - 900]; if (q.appendDimension.dimension === 'COLUMNS') { cgrid[t] = colsOf(t) + q.appendDimension.length; log('ADDED COLUMNS', t, q.appendDimension.length); } else { grid[t] = (grid[t] || 0) + q.appendDimension.length; log('ADDED ROWS', t, q.appendDimension.length); } } for (const q of b.requests || []) if (q.addSheet) { const t = q.addSheet.properties.title; if (tabs[t]) return send(res, 400, { error: { message: 'already exists' } }); tabs[t] = []; log('ADDED TAB', t); } return send(res, 200, {}); }
      if (p.endsWith('/values:batchUpdate')) { const b = await body(req); for (const d of b.data) setCells(d.range, d.values); return send(res, 200, {}); }
      const range = decodeURIComponent(p.split('/values/')[1] || '');
      if (range.endsWith(':append')) { const b = await body(req); const { tab } = parseRange(range.slice(0, -7)); if (!tabs[tab]) return send(res, 400, { error: { message: 'Unable to parse range' } }); for (const l of b.values) tabs[tab].push(l); log('APPENDED', tab, JSON.stringify(b.values).slice(0, 200)); return send(res, 200, {}); }
      if (req.method === 'PUT') { setCells(range, (await body(req)).values); return send(res, 200, {}); }
      const { tab, row } = parseRange(range);
      if (req.method === 'GET') readLog.push(`${tab}!${range.split('!')[1] || ''}${url.searchParams.get('valueRenderOption') === 'FORMULA' ? ' (formula)' : ''}`);
      if (tab === 'Transactions' && req.method === 'GET' && tabs[tab]) { txns.reads.push(range.split('!')[1]); if (txns.delayMs) await pause(txns.delayMs); if (txns.status) return send(res, txns.status, { error: { message: 'The caller does not have permission' } }); }
      if (!tabs[tab]) { log('sheet: no tab', tab); return send(res, 400, { error: { message: `Unable to parse range: ${range}` } }); }
      let values = computed(tab);
      if (tab !== 'Master Schedule') values = values.slice(row - 1);
      if (tab === 'Transactions') { const end = Number((range.split('!')[1] || '').match(/:[A-Z]+(\d+)$/)?.[1]); if (end) values = values.slice(0, end - row + 1); const cols = (range.split('!')[1] || '').match(/^([A-Z]+)\d*(?::([A-Z]+)\d*)?$/); /* only the columns asked for, as Google answers */ if (cols) { const c0 = colIdx(cols[1]), c1 = cols[2] ? colIdx(cols[2]) : c0; values = values.map(r => (r || []).slice(c0, c1 + 1)); }; while (values.length && !(values[values.length - 1] || []).some(c => c !== '')) values.pop(); }
      if (url.searchParams.get('valueRenderOption') === 'FORMULA' && tab === 'Schedule' && row === 4) values = [values[0].map((v, i) => i === 2 ? '={"Day";ARRAYFORMULA(...)}' : v), ...values.slice(1)];
      // MOCK_PIC_FORMULA=1: the Weekly Plan's picture links are lookup formulas on each row (as on some live rows), and the
      // Image Library's public_url header is broken (#REF!), as it has been on the live sheet
      if (process.env.MOCK_PIC_FORMULA && url.searchParams.get('valueRenderOption') === 'FORMULA' && tab === 'Weekly Plan') { const c = values[0]?.indexOf('image_url'); if (c >= 0) values = values.map((r, i) => i === 0 || !r ? r : r.map((v, j) => j === c ? '=IFERROR("https://lh3.googleusercontent.com/d/"&VLOOKUP(L2,\'Image Library\'!A:C,3,0),"")' : v)); }
      if (process.env.MOCK_PIC_FORMULA && tab === 'Image Library' && row === 1) values = [values[0].map(v => v === 'public_url' ? '#REF!' : v), ...values.slice(1)];
      if (url.searchParams.get('valueRenderOption') === 'FORMULA' && tab === 'Event Details' && row === 4) values = [values[0].map((v, i) => i >= 1 && i <= 3 ? `={"${v}";ARRAYFORMULA(...)}` : v), ...values.slice(1)];
      return send(res, 200, { range, values });
    }
    if (p.startsWith('/circle/')) {
      // Circle Admin API stand-in (read only). POST /circle/__set swaps the data, to test changes.
      if (p === '/circle/__set' && req.method === 'POST') { Object.assign(circleData, await body(req)); log('CIRCLE DATA SET'); return send(res, 200, {}); }
      // MOCK_CIRCLE_WRITES=1: Circle writes are applied to the data above (and logged), to test "Push to Circle"
      if (req.method !== 'GET' && process.env.MOCK_CIRCLE_WRITES) {
        const b = await body(req), ok = x => { log('CIRCLE WRITE', req.method, p, JSON.stringify(b).slice(0, 300)); return send(res, 200, x); };
        const n = () => 9100 + circleData.events.length + circleData.spaces.length + circleData.lessons.length + circleData.sections.length;
        if (p === '/circle/events' && req.method === 'POST') {
          const e = b.event || {}, sp = circleData.spaces.find(x => x.id === e.space_id);
          if (!sp || !e.event_setting_attributes?.starts_at) return send(res, 422, { message: 'space_id and event_setting_attributes.starts_at are required' });
          const id = n(), rec = { id, name: e.name, body: e.body, status: e.status || 'published', url: `https://ss.example.com/c/${sp.slug}/e${id}`, space: { id: sp.id, name: sp.name }, event_setting_attributes: { ...e.event_setting_attributes } };
          circleData.events.push(rec); return ok(rec);
        }
        const em = p.match(/^\/circle\/events\/(\d+)$/);
        if (em && req.method === 'PUT') {
          const rec = circleData.events.find(x => String(x.id) === em[1]); if (!rec) return send(res, 404, { message: 'not found' });
          const { event_setting_attributes: st, ...rest } = b.event || {}; Object.assign(rec, rest); if (st) Object.assign(rec.event_setting_attributes, st); return ok(rec);
        }
        if (p === '/circle/spaces' && req.method === 'POST') { const id = n(), rec = { id, slug: `s${id}`, ...b }; circleData.spaces.push(rec); return ok(rec); }
        const spm = p.match(/^\/circle\/spaces\/(\d+)$/);
        if (spm && req.method === 'PUT') { const rec = circleData.spaces.find(x => String(x.id) === spm[1]); if (!rec) return send(res, 404, {}); Object.assign(rec, b); return ok(rec); }
        if (p === '/circle/course_sections' && req.method === 'POST') { const rec = { id: n(), ...b }; circleData.sections.push(rec); return ok(rec); }
        if (p === '/circle/course_lessons' && req.method === 'POST') { const rec = { id: n(), ...b }; circleData.lessons.push(rec); return ok(rec); }
        const lm = p.match(/^\/circle\/course_lessons\/(\d+)$/);
        if (lm && req.method === 'PATCH') { const rec = circleData.lessons.find(x => String(x.id) === lm[1]); if (!rec) return send(res, 404, {}); Object.assign(rec, b); return ok(rec); }
        log('BLOCKED circle write (no stand-in)', req.method, p); return send(res, 404, { message: 'not found' });
      }
      if (req.method !== 'GET') { log('BLOCKED circle write', req.method, p); return send(res, 403, { error: 'writes blocked' }); }
      log('CIRCLE GET', p);
      const list = a => send(res, 200, { page: 1, per_page: 100, has_next_page: false, count: a.length, records: a });
      if (p === '/circle/spaces') return list(circleData.spaces);
      if (p === '/circle/events') return list(circleData.events);
      if (p === '/circle/course_sections') return list(circleData.sections.filter(x => String(x.space_id) === url.searchParams.get('space_id')));
      const sp = p.match(/^\/circle\/spaces\/([^/]+)$/); if (sp) { const x = circleData.spaces.find(s => String(s.id) === sp[1] || s.slug === sp[1]); return x ? send(res, 200, x) : send(res, 404, { message: 'not found' }); }
      if ((p === '/circle/paywall_purchases' || p === '/circle/purchases') && ledger.circle && !ins.circle.match(/^(none|fail|401|403|429)$/)) {
        if (ledger.circleMissing) return send(res, 404, { message: 'not found' });
        ledger.requests.circle++; if (ledger.delayMs) await pause(ledger.delayMs);
        const size = ledger.pageSize || Number(url.searchParams.get('per_page')) || 100, page = Number(url.searchParams.get('page')) || 1, rows = ledger.circle.slice((page - 1) * size, page * size);
        return send(res, 200, { page, per_page: size, has_next_page: page * size < ledger.circle.length, count: ledger.circle.length, records: rows });
      }
      if (p === '/circle/paywall_purchases') return ins.circle === 'none' ? send(res, 404, { message: 'not found' }) : /^(401|403|429)$/.test(ins.circle) ? send(res, Number(ins.circle), { message: 'mock refusal' }) : ins.circle === 'fail' ? send(res, 500, { message: 'mock failure' }) : list(salesOf(circlePurchases, extraSales.circle));
      if (p === '/circle/paywalls') return circleData.noPaywalls ? send(res, 404, { message: 'not found' }) : list(circleData.paywalls);
      if (p === '/circle/access_groups') return list([{ id: 7, name: 'SS 26-27 · Fall' }]);
      return send(res, 404, { message: 'not found' });
    }
    // Website landing pages feed (ep-website /api/landing-pages) and the pages and checkouts it links to,
    // for /ops/landing: one of each state, one page that 404s and one checkout that fails.
    if (p === '/site/api/landing-pages') {
      if (process.env.MOCK_NOLP) return send(res, 404, { error: 'not found' });
      const d = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), S = `http://localhost:${PORT}/site`;
      log('SITE LANDING-PAGES GET');
      return send(res, 200, { pages: [
        { slug: 'the-heart-of-recognition', title: 'The Heart of Recognition', series: 'sadhana-fall-2026', teacher: 'Jacob Kyle', url: `${S}/lp/the-heart-of-recognition`, checkoutUrl: `${S}/checkout/ok`, publishedAt: d(-20), startsAt: d(-3), endsAt: d(30) },
        { slug: 'spanda-intensive', title: 'Spanda Intensive', teachers: [{ name: 'Tova Olsson' }, { name: 'Jacob Kyle' }], url: `${S}/lp/spanda-intensive`, checkout_url: `${S}/checkout/broken`, published_at: d(-5), starts_at: d(12), ends_at: d(14) },
        { slug: 'meditation-for-real-life', title: 'Meditation for Real Life', teacher: 'Jacob Kyle', url: `${S}/lp/meditation-for-real-life`, checkoutUrl: `${S}/checkout/ok`, publishedAt: d(-90) },
        { slug: 'navaratri-2025', title: 'Navarātri 2025: Song of the Goddess', teacher: 'Tova Olsson', url: `${S}/lp/navaratri-2025`, checkoutUrl: `${S}/checkout/ok`, publishedAt: d(-400), startsAt: d(-370), endsAt: d(-361) },
        // a page that names no series: found for the Meditation Resolution program (37 days ahead) by its first day
        { slug: 'meditation-resolution', title: 'Meditation Resolution 2027', teacher: 'Jacob Kyle', url: `${S}/lp/meditation-resolution`, checkoutUrl: `${S}/checkout/ok`, publishedAt: d(-10), startsAt: d(37), endsAt: d(37), editable: true }, // the mock's Meditation Resolution is soon(37); its words are edited in Ops
        { slug: 'old-retreat', title: 'Taos Summer Retreat', teacher: 'Jacob Kyle', url: `${S}/lp/old-retreat`, publishedAt: d(-200), startsAt: d(-120), endsAt: d(-115) },
        // a season page whose words Ops edits (Programs → the program → Landing page; lib/ops/landing.js)
        { slug: 'many-faces-of-kali', title: 'The Many Faces of Kālī: A Winter Sādhana', series: 'ss-winter-2027', teacher: 'Tova Olsson', url: `${S}/lp/many-faces-of-kali`, checkoutUrl: `${S}/checkout/ok`, publishedAt: d(-2), startsAt: d(50), endsAt: d(64), editable: true },
      ] });
    }
    // What an editable page shows now (ep-website /api/landing-content): the page's own words, for the Ops form to open with
    // Plaid (the bank feed, lib/ops/bankfeed.js): a Relay login with two checking accounts. The first /transactions/sync gives
    // the payments below, every later one nothing new. Logs each call, never the secret or the access key.
    if (p.startsWith('/plaid/')) {
      const b = await body(req), path = p.slice(6); log('PLAID', path, b.secret === 'mock-plaid-secret' ? 'secret ok' : 'BAD SECRET');
      if (b.secret !== 'mock-plaid-secret') return send(res, 400, { error_code: 'INVALID_API_KEYS', error_message: 'invalid client_id or secret provided' });
      if (path === '/link/token/create') return send(res, 200, { link_token: 'link-sandbox-mock' });
      if (path === '/item/public_token/exchange') return send(res, 200, { access_token: 'access-sandbox-mock-1', item_id: 'item-mock-1' });
      if (path === '/item/remove') return send(res, 200, {});
      if (b.access_token !== 'access-sandbox-mock-1') return send(res, 400, { error_code: 'INVALID_ACCESS_TOKEN', error_message: 'bad token' });
      if (path === '/accounts/balance/get') return send(res, 200, { accounts: [
        { account_id: 'acc-op', name: 'EP Operating', official_name: 'EP Operating', mask: '2718', type: 'depository', subtype: 'checking', balances: { current: 12345.67, available: 12300 } },
        { account_id: 'acc-tax', name: 'EP Tax Reserve', mask: '3001', type: 'depository', subtype: 'checking', balances: { current: 4000, available: 4000 } }] });
      if (path === '/transactions/sync') {
        const d = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
        const t = (id, acc, date, amount, name, merchant, extra = {}) => ({ transaction_id: id, account_id: acc, date, authorized_date: date, amount, name, merchant_name: merchant, pending: false, ...extra });
        const added = b.cursor ? [] : [
          t('t-old', 'acc-op', '2026-09-15', 274.37, 'GOOGLE *GSUITE', 'Google'),
          t('t-google', 'acc-op', d(5), 30, 'GOOGLE *WORKSPACE', 'Google'),
          t('t-new', 'acc-op', d(4), 120, 'ACME PRINTING CO', 'Acme Printing'),
          t('t-move-out', 'acc-op', d(3), 500, 'TRANSFER TO TAX RESERVE', null),
          t('t-move-in', 'acc-tax', d(3), -500, 'TRANSFER FROM OPERATING', null),
          t('t-pending', 'acc-op', d(1), 99, 'PENDING THING', 'Pending Thing', { pending: true }),
          t('t-payout', 'acc-op', d(2), -2000, 'STRIPE TRANSFER', 'Stripe'),
          t('t-dup', 'acc-op', d(6), 62.6, 'DIGITALOCEAN', 'DigitalOcean'),
          t('t-meta', 'acc-op', d(2), 300, 'PAYPAL *FACEBOOK', 'PayPal'),
          t('t-aud1', 'acc-op', d(4), 10, 'AUDIBLE', 'Audible'), t('t-aud2', 'acc-op', d(3), 11, 'AUDIBLE', 'Audible'), t('t-aud3', 'acc-op', d(2), 12.5, 'AUDIBLE', 'Audible'),
          t('t-vercel', 'acc-op', d(1), 20, 'VERCEL INC', 'Vercel'),
        ];
        return send(res, 200, { added, modified: [], removed: [], next_cursor: 'cursor-1', has_more: false });
      }
      return send(res, 404, { error_code: 'NOT_FOUND', error_message: path });
    }
    if (p === '/site/api/landing-content') {
      if (req.headers['x-revalidate-secret'] !== 'mock-secret') return send(res, 401, { error: 'unauthorized' });
      const slug = url.searchParams.get('slug'); log('SITE LANDING-CONTENT GET', slug);
      if (slug === 'wisdom-school') return send(res, 200, { slug, folder: false, series: '', status: 'draft', saved: false, preview: 'x', content: {
        layout: 'school', meta: { title: 'Wisdom School — Embodied Philosophy', description: 'A weekly live meditation.' },
        hero: { eyebrow: 'Membership', title: 'Wisdom School', lede: 'Contemplative study for modern life.', cta_label: 'Join Wisdom School — from {wisdomYear}/yr', cta2_label: 'Just the meditations' },
        rhythm: { eyebrow: 'The live rhythm', heading: 'What’s happening in Wisdom School', text: 'Three live threads.' },
        tiers: { eyebrow: 'Two ways to join', heading: 'Wisdom School and Wisdom School Plus', ws_items: ['Meditation Mondays', 'The monthly lecture'], plus_items: ['Everything in Wisdom School', 'Every learning pathway ({hours} hours)'], note: 'Upgrade any time.' } } });
      if (slug === 'living-room-lectures') return send(res, 200, { slug, folder: false, series: '', status: 'draft', saved: false, preview: 'x', content: {
        layout: 'lrl', meta: { title: 'Living Room Lectures — Embodied Philosophy', description: 'Free monthly talks.' },
        hero: { eyebrow: 'Free · Live & online', title: 'Living Room Lectures', lede: 'A free monthly gathering.', next_label: 'Next lecture:', hint: 'Get the link for every upcoming lecture.', signed_up: 'You’re signed up.', signed_up_zoom: 'Your Zoom link is on its way.' },
        upcoming: { eyebrow: 'Upcoming', heading: 'Join us live' }, past: { eyebrow: 'Replays', heading: 'Past lectures', text: 'Watch the first 15 minutes free.', empty: 'Replays will appear here soon.' } } });
      if (slug === 'meditation-resolution') return send(res, 200, { slug, folder: true, series: '', status: 'live', saved: false, preview: 'x', content: {
        layout: 'symposium', meta: { title: 'Meditation Resolution 2027 — Embodied Philosophy', description: 'Five days.', image: '' },
        checkout: { key: 'medresCheckout', url: 'https://kit.example.org/products/medres' }, times: { meditation: '9am ET', lecture: '2pm ET' },
        hero: { label: 'Pay what you can', title: 'Meditation Resolution 2027', subtitle: 'A New Year Symposium on Saṃyama', lede: 'Five guided meditations on *dhāraṇā*.', facts: ['January 1–5, 2027', '5 meditations · 5 lectures'], cta_label: 'Save your place', cta2_label: 'See the five days', cta2_href: '#days', image: '/mr27/collage-01.webp', image_alt: 'A meditator' },
        intro: { heading: 'Begin the new year with attention.', body: 'Each January…', image: '/mr27/collage-06.webp', image_alt: 'A yogi' },
        days: { label: 'The five days', heading: 'A meditation and a lecture, every day.', list: [
          { n: '1', date: 'Fri Jan 1', limb: 'Dhāraṇā', med_title: 'Binding attention to a place', sutra: 'deśabandhaś cittasya dhāraṇā', ref: 'Yoga Sūtra 3.1', med_text: 'We choose one place.', tradition: 'Classical Yoga', lecture_title: 'Patañjali’s map of the mind', lecture_text: 'The mind and its fluctuations.', lecture_time: '', image: '/mr27/collage-02.webp', color: '#E790BB', text: 'dark' },
          { n: '2', date: 'Sat Jan 2', limb: 'Dhyāna', med_title: 'The unbroken stream', sutra: 'tatra pratyayaikatānatā dhyānam', ref: 'Yoga Sūtra 3.2', med_text: 'A single stream.', tradition: 'Buddhist traditions', lecture_title: 'Calm and insight', lecture_text: 'Śamatha and vipaśyanā.', lecture_time: '5pm ET', image: '/mr27/collage-04.webp', color: '#93BADB', text: 'dark' }] },
        limbs: { heading: 'Three limbs. One practice.', body: '*Dhāraṇā* comes from *√dhṛ*.', image: '/mr27/collage-09.webp', image_alt: 'Panels', captions: [{ term: 'Dhāraṇā', meaning: 'concentration' }] },
        teachers: { label: 'Your teachers', heading: 'Five teachers, five traditions.', intro: 'Led by faculty.', image: '/mr27/collage-10.webp', list: [{ name: 'Tova Olsson', role: 'Founder, Saraswati Studies', bio: 'Scholar of religion.', photo: '' }] },
        source: { label: 'The source', heading: 'Six sūtras.', note: 'Translations by Embodied Philosophy.', image: '/mr27/collage-08.webp', image_alt: 'A tree', list: [{ ref: '3.1', sanskrit: 'deśabandhaś cittasya dhāraṇā', english: 'Dhāraṇā is binding the mind to a place.' }] },
        quote: { text: 'Yoga is known through yoga.', cite: 'Yoga Bhāṣya on Yoga Sūtra 3.6' },
        join: { label: 'Pay what you can', heading: 'No one is kept out by price.', intro: 'Give what’s true for you.', cta_label: 'Save your place — choose your amount', note: 'Everyone receives all ten sessions.',
          tiers: [{ name: 'Sharing', price: '$54', text: 'Helps cover someone else’s.', suggested: false }, { name: 'Your place', price: '$27', text: 'Covers your own place.', suggested: true }] },
        next: { label: 'After the five days', heading: 'Keep the resolution.', list: [{ title: 'Meditation Pass', text: 'Every week.', href: '/meditation-pass' }] },
        faq: { heading: 'Questions', items: [{ q: 'Do I need experience?', a: 'None.' }] },
        closing: { sanskrit: 'trayam ekatra saṃyamaḥ', heading: 'Three limbs. One point. A whole year.', cta_label: 'Save your place' },
      } });
      if (slug !== 'many-faces-of-kali') return send(res, 404, { error: 'no such page' });
      return send(res, 200, { slug, folder: true, series: 'ss-winter-2027', status: 'live', saved: false, preview: 'x', content: {
        meta: { title: 'The Many Faces of Kālī: A Winter Sādhana — Sādhana School — Embodied Philosophy', description: 'Eight live Wednesday sessions.', image: 'https://example.org/kali.jpg' },
        checkout: { key: 'sadhanaWinter', url: 'https://ss.example.org/checkout/sadhana-school-winter' },
        hero: { eyebrow: 'Sādhana School · Winter 2027', title: 'The Many Faces of Kālī', subtitle: 'An eight-week sādhana with the fierce Mother.', schedule: '8 live sessions · Wednesdays', note: 'Live on Zoom.', cta_label: 'Join the Winter sādhana — $497', cta2_label: 'See the eight sessions', cta2_href: '#sessions', image: 'https://example.org/kali.jpg', image_alt: 'Kālī' },
        intro: { eyebrow: 'The season', heading: 'She is never only one thing', body: 'Kālī is the goddess most people think they already know.\n\nThis winter we spend eight weeks with each of these faces.', gallery: [{ src: 'https://example.org/a.jpg', alt: 'A' }, { src: 'https://example.org/b.jpg', alt: 'B' }] },
        sessions: { eyebrow: 'The eight sessions', heading: 'Eight Wednesdays with the Mother', intro: 'Tova and Nataraj guide the season.' },
        teachers: { eyebrow: 'Your teachers', heading: 'Scholars, practitioners and devotees', list: [{ name: 'Tova Olsson', role: 'Season guide', bio: 'A scholar of religion.' }, { name: 'Nataraj Chaitanya', role: 'Season guide', bio: 'Devotional heart.' }] },
        included: { eyebrow: 'What’s included', heading: 'A season of study and practice', items: ['Eight live sessions', 'Recordings'], body: 'For practitioners drawn to Kālī.', image: '', image_alt: '' },
        join: { eyebrow: 'Join', heading: 'Join for Winter, or for the rest of the year', plans: [{ name: 'Winter only', price: '$497', badge: '', cta_label: 'Join the Winter sādhana', cta_url: '', features: ['Eight live sessions', 'Recordings'] }, { name: 'The rest of the year', price: '$1,497', badge: 'Best value', cta_label: 'Join for the year', cta_url: 'https://ss.example.org/year', features: ['Winter', 'Spring'] }], note: 'Refunds within 30 days. [Read more](/sadhana-school).' },
        faq: { heading: 'Questions', items: [{ q: 'What if I can’t make Wednesdays live?', a: 'Every session is recorded.' }] },
        closing: { mantra: 'oṃ krīṃ kālikāyai namaḥ', heading: 'Eight weeks with the Mother.', text: 'Spend the darkest months with her.', cta_label: 'Join the Winter sādhana', credits: 'Paintings: Kalighat.' },
      } });
    }
    if (p.startsWith('/site/lp/')) { const ok = !p.endsWith('/old-retreat'); return ok ? (res.writeHead(200, { 'Content-Type': 'text/html' }), res.end('<h1>ok</h1>')) : send(res, 404, {}); }
    if (p === '/site/checkout/ok') { if (req.method === 'HEAD') { res.writeHead(405); return res.end(); } res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('checkout'); }
    if (p === '/site/checkout/broken') return send(res, 500, {});
    // the website's cache refresh after a dashboard save (lib/ops/refresh.js): logged, nothing is refreshed
    if (p === '/site/api/revalidate') { log('SITE REVALIDATE', req.method, req.headers['x-revalidate-secret'] === 'mock-secret' ? 'secret ok' : 'secret WRONG'); return send(res, 200, { ok: true }); }
    if (p === '/site/api/revalidate-courses') { log('SITE REVALIDATE-COURSES', req.method, req.headers['x-revalidate-secret'] === 'mock-secret' ? 'secret ok' : 'secret WRONG'); return send(res, 200, { ok: true }); }
    // Vimeo, read only (only with MOCK_VIMEO=1 in env.sh: VIMEO_API_BASE=$M/vimeo): two course videos for Videos and its Reel clips
    if (p.startsWith('/vimeo/') && req.method === 'GET') {
      const vids = [['77001', 'Christian Mysticism: Body, Silence and the Heart', 3900], ['77002', 'The Radical Body', 3300]].map(([id, name, d]) => ({
        uri: '/videos/' + id, name, duration: d, link: 'https://vimeo.com/' + id, created_time: '2026-12-10T18:00:00+00:00', pictures: { base_link: '' } }));
      if (p === '/vimeo/me/videos') return send(res, 200, { data: vids });
      const v = vids.find(x => p === '/vimeo' + x.uri);
      if (v) return send(res, 200, v);
      // Any other video is a finished Reel clip: a small MP4 to download (served below) and a picture
      const clip = p.match(/^\/vimeo\/videos\/(\d+)$/);
      if (clip) return send(res, 200, { uri: '/videos/' + clip[1], download: [{ link: `http://localhost:4555/vimeo-file/${clip[1]}.mp4`, type: 'video/mp4', width: 1080, height: 1920 }],
        pictures: { base_link: `http://localhost:4555/img/kalighat.png` } });
      return send(res, 404, { error: 'mock: no such video' });
    }
    if (p.startsWith('/vimeo-file/')) { log('VIMEO DOWNLOAD', p); res.writeHead(200, { 'Content-Type': 'video/mp4' }); return res.end(Buffer.alloc(2048, 1)); }
    // GitHub repository_dispatch for the YouTube pipeline (GITHUB_API_BASE=$M/github): logged, nothing runs
    if (p.startsWith('/github/repos/') && p.endsWith('/dispatches') && req.method === 'POST') {
      const b = await body(req);
      log('GITHUB DISPATCH', p.split('/').slice(3, 5).join('/'), b.event_type, JSON.stringify(b.client_payload), req.headers.authorization === 'Bearer mock-gh' ? 'token ok' : 'token WRONG');
      res.writeHead(204); return res.end();
    }
    // Instagram (Graph API, read only): META_GRAPH_URL=$M/graph. Five known posts with new like counts, plus two new ones
    // that match the plan (same day and caption as P101, and one tomorrow with no plan row).
    if (p.startsWith('/graph/')) {
      // Facebook Page photos (scheduled posts, lib/ops/socialpublish.js): the Page's token, an upload, the uploaded photo's public address
      if (req.method === 'GET' && p.endsWith('/PAGE1') && url.searchParams.get('fields') === 'access_token') return send(res, 200, { access_token: 'mock-page-token' });
      if (req.method === 'POST' && p.endsWith('/PAGE1/photos')) {
        let raw = ''; for await (const c of req) raw += c.toString('latin1');
        const published = /name="published"\r\n\r\n(\w+)/.exec(raw)?.[1], msg = /name="message"\r\n\r\n([\s\S]*?)\r\n--/.exec(raw)?.[1] || '';
        const n = Date.now(); log('GRAPH PAGE PHOTO', `published=${published}`, `token=${/name="access_token"\r\n\r\nmock-page-token/.test(raw)}`, `bytes=${/name="source"/.test(raw)}`, JSON.stringify(msg));
        return send(res, 200, published === 'false' ? { id: 'PH' + n } : { id: 'PH' + n, post_id: 'PAGE1_' + n });
      }
      if (req.method === 'GET' && /\/PH\d+$/.test(p)) return send(res, 200, { images: [{ source: 'https://scontent.example/ph.jpg' }] });
      if (req.method === 'POST' && /\/(media|media_publish|comments)$/.test(p)) { // content publishing (tests only run it against this mock)
        const b = Object.fromEntries(new URLSearchParams(await (async () => { let t = ''; for await (const c of req) t += c; return t; })()));
        const fail = /FAILME/.test(b.caption || '');
        log('GRAPH PUBLISH', p.split('/').pop(), JSON.stringify({ ...b, access_token: undefined }));
        if (fail) return send(res, 400, { error: { message: 'The image could not be downloaded' } });
        return send(res, 200, { id: p.endsWith('media_publish') ? 'PUB' + Date.now() : 'CT' + Date.now() });
      }
      if (req.method !== 'GET') { log('BLOCKED graph', req.method, p); return send(res, 403, {}); }
      if (/\/(PUB|CT)\d+$/.test(p)) return send(res, 200, { status_code: 'FINISHED', permalink: 'https://instagram.com/p/mockpub' });
      if (p.endsWith('/debug_token')) return send(res, 200, { data: { is_valid: true, data_access_expires_at: Math.floor(Date.now() / 1000) + 40 * 86400 } });
      if (p.endsWith('/media')) {
        const known = Array.from({ length: 5 }, (_, i) => ({ id: `M${i}`, timestamp: dayNow(-i * 3 - 1) + 'T15:00:00+0000', media_type: 'IMAGE', media_product_type: 'FEED', caption: `Post number ${i}: a verse and a painting.`, permalink: 'https://instagram.com/p/x' + i, like_count: 500 + i, comments_count: 7 }));
        const fresh = [{ id: 'NEW2', timestamp: dayNow(1) + 'T15:00:00+0000', media_type: 'VIDEO', media_product_type: 'REELS', caption: 'A new reel.', permalink: 'https://instagram.com/reel/new2', like_count: 3, comments_count: 0 },
          { id: 'NEW1', timestamp: dayNow(-2) + 'T16:00:00+0000', media_type: 'IMAGE', media_product_type: 'FEED', caption: 'What is recognition?', permalink: 'https://instagram.com/p/new1', like_count: 12, comments_count: 1 }];
        log('GRAPH media read'); return send(res, 200, { data: [...fresh, ...known].sort((a, b) => b.timestamp.localeCompare(a.timestamp)), paging: {} });
      }
      return send(res, 404, {});
    }
    // Google Drive resumable upload: the app opens a session, the browser PUTs the file to it (CORS), then the file is shared
    if (p.startsWith('/gdrive/upload/drive/v3/files') && req.method === 'POST') {
      const b = await body(req); const sid = 'S' + Date.now(); log('DRIVE session', JSON.stringify(b), 'origin=' + req.headers.origin);
      res.writeHead(200, { Location: `http://localhost:${PORT}/gdrive-session/${sid}` }); return res.end('{}');
    }
    if (p.startsWith('/gdrive-session/')) {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'PUT,OPTIONS' };
      if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
      let n = 0; for await (const c of req) n += c.length;
      const id = 'DRV' + Date.now() + 'abcdefghij'; log('DRIVE FILE', id, n, 'bytes', req.headers['content-type']);
      res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ id }));
    }
    // A Drive picture's bytes (lib/ops/socialimages.js reading a picture as the Upload account)
    if (p.startsWith('/gdrive/drive/v3/files/') && url.searchParams.get('alt') === 'media') { log('DRIVE read', p.split('/')[5]); res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex')); }
    if (p.startsWith('/gdrive/drive/v3/files/') && p.endsWith('/permissions')) { log('DRIVE shared', p.split('/')[5]); return send(res, 200, { id: 'perm' }); }
    // Anthropic (Ads PR 2 copy drafting): ANTHROPIC_BASE=$M/anthropic. Deterministic: each source becomes one set (its first sentence, its first words as the headline).
    // The log line says how many sources came and whether any carried an email address, a link or a merge tag (it must be none: only EP's own plain words are sent).
    if (p === '/anthropic/v1/messages' && req.method === 'POST') {
      const raw = await new Promise(r => { let x = ''; req.on('data', c => (x += c)); req.on('end', () => r(x)); }), b = (() => { try { return JSON.parse(raw); } catch { return {}; } })();
      const src = (() => { try { return JSON.parse(b.messages?.[0]?.content || '{}').sources || []; } catch { return []; } })();
      const user = String(b.messages?.[0]?.content || '');
      anthropicLog.push(raw);   // the whole request, so a test can look for anything that must never be sent
      // The landing page builder (lib/ops/lpbuild.js): the example page with the program's name, and a note of what it was given
      if (/landing page copy/.test(b.system || '')) {
        const u = (() => { try { return JSON.parse(user); } catch { return {}; } })(), ex = u.EXAMPLE || {};
        log('ANTHROPIC LANDING', 'program=' + (u.PROGRAM?.name || ''), 'sessions=' + (u.PROGRAM?.sessions || []).length, 'price=' + (u.PRICING?.shown_as || ''), 'notes=' + (u.NOTES ? 'yes' : 'no'));
        const out = { ...ex, hero: { ...(ex.hero || {}), title: u.PROGRAM?.name || 'Untitled', subtitle: `Drafted for ${u.PROGRAM?.name}: ${u.NOTES || ''}`.trim() } };
        return send(res, 200, { id: 'msg_mock_lp', type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(out) }] });
      }
      if ((b.tools || []).some(t => t.type === 'web_search_20250305')) {   // the outside research: Anthropic's web search tool
        research.calls++;
        log('ANTHROPIC RESEARCH', research.mode, 'tool=' + (b.tools.find(t => t.type === 'web_search_20250305').name), 'turns=' + (b.messages || []).length, req.headers['x-api-key'] ? 'key-sent' : 'NO-KEY');
        if (research.mode === 'fail') return send(res, 500, { error: { message: 'mock failure' } });
        const say = (content, stop_reason = 'end_turn') => send(res, 200, { id: 'msg_mock_r', type: 'message', role: 'assistant', stop_reason, content });
        if (research.mode === 'pause') { const all = researchAnswer('good'); return (b.messages || []).length > 1 ? say(all.slice(2)) : say(all.slice(0, 2), 'pause_turn'); }
        return say(researchAnswer(research.mode));
      }
      const asked = (() => { try { return JSON.parse(user); } catch { return {}; } })();
      if (asked.kind === 'outside_suggestions') {   // the suggestions: no web tool, only the checked statements and our aggregate numbers
        research.calls++;
        log('ANTHROPIC SUGGESTIONS', research.sug, 'statements=' + (asked.statements || []).length, 'ours=' + (asked.ours || []).length, req.headers['x-api-key'] ? 'key-sent' : 'NO-KEY');
        if (research.sug === 'fail') return send(res, 500, { error: { message: 'mock failure' } });
        if (research.sug === 'slow') await new Promise(r => setTimeout(r, 1500));
        return send(res, 200, { id: 'msg_mock_s', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify(suggestionsAnswer(asked, research.sug === 'slow' ? 'good' : research.sug)) }] });
      }
      if (asked.kind === 'suggestion_why') {   // Ads › Suggestions: the "why" worded from numbers with ids. GET /__why?mode=good|fail|nowords|promise|number|uncited|because makes it answer well, or badly in one way the code must drop.
        const ms = asked.metrics || [], m0 = ms[0] || {}, mode = whyMode.mode;
        log('ANTHROPIC SUGGESTION_WHY', mode, 'metrics=' + ms.length, req.headers['x-api-key'] ? 'key-sent' : 'NO-KEY');
        if (mode === 'fail') return send(res, 500, { error: { message: 'mock failure' } });
        const T = { good: `${m0.label}: ${m0.text}.`, promise: `${m0.label}: ${m0.text}. This will double your sales.`, number: `${m0.label}: ${m0.text}. It also returned 9.9× on $987,654.`, uncited: `${m0.label}: ${m0.text}.`, because: `${m0.label}: ${m0.text}, because the pictures were lovely.`, nowords: `${m0.label}: ${m0.text}. Mercury is in retrograde.` };
        return send(res, 200, { id: 'msg_mock_w', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify({ why: { text: T[mode] || T.good, metric_ids: mode === 'uncited' ? ['m999'] : [m0.id] } }) }] });
      }
      if (asked.kind === 'weekly_read' || asked.kind === 'topic_ideas') {
        log('ANTHROPIC', asked.kind, 'metrics=' + (asked.metrics || []).length, ins.bad ? 'bad-answer' : 'good-answer');
        if (process.env.MOCK_ANTHROPIC_FAIL) return send(res, 500, { error: { message: 'mock failure' } });
        const ms = asked.metrics || [], say = o => send(res, 200, { id: 'msg_mock', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify(o) }] });
        if (asked.kind === 'weekly_read') {
          const pick = []; for (const k of ['report', 'meta', 'circle', 'kit purchases', 'kit email'].map(x => x.toLowerCase())) { const m = ms.find(x => String(x.source).toLowerCase() === k && x.value > 0 && !x.topic); if (m) pick.push(m); }
          const claims = pick.map(m => ({ text: `${m.label}: ${m.text}.`, metric_ids: [m.id] }));
          if (pick.length > 1) claims.push({ text: `${pick[0].label} (${pick[0].text}) and ${pick[1].label} (${pick[1].text}) are shown side by side, not added together.`, metric_ids: [pick[0].id, pick[1].id] });
          if (ins.bad && pick[0]) claims.push({ text: `${pick[0].label} is ${pick[0].text}, so the team should spend more.`, metric_ids: [pick[0].id] }, { text: `${pick[0].label} was ${pick[0].text} because of the ads.`, metric_ids: [pick[0].id] }, { text: `The figure for ${pick[0].label} is ${pick[0].text} again.`, metric_ids: [pick[0].id] });
          if (ins.bad) claims.push({ text: 'Ad spend rose to $987654 this week.', metric_ids: [ms[0]?.id] }, { text: 'This one cites a number that does not exist: 41.', metric_ids: ['m9999'] }, { text: 'This one cites nothing at all, with 12 people.', metric_ids: [] }, { text: `Together that is ${(pick[0]?.value || 0) + (pick[1]?.value || 0) + 0.37} in all.`, metric_ids: pick.slice(0, 2).map(m => m.id) });
          return say({ claims });
        }
        const topics = [...new Set(ms.filter(m => m.topic).map(m => m.topic))].slice(0, 3);
        const ideas = topics.map((t, i) => { const m = ms.find(x => x.topic === t); return { title: t, summary: `${m.label}: ${m.text}.`, format: (asked.formats[i % asked.formats.length] || {}).key, audience: asked.audiences[0], metric_ids: [m.id] }; });
        if (ins.bad && ms.length) ideas.push({ title: 'Quantum Crystal Healing', summary: 'A thing.', format: asked.formats[0]?.key, audience: asked.audiences[0], metric_ids: [ms[0].id] }, { title: topics[0] || 'Kali', summary: 'Fine words.', format: 'webinar-bootcamp', audience: asked.audiences[0], metric_ids: [ms[0].id] }, { title: topics[0] || 'Kali', summary: `Only ${ms[0].text} of 99999 people.`, format: asked.formats[0]?.key, audience: 'An Imaginary Audience', metric_ids: [ms[0].id] }, { title: topics[0] || 'Kali', summary: 'Numbers that are not there: 7777.', format: asked.formats[0]?.key, audience: asked.audiences[0], metric_ids: ['m9999'] });
        return say({ ideas });
      }
      if (asked.kind === 'history_findings') {   // Ads › What we've learned: phrase each finding from its numbers (bad = a deliberately wrong answer too)
        const fs_ = asked.findings || [];
        log('ANTHROPIC', 'history_findings', 'findings=' + fs_.length, ins.bad ? 'bad-answer' : 'good-answer');
        if (process.env.MOCK_ANTHROPIC_FAIL) return send(res, 500, { error: { message: 'mock failure' } });
        const say = o => send(res, 200, { id: 'msg_mock', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify(o) }] });
        const out = fs_.map(f => {
          const by = k => f.metrics.find(m => m.label.endsWith(k)), sp = by('ad spend'), rt = by('return on ad spend'), cp = by('cost per sign-up'), ad = by(': ads'), cm = by(': campaigns');
          const head = rt ? `returned ${rt.text}` : `cost ${cp?.text} a sign-up`, line = rt ? `, ${f.side === 'ahead' ? 'ahead of' : 'behind'} the ${asked.line} line` : '';
          return { id: f.id, text: `${f.group} ${head} on ${sp?.text} spent, across ${ad?.text} ads in ${cm?.text} campaigns${line}.`, metric_ids: f.metrics.filter(m => [sp, rt, cp, ad, cm].includes(m) || /aimed for/.test(m.label)).map(m => m.id) };
        });
        if (ins.bad && fs_[0]) {
          const f0 = fs_[0], m0 = f0.metrics[1];
          out.push({ id: f0.id, text: `${f0.group} returned 9.9× because of the pictures.`, metric_ids: f0.metrics.map(m => m.id) }, { id: f0.id, text: `${f0.group} are the best, so spend more on them (${m0.text}).`, metric_ids: [m0.id] },
            { id: 'f99', text: 'Something about a group that does not exist, 12 times.', metric_ids: ['m1'] }, { id: f0.id, text: `${f0.group} did well with ${m0.text}.`, metric_ids: ['m9999'] }, { id: f0.id, text: `${f0.group} had a number nobody gave: $987654 and 41×.`, metric_ids: [m0.id] },
            { id: f0.id, text: `Quiet.`, metric_ids: [m0.id] });
          out[0].text = out[0].text.replace(/(ahead of|behind)/, f0.side === 'ahead' ? 'behind' : 'ahead of');   // the first answer says the wrong side
        }
        return say({ findings: out });
      }
      log('ANTHROPIC', `sources=${src.length}`, /[\w.+-]+@[\w-]+\.\w+/.test(user) ? 'HAS-EMAIL' : 'no-email', /https?:\/\//.test(user) || /\{\{|\{%/.test(user) ? 'HAS-LINK-OR-TAG' : 'no-link', req.headers['x-api-key'] ? 'key-sent' : 'NO-KEY', b.model || '');
      if (process.env.MOCK_ANTHROPIC_FAIL) return send(res, 500, { error: { message: 'mock failure' } });
      const sets = src.map(s => { const first = String(s.text).split(/(?<=[.!?])\s/)[0].slice(0, 120); return { id: s.id, main_text: first, headline: String(s.text).split(/\s+/).slice(0, 4).join(' ').slice(0, 40) }; });
      return send(res, 200, { id: 'msg_mock', type: 'message', role: 'assistant', content: [{ type: 'text', text: JSON.stringify({ sets }) }] });
    }
    if (p.startsWith('/photo/')) { res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(gradientPng(400, 400)); }
    if (p === '/make-hook' && req.method === 'POST') {
      const b = await body(req);
      if (b.action === 'get') {
        const png = gradientPng(); log('MAKE GET', b.file_id); res.writeHead(200, { 'Content-Type': 'application/octet-stream' }); return res.end(png);
      }
      if (b.action === 'put') { const id = 'MOCKDRIVE' + Date.now() + 'xxxxxxxxxx'; log('MAKE PUT', b.name, String(b.data || '').length, 'chars →', id); return send(res, 200, { id }); }
      return send(res, 200, 'Accepted');
    }
    // Website CE ledger (ep-website /api/ce/admin) for /ops/ce: one held, two issued, one withdrawn, one unmatched event.
    if (p.startsWith('/site/api/ce/admin')) {
      if (req.headers['x-ce-key'] !== 'mock-ce') return send(res, 401, { error: 'Not allowed' });
      if (p === '/site/api/ce/admin/export') { log('SITE CE EXPORT'); res.writeHead(200, { 'Content-Type': 'text/csv' }); return res.end('Certificate ID,Status\nEP-CE-2026-0001,issued\n'); }
      if (req.method === 'POST') { const b = await body(req); log('SITE CE', JSON.stringify(b)); return send(res, 200, { ok: true }); }
      const c = (id, status, name, title, hours, category, extra = {}) => ({ id, status, name, title, hours, category, email: name.split(' ')[0].toLowerCase() + '@example.com', ya_id: '', issued_at: '2026-10-12T15:00:00Z', first_at: '2026-09-20T15:00:00Z', done_at: '2026-10-12T14:00:00Z', pace: 'pass', r1: 'Reflection one.', r2: 'Reflection two.', notes: '', pdf: status === 'issued' ? 'https://example.com/x.pdf' : '', ...extra });
      return send(res, 200, {
        certs: [
          c('EP-CE-2026-0004', 'held', 'Member B', 'Myth, Shadow & the Inner Journey', 56, 'Yoga Humanities', { first_at: '2026-10-14T10:00:00Z', done_at: '2026-10-14T13:00:00Z', pace: 'held', r1: 'I learned to sit with the shadow material without rushing past it.', r2: 'I will add a closing journaling prompt to my classes.' }),
          c('EP-CE-2026-0003', 'issued', 'Maya Albright', 'Meditation for Real Life', 12, 'Techniques, Training & Practice', { ya_id: '123456' }),
          c('EP-CE-2026-0002', 'issued', 'Sam Okafor', 'Classical Yoga & the Yoga Sūtras', 19.5, 'Yoga Humanities', { notes: 'Name changed by Floss' }),
          c('EP-CE-2026-0001', 'revoked', 'Lee Park', 'The Subtle Body', 3.5, 'Anatomy & Physiology', { notes: 'Revoked by Jacob: duplicate' }),
        ],
        unmatched: [{ id: 9, at: '2026-10-14T12:00:00Z', kind: 'lesson', email: 'maya@example.com', space_id: '555', lesson_id: '42' }],
        counts: { issued_month: 2, hours_all: 31.5, tracking: 14, held: 1, last_event: '2026-10-14T12:00:00Z' },
        pathways: [
          { slug: 'meditation-for-real-life', title: 'Meditation for Real Life', hours: 12, category: 'Techniques, Training & Practice', spaceIds: ['104'], lessons: 8, runtimeMinutes: 720 },
          { slug: 'myth-shadow-and-the-inner-journey', title: 'Myth, Shadow & the Inner Journey', hours: 56, category: 'Yoga Humanities', spaceIds: [], lessons: 0, runtimeMinutes: 0 },
        ],
      });
    }
    if (p.startsWith('/zendesk/api/v2/')) {
      const z = p.slice('/zendesk/api/v2'.length);
      if (req.method !== 'GET') { const b = await body(req); log('ZENDESK WRITE', req.method, z, JSON.stringify(b).slice(0, 200)); const m = z.match(/^\/tickets\/(\d+)\.json$/); const t = m && zdTickets.find(x => x.id === Number(m[1])); if (t && b.ticket?.status) t.status = b.ticket.status; if (t && b.ticket?.comment) (zdComments[t.id] ||= []).push({ id: Date.now(), author_id: b.ticket.comment.author_id || 3, public: b.ticket.comment.public !== false, created_at: new Date().toISOString(), plain_body: b.ticket.comment.body }); return send(res, 200, { ticket: t || {} }); }
      if (z === '/search.json') return send(res, 200, { results: zdTickets.filter(t => t.status !== 'solved' && t.status !== 'closed'), users: zdUsers });
      if (z === '/users/search.json') { const e = (url.searchParams.get('query') || '').replace('email:', ''); return send(res, 200, { users: zdUsers.filter(u => u.email === e) }); }
      let m = z.match(/^\/tickets\/(\d+)\.json$/); if (m) return send(res, 200, { ticket: zdTickets.find(t => t.id === Number(m[1])), users: zdUsers });
      m = z.match(/^\/tickets\/(\d+)\/comments\.json$/); if (m) return send(res, 200, { comments: zdComments[m[1]] || [], users: zdUsers });
      return send(res, 404, {});
    }
    if (p.startsWith('/kit/')) {
      if (req.method === 'GET' && p.endsWith('/purchases') && ledger.kit && ins.kit === 'ok') {
        ledger.requests.kit++; if (ledger.delayMs) await pause(ledger.delayMs);
        const size = ledger.pageSize || Number(url.searchParams.get('per_page')) || 500, start = Number((url.searchParams.get('after') || 'c0').slice(1)) || 0, rows = ledger.kit.slice(start, start + size), more = start + size < ledger.kit.length;
        return send(res, 200, { purchases: rows, pagination: { has_next_page: more, end_cursor: more ? `c${start + size}` : null } });
      }
      if (req.method === 'GET' && p.endsWith('/purchases')) return ins.kit === 'fail' ? send(res, 500, { error: 'mock failure' }) : /^(401|403|404|429)$/.test(ins.kit) ? send(res, Number(ins.kit), { error: 'mock refusal' }) : send(res, 200, { purchases: salesOf(kitPurchases, extraSales.kit), pagination: { has_next_page: false } });
      if (req.method === 'GET' && p.endsWith('/products')) return send(res, 200, { products: buyProducts.map(([name], i) => ({ id: 40 + i, name })), pagination: {} });
      { const sm = p.match(/\/broadcasts\/(\d+)\/stats$/); if (req.method === 'GET' && sm) { const b = [...kitSent, ...lw.broadcasts, { id: 12, r: 800, o: 40, c: 5 }].find(x => x.id === Number(sm[1])); return ins.kit === 'fail' || !b ? send(res, ins.kit === 'fail' ? 500 : 404, {}) : send(res, 200, { broadcast: { id: b.id, stats: { recipients: b.r, open_rate: b.o, click_rate: b.c, emails_opened: Math.round(b.r * b.o / 100), total_clicks: Math.round(b.r * b.c / 100) } } }); }
      }
      // Promo-email drafts (Publish → Email): logged, never real. Anything else written to Kit is refused.
      if (req.method === 'POST' && p.endsWith('/broadcasts')) { const b = await body(req); if (b.content_tree && process.env.MOCK_KIT_NO_TREE) { log('KIT REFUSED content_tree'); return send(res, 422, { errors: ['content_tree is not supported'] }); } if (b.content_tree) log('KIT DRAFT BLOCKS', b.content_tree.length, 'top-level blocks', JSON.stringify(b.content_tree).length, 'chars'); const id = 900 + (kitDrafts.length); kitDrafts.push({ id, ...b }); log('KIT DRAFT CREATED', id, b.subject, '|', b.description, '| send_at', b.send_at); return send(res, 200, { broadcast: { id, ...b } }); }
      if (req.method === 'POST' && p.endsWith('/tags')) { const b = await body(req); const t = { id: 100 + kitTags.length, name: b.name }; kitTags.push(t); log('KIT TAG CREATED', t.name); return send(res, 200, { tag: t }); }
      if (req.method === 'PUT' && /\/broadcasts\/(2\d\d)$/.test(p)) { // description-only write (attach an email to an event)
        const b = await body(req), x = kitExtra.find(k => k.id === Number(p.split('/').pop())); if (!x) return send(res, 404, {});
        if (Object.keys(b).join() !== 'description') { log('BLOCKED kit', 'PUT wrote more than the description', Object.keys(b).join()); return send(res, 403, {}); }
        x.description = b.description; log('KIT DESCRIPTION SET', x.id, b.description); return send(res, 200, { broadcast: x });
      }
      if (req.method === 'GET' && /\/broadcasts\/(2\d\d)$/.test(p)) { const x = kitExtra.find(k => k.id === Number(p.split('/').pop())); return send(res, x ? 200 : 404, x ? { broadcast: x } : {}); }
      // A program's welcome email (lib/ops/studentemails.js): a sequence, its one email, and students added to it. Logged, never sent.
      if (req.method === 'POST' && p.endsWith('/sequences')) { const b = await body(req); const sq = { id: 700 + kitSeqs.length, ...b }; kitSeqs.push(sq); log('KIT SEQUENCE CREATED', sq.id, b.name); return send(res, 201, { sequence: sq }); }
      { const m = p.match(/\/sequences\/(\d+)\/emails(?:\/(\d+))?$/); if (m && req.method !== 'GET') { const b = await body(req); const id = m[2] ? Number(m[2]) : 800 + kitSeqs.length; log(m[2] ? 'KIT SEQUENCE EMAIL UPDATED' : 'KIT SEQUENCE EMAIL CREATED', m[1], id, b.subject, '| published', b.published); return send(res, m[2] ? 200 : 201, { email: { id, sequence_id: Number(m[1]), ...b } }); } }
      { const m = p.match(/\/sequences\/(\d+)\/subscribers$/); if (m && req.method === 'POST') { log('KIT ADDED TO SEQUENCE', m[1]); return send(res, 201, { subscriber: {} }); } }
      if (p.endsWith('/sequences')) return send(res, 200, { sequences: [{ id: 1, name: 'Sequence' }, { id: 2, name: 'Welcome' }], pagination: {} });
      if (p.endsWith('/segments')) return send(res, 200, { segments: [{ id: 5, name: 'Hold: Not yet welcomed' }], pagination: {} });
      if (req.method === 'PUT' && /\/broadcasts\/\d+$/.test(p)) { const b = await body(req); if (b.content_tree && process.env.MOCK_KIT_NO_TREE) { log('KIT REFUSED content_tree'); return send(res, 422, { errors: ['content_tree is not supported'] }); } if (b.content_tree) log('KIT DRAFT BLOCKS', b.content_tree.length, 'top-level blocks'); const id = Number(p.split('/').pop()); const dr = kitDrafts.find(x => x.id === id); if (dr) Object.assign(dr, b); log('KIT DRAFT UPDATED', id, b.subject, '| send_at', b.send_at, '| keys', Object.keys(b).join()); return send(res, 200, { broadcast: { id, ...(dr || b) } }); }
      if (req.method !== 'GET') { log('BLOCKED kit', req.method, p); return send(res, 403, { error: 'writes blocked' }); }
      if (req.method === 'GET' && p.endsWith('/tags')) return send(res, 200, { tags: kitTags, pagination: {} });
      // Programming › Enrollments (lib/ops/enrollments.js) reads its tags with ?status=all: a made-up list per tag, tagged over the last 60 days,
      // some people on two tags (as a Plus member is also in Wisdom School). Every other tag read keeps the seven mentees below.
      { const m = p.match(/\/tags\/(\d+)\/subscribers/); if (m && url.searchParams.get('status') === 'all') { const k = Number(m[1]) % 97, size = 3 + (k % 40);
        return send(res, 200, { subscribers: Array.from({ length: size }, (_, i) => ({ id: 5000 + ((k * 7 + i * 3) % 160), first_name: ['Asha', 'Ben', 'Cleo', 'Dev', 'Esme', 'Farid', 'Gita', 'Hal'][i % 8], tagged_at: new Date(Date.now() - ((i * 37 + k * 11) % 60) * 86400000 - i * 3600000).toISOString() })), pagination: { has_next_page: false } }); } }
      if (/\/tags\/\d+\/subscribers/.test(p)) return send(res, 200, { subscribers: ['Maya', 'Sam', 'Lee', 'Priya', 'Noor', 'Tomas', 'Wen'].map((n, i) => ({ id: 100 + i, first_name: n, email_address: n.toLowerCase() + '@mentee.test' })), pagination: { has_next_page: false, total_count: 7 } });
      if (/\/broadcasts\/\d+$/.test(p)) { const id = Number(p.split('/').pop()); const d = kitDrafts.find(x => x.id === id); return send(res, d ? 200 : 404, d ? { broadcast: { send_at: null, ...d } } : { error: 'not found' }); }
      if (p.endsWith('/tags')) return send(res, 200, { tags: [{ id: 1, name: 'Navaratri 2026' }, { id: 2, name: 'Member: Wisdom School' }, { id: 3, name: 'Enrolled · Fall 2026' }], pagination: {} });
      if (p.endsWith('/broadcasts')) return send(res, 200, { broadcasts: [
        { id: 11, subject: '[E002] Promo #1: the Goddess', send_at: new Date(Date.now() + 2 * 864e5).toISOString() },
        { id: 12, subject: '[E002] Promo #2', published_at: new Date(Date.now() - 864e5).toISOString() },
        { id: 13, subject: 'Autumn sale', send_at: new Date(Date.now() + 5 * 864e5).toISOString() },
        { id: 14, subject: '[E005] Draft promo' }, ...kitExtra, ...(ins.broadcasts ? kitSent.map(({ id, subject, published_at }) => ({ id, subject, published_at })) : []), ...lw.broadcasts.map(({ id, subject, description, published_at }) => ({ id, subject, description, published_at, send_at: published_at, status: 'completed' })), ...kitDrafts.map(d => ({ created_at: new Date().toISOString(), published_at: null, send_at: null, ...d }))], pagination: {} });
      return send(res, 200, {});
    }
    // "+ Meeting" (lib/ops/teamcal.js): a new event on the team calendar joins the made-up list and is logged; nobody is invited
    if (p.startsWith('/calendar/v3/') && req.method === 'POST') {
      const b = await body(req); const id = `mock-${meetings.length + 1}`;
      const ev = { id, ...b, htmlLink: `https://calendar.google.com/event?eid=${id}`, ...(b.conferenceData ? { hangoutLink: `https://meet.google.com/mock-${id}` } : {}) };
      meetings.push(ev);
      log('CALENDAR EVENT CREATED', b.summary, b.start?.dateTime, '| guests', (b.attendees || []).length, '| sendUpdates', url.searchParams.get('sendUpdates'));
      return send(res, 200, ev);
    }
    if (p.startsWith('/calendar/v3/')) return send(res, 200, { items: meetings });
    // MOCK_TASKS=1: made-up tasks for the Open Sessions program (no call to Motion), so the Plan's timeline has something to draw
    if (process.env.MOCK_TASKS && req.method === 'GET' && p.startsWith('/motion/workspaces')) return send(res, 200, { workspaces: [{ id: 'mock-ws' }] });
    if (process.env.MOCK_TASKS && req.method === 'GET' && p.startsWith('/motion/tasks')) {
      const mine = ['2026-12-19-ssww']; // the first Open Session's calendar ID (date-track), as the daily job tags its tasks
      const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10) + 'T17:00:00.000Z';
      const rows = [['Say yes and sign the agreement', 'Teacher', -20, true], ['Bio and headshot', 'Teacher', -9, true], ['Your offering: title and summary', 'Teacher', -3, false], ['Create the Circle course', 'Course Host', 6, false],
        ['Promo emails #1–#4', 'Marketing', 11, false], ['Approve the plan and the price', 'Director', -14, true], ['Library entry and /lp page', 'Floss Harry', 20, false]];
      rows.push(['Collect the teacher’s promo blurbs', 'Marketing', 1, false]); // a launch step's task (L001), due tomorrow
      const tasks = rows.map(([name, who, d, done], i) => ({ id: `mock-${i}`, name: `${name} — Open Session 1 (2026-12-19)`, description: `[ep:${name.startsWith('Collect') ? 'L001' : mine[0]}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}:${who.toLowerCase().replace(/[^a-z]+/g, '-')}]`, dueDate: day(d), completed: done, labels: [{ name: who }] }));
      return send(res, 200, { tasks, meta: {} });
    }
    if (p.startsWith('/motion/')) {
      if (req.method !== 'GET') { log('BLOCKED motion', req.method, p, (await body(req).catch(() => ({})))?.name || ''); return send(res, 403, { error: 'writes blocked in local test' }); }
      const r = await fetch('https://api.usemotion.com/v1' + p.slice('/motion'.length) + url.search, { headers: { 'X-API-Key': req.headers['x-api-key'] } });
      let text = await r.text();
      if (process.env.MOCK_AUTO && p.startsWith('/motion/tasks')) {
        const j = JSON.parse(text); let n = 0;
        for (const t of j.tasks || []) if ((t.completed || t.status?.isResolvedStatus) && n++ < 2) t.description = (t.description || '') + '\n[auto:2026-10-07:video_id]';
        text = JSON.stringify(j);
      }
      res.writeHead(r.status, { 'Content-Type': 'application/json' }); return res.end(text);
    }
    // Resend stand-in: records each email (to, subject, text) so a test can count what was sent and to whom; nothing is delivered anywhere
    if (p === '/gmail/__reset') { gmailIn.length = 0; gmailSent.length = 0; return send(res, 200, {}); }
    if (p === '/gmail/__log') return send(res, 200, { sent: gmailSent, inbox: gmailIn.length });
    if (p === '/gmail/__inject' && req.method === 'POST') {
      // box: a person's mailbox (a conversation started from their own Gmail) instead of team@; threadId: the thread it answers in that mailbox
      const b = await body(req).catch(() => ({})), n = gmailIn.length + 1;
      gmailIn.push({ id: 'g' + n, threadId: b.threadId || 't' + n, box: b.box || '', internalDate: String(Date.now()), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: `${b.name || 'Teacher'} <${b.from}>` }, { name: 'Subject', value: b.subject || 'Re: invitation' }, { name: 'Message-ID', value: `<in${n}@mock>` }], body: { data: Buffer.from(b.text || '').toString('base64url') } } });
      return send(res, 200, { id: 'g' + n });
    }
    if (p.startsWith('/gmail/gmail/v1/users/me/')) {
      const rest = p.slice('/gmail/gmail/v1/users/me/'.length);
      if (rest === 'profile') return send(res, 200, { emailAddress: 'team@example.com' });
      // the team mailbox's inbox: only mail that came to team@ (not what was injected into a person's mailbox)
      if (rest === 'messages' && req.method === 'GET') { log('GMAIL list'); return send(res, 200, { messages: gmailIn.filter(m => !m.box).map(m => ({ id: m.id, threadId: m.threadId })) }); }
      // one thread (a conversation Ops started from a person's Gmail): the messages that answered in it
      const th = rest.match(/^threads\/([^/?]+)$/);
      if (th && req.method === 'GET') { const id = decodeURIComponent(th[1]); log('GMAIL thread', id); const ms = gmailIn.filter(m => m.threadId === id); return ms.length ? send(res, 200, { id, messages: ms }) : send(res, 404, {}); }
      if (rest === 'messages/send' && req.method === 'POST') {
        const b = await body(req).catch(() => ({})), raw = Buffer.from(b.raw || '', 'base64url').toString('utf8'), head = raw.split(/\r?\n\r?\n/)[0];
        const tid = b.threadId || 'newthread' + (gmailSent.length + 1);   // threadId: the thread it went in (a new one for a first email)
        gmailSent.push({ from: (head.match(/^From: (.*)$/m) || [])[1], to: (head.match(/^To: (.*)$/m) || [])[1], subject: (head.match(/^Subject: (.*)$/m) || [])[1], inReplyTo: (head.match(/^In-Reply-To: (.*)$/m) || [])[1] || '', threadId: tid, continued: !!b.threadId });
        log('GMAIL sent to', (head.match(/^To: (.*)$/m) || [])[1]); return send(res, 200, { id: 'sent' + gmailSent.length, threadId: tid });
      }
      const m = gmailIn.find(x => rest === 'messages/' + x.id); if (m) return send(res, 200, m);
      return send(res, 404, {});
    }
    if (p === '/resend/__reset') { resendSent.length = 0; return send(res, 200, {}); }
    if (p === '/resend/__log') return send(res, 200, { total: resendSent.length, sent: resendSent });
    if (p === '/resend/emails' && req.method === 'POST') { const b = await body(req).catch(() => ({})); resendSent.push({ to: b.to, subject: b.subject, html: b.html }); log('EMAIL SENT', Array.isArray(b.to) ? b.to.length : 1, 'recipient(s)'); return send(res, 200, { id: 'mock-email-' + resendSent.length }); }
    log('BLOCKED', req.method, p);
    return send(res, 403, { error: 'blocked in local test' });
  } catch (e) { log('mock error', e.message); send(res, 500, { error: e.message }); }
}).listen(PORT, () => log('mock on', PORT));
