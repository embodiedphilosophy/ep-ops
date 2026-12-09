// Ads › Settings › Morning rules (lib/ops/adsrulesby.js) in node, on an in-process Postgres (PGlite). `source env.sh` first. Nothing real is contacted (no Meta call is made:
// the campaign rows are given to reconcile()).
//   - starts as Make, with nothing saved
//   - Make / Nobody: every running sales and lead campaign is covered in Recommend only, and both rule steps are Recommend only, reaching adopted campaigns
//   - Ops needs a confirmation; then the campaigns are On and both steps On
//   - "leave alone" takes a campaign out (Not adopted) and back; traffic campaigns, campaigns built in Ops and paused ones are never adopted by it
//   - a campaign's own rule numbers set before are kept; history and the action rows are written; setting it again changes nothing
process.removeAllListeners('warning');
let bad = 0; const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
process.env.ADS_TEST_DB = 'pglite';
const R = await import('../../lib/ops/adsrulesby.js'), AS = await import('../../lib/ops/adsadoptstore.js'), AU = await import('../../lib/ops/adsautonomy.js'), S = await import('../../lib/ops/adsstore.js');
await S.ensureAdsTables();

const row = (id, name, o = {}) => ({ id, name, objective: 'OUTCOME_SALES', status: 'active', made_in_ops: false, ...o });
const rows = [row('MC1', 'Winter course'), row('MC2', 'Quiz leads', { objective: 'OUTCOME_LEADS' }), row('MC3', 'Blog traffic', { objective: 'OUTCOME_TRAFFIC' }),
  row('MC4', 'Built here', { made_in_ops: true }), row('MC5', 'Old test', { status: 'paused' })];
const modes = async () => Object.fromEntries(Object.entries((await AS.readAdoption()).campaigns).map(([k, v]) => [k, v.mode]));
const steps = async () => { const a = await AU.readAutonomy(); return AU.RULE_STEP_IDS.map(id => `${a.steps[id].state}/${a.steps[id].scope}`).join(' '); };

let r = await R.readRulesBy();
ck('nothing saved: Make', r.by === 'make' && !r.set);
ck('wanted (pure): running sales and leads only', JSON.stringify(R.wanted(rows, { by: 'ops', left_alone: [] })) === JSON.stringify({ MC1: 'on', MC2: 'on' }));

let w0 = await R.reconcile({ rows });
ck('before anyone chooses, nothing is taken over', w0.waiting === true && Object.keys(await modes()).length === 0);
await R.setRulesBy({ by: 'make', who: 'Jacob Kyle' }).catch(() => {});   // choosing Make on the page
await R.reconcile({ rows });
let m = await modes();
ck('Make: running sales and lead campaigns are written down only', m.MC1 === 'recommend' && m.MC2 === 'recommend', JSON.stringify(m));
ck('traffic, built in Ops and paused are not adopted', !m.MC3 && !m.MC4 && !m.MC5, JSON.stringify(m));
ck('Make: both rule steps Recommend only, reaching adopted campaigns', (await steps()) === 'recommend/all_campaigns recommend/all_campaigns', await steps());

// a director set their own numbers for one campaign before: kept
const a0 = await AS.readAdoption(); a0.campaigns.MC1.rule = { ...a0.campaigns.MC1.rule, off_threshold: 1.1 }; await AS.writeAdoption(a0, 'test');

let threw = '';
try { await R.setRulesBy({ by: 'ops', who: 'Jacob Kyle' }); } catch (e) { threw = e.message; }
ck('Ops without a confirmation is refused', /confirmation/.test(threw) && (await R.readRulesBy()).by === 'make');
// setRulesBy reads the campaigns itself (accountView) – give reconcile the rows by doing it in two steps here
const orig = R.reconcile;
let out = await R.setRulesBy({ by: 'ops', who: 'Jacob Kyle', confirm: true }).catch(e => ({ error: e.message }));
await R.reconcile({ rows });
m = await modes();
ck('Ops: saved, with who', (await R.readRulesBy()).by === 'ops' && (await R.readRulesBy()).by_who === 'Jacob Kyle', JSON.stringify(out).slice(0, 200));
ck('Ops: the campaigns are On', m.MC1 === 'on' && m.MC2 === 'on', JSON.stringify(m));
ck('Ops: both steps On', (await steps()) === 'on/all_campaigns on/all_campaigns', await steps());
ck('a campaign’s own numbers were kept', (await AS.readAdoption()).campaigns.MC1.rule.off_threshold === 1.1);

const la = await R.setLeftAlone({ id: 'MC2', alone: true, who: 'Jacob Kyle' }).catch(e => ({ error: e.message })); if (la.error) console.log('   (setLeftAlone said:', la.error, ')');
await R.reconcile({ rows });
m = await modes();
ck('leave alone: Not adopted', m.MC2 === 'none' && (await R.readRulesBy()).left_alone.includes('MC2'), JSON.stringify(m));
await R.setLeftAlone({ id: 'MC2', alone: false, who: 'Jacob Kyle' }).catch(() => {});
await R.reconcile({ rows });
ck('and back', (await modes()).MC2 === 'on');
let bad1 = ''; try { await R.setLeftAlone({ id: '../x', alone: true, who: 'J' }); } catch (e) { bad1 = e.message; }
ck('a campaign id that isn’t one is refused', /isn’t a campaign/.test(bad1));

await R.setRulesBy({ by: 'nobody', who: 'Jacob Kyle' }).catch(() => {});
await R.reconcile({ rows });
m = await modes();
ck('Nobody: written down only, steps Recommend only', m.MC1 === 'recommend' && m.MC2 === 'recommend' && (await steps()) === 'recommend/all_campaigns recommend/all_campaigns', `${JSON.stringify(m)} ${await steps()}`);
const again = await R.reconcile({ rows });
ck('reconciling again changes nothing', again.changed.length === 0 && again.steps.changed.length === 0, JSON.stringify(again));
const hist = (await R.readRulesBy()).history;
ck('the history says who changed it and from what', hist.length >= 2 && hist[0].to === 'nobody' && hist[0].from === 'ops' && hist[0].by === 'Jacob Kyle');
const acts = await S.listRows('actions', { campaign_id: 'account' }, { limit: 100 });
ck('each choice and each change of coverage is in the action history', acts.some(a => a.kind === 'rules_by') && acts.some(a => a.kind === 'adopt_mode'));

console.log(bad ? `ads morning rules setting: ${bad} FAILED` : 'ads morning rules setting: all checks passed');
process.exit(bad ? 1 : 0);
