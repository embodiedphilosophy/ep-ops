// The daily ad digest (Ads PR 3): after the morning rules, one plain-English email for the people who may use Ads (directors and the Ads role): what each running
// campaign did yesterday, and what the rules did, or would have done, each change with a link to its Reverse button. Sent only when there is something to report.
// Built here, sent by the route through the same Resend mail the other digests use; nothing in this file sends.
import { conversionWords } from './adsconversions.js';
import { resultTotals, listRows } from './adsstore.js';
import { nyDate, addDays } from './adssync.js';
import { valueOf, usd } from './adsrules.js';
import { realSentence } from './adsrealsales.js';
import { leadsSentence } from './adsrealleads.js';
import { readPageVisits, visitsFor, visitLines } from './pagevisits.js';
import { layout, button, esc } from './email.js';
import { widenText } from './floormath.js';

export const adsRecipients = team => [...new Set((team || []).filter(m => m.email && (m.director || (m.roles || []).some(r => /^ads$/i.test(String(r).trim())))).map(m => m.email.trim().toLowerCase()))];

const yesterdayText = (c, t) => {
  if (!t.spend) return 'Nothing was spent yesterday.';
  const part = c.goal === 'Lead' ? `${t.leads} lead${t.leads === 1 ? '' : 's'}` : `${t.purchases} purchase${t.purchases === 1 ? '' : 's'}`, v = valueOf(c.goal === 'Lead' ? 'cpl' : 'roas', t);
  const signups = c.goal === 'Lead' ? '' : conversionWords(t);   // sign-ups that are not a sale yet (lib/ops/adsconversions.js)
  return `Yesterday it spent ${usd(t.spend)} and brought ${part}${signups ? ` and ${signups}` : ''}${v == null ? '' : c.goal === 'Lead' ? (v === Infinity ? '' : `, ${usd(Math.round(v * 100))} a lead`) : `, a return on ad spend of ${+v.toFixed(2)}×`}.`;
};

// run: what runMorningRules returned. Returns null when there is nothing to report.
// The revenue floor's part of the digest (lib/ops/floormath.js adsViewOf + the strongest Room to widen offers). Information only: the rules are unchanged.
const floorBlock = f => {
  if (!f?.view) return '';
  const v = f.view, list = widenText(f.widen);
  if (v.status === 'behind') return `<div style="background:#F4E3C4;padding:10px 12px;margin:0 0 12px"><p style="margin:0 0 6px"><b>The month is behind the revenue floor.</b> ${esc(v.headline)}</p>`
    + `<p style="margin:0 0 6px">The ads must bring about ${esc(usd(Math.round(v.ads_must_bring || 0) * 100))} this month and have brought ${esc(usd(Math.round(v.brought_so_far || 0) * 100))} so far. ${esc(v.spend_needed?.message || '')}</p>`
    + (list.length ? `<p style="margin:0 0 4px">Strongest room to widen, to look at first:</p><ul style="margin:0 0 6px">${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p style="margin:0 0 6px">No running offer has enough evidence to suggest widening yet.</p>')
    + '<p style="margin:0;color:#6b6358">Nothing changes by itself: the 1.2× turn-off and 1.5× raise rules are as they were.</p></div>';
  return `<p style="margin:0 0 12px;color:#3a342b"><b>Revenue floor:</b> ${esc(v.headline)}${v.status === 'ahead' || v.status === 'on_pace' ? ' Nothing changes.' : ''}</p>`;
};

export async function buildDigest({ run, base, now = new Date(), floor = null }) {
  const pvCache = new Map();   // page visits: one Vercel read for the whole digest (shown only)
  const yday = addDays(nyDate(now), -1), sections = [];
  const live = (await listRows('campaigns').catch(() => [])).filter(c => ['live', 'paused'].includes(c.status));
  for (const c of live) {
    const t = (await resultTotals({ campaignId: c.id, since: yday, until: yday })).reduce((n, r) => ({ spend: n.spend + r.spend_cents, revenue: n.revenue + r.revenue_cents, purchases: n.purchases + r.purchases, leads: n.leads + r.leads, registrations: n.registrations + (r.registrations || 0), trials: n.trials + (r.trials || 0) }), { spend: 0, revenue: 0, purchases: 0, leads: 0, registrations: 0, trials: 0 });
    const rc = run.campaigns.find(x => x.id === c.id), ds = rc?.decisions || [], changes = ds.filter(d => d.kind !== 'hold'), held = ds.length - changes.length;
    if (!t.spend && !changes.length) continue;
    sections.push({ id: c.id, name: c.name, yesterday: yesterdayText(c, t), spent_cents: t.spend, held, real: rc?.real ? realSentence(rc.real, run.real?.window ? `${run.real.window.from} to ${run.real.window.to}` : 'the last 3 full days') : '',
      page: await (async () => { const wk = (await resultTotals({ campaignId: c.id, since: addDays(yday, -6), until: yday })).reduce((n, r) => n + (r.clicks || 0), 0); const v = visitsFor(await readPageVisits({ from: addDays(yday, -6), to: yday, cache: pvCache }), { tag: c.utm?.utm_campaign, metaId: c.meta_campaign_id, meta: { clicks: wk } }); return v.found ? visitLines(v, 'the last 7 days').join(' ') : ''; })(),   // only when there is something to say
      leads: rc?.real_leads ? leadsSentence(rc.real_leads, run.real_leads?.window ? `${run.real_leads.window.from} to ${run.real_leads.window.to}` : 'the last 3 full days') : '',
      changes: changes.map(d => ({ id: d.id, applied: d.applied, failed: d.failed, text: `${d.applied || d.failed ? '' : '(Dry run, nothing changed) '}${d.detail}`, reverse: d.applied && d.id ? `${base}/ops/ads/${c.id}#change-${d.id}` : '' })) });
  }
  if (!sections.length && floor?.view?.status !== 'behind') return null;
  const made = sections.flatMap(s => s.changes).filter(x => x.applied).length, would = sections.flatMap(s => s.changes).filter(x => !x.applied).length, spent = sections.reduce((n, s) => n + s.spent_cents, 0);
  const subject = !sections.length ? 'Ads: the month is behind the revenue floor' : made ? `Ads this morning: ${made} change${made === 1 ? '' : 's'} made by the rules` : would ? `Ads this morning: ${would} change${would === 1 ? '' : 's'} the rules would have made (dry run)` : `Ads yesterday: ${usd(spent)} spent`;
  const body = floorBlock(floor) + (run.locks && !run.locks.open && would ? `<p style="background:#F4E3C4;padding:10px 12px"><b>${esc(run.locks.text)}.</b> These are what Ops’ rules would have done, shown beside Make’s Ad Agent.</p>` : '')
    + sections.map(s => `<h2 style="font-size:18px;margin:18px 0 4px"><a href="${esc(`${base}/ops/ads/${s.id}`)}" style="color:#1E1A14">${esc(s.name)}</a></h2><p style="margin:0 0 6px">${esc(s.yesterday)}</p>`
      + (s.changes.length ? `<ul>${s.changes.map(x => `<li>${esc(x.text)}${x.reverse ? ` <a href="${esc(x.reverse)}">Reverse</a>` : ''}</li>`).join('')}</ul>` : '')
      + (s.real ? `<p style="margin:0 0 6px"><b>Real sales:</b> ${esc(s.real)}</p>` : '')
      + (s.leads ? `<p style="margin:0 0 6px"><b>Real leads:</b> ${esc(s.leads)}</p>` : '')
      + (s.page ? `<p style="margin:0 0 6px"><b>From click to page:</b> ${esc(s.page)}</p>` : '')
      + (s.held ? `<p style="margin:0;color:#6b6358">${s.held} ad set${s.held === 1 ? ' was' : 's were'} left as ${s.held === 1 ? 'it was' : 'they were'}.</p>` : '')).join('')
    + button(`${base}/ops/ads`, 'Open Ads');
  return { subject, sections, html: layout(subject, body), made, would };
}
