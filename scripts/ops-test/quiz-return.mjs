// Return on quiz ads (lib/ops/quizreturn.js), the pure part, in node. Nothing is contacted.
// Covers: the match key is the quiz site's (practice-report lib/matchKeys.ts) and holds no email; spend only from campaigns whose tag reaches the quiz; a sale counts only from the day of the
// person's FIRST ad lead, and only if that lead is in the period; earlier buyers shown apart; untagged Meta clicks named but never credited; products, timing and per-ad totals; no email anywhere in the answer.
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
const leads = [
  { k: K('ann@x.org'), day: '2026-12-08', source: 'meta', campaign: 'practice-quiz', content: 'ad1-portal' },
  { k: K('ann@x.org'), day: '2026-12-10', source: 'kit', campaign: 'dec07-after-cyber', content: '' },          // a later quiz from email: her first ad lead still counts
  { k: K('bob@x.org'), day: '2026-12-09', source: 'meta', campaign: 'practice-quiz', content: 'ad5-sankalpa' },
  { k: K('cat@x.org'), day: '2026-12-11', source: 'meta', campaign: 'practice-quiz', content: 'ad1-portal' },
  { k: K('dan@x.org'), day: '2026-10-01', source: 'meta', campaign: 'practice-quiz', content: 'ad1-portal' },     // first ad lead before the period
  { k: K('dan@x.org'), day: '2026-12-09', source: 'meta', campaign: 'practice-quiz', content: 'ad1-portal' },
  { k: K('eve@x.org'), day: '2026-12-09', source: 'meta', campaign: '', content: '' },                             // Meta click, no tag
  { k: K('fay@x.org'), day: '2026-12-09', source: 'kit', campaign: 'dec07-after-cyber', content: '' },            // email, not an ad
];
const sales = [
  { k: K('ann@x.org'), day: '2026-12-08', cents: 9900, product: 'Meditation Pass annual' },
  { k: K('ann@x.org'), day: '2026-12-12', cents: 2500, product: 'Meditation Resolution' },
  { k: K('bob@x.org'), day: '2026-11-02', cents: 29700, product: 'Wisdom School' },          // bought before the quiz: not credited, marks him an earlier customer
  { k: K('bob@x.org'), day: '2026-12-17', cents: 999, product: 'Meditation Pass monthly' },
  { k: K('cat@x.org'), day: '2026-12-10', cents: 5000, product: 'Wisdom School' },           // the day before her quiz: not credited
  { k: K('dan@x.org'), day: '2026-12-10', cents: 9900, product: 'Meditation Pass annual' }, // his first ad lead is outside the period
  { k: K('eve@x.org'), day: '2026-12-10', cents: 9900, product: 'Meditation Pass annual' }, // untagged: never credited
  { k: K('fay@x.org'), day: '2026-12-10', cents: 29700, product: 'Wisdom School' },         // email lead
];
const campaigns = [{ id: 'cmp_quiz', name: 'Practice Quiz · Leads', tag: 'practice-quiz' }, { id: 'cmp_other', name: 'Swan Song', tag: 'swan-song' }];
const spend = [{ campaign_id: 'cmp_quiz', spend_cents: 14520 }, { campaign_id: 'cmp_other', spend_cents: 99999 }];
const r = Q.quizReturn({ leads, sales, campaigns, spend, from: '2026-12-07', to: '2026-12-20' });

ck('spend only from campaigns whose tag reaches the quiz', r.spend_cents === 14520, r.spend_cents);
ck('ad leads in period: ann, bob, cat (dan’s first was earlier; eve untagged; fay from email)', r.leads === 3, r.leads);
ck('revenue = ann 99 + 25, bob 9.99', r.revenue_cents === 9900 + 2500 + 999, r.revenue_cents);
ck('buyers 2, sales 3', r.buyers === 2 && r.sales === 3, JSON.stringify([r.buyers, r.sales]));
ck('bob shown as an earlier customer', r.already_buyers === 1 && r.already_revenue_cents === 999 && r.new_revenue_cents === 12400);
ck('return', r.roas === Math.round(((9900 + 2500 + 999) / 14520) * 100) / 100, r.roas);
ck('products', r.products[0].product === 'Meditation Pass annual' && r.products.length === 3);
ck('timing: same day 1, within a week 1, later 1', r.timing.same.count === 1 && r.timing.week.count === 1 && r.timing.later.count === 1, JSON.stringify(r.timing));
const a1 = r.ads.find(a => a.content === 'ad1-portal');
ck('per ad: ad1-portal has ann and cat, one buyer', a1.leads === 2 && a1.buyers === 1 && a1.cents === 12400, JSON.stringify(a1));
ck('untagged Meta clicks are named, not credited', r.untagged_meta_leads === 1);
const json = JSON.stringify(r);
ck('no email and no match key in the answer', !/@|x\.org/.test(json) && !leads.some(l => json.includes(l.k)));
const none = Q.quizReturn({ leads, sales, campaigns, spend: [], from: '2026-12-07', to: '2026-12-20' });
ck('nothing spent = no return figure', none.roas === null);

console.log(bad ? `-- ${bad} failed` : '-- all passed');
process.exit(bad ? 1 : 0);
