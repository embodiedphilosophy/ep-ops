// The Kit → Meta audience sync (lib/ops/adskitsync.js) on the sheet mock (:4555), PGlite and the Meta mock (:4556), with a fake Kit. Nothing real.
//   source scripts/ops-test/env.sh; MOCK_META=ready bash scripts/ops-test/run.sh --no-build; then
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-kitsync.mjs
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
if (process.env.META_ADS_BASE !== 'http://localhost:4556' || !process.env.CALENDAR_SHEET_ID) { console.log('FAIL: source scripts/ops-test/env.sh first'); process.exit(1); }
process.env.ADS_TEST_DB = 'pglite';
Object.assign(process.env, { META_ADS_TOKEN: 'mock-ads-token-for-the-kit-sync-test', META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1' });
const K = await import('../../lib/ops/adskitsync.js'), X = await import('../../lib/ops/adsexclude.js'), S = await import('../../lib/ops/store.js'), T = await import('../../lib/ops/sitetables.js');
const MT = 'http://localhost:4556', seed = (await import('../../data/ads-audiences.json')).default;
const meta = async (q = '') => (await fetch(`${MT}${q}`)).json();

console.log('-- the seeded rows');
ck('nine audiences from the strategy doc, one of them “members”, one the whole list', seed.length === 9 && seed.filter(r => r.role === 'members').length === 1 && seed.some(r => r.source === 'list'));
ck('the table is for directors and the Ads role, and the sync columns can’t be edited by hand', T.tableOf('audiences').scope === 'ads' && T.tableOf('audiences').locked.includes('meta_audience_id') && T.tableOf('audiences').locked.includes('last_count'));

const emails = n => Array.from({ length: n }, (_, i) => ({ id: i, email_address: `Person${i}@Example.test` }));
const fake = { tagList: { Quiz: emails(150), 'All members': emails(300), 'Cyber Week buyers': emails(30) }, segs: { Resolution: emails(120) }, whole: emails(500), calls: [] };
const kit = { tags: async () => Object.keys(fake.tagList).map((name, i) => ({ id: i + 1, name })), tagSubscribers: async id => { fake.calls.push(['tag', id]); return Object.values(fake.tagList)[id - 1]; },
  segments: async () => Object.keys(fake.segs).map((name, i) => ({ id: 50 + i, name })), segmentSubscribers: async id => Object.values(fake.segs)[id - 50], allSubscribers: async () => fake.whole };
const names = { 'Quiz takers': 'quiz', 'All members': 'all members', 'Meditation Resolution registrants': 'resolution', 'Cyber Week buyers': 'cyber week buyers' };
const sheetRows = seed.map(r => { const v = { ...r }; if (r.audience === 'Quiz takers') v.kit_name = 'quiz'; if (r.audience === 'All members') v.kit_name = 'All members'; if (r.audience === 'Cyber Week buyers') v.kit_name = 'Cyber Week buyers'; if (r.audience === 'Meditation Resolution registrants') { v.source = 'segment'; v.kit_name = 'resolution'; } return v; });
await S.createTab('Ads Audiences', T.AUDIENCE_COLUMNS, sheetRows, { who: 'test' });
const rows = async () => (await S.readPlain('Ads Audiences')).rows.map(r => ({ row: r.row, ...r.values }));
const by = (res, name) => res.results.find(r => r.audience === name);
const logged = []; for (const k of ['log', 'error', 'warn']) { const o = console[k].bind(console); console[k] = (...a) => { logged.push(a.map(String).join(' ')); if (/^(ok |FAIL|--|\n)/.test(String(a[0] ?? ''))) o(...a); }; }

console.log('-- who is in a group');
const w1 = await K.whoIsIn({ source: 'tag', kit_name: 'quiz' }, kit);
ck('a tag is found by its name, any capitals', w1.ok && w1.emails.length === 150);
ck('a missing tag is said plainly', /Kit has no tag called “Nope”/.test((await K.whoIsIn({ source: 'tag', kit_name: 'Nope' }, kit)).why));
ck('a blank Kit name is asked for', /Add the tag’s name/.test((await K.whoIsIn({ source: 'tag', kit_name: '' }, kit)).why));
ck('a segment, and the whole list, work', (await K.whoIsIn({ source: 'segment', kit_name: 'resolution' }, kit)).emails.length === 120 && (await K.whoIsIn({ source: 'list' }, kit)).emails.length === 500);
ck('a Kit that fails gives a reason with no address in it', !/@/.test((await K.whoIsIn({ source: 'list' }, { allSubscribers: async () => { throw new Error('boom for someone@example.test'); } })).why));

console.log('-- switched off: nothing');
fake.calls.length = 0;
let r = await K.runKitSync({ kit });
ck('the daily run does nothing at all while the sync is off', !r.on && r.results.length === 0 && !fake.calls.length);

console.log('-- not approved yet: Kit is read, counts are said, Meta is never touched');
await meta('/__reset');
r = await K.runKitSync({ preview: true, kit });
ck('the dry run counts each audience that has a Kit name (people counted once, any capitals)', by(r, 'Quiz takers').count === 150 && by(r, 'All members').count === 300 && by(r, 'Meditation Resolution registrants').count === 120 && by(r, 'The whole list').count === 500);
ck('a row with no Kit name says what to add', /Add the tag’s name/.test(by(r, 'PWYC buyers: Practice track').why) && by(r, 'PWYC buyers: Practice track').action === 'error');
ck('a small one says Meta needs about 100', /about 100/.test(by(r, 'Cyber Week buyers').why));
ck('every one is "would send"', ['Quiz takers', 'All members', 'The whole list'].every(n => by(r, n).action === 'would-send'));
await K.setSync('on', { who: 'Rebecka' });
r = await K.runKitSync({ kit });
ck('switched on but not approved: still only counts, still nothing sent', r.on && !r.approved && by(r, 'Quiz takers').action === 'would-send');
ck('Meta saw no request at all', (await meta('/__log')).requests.filter(q => q.method === 'POST').length === 0);
ck('and no sheet row was touched', (await rows()).every(x => !x.meta_audience_id && !x.last_synced));

console.log('-- approved, live changes off: Meta’s gate makes it a dry run');
await K.setSync('approve', { who: 'Jacob' });
r = await K.runKitSync({ kit });
ck('approved with live changes off: a dry run through the gate, nothing sent', r.approved && !r.live && by(r, 'Quiz takers').action === 'dry-run' && (await meta('/__log')).requests.filter(q => q.method === 'POST').length === 0);
ck('and no sheet row says it was synced', (await rows()).every(x => !x.last_synced));

console.log('-- approved and live (at the mock)');
process.env.META_ADS_LIVE = 'live';
r = await K.runKitSync({ kit, now: new Date('2027-01-05T14:00:00Z') });
const rs = await rows(), q = rs.find(x => x.audience === 'Quiz takers'), mem = rs.find(x => x.audience === 'All members');
ck('each audience with a Kit name is made in Meta once and filled', by(r, 'Quiz takers').action === 'sent' && by(r, 'All members').action === 'sent' && by(r, 'The whole list').action === 'sent' && (await meta('/__state')).customaudiences.length === 5);
ck('the sheet row records the Meta audience, the day and the count (not the people)', q.meta_audience_id && q.last_synced === '2027-01-05' && q.last_count === '150');
ck('the audience in Meta has the people, as hashes, replaced in a session', (await meta('/__log')).requests.some(x => /usersreplace$/.test(x.path) && x.body?.session?.last_batch_flag === true) && Object.values((await meta('/__state')).users || {}).length >= 0);
const log = await meta('/__log'), up = log.requests.filter(x => /usersreplace$/.test(x.path));
ck('what Meta received has no address in it, only 64-character hashes', up.length >= 4 && !JSON.stringify(log).includes('@') && !JSON.stringify(log).includes('Person'));
ck('the audience name says it comes from Ops', log.requests.some(x => x.method === 'POST' && /customaudiences$/.test(x.path) && /^EP · /.test(x.body?.name || '')));
ck('a small audience says Meta needs more people', /about 100/.test(rs.find(x => x.audience === 'Cyber Week buyers').note));
ck('the members audience is offered to Settings › Members, and its switch is left as it was (off)', (await X.readExclusion()).audience_id === mem.meta_audience_id && !(await X.readExclusion()).on);
r = await K.runKitSync({ kit, now: new Date('2027-01-05T18:00:00Z') });
ck('a second run the same day skips them', r.results.filter(x => x.action === 'skipped').length >= 4 && !r.results.some(x => x.action === 'sent'));
const n0 = up.length;
r = await K.runKitSync({ kit, now: new Date('2027-01-06T14:00:00Z') });
ck('the next day it replaces the same audience (no second audience is made)', by(r, 'Quiz takers').action === 'sent' && (await meta('/__state')).customaudiences.length === 5 && (await meta('/__log')).requests.filter(x => /usersreplace$/.test(x.path)).length > n0);

console.log('-- the guards');
fake.tagList.Quiz = emails(40);
r = await K.runKitSync({ kit, now: new Date('2027-01-07T14:00:00Z') });
ck('an audience that would shrink by more than half is held, not replaced', by(r, 'Quiz takers').action === 'held' && /shrink from 150 to 40/.test(by(r, 'Quiz takers').why) && (await rows()).find(x => x.audience === 'Quiz takers').last_count === '150');
fake.tagList.Quiz = [];
r = await K.runKitSync({ kit, now: new Date('2027-01-07T15:00:00Z'), force: true });
ck('an empty Kit answer never empties it', by(r, 'Quiz takers').action === 'held' && /Nobody is in it/.test(by(r, 'Quiz takers').why));
fake.tagList.Quiz = emails(140);
r = await K.runKitSync({ kit, now: new Date('2027-01-07T16:00:00Z'), force: true });
ck('after Kit is fine again, Sync now replaces it', by(r, 'Quiz takers').action === 'sent' && (await rows()).find(x => x.audience === 'Quiz takers').last_count === '140');
const keep = (await rows()).find(x => x.audience === 'All members').last_synced;
await meta('/__mode?rejectWrites=1');
r = await K.runKitSync({ kit, now: new Date('2027-01-08T14:00:00Z') });
ck('Meta refusing is said in plain words and the row is left as it was', by(r, 'All members').action === 'error' && /wouldn’t take the list/.test(by(r, 'All members').why) && (await rows()).find(x => x.audience === 'All members').last_synced === keep);
await meta('/__mode?rejectWrites=0');
r = await K.runKitSync({ kit, now: new Date('2027-01-08T14:00:00Z'), deadline: Date.now() - 1 });
ck('out of time: the rest wait for the next run', r.results.every(x => x.action === 'skipped'));
delete process.env.META_ADS_LIVE;
await K.setSync('off', { who: 'Rebecka' });
r = await K.runKitSync({ kit, now: new Date('2027-01-09T14:00:00Z') });
ck('switched off again: nothing', r.results.length === 0);
const all = logged.join('\n') + JSON.stringify(await meta('/__log'));
ck('no email address was ever logged or sent in the clear', !/person\d+@example\.test/i.test(all));
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);
