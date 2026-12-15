// Launch results, the reading side: gathers what one launch needs (its emails and Kit's totals, its ad campaigns and Meta's numbers, the sales from the revenue sheet), hands it to buildResults()
// in lib/ops/launchresults.js, and takes the money out for people who may not see it. READ ONLY everywhere. Light, cached reads (the sheet 5 minutes, Meta 5 minutes in this process).
import { launchRows } from './launches';
import { planRows } from './emailplan';
import { readPlain } from './store';
import { kitSnapshot } from './emailkit';
import { kitStatsFor, etDay, eventIdsOf } from '../kit';
import { todayET } from '../events';
import { adsTablesExist, peekRows } from './adsstore.js';
import { dbReason } from './adsdb.js';
import { hasToken, listAllCampaigns, getAccountInsights } from './meta-ads.js';
import { readLaunchSales, buildResults } from './launchresults.js';
import { launchTag, slug } from './utmtag.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/, day10 = v => (v instanceof Date ? v.toISOString() : String(v || '')).slice(0, 10);
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'for', 'ep']);
const words = s => slug(s).split('-').filter(w => w && !STOP.has(w));
// A Meta campaign belongs to a launch when every word of the launch's name is in the campaign's name ("Cyber Week · The Open Library" and "EP — Cyber Week 2026 — The Open Library (CM26)")
export const nameMatches = (launchName, campaignName) => { const l = words(launchName), c = new Set(words(campaignName)); return l.length >= 2 && l.every(w => c.has(w)); };
const codeOf = name => (String(name || '').match(/\(([A-Za-z0-9]{2,10})\)\s*$/) || [])[1]?.toLowerCase() || '';

let metaKept = null;   // { key, at, value }: Meta's campaign list and daily results for a window, 5 minutes
async function metaWindow(from, to, now) {
  const key = `${from}|${to}`;
  if (metaKept && metaKept.key === key && now - metaKept.at < 5 * 60e3) return metaKept.value;
  if (!hasToken()) return { ok: false, notConnected: true, reason: 'Meta isn’t connected yet, so ad spend isn’t included.' };
  const [list, ins] = await Promise.all([listAllCampaigns(), getAccountInsights({ level: 'campaign', since: from, until: to })]);
  if (!list.ok || !ins.ok) return { ok: false, reason: 'Meta didn’t answer just now, so ad spend from Meta’s own account isn’t included. Try again in a minute.' };
  const value = { ok: true, campaigns: list.data || [], rows: ins.rows || [], at: new Date(now).toISOString() };
  metaKept = { key, at: now, value };
  return value;
}
const total = rows => rows.reduce((t, r) => ({ spend_cents: t.spend_cents + (r.spend_cents || 0), impressions: t.impressions + (r.impressions || 0), clicks: t.clicks + (r.clicks || 0), purchases: t.purchases + (r.purchases || 0), revenue_cents: t.revenue_cents + (r.revenue_cents || 0) }), { spend_cents: 0, impressions: 0, clicks: 0, purchases: 0, revenue_cents: 0 });
const daily = rows => { const m = new Map(); for (const r of rows) m.set(r.day, (m.get(r.day) || 0) + (r.spend_cents || 0)); return [...m].map(([d, spend_cents]) => ({ day: d, spend_cents })); };

// Ops-made campaigns of this launch (Meta's numbers from the hourly sync) → { campaigns, note, as_of }
async function opsList(launch) {
  try { return (await adsTablesExist()) ? { rows: (await peekRows('campaigns', { launch_id: launch.id }, { limit: 50 })).filter(c => c.status !== 'draft') } : { rows: [] }; }
  catch (e) { return { rows: [], note: `Ad numbers made in Ops couldn’t be read (${dbReason(e)}).` }; }
}
async function opsAds(cs, from, to) {
  try {
    const out = []; let as_of = '';
    for (const c of cs) {
      const res = (await peekRows('results', { campaign_id: c.id }, { limit: 5000 })).map(r => ({ ...r, day: day10(r.date) })).filter(r => r.day >= from && r.day <= to);
      for (const r of res) { const at = r.synced_at ? new Date(r.synced_at).toISOString() : ''; if (at > as_of) as_of = at; }
      const sets = await peekRows('adsets', { campaign_id: c.id }, { limit: 20 }), setRows = res.filter(r => !r.ad_id && r.adset_id);
      out.push({ key: `ops:${c.id}`, name: c.name, made_in_ops: true, status: c.status, tags: [String(c.utm?.utm_campaign || '').trim().toLowerCase()].filter(Boolean), ...total(setRows), daily: daily(setRows),
        adsets: sets.map(a => ({ name: a.audience_name || a.label || 'Ad set', ...total(setRows.filter(r => r.adset_id === a.id)) })), metaId: c.meta_campaign_id || '' });
    }
    return { campaigns: out, as_of };
  } catch (e) { return { campaigns: [], as_of: '', note: `Ad numbers made in Ops couldn’t be read (${dbReason(e)}).` }; }
}

// The Meta campaigns of the Ad calendar rows linked to the launch (its Ads lane), so ads made before the launch existed in Ops count too
async function linkedMetaIds(launch) {
  if (!launch.ads?.length) return new Set();
  const t = await readPlain('Ads Schedule', { light: true }).catch(() => null);
  return new Set((t?.rows || []).map(r => r.values).filter(v => launch.ads.includes(String(v.campaign || '').trim())).map(v => String(v.meta_campaign_id || '').trim()).filter(Boolean));
}

export async function launchResults({ id, from: qFrom = '', to: qTo = '', now = new Date(), money = false, fresh = false } = {}) {
  const launch = (await launchRows()).find(l => l.id === id);
  if (!launch) return { status: 404, error: 'No such launch' };
  const today = todayET(), plan = (await planRows({ light: true }).catch(() => [])).map(r => r.values).filter(v => v.launch_id === id && v.status !== 'Not needed');
  const snap = await kitSnapshot({ fresh }), byId = new Map((snap.broadcasts || []).map(b => [String(b.id), b]));
  const emails = plan.map(v => { const b = byId.get(String(v.kit_id || '')); return { id: v.id, kit_id: String(v.kit_id || ''), name: v.subject || v.step || 'Email', day: b?.published_at ? etDay(b.published_at) : v.planned_date || '', state: b?.published_at ? 'sent' : v.status === 'Scheduled' || b?.send_at ? 'scheduled' : 'planned' }; });
  const planned = new Set(emails.map(e => e.kit_id).filter(Boolean));
  if (launch.event_id) for (const b of snap.broadcasts || []) if (!planned.has(String(b.id)) && eventIdsOf(b).includes(String(launch.event_id).toUpperCase()) && b.published_at) emails.push({ id: `K${b.id}`, kit_id: String(b.id), name: b.subject || 'Email', day: etDay(b.published_at), state: 'sent' });
  const sentIds = emails.filter(e => e.state === 'sent' && e.kit_id).map(e => e.kit_id);
  const kitSt = snap.error && !(snap.broadcasts || []).length ? { stats: {}, failed: sentIds.length } : await kitStatsFor(sentIds).catch(() => ({ stats: {}, failed: sentIds.length }));
  for (const e of emails) e.stats = kitSt.stats[e.kit_id] || null;
  // the window: the launch's own dates, its emails and its ad campaigns' dates, unless the page asks for another
  const dates = [...Object.values(launch.dates || {}), ...emails.map(e => e.day), ...launch.steps.map(s => s.date)].filter(d => DATE.test(d || '')).sort();
  const list = money ? await opsList(launch) : { rows: [] };
  dates.push(...list.rows.flatMap(c => [day10(c.start_date), day10(c.end_date)]).filter(d => DATE.test(d))); dates.sort();
  const from = DATE.test(qFrom) ? qFrom : dates[0] || today, to = DATE.test(qTo) ? qTo : dates[dates.length - 1] || today;
  const window = { from, to: to < from ? from : to }, notes = [];
  const ops = list.note ? { campaigns: [], as_of: '', note: list.note } : await opsAds(list.rows, window.from, window.to);
  if (ops.note) notes.push(ops.note);
  const meta = money ? await metaWindow(window.from, window.to > today ? today : window.to, now.getTime()).catch(() => ({ ok: false, reason: 'Meta didn’t answer just now, so ad spend from Meta’s own account isn’t included. Try again in a minute.' })) : { ok: true, campaigns: [], rows: [] };
  const campaigns = [...ops.campaigns];
  if (meta.ok) {
    const opsMeta = new Set(ops.campaigns.map(c => c.metaId).filter(Boolean)), linked = money ? await linkedMetaIds(launch) : new Set();
    for (const c of meta.campaigns) {
      if (opsMeta.has(c.id) || !(linked.has(String(c.id)) || nameMatches(launch.name, c.name))) continue;
      const rows = meta.rows.filter(r => r.campaign_id === c.id).map(r => ({ ...r, day: day10(r.date) }));
      campaigns.push({ key: `meta:${c.id}`, name: c.name, made_in_ops: false, status: c.effective_status || '', tags: [slug(c.name), codeOf(c.name)].filter(Boolean), ...total(rows), daily: daily(rows), adsets: [] });
    }
  } else if (money && meta.reason) notes.push(meta.reason);
  const ledger = money ? await readLaunchSales({ from: window.from, to: window.to, now, fresh }) : { ok: false, sales: [] };
  const out = buildResults({ launch, window, today, emails, ads: { campaigns }, ledger, kit: { ok: !snap.error || !!(snap.broadcasts || []).length, failed: kitSt.failed, error: snap.error || '' }, tags: [launchTag(launch)] });
  out.launch = { id: launch.id, name: launch.name, status: launch.status };
  out.fresh = { sales_read_at: ledger.read_at || '', meta_as_of: meta.at || ops.as_of || '', kit_read_at: snap.at || '' };
  out.sales = { ok: !!ledger.ok, reason: ledger.reason || '', skipped: ledger.skipped || null, columns: ledger.columns || null };
  out.ads_ok = { meta: !!meta.ok, ops_note: ops.note || '' };
  out.notes = notes;
  out.money = !!money;
  return money ? out : forNoMoney(out);
}

// People who may see Kit's numbers but not money (Floss, Irene and the email editors): the emails with recipients, opens and clicks, nothing about revenue or ad cost.
function forNoMoney(o) {
  return { money: false, launch: o.launch, window: o.window, so_far: o.so_far, today: o.today, fresh: { kit_read_at: o.fresh.kit_read_at },
    emails: { rows: o.emails.rows.map(r => ({ id: r.id, name: r.name, day: r.day, state: r.state, recipients: r.recipients, opens: r.opens, clicks: r.clicks })), total: { recipients: o.emails.total.recipients, opens: o.emails.total.opens, clicks: o.emails.total.clicks } },
    stats_unknown: o.stats_unknown, kit: o.kit, notes: [] };
}
