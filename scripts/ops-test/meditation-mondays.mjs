// Meditation Mondays off Make (lib/ops/meditationmondays.js) against a local stand-in for Circle, Kit, Zoom, the
// calendar sheet and the website's card picture. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/meditation-mondays.mjs
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';

const calls = [];
// Circle: next Monday's event (no Zoom link yet), two groups (one record carries its email, one needs a lookup),
// three lessons (one replay without a card, one with, one that isn't a replay)
let nextDay = '';
const circle = {
  events: () => [{ id: 9, starts_at: new Date(Date.parse(nextDay + 'T17:00:00Z') - (isDST(nextDay) ? 3600e3 : 0)).toISOString(), virtual_location_url: 'https://ss.embodiedphilosophy.com/c/live' }],
  groups: { 163429: [{ community_member_id: 5 }], 162606: [{ email: 'Pass@Example.com', first_name: 'Pia' }] },
  members: { 5: { email: 'drop@example.com', first_name: 'Dee' } },
  lessons: [{ id: 1, name: 'Mon 9 Nov · Metta with Abha Rajbhandari', created_at: '2026-11-09T18:00:00Z' }, { id: 2, name: 'Mon 2 Nov · Somatic with Floss', thumbnail: 'x', created_at: '2026-11-02T18:00:00Z' }, { id: 3, name: 'Welcome', created_at: '2026-01-01' }],
};
function isDST(ymd) { return Number(new Date(ymd + 'T17:00:00Z').toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hour12: false })) === 13; }
let sheetDetails = [];
const png = Buffer.from('fake-png-bytes');

const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
  let body = null; try { body = raw.length ? JSON.parse(raw.toString()) : null; } catch {}
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  const p = u.pathname;
  if (p === '/token') return json({ access_token: 'tok', expires_in: 3600 });
  if (p.startsWith('/v4/spreadsheets/')) {
    const range = decodeURIComponent(p.split('/values/')[1] || '');
    if (req.method === 'GET') {
      if (range.startsWith("'Master Schedule'")) return json({ values: [['ID', 'Date', 'Track', 'Event', 'Time'], ['E100', nextDay, 'MM', 'Meditation Mondays', '12pm']] });
      if (range.startsWith("'Track Defaults'")) return json({ values: [['Track', 'Series'], ['MM', 'meditation-mondays']] });
      if (range.startsWith("'Event Details'")) return json({ values: [['ID', 'Zoom Link'], ...sheetDetails] });
      return json({ values: [] });
    }
    calls.push(`sheet ${req.method} ${range || p.split(':').pop()}`);
    if (p.endsWith(':batchUpdate')) for (const d of body.data || []) if (/Event Details/.test(d.range)) sheetDetails[0][1] = d.values[0][0];
    return json({});
  }
  if (p.startsWith('/circle/')) {
    const c = p.slice(7);
    if (c === '/events') return json({ records: circle.events(), has_next_page: false });
    if (c.startsWith('/events/')) { calls.push(`circle PUT event ${c.split('/')[2]} ${body.event.event_setting_attributes.virtual_location_url}`); return json({}); }
    const g = c.match(/^\/access_groups\/(\d+)\/community_members$/); if (g) return json({ records: circle.groups[g[1]], has_next_page: false });
    const m = c.match(/^\/community_members\/(\d+)$/); if (m) return json(circle.members[m[1]]);
    if (c === '/course_lessons') return json({ records: circle.lessons, has_next_page: false });
    if (c === '/direct_uploads') {
      assert.equal(body.blob.checksum, crypto.createHash('md5').update(png).digest('base64'));
      assert.equal(body.blob.byte_size, png.length);
      return json({ signed_id: 'SIGNED', direct_upload: { url: `${B}/bucket`, headers: { 'Content-Type': 'image/png' } } });
    }
    if (c.startsWith('/course_lessons/')) { calls.push(`circle PUT lesson ${c.split('/')[2]} ${body.thumbnail}`); return json({}); }
  }
  if (p === '/bucket') { assert.deepEqual(raw, png); calls.push('bucket PUT'); res.writeHead(200); return res.end(); }
  if (p === '/site/api/thumb/meditation') {
    calls.push(`card ${u.searchParams.get('stream')}|${u.searchParams.get('teacher')}|${u.searchParams.get('date')}`);
    res.writeHead(200, { 'Content-Type': 'image/png' }); return res.end(png);
  }
  if (p === '/zoom/users/me/meetings') { calls.push(`zoom meeting ${body.start_time} ${body.timezone} ${body.settings.auto_recording}`); return json({ id: 1, join_url: 'https://us02web.zoom.us/j/111' }); }
  if (p === '/zoomauth/oauth/token') return json({ access_token: 'z', expires_in: 3600 });
  if (p.startsWith('/kit/')) {
    const k = p.slice(4);
    calls.push(`kit ${req.method} ${k}${body?.email_address ? ' ' + body.email_address : ''}`);
    if (req.method === 'GET' && k === '/tags/25266398/subscribers') return json({ subscribers: [{ id: 41 }], pagination: { has_next_page: false } });
    return json({ subscriber: { id: 1 } });
  }
  json({ error: 'unexpected ' + p }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  GOOGLE_TOKEN_URL: `${B}/token`, SHEETS_BASE: B, GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@example.iam.gserviceaccount.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  CALENDAR_SHEET_ID: 'cal', CIRCLE_API_BASE: `${B}/circle`, CIRCLE_API_TOKEN: 'c', KIT_BASE: `${B}/kit`, KIT_API_KEY: 'k',
  ZOOM_API_BASE: `${B}/zoom`, ZOOM_OAUTH_BASE: `${B}/zoomauth`, ZOOM_ACCOUNT_ID: 'a', ZOOM_CLIENT_ID: 'b', ZOOM_CLIENT_SECRET: 'c', SITE_URL: `${B}/site`,
});
delete process.env.MM_JOBS; delete process.env.OPS_LIVE; delete process.env.ZOOM_HOST_EMAIL;
const M = await import('../../lib/ops/meditationmondays.js');

// Dates: the Monday after; on a Monday, the next one; noon ET in winter and summer
assert.equal(M.nextMonday(new Date('2026-12-07T20:00:00Z')), '2026-12-14');
assert.equal(M.nextMonday(new Date('2026-12-06T20:00:00Z')), '2026-12-07');
assert.equal(M.nextMonday(new Date('2026-12-08T03:00:00Z')), '2026-12-14', 'still Monday evening in New York');
assert.equal(M.noonET('2026-12-14').toISOString(), '2026-12-14T17:00:00.000Z');
assert.equal(M.noonET('2026-07-13').toISOString(), '2026-07-13T16:00:00.000Z');
assert.deepEqual(M.cardFacts('Mon 9 Nov · Metta with Abha Rajbhandari', '2026-11-09T18:00:00Z'), { stream: 'Metta', teacher: 'Abha Rajbhandari', date: '2026-11-09' });
assert.equal(M.cardFacts('Welcome', '2026'), null);

nextDay = M.nextMonday();
sheetDetails = [['E100', '']];

// Dry runs change nothing
const d1 = await M.freshLink(), d2 = await M.tagMembers(), d3 = await M.cardThumbs();
assert.equal(d1.dry, true); assert.equal(d1.made, true);
assert.deepEqual([d2.untagged, d2.dropIns, d2.pass], [1, 1, 1]);
assert.equal(d3.waiting, 1);
assert.ok(!calls.some(c => /PUT|POST|DELETE|zoom|bucket|card/.test(c)), 'dry runs change nothing: ' + calls.join(', '));
assert.ok(!JSON.stringify([d1, d2, d3]).includes('@'), 'no emails in what they report');
calls.length = 0;

Object.assign(process.env, { MM_JOBS: 'live', OPS_LIVE: '1' });
// 1. A new meeting for next Monday, on the Circle event and the sheet row
const r1 = await M.freshLink();
assert.equal(r1.sheet, 'written');
assert.ok(calls.includes(`zoom meeting ${nextDay}T12:00:00 America/New_York cloud`));
assert.ok(calls.includes('circle PUT event 9 https://us02web.zoom.us/j/111'));
assert.ok(calls.some(c => /^sheet POST .*batchUpdate|^sheet (PUT|POST)/.test(c)), 'the sheet row is written');
assert.ok(calls.some(c => /Change Log/.test(c)), 'and the change logged');
calls.length = 0;
// Already has its link (Circle and sheet): nothing made, nothing written
circle.events = () => [{ id: 9, starts_at: M.noonET(nextDay).toISOString(), virtual_location_url: 'https://us02web.zoom.us/j/111' }];
const again = await M.freshLink();
assert.equal(again.made, false); assert.equal(again.sheet, 'already there');
assert.equal(calls.filter(c => /zoom|PUT|POST/.test(c)).length, 0);
// No event that Monday: says so for Jacob
circle.events = () => [];
assert.equal((await M.freshLink()).needsJacob, true);

// 2. Tags: last week's drop-in tag off, this week's groups tagged (email looked up when the group record has none)
calls.length = 0;
const r2 = await M.tagMembers();
assert.equal(r2.failed, 0);
assert.deepEqual(calls.filter(c => !c.startsWith('kit GET')), ['kit DELETE /tags/25266398/subscribers/41', 'kit POST /subscribers drop@example.com', 'kit POST /tags/25266398/subscribers drop@example.com', 'kit POST /subscribers pass@example.com', 'kit POST /tags/24287364/subscribers pass@example.com']);

// 3. Cards: only the replay lesson without one, uploaded to Circle and set as its thumbnail
calls.length = 0;
const r3 = await M.cardThumbs();
assert.deepEqual([r3.waiting, r3.done, r3.failed], [1, 1, 0]);
assert.deepEqual(calls, ['card Metta|Abha Rajbhandari|2026-11-09', 'bucket PUT', 'circle PUT lesson 1 SIGNED']);

server.close();
console.log('meditation mondays: all checks passed');
