// Quiz revenue through the running app (:3100 from run.sh with MOCK_ADS=live MOCK_OPS_LIVE=1), against the mocks only. `source env.sh` first.
// Sets an adopted Meta lead campaign tagged practice-quiz (Meta mock world "outside", synced), synthetic quiz takers from four routes, a Transactions tab with Stripe and PayPal rows
// (PayPal's address under Customer), and Stripe trials with their customers. Checks the totals per route, PayPal matched, a refund left out, earlier customers apart, the trials, the
// Stripe key without Customers (a plain note, money still shown), the quiz down and the passwords differing. Synthetic addresses only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const B = 'http://localhost:3100', M = 'http://localhost:4555', MT = 'http://localhost:4556';
const C = `ep_ops=${fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '')}`;
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const post = (u, b, h = {}) => fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(b) }).then(r => r.json().catch(() => ({})));
const api = () => fetch(`${B}/api/ops/quiz-return?days=30`, { headers: { Cookie: C } }).then(r => r.json());
const ny = n => new Date(Date.now() - n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const iso = n => `${ny(n)}T16:00:00Z`;
const who = n => `${n}@example.test`;

await fetch(`${MT}/__reset`); await fetch(`${MT}/__world?name=outside`);
await post(`${B}/api/ops/ads-adoption`, { action: 'setMode', id: 'OC_LEADS', mode: 'recommend' }, { Cookie: C });
await post(`${B}/api/ops/ads-adoption`, { action: 'saveTag', id: 'OC_LEADS', tag: 'practice-quiz' }, { Cookie: C });
await fetch(`${B}/api/ops/ads-sync`, { headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` } });

await post(`${M}/__quizkeys`, { leads: [
  { addr: who('ad-one'), at: iso(5), source: 'meta', campaign: 'practice-quiz', content: 'ad1-portal' },
  { addr: who('ad-two'), at: iso(5), source: 'meta' },
  { addr: who('kit-one'), at: iso(8), source: 'kit', campaign: 'dec07-after-cyber' },
  { addr: who('kit-two'), at: iso(8), source: 'newsletter', medium: 'email' },
  { addr: who('site-one'), at: iso(6), source: 'www.embodiedphilosophy.com' },
  { addr: who('trial-one'), at: iso(3), source: 'direct' },
] });
await post(`${M}/__txns`, { values: [
  ['Date', 'Month', 'Gateway', 'Gross', 'Fees', 'Refunds', 'Net', 'Product', 'Channel', 'Customer', 'Notes', 'Key (helper)', 'Stripe Charge ID', 'PayPal Capture ID', 'Email'],
  [ny(60), '', 'Stripe', '297', '', '0', '', 'Wisdom School', 'Circle', 'cus_1', '', '', 'ch_a', '', who('site-one')],   // before the quiz: an earlier customer
  [ny(4), '', 'Stripe', '99', '', '0', '', 'Meditation Pass', 'Circle', 'cus_2', '', '', 'ch_b', '', who('ad-one')],
  [ny(2), '', 'Stripe', '27', '', '0', '', 'Wisdom School', 'Circle', 'cus_3', '', '', 'ch_c', '', who('ad-two')],
  [ny(7), '', 'PayPal', '195', '', '0', '', 'Sādhana School', 'PayPal', who('kit-one'), '', '', '', 'PP1', ''],        // PayPal: the address is under Customer
  [ny(7), '', 'Stripe', '297', '', '297', '', 'Wisdom School', 'Circle', 'cus_4', '', '', 'ch_d', '', who('kit-two')],   // refunded
  [ny(1), '', 'Stripe', '9.99', '', '0', '', 'Meditation Pass', 'Circle', 'cus_5', '', '', 'ch_e', '', who('site-one')],
  [ny(1), '', 'Stripe', '111', '', '0', '', 'YTT', 'SamCart', 'cus_6', '', '', 'ch_f', '', ''],                        // no address anywhere
] });
const t = s => Math.floor(Date.now() / 1000) - s * 86400;
await post(`${M}/__stripequiz`, { subs: [
  { addr: who('trial-one'), created: t(3), status: 'trialing', trial_start: t(3), trial_end: t(-4) },
  { addr: who('kit-two'), created: t(8), status: 'canceled', trial_start: t(8), trial_end: t(1), canceled_at: t(2), ended_at: t(1) },
  { addr: who('ad-one'), created: t(12), status: 'active', trial_start: t(12), trial_end: t(5) },   // started before her quiz: not hers to count
] });

if (process.env.SEED_ONLY) { console.log('-- seeded'); process.exit(0); }   // leave the synthetic data in place, e.g. for screenshots
let d = await api();
ck('answers with the panel', d.ok === true, JSON.stringify(d).slice(0, 300));
ck('six quiz takers, routes by first arrival', d.all?.people === 6 && d.routes.ads.people === 2 && d.routes.email.people === 2 && d.routes.site.people === 1 && d.routes.other.people === 1, JSON.stringify(d.routes));
ck('ads: 99 + 27 (the untagged Meta click counts)', d.routes.ads.cents === 12600, d.routes?.ads?.cents);
ck('Kit emails: PayPal 195 matched by Customer, the refund left out', d.routes.email.cents === 19500, d.routes?.email?.cents);
ck('website: only the 9.99 after the quiz, shown as an earlier customer', d.routes.site.cents === 999 && d.routes.site.already_buyers === 1);
ck('all revenue', d.all.cents === 12600 + 19500 + 999, d.all.cents);
ck('trials: one in its free week, one cancelled, the one before the quiz not counted', d.trials_ok && d.all.trial_now === 1 && d.all.trial_dropped === 1 && d.all.trial_paid === 0, JSON.stringify(d.all));
ck('spend from the tagged campaign, return on ads from the ad route only', d.spend_cents > 0 && d.ads_roas === Math.round((12600 / d.spend_cents) * 100) / 100, `${d.spend_cents} ${d.ads_roas}`);
ck('the sale with no address is named in a note', d.notes.some(n => /no email on it/.test(n)), JSON.stringify(d.notes));
ck('no address anywhere in the answer', !JSON.stringify(d).includes('example.test'));

await post(`${M}/__stripequiz`, { subs: [], noCustomers: true });
d = await api();
ck('Stripe key without Customers: a plain note, the money still shows', d.ok && d.trials_ok === false && d.notes.some(n => /Read access to Customers/.test(n)) && d.all.cents === 12600 + 19500 + 999);
await post(`${M}/__stripequiz`, { subs: [] });

await fetch(`${M}/__quiz?mode=down`); d = await api(); await fetch(`${M}/__quiz?mode=ok`);
ck('quiz down: a plain note', d.ok === false && /couldn’t give its leads/.test(d.note));
await post(`${M}/__quizkeys`, { leads: [], fingerprint: '000000000000' }); d = await api();
ck('passwords differ: said plainly', d.ok === false && /same quiz password/.test(d.note));

console.log(bad ? `-- ${bad} failed` : '-- all passed');
process.exit(bad ? 1 : 0);
