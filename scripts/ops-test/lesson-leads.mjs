// Free-lesson sign-ups as real leads (lib/ops/pagevisits.js readLessonSignups → lib/ops/adsrealleads.js), against a stand-in Vercel API on :4569.
// node scripts/ops-test/lesson-leads.mjs
import assert from 'node:assert/strict';
import http from 'node:http';

let mode = 'ok';
const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (mode === 'down') { res.writeHead(500); return res.end('{}'); }
  assert.equal(u.searchParams.get('filter'), "eventName eq 'lesson_signup'");
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ data: [
    { timestamp: '2026-12-20T00:00:00.000Z', utmCampaign: 'Shiva-Sutras-Dec2026', count: 4 },
    { timestamp: '2026-12-21T00:00:00.000Z', utmCampaign: 'shiva-sutras-dec2026', count: 0 },
    { timestamp: '2026-12-21T00:00:00.000Z', utmCampaign: 'Others', count: 9 },
  ] }));
});
await new Promise(r => server.listen(4569, r));
// The quiz: a stand-in with no rows (readable, nothing tagged), so only the website's sign-ups match
const quiz = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ rows: [] })); });
await new Promise(r => quiz.listen(4570, r));
Object.assign(process.env, { VERCEL_ANALYTICS_TOKEN: 'test', VERCEL_API_BASE: 'http://localhost:4569', REPORT_TEST_LEADS_URL: 'http://localhost:4570/rows' });
const { readRealLeads, realLeadsFor, judgeLeads } = await import('../../lib/ops/adsrealleads.js');
const now = new Date('2026-12-22T12:00:00Z');

let leads = await readRealLeads({ now });
assert.equal(leads.readable, true);
assert.deepEqual(leads.rows, [{ day: '2026-12-20', utm_campaign: 'shiva-sutras-dec2026', count: 4 }], 'tag lower-cased; zero rows and Others dropped');
const camp = { id: 'c1', utm: { utm_campaign: 'shiva-sutras-dec2026' } };
const r = realLeadsFor({ leads, campaign: camp, tags: new Map([['shiva-sutras-dec2026', 1]]), from: '2026-12-19', to: '2026-12-21', meta: { spend_cents: 2000, leads: 8 } });
assert.equal(r.attributable, true); assert.equal(r.count, 4); assert.equal(r.cpl, 5);
const j = judgeLeads(r, 2.5);
assert.equal(j.value, 5, 'Meta said $2.50 a lead, real sign-ups were half that many: judged at $5');

mode = 'down';
leads = await readRealLeads({ now });
assert.equal(leads.readable, true, 'Vercel down: the quiz’s rows stand alone');
assert.equal(realLeadsFor({ leads, campaign: camp, tags: new Map([['shiva-sutras-dec2026', 1]]), from: '2026-12-19', to: '2026-12-21', meta: { spend_cents: 2000, leads: 8 } }).attributable, false, 'so the free-lesson campaign is Meta’s number only (never raised)');
server.close(); quiz.close();
console.log('lesson-leads: all ok');
