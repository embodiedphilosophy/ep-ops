// Room to widen (lib/ops/forecastwiden.js), in node: pure, so the rows are built by hand. Today is 2026-11-18; the window is the 14 full days to Nov 17.
// THE DESIGNED ACCOUNT (rules: raise line 1.5×, the evidence needs $50 spent and 5 purchases)
//   c1 "Kali winter"    live  spent $400 / $1,000 back / 12 purchases; real sales say 2.0× -> adjusted 2.0×. Ad sets use audiences A and X; the Audience library also holds B (Promising), C (Not tested),
//                       D (Retired), E (Proven, already tried in c1b, another campaign of the same launch) and F (Proven, tried only in a different launch).   -> LISTED, with F, B, C in that order (Proven first, then Promising, then Not tested); not A, X, D, E.
//   c2 "At ceiling"     strong, but its only ad set is at its $60 ceiling           -> not listed
//   c3 "Too little"     2.5× on $30 and 3 purchases                                  -> not listed (under the minimum spend and purchases)
//   c4 "Meta only"      strong on Meta's number, but real sales can't be matched     -> not listed
//   c5 "Below the line" 1.2× adjusted                                                -> not listed
//   c6 "Paused"         strong but paused                                            -> not listed
//   c7 "Meta over-counts" Meta says 3.0×, real sales say 1.0× -> adjusted 1.0× (below the raise line)  -> not listed
import { opportunities, WINDOW } from '../../lib/ops/forecastwiden.js';
process.removeAllListeners('warning');
let bad = 0, good = 0;
const ck = (n, c, extra = '') => { if (c) { good++; console.log('ok  ', n); } else { bad++; console.log('FAIL', n, extra); } };

const today = '2026-11-18', d = k => { const x = new Date(`${today}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - k); return x.toISOString().slice(0, 10); };
const camp = (id, name, o = {}) => ({ id, name, status: 'live', goal: 'Purchase', launch_id: `L-${id}`, ...o });
const campaigns = [camp('c1', 'Kali winter', { launch_id: 'L1' }), camp('c1b', 'Kali winter, second try', { launch_id: 'L1', status: 'ended' }), camp('c2', 'At ceiling'), camp('c3', 'Too little'), camp('c4', 'Meta only'), camp('c5', 'Below the line'), camp('c6', 'Paused', { status: 'paused' }), camp('c7', 'Meta over-counts')];
const set = (id, cid, aud, o = {}) => ({ id, campaign_id: cid, audience_id: aud, status: 'on', meta_adset_id: `m-${id}`, daily_budget_cents: 3000, budget_ceiling_cents: 0, ...o });
const adsets = [set('s1', 'c1', 'A'), set('s1b', 'c1', 'X'), set('s2', 'c2', 'A', { daily_budget_cents: 6000, budget_ceiling_cents: 6000 }), set('s3', 'c3', 'A'), set('s4', 'c4', 'A'), set('s5', 'c5', 'A'), set('s6', 'c6', 'A'), set('s7', 'c7', 'A')];
const rules = campaigns.map(c => ({ campaign_id: c.id, metric: 'roas', raise_threshold: 1.5, ceiling_cents: 0 }));
const part = (total, i) => (i < 2 ? Math.floor(total / 3) : total - 2 * Math.floor(total / 3));
const days = (cid, spendCents, revenueCents, purchases) => [1, 5, 9].map((k, i) => ({ campaign_id: cid, adset_id: 'x', ad_id: '', date: d(k), spend_cents: part(spendCents, i), revenue_cents: part(revenueCents, i), purchases: part(purchases, i) }));
const results = [...days('c1', 40000, 100000, 12), ...days('c2', 40000, 100000, 12), ...days('c3', 3000, 7500, 3), ...days('c4', 40000, 100000, 12), ...days('c5', 40000, 48000, 12), ...days('c6', 40000, 100000, 12), ...days('c7', 40000, 120000, 12),
  { campaign_id: 'c1', adset_id: 'x', ad_id: '', date: d(30), spend_cents: 99999, revenue_cents: 0, purchases: 0 }];   // older than the window: ignored
const att = (meta, real) => ({ attributable: true, meta_roas: meta, real_roas: real });
const real = { readable: true, campaigns: { c1: att(2.5, 2.0), c2: att(2.5, 2.5), c3: att(2.5, 2.5), c4: { attributable: false }, c5: att(1.2, 1.2), c6: att(2.5, 2.5), c7: att(3, 1) } };
const aud = (id, name, standing) => ({ id, name, standing });
const audiences = [aud('A', 'Interests · Yoga', 'Proven'), aud('X', 'Interests · Tantra', 'Promising'), aud('B', 'Interests · Mindfulness', 'Promising'), aud('C', 'Interests · Buddhism', 'Not tested'), aud('D', 'Old one', 'Retired'), aud('E', 'Lookalike 1%', 'Proven'), aud('F', 'Quiz: Seeker', 'Proven')];
const audienceResults = [{ audience_id: 'A', campaign_id: 'c1' }, { audience_id: 'E', campaign_id: 'c1b' }, { audience_id: 'F', campaign_id: 'c5' }];
const run = o => opportunities({ campaigns, adsets, rules, results, real, audiences, audienceResults, today, ...o });

const out = run();
ck('only Kali winter is listed', out.length === 1 && out[0].campaign_id === 'c1', JSON.stringify(out.map(o => o.offer)));
const o = out[0];
ck('untried audiences, best standing first: F (Proven), B (Promising), C (Not tested); not A or X (in use), D (retired), E (tried in the same launch)', o.candidates.map(c => c.id).join('') === 'FBC', JSON.stringify(o.candidates));
ck('the evidence: $400 spent, 12 purchases, adjusted 2.0× (Meta 2.5×), line 1.5×, over the last 14 days', o.spend_cents === 40000 && o.purchases === 12 && o.adjusted_return === 2 && o.meta_return === 2.5 && o.raise_line === 1.5 && WINDOW === 14 && o.window.from === '2026-11-04' && o.window.to === '2026-11-17');
ck('the evidence is written in plain words with the numbers', /\$400 and made 12 purchases, returning 2× once real sales are counted \(Meta says 2\.5×\); its raise line is 1\.5×/.test(o.evidence), o.evidence);
ck('at its budget ceiling: not listed', !out.some(x => x.campaign_id === 'c2'));
ck('too little spend or too few purchases to read: not listed', !out.some(x => x.campaign_id === 'c3'));
ck('Meta’s number alone (sales can’t be matched): not listed', !out.some(x => x.campaign_id === 'c4'));
ck('below the raise line, paused, and over-counted by Meta: not listed', !out.some(x => ['c5', 'c6', 'c7'].includes(x.campaign_id)));
ck('real sales never read: nothing is listed', run({ real: null }).length === 0 && run({ real: { readable: false, campaigns: {} } }).length === 0);
ck('an offer with no untried audience is not listed (nothing to try)', run({ audiences: audiences.filter(a => ['A', 'X', 'D', 'E'].includes(a.id)) }).length === 0);
ck('the ceiling test needs EVERY running ad set at it: one below it keeps the offer in', run({ adsets: [...adsets.filter(a => a.id !== 's2'), set('s2', 'c2', 'A', { daily_budget_cents: 6000, budget_ceiling_cents: 6000 }), set('s2b', 'c2', 'Q', { daily_budget_cents: 3000, budget_ceiling_cents: 6000 })] }).some(x => x.campaign_id === 'c2'));
ck('a ceiling set on the campaign’s rules counts too', !run({ rules: rules.map(r => (r.campaign_id === 'c2' ? { ...r, ceiling_cents: 6000 } : r)), adsets: adsets.map(a => (a.id === 's2' ? { ...a, budget_ceiling_cents: 0 } : a)) }).some(x => x.campaign_id === 'c2'));
ck('the list is capped (5 audiences by default)', run({ audiences: [...audiences, ...['G', 'H', 'I', 'J', 'K'].map(i => aud(i, `New ${i}`, 'Not tested'))] })[0].candidates.length === 5);
ck('no person or address is anywhere in what it returns', !/@|marker/i.test(JSON.stringify(out)));
{ // the order is by the strength of the evidence (purchases), not by the return alone; the floor sits beside the list (lib/ops/floormath.js)
  const strong = run({ adsets: adsets.map(a => (a.id === 's2' ? { ...a, budget_ceiling_cents: 0 } : a)), results: [...results.filter(r => r.campaign_id !== 'c2'), ...days('c2', 40000, 64000, 25)], real: { ...real, campaigns: { ...real.campaigns, c2: att(1.6, 1.6) } } });
  ck('more purchases come first even at a lower return: At ceiling (25 purchases, 1.6×) before Kali winter (12 purchases, 2×)', strong.map(x => x.campaign_id).join() === 'c2,c1', JSON.stringify(strong.map(x => [x.campaign_id, x.purchases, x.adjusted_return])));
  ck('each says how strong its evidence is in a word: 25 purchases is Strong, 12 is Good (the checks need 5)', strong[0].strength === 'Strong' && strong[1].strength === 'Good' && /^Strong evidence\./.test(strong[0].evidence));
  const tie = run({ adsets: adsets.map(a => (a.id === 's2' ? { ...a, budget_ceiling_cents: 0 } : a)), results: [...results.filter(r => r.campaign_id !== 'c2'), ...days('c2', 40000, 80000, 12)], real: { ...real, campaigns: { ...real.campaigns, c2: att(2, 2) } } });
  ck('the same purchases and the same return: by name (At ceiling, then Kali winter)', tie.map(x => x.campaign_id).join() === 'c2,c1');
}
console.log(`forecast-widen: ${good} ok, ${bad} FAIL`);
process.exit(bad ? 1 : 0);
