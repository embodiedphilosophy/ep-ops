// "Delete all like it" (lib/ops/tasklike.js), no network: node --import ./scripts/ce-test/register.mjs scripts/ops-test/task-like.mjs
import { likeTasks, stepOf, findStep, bareName } from '../../lib/ops/tasklike.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const task = (id, name, due, description = '', extra = {}) => ({ id, name, due, description, completed: false, createdBy: '', ...extra });
const all = [
  task('a', 'Upload replay to Vimeo — Meditation Mondays (2027-01-04)', '2027-01-05', '[ep:2027-01-04-mm:upload-replay-to-vimeo:jacob]'),
  task('b', 'Upload replay to Vimeo — Meditation Mondays (2027-01-11)', '2027-01-12', '[ep:2027-01-11-mm:upload-replay-to-vimeo:jacob]'),
  task('c', 'Upload replay to Vimeo — Meditation Mondays (2026-12-28)', '2026-12-29', '[ep:2026-12-28-mm:upload-replay-to-vimeo:jacob]', { completed: true }),
  task('d', 'Upload replay to Vimeo (superseded)', '2027-01-19', ''),
  task('e', 'Send readings — Kālī (2027-01-27)', '2027-01-27', 'x\n[repeat:weekly:abc123:2027-03-31]', { createdBy: 'Jacob Kyle' }),
  task('f', 'Send readings — Kālī (2027-01-27)', '2027-02-03', 'x\n[repeat:weekly:abc123:2027-03-31]', { createdBy: 'Jacob Kyle' }),
  task('g', 'Send readings — Kālī (2027-01-27)', '2027-02-03', 'x\n[repeat:weekly:zzz999]', { createdBy: 'Jacob Kyle' }),
  task('h', '[Marketing] Mid-launch email', '2027-01-16', ''),
];
t('bare name', bareName('[Marketing] Upload replay — Meditation Mondays (2027-01-04) (superseded)'), 'Upload replay');
const cal = { '2027-01-04-mm': { track: 'MM' }, '2027-01-11-mm': { track: 'MM' }, '2026-12-28-mm': { track: 'MM' }, '2027-01-06-ss': { track: 'SS' } };
const other = task('x', 'Upload replay to Vimeo — Sādhana School (2027-01-06)', '2027-01-07', '[ep:2027-01-06-ss:upload-replay-to-vimeo:jacob]');
t('a workflow task: the same step on its kind’s open sessions only', likeTasks(all[0], [...all, other], cal).tasks.map(x => x.id), ['a', 'b']);
t('by step', likeTasks(all[0], all, cal).by, 'step');
t('a hand-made task: by name', likeTasks({ ...all[7], createdBy: 'Floss Harry' }, all, cal).by, 'name');
t('a repeating task: only its own series', likeTasks(all[4], all).tasks.map(x => x.id), ['e', 'f']);
t('a role in the name is ignored', likeTasks(all[7], all).tasks.map(x => x.id), ['h']);
const byId = { '2027-01-04-mm': { track: 'MM' } };
t('step of a workflow task', stepOf(all[0], byId), { track: 'MM', slug: 'upload-replay-to-vimeo' });
t('no step for a hand-made task', stepOf({ ...all[0], createdBy: 'Floss Harry' }, byId), null);
const steps = [{ row: 9, active: true, track: 'MM', task: 'Upload replay to Vimeo' }, { row: 10, active: true, track: 'SS', task: 'Upload replay to Vimeo' }];
t('finds its step', findStep(stepOf(all[0], byId), steps)?.row, 9);
t('not a switched-off one', findStep(stepOf(all[0], byId), [{ ...steps[0], active: false }]), null);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
