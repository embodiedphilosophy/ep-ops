// Ads › Autonomy, Build 2: what is saved about CAMPAIGNS MADE OUTSIDE OPS that Ops' rules have been asked to look after ("adopted" campaigns).
//
// Where: two small rows of ads_settings (the same key / value table the autonomy controls use), not a table of their own. Why: there are a few dozen campaigns at the most, they are read
// as a whole (the page, the sync and the rules all want the whole list), they are keyed by their Meta id, and a row of ads_settings needs no migration and no new database wake-up.
//   `adoption`        what a DIRECTOR decided, per Meta campaign id: mode (none | recommend | on), the goal worked out from Meta's objective, the rule numbers, the campaign tag, who and when, history.
//   `adoption_state`  what the HOURLY SYNC saw, per Meta campaign id: the campaign's status and budget, its ad sets, the real-sales reading, whether the first 30 days were read.
// Two rows so the sync can never overwrite a director's decision (and the other way round). Nothing here calls Meta.
import { readSettingValue, writeSetting } from './alerts.js';
import { RULE_DEFAULTS } from './adsplan.js';

export const ADOPT_KEY = 'adoption', STATE_KEY = 'adoption_state';
export const MODES = ['none', 'recommend', 'on'];
export const MODE_WORD = { none: 'Not adopted', recommend: 'Recommend only', on: 'On' };
export const START_MIN_SPEND_CENTS = 4000, RAISE_PCT = 20, RAISE_EVERY_HOURS = 48;

// Meta's objective → the goal Ops can judge it on. Sales and purchases are judged on return; leads on cost per lead; anything else has no automatic rules.
export function inferGoal(objective) {
  const o = String(objective || '').toUpperCase();
  if (/SALES|CONVERSIONS|CATALOG|PURCHASE|PRODUCT/.test(o)) return { goal: 'Purchase', why: '' };
  if (/LEAD/.test(o)) return { goal: 'Lead', why: '' };
  if (/TRAFFIC|LINK_CLICKS/.test(o)) return { goal: null, why: 'It sends people to a page, so there is no sale or sign-up to judge it on. Ops has no automatic rules for traffic campaigns.' };
  if (/AWARENESS|REACH|BRAND|VIDEO_VIEWS|IMPRESSIONS/.test(o)) return { goal: null, why: 'It aims to be seen, not to sell, so there is no result to judge it on. Ops has no automatic rules for awareness campaigns.' };
  return { goal: null, why: 'Ops can only judge campaigns that aim for sales or sign-ups, and this one does not.' };
}
export const defaultRule = goal => { const d = RULE_DEFAULTS[goal]; return { metric: d.metric, raise_pct: RAISE_PCT, raise_every_hours: RAISE_EVERY_HOURS, raise_threshold: d.raise_threshold, off_threshold: d.off_threshold, off_min_spend_cents: START_MIN_SPEND_CENTS, ceiling_cents: 0, pause_weakest_after_days: 0 }; };

const norm = raw => ({ campaigns: raw && typeof raw.campaigns === 'object' && raw.campaigns ? raw.campaigns : {} });
export async function readAdoption() { return norm(await readSettingValue(ADOPT_KEY, null)); }
export const writeAdoption = (a, who) => writeSetting(ADOPT_KEY, a, who);
export async function readAdoptState() { const r = (await readSettingValue(STATE_KEY, null)) || {}; return { campaigns: r.campaigns || {}, runs: r.runs || {}, real_at: r.real_at || '' }; }
export const writeAdoptState = (s, who = 'sync') => writeSetting(STATE_KEY, s, who);
// The campaigns Ops looks at (a mode of Recommend only or On)
export const watched = a => Object.values(a.campaigns).filter(c => c.mode === 'recommend' || c.mode === 'on');
// The morning job notes each day it really ran, and in what mode each step was, so the Make comparison only counts days Ops could have said something (30 days kept)
export async function noteRun({ day, modes, adopted }) {
  const s = await readAdoptState();
  s.runs = { ...s.runs, [day]: { modes, adopted } };
  for (const k of Object.keys(s.runs).sort().slice(0, -30)) delete s.runs[k];
  await writeAdoptState(s, 'rules');
}
