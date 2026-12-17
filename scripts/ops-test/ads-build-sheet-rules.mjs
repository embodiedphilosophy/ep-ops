// The build dashboard's rules (lib/ops/adsbuildsheet.js) on hand-made Meta answers. No network.
// Run: node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-build-sheet-rules.mjs
import assert from 'node:assert/strict';
const { sheetOf, targetingOf, creativeOf } = await import('../../lib/ops/adsbuildsheet.js');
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
ok('the same ad in every targeting group counts once', () => {
  const cr = { asset_feed_spec: { images: [{ hash: 'a', adlabels: [{ name: '4:5' }] }], bodies: [{ text: 'x' }] } };
  const s = sheetOf({ campaign: { id: 'C', name: 'MR27', objective: 'OUTCOME_SALES' }, adsets: [{ id: 's1' }, { id: 's2' }], ads: [{ name: 'MR27 · Ad 1', creative: cr }, { name: 'MR27 · Ad 1', creative: cr }], imageUrls: { a: 'A' } });
  assert.equal(s.ads.length, 1); assert.equal(s.ads[0].name, 'Ad 1'); assert.equal(s.filled.images, 1); assert.equal(s.campaign.goal, 'Sales');
});
console.log(`build sheet: ${n} checks passed`);
