// Ad Campaigns' "check on the ads" (Dec 17 2026, Jake: the page had become too complicated). One question first, "do the ads
// need me?", answered from what Ops already reads: the plan (Ads Schedule rows, lib/ops/adscalendar.js toCampaign), Meta as
// Live in Meta sees it (lib/ops/adslive.js liveView) and the pay-what-you-can windows. Pure: no network, so
// scripts/ops-test/ads-next.mjs checks it by hand.
//
// The order of what needs doing is the order a person should do it in:
//   1. a running campaign Meta flags (rejected ad, no end date…): money is being spent badly right now
//   2. an ad set the morning rules would pause, when nobody runs the rules (people press the buttons)
//   3. a campaign that should have started and isn't running in Meta
//   4. new ad creative (uploaded pictures and videos nobody has used or set aside yet)
//   5. a campaign starting within two weeks that isn't built in Meta yet, soonest first
// Decisions Ops proposes (run a week longer, fail early…) are counted too; the page shows them with their own buttons.

import { isPlanned, isBuilt, needsFor, shortDay, addDays } from './marketing.js';

export const SOON_DAYS = 14;      // a campaign starting within this many days and not built is a to-do
const AHEAD_DAYS = 42;     // "Coming up" looks six weeks ahead
const SALES_AIM = 1.5;     // the return the strategy aims for

const plain = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const daysTo = (d, today) => Math.round((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 864e5);
const money = c => `$${((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

// The Meta campaign a row of the plan is: by its Meta id, else by name. The plan says "PWYC 1: Śiva Sūtras" where Meta says
// "EP — On Demand PWYC — Oct 2026 — Śiva Sūtras", and "Meditation Resolution (MR27)" where Meta says "… — Sales (MR27)".
export function liveFor(c, live = []) {
  if (c.metaId) { const m = live.find(x => String(x.id) === String(c.metaId)); if (m) return m; }
  const code = (String(c.campaign).match(/\(([A-Za-z0-9]{3,})\)/) || [])[1];
  if (code) { const m = live.find(x => new RegExp(`\\(${code}\\)`, 'i').test(x.name)); if (m) return m; }
  const core = plain(String(c.campaign).replace(/^pwyc\s*\d+\s*:/i, '').replace(/\([^)]*\)/g, ''));
  if (core.length < 5) return null;
  return live.find(x => plain(x.name).includes(core)) || null;
}

// One word for how a running campaign is doing, from its ad sets' morning verdicts (adslive.js judge)
// With no ad set verdicts yet (before the first hourly read of ad set numbers), the campaign's own seven days stand in, on the same lines.
export function stateOf(c, rules = {}) {
  const v = (c.adsets || []).map(s => s.rule?.verdict).filter(Boolean);
  const m = c.w?.measure;
  if (!v.length && m?.value != null && (m.type === 'roas' || m.type === 'cpl')) {
    const good = m.type === 'roas' ? m.value >= (rules.raise_at || 1.5) : m.value <= (rules.lead_raise_at_cents || 150);
    const bad = m.type === 'roas' ? m.value < (rules.pause_below || 1.2) : m.value > (rules.lead_off_above_cents || 400);
    const said = m.type === 'roas' ? `${m.value.toFixed(2)}× back` : `${money(Math.round(m.value))} a lead`;
    return bad ? { word: 'Losing money', tone: 'risk', text: `${said} over seven days.` } : good ? { word: 'Doing well', tone: 'ok', text: `${said} over seven days.` } : { word: 'Steady', tone: '', text: `${said} over seven days.` };
  }
  if (v.includes('pause')) return { word: 'Losing money', tone: 'risk', text: (c.adsets.find(s => s.rule?.verdict === 'pause') || {}).rule.text };
  if (v.includes('raise')) return { word: 'Doing well', tone: 'ok', text: 'Its budget goes up by itself.' };
  if (v.includes('ceiling')) return { word: 'Doing well', tone: 'ok', text: 'Already at the most it may spend a day.' };
  if (v.length && v.every(x => x === 'early')) return { word: 'Too early to tell', tone: '', text: 'It hasn’t spent enough to judge yet.' };
  if (v.includes('hold')) return { word: 'Steady', tone: '', text: 'Left as it is.' };
  return { word: 'Not judged', tone: '', text: 'The rules only judge sales and lead campaigns.' };
}

export function adsCheck({ campaigns = [], live = null, windows = [], proposals = 0, today, planOk = true, fresh = [] }) {
  const meta = live?.campaigns || [], running = meta.filter(c => c.running);
  const rulesByPeople = live?.rules_by === 'nobody';
  const todo = [];

  for (const c of running) {
    if (c.needs?.length) todo.push({ key: `needs-${c.id}`, tone: 'risk', title: `${c.name}: ${c.needs[0]}`, why: c.needs.length > 1 ? `And ${c.needs.length - 1} more thing${c.needs.length > 2 ? 's' : ''}. It is spending money while this is wrong.` : 'It is spending money while this is wrong.', href: '/ops/campaigns?view=live', button: 'Fix it in Live in Meta' });
    const losing = (c.adsets || []).filter(s => s.rule?.verdict === 'pause');
    if (losing.length && rulesByPeople) todo.push({ key: `pause-${c.id}`, tone: 'risk', title: `Pause ${losing.length === 1 ? `“${losing[0].name}”` : `${losing.length} ad sets`} in ${c.name}`, why: losing[0].rule.text.replace(/^Pause:\s*/, ''), href: '/ops/campaigns?view=live', button: 'Pause it' });
  }

  const plan = campaigns.filter(c => c.campaign);
  // Without Meta, a campaign past its start can't be told apart from one running: say nothing rather than a false alarm
  const inMeta = c => { const m = liveFor(c, meta); return m && m.running ? m : null; };
  const late = !live ? [] : plan.filter(c => c.starts && c.starts < today && (!c.ends || c.ends >= today) && isPlanned(c) && !inMeta(c));
  for (const c of late) todo.push({ key: `late-${c.row}`, tone: 'risk', title: `${c.campaign} should have started ${shortDay(c.starts)}`, why: isBuilt(c) ? 'It’s built in Meta but not running. Switch it on, or move its dates.' : 'It isn’t built in Meta. Build it now, or move its dates in the plan.', href: isBuilt(c) ? '/ops/campaigns?view=live' : '/ops/campaigns?view=campaigns', button: isBuilt(c) ? 'Switch it on' : 'Build it', alt: { href: `/ops/campaigns?view=calendar#r${c.row}`, text: 'Move its dates' } });

  // New pictures and videos uploaded in Ad creative that nobody has used or set aside yet
  if (fresh.length) {
    const pics = fresh.filter(u => u.kind !== 'video').length, vids = fresh.length - pics, from = [...new Set(fresh.map(u => u.uploaded_by).filter(Boolean))];
    const what = [pics && `${pics} picture${pics === 1 ? '' : 's'}`, vids && `${vids} video${vids === 1 ? '' : 's'}`].filter(Boolean).join(' and ');
    const fors = [...new Set(fresh.map(u => u.for_campaign).filter(Boolean))];
    todo.push({ key: 'creative', tone: 'soon', title: `New ad creative: ${what}${from.length ? ` from ${from.join(' and ')}` : ''}`, why: `${fors.length ? `For ${fors.join(', ')}. ` : ''}Use ${fresh.length === 1 ? 'it' : 'them'} in a campaign, or set aside what won’t be used.`, href: '/ops/publish?view=library&s=ads', button: 'See them' });
  }
  const soon = plan.filter(c => c.starts && c.starts >= today && c.starts <= addDays(today, SOON_DAYS) && isPlanned(c) && !isBuilt(c) && !inMeta(c))
    .sort((a, b) => a.starts.localeCompare(b.starts));
  for (const c of soon) {
    const missing = needsFor(c, windows).filter(n => !n.done && !n.info).map(n => n.text[0].toLowerCase() + n.text.slice(1));
    const n = daysTo(c.starts, today);
    todo.push({ key: `build-${c.row}`, tone: n <= 5 ? 'risk' : 'soon', title: `Build ${c.campaign}`, why: `Starts ${n === 0 ? 'today' : n === 1 ? 'tomorrow' : `in ${n} days (${shortDay(c.starts)})`}. Still to do: ${missing.join(', ')}.`, href: '/ops/campaigns?view=campaigns', button: 'Build it' });
  }

  // How the money is doing over seven days, against the aims (sales 1.5× back; a lead at or under the raise line)
  const sum = (list, f) => list.reduce((t, c) => t + (f(c) || 0), 0);
  const sales = running.filter(c => c.kind === 'purchase'), leads = running.filter(c => c.kind === 'lead');
  const salesSpend = sum(sales, c => c.w?.spend_cents), revenue = sum(sales, c => c.w?.revenue_cents);
  const leadSpend = sum(leads, c => c.w?.spend_cents), leadCount = sum(leads, c => c.w?.leads);
  const ret = salesSpend >= 500 ? revenue / salesSpend : null, cpl = leadCount ? leadSpend / leadCount : null;
  const leadAim = live?.rules?.lead_raise_at_cents || 200;
  const numbers = {
    spend: { text: money(sum(running, c => c.w?.spend_cents)), sub: `on ${running.length} running campaign${running.length === 1 ? '' : 's'}, last 7 days` },
    sales: ret == null ? null : { text: `${ret.toFixed(2)}×`, sub: `back on sales ads · aim ${SALES_AIM}×`, tone: ret >= SALES_AIM ? 'ok' : ret < (live?.rules?.pause_below || 1.2) ? 'risk' : '' },
    leads: cpl == null ? null : { text: `${money(Math.round(cpl))}`, sub: `a lead · aim ${money(leadAim)} or less`, tone: cpl <= leadAim ? 'ok' : cpl > (live?.rules?.lead_off_above_cents || 400) ? 'risk' : '' },
  };

  const urgent = todo.filter(t => t.tone === 'risk').length, total = todo.length + proposals;
  const blind = !live || !planOk;
  const headline = !planOk && !total ? 'Couldn’t read the plan just now' : !live && !total ? 'Couldn’t read Meta just now' : total === 0 ? 'Nothing needs you today' : `${total} thing${total === 1 ? '' : 's'} need${total === 1 ? 's' : ''} you`;
  const sub = blind ? `${total ? 'These are what Ops could see. ' : ''}${!planOk ? 'The plan (the Ads Schedule tab)' : 'Meta'} didn’t answer, so there may be more. Try again in a few minutes.`
    : total === 0 ? (running.length ? 'Everything running is being looked after by the morning rules. Check again tomorrow.' : 'Nothing is running, and nothing is due to start in the next two weeks.')
      : urgent ? 'Start at the top: the first ones cost money while they wait.' : 'Nothing is urgent. Do these before their start dates.';

  const ahead = plan.filter(c => c.starts && c.starts >= today && c.starts <= addDays(today, AHEAD_DAYS) && isPlanned(c) && !inMeta(c))
    .sort((a, b) => a.starts.localeCompare(b.starts))
    .map(c => { const left = needsFor(c, windows).filter(n => !n.done && !n.info); return { ...c, ready: !left.length, left: left.length, in: daysTo(c.starts, today) }; });

  return { headline, sub, tone: blind && !total ? '' : total === 0 ? 'ok' : urgent ? 'risk' : 'soon', todo, numbers,
    running: running.map(c => ({ ...c, state: stateOf(c, live?.rules) })), ahead, quietlyRunning: plan.filter(c => isPlanned(c) && inMeta(c)).map(c => c.campaign) };
}
