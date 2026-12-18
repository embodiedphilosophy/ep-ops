// Repeating tasks in the task store (lib/ops/taskdb.js) on PGlite: ticking one off makes the next, only once; undo takes it back;
// a retired one doesn't repeat; stopping removes the tag. Deleting: a hand-added task goes, one made from a workflow is closed. No network.
// DATABASE_URL=pglite node --import ./scripts/ce-test/register.mjs --import ./scripts/ops-test/stubs/neon-hook.mjs scripts/ops-test/repeat-tasks.mjs
import { createTask, completeTask, reopenTask, listTasks, retireTask, updateTask, deleteTask } from '../../lib/ops/taskdb.js';
import { withRepeat, nextDue } from '../../lib/ops/repeat.js';
import { todayET } from '../../lib/events.js';
let bad = 0;
const t = (name, ok, info = '') => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : ' ' + JSON.stringify(info)}`); };
const today = todayET();
const open = async name => (await listTasks({ fresh: true })).filter(x => !x.completed && x.name === name);

const a = await createTask({ name: 'Check the Kit reminders', due: today, labels: ['Floss Harry'], description: withRepeat('Every Friday', 'weekly', 'abc123'), createdBy: 'Jacob' });
t('a repeating task reads as weekly', (await listTasks({ fresh: true })).find(x => x.id === a.id)?.repeat === 'weekly');
await completeTask(a.id);
let o = await open('Check the Kit reminders');
t('ticking it off makes the next one', o.length === 1 && o[0].due === nextDue(today, 'weekly', today), o);
t('the next keeps owner, note and series', o[0]?.labels.includes('Floss Harry') && o[0]?.description.includes('[repeat:weekly:abc123]') && o[0]?.description.includes('Every Friday'), o[0]);
await completeTask(a.id);
t('ticking it off twice makes no second one', (await open('Check the Kit reminders')).length === 1);
await reopenTask(a.id);
o = await open('Check the Kit reminders');
t('undo takes the next one back', o.length === 1 && o[0].id === a.id, o);
await completeTask(a.id);
o = await open('Check the Kit reminders');
t('ticking it off again makes it again', o.length === 1 && o[0].id !== a.id);

const late = await createTask({ name: 'Late weekly', due: '2026-11-02', labels: ['Irene'], description: withRepeat('', 'weekly', 'late01') + ' [blocked:Jacob Kyle]' });
await completeTask(late.id);
o = await open('Late weekly');
t('a late one jumps to the next date after today, without the old block', o.length === 1 && o[0].due > today && o[0].due <= nextDue(today, 'weekly', today) && !o[0].blockedOn, o);

const r = await createTask({ name: 'Retired weekly', due: today, labels: ['Irene'], description: withRepeat('', 'weekly', 'ret001') });
await retireTask(r.id, r.name);
t('a retired (superseded) task does not repeat', (await open('Retired weekly')).length === 0 && (await open('Retired weekly (superseded)')).length === 0);

const s = await createTask({ name: 'Stopped weekly', due: today, labels: ['Irene'], description: withRepeat('note', 'weekly', 'stp001') });
await updateTask(s.id, { description: 'note' });
await completeTask(s.id);
t('once stopped, ticking it off makes nothing', (await open('Stopped weekly')).length === 0);

const p = await createTask({ name: 'Plain task', due: today, labels: ['Irene'], description: 'no tag' });
await completeTask(p.id);
t('a plain task is untouched', (await open('Plain task')).length === 0 && (await listTasks({ fresh: true })).find(x => x.id === p.id)?.repeat === '');
const h = await createTask({ name: 'Hand task', due: today, labels: ['Irene'], description: withRepeat('x', 'weekly', 'del001') });
await deleteTask(h.id);
t('a hand-added task is deleted (and its series ends)', !(await listTasks({ fresh: true })).some(x => x.name === 'Hand task'));
const w = await createTask({ name: 'Workflow task', due: today, labels: ['Irene'], description: 'Event: X\n[ep:E001:workflow-task:irene]' });
const wr = await deleteTask(w.id);
const wt = (await listTasks({ fresh: true })).find(x => x.id === w.id);
t('a workflow task is closed, not deleted, so it is not made again', wr.retired && wt?.completed && / \(superseded\)$/.test(wt.name), wt);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
