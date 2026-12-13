// Quiz revenue (lib/ops/quizreturn.js), the pure part, in node. Nothing is contacted.
// Covers: the match key is the quiz site's (practice-report lib/matchKeys.ts); every quiz taker counts, under the way they FIRST arrived (Meta ads, Kit emails, EP website, other);
// a sale counts from the day of their first quiz, only if that quiz is in the period; earlier buyers shown apart; ad spend only from campaigns whose tag reaches the quiz and set only
// against the ad route; untagged Meta clicks count as ads; free trials by stage; products, timing, per-link totals; no email or match key in the answer.
import crypto from 'node:crypto';
process.removeAllListeners('warning');
const Q = await import('../../lib/ops/quizreturn.js');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, extra); } };

const m = Q.matcher('a-long-test-admin-key');
const s = crypto.createHash('sha256').update('ep-quiz-match-v1:a-long-test-admin-key').digest();
ck('match key = the quiz site’s derivation', m.key(' Ann@Example.com ') === crypto.createHmac('sha256', s).update('person|ann@example.com').digest('hex'));
ck('fingerprint = the quiz site’s', m.fingerprint === crypto.createHmac('sha256', s).update('fingerprint').digest('hex').slice(0, 12));
ck('no key, no matcher', Q.matcher('') === null);

const K = e => m.key(e);
const L = (who, day, source, campaign = '', content = '', medium = '') => ({ k: K(`${who}@x.org`), day, source, medium, campaign, content });
const leads = [
  L('ann', '2026-12-08', 'meta', 'practice-quiz', 'ad1-portal'),
  L('ann', '2026-12-10', 'kit', 'dec07-after-cyber'),                  // a later quiz from email: she stays under Meta ads (her first)
  L('bob', '2026-12-09', 'meta', 'practice-quiz', 'ad5-sankalpa'),
  L('cat', '2026-12-11', 'kit', 'dec07-after-cyber'),
  L('dan', '2026-10-01', 'meta', 'practice-quiz', 'ad1-portal'),      // first quiz before the period: not counted at all
  L('dan', '2026-12-09', 'meta', 'practice-quiz', 'ad1-portal'),
  L('eve', '2026-12-09', 'meta'),                                      // Meta click, no tag: counts under ads
  L('fay', '2026-12-09', 'www.embodiedphilosophy.com'),
  L('gus', '2026-12-12', 'direct'),
  L('hal', '2026-12-12', 'newsletter', '', '', 'email'),               // medium email → Kit emails
];
const S = (who, day, dollars, product) => ({ k: K(`${who}@x.org`), day, cents: Math.round(dollars * 100), product });
const sales = [
  S('ann', '2026-12-08', 99, 'Meditation Pass'), S('ann', '2026-12-12', 25, 'Seasonal Intensive'),
  S('bob', '2026-11-02', 297, 'Wisdom School'), S('bob', '2026-12-17', 9.99, 'Meditation Pass'),
  S('cat', '2026-12-11', 297, 'Wisdom School'),
  S('dan', '2026-12-10', 99, 'Meditation Pass'),
  S('eve', '2026-12-10', 27, 'Wisdom School'),
  S('fay', '2026-12-08', 50, 'Other'), S('fay', '2026-12-20', 49, 'Wisdom School'),
];
const T = (who, day, stage) => ({ k: K(`${who}@x.org`), day, product: 'Meditation Pass', stage });
const trials = [T('gus', '2026-12-12', 'trial'), T('hal', '2026-12-12', 'dropped'), T('bob', '2026-12-09', 'paying'), T('dan', '2026-10-01', 'trial')];
const campaigns = [{ id: 'cmp_quiz', name: 'Practice Quiz · Leads', tag: 'practice-quiz' }, { id: 'cmp_other', name: 'Swan Song', tag: 'swan-song' }];
const spend = [{ campaign_id: 'cmp_quiz', spend_cents: 14520 }, { campaign_id: 'cmp_other', spend_cents: 99999 }];
const r = Q.quizReturn({ leads, sales, trials, campaigns, spend, from: '2026-12-07', to: '2026-12-20' });

ck('spend only from campaigns whose tag reaches the quiz', r.spend_cents === 14520, r.spend_cents);
ck('quiz takers in period: everyone but dan (7)', r.all.people === 7, r.all.people);
ck('routes by first arrival: ads ann bob eve, email cat hal, site fay, other gus', r.routes.ads.people === 3 && r.routes.email.people === 2 && r.routes.site.people === 1 && r.routes.other.people === 1, JSON.stringify(Object.fromEntries(Object.entries(r.routes).map(([k, v]) => [k, v.people]))));
ck('ads revenue: ann 124 + bob 9.99 + eve 27', r.routes.ads.cents === 12400 + 999 + 2700, r.routes.ads.cents);
ck('Kit email revenue: cat 297 (bought the day of her quiz)', r.routes.email.cents === 29700, r.routes.email.cents);
ck('website revenue: only fay’s sale on or after her quiz (49)', r.routes.site.cents === 4900, r.routes.site.cents);
ck('all revenue', r.all.cents === 12400 + 999 + 2700 + 29700 + 4900, r.all.cents);
ck('bob shown as an earlier customer, fay too', r.all.already_buyers === 2 && r.routes.ads.already_buyers === 1 && r.routes.site.already_buyers === 1);
ck('return on ads uses only the ad route', r.ads_roas === Math.round(((12400 + 999 + 2700) / 14520) * 100) / 100, r.ads_roas);
ck('trials by stage, only after the first quiz in period', r.all.trial_now === 1 && r.all.trial_dropped === 1 && r.all.trial_paid === 1 && r.routes.other.trial_now === 1 && r.routes.email.trial_dropped === 1, JSON.stringify(r.all));
ck('untagged Meta named', r.untagged_meta_leads === 1);
ck('products listed', r.products.find(p => p.product === 'Wisdom School')?.cents === 29700 + 2700 + 4900);
const a1 = r.links.find(a => a.content === 'ad1-portal');
ck('per link: ad1-portal has ann only (dan’s first was earlier)', a1.people === 1 && a1.cents === 12400, JSON.stringify(a1));
ck('routeOf: campaign tag of a spent campaign = ads even with another source', Q.routeOf({ source: 'kit', medium: '', campaign: 'practice-quiz' }, new Set(['practice-quiz'])) === 'ads');
const json = JSON.stringify(r);
ck('no email and no match key in the answer', !/@|x\.org/.test(json) && !leads.some(l => json.includes(l.k)));
ck('nothing spent = no return figure', Q.quizReturn({ leads, sales, campaigns, spend: [], from: '2026-12-07', to: '2026-12-20' }).ads_roas === null);

console.log(bad ? `-- ${bad} failed` : '-- all passed');
process.exit(bad ? 1 : 0);
