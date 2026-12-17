// Ads › Calendar: the morning auto-start. On a planned campaign's start day, a campaign that is sitting PAUSED in Meta is started, but only if every check passes:
//   - its landing page is live (and, for a pay-what-you-can course, its checkout is inside the page's window and answers),
//   - the pixel saw a visit in the last 24 hours,
//   - starting it keeps the account inside the daily and monthly ceilings a director set (Settings › Safety net). No ceilings set = it waits.
// Otherwise it stays paused and the people who may use Ads are told why. Nothing here runs unless a director switched Auto-start ON (Ad Campaigns › Rules & automation › Auto-start),
// and it only changes Meta through the same gates as the Start and Resume buttons (META_ADS_LIVE=live; the morning job itself needs OPS_LIVE=1).
// Campaigns made in Ops start through startCampaign (its own checks and records); campaigns made in Meta start through the Resume button's code (re-reads Meta first,
// records the change, has Reverse). Every start is on the morning email with a link to stop it.
import { getPixel, pixelFiredWithin, listAllCampaigns, listAllAdSets, getAccountInsights } from './meta-ads.js';
import { actOnCampaign, lookNow } from './adsmanual.js';
import { startCampaign } from './adssend.js';
import { peekRows } from './adsstore.js';
import { readSettingValue, writeSetting, getConfig, ceilingsSet } from './alerts.js';
import { readLandingPages, checkLink, verdict } from './landingpages.js';
import { readPlain, updatePlain, ensureColumns } from './store';
import { toCampaign } from './adscalendar';
import { refreshSite } from './refresh';
import { sendEmail, layout, button, esc } from './email';
import { nyDate } from './adssync.js';
import { SITE } from '@/lib/siteurl';

const KEY = 'autostart';
// Days of the month still to spend, today included
const daysLeftIn = today => new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0)).getUTCDate() - Number(today.slice(8, 10)) + 1;
const usd = c => `$${Math.round(c / 100).toLocaleString('en-US')}`;

export async function readAutostart() {
  const r = (await readSettingValue(KEY, null)) || {};
  return { on: r.on === true, by: r.by || '', at: r.at || '' };
}
export async function setAutostart({ on, who, log = async () => {} }) {
  const was = await readAutostart();
  await writeSetting(KEY, { on: on === true, by: who, at: new Date().toISOString() }, who);
  await log(who, 'Ads settings', 'Auto-start', 'on', was.on ? 'On' : 'Off', on === true ? 'On' : 'Off').catch(() => {});
  return readAutostart();
}

// Campaigns whose day has come: planned or built, with a Meta campaign ID, started on or before today and not yet over
export const dueToday = (rows, today) => rows.map(r => toCampaign(r.values, r.row))
  .filter(c => ['planned', 'built'].includes(c.status) && c.metaId && c.starts && c.starts <= today && (!c.ends || today <= c.ends));

// The money check (pure). committed: what the ads that are on now will spend each day; add: this campaign's daily budget; mtd: spent so far this month; daysLeft: days of
// the month still to spend, today included. Both ceilings must be set, and starting must keep the day and the month inside them.
export function ceilingCheck({ committed, add, mtd, daysLeft, cfg }) {
  if (!ceilingsSet(cfg)) return { ok: false, why: 'The daily and monthly ceilings aren’t both set yet (Ad Campaigns › Rules & automation › Safety net), so nothing starts by itself.' };
  if (!(add > 0)) return { ok: false, why: 'Ops can’t see a daily budget on this campaign, so it can’t tell whether it fits the ceilings.' };
  const day = committed + add, month = mtd + day * Math.max(daysLeft, 1);
  if (day > cfg.daily_ceiling_cents) return { ok: false, why: `With it, the ads would commit ${usd(day)} a day, over your daily ceiling of ${usd(cfg.daily_ceiling_cents)}.` };
  if (month > cfg.monthly_ceiling_cents) return { ok: false, why: `With it, the month would come to about ${usd(month)}, over your monthly ceiling of ${usd(cfg.monthly_ceiling_cents)}.` };
  return { ok: true, why: `Fits the ceilings (${usd(day)} a day committed; about ${usd(month)} for the month).` };
}

// Meta's numbers for the money check → { committed, add, mtd } in cents, or { error }
export async function readMoney({ metaId, today }) {
  const first = `${today.slice(0, 7)}-01`;
  const [camps, sets, ins] = await Promise.all([listAllCampaigns(), listAllAdSets(), getAccountInsights({ level: 'account', since: first, until: today })]);
  if (!camps.ok || !sets.ok || !ins.ok) return { error: 'Ops couldn’t read the account’s budgets from Meta just now.' };
  const on = x => x.effective_status === 'ACTIVE', cents = v => Number(v) || 0;
  const own = id => { const c = camps.data.find(x => x.id === id); return cents(c?.daily_budget) || sets.data.filter(s => s.campaign_id === id).reduce((n, s) => n + cents(s.daily_budget), 0); };
  const live = (id, c) => cents(c.daily_budget) || sets.data.filter(s => s.campaign_id === id && on(s)).reduce((n, s) => n + cents(s.daily_budget), 0);
  const committed = camps.data.filter(on).reduce((n, c) => n + live(c.id, c), 0);
  return { committed, add: own(metaId), mtd: (ins.rows || []).reduce((n, r) => n + (r.spend_cents || 0), 0) };
}

// Everything that has to be true, as a list of plain reasons it isn't (empty = go). deps are overridable for tests.
export async function holdReasons(c, { today, pages, cfg, deps }) {
  const why = [];
  const page = pages.find(p => c.slug && p.slug === c.slug);
  const url = page?.url || (c.landing ? `${SITE}${c.landing}` : '');
  if (!url) why.push('This row has no landing page address (Ads › Calendar), so Ops can’t check the page.');
  else if (!verdict(await deps.check(url, { fresh: true })).ok) why.push(`The landing page isn’t answering yet (${url.replace(/^https?:\/\//, '')}).`);
  if (c.kind === 'pwyc') {
    if (!page) why.push('The website doesn’t list a landing page for this course yet, so its checkout window can’t be checked.');
    else {
      if (page.state !== 'running') why.push(`The checkout isn’t inside its pay-what-you-can window: the page says it is ${page.state === 'upcoming' ? 'not open yet' : page.state}.`);
      if (!page.checkoutUrl) why.push('The page has no checkout link.');
      else if (!verdict(await deps.check(page.checkoutUrl, { fresh: true })).ok) why.push('The checkout link isn’t answering.');
    }
  }
  const px = await deps.pixel();
  if (!pixelFiredWithin(px, 24, deps.now)) why.push('The Meta pixel hasn’t seen a visit in the last 24 hours.');
  const m = await deps.money(c.metaId);
  if (m.error) why.push(m.error);
  else { const k = ceilingCheck({ ...m, daysLeft: daysLeftIn(today), cfg }); if (!k.ok) why.push(k.why); }
  return why;
}

const realDeps = (now, today) => ({
  now: now.getTime(), check: checkLink, pixel: getPixel, money: metaId => readMoney({ metaId, today }),
  // Start through the right door: a campaign Ops made, or one made in Meta
  async start(metaId, who) {
    const made = await peekRows('campaigns', { meta_campaign_id: String(metaId) }, { limit: 1 }).catch(() => []);
    if (made.length) return startCampaign(made[0].id, who);
    const now = await lookNow(metaId);
    if (!now.ok) return now;
    return actOnCampaign({ id: metaId, what: 'resume', seen: { status: now.status }, who });
  },
});

// The morning run. preview: decide and say, change nothing, send nothing. → [{ c, action: 'started' | 'would-start' | 'held', reasons, message? }]
export async function runAutoStart({ now = new Date(), preview = false, deps, pagesIn } = {}) {
  const today = nyDate(now), { rows } = await readPlain('Ads Schedule').catch(() => ({ rows: [] }));
  const due = dueToday(rows, today);
  if (!due.length) return { today, results: [], on: (await readAutostart()).on };
  const on = (await readAutostart()).on, d = deps || realDeps(now, today), cfg = await getConfig();
  const pages = pagesIn || (await readLandingPages()).pages || [];
  const results = [];
  for (const c of due) {
    let reasons = [];
    try { reasons = await holdReasons(c, { today, pages, cfg, deps: d }); } catch (e) { reasons = [`Ops couldn’t finish the checks (${String(e.message || e).slice(0, 80)}).`]; }
    if (reasons.length) { results.push({ c, action: 'held', reasons }); continue; }
    if (!on || preview) { results.push({ c, action: 'would-start', reasons: [], message: on ? 'Passed every check (a preview: nothing was started).' : 'Passed every check. Auto-start is off, so nothing was started.' }); continue; }
    const r = await d.start(c.metaId, 'Morning auto-start').catch(e => ({ ok: false, error: String(e.message || e).slice(0, 120) }));
    if (!r.ok) { results.push({ c, action: 'held', reasons: [r.error || 'Meta didn’t start it.'] }); continue; }
    if (r.dryRun) { results.push({ c, action: 'would-start', reasons: [], message: 'Passed every check. Live changes are off, so Meta wasn’t changed.' }); continue; }
    await ensureColumns('Ads Schedule', ['started']);
    await updatePlain('Ads Schedule', c.row, { status: 'running', started: now.toISOString() }, { who: 'Morning auto-start' });
    results.push({ c, action: 'started', reasons: [], message: r.message || '' });
  }
  if (results.some(r => r.action === 'started') && !preview) { try { refreshSite(); } catch { /* not inside the app (a test): nothing cached to expire */ } }
  return { today, on, results };
}

// The email: only when something started, was held, or would have started
export function startEmail(run, base) {
  const list = run.results; if (!list.length) return null;
  const part = (title, xs, f) => xs.length ? `<h3 style="margin:18px 0 6px">${esc(title)}</h3>${xs.map(f).join('')}` : '';
  const started = list.filter(r => r.action === 'started'), would = list.filter(r => r.action === 'would-start'), held = list.filter(r => r.action === 'held');
  const subject = `Ads ${run.today}: ${started.length} started, ${held.length} held${would.length ? `, ${would.length} would start` : ''}`;
  const html = layout('Ads: planned campaigns this morning',
    part('Started', started, r => `<p><b>${esc(r.c.campaign)}</b> is on.<br><a href="${esc(`${base}/ops/campaigns?view=live`)}">Stop it</a> (Ad Campaigns › Live in Meta, one press)</p>`)
    + part('Would have started (nothing was switched on)', would, r => `<p><b>${esc(r.c.campaign)}</b>. ${esc(r.message)}</p>`)
    + part('Held, still paused', held, r => `<p><b>${esc(r.c.campaign)}</b><br>${r.reasons.map(esc).join('<br>')}</p>`)
    + button(`${base}/ops/campaigns?view=calendar`, 'Open the calendar'));
  return { subject, html };
}
export async function sendStartEmail(run, { to, base }) {
  const m = startEmail(run, base); if (!m || !to.length) return false;
  for (const email of to) await sendEmail({ to: email, subject: m.subject, html: m.html });
  return true;
}
