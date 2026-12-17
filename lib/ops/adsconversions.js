// What a sign-up is worth, so the morning rules don't turn off an ad set that brings sign-ups but no sale yet (Jake, 15 Dec 2026).
// A sales campaign used to be judged on purchase value alone: an ad set bringing quiz completions, free-lesson sign-ups, event registrations or Meditation Pass trials,
// but no purchase in three days, read as 0× and was turned off. Now each of those conversions carries a value a director sets in Ad Campaigns › Rules & automation, and:
//   - a TURN-OFF is judged on the return WITH conversions (purchase value + conversions × their values, over spend), so sign-ups keep an ad set on;
//   - a RAISE still needs real sales (the return without conversions, as before): budgets are never raised on estimated values.
// Lead campaigns (judged on cost per lead) are unchanged. Checkouts started are counted and shown, but carry no value.
// Pure, apart from reading and saving the values (ads_settings, key `conversion_values`).
import { readSettingValue, writeSetting } from './alerts.js';

export const KEY = 'conversion_values';
export const KINDS = [
  { key: 'leads', field: 'lead_cents', one: 'lead', many: 'leads', what: 'Quiz completions and free-lesson sign-ups (Meta’s Lead event)' },
  { key: 'registrations', field: 'registration_cents', one: 'registration', many: 'registrations', what: 'Event and free registrations (CompleteRegistration)' },
  { key: 'trials', field: 'trial_cents', one: 'trial', many: 'trials', what: 'Meditation Pass free trials (StartTrial)' },
];
export const DEFAULT_VALUES = { lead_cents: 300, registration_cents: 200, trial_cents: 500 };   // Jake, 15 Dec 2026: $3 a lead, $2 a registration, $5 a trial
const MAX_CENTS = 50000;   // $500: anything above is a typo

const clean = v => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= MAX_CENTS ? n : null; };
// The values in force: what was saved, else the defaults (a saved value that is not a sensible amount falls back to its default)
export function valuesOf(saved) {
  const s = saved && typeof saved === 'object' ? saved : {};
  return Object.fromEntries(Object.keys(DEFAULT_VALUES).map(k => [k, clean(s[k]) ?? DEFAULT_VALUES[k]]));
}
export async function readConversionValues() {
  const s = (await readSettingValue(KEY, null).catch(() => null)) || {};
  return { ...valuesOf(s), set: !!s.at, by_who: s.by_who || '', at: s.at || '' };
}
// Directors only (the API checks). values: dollars or cents? Cents, whole numbers, 0 to $500. Logs one Change Log line per value that changed.
export async function setConversionValues({ values, who, now = new Date(), log = async () => {} }) {
  const before = await readConversionValues(), next = {};
  for (const k of Object.keys(DEFAULT_VALUES)) {
    if (!(k in (values || {}))) { next[k] = before[k]; continue; }
    const c = clean(values[k]);
    if (c == null) throw Object.assign(new Error('Each value is an amount between $0 and $500.'), { user: true });
    next[k] = c;
  }
  await writeSetting(KEY, { ...next, by_who: who, at: now.toISOString() }, who);
  for (const k of Object.keys(next)) if (next[k] !== before[k]) await log(who, 'Ads settings', 'What a sign-up is worth', k.replace('_cents', ''), usd(before[k]), usd(next[k]));
  return { ...next, set: true, by_who: who, at: now.toISOString() };
}

// The value of a stretch's conversions, in cents. t: totals with leads, registrations, trials (missing = 0, as in rows saved before these were counted).
export const conversionCents = (t, v) => KINDS.reduce((n, k) => n + (Number(t?.[k.key]) || 0) * (v?.[k.field] || 0), 0);
// "12 leads and 3 trials" (only the kinds there were), or ''
export function conversionWords(t) {
  const parts = KINDS.filter(k => Number(t?.[k.key]) > 0).map(k => `${t[k.key]} ${t[k.key] === 1 ? k.one : k.many}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0] || '';
}

const usd = c => '$' + ((c || 0) / 100).toFixed(2).replace(/\.00$/, '');
