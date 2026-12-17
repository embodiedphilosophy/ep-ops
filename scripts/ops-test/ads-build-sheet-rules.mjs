// The build dashboard's rules (lib/ops/adsbuildsheet.js) on hand-made Meta answers. No network.
// Run: node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-build-sheet-rules.mjs
import assert from 'node:assert/strict';
const { sheetOf, targetingOf, creativeOf, withFiles, hashesIn } = await import('../../lib/ops/adsbuildsheet.js');
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok  ', name); };
ok('targeting in plain words', () => {
  const t = targetingOf({ geo_locations: { countries: ['US', 'GB'] }, age_min: 25, flexible_spec: [{ interests: [{ name: 'Yoga' }] }], custom_audiences: [{ id: '1', name: 'Quiz takers' }], excluded_custom_audiences: [{ id: '2', name: 'Members' }] });
  assert.equal(t.places, 'US, GB'); assert.equal(t.ages, '25–65+'); assert.deepEqual(t.interests, ['Yoga']); assert.deepEqual(t.audiences, ['Quiz takers']); assert.deepEqual(t.excluded, ['Members']);
});
ok('a creative: pictures by their placement label, or by their shape when unlabelled', () => {
  const c = creativeOf({ asset_feed_spec: { images: [{ hash: 'a', adlabels: [{ name: '9:16' }] }, { hash: 'b' }], bodies: [{ text: 'x' }, { text: 'x' }, { text: 'y' }], call_to_action_types: ['SIGN_UP'] } }, { a: 'A.png', b: 'B.png' }, { b: { width: 1200, height: 628 } });
  assert.deepEqual(c.images, { '9:16': 'A.png', '1.91:1': 'B.png' }); assert.deepEqual(c.bodies, ['x', 'y']); assert.deepEqual(c.ctas, ['SIGN_UP']);
});
ok('a plain (non-flexible) ad still fills the boxes', () => {
  const c = creativeOf({ object_story_spec: { link_data: { message: 'Hello', name: 'Head', link: 'https://x.test', picture: 'P.png', call_to_action: { type: 'LEARN_MORE' } } } });
  assert.equal(c.bodies[0], 'Hello'); assert.equal(c.titles[0], 'Head'); assert.equal(c.links[0], 'https://x.test'); assert.equal(c.images['1:1'], 'P.png');
});
ok('pictures from one targeting group (the one with most ads), each ad once', () => {
  const cr = h => ({ asset_feed_spec: { images: [{ hash: h, adlabels: [{ name: '4:5' }] }], bodies: [{ text: 'x' }] } });
  const ads = [['s1', 'MR27-01', 'a'], ['s1', 'MR27-02', 'b'], ['s2', 'MR27-01', 'c'], ['s2', 'MR27-02', 'd'], ['s2', 'MR27-03', 'e'], ['s2', 'MR27-03', 'e']].map(([adset_id, name, h]) => ({ adset_id, name, creative: cr(h) }));
  const s = sheetOf({ campaign: { id: 'C', name: 'MR27', objective: 'OUTCOME_SALES' }, adsets: [{ id: 's1', name: 'One' }, { id: 's2', name: 'Two' }], ads, imageUrls: { a: 'A', c: 'C', d: 'D', e: 'E' } });
  assert.deepEqual(s.ads.map(a => a.name), ['MR27-01', 'MR27-02', 'MR27-03']); assert.equal(s.shownGroup, 'Two'); assert.equal(s.ads[0].images['4:5'], 'C'); assert.equal(s.campaign.goal, 'Sales');
});
ok('a flexible ad with its link and button kept outside the feed spec', () => {
  const c = creativeOf({ asset_feed_spec: { bodies: [{ text: 'x' }] }, object_story_spec: { link_data: { link: 'https://x.test/lp?utm_source=fb', call_to_action: { type: 'SIGN_UP' } } } });
  assert.deepEqual(c.links, ['https://x.test/lp']); assert.deepEqual(c.ctas, ['SIGN_UP']);
});
ok('copies kept in Ops fill only what Ops couldn’t read from Meta, marked', () => {
  const files = { MR27: { '01': { '9:16': '/a/s.jpg', '1:1': '/a/q.jpg' } } };
  const a = withFiles({ name: 'MR27-01-begin', images: { '1:1': 'meta.jpg' } }, files);
  assert.deepEqual(a.images, { '1:1': 'meta.jpg', '9:16': '/a/s.jpg' }); assert.deepEqual(a.notInMeta, { '9:16': true });
  assert.equal(withFiles({ name: 'Other-01', images: {} }, files).notInMeta, undefined);
  assert.equal(sheetOf({ campaign: { id: 'C' }, adsets: [{ id: 's' }], ads: [{ adset_id: 's', name: 'MR27-01-begin', creative: {} }], files }).filled.notInMeta, 2);
});
ok('pictures kept outside the feed spec (placement customisations) are found and placed by shape', () => {
  const cr = { object_story_spec: { link_data: { image_hash: 'sq' } }, platform_customizations: { instagram: { image_hash: 'st' } }, asset_feed_spec: { bodies: [{ text: 'x' }] } };
  assert.deepEqual([...hashesIn(cr)].sort(), ['sq', 'st']);
  const c = creativeOf(cr, { sq: 'SQ', st: 'ST' }, { sq: { width: 1080, height: 1080 }, st: { width: 1080, height: 1920 } });
  assert.equal(c.images['1:1'], 'SQ'); assert.equal(c.images['9:16'], 'ST');
});
console.log(`build sheet: ${n} checks passed`);
