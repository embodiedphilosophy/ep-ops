// Sign-ups count when the morning rules decide a turn-off (lib/ops/adsconversions.js), in node, pure: no database, no Meta, no mocks needed.
//   `node scripts/ops-test/ads-conversions.mjs`
// Checks: Meta's registration, trial and checkout events are read (largest of the overlapping names, never the sum); the values and their defaults; an ad set with sign-ups but
// no sale stays on (morning rules and Ads › Live); one with too few sign-ups is still turned off; a raise still needs sales; lead campaigns are judged as before; null values = as before.
process.removeAllListeners('warning');
const say = (...a) => process.stdout.write(a.join(' ') + '\n');
let bad = 0;
const ck = (n, c, extra = '') => { if (c) say('ok  ', n); else { bad++; say('FAIL', n, extra); } };

const M = await import('../../lib/ops/meta-ads.js'), C = await import('../../lib/ops/adsconversions.js'), R = await import('../../lib/ops/adsrules.js'), L = await import('../../lib/ops/adslive.js');

// ---- Reading Meta's events
const row = M.normalizeInsight({ date_start: '2026-12-10', spend: '20.00', actions: [
  { action_type: 'purchase', value: '1' }, { action_type: 'lead', value: '4' },
  { action_type: 'complete_registration', value: '3' }, { action_type: 'offsite_conversion.fb_pixel_complete_registration', value: '3' }, { action_type: 'omni_complete_registration', value: '3' },
  { action_type: 'start_trial', value: '2' }, { action_type: 'initiate_checkout', value: '5' }], action_values: [{ action_type: 'purchase', value: '19.99' }] });
ck('registrations read once, not summed across Meta’s names', row.registrations === 3, JSON.stringify(row));
ck('trials and checkouts read', row.trials === 2 && row.checkouts === 5);
ck('purchases, revenue and leads unchanged', row.purchases === 1 && row.revenue_cents === 1999 && row.leads === 4);
const none = M.normalizeInsight({ date_start: '2026-12-10', spend: '5' });
ck('no events: zeros', none.registrations === 0 && none.trials === 0 && none.checkouts === 0);

// ---- Values
const D = C.valuesOf({});
ck('defaults: $3 lead, $2 registration, $5 trial', D.lead_cents === 300 && D.registration_cents === 200 && D.trial_cents === 500);
ck('a silly saved value falls back to its default', C.valuesOf({ lead_cents: -4, trial_cents: 99999999, registration_cents: 150 }).lead_cents === 300 && C.valuesOf({ trial_cents: 99999999 }).trial_cents === 500 && C.valuesOf({ registration_cents: 150 }).registration_cents === 150);
ck('value of sign-ups', C.conversionCents({ leads: 10, registrations: 2, trials: 1 }, D) === 3000 + 400 + 500);
ck('words', C.conversionWords({ leads: 10, registrations: 0, trials: 1 }) === '10 leads and 1 trial' && C.conversionWords({}) === '');

// ---- The morning rules (decideCampaign)
const now = new Date('2026-12-15T13:30:00Z'), days = ['2026-12-12', '2026-12-13', '2026-12-14'];
const rule = { metric: 'roas', raise_threshold: 1.5, off_threshold: 1.2, off_min_spend_cents: 4000, raise_pct: 20, raise_every_hours: 48, ceiling_cents: 6000, pause_weakest_after_days: 0 };
const camp = { id: 'c1', name: 'Śiva Sūtras PWYC', budget_mode: 'adset' };
const set = { id: 's1', position: 1, audience_name: 'Website visitors 180d', status: 'on', meta_adset_id: 'm1', daily_budget_cents: 2000 };
const mk = (perDay) => days.map(d => ({ date: d, adset_id: 's1', ad_id: '', spend_cents: 2000, revenue_cents: 0, purchases: 0, leads: 0, registrations: 0, trials: 0, ...perDay }));
const decide = (rows, values, r = rule) => R.decideCampaign({ campaign: camp, adsets: [set], ads: [], rule: r, rows, lifetime: [{ adset_id: 's1', spend_cents: 9000 }], actions: [], now, values });

// $60 spent, no sales, 9 quiz leads + 3 trials a day → $27 + $15 = $42/day value on $20/day = 2.1×: stays on
let d = decide(mk({ leads: 9, trials: 3 }), D)[0];
ck('sign-ups but no sale: stays on', d.kind === 'hold' && d.conversions_kept === true, d.detail);
ck('the reason names the sign-ups and the new number', /27 leads and 9 trials/.test(d.detail) && /2\.1×/.test(d.detail), d.detail);
// Same rows, values off (null): turned off as before
d = decide(mk({ leads: 9, trials: 3 }), null)[0];
ck('without values: turned off as before', d.kind === 'turn_off', d.detail);
// A few sign-ups, not enough: 2 leads a day = $6 on $20 = 0.3×: turned off, and says so
d = decide(mk({ leads: 2 }), D)[0];
ck('too few sign-ups: still turned off', d.kind === 'turn_off' && /6 leads/.test(d.detail), d.detail);
// Sign-ups never cause a raise: 0.5× on sales + big sign-up value → hold, not raise
d = decide(mk({ revenue_cents: 1000, purchases: 1, leads: 30 }), D)[0];
ck('sign-ups never raise a budget', d.kind === 'hold', d.kind + ' ' + d.detail);
// Sales good alone: unchanged behaviour (raise needs real sales; with real = null the rules hold and say why)
d = decide(mk({ revenue_cents: 4000, purchases: 2 }), D)[0];
ck('good sales, no real sales read: not raised (as before)', d.kind === 'hold' && !d.conversions_kept, d.detail);
// Lead campaigns: cost per lead, values ignored
const lrule = { ...rule, metric: 'cpl', raise_threshold: 1.5, off_threshold: 2.5 };
d = decide(mk({ leads: 2, trials: 10 }), D, lrule)[0];
ck('lead campaign: judged on cost per lead only', d.kind === 'turn_off' && !/trial/.test(d.detail), d.detail);

// ---- Ads › Live (judge)
const life = { spend_cents: 9000 }, base = { spend_cents: 9000, purchases: 0, revenue_cents: 0, leads: 0, registrations: 0, trials: 0 };
let j = L.judge({ kind: 'purchase', status: 'ACTIVE', dailyCents: 3000, d3: { ...base, leads: 35, registrations: 5 }, life });
ck('Live: $90, no sale, 35 leads + 5 registrations → keep', j.verdict === 'hold' && /sign-ups keep it on/.test(j.text), j.text);
j = L.judge({ kind: 'purchase', status: 'ACTIVE', dailyCents: 3000, d3: base, life });
ck('Live: $90, no sale, no sign-up → pause', j.verdict === 'pause' && /no sale or sign-up/.test(j.text), j.text);
j = L.judge({ kind: 'purchase', status: 'ACTIVE', dailyCents: 3000, d3: { ...base, leads: 3 }, life });
ck('Live: a few leads are not enough → pause', j.verdict === 'pause' && /3 leads/.test(j.text), j.text);
j = L.judge({ kind: 'purchase', status: 'ACTIVE', dailyCents: 3000, d3: { ...base, revenue_cents: 9000, purchases: 1, leads: 100 }, life });
ck('Live: sign-ups never turn a keep into a raise', j.verdict === 'hold', j.text);

say(bad ? `-- ${bad} failed` : '-- all passed');
process.exit(bad ? 1 : 0);
