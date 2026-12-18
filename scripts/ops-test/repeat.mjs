// The repeating-task rules (lib/ops/repeat.js): node scripts/ops-test/repeat.mjs
import { nextDue, repeatOf, withRepeat } from '../../lib/ops/repeat.js';
let bad = 0;
const t = (name, got, want) => { const ok = got === want; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${got}, want ${want}`}`); };
t('weekly, on time', nextDue('2026-12-21', 'weekly', '2026-12-21'), '2026-12-28');
t('weekly, done early', nextDue('2026-12-21', 'weekly', '2026-12-18'), '2026-12-28');
t('weekly, three weeks late: no backlog', nextDue('2026-11-30', 'weekly', '2026-12-18'), '2026-12-21');
t('daily', nextDue('2026-12-18', 'daily', '2026-12-18'), '2026-12-19');
t('weekdays skip the weekend', nextDue('2026-12-18', 'weekdays', '2026-12-18'), '2026-12-21');
t('fortnightly', nextDue('2026-12-18', 'fortnightly', '2026-12-18'), '2027-01-01');
t('monthly keeps the day', nextDue('2026-12-15', 'monthly', '2026-12-15'), '2027-01-15');
t('monthly on the 31st, short month', nextDue('2027-01-31', 'monthly', '2027-01-31'), '2027-02-28');
t('after a short month it stays on that day', nextDue('2027-02-28', 'monthly', '2027-02-28'), '2027-03-28');
t('unknown repeat', nextDue('2026-12-18', 'yearly', '2026-12-18'), '');
const d = withRepeat('Links here', 'weekly', 'abc123');
t('tag read back', JSON.stringify(repeatOf(d)), JSON.stringify({ how: 'weekly', series: 'abc123' }));
t('no tag', repeatOf('plain'), null);
t('no repeat adds nothing', withRepeat('x', '', 's'), 'x');
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
