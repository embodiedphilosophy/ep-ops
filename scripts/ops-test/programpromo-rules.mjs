// Program Design › Promotion, the pure part (lib/ops/programpromo.js). No network. node --import ./scripts/ce-test/register.mjs scripts/ops-test/programpromo-rules.mjs
import { promoOf } from '../../lib/ops/programpromo.js';
const ok = (c, m, d = '') => { console.log(c ? 'PASS' : 'FAIL', m, c ? '' : d); if (!c) process.exitCode = 1; };
const events = [{ sid: 'E053', title: 'The Scattered Mind', date: '2027-01-12', kindId: 'c-monthly-lecture' }, { sid: 'E062', title: 'The Attention Economy', date: '2027-02-02', kindId: 'c-lecture' },
  { sid: 'E300', title: 'Astrology', date: '2027-03-01', kindId: 'c-learning-pathway' }, { sid: 'E301', title: 'Undated', date: '' }];
const plan = [{ id: 'EM017', event_id: 'E062', planned_date: '2027-01-26', subject: 'Who is harvesting your attention?', status: 'Draft', kit_id: '1' },
  { id: 'EM019', event_id: '', planned_date: '2027-01-07', subject: 'Wisdom School has a new home', status: 'Draft', step: 'Wisdom School 2027 · Past students return' },
  { id: 'EM099', event_id: 'E900', planned_date: '2027-01-01', subject: 'Someone else', status: 'Draft' },
  { id: 'EM098', event_id: 'E053', planned_date: '2027-01-02', subject: 'Dropped', status: 'Not needed' }, { id: 'EM097', step: 'wisdom school 2027 · x', subject: 'No date', status: 'Idea' }];
const ads = [{ kind: 'wisdom', ends: '2027-01-12', status: 'built', campaign: 'Wisdom School: Jan 12 lecture' }, { kind: 'retarget', starts: '2027-01-13', status: 'planned', campaign: 'Wisdom School: Jan 12 drop-in retargeting' }];
const p = promoOf({ title: 'Wisdom School 2027', events, plan, ads });
ok(p.emails.map(e => e.id).join() === 'EM019,EM017,EM097', 'its emails: by event or by section, in date order, undated last; others and Not needed left out', p.emails.map(e => e.id).join());
ok(p.campaigns.length === 2 && p.campaigns[0].main.starts === '2026-12-29' && p.campaigns[0].retarget.ends === '2027-01-19', 'two lectures with dates: 14 days before, 7 days after; no pathway, no undated');
ok(p.campaigns[0].main.status === 'built' && p.campaigns[0].retarget.status === 'planned' && p.campaigns[1].main.status === '', 'what the Ads Schedule holds for each');
