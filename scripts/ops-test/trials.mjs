// Business › Finance › Free trials, at API level and on the page (needs the app on :3100: `bash run.sh`, then `source env.sh`).
//   node trials.mjs          roles; the counts against the mock's made-up subscriptions (mock.mjs, stripeSubs); no customer or subscription id in the answer;
//                            Stripe refusing (401, 403, 429, 500) gives a plain reason and status 200; the Finance page has the card's place; only GETs reach Stripe
//   node trials.mjs nokey    (app started with MOCK_NOSTRIPE=1) the card says Stripe isn't connected and asks Stripe nothing
// Mock only; the real Stripe is never contacted.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PHASE = process.argv[2] || 'ok';
const B = 'http://localhost:3100', MOCK = 'http://localhost:4555';
const here = path.dirname(fileURLToPath(import.meta.url));
const cookie = who => execFileSync('node', [path.join(here, 'cookie.mjs'), who]).toString().trim();
const DIR = fs.readFileSync(path.join(here, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0;
const ck = (n, c, x = '') => { if (c) console.log('ok  ', n); else { bad++; console.log('FAIL', n, x); } };
const get = async (q = '', c = DIR) => { const r = await fetch(`${B}/api/ops/trials${q}`, { headers: c ? { Cookie: `ep_ops=${c}` } : {}, redirect: 'manual' }); const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {} return { status: r.status, text, j }; };
const stripe = q => fetch(`${MOCK}/__stripe${q}`).then(r => r.json());

(async () => {
  if (PHASE === 'nokey') {
    await stripe('?reset=1');
    const r = await get('?fresh=1');
    ck('no key: 200 with "not connected" and the key to add', r.status === 200 && r.j?.configured === false && /STRIPE_TRIALS_KEY/.test(r.j.note), r.text.slice(0, 200));
    ck('no key: Stripe was not asked', (await stripe('')).reads === 0);
    process.exit(bad ? 1 : 0);
  }
  console.log('-- who may see it');
  for (const [who, email] of [['Floss', 'floss@example.com'], ['Irene', 'irene@example.com'], ['Rebecka (Ads role)', 'rebecka@example.com'], ['a teacher', 'abha@example.com'], ['nobody signed in', '']]) {
    const r = await get('', email ? cookie(email) : '');
    ck(`${who}: 403 with no figures`, r.status === 403 && !r.j?.products, `${r.status} ${r.text.slice(0, 80)}`);
  }

  console.log('-- Stripe refusing');
  for (const [st, word] of [[401, /didn’t accept the key/], [403, /isn’t allowed/], [429, /too many requests/], [500, /error 500/]]) {
    await stripe(`?status=${st}`);
    const r = await get('?fresh=1');
    ck(`${st}: status 200, ok false, a plain reason`, r.status === 200 && r.j?.ok === false && word.test(r.j.note) && !/mock refusal/.test(r.text), r.text.slice(0, 200));
  }
  await stripe('?status=0&reset=1');

  console.log('-- the counts');
  const r = await get('?fresh=1'), now = new Date(), monthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  ck('director: 200, ok', r.status === 200 && r.j?.ok === true, r.text.slice(0, 200));
  const mp = r.j?.products?.find(p => p.name === 'Meditation Pass'), ws = r.j?.products?.find(p => p.name === 'Wisdom School Monthly · 7-day trial');
  ck('Meditation Pass is listed first', r.j?.products?.[0]?.name === 'Meditation Pass');
  const mpThisMonth = [1, 3, 10, 20, 30, 45, 50].filter(n => Date.now() - n * 86400000 >= monthStart).length;
  ck('Meditation Pass: 7 started, this month counted by start date', mp?.started === 7 && mp?.started_this_month === mpThisMonth, JSON.stringify(mp));
  ck('Meditation Pass: 1 in trial, 1 set to cancel', mp?.in_trial === 1 && mp?.leaving === 1, JSON.stringify(mp));
  ck('Meditation Pass: 5 finished, 3 paid (60%), 2 dropped, 2 paying now', mp?.finished === 5 && mp?.paid === 3 && mp?.rate === 60 && mp?.dropped === 2 && mp?.paying_now === 2, JSON.stringify(mp));
  ck('Wisdom School: 3 started (the no-trial subscription ignored), 1 of 3 paid', ws?.started === 3 && ws?.paid === 1 && ws?.finished === 3 && ws?.rate === 33, JSON.stringify(ws));
  ck('no customer or subscription id in the answer', !/cus_mock|sub_mock|prod_/.test(r.text));
  const reads = (await stripe('')).reads;
  const again = await get();
  ck('a second look within ten minutes asks Stripe nothing', again.status === 200 && (await stripe('')).reads === reads);
  ck('only GETs reached Stripe', !/BLOCKED stripe/.test(fs.readFileSync(path.join(here, 'out/mock.log'), 'utf8')));

  console.log('-- the page');
  const page = await fetch(`${B}/ops/business?view=finance`, { headers: { Cookie: `ep_ops=${DIR}` } });
  ck('Finance loads for the director', page.status === 200);
  process.exit(bad ? 1 : 0);
})();
