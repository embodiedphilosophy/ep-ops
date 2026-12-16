// Teacher onboarding reminders, the pure part (lib/ops/onboardreminders.js): who gets which email on which day, never a backlog, the
// staff email at 7 days late, a dry run by default. Nothing is sent. node --import ./scripts/ce-test/register.mjs scripts/ops-test/onboardreminders.mjs
import { dueToday, emailFor, STAGES, onboardLive, runOnboardReminders } from '../../lib/ops/onboardreminders.js';
import { stepsOf, ONBOARD } from '../../lib/ops/onboarding.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const invite = { id: 'F1', name: 'Maya Lindqvist', email: 'maya@example.com', status: 'signed', offering: 'series:toolkit' };
const team = [{ name: 'Floss Harry', email: 'floss@example.com' }, { name: 'Jacob Kyle', email: 'jacob@example.com', director: true }];
const mk = today => ({ people: [{ invite, series: 'toolkit', title: 'The Toolkit', steps: stepsOf({ invite, checks: [{ key: 'title', ready: false }], mods: [], launch: '2027-03-15', saved: { title: '2027-01-11' }, today }) }], team, today });
const on = (day) => dueToday(mk(day));
t('four stages: -3, 0, +3, +7', STAGES.map(s => s[1]).join() === '-3,0,3,7');
t('3 days before: only Maya', on('2027-01-08').items.filter(i => i.step.key === 'title').map(i => `${i.stage}:${i.to}`).join() === 'before:maya@example.com');
t('due day: Maya', on('2027-01-11').items.filter(i => i.step.key === 'title').map(i => i.stage).join() === 'due');
const late3 = on('2027-01-14').items.find(i => i.step.key === 'title');
t('3 days late: Maya, a copy to Floss', late3?.stage === 'late3' && late3.to[0] === 'maya@example.com' && late3.copy.join() === 'floss@example.com', late3);
const late7 = on('2027-01-18').items.find(i => i.step.key === 'title');
t('7 days late: Floss and Jake, not Maya', late7?.to.join() === 'floss@example.com,jacob@example.com', late7?.to);
t('no backlog: a day that is none of the four sends nothing for that step', !on('2027-01-12').items.some(i => i.step.key === 'title'));
t('a done step sends nothing', !dueToday({ ...mk('2027-01-11'), people: [{ ...mk('2027-01-11').people[0], steps: mk('2027-01-11').people[0].steps.map(s => ({ ...s, kind: 'done' })) }] }).items.length);
t('Gusto and Readings (not tracked) and the mood board (soon) never send', !ONBOARD.filter(s => s.untracked || s.soon).some(s => [-3, 0, 3, 7].some(o => on(new Date(Date.parse(`${stepsOf({ invite, checks: [], mods: [], launch: '2027-03-15', today: '2027-01-01' }).find(x => x.key === s.key).due}T12:00:00Z`) + o * 864e5).toISOString().slice(0, 10)).items.some(i => i.step.key === s.key))));
const m3 = emailFor(late3, 'https://ops.example.com');
t('the 3-days-late email says what the board says', m3.subject === 'Your course page is waiting on one thing' && /Hi Maya/.test(m3.html) && /about 20 minutes/.test(m3.html) && /Finish this step/.test(m3.html), m3.subject);
const m7 = emailFor(late7, 'https://ops.example.com');
t('the staff email names the teacher and links to the thread', /Maya Lindqvist is a week late/.test(m7.subject) && /view=invitations&amp;e=maya%40example.com|view=invitations&e=maya%40example.com/.test(m7.html));
delete process.env.TEACHER_ONBOARD_REMINDERS;
t('off by default', onboardLive() === false);
const readiness = [{ key: 'toolkit', program: 'toolkit', title: 'The Toolkit', checks: [{ key: 'title', ready: false }], events: [{ date: '2027-04-12', sched_id: 'E1', launch_date: '2027-03-15' }] }];
const dry = await runOnboardReminders({ today: '2027-01-11', base: 'https://x', readiness, invites: [invite], team, entryOf: async () => ({ onboard_due: { title: '2027-01-11' } }) });
t('a dry run lists what would go and sends nothing', dry.live === false && dry.sent.length === 0 && dry.due.some(d => /Title, summary/.test(d)), dry);
process.exitCode = bad ? 1 : 0;
