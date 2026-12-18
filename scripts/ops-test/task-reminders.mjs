// Series with an end date (lib/ops/repeat.js) and task reminder emails (lib/ops/taskreminders.js), no network:
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/task-reminders.mjs
import { datesBetween, nextDue, repeatOf, withRepeat, seriesTag, MAX_IN_SERIES } from '../../lib/ops/repeat.js';
import { taskRemindersFor, remindOf, remindTag, plainNote, taskReminderEmail } from '../../lib/ops/taskreminders.js';
import { visibleTo } from '../../lib/ops/tasks.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };

t('weekly Jan to Mar', datesBetween('2027-01-06', 'weekly', '2027-01-27'), ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27']);
t('end date between weeks', datesBetween('2027-01-06', 'weekly', '2027-01-25'), ['2027-01-06', '2027-01-13', '2027-01-20']);
t('end same as first', datesBetween('2027-01-06', 'weekly', '2027-01-06'), ['2027-01-06']);
t('end before first', datesBetween('2027-01-06', 'weekly', '2027-01-01'), []);
t('fortnightly', datesBetween('2027-01-06', 'fortnightly', '2027-02-03'), ['2027-01-06', '2027-01-20', '2027-02-03']);
t('too many is max+1', datesBetween('2027-01-01', 'daily', '2030-01-01').length, MAX_IN_SERIES + 1);
t('nextDue stops at until', nextDue('2027-01-27', 'weekly', '2027-01-27', '2027-01-30'), '');
t('nextDue before until', nextDue('2027-01-20', 'weekly', '2027-01-20', '2027-01-30'), '2027-01-27');
const d = withRepeat('Readings', 'weekly', 'abc123', '2027-03-31');
t('until read back', repeatOf(d), { how: 'weekly', series: 'abc123', until: '2027-03-31' });
t('old tags still read', repeatOf('[repeat:weekly:abc123]'), { how: 'weekly', series: 'abc123' });
t('series tag finds both', [d, '[repeat:weekly:abc123]'].every(x => x.includes(seriesTag('weekly', 'abc123'))), true);

const desc = `Upload the readings\n\nEvent: Kālī, 2027-01-27\n[ep:E101:upload:tova-olsson]\n${remindTag('Tova@Example.com')}\n[repeat:weekly:abc123:2027-03-31]`;
t('remind tag', remindOf(desc), 'tova@example.com');
t('note without tags', plainNote(desc), 'Upload the readings\n\nEvent: Kālī, 2027-01-27');
const tasks = [
  { id: 'a', name: 'Readings', due: '2027-01-27', completed: false, labels: ['Tova Olsson'], description: desc },
  { id: 'b', name: 'Readings', due: '2027-01-26', completed: false, labels: ['Tova Olsson'], description: desc },
  { id: 'c', name: 'Readings', due: '2027-01-26', completed: true, labels: ['Tova Olsson'], description: desc },
  { id: 'd', name: 'No email', due: '2027-01-26', completed: false, labels: ['Floss Harry'], description: 'x' },
];
t('day before and on the day, open only', taskRemindersFor(tasks, '2027-01-26').map(r => [r.task.id, r.when]), [['a', 'tomorrow'], ['b', 'today']]);
const m = taskReminderEmail({ task: tasks[0], when: 'tomorrow', name: 'Tova Olsson', base: 'https://ops.example' });
t('email subject', m.subject, 'Due tomorrow: Readings');
t('email shows no tags', /\[remind:|\[repeat:|\[ep:/.test(m.html), false);
t('teacher signed in under another name sees it', visibleTo({ name: 'Tova', email: 'tova@example.com', roles: ['Teacher'] }, tasks).length, 3);
t('someone else does not', visibleTo({ name: 'Lisa Gray', email: 'lisa@example.com', roles: [] }, tasks).length, 0);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
