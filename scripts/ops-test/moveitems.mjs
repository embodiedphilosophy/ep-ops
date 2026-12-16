// The pure part of moving calendar items (lib/ops/moveitems.js). node --import ./scripts/ce-test/register.mjs scripts/ops-test/moveitems.mjs
import { planMove, daysBetween, shift } from '../../lib/ops/moveitems.js';
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x)}`); if (!ok) bad++; };
const emails = [{ id: 'EM1', planned_date: '2027-03-01', status: 'Draft', subject: 'Promo #1' }, { id: 'EM2', planned_date: '2027-03-08', status: 'Scheduled', subject: 'Promo #2' }, { id: 'EM3', planned_date: '2027-03-15', status: 'Draft', subject: 'Last few places' }, { id: 'EM4', planned_date: '2027-03-20', status: 'Not needed' }];
const steps = [{ date: '2027-03-05', step: 'Announcement post', type: 'social' }, { date: '', step: 'No date', type: 'task' }];
t('days between two dates', daysBetween('2027-03-01', '2027-03-08') === 7 && daysBetween('2027-03-08', '2027-03-01') === -7);
t('a date shifted across a month end', shift('2027-02-27', 3) === '2027-03-02');
const one = planMove({ emails, steps, target: { kind: 'email', ref: 'EM1' }, date: '2027-03-04', mode: 'one' });
t('just this one moves only it', one.moves.length === 1 && one.moves[0].to === '2027-03-04' && one.delta === 3, one);
const all = planMove({ emails, steps, target: { kind: 'email', ref: 'EM1' }, date: '2027-03-08', mode: 'all' });
t('all moves everything dated by the same days', all.moves.map(m => `${m.kind}:${m.ref}:${m.to}`).join() === 'email:EM1:2027-03-08,email:EM3:2027-03-22,step:0:2027-03-12', all.moves);
t('a scheduled email stays, and is named', all.stay.length === 1 && /Promo #2/.test(all.stay[0].label) && /scheduled/.test(all.stay[0].why), all.stay);
t('not-needed emails and undated steps are ignored', all.related === 3, all.related);
t('a scheduled email cannot be the one moved', /scheduled in Kit/.test(planMove({ emails, steps, target: { kind: 'email', ref: 'EM2' }, date: '2027-03-09' }).error || ''));
t('a step can be the one moved', planMove({ emails, steps, target: { kind: 'step', ref: 0 }, date: '2027-03-06', mode: 'one' }).moves[0].to === '2027-03-06');
t('a bad date is refused', !!planMove({ emails, steps, target: { kind: 'email', ref: 'EM1' }, date: 'soon' }).error);
t('the same date moves nothing', planMove({ emails, steps, target: { kind: 'email', ref: 'EM1' }, date: '2027-03-01', mode: 'all' }).moves.length === 0);
t('an item that is gone is refused', /isn’t in this plan/.test(planMove({ emails, steps, target: { kind: 'email', ref: 'EM9' }, date: '2027-03-09' }).error || ''));
process.exitCode = bad ? 1 : 0;
