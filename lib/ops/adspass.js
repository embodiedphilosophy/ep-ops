// Meditation Pass ads (from the Meta ads strategy doc). The Pass campaign is judged on COST PER DROP-IN OR TRIAL, not on
// return: a drop-in is the $9.99 purchase of the next Meditation Monday, a trial is a 7-day free trial start. And every
// week a "This Monday with [teacher]" ad is drafted from the Master Schedule, for a person to approve. Pure rules.
import { readSettingValue, writeSetting } from './alerts.js';
import { SITE } from '@/lib/siteurl';
const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

const money = n => `$${Math.round(n * 100) / 100}`.replace(/\.0+$/, '');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DROPIN = '$9.99'; // the Meditation Monday drop-in price in the doc

// ---- judging ----
// insights: { spend, trials, purchases } for the last 7 days (dollars).
// state: unset (no targets yet) | learning (under the minimum spend) | good (at or under target) | watch (between target and max) | over (above max)
export function judgePass({ insights, settings }) {
  const spend = Number(insights?.spend || 0), trials = Number(insights?.trials || 0), purchases = Number(insights?.purchases || 0);
  const results = trials + purchases, cpa = results ? spend / results : 0;
  const target = Number(settings.target) || 0, max = Number(settings.max) || 0, minSpend = Number(settings.min_spend) || 75;
  // Meta only counts trials once the website sends a StartTrial event; until then results are drop-ins alone
  const trialsMissing = spend >= minSpend && trials === 0;
  const base = { spend, trials, purchases, results, cpa, trialsMissing };
  const line = `${money(spend)} for ${results} drop-in${results === 1 ? '' : 's'} or trial${results === 1 ? '' : 's'}${results ? `, ${money(cpa)} each` : ''}`;
  if (!target || !max) return { ...base, state: 'unset', why: `${line}. Set a target and a most-it-should-cost in Ad Campaigns › Rules & automation to have it judged.` };
  if (spend < minSpend) return { ...base, state: 'learning', why: `${line}. Under ${money(minSpend)} so far, too early to judge.` };
  if (!results || cpa > max) return { ...base, state: 'over', why: `${line}${results ? `, over the ${money(max)} it should cost` : ' (none yet)'}.` };
  if (cpa > target) return { ...base, state: 'watch', why: `${line}, between the ${money(target)} target and the ${money(max)} limit.` };
  return { ...base, state: 'good', why: `${line}, within the ${money(target)} target.` };
}

// ---- the weekly "This Monday with [teacher]" ad ----
// The coming Monday on or after `today` (a Monday counts as itself: not used, because the ad is drafted from Wednesday on)
export function nextMonday(today) {
  const dow = new Date(today + 'T12:00:00Z').getUTCDay(); // 0 Sunday … 6 Saturday
  return addDays(today, ((8 - dow) % 7) || 7);
}
// Drafted from Wednesday to Sunday for the coming Monday (so a missed day is caught the next morning)
export const mondayAdDue = today => [3, 4, 5, 6, 0].includes(new Date(today + 'T12:00:00Z').getUTCDay());

const niceDate = d => `${MONTHS[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}`;
const firstName = s => String(s || '').split(/[,;&]| and /)[0].trim();

// event: the Meditation Monday on the Master Schedule ({ date, teachers, public_title, public_note, time }) → the ad's words
export function mondayAd(event, link = `${SITE}/meditation-pass`) {
  const teacher = firstName(event.teachers), time = String(event.time || '12pm ET').trim(), day = niceDate(event.date);
  const topic = [event.public_title && event.public_title.replace(/^Meditation Mondays?\s*[·:\-–]\s*/i, ''), event.public_note].filter(Boolean).join('. ');
  return {
    date: event.date, teacher, warning: teacher ? '' : 'No teacher is on the Calendar for this Monday yet, so the headline is general. Add the teacher, or decline this one.',
    headline: teacher ? `This Monday with ${teacher}` : 'This Monday: live meditation',
    text: `Meditation Monday, ${day} at ${time}.${topic ? ` ${topic.replace(/\.?$/, '.')}` : ''} Join live for a ${DROPIN} drop-in, or start a 7-day free trial of the Meditation Pass.`,
    link, name: `This Monday with ${teacher || 'the teacher'} (${day})`,
  };
}

// ---- settings (key `pass_ads` in ads_settings: dollars, and Meta IDs) ----
const KEY = 'pass_ads', META_ID = /^[A-Za-z0-9_]{3,40}$/;
export async function readPass() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { target: Number(r.target) || 0, max: Number(r.max) || 0, min_spend: Number(r.min_spend) || 75, template_ad: String(r.template_ad || ''), adset: String(r.adset || ''), by: r.by || '', at: r.at || '' };
}
// → an error in plain words, or ''
export async function savePass(v, { who, log = async () => {} }) {
  const was = await readPass();
  const n = k => (String(v[k] ?? '').trim() === '' ? 0 : Number(v[k]));
  const next = { target: n('target'), max: n('max'), min_spend: n('min_spend') || 75, template_ad: String(v.template_ad || '').trim(), adset: String(v.adset || '').trim() };
  for (const k of ['target', 'max', 'min_spend']) if (!(next[k] >= 0) || next[k] > 10000) return 'Dollar amounts are numbers like 25 or 12.50.';
  if (next.target && next.max && next.max < next.target) return 'The most it should cost can’t be under the target.';
  for (const k of ['template_ad', 'adset']) if (next[k] && !META_ID.test(next[k])) return 'An ad or ad set is the number from Meta (letters and digits only).';
  await writeSetting(KEY, { ...next, by: who, at: new Date().toISOString() }, who);
  const label = { target: 'Pass target cost per drop-in or trial', max: 'Pass most it should cost', min_spend: 'Pass spend before judging', template_ad: 'Monday template ad', adset: 'Meditation Pass ad set' };
  for (const k of Object.keys(label)) if (String(was[k]) !== String(next[k])) await log(who, 'Ads settings', label[k], k, String(was[k]), String(next[k])).catch(() => {});
  return '';
}
