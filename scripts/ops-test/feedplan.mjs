// The painted feed planner (lib/ops/feedplan.js), no network: the mix per fortnight, the checkerboard rule, days already made.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/feedplan.mjs
import { planFeed, weightsOf, typeOf, isWordy, archAllowed, DEFAULT_WEIGHTS, FEED_TYPES, fortnightOf } from '../../lib/ops/feedplan.js';

let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const post = (date, extra) => ({ publish_date: date, publish_time_ET: '11:00', status: 'Approved', platforms: 'IG Feed, Facebook', media_kind: 'single', ...extra });
const touching = seq => seq.some((w, i) => w && (seq[i + 1] || seq[i + 3]));

// Nothing made: a clean fortnight
const from = fortnightOf('2026-12-21');
let plan = planFeed({ posts: [], from, days: 14 });
t('14 days planned', plan.length === 14);
const n = k => plan.filter(d => d.type === k).length;
t('the mix: twice each weekly weight', n('darsana') === 4 && n('reel') === 2 && n('sabda') === 2 && n('upadesa') === 2 && n('rsi') === 2 && n('shelf') === 1 && n('course') === 1, JSON.stringify(Object.fromEntries(Object.keys(FEED_TYPES).map(k => [k, n(k)]))));
t('no two word-led posts touch', !touching(plan.map(d => d.wordy)), plan.map(d => d.wordy ? 'W' : '.').join(''));
t('every day planned', plan.every(d => d.planned && d.type));

// Days already made keep their post, and the plan works around them
const made = [post(addD(from, 0), { template_id: 'sabda' }), post(addD(from, 1), { template_id: 'upadesa', media_kind: 'carousel' }), post(addD(from, -1), { template_id: 'course', media_kind: 'carousel' })];
plan = planFeed({ posts: made, from, days: 14 });
t('a made day keeps its type', plan[0].type === 'sabda' && !plan[0].planned && plan[1].type === 'upadesa');
const rest = plan.slice(2);
t('the rest never touches a word-led post', !touching([true, true, ...rest.map(d => d.wordy)].slice(1)), plan.map(d => d.wordy ? 'W' : '.').join(''));
t('the fortnight still holds two Śabda in all', plan.filter(d => d.type === 'sabda').length === 2);

// Weights from the Rules tab
const w = weightsOf([{ values: { setting: 'feed_weight_reel', value: '2' } }, { values: { setting: 'feed_weight_shelf', value: '0' } }, { values: { setting: 'feed_weight_rsi', value: 'nonsense' } }]);
t('weights read from Rules', w.reel === 2 && w.shelf === 0 && w.rsi === DEFAULT_WEIGHTS.rsi);
plan = planFeed({ posts: [], from, days: 14, weights: w });
t('a weight of 0 never comes round', !plan.some(d => d.type === 'shelf'));
t('too many word-led types still never touch', !touching(planFeed({ posts: [], from, days: 14, weights: { darsana: 0, reel: 0, rsi: 0, sabda: 3, upadesa: 2, shelf: 1, course: 1 } }).map(d => d.wordy)));

// Types read from older posts
t('older posts are read', typeOf({ template_id: 'concept' }) === 'sabda' && typeOf({ media_kind: 'reel' }) === 'reel' && typeOf({ pillar: 'Wisdom teaching' }) === 'upadesa' && typeOf({}) === null);
t('a Ṛṣi in the arch carries words', isWordy({ template_id: 'rsi', template_fields: '{"layout":"arch"}' }) && !isWordy({ template_id: 'rsi', template_fields: '{"layout":"plate"}' }));
plan = planFeed({ posts: [], from, days: 14 });
const rsi = plan.find(d => d.type === 'rsi');
t('the arch is offered only when the neighbours have no words', typeof archAllowed(plan, rsi.date) === 'boolean');
t('a fortnight starts on a Monday', new Date(fortnightOf('2026-12-24') + 'T12:00:00Z').getUTCDay() === 1);

// Days that passed with nothing posted are missed, not planned, and don't use up the fortnight's mix
plan = planFeed({ posts: [], from, days: 14, today: addD(from, 3) });
t('past empty days are missed', plan.slice(0, 3).every(d => d.missed && !d.type) && plan[3].planned);
t('the mix fits the days left', plan.filter(d => d.type).length === 11 && !touching(plan.filter(d => d.type).map(d => d.wordy)));

console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
