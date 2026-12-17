// A program's launch dates from its start date (lib/ops/launchdates.js). No network. node --import ./scripts/ce-test/register.mjs scripts/ops-test/launchdates-rules.mjs
import { launchesOf, datesChanges } from '../../lib/ops/launchdates.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const l = launchesOf({ start_date: '2027-01-12' });
ok(l.newsletter === '2026-11-12' && l.ads === '2026-12-22' && l.latestAds === '2026-12-29', 'newsletter 2 months before, ads and emails 3 weeks before, at the latest 2 weeks', JSON.stringify(l));
ok(launchesOf({ start_date: '2027-03-31' }).newsletter === '2027-01-31' && launchesOf({ start_date: '2027-04-30' }).newsletter === '2027-02-28', 'months of different lengths');
ok(launchesOf({ start_date: '2027-01-12', launch_ads: '2026-12-15' }).ads === '2026-12-15', 'a launch date moved by hand is kept');
ok(datesChanges({ start_date: '2027-01-12', launch_ads: '2026-12-30' }).error, 'ads and emails later than 2 weeks before are refused');
ok(!datesChanges({ start_date: '2027-01-12', launch_ads: '2026-12-29' }).error, 'exactly 2 weeks before is fine');
const d = datesChanges({ start_date: '2027-01-12', launch_newsletter: '2026-11-12', launch_ads: '2026-12-22' });
ok(d.launch_newsletter === '' && d.launch_ads === '' && d.launch_date === '2026-12-22', 'the defaults are stored as blank (they follow the start date), and the launch is when ads and emails begin', JSON.stringify(d));
ok(datesChanges({ launch_ads: '2026-12-01' }).error, 'no launch date without a start date');
ok(datesChanges({ start_date: '2027-01-12', launch_newsletter: '2027-01-20' }).error, 'the newsletter can’t start after the program');
ok(datesChanges({}).launch_date === '', 'everything can be cleared');
