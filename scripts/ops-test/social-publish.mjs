// Scheduled posts (lib/ops/socialpublish.js) against the mock (:4555: the Weekly Plan, Drive, and the Graph API for the
// Facebook Page and Instagram). Needs a fresh run.sh, then: source scripts/ops-test/env.sh;
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/social-publish.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';

if (!/localhost:4555/.test(process.env.SHEETS_BASE || '')) { console.log('FAIL: run `source scripts/ops-test/env.sh` (and run.sh) first'); process.exit(1); }
const LOG = 'scripts/ops-test/out/mock.log';
const logFrom = n => fs.readFileSync(LOG, 'utf8').split('\n').slice(n);
const logLen = () => fs.readFileSync(LOG, 'utf8').split('\n').length;
process.env.META_PAGE_ID = 'PAGE1';
delete process.env.SOCIAL_AUTOPUBLISH; delete process.env.META_PUBLISH; delete process.env.OPS_LIVE;
const S = await import('../../lib/ops/store.js');
const P = await import('../../lib/ops/socialpublish.js');
const SHEET = { sheet: 'social' }, TAB = 'Weekly Plan', WHO = 'test';
const rowOf = async id => (await S.readPlain(TAB, SHEET)).rows.find(r => r.values.post_id === id);
const yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10), tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
const pic = 'https://lh3.googleusercontent.com/d/DRVpicture0123456789abc';

// Three due posts and one for tomorrow (P101 is Approved in the mock already)
const set = async (id, changes) => { const r = await rowOf(id); await S.updatePlain(TAB, r.row, changes, { who: WHO, ...SHEET }); };
await S.ensureColumns(TAB, ['media_kind', 'ig_media_id', 'permalink'], SHEET);
await set('P101', { status: 'Approved', publish_date: yesterday, publish_time_ET: '09:00', platforms: 'IG Feed, FB', image_url: pic, caption: 'A verse for tonight.', hashtags: '#yoga', link: 'https://embodiedphilosophy.com/events' });
await set('P102', { status: 'Approved', publish_date: yesterday, publish_time_ET: '10:00', platforms: 'IG Feed', image_url: pic, caption: 'Still a [DRAFT] caption' });
await set('P103', { status: 'Approved', publish_date: yesterday, publish_time_ET: '11:00', platforms: 'IG Story', image_url: pic, caption: '' });
await set('P105', { status: 'Approved', publish_date: tomorrow, publish_time_ET: '11:00', platforms: 'IG Feed', image_url: pic, caption: 'Not yet' });

// Dry run: says what it would do, changes nothing, calls nothing
assert.equal(P.isLive(), false);
let n = logLen();
const d = await P.runScheduled();
assert.equal(d.dry, true);
assert.equal(d.due, 3, 'three due, tomorrow’s waits');
assert.deepEqual(d.results.find(r => r.post.startsWith('P101')).would, ['Facebook', 'Instagram']);
assert.ok(!logFrom(n).some(l => /GRAPH|WROTE|APPENDED/.test(l)), 'dry run posts and writes nothing');

// Live (META_PUBLISH and SOCIAL_AUTOPUBLISH both needed)
Object.assign(process.env, { META_PUBLISH: 'live', OPS_LIVE: '1' });
assert.equal(P.isLive(), false, 'META_PUBLISH alone is not enough');
process.env.SOCIAL_AUTOPUBLISH = 'live';
n = logLen();
const r = await P.runScheduled();
assert.equal(r.dry, false); assert.equal(r.posted, 2); assert.equal(r.failed, 1);
const lines = logFrom(n);
// P101: picture read from Drive as the Upload account, posted to the Page with caption + link, Instagram fed the Page photo's address
assert.ok(lines.some(l => /DRIVE read DRVpicture/.test(l)));
assert.ok(lines.some(l => /GRAPH PAGE PHOTO published=true token=true bytes=true "A verse for tonight\.(\\r)?\\n(\\r)?\\nhttps:\/\/embodiedphilosophy\.com\/events"/.test(l)), 'Facebook: picture, caption and link');
assert.ok(lines.some(l => /GRAPH PUBLISH media .*"image_url":"https:\/\/scontent\.example\/ph\.jpg".*"caption":"A verse for tonight\.\\n\\n#yoga"/.test(l)), 'Instagram: the Page photo’s address, caption + hashtags');
// P103: a Story goes to Instagram as a story (Make marked these Manual), through an unpublished Page photo
assert.ok(lines.some(l => /GRAPH PAGE PHOTO published=false/.test(l)));
assert.ok(lines.some(l => /GRAPH PUBLISH media .*"media_type":"STORIES","image_url":"https:\/\/scontent\.example\/ph\.jpg"/.test(l)), 'a private story picture reaches Instagram through the Page photo');
const p101 = (await rowOf('P101')).values, p102 = (await rowOf('P102')).values, p103 = (await rowOf('P103')).values, p105 = (await rowOf('P105')).values;
assert.equal(p101.status, 'Posted'); assert.match(p101.post_links, /instagram\.com\/p\/mockpub .*facebook\.com\/PAGE1_/); assert.ok(p101.ig_feed_id && p101.facebook_id && p101.posted_at);
assert.equal(p102.status, 'Failed'); assert.match(p102.error, /\[DRAFT\]/);
assert.equal(p103.status, 'Posted'); assert.ok(p103.ig_story_id);
assert.equal(p105.status, 'Approved', 'tomorrow’s post waits');
assert.ok(!lines.some(l => /GRAPH .*Still a \[DRAFT\]/.test(l)), 'the [DRAFT] post never reached Meta');

// Again: nothing goes out twice
n = logLen();
const again = await P.runScheduled();
assert.equal(again.due, 0);
assert.ok(!logFrom(n).some(l => /GRAPH (PUBLISH|PAGE PHOTO)/.test(l)));

// Instagram fails, Facebook works → Failed, "Partly posted"; set back to Approved → only Instagram is tried again
await set('P105', { publish_date: yesterday, caption: 'FAILME on Instagram', platforms: 'IG Feed, FB' });
await P.runScheduled();
let p = (await rowOf('P105')).values;
assert.equal(p.status, 'Failed'); assert.match(p.error, /^Partly posted\. Instagram: The image could not be downloaded/); assert.ok(p.facebook_id && !p.ig_media_id);
await set('P105', { status: 'Approved', caption: 'Fixed caption' });
n = logLen();
await P.runScheduled();
assert.ok(!logFrom(n).some(l => /GRAPH PAGE PHOTO published=true/.test(l)), 'Facebook not posted twice');
p = (await rowOf('P105')).values;
assert.equal(p.status, 'Posted'); assert.ok(p.ig_media_id);

console.log('scheduled posts: all checks passed');
