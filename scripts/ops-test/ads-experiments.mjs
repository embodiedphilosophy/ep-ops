// Ads › Experiments, Findings and the Build 3 steps, in node. Part 1 needs nothing running (the rules are pure and every number below is worked out BY HAND). Part 2 (`source scripts/ops-test/env.sh` first)
// runs the engine against an in-process Postgres (PGlite): reads in each state of a step, the kill switch, the finding, a person's "Read it now", the start of an experiment, and launched suggestions.
//
// PART 1 (today is 2026-11-18; raise line 1.5; the widen window is the 14 full days to Nov 17)
//   c1 "Meditation Pass"  live, test structure, $400 / $1,000 / 12 purchases, Meta 2.5× real 2.0× -> adjusted 2.0×.  Audiences: A (in use), F Warm list Proven, G Tantra seekers Promising, B Yoga practitioners Promising, C Mindfulness readers Not tested.
//                         -> WIDEN, candidates F, G, B, C.  Proposal: audience test, original 2.0×, win line 2.0 × 1.2 = 2.4×.
//   c2 "Kali Winter"      live, Advantage+, $300 / $600 / 10 purchases, real 2.0× -> 2.0×.  -> WIDEN (candidates A, F, G, B, C, none usable).  Proposal: fresh words, 2.4× to win.
//   c5 "Cyber Week"       ended, $900 / $1,800 / 40 purchases, real 1.8× -> RELAUNCH (no proposal: only a widen card is an experiment).
// THE VERDICT (original 2.0×, win at 2.4×, read on 2026-12-01, needs $100 spent and 5 purchases)
//   before the read date -> too early.   $150 / $360 / 8 purchases, real sales agree (2.4×) -> win (2.4 is at the line).   $150 / $300 (2.0×), Meta only -> inconclusive (not worse, short of 2.4×).
//   $150 / $240 (1.6×) -> loss.   $150 / $450 (Meta 3.0×) with real sales saying 1.8× -> adjusted 3.0 × 1.8/3.0 = 1.8× -> loss ("real sales counted").
//   $60 spent -> too early until Dec 15 (14 days of grace), inconclusive from Dec 16.   $150 but 3 purchases -> same.   no original return -> inconclusive.
// A SUGGESTION READ (launched Nov 1, read Nov 15, raise line 1.5, turn-off line 1.2): 1.8× -> win; 1.0× -> loss; 1.3× -> inconclusive; $30 spent -> too early to Nov 29, inconclusive after.
// FINDINGS: a loss on Nov 1 holds the idea until Jan 30 2027 (90 days), a win is an evidence line (counts toward confidence).
import { buildQueue } from '../../lib/ops/adsqueuemath.js';
import { proposalFor, experimentVerdict, suggestionVerdict, makeFinding, suppressedKeys, findingLine, repeatsLoss, researchItems, LIFT_PCT, MIN_TEST_SPEND_CENTS } from '../../lib/ops/adsexperimentmath.js';
process.removeAllListeners('warning');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, extra); } };

const today = '2026-11-18', d = k => { const x = new Date(`${today}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10); };
const camp = (id, name, o = {}) => ({ id, name, status: 'live', goal: 'Purchase', structure: 'test', launch_id: `L-${id}`, program_id: '', daily_budget_cents: 6000, end_date: '', meta_settings: {}, ...o });
const campaigns = [camp('c1', 'Meditation Pass'), camp('c2', 'Kali Winter', { structure: 'advantage' }), camp('c5', 'Cyber Week', { status: 'ended', end_date: '2026-11-10', launch_id: 'LC' })];
const set = (id, cid, aud) => ({ id, campaign_id: cid, audience_id: aud, audience_name: `Set ${id}`, position: 1, status: 'on', meta_adset_id: `m-${id}`, daily_budget_cents: 3000, budget_ceiling_cents: 0 });
const adsets = [set('s1', 'c1', 'A'), set('s2', 'c2', 'Z')];
const rules = campaigns.map(c => ({ campaign_id: c.id, metric: 'roas', raise_threshold: 1.5, ceiling_cents: 0 }));
const part = (total, i) => (i < 2 ? Math.floor(total / 3) : total - 2 * Math.floor(total / 3));
const days = (cid, spend, rev, pur) => [1, 5, 9].map((k, i) => ({ campaign_id: cid, adset_id: 'x', ad_id: '', date: d(k), spend_cents: part(spend, i), revenue_cents: part(rev, i), purchases: part(pur, i) }));
const results = [...days('c1', 40000, 100000, 12), ...days('c2', 30000, 60000, 10)];
const att = (meta, real) => ({ attributable: true, meta_roas: meta, real_roas: real });
const real = { readable: true, campaigns: { c1: att(2.5, 2.0), c2: att(2, 2), c5: att(2, 1.8) } };
const aud = (id, name, standing) => ({ id, name, standing, tags: [], overlaps: [] });
const audiences = [aud('A', 'Interests · Yoga', 'Proven'), aud('F', 'Warm list', 'Proven'), aud('G', 'Tantra seekers', 'Promising'), aud('B', 'Yoga practitioners', 'Promising'), aud('C', 'Mindfulness readers', 'Not tested')];
const L = (id, name, dates, o = {}) => ({ id, name, dates, status: 'Planning', playbook_id: 'PB-enrol', event_id: '', ...o });
const launches = [L('L-c1', 'Meditation Pass', { open: '2026-10-01' }), L('L-c2', 'Kali Winter', { open: '2026-10-01' }), L('LC', 'Cyber Week', { open: '2026-09-01', close: '2026-09-30' })];
const life = { c5: { spend_cents: 90000, revenue_cents: 180000, purchases: 40 } };
const inp0 = { today, campaigns, adsets, rules, results, life, real, audiences, audienceResults: [{ audience_id: 'A', campaign_id: 'c1' }], launches, findings: null, creative: null, customers: null, retention: null, quiz: null, outside: [], states: {}, records: [], floor: null };
const ids = q => q.cards.map(c => c.id).sort().join();
const rec = (o = {}) => ({ id: 'f1', kind: 'experiment', title: 'Meditation Pass: untried audiences', why: 'why', text: 'The test returned 2.6× (real sales counted) on $150 and 8 purchases, against 2× for the original before the test. That is 30% more; the hypothesis was at least 20%.', numbers: [{ label: 'The test’s return (real sales counted)', value: 2.6, unit: 'ratio' }], verdict: 'win', date: '2026-11-10', approved_by: 'Rebecka Test', decided_by: 'Ops (automatic)', idea_keys: ['aud|meditation pass|F', 'aud|meditation pass|G', 'aud|meditation pass|B', 'aud|meditation pass|C'], terms: ['Meditation Pass', 'Warm list', 'Tantra seekers', 'Yoga practitioners', 'Mindfulness readers'], ...o });

console.log('-- proposals come only from a widen card');
{ const q = buildQueue(inp0), w1 = q.cards.find(c => c.id === 'widen:c1'), w2 = q.cards.find(c => c.id === 'widen:c2'), rl = q.cards.find(c => c.id === 'relaunch:c5');
  ck('the cards are the designed ones: widen c1, widen c2, relaunch c5', ids(q) === 'relaunch:c5,widen:c1,widen:c2', ids(q));
  const p1 = proposalFor(w1), p2 = proposalFor(w2);
  ck('c1: an audience test; the original returned 2× once real sales are counted; the win line is 2.4× (2 × 1.2)', p1.kind === 'audience' && p1.control.adjusted === 2 && p1.threshold === 2.4 && p1.lift_pct === LIFT_PCT && p1.id === 'exp:widen:c1');
  ck('its hypothesis is plain words with the exact numbers', p1.hypothesis === 'The untried audiences (Warm list, Tantra seekers and 2 more) will return at least 20% more than Meditation Pass does now (2×, so 2.4× or better), judged on real sales where they can be matched.', p1.hypothesis);
  ck('it asks for $100 spent and 5 purchases and a read 14 days after it starts', p1.min_spend_cents === 10000 && MIN_TEST_SPEND_CENTS === 10000 && p1.min_purchases === 5 && p1.window_days === 14);
  ck('c2 (Advantage+): the audiences are not tested, fresh words are', p2.kind === 'fresh_copy' && /A fresh draft of Kali Winter \(new words, the pictures that worked\)/.test(p2.hypothesis) && p2.threshold === 2.4);
  ck('a relaunch is not an experiment, and a card that is not open is not either', proposalFor(rl) === null && proposalFor({ ...w1, status: 'built' }) === null && proposalFor(null) === null);
  ck('the source says where the evidence came from: our own results here (nothing from What we’ve learned or the research)', p1.source === 'suggestions' && p1.evidence.length === 1 && /^\/ops\/ads\//.test(p1.evidence[0].href));
  const learned = { working: [{ kind: 'purchase', key: 'purchase|offer|meditation pass|ahead', reliability: 'enough', text: 'Ads about Meditation Pass returned 1.9×.', metrics: [{ label: 'Ads about Meditation Pass: return on ad spend', value: 1.9, unit: 'ratio' }] }] };
  const p3 = proposalFor(buildQueue({ ...inp0, findings: learned }).cards.find(c => c.id === 'widen:c1')), p4 = proposalFor(buildQueue({ ...inp0, outside: [{ status: 'New', kind: 'audience', headline: 'Try meditation audiences', why: 'Meditation readers follow yoga.', confidence: 'some support' }] }).cards.find(c => c.id === 'widen:c1'));
  ck('with What we’ve learned behind it, the source is “What we’ve learned”; with the outside research, “Outside research”', p3.source === 'learned' && p3.source_word === 'What we’ve learned' && p4.source === 'research' && p4.source_word === 'Outside research');
}

console.log('-- the verdict');
{ const exp = { lift_pct: 20, read_date: '2026-12-01', min_spend_cents: 10000, min_purchases: 5, control: { adjusted: 2 } };
  const v = (life, realCamp, day) => experimentVerdict(exp, life, realCamp, day);
  const L1 = (spend, rev, pur) => ({ spend_cents: spend, revenue_cents: rev, purchases: pur });
  ck('before the read date: too early, and it says when', v(L1(15000, 36000, 8), undefined, '2026-11-30').label === 'too_early' && /1 Dec 2026/.test(v(L1(15000, 36000, 8), undefined, '2026-11-30').text));
  const w = v(L1(15000, 36000, 8), att(2.4, 2.4), '2026-12-01');
  ck('$150 / $360 / 8 purchases, real sales agree: 2.4× is AT the line: a win, by 20%', w.label === 'win' && w.test.adjusted === 2.4 && w.basis === 'real' && /20% more/.test(w.text) && /real sales counted/.test(w.text), w.text);
  const i = v(L1(15000, 30000, 8), undefined, '2026-12-01');
  ck('2.0× on Meta’s number only: not worse than 2×, short of 2.4×: inconclusive, and it says Meta’s number only', i.label === 'inconclusive' && /Meta’s number only/.test(i.text) && /fell short/.test(i.text), i.text);
  const mo = v(L1(15000, 45000, 8), undefined, '2026-12-01');
  ck('3.0× on Meta’s number only, real sales not matched: NOT a win (Meta’s number alone is never enough): “could not tell”, and it says why', mo.label === 'inconclusive' && /could not be matched/.test(mo.text) && /never enough to call something a win/.test(mo.text), mo.text);
  ck('1.6×: a loss, in words', v(L1(15000, 24000, 8), undefined, '2026-12-01').label === 'loss' && /did worse than the original/.test(v(L1(15000, 24000, 8), undefined, '2026-12-01').text));
  const r = v(L1(15000, 45000, 8), att(3, 1.8), '2026-12-01');
  ck('Meta says 3.0× but real sales say 1.8×: it is judged at 3.0 × 1.8/3.0 = 1.8×, a loss', r.label === 'loss' && r.test.adjusted === 1.8 && r.test.meta === 3 && r.basis === 'real', JSON.stringify(r.test));
  ck('$60 spent: too early through Dec 15 (14 days of grace), inconclusive from Dec 16', v(L1(6000, 15000, 8), undefined, '2026-12-15').label === 'too_early' && v(L1(6000, 15000, 8), undefined, '2026-12-16').label === 'inconclusive' && /never reached \$100 spent/.test(v(L1(6000, 15000, 8), undefined, '2026-12-16').text));
  ck('enough spend but 3 purchases: the same wait, then inconclusive', v(L1(15000, 36000, 3), undefined, '2026-12-10').label === 'too_early' && v(L1(15000, 36000, 3), undefined, '2026-12-20').label === 'inconclusive');
  ck('nothing spent at all: too early, then inconclusive', v(null, undefined, '2026-12-05').label === 'too_early' && v(null, undefined, '2026-12-20').label === 'inconclusive');
  ck('no usable original return: inconclusive, not a made-up win', experimentVerdict({ ...exp, control: { adjusted: null } }, L1(15000, 36000, 8), undefined, '2026-12-01').label === 'inconclusive');
  const s = (life2, realCamp, day) => suggestionVerdict({ launched_day: '2026-11-01', today: day, life: life2, realCamp, line: 1.5, off: 1.2 });
  ck('a launched suggestion: not read before Nov 15', s(L1(8000, 14400, 9), undefined, '2026-11-14').label === 'too_early');
  ck('1.8× on $80 and 9 purchases with real sales matched: a win (beat the 1.5× line); on Meta’s number only it is “could not tell”', s(L1(8000, 14400, 9), att(1.8, 1.8), '2026-11-15').label === 'win' && s(L1(8000, 14400, 9), undefined, '2026-11-15').label === 'inconclusive');
  ck('1.0×: a loss (under the 1.2× turn-off line, on Meta’s number it can still be a loss); 1.3×: inconclusive (between the two lines)', s(L1(8000, 8000, 9), undefined, '2026-11-15').label === 'loss' && s(L1(8000, 10400, 9), undefined, '2026-11-15').label === 'inconclusive');
  ck('$30 spent: too early until Nov 29, inconclusive after', s(L1(3000, 6000, 3), undefined, '2026-11-29').label === 'too_early' && s(L1(3000, 6000, 3), undefined, '2026-11-30').label === 'inconclusive');
  const f = makeFinding({ id: 'exp_x', kind: 'experiment', title: 'T', why: 'W', verdict: w, today: '2026-12-01', approved_by: 'Rebecka Test', decided_by: 'Ops (automatic)', idea_keys: ['k'], terms: ['a'], campaign_id: 'c9', source_id: 'exp_x' });
  ck('a finding carries what was tried, why, the numbers, the verdict, the date and who approved', f.title === 'T' && f.why === 'W' && f.verdict === 'win' && f.date === '2026-12-01' && f.approved_by === 'Rebecka Test' && f.decided_by === 'Ops (automatic)' && f.numbers.some(n => n.unit === 'ratio' && n.value === 2.4) && f.numbers.some(n => n.label === 'Purchases' && n.value === 8) && f.numbers.some(n => n.label === 'Spent' && n.value === 150) && f.numbers.some(n => /original/.test(n.label) && n.value === 2));
}

console.log('-- findings in the queue: a win is evidence, a loss holds the idea back for 90 days');
{ const base = buildQueue(inp0).cards.find(c => c.id === 'widen:c1');
  const won = buildQueue({ ...inp0, records: [rec()] }).cards.find(c => c.id === 'widen:c1');
  ck('a confirmed win adds a counted line (“We tested this ourselves…”) linking to Findings, and raises the count by one', won.lines.some(l => l.key === 'tested' && l.counts && l.href === '/ops/ads?view=experiments' && /We tested this ourselves on 10 Nov 2026 and it worked/.test(l.text)) && won.confidence.count === base.confidence.count + 1, won.lines.map(l => l.key).join());
  ck('its numbers can be cited by the model like any other line’s', won.numbers.some(n => n.value === 2.6 && n.unit === 'ratio'));
  const lost = rec({ id: 'f2', verdict: 'loss', date: '2026-11-01', idea_keys: ['aud|meditation pass|F', 'aud|meditation pass|G'], text: 'It did worse.' }), q1 = buildQueue({ ...inp0, records: [lost] });
  ck('a loss on two audiences leaves them out of the card (B and C remain) and says why, with the day they are back (Jan 30 2027)', q1.cards.find(c => c.id === 'widen:c1').candidates.map(k => k.id).join('') === 'BC' && q1.held.length === 1 && /did not work/.test(q1.held[0].text) && /30 Jan 2027/.test(q1.held[0].text), JSON.stringify(q1.held));
  const all4 = rec({ id: 'f3', verdict: 'loss', date: '2026-11-01' }), q2 = buildQueue({ ...inp0, records: [all4] });
  ck('a loss on all four: the card is held back, not shown', !q2.cards.some(c => c.id === 'widen:c1') && q2.held.some(h => h.id === 'widen:c1'));
  ck('exactly 90 days later (Jan 30) it is still held; the next day it is back', suppressedKeys([all4], '2027-01-30').size === 4 && suppressedKeys([all4], '2027-01-31').size === 0 && buildQueue({ ...inp0, today: '2027-01-31', records: [all4] }).held.length === 0);
  ck('a loss older than 90 days holds nothing', buildQueue({ ...inp0, records: [rec({ verdict: 'loss', date: '2026-08-01' })] }).held.length === 0);
  ck('an inconclusive finding neither helps nor holds back', buildQueue({ ...inp0, records: [rec({ verdict: 'inconclusive' })] }).cards.find(c => c.id === 'widen:c1').lines.every(l => l.key !== 'tested') && buildQueue({ ...inp0, records: [rec({ verdict: 'inconclusive' })] }).held.length === 0);
  const fresh = rec({ id: 'f4', verdict: 'loss', date: '2026-11-01', idea_keys: ['fresh|kali'] });
  const qf = buildQueue({ ...inp0, records: [fresh] });
  ck('a loss for fresh words on Kali Winter (Advantage+) holds that card back; the audience card of c1 is not touched', !qf.cards.some(c => c.id === 'widen:c2') && qf.cards.some(c => c.id === 'widen:c1'), ids(qf));
  ck('a loss for running Cyber Week again holds the relaunch back', !buildQueue({ ...inp0, records: [rec({ verdict: 'loss', date: '2026-11-01', idea_keys: ['relaunch|cyber week'] })] }).cards.some(c => c.id === 'relaunch:c5'));
  ck('findingLine: the newest win about any of the keys, and none for a different idea', findingLine([rec()], ['aud|meditation pass|F'], today)?.key === 'tested' && findingLine([rec()], ['aud|other|F'], today) === null && findingLine([rec({ verdict: 'loss' })], ['aud|meditation pass|F'], today) === null);
  ck('the outside research may name our own tests as numbers; a repeat of a lost idea is spotted by the offer and an audience', researchItems([rec(), rec({ id: 'f2', verdict: 'loss', title: 'Another' })], today).length === 2 && repeatsLoss('Try Meditation Pass with a Warm list audience', [rec({ verdict: 'loss', date: '2026-11-01' })], today) && !repeatsLoss('Try Meditation Pass with a Cold list audience', [rec({ verdict: 'loss', date: '2026-11-01' })], today) && !repeatsLoss('Try Meditation Pass with a Warm list audience', [rec({ verdict: 'loss', date: '2026-01-01' })], today));
}

await lifecycle();
console.log(bad ? `\n${bad} FAILED` : '\nall ok'); process.exit(bad ? 1 : 0);


// ---------- PART 2: the engine, in PGlite
async function lifecycle() {
  if (process.env.ADS_TEST_DB !== 'pglite') { console.log('-- (part 2 skipped: run `source scripts/ops-test/env.sh` first)'); return; }
  for (const k of ['DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
  const S = await import('../../lib/ops/adsstore.js'), AU = await import('../../lib/ops/adsautonomy.js'), EX = await import('../../lib/ops/adsexperiments.js'), RC = await import('../../lib/ops/adsrecords.js'), AR = await import('../../lib/ops/adsautorun.js'), SY = await import('../../lib/ops/adssync.js'), AL = await import('../../lib/ops/alerts.js');
  const T = SY.nyDate(), at = k => new Date(`${SY.addDays(T, k)}T16:00:00Z`);   // noon in New York, k days from today
  const setSt = (step, state) => AU.setStepState({ step, state, who: 'Jacob Test', confirm: true });
  const logOf = async () => (await AL.readSettingValue('autonomy_log', { entries: [] })).entries;
  const resetLog = () => AL.writeSetting('autonomy_log', { entries: [] }, 'test');
  const groups = RC.readSettingGroups;
  const seedCampaign = async (name, spend, rev, pur, n = 1) => {
    const c = await S.createRow('campaigns', { name, goal: 'Purchase', structure: 'test', status: 'live', utm: { utm_campaign: name.toLowerCase().replace(/\W+/g, '-') } });
    const day = k => SY.addDays(T, -k);
    await S.upsertResults(Array.from({ length: n }, (_, i) => ({ date: day(i + 1), campaign_id: c.id, adset_id: `set_${c.id}`, ad_id: '', spend_cents: Math.round(spend / n), revenue_cents: Math.round(rev / n), purchases: Math.round(pur / n) })));
    return c;
  };
  const putExp = (id, o) => RC.putSetting(`experiment:${id}`, { offer: 'Meditation Pass', kind: 'audience', hypothesis: 'The untried audiences will return at least 20% more than Meditation Pass does now (2×, so 2.4× or better), judged on real sales where they can be matched.', lift_pct: 20, control: { adjusted: 2, campaign_name: 'Meditation Pass' },
    min_spend_cents: 10000, min_purchases: 5, window_days: 14, idea_keys: ['aud|meditation pass|F'], audiences: ['Warm list'], evidence: [], status: 'running', approved_by: 'Rebecka Test', started_at: new Date().toISOString(), ...o }, 'test');
  const putReal = campaigns => RC.putSetting('real_sales_state', { at: new Date().toISOString(), readable: true, campaigns }, 'test');
  const modes = async () => { const a = await AU.readAutonomy(); return Object.fromEntries(['auto_relaunch', 'experiment_reading', 'suggestion_reading'].map(s => [s, AU.modeOf(a, s)])); };
  const job = async (o = {}) => AR.runAutonomyBuild3({ now: o.now || at(0), preview: !!o.preview, ...o });   // 12:00 in New York: the build step does not look at this hour

  console.log('-- the steps in the registry');
  { const a = await AU.readAutonomy();
    ck('five steps now; the three new ones start as Recommend only and have no scope', AU.STEP_IDS.join() === 'pause_non_converters,scale_winners,auto_relaunch,experiment_reading,suggestion_reading' && ['auto_relaunch', 'experiment_reading', 'suggestion_reading'].every(s => a.steps[s].state === 'recommend'));
    ck('the morning rules know only their two steps', AU.RULE_STEP_IDS.join() === 'pause_non_converters,scale_winners');
    ck('limits: 2 drafts a week for the build step (and 30 an hour); none for the two read steps', AU.limitsOf(a, 'auto_relaunch').max_builds_week === 2 && AU.limitDefs('auto_relaunch').length === 2 && AU.limitDefs('experiment_reading').length === 0 && AU.limitDefs('suggestion_reading').length === 0);
    let r = ''; try { await AU.setScope({ step: 'auto_relaunch', scope: 'all_campaigns', who: 'x' }); } catch (e) { r = e.message; }
    ck('“where it acts” is refused for a step that never changes Meta', /no “where it acts” choice/.test(r)); }

  console.log('-- reading an experiment that is due: Off, Recommend only, On, kill switch, preview');
  await resetLog();
  const test1 = await seedCampaign('Exp test one', 15000, 36000, 8), test2 = await seedCampaign('Exp test two', 15000, 36000, 8), test3 = await seedCampaign('Exp test three', 15000, 24000, 8);
  await putReal({ [test1.id]: att(2.4, 2.4), [test2.id]: att(2.4, 2.4), [test3.id]: att(1.6, 1.6) });
  await putExp('exp_a1', { draft_id: test1.id, read_date: SY.addDays(T, -1) });
  await setSt('experiment_reading', 'off'); let j = await job();
  ck('Off: nothing is recorded and the experiment is untouched', j.reads.experiments.due === 0 && (await logOf()).length === 0 && (await groups()).experiments.find(e => e.id === 'exp_a1').status === 'running' && (await groups()).findings.length === 0);
  await setSt('experiment_reading', 'recommend'); j = await job();
  let es = await logOf();
  ck('Recommend only: a “would have” is recorded with the verdict and the numbers; the experiment is still running and no finding is written', j.reads.experiments.would === 1 && es.length === 1 && es[0].step === 'experiment_reading' && es[0].outcome === 'would' && es[0].kind === 'read' && /It worked/.test(es[0].reason) && /2\.4×/.test(es[0].reason) && (await groups()).experiments.find(e => e.id === 'exp_a1').status === 'running' && (await groups()).findings.length === 0, JSON.stringify(es));
  j = await job();
  ck('the same would-have is not written again this week', j.reads.experiments.would === 0 && (await logOf()).length === 1);
  j = await job({ preview: true });
  ck('preview: says what it would do, writes nothing', (await logOf()).length === 1 && (await groups()).findings.length === 0);
  await setSt('experiment_reading', 'on'); await AU.setKill({ on: true, who: 'Jacob Test' }); await resetLog(); j = await job();
  ck('On with “Pause all automatic changes”: acts as Recommend only, nothing is concluded', j.reads.experiments.concluded === 0 && (await logOf()).every(e => e.outcome === 'would') && (await groups()).experiments.find(e => e.id === 'exp_a1').status === 'running');
  await AU.setKill({ on: false, who: 'Jacob Test' }); await resetLog(); j = await job();
  let g = await groups(), fa = g.findings.find(f => f.id === 'exp_a1'), ea = g.experiments.find(e => e.id === 'exp_a1');
  ck('On: concluded by Ops; the experiment keeps the verdict, and a finding is written', j.reads.experiments.concluded === 1 && ea.status === 'concluded' && ea.verdict.label === 'win' && ea.concluded_by === 'Ops (automatic)' && !!fa, JSON.stringify(ea.verdict));
  ck('the finding: what was tried, why, numbers, verdict, date, who approved and who read it', fa.verdict === 'win' && fa.title === 'Meditation Pass: untried audiences' && /untried audiences will return/.test(fa.why) && fa.date === T && fa.approved_by === 'Rebecka Test' && fa.decided_by === 'Ops (automatic)' && fa.numbers.some(n => n.unit === 'ratio' && n.value === 2.4) && fa.numbers.some(n => n.label === 'Spent' && n.value === 150) && fa.numbers.some(n => n.label === 'Purchases' && n.value === 8), JSON.stringify(fa));
  ck('the decision is in the log as applied, and a concluded experiment is not read again', (await logOf()).filter(e => e.outcome === 'applied').length === 1 && (await job()).reads.experiments.due === 0);
  { const run = await AU.openRun({ now: at(0) }); run.record({ step: 'experiment_reading', kind: 'read', subject: { type: 'experiment', id: 'exp_zz', name: 'X', campaign_id: 'c' }, reason: 'X: It worked. Done.', basis: {}, outcome: 'applied' }); const res = await run.close();
    ck('the notice for the Ads people is a routine alert with a plain link to Experiments', res.alerts.length === 1 && res.alerts[0].level === 'routine' && res.alerts[0].link === '/ops/ads?view=experiments' && !/\+\d[\d ()-]{8,}/.test(JSON.stringify(res.alerts))); await resetLog(); }

  console.log('-- not due, too early, a loss, and a person pressing “Read it now”');
  await putExp('exp_b1', { draft_id: test2.id, read_date: SY.addDays(T, 6) });
  j = await job(); ck('before its read date nothing happens', j.reads.experiments.due === 0 && (await groups()).experiments.find(e => e.id === 'exp_b1').status === 'running');
  let early = ''; try { await EX.readNow('experiment', 'exp_b1', 'Jacob Test'); } catch (e) { early = e.message; }
  const r0 = await EX.readNow('experiment', 'exp_b1', 'Jacob Test');
  ck('a person pressing “Read it now” before the date gets “too early” and nothing is saved', !early && r0.done === false && r0.verdict.label === 'too_early' && (await groups()).findings.filter(f => f.id === 'exp_b1').length === 0);
  await putExp('exp_c1', { draft_id: test3.id, read_date: SY.addDays(T, -2) });
  await setSt('experiment_reading', 'off');
  const r1 = await EX.readNow('experiment', 'exp_c1', 'Rebecka Test');
  g = await groups();
  ck('even with the step Off a person can read it: a loss, written down with who read it', r1.done && r1.verdict.label === 'loss' && g.findings.find(f => f.id === 'exp_c1').decided_by === 'Rebecka Test' && g.experiments.find(e => e.id === 'exp_c1').concluded_by === 'Rebecka Test');
  let again = ''; try { await EX.readNow('experiment', 'exp_c1', 'Rebecka Test'); } catch (e) { again = e.message; }
  ck('reading a finished experiment again is refused in words', /already finished|cancelled/.test(again));
  let miss = ''; try { await EX.readNow('experiment', 'exp_nope', 'x'); } catch (e) { miss = e.message; }
  ck('an unknown experiment is refused in words', /No such experiment/.test(miss));

  console.log('-- starting an experiment is the launch of its draft, by a person');
  const test4 = await seedCampaign('Exp test four', 0, 0, 0, 1);
  await putExp('exp_d1', { draft_id: test4.id, status: 'planned', read_date: '', started_at: '', approved_by: '' });
  ck('a planned experiment never reads, whatever the date', (await job()).reads.experiments.due === 0);
  let notStarted = ''; try { await EX.readNow('experiment', 'exp_d1', 'x'); } catch (e) { notStarted = e.message; }
  ck('and “Read it now” says its draft has not been launched', /not started yet/.test(notStarted));
  ck('a campaign with no experiment starts nothing', (await EX.experimentStarted('cmp_nothing', 'Rebecka Test')) === null);
  const sid = await EX.experimentStarted(test4.id, 'Rebecka Test', at(0)); g = await groups(); const ed = g.experiments.find(e => e.id === 'exp_d1');
  ck('starting it records who started it (who approved) and a read date 14 days on', sid === 'exp_d1' && ed.status === 'running' && ed.approved_by === 'Rebecka Test' && ed.started_by === 'Rebecka Test' && ed.read_date === SY.addDays(T, 14));
  ck('starting it twice does nothing the second time', (await EX.experimentStarted(test4.id, 'Jacob Test')) === null && (await groups()).experiments.find(e => e.id === 'exp_d1').approved_by === 'Rebecka Test');
  await EX.cancelExperiment('exp_d1', 'Jacob Test'); ck('cancelling is recorded and the experiment is no longer open', (await groups()).experiments.find(e => e.id === 'exp_d1').status === 'cancelled');
  let c2 = ''; try { await EX.cancelExperiment('exp_d1', 'x'); } catch (e) { c2 = e.message; }
  ck('a finished experiment cannot be cancelled', /isn’t open/.test(c2));

  console.log('-- launched suggestions are read after two weeks and written up');
  const test5 = await seedCampaign('Suggestion test five', 12000, 21600, 9);   // 1.8× on $120
  await S.createRow('rules', { campaign_id: test5.id, metric: 'roas', raise_threshold: 1.5, off_threshold: 1.2 });
  const snap = { headline: 'Run Cyber Week again', why: 'Cyber Week returned 1.8×.', idea_keys: ['relaunch|cyber week'], offer: 'Cyber Week', candidates: [] };
  await RC.saveState('relaunch:cA', { state: 'launched', draft_id: test5.id, launched_at: new Date(`${SY.addDays(T, -20)}T15:00:00Z`).toISOString(), launched_by: 'Rebecka Test', snapshot: snap }, 'test');
  await RC.saveState('relaunch:cB', { state: 'launched', draft_id: test5.id, launched_at: new Date(`${SY.addDays(T, -20)}T15:00:00Z`).toISOString(), launched_by: 'Rebecka Test', snapshot: snap, experiment_id: 'exp_a1' }, 'test');
  await RC.saveState('relaunch:cC', { state: 'launched', draft_id: test5.id, launched_at: new Date(`${SY.addDays(T, -3)}T15:00:00Z`).toISOString(), launched_by: 'Rebecka Test', snapshot: snap }, 'test');
  await putReal({ [test5.id]: att(1.8, 1.8) }); await resetLog();
  await setSt('suggestion_reading', 'recommend'); j = await job();
  ck('Recommend only: one would-have (the one launched 20 days ago; not the one launched 3 days ago, not the one an experiment covers)', j.reads.suggestions.would === 1 && (await logOf()).filter(e => e.step === 'suggestion_reading').length === 1 && (await groups()).findings.every(f => !/^sug:/.test(f.id)));
  await setSt('suggestion_reading', 'on'); j = await job(); g = await groups(); const fs = g.findings.find(f => f.id === 'sug:relaunch:cA');
  ck('On: a finding is written for it: a win at 1.8× against its 1.5× line, approved by whoever pressed Launch', j.reads.suggestions.written === 1 && fs.verdict === 'win' && fs.kind === 'suggestion' && fs.approved_by === 'Rebecka Test' && fs.decided_by === 'Ops (automatic)' && /1\.8×/.test(fs.text) && fs.idea_keys[0] === 'relaunch|cyber week' && fs.title === 'Run Cyber Week again', JSON.stringify(fs));
  ck('the other two get no finding', !g.findings.some(f => f.id === 'sug:relaunch:cB' || f.id === 'sug:relaunch:cC'));
  ck('and it is not written twice', (await job()).reads.suggestions.due === 0);
  const r2 = await EX.readNow('suggestion', 'relaunch:cC', 'Jacob Test');
  ck('a person can write one up early only when it is due: the 3-day-old one says it is too early', r2.done === false && r2.verdict.label === 'too_early');

  console.log('-- the build step: it only notes and never builds in Recommend only; the hour matters');
  await resetLog(); await setSt('auto_relaunch', 'recommend');
  j = await job({ now: at(0) });
  ck('at noon the daily look for past winners does not run', j.relaunch.looked === false);
  j = await job({ now: new Date(`${T}T14:00:00Z`) });
  ck('around 8 in the morning (New York) it looks, finds nothing to relaunch in this empty account, builds nothing', j.relaunch.looked === true && j.relaunch.built === 0 && j.relaunch.would === 0);
  await setSt('auto_relaunch', 'off'); await setSt('experiment_reading', 'off'); await setSt('suggestion_reading', 'off');
  ck('with all three Off the hourly job does nothing at all', (await job({ force: true })).skipped === 'all three steps are Off');
  const live = await modes();
  ck('modes() follows the states', live.auto_relaunch === 'off');
}
