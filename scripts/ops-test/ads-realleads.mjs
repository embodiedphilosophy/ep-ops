// Real leads in the ads system (lib/ops/adsrealleads.js, adsrules.js, adswatch.js, adsdigest.js), in node on PGlite, the Meta mock (:4556) and the synthetic quiz (REPORT_TEST_DB=pglite).
// `source scripts/ops-test/env.sh`, mocks running (run.sh). Nothing real is contacted.
// Covers, pure: matching by the campaign tag; no tag, a shared tag, tags not reaching the quiz, or this campaign's tag never seen on a quiz lead (a Kit-page campaign) = Meta's number only;
// real leads agreeing = the same cost per lead and a raise allowed; fewer real leads = a HIGHER cost per lead (never lower), more never lowers it; unreadable = no raise; the digest sentence.
// Wired: the morning rules on a cost-per-lead campaign: matched with far fewer real leads (the ad sets judged on the real cost: no raise, turn-offs with both numbers); no tag = Meta's number
// only (no raise, turn-offs still by Meta's number); the quiz unreadable = no raise with a plain reason; the hourly note for the campaign page; no person's name or address anywhere.
import crypto from 'node:crypto';
process.removeAllListeners('warning');

const META = 'http://localhost:4556', SHEETS = 'http://localhost:4555';
if (process.env.META_ADS_BASE !== META || process.env.ADS_TEST_DB !== 'pglite') { console.log('FAIL: run `source scripts/ops-test/env.sh` first'); process.exit(1); }
const out = [];
for (const m of ['log', 'warn', 'error', 'info']) { const o = console[m].bind(console); console[m] = (...a) => { out.push(a.map(String).join(' ')); if (m === 'log' && /^(ok|FAIL|--)/.test(String(a[0]))) o(...a); }; }
const say = (...a) => process.stdout.write(a.join(' ') + '\n');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) say('ok  ', n); else { bad++; say('FAIL', n, extra); } };
const j = async p => (await fetch(META + p)).json();
const setMake = m => fetch(`${SHEETS}/v4/spreadsheets/mock-metrics/values/${encodeURIComponent("'Ad Agent'!B1")}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values: [[m]] }) });

const L = await import('../../lib/ops/adsrealleads.js'), RS = await import('../../lib/ops/adsrealsales.js');

// ---------- pure ----------
say('-- pure: matching and judging');
{
  const rows = [{ day: '2026-12-05', utm_campaign: 'quiz-dec', count: 4 }, { day: '2026-12-06', utm_campaign: 'quiz-dec', count: 6 }, { day: '2026-12-06', utm_campaign: '', count: 9 }, { day: '2026-12-01', utm_campaign: 'other', count: 2 }];
  const leads = { ok: true, readable: true, tagged: true, rows }, tags = new Map([['quiz-dec', 1], ['shared', 2], ['kit-page', 1]]);
  const C = tag => ({ utm: tag ? { utm_campaign: tag } : {} }), win = { from: '2026-12-05', to: '2026-12-07' };
  const agree = L.realLeadsFor({ leads, campaign: C('quiz-dec'), tags, ...win, meta: { spend_cents: 2000, leads: 10 } });
  ck('matched by its tag: 10 real leads, $2.00 a lead, factor 1', agree.attributable && agree.count === 10 && agree.cpl === 2 && agree.factor === 1, JSON.stringify(agree));
  const ja = L.judgeLeads(agree, 1.6);
  ck('agreeing leads: judged on Meta’s own number, a raise allowed', ja.value === 1.6 && ja.canRaise && /Real leads agree with Meta/.test(ja.line), JSON.stringify(ja));
  const fewer = L.realLeadsFor({ leads, campaign: C('quiz-dec'), tags, ...win, meta: { spend_cents: 2000, leads: 20 } }), jf = L.judgeLeads(fewer, 1);
  ck('half as many real leads as Meta’s: the cost per lead is judged at double (higher, never lower)', fewer.factor === 0.5 && jf.value === 2 && /the quiz shows \$2\.00 a lead/.test(jf.line), JSON.stringify({ fewer, jf }));
  const more = L.realLeadsFor({ leads, campaign: C('quiz-dec'), tags, ...win, meta: { spend_cents: 2000, leads: 5 } });
  ck('more real leads than Meta’s never lowers the cost judged on', more.factor === 1 && L.judgeLeads(more, 4).value === 4);
  const none = L.realLeadsFor({ leads, campaign: C(''), tags, ...win, meta: { spend_cents: 2000, leads: 10 } });
  ck('no tag: Meta’s number only, no raise', !none.attributable && /no campaign tag/.test(none.why) && !L.judgeLeads(none, 1).canRaise);
  const shared = L.realLeadsFor({ leads: { ...leads, rows: [...rows, { day: '2026-12-06', utm_campaign: 'shared', count: 3 }] }, campaign: C('shared'), tags, ...win, meta: { spend_cents: 2000, leads: 10 } });
  ck('a tag shared by two campaigns: Meta’s number only', !shared.attributable && /same campaign tag/.test(shared.why));
  const kit = L.realLeadsFor({ leads, campaign: C('kit-page'), tags, ...win, meta: { spend_cents: 2000, leads: 10 } });
  ck('a campaign whose tag never reached the quiz (its sign-ups go to a Kit page): Meta’s number only, NOT judged on zero leads', !kit.attributable && /Kit page/.test(kit.why) && L.judgeLeads(kit, 1).value === 1 && !L.judgeLeads(kit, 1).canRaise, JSON.stringify(kit));
  const untagged = L.realLeadsFor({ leads: { ...leads, tagged: false, rows: rows.map(r => ({ ...r, utm_campaign: '' })) }, campaign: C('quiz-dec'), tags, ...win, meta: { spend_cents: 2000, leads: 10 } });
  ck('no quiz lead carries any tag: Meta’s number only', !untagged.attributable && /arrived with a campaign tag/.test(untagged.why));
  const dark = L.realLeadsFor({ leads: { ok: false, readable: false, tagged: false, rows: [] }, campaign: C('quiz-dec'), tags, ...win, meta: { spend_cents: 2000, leads: 10 } }), jd = L.judgeLeads(dark, 1);
  ck('the quiz unreadable: no raise, Meta’s number kept, a plain reason', !jd.canRaise && jd.value === 1 && /couldn’t be read/.test(jd.line));
  ck('not checked at all (null): no raise', !L.judgeLeads(null, 1).canRaise);
  const zero = L.realLeadsFor({ leads, campaign: C('quiz-dec'), tags, from: '2026-12-07', to: '2026-12-07', meta: { spend_cents: 2000, leads: 10 } });
  ck('matched, Meta reports leads, none in the quiz that day: judged as no leads yet (the highest cost)', zero.attributable && zero.count === 0 && L.judgeLeads(zero, 2).value === Infinity);
  const sen = L.leadsSentence(L.leadsSummary(fewer), '5 Dec to 7 Dec');
  ck('the sentence gives both numbers in plain words', /^Meta says \$1\.00 a lead \(20\); the quiz shows \$2\.00 a lead \(10\), 5 Dec to 7 Dec, \$20\.00 spent\.$/.test(sen), sen);
  const st = L.leadsStateOf({ leads, campaigns: [{ id: 'c1', utm: { utm_campaign: 'quiz-dec' } }], tags, ...win, metaOf: () => ({ spend_cents: 2000, leads: 10 }), now: new Date() });
  const lines = L.leadsLines(st, 'c1');
  ck('the campaign page lines: both numbers, and how many quiz leads came with no tag', lines?.length === 2 && /Meta says/.test(lines[0]) && /9 quiz leads .* no campaign tag/.test(lines[1]), JSON.stringify(lines));
  ck('an old note is not shown as current', L.leadsLines({ ...st, at: new Date(Date.now() - 7 * 3600e3).toISOString() }, 'c1') === null);
}

// ---------- wired: the quiz, the rules, the hourly note ----------
say('-- the synthetic quiz: anonymous day and tag totals');
process.env.REPORT_TEST_DB = 'pglite'; delete process.env.REPORT_TEST_SET; delete process.env.REPORT_TEST_LEADS_URL;   // this file reads the synthetic quiz itself, not the mock's /__leads
{
  const r = await L.readRealLeads({ now: new Date() });
  ck('read: day, tag and count only; tags arriving', r.ok && r.tagged && r.rows.length > 0 && r.rows.every(x => Object.keys(x).sort().join() === 'count,day,utm_campaign'), JSON.stringify(r.rows.slice(0, 3)));
  ck('nothing personal in what came back', !/synthetic\.person|Synthetic Person|@example/.test(JSON.stringify(r)));
  ck('the 30-day window: kali-winter-2027 leads are counted', r.rows.some(x => x.utm_campaign === 'kali-winter-2027'));
}

await j('/__reset');
for (const k of ['META_ADS_TOKEN', 'META_AD_ACCOUNT_ID', 'META_PIXEL_ID', 'META_PAGE_ID', 'META_ADS_LIVE', 'DATABASE_URL', 'POSTGRES_URL']) delete process.env[k];
process.env.METRICS_SHEET_ID = 'mock-metrics';
const M = await import('../../lib/ops/meta-ads.js'), S = await import('../../lib/ops/adsstore.js'), SY = await import('../../lib/ops/adssync.js'), R = await import('../../lib/ops/adsrules.js'), V = await import('../../lib/ops/adsview.js'), DG = await import('../../lib/ops/adsdigest.js'), W = await import('../../lib/ops/adswatch.js');
const AU = await import('../../lib/ops/adsautonomy.js');
const TOKEN = 'ads-test-token-' + crypto.randomBytes(12).toString('hex');
const gate = on => { if (on) process.env.META_ADS_LIVE = 'live'; else delete process.env.META_ADS_LIVE; };
const T = SY.nyDate(), at = k => new Date(`${SY.addDays(T, k)}T13:00:00Z`);
let n = 0;
async function makeLeadCampaign(tag) {
  n++;
  gate(true);
  const names = ['Meditation', 'Yoga', 'Mindfulness', 'Buddhism', 'Philosophy'];
  const made = await M.buildCampaign({ name: `Leads test ${n}`, goal: 'Lead', type: 'test', link: 'https://example.test/quiz?utm_source=meta', cta: 'LEARN_MORE', budget: { perAdSetDailyCents: 2000 }, spendCapCents: 150000,
    audiences: names.map((nm, i) => ({ name: nm, targeting: { geo_locations: { countries: ['US'] }, interests: [{ id: String(i), name: nm }] } })),
    ads: [1, 2, 3, 4, 5].map(i => ({ name: `Ad ${i}`, images: { '9:16': `h${i}a`, '4:5': `h${i}b`, '1:1': `h${i}c`, '1.91:1': `h${i}d` } })), copySets: [1, 2, 3, 4, 5].map(i => ({ text: `Main ${i}`, headline: `Head ${i}` })) });
  for (const id of [made.made.campaign, ...made.made.adsets, ...made.made.ads]) await M.setStatus(id, 'ACTIVE');
  gate(false);
  const c = await S.createRow('campaigns', { name: `Leads test ${n}`, goal: 'Lead', structure: 'test', status: 'live', utm: tag ? { utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: tag } : {}, meta_campaign_id: made.made.campaign, rules_on: true, budget_mode: 'per_adset', daily_budget_cents: 10000, spend_cap_cents: 150000, start_date: SY.addDays(T, -8) });
  const crs = [];
  for (let k = 0; k < 5; k++) crs.push(await S.createRow('creatives', { campaign_id: c.id, position: k + 1, name: `Ad ${k + 1}` }));
  for (let i = 0; i < 5; i++) {
    const s = await S.createRow('adsets', { campaign_id: c.id, position: i + 1, audience_name: `Interests · ${names[i]}`, daily_budget_cents: 2000, meta_adset_id: made.made.adsets[i], status: 'live' });
    for (let k = 0; k < 5; k++) await S.createRow('ads', { campaign_id: c.id, adset_id: s.id, creative_id: crs[k].id, position: k + 1, name: `Ad ${k + 1}`, meta_ad_id: made.made.ads[i * 5 + k], status: 'live' });
  }
  await S.createRow('rules', { campaign_id: c.id, metric: 'cpl', raise_pct: 20, raise_every_hours: 48, raise_threshold: 1.75, ceiling_cents: 6000, off_threshold: 2.5, off_min_spend_cents: 4000, pause_weakest_after_days: 0 });
  return c;
}
const decisionsOf = (run, c) => run.campaigns.find(x => x.id === c.id)?.decisions || [];
const kinds = ds => ds.filter(d => d.adset).sort((a, b) => a.adset - b.adset).map(d => d.kind).join();
Object.assign(process.env, { META_ADS_TOKEN: TOKEN, META_AD_ACCOUNT_ID: 'act_MOCK1', META_PIXEL_ID: 'PIX1', META_PAGE_ID: 'PAGE1', META_IG_USER_ID: 'IG1' });
process.env.OPS_LIVE = '0'; await setMake('OFF');
for (const step of AU.STEP_IDS) await AU.setStepState({ step, state: 'recommend', who: 'Test', confirm: true }).catch(() => {});

say('-- the morning rules on a cost-per-lead campaign whose tag reaches the quiz, with far fewer quiz leads than Meta reports');
const K = await makeLeadCampaign('kali-winter-2027');
const U = await makeLeadCampaign('');
await SY.runResultsSync();
{
  const res = await R.runMorningRules({ now: at(-3) }), ds = decisionsOf(res, K);
  ck('the run says the quiz was read and its tags work', res.real_leads?.readable === true && res.real_leads.tagged === true, JSON.stringify(res.real_leads));
  ck('nothing is raised: every ad set is judged on the real (higher) cost per lead', !ds.some(d => d.kind === 'raise_budget') && ds.some(d => d.kind === 'turn_off'), kinds(ds));
  const one = ds.find(d => d.adset === 1);
  ck('the reason names both numbers: Meta’s and the quiz’s', /Meta says \$[\d.]+ a lead for this ad set, the quiz shows/.test(one?.detail || ''), one?.detail);
  const sum = res.campaigns.find(x => x.id === K.id)?.real_leads;
  ck('the run carries the real-leads summary for the digest (counts only)', sum?.attributable === true && Number.isInteger(sum.count) && sum.meta_leads > sum.count, JSON.stringify(sum));
  const du = decisionsOf(res, U);
  ck('no tag: Meta’s number only, the good ad sets hold instead of rising, the bad ones still go by Meta', kinds(du) === 'hold,hold,hold,turn_off,turn_off' && /Meta’s number only/.test(du.find(d => d.adset === 1)?.detail || ''), kinds(du));
  const dg = await DG.buildDigest({ run: res, base: 'https://ops.example.test', now: at(-3) }), sk = dg?.sections.find(x => x.id === K.id), su = dg?.sections.find(x => x.id === U.id);
  ck('the digest has a "Real leads" line with both numbers', /^Meta says \$[\d.]+ a lead \(\d+\); the quiz shows/.test(sk?.leads || '') && dg.html.includes('Real leads:'), sk?.leads);
  ck('and "Meta’s number only" for the untagged campaign', /^Meta’s number only: this campaign has no campaign tag/.test(su?.leads || ''), su?.leads);
  ck('a sales line is not given to a lead campaign', !sk?.real);
}

say('-- the quiz unreadable');
delete process.env.REPORT_TEST_DB; delete process.env.REPORT_DATABASE_URL;
{
  const res = await R.runMorningRules({ now: at(-1) }), ds = decisionsOf(res, K);
  ck('the run says the quiz couldn’t be read, in plain words', res.real_leads?.readable === false && /isn’t connected/.test(res.real_leads.note), JSON.stringify(res.real_leads));
  ck('no raise; the reason says real leads couldn’t be read', !ds.some(d => d.kind === 'raise_budget') && ds.filter(d => d.kind === 'hold').some(d => /Real leads couldn’t be read|the quiz’s leads/.test(d.detail)), kinds(ds));
}
process.env.REPORT_TEST_DB = 'pglite';

say('-- the hourly note for the campaign page');
{
  const snap = await W.collect(new Date());
  ck('the hourly read includes the quiz (an Ops campaign is judged on cost per lead)', snap.leads?.ok === true);
  const ev = W.evaluate(snap, await (await import('../../lib/ops/alerts.js')).getConfig(), new Date());
  ck('it makes a leads note with the lead campaigns in it, counts only', ev.realLeads && ev.realLeads.campaigns[K.id] && ev.realLeads.campaigns[U.id]?.attributable === false && !/synthetic|@/.test(JSON.stringify(ev.realLeads)), JSON.stringify(ev.realLeads)?.slice(0, 300));
  const lines = L.leadsLines(ev.realLeads, K.id);
  ck('the page lines read from it', Array.isArray(lines) && lines.length >= 1, JSON.stringify(lines));
}

ck('no person’s name or address in any saved row or log line', !/synthetic\.person|Synthetic Person|example\.invalid/.test(JSON.stringify(await S.listRows('actions', {}, { limit: 2000 })) + out.join('\n')));
ck('the Meta token appears in no log line', !out.join('\n').includes(TOKEN));
say(bad ? `${bad} FAILED` : 'all ok');
process.exit(bad ? 1 : 0);
