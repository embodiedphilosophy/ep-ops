// No network: the ads schedule rules (lib/ops/adscalendar.js, lib/ops/nav.js) against the seed in data/ads-schedule.json
// and the pay-what-you-can windows the site already uses. Run: node scripts/ops-test/ads-schedule.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { toCampaign, checkCampaign, timeline, AD_KINDS, AD_GOALS, AD_STATUSES, AD_COLUMNS } from '../../lib/ops/adscalendar.js';
import { canAds as canEditAds } from '../../lib/ops/nav.js';
const seed = JSON.parse(fs.readFileSync(new URL('../../data/ads-schedule.json', import.meta.url)));

// Who can edit
assert.equal(canEditAds({ director: true }), true);
assert.equal(canEditAds({ type: 'marketing', roles: ['Marketing', 'Ads'] }), true);
assert.equal(canEditAds({ type: 'marketing', roles: ['Social'] }), false);
assert.equal(canEditAds({ type: 'manager', roles: [] }), false);
assert.equal(canEditAds(null), false);

// The seed: 21 campaigns, valid values, every column known
assert.equal(seed.length, 21);
for (const r of seed) {
  assert.ok(AD_KINDS.some(([k]) => k === r.kind), r.campaign + ' kind');
  assert.ok(AD_GOALS.includes(r.goal), r.campaign + ' goal');
  assert.ok(AD_STATUSES.includes(r.status), r.campaign + ' status');
  assert.deepEqual(Object.keys(r).sort(), [...AD_COLUMNS].sort());
  assert.equal(checkCampaign(r), null, r.campaign);
}
const pwyc = seed.filter(r => r.kind === 'pwyc');
assert.equal(pwyc.length, 10);
for (const r of pwyc) {
  assert.equal(new Date(r.starts + 'T00:00:00Z').getUTCDay(), 0, r.slug + ' starts on a Sunday');
  assert.equal(new Date(r.ends + 'T00:00:00Z').getUTCDay(), 6, r.slug + ' ends on a Saturday');
}
// Two pay-what-you-can campaigns never overlap
const sorted = [...pwyc].sort((a, b) => a.starts.localeCompare(b.starts));
sorted.slice(1).forEach((r, i) => assert.ok(r.starts > sorted[i].ends, r.slug + ' overlaps'));
// Wisdom School lectures run Tuesday to Tuesday
for (const r of seed.filter(r => r.kind === 'wisdom')) assert.equal(new Date(r.ends + 'T00:00:00Z').getUTCDay(), 2, r.campaign);

// Saving rules
assert.deepEqual(checkCampaign({ campaign: 'x', starts: '2027-01-10', ends: '2027-01-09', status: 'planned' }), { ends: 'The end can’t be before the start' });
assert.deepEqual(checkCampaign({ campaign: 'x', starts: '', ends: '', status: 'planned' }), { starts: 'A campaign that hasn’t started needs a start date' });
assert.equal(checkCampaign({ campaign: 'x', starts: '', ends: '', status: 'running' }), null);
assert.ok(checkCampaign({ campaign: 'x', starts: 'next week', status: 'planned' }).starts);

// Timeline: a running campaign with no start begins at the left edge; evergreen runs to the right edge
const t = timeline(seed.map((v, i) => ({ row: i + 2, values: v })), '2026-12-01', '2027-06-05', '2026-12-15');
const flat = t.lanes.flatMap(l => l.bars);
assert.equal(flat.length, 21);
const quiz = flat.find(b => b.kind === 'quiz'); assert.equal(quiz.left, 0); assert.equal(Math.round(quiz.left + quiz.width), 100);
const pass = flat.find(b => b.kind === 'pass'); assert.ok(pass.left > 0 && Math.round(pass.left + pass.width) === 100);
assert.ok(t.today > 0 && t.today < 15);
assert.deepEqual(t.lanes.map(l => l.name).slice(0, 3), ['Courses (pay what you can)', 'Wisdom School', 'Meditation Pass']);
assert.equal(t.months[0].name, 'Dec 2026');
// Overlapping bars go on separate rows: the quiz (running, evergreen) under Meditation Resolution
const lane = t.lanes.find(l => l.name.startsWith('Meditation Resolution')); assert.equal(lane.lines, 2);
assert.notEqual(lane.bars[0].line, lane.bars[1].line);
assert.equal(t.lanes.find(l => l.name.startsWith('Courses')).lines, 1);
assert.equal(toCampaign({ campaign: 'a', proposed: 'Yes' }, 5).proposed, true);
console.log('ads schedule: ok (' + seed.length + ' campaigns)');
