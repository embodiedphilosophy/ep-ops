// "Let the month forecast shape the morning rules", in node on PGlite (`source scripts/ops-test/env.sh` first). Nothing real is contacted: decideCampaign is pure, the setting lives in the in-process Postgres.
// The designed ad sets (a 72-hour window, raise line 1.5×, turn-off line 0.8×, raise 20%):  a1 returns 1.8×  a2 returns 2.3×  a3 returns 0.5× (and has spent plenty).
//   setting OFF            : a1 raised, a2 raised, a3 turned off (exactly what the rules always did)
//   ON, month short        : a1 HELD (1.8 is under the 2.0 line) with the reason "month is short of covering its costs"; a2 still raised (2.3 >= 2.0); a3 still turned off
//   ON, month not short    : unchanged from OFF (posture normal or push)
//   ON, forecast unavailable: unchanged from OFF, and the digest says so
//   a cost-per-lead campaign in a short month: no raise at all (no return to judge by); turn-offs unchanged
import { decideCampaign } from '../../lib/ops/adsrules.js';
import { getForecastRules, saveForecastRules, shapeOf, shapeNote, SHORT_REASON, MIN_RETURN } from '../../lib/ops/forecastrules.js';
import { addDays, nyDate } from '../../lib/ops/adssync.js';
process.removeAllListeners('warning');
for (const k of ['DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
if (process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };

const now = new Date('2026-11-18T13:30:00Z'), today = nyDate(now), day = k => addDays(today, -k);
const camp = { id: 'c1', goal: 'Purchase', budget_mode: 'per_adset' };
const set = (id, pos, name) => ({ id, position: pos, status: 'on', meta_adset_id: `m${id}`, audience_name: `Interests · ${name}`, daily_budget_cents: 2000, budget_ceiling_cents: 0, campaign_id: 'c1' });
const adsets = [set('a1', 1, 'Yoga'), set('a2', 2, 'Meditation'), set('a3', 3, 'Philosophy')];
const rowsFor = (id, spend, revenue) => [1, 2, 3].map(k => ({ date: day(k), adset_id: id, ad_id: '', spend_cents: spend, revenue_cents: revenue, purchases: 2, leads: 0 }));
const rows = [...rowsFor('a1', 10000, 18000), ...rowsFor('a2', 10000, 23000), ...rowsFor('a3', 10000, 5000)];
const rule = { metric: 'roas', raise_threshold: 1.5, off_threshold: 0.8, raise_pct: 20, raise_every_hours: 48, ceiling_cents: 0, off_min_spend_cents: 1000, pause_weakest_after_days: 0 };
const lifetime = adsets.map(a => ({ adset_id: a.id, spend_cents: 90000 }));
const real = { readable: true, attributable: true, factor: 1, roas: 1.8, spend_cents: 30000, count: 6, cents: 54000 };
const run = (shape, o = {}) => decideCampaign({ campaign: camp, adsets, ads: [], rule, rows, lifetime, actions: [], now, live: false, real, shape, ...o });
const kinds = ds => ds.map(d => `${d.adset_id}:${d.kind}`).join(' ');

const off = run(null);
ck('setting OFF: a1 raised, a2 raised, a3 turned off', kinds(off) === 'a1:raise_budget a2:raise_budget a3:turn_off', kinds(off));
const on = shapeOf({ on: true, min_return: 2 }, { state: 'protect', band: 'short', reasons: ['x'] });
const prot = run(on);
ck('ON and the month is short: a1 is HELD, a2 (2.3×) still raised, a3 still turned off', kinds(prot) === 'a1:hold a2:raise_budget a3:turn_off', kinds(prot));
const h = prot.find(d => d.adset_id === 'a1');
ck('the held decision says why, in plain words, with the numbers and the setting', h.detail.includes(SHORT_REASON) && /1\.8×/.test(h.detail) && /2×/.test(h.detail) && /Let the month forecast shape the morning rules/.test(h.detail), h.detail);
ck('a held decision changes nothing: its budget stays 2000 -> 2000', h.before.daily_budget_cents === 2000 && h.after.daily_budget_cents === 2000);
ck('the raised one and the turn-off are the same decisions as before (same detail text)', prot.find(d => d.adset_id === 'a2').detail === off.find(d => d.adset_id === 'a2').detail && prot.find(d => d.adset_id === 'a3').detail === off.find(d => d.adset_id === 'a3').detail);
ck('turn-offs are unchanged and reversible exactly as before', prot.find(d => d.adset_id === 'a3').reverse_to?.status === 'on' && JSON.stringify(prot.find(d => d.adset_id === 'a3').after) === JSON.stringify(off.find(d => d.adset_id === 'a3').after));
for (const state of ['normal', 'push']) ck(`ON and posture ${state}: nothing is held back`, kinds(run(shapeOf({ on: true, min_return: 2 }, { state, band: 'on_track', reasons: [] }))) === kinds(off));
ck('ON but the forecast could not be worked out: nothing is held back, and the note says so', kinds(run(shapeOf({ on: true, min_return: 2 }, null))) === kinds(off) && /could not be worked out/.test(shapeNote(shapeOf({ on: true, min_return: 2 }, null))));
ck('the line is editable: at 1.7 a1 (1.8×) is raised again', kinds(run(shapeOf({ on: true, min_return: 1.7 }, { state: 'protect', reasons: [] }))) === 'a1:raise_budget a2:raise_budget a3:turn_off');
const lead = run(on, { rule: { ...rule, metric: 'cpl', raise_threshold: 5, off_threshold: 9 }, rows: [1, 2, 3].flatMap(k => adsets.map(a => ({ date: day(k), adset_id: a.id, ad_id: '', spend_cents: 10000, revenue_cents: 0, purchases: 0, leads: 40 }))), real: null });
ck('a cost-per-lead campaign in a short month raises nothing (there is no return to judge by)', lead.every(d => d.kind !== 'raise_budget') && lead.some(d => d.kind === 'hold' && d.detail.includes(SHORT_REASON)), kinds(lead));
ck('the digest note is plain and only appears when it mattered', /short of covering its costs.*at least 2×/.test(shapeNote(on)) && shapeNote(null) === '' && shapeNote(shapeOf({ on: true, min_return: 2 }, { state: 'normal', reasons: [] })) === '');
ck('the starting line is a conservative 2.0', MIN_RETURN === 2.0);

// ---- the setting: default OFF, switched by a director, logged, validated
const logged = [];
const log = async (...a) => logged.push(a);
ck('default: OFF with a 2.0 line', JSON.stringify(await getForecastRules()) === JSON.stringify({ on: false, min_return: 2 }));
ck('shapeOf(OFF) is null, whatever the posture', shapeOf(await getForecastRules(), { state: 'protect', reasons: [] }) === null);
let r = await saveForecastRules({ on: true }, 'Jacob Kyle', log);
ck('switched ON: saved, and one Change Log line with who, the label, from and to', r.on === true && r.changed.join() === 'on' && logged.length === 1 && logged[0][0] === 'Jacob Kyle' && /Let the month forecast/.test(logged[0][3]) && logged[0][4] === 'off' && logged[0][5] === 'on', JSON.stringify(logged));
ck('read back: ON', (await getForecastRules()).on === true);
r = await saveForecastRules({ on: true }, 'Jacob Kyle', log);
ck('saving the same thing again changes and logs nothing', r.changed.length === 0 && logged.length === 1);
r = await saveForecastRules({ on: true, min_return: 2.5 }, 'Jacob Kyle', log);
ck('the line changed to 2.5 is saved and logged', (await getForecastRules()).min_return === 2.5 && logged.length === 2 && logged[1][5] === '2.5×');
let err = ''; try { await saveForecastRules({ min_return: 0.2 }, 'x', log); } catch (e) { err = e.message; }
ck('a silly line (0.2) is refused in plain words', /from 1 to 20/.test(err) && (await getForecastRules()).min_return === 2.5);
await saveForecastRules({ on: false }, 'Jacob Kyle', log);
ck('switched OFF again: the rules are back to what they were', shapeOf(await getForecastRules(), { state: 'protect', reasons: [] }) === null && logged.length === 3);
console.log(`forecast-rules: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
