// Which sync-made tasks the daily job closes (lib/ops/tasks.js orphans): an event cancelled (also straight on the sheet), a template removed
// (e.g. the dropped 'Upload replay to Vimeo' rows); never a hand-added task or a live one. No network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/task-orphans.mjs
import { orphans, tagOf } from '../../lib/ops/tasks.js';
const tpls = [{ track: 'LAUNCH', task: 'Cart open: launch email and social', assign_to: 'Marketing' }, { track: 'MM', task: 'Promo post', assign_to: 'Marketing' }];
const cal = [{ id: '2027-01-06-launch', track: 'LAUNCH', status: 'Cancelled', teachers: '' }, { id: '2027-01-04-mm', track: 'MM', status: 'Not started', teachers: 'X' }];
const t = (id, ev, task, extra = {}) => ({ id, completed: false, createdBy: '', description: tagOf(ev, task, 'Marketing'), ...extra });
const tasks = [
  t('a', '2027-01-06-launch', 'Cart open: launch email and social'),              // cancelled event → close
  t('b', '2027-01-04-mm', 'Promo post'),                                            // live, template there → keep
  t('c', '2027-01-04-mm', 'Upload replay to Vimeo and add the Video ID to the calendar'), // template gone → close
  t('d', '2027-01-06-launch', 'Cart open: launch email and social', { createdBy: 'Jacob Kyle' }), // hand-added → never
  t('e', 'gone-event', 'Promo post'),                                               // event not on the calendar (moved) → keep
];
const got = orphans(tasks, cal, tpls).map(x => x.id).join(',');
console.log(got === 'a,c' ? 'all passed' : `FAIL closed ${got}, want a,c`); if (got !== 'a,c') process.exit(1);
