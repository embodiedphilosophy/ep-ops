// Study pods, staff side: who still needs adding to (or taking out of) a pod's Circle chat. Same database as the website's pods.
// Run: npm i --no-save @electric-sql/pglite && node --import ./scripts/ce-test/register.mjs scripts/member-test/pods-chat.mjs
import assert from 'assert/strict';
import { PGlite } from '@electric-sql/pglite';

delete process.env.DATABASE_URL; delete process.env.POSTGRES_URL;
const db = new PGlite();
const S = await import('../../lib/pods/store.js');
const W = await import('../../lib/ops/podswaiting.js');
S._setSql((strings, ...vals) => db.sql(strings, ...vals).then(r => r.rows));

// A running pod of four, as the website makes it
await S.apply({ uid: 'u1', email: 'lead@x.com', name: 'Colleen' }, 'I would like to lead a pod.');
await S.decideLeader('u1', true, 'Jacob');
const id = await S.createPod({ uid: 'u1', email: 'lead@x.com', name: 'Colleen' }, { topic: 'Householder Hearts', description: 'Weekly sharing.' });
for (const n of [2, 3, 4]) await S.join({ uid: 'u' + n, email: `s${n}@x.com`, name: 'Student' + n }, id);
let w = await W.podsWaiting();
assert.equal(w.needChat.length, 1, 'begun, no chat yet'); assert.equal(w.chatChanges.length, 0);

// Staff paste the chat link: the four are in it
await S.setChatUrl(id, 'https://ss.embodiedphilosophy.com/c/chat-hh');
w = await W.podsWaiting(); assert.equal(w.needChat.length, 0); assert.equal(w.chatChanges.length, 0);

// One joins later, one is added by the leader (website), one leaves while in the chat (website writes pod_chat_leavers)
await S.join({ uid: 'u5', email: 's5@x.com', name: 'Student5' }, id);
await db.sql`INSERT INTO pod_members (pod_id, uid, email, name, added_by) VALUES (${Number(id)}, 'added:s6@x.com', 's6@x.com', 'Asha', 'Colleen')`;
await db.sql`DELETE FROM pod_members WHERE pod_id = ${Number(id)} AND uid = 'u3'`;
await db.sql`INSERT INTO pod_chat_leavers (pod_id, email, name) VALUES (${Number(id)}, 's3@x.com', 'Student3')`;
w = await W.podsWaiting();
assert.deepEqual(w.chatChanges, [{ id, topic: 'Householder Hearts', add: 2, remove: 1 }]);
const { pods, membersBy } = await S.listPods({ all: true });
assert.deepEqual(membersBy[id].filter(m => !m.inChat).map(m => m.name), ['Student5', 'Asha']);
assert.equal(pods[0].closed, false);

// Staff press Done
await S.markChatDone(id);
w = await W.podsWaiting(); assert.equal(w.chatChanges.length, 0);
assert.equal((await S.chatLeavers()).length, 0);
console.log('pods chat: ok');
