// "Let the month forecast shape the morning rules" (Ads › Safety net › settings). OFF by default: nothing changes until a director switches it on.
// When ON and the month is short of covering its running costs (posture "protect", lib/ops/forecastmath.js), the morning rules raise NO budget unless the ad set's adjusted return is at least
// MIN_RETURN (a conservative line, editable below). Turning things off and everything else is unchanged, and so are the three locks (OPS_LIVE, META_ADS_LIVE, Make's Ad Agent OFF).
// Kept in the ads_settings table under one key. Pure helpers here; the posture itself is worked out by lib/ops/forecast.js and passed in.
import { peekRows, createRow, updateRow } from './adsstore.js';

export const RULES_KEY = 'forecast_rules';
export const MIN_RETURN = 2.0;   // while the month is short, only an ad set returning at least this (adjusted for real sales) may be raised
export const SHORT_REASON = 'month is short of covering its costs';
const DEFAULTS = { on: false, min_return: MIN_RETURN };

export async function getForecastRules() {
  try { const r = (await peekRows('settings', { key: RULES_KEY }, { limit: 1 }))[0]; return { ...DEFAULTS, ...(r?.value || {}) }; } catch { return { ...DEFAULTS }; }
}
// values: { on, min_return }; every change goes on the Change Log through `log`
export async function saveForecastRules(values, who, log = async () => {}) {
  const have = await getForecastRules(), next = { ...have };
  if ('on' in values) next.on = values.on === true || values.on === 'true';
  if ('min_return' in values) {
    const n = Number(values.min_return);
    if (!Number.isFinite(n) || n < 1 || n > 20) throw Object.assign(new Error('“Raise only above” needs a number from 1 to 20.'), { user: true });
    next.min_return = n;
  }
  const changed = Object.keys(DEFAULTS).filter(k => next[k] !== have[k]);
  if (!changed.length) return { ...next, changed };
  const r = (await peekRows('settings', { key: RULES_KEY }, { limit: 1 }))[0];
  if (r) await updateRow('settings', r.id, { value: next, updated_by: who }); else await createRow('settings', { key: RULES_KEY, value: next, updated_by: who });
  const show = (k, v) => (k === 'on' ? (v ? 'on' : 'off') : `${v}×`);
  for (const k of changed) await log(who, 'Ads: safety net', 'Month forecast and the morning rules', k === 'on' ? 'Let the month forecast shape the morning rules' : 'Raise only above (return)', show(k, have[k]), show(k, next[k]));
  return { ...next, changed };
}

// What the morning rules are told: { on, protect, min_return, band, reasons } or null when the setting is off. A posture that couldn't be worked out never holds anything back.
export function shapeOf(setting, posture) {
  if (!setting?.on) return null;
  if (!posture) return { on: true, protect: false, unavailable: true, min_return: setting.min_return, reasons: [] };
  return { on: true, protect: posture.state === 'protect', min_return: setting.min_return, band: posture.band, reasons: posture.reasons };
}
export const shapeNote = shape => !shape ? '' : shape.unavailable ? 'The month forecast could not be worked out this morning, so it did not change what the rules do.'
  : shape.protect ? `The month is short of covering its costs, so the rules raised no budget unless the ad set’s return was at least ${shape.min_return}×.` : '';
