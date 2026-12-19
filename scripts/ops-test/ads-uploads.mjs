// Ad creative (lib/ops/adsuploads.js) on PGlite, no network: what may be added (only files in our own storage), editing, used / set aside /
// back to new, picking one in a draft marks it used, who may remove it, and that looking makes no table.
//   node --import ./scripts/ce-test/register.mjs scripts/ops-test/ads-uploads.mjs
import assert from 'node:assert/strict';
process.env.ADS_TEST_DB = 'pglite';
delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.ADS_TEST_BLOB;
const U = await import('../../lib/ops/adsuploads.js');
const S = await import('../../lib/ops/adsstore.js');

let fails = 0;
const ok = async (name, f) => { try { await f(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n', e.message); } };
const BLOB = 'https://abc123.public.blob.vercel-storage.com/ads-creative/kali-cover-x7Yq.jpg';
const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const jake = { name: 'Jacob Kyle', director: true }, matt = { name: 'Matt Bramble' }, rebecka = { name: 'Rebecka' };

await ok('looking before anyone uploads makes no table', async () => {
  assert.deepEqual(await U.peekUploads(), []);
  assert.equal(await S.adsTablesExist(), false);
});

await ok('where files may be kept', () => {
  assert.equal(U.storage(), 'none');
  assert.equal(U.okUrl(BLOB), true);
  assert.equal(U.okUrl('https://abc.public.blob.vercel-storage.com/teachers/x.jpg'), false);   // another folder of the store
  assert.equal(U.okUrl('https://example.com/ads-creative/x.jpg'), false);
  assert.equal(U.okUrl(PNG), false);   // inline only in tests
  process.env.ADS_TEST_BLOB = 'inline';
  assert.equal(U.storage(), 'inline'); assert.equal(U.okUrl(PNG), true);
  process.env.BLOB_READ_WRITE_TOKEN = 'x'; assert.equal(U.storage(), 'blob'); delete process.env.BLOB_READ_WRITE_TOKEN;
  assert.equal(U.kindOfType('video/quicktime'), 'video'); assert.equal(U.kindOfType('application/pdf'), '');
});

let pic, vid;
await ok('add a picture and a video', async () => {
  pic = await U.addUpload({ name: 'Kali cover', kind: 'image', url: BLOB, size_bytes: 812345, width: 2400, height: 3000, for_campaign: 'PWYC 2: Embodied Anatomy', note: 'Cold audiences' }, jake.name);
  vid = await U.addUpload({ name: '', kind: 'video', url: BLOB.replace('.jpg', '.mp4'), width: 1080, height: 1920 }, jake.name);
  assert.equal(pic.status, 'new'); assert.equal(pic.uploaded_by, 'Jacob Kyle'); assert.equal(pic.for_campaign, 'PWYC 2: Embodied Anatomy');
  assert.equal(vid.name, 'Video');
  assert.equal((await U.listUploads()).length, 2);
  await assert.rejects(U.addUpload({ kind: 'pdf', url: BLOB }, 'x'), /picture .* or a video/);
  await assert.rejects(U.addUpload({ kind: 'image', url: 'https://example.com/a.jpg' }, 'x'), /didn’t arrive/);
});

await ok('edit, mark used, set aside, back to new', async () => {
  let x = await U.editUpload(pic.id, { note: '  Warm too  ', for_campaign: '' }, matt.name);
  assert.equal(x.note, 'Warm too'); assert.equal(x.for_campaign, '');
  x = await U.editUpload(pic.id, { status: 'used', used_in: 'Meditation Pass' }, matt.name);
  assert.equal(x.status, 'used'); assert.equal(x.used_in, 'Meditation Pass'); assert.equal(x.used_by, 'Matt Bramble'); assert.ok(x.used_at);
  x = await U.editUpload(pic.id, { status: 'new' }, matt.name);
  assert.equal(x.used_in, ''); assert.equal(x.used_at, null);
  x = await U.editUpload(vid.id, { status: 'set_aside' }, matt.name);
  assert.deepEqual(U.summary(await U.listUploads()), { new: 1, used: 0, set_aside: 1 });
  await assert.rejects(U.editUpload(pic.id, { status: 'gone' }, matt.name), /Unknown status/);
  await assert.rejects(U.editUpload('upl_nope', { note: 'x' }, matt.name), /isn’t here/);
});

await ok('choosing it in a draft marks it used in that campaign, once', async () => {
  await U.markUsed(pic.id, 'EP — PWYC — Embodied Anatomy', matt.name);
  let x = await S.getRow('uploads', pic.id);
  assert.equal(x.status, 'used'); assert.equal(x.used_in, 'EP — PWYC — Embodied Anatomy');
  await U.markUsed(pic.id, 'Another campaign', matt.name);   // already used: kept as it was
  x = await S.getRow('uploads', pic.id); assert.equal(x.used_in, 'EP — PWYC — Embodied Anatomy');
});

await ok('only the uploader or a director removes', async () => {
  const mine = await U.addUpload({ name: 'Matt’s test', kind: 'image', url: BLOB }, matt.name);
  await assert.rejects(U.removeUpload(pic.id, matt), /Only the person who uploaded it/);
  await assert.rejects(U.removeUpload(mine.id, rebecka), /Only the person/);
  assert.equal((await U.removeUpload(mine.id, matt)).id, mine.id);
  assert.equal((await U.removeUpload(pic.id, jake)).id, pic.id);
  assert.equal(await U.removeUpload('upl_nope', jake), null);
  assert.equal((await U.listUploads()).length, 1);
});

await ok('categories and courses: needed to upload, old uploads sorted from their campaign, new ones added', async () => {
  await assert.rejects(U.addUpload({ kind: 'image', url: BLOB }, 'x', { needSort: true }), /Choose a category/);
  await assert.rejects(U.addUpload({ kind: 'image', url: 'https://example.com/a.jpg', category: 'Lead Campaign', course: 'Practice Report' }, 'x', { needSort: true }), /didn’t arrive/);
  const x = await U.addUpload({ name: 'EA 1', kind: 'image', url: BLOB, category: 'Pay What You Can', course: 'Embodied Anatomy' }, jake.name, { needSort: true });
  assert.equal(x.category, 'Pay What You Can'); assert.equal(x.course, 'Embodied Anatomy');
  assert.deepEqual(U.sortOf({ for_campaign: 'PWYC 2: Embodied Anatomy' }), { category: 'Pay What You Can', course: 'Embodied Anatomy' });
  assert.deepEqual(U.sortOf({ for_campaign: 'PWYC 5: Subtle Body Anatomy (Tias Little)' }), { category: 'Pay What You Can', course: 'Subtle Body Anatomy' });
  assert.deepEqual(U.sortOf({ for_campaign: 'Meditation Resolution (MR27)' }), { category: 'Special Event', course: 'Meditation Resolution' });
  assert.deepEqual(U.sortOf({ for_campaign: '' }), { category: '', course: '' });
  let s = await U.readSorting([]);
  assert.deepEqual(s.map(c => c.nav), ['Pay What You Can', 'Lead Campaigns', 'Membership Programs', 'Flagship Launch', 'Special Events']);
  assert.deepEqual(s.find(c => c.name === 'Membership Drive').courses, []);
  await U.addSorting({ category: 'Retreats' }, jake.name);
  await U.addSorting({ category: 'retreats', course: 'Way of the Waves' }, jake.name);
  await U.addSorting({ category: 'Membership Drive', course: 'Meditation Pass' }, jake.name);
  await U.addSorting({ category: 'Membership Drive', course: 'meditation pass' }, jake.name);   // no doubles
  await assert.rejects(U.addSorting({ category: ' ' }, jake.name), /Give the category a name/);
  s = await U.readSorting([{ category: 'Lead Campaign', course: 'Practice Report' }]);
  assert.deepEqual(s.find(c => c.name === 'Retreats').courses, ['Way of the Waves']);
  assert.deepEqual(s.find(c => c.name === 'Membership Drive').courses, ['Meditation Pass']);
  assert.deepEqual(s.find(c => c.name === 'Lead Campaign').courses, ['Practice Report']);
  const moved = await U.editUpload(x.id, { category: 'Retreats', course: 'Way of the Waves' }, matt.name);
  assert.equal(moved.category, 'Retreats');
});

if (fails) { console.log(`\n${fails} failed`); process.exit(1); }
console.log('\nall passed');
