// "+ Meeting" repeating meetings (lib/ops/teamcal.js), pure: the check and the rule Google gets. No network.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/meeting-repeats.mjs
import assert from 'node:assert/strict';
import { checkMeeting, repeatRule, nthOf } from '../../lib/ops/teamcal.js';

let fails = 0;
const ok = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '\n', e.message); } };
const base = { title: 'Team check-in', date: '2027-01-07', start: '10:00', end: '11:00', guests: ['someone@example.com'] };   // a Thursday

ok('a one-off has no repeat rule', () => {
  const { meeting } = checkMeeting(base);
  assert.equal(meeting.repeat, ''); assert.equal(repeatRule(meeting), undefined);
});
ok('every week', () => assert.deepEqual(repeatRule(checkMeeting({ ...base, repeat: 'weekly' }).meeting), ['RRULE:FREQ=WEEKLY']));
ok('every 2 weeks', () => assert.deepEqual(repeatRule(checkMeeting({ ...base, repeat: 'fortnightly' }).meeting), ['RRULE:FREQ=WEEKLY;INTERVAL=2']));
ok('every month on the same weekday: 7 Jan 2027 is the first Thursday', () => assert.deepEqual(repeatRule(checkMeeting({ ...base, repeat: 'monthly' }).meeting), ['RRULE:FREQ=MONTHLY;BYDAY=1TH']));
ok('the 3rd Saturday', () => assert.deepEqual(repeatRule({ date: '2027-01-16', repeat: 'monthly' }), ['RRULE:FREQ=MONTHLY;BYDAY=3SA']));
ok('a 5th weekday becomes the last one, which every month has', () => { assert.equal(nthOf('2027-01-29'), -1); assert.deepEqual(repeatRule({ date: '2027-01-29', repeat: 'monthly' }), ['RRULE:FREQ=MONTHLY;BYDAY=-1FR']); });
ok('every weekday', () => assert.deepEqual(repeatRule(checkMeeting({ ...base, repeat: 'weekdays' }).meeting), ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR']));
ok('an end date includes that whole day in New York (UNTIL is the early hours of the next day, UTC)', () =>
  assert.deepEqual(repeatRule(checkMeeting({ ...base, repeat: 'weekly', until: '2027-03-25' }).meeting), ['RRULE:FREQ=WEEKLY;UNTIL=20270326T045959Z']));
ok('an end date before the first meeting is refused', () => assert.match(checkMeeting({ ...base, repeat: 'weekly', until: '2027-01-01' }).error, /can’t be before/));
ok('an end date with no repeat is dropped', () => assert.equal(checkMeeting({ ...base, until: '2027-03-25' }).meeting.until, ''));
ok('an unknown repeat is a one-off', () => assert.equal(checkMeeting({ ...base, repeat: 'hourly' }).meeting.repeat, ''));
ok('every weekday must start on a weekday', () => assert.match(checkMeeting({ ...base, date: '2027-01-09', repeat: 'weekdays' }).error, /weekday/));

console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
