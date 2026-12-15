// Course spaces stay out of Circle's sidebar (members find them in My Course Library, /c/library). Offline: Circle is a stand-in
// fetch that records what Ops sends. Checks the fields of "Set up course in Circle" (createSpace) and "Push to Circle"
// (openCourseSpace): hidden from the sidebar at birth, and still hidden from it once opened to members.
// Run: node --import ./scripts/ce-test/register.mjs scripts/ops-test/circle-sidebar.mjs
import assert from 'assert/strict';
process.env.CIRCLE_API_TOKEN = 'test-token'; process.env.CIRCLE_API_BASE = 'https://circle.example.test/api/admin/v2';
const sent = [];
globalThis.fetch = async (url, init = {}) => {
  sent.push({ url: String(url), method: init.method, body: init.body ? JSON.parse(init.body) : null });
  return new Response(JSON.stringify({ space: { id: 77 } }), { status: 200, headers: { 'content-type': 'application/json' } });
};
const C = await import('../../lib/circle.js');

const made = await C.createSpace({ name: 'Ancient Greek Wisdom', space_type: 'course' });
assert.equal(made.id, 77);
const a = sent.at(-1);
assert.equal(a.method, 'POST'); assert.match(a.url, /\/spaces$/);
assert.equal(a.body.hide_from_sidebar, true, 'a new course space is kept out of the sidebar');
assert.equal(a.body.is_private, true); assert.equal(a.body.is_hidden, true, 'and starts unpublished');
assert.equal(a.body.name, 'Ancient Greek Wisdom');
console.log('PASS  set-up: the new space is out of the sidebar, private and unpublished');

await C.openCourseSpace(77);
const b = sent.at(-1);
assert.equal(b.method, 'PUT'); assert.match(b.url, /\/spaces\/77$/);
assert.deepEqual(b.body, { is_hidden: false, hide_from_sidebar: true }, 'publishing opens it and keeps it out of the sidebar, changing nothing else');
console.log('PASS  push: opened to its members, still out of the sidebar, nothing else touched');

// the field Ops passes can't switch it back on by accident
await C.createSpace({ name: 'Live', space_type: 'event', hide_from_sidebar: false });
assert.equal(sent.at(-1).body.hide_from_sidebar, false, 'a caller that asks for the sidebar on purpose still can');
console.log('PASS  a caller can still ask for the sidebar on purpose');
console.log('all passed');
