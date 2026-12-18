// Where a task came from (lib/ops/taskorigin.js), no network: node --import ./scripts/ce-test/register.mjs scripts/ops-test/task-origin.mjs
import { originOf, originLabel } from '../../lib/ops/taskorigin.js';
let bad = 0;
const t = (name, got, want) => { const g = JSON.stringify(got), w = JSON.stringify(want), ok = g === w; if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${name}${ok ? '' : `: got ${g}, want ${w}`}`); };
const byId = { k1: { id: 'k1', date: '2027-02-03', track: 'SS', series: 'kali' }, m1: { id: 'm1', date: '2027-01-04', track: 'MM' } };
const bySeries = { kali: byId.k1 };
const names = { SS: 'Sādhana School session', MM: 'Meditation Mondays', 'K-SS': 'Seasonal Sādhana' };
const ctx = { byId, bySeries, assign: { 'series:kali': 'K-SS' }, addedSteps: new Set(['K-SS|plan-the-season']), nameOf: k => names[k] || k };
const o = (t0) => originOf({ createdBy: '', description: '', ...t0 }, ctx);
t('a track workflow task', o({ description: '[ep:m1:upload-replay:jacob]' }), { type: 'workflow', kind: 'MM', kindName: 'Meditation Mondays' });
t('a task from an added kind’s step', o({ description: '[ep:k1:plan-the-season:jacob]' }), { type: 'workflow', kind: 'K-SS', kindName: 'Seasonal Sādhana' });
t('in an added kind, from a track step it still follows', o({ description: '[ep:k1:upload-readings:mary]' }), { type: 'workflow', kind: 'SS', kindName: 'Sādhana School session' });
t('a launch step', o({ description: '[ep:L004:promo-1:jacob]' }).type, 'launch');
t('from Motion', o({ createdBy: 'Motion import' }).type, 'motion');
t('another part of Ops', o({ createdBy: 'Errors & Fixes (feedback sheet)' }), { type: 'app', by: 'Errors & Fixes' });
t('added by someone, for a session', o({ createdBy: 'Floss Harry', description: '[ep:k1:send-readings:floss-harry]' }), { type: 'hand', by: 'Floss Harry', kind: 'K-SS', whole: false, event: 'k1', eventDate: '2027-02-03' });
t('added by someone, for a whole program', o({ createdBy: 'Jacob Kyle', description: '[prog:kali]' }), { type: 'hand', by: 'Jacob Kyle', kind: 'K-SS', whole: true, event: 'k1', eventDate: '2027-02-03' });
t('added by someone, loose', o({ createdBy: 'Jacob Kyle' }), { type: 'hand', by: 'Jacob Kyle' });
t('labels', [{ type: 'workflow', kindName: 'Meditation Mondays' }, { type: 'hand', by: 'Floss Harry' }, { type: 'app', by: 'YouTube pipeline' }, { type: 'launch' }].map(originLabel),
  ['from the Meditation Mondays workflow', 'added by Floss', 'made by YouTube pipeline', 'from a launch run-up']);
console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
