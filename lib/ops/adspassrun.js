// The Meditation Pass morning jobs: judge each running Pass campaign on cost per drop-in or trial, and draft the weekly "This Monday with [teacher]" ad.
// Both only PROPOSE (Ads Proposals tab, lib/ops/adsproposals.js); a person approves. Nothing here changes Meta.
import { readPlain } from './store';
import { toCampaign } from './adscalendar';
import { getInsights, hasToken } from './meta-ads.js';
import { addProposal, readProposals } from './adsproposals';
import { judgePass, mondayAd, mondayAdDue, nextMonday, readPass } from './adspass';
import { loadCalendar } from '../calendar';
import { nyDate } from './adssync.js';
import { sendEmail, layout, button, esc } from './email';

const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
async function week(metaId, today) {
  const r = await getInsights({ level: 'campaign', since: addDays(today, -7), until: addDays(today, -1), campaignId: String(metaId) });
  if (!r.ok) throw new Error(r.error || 'insights');
  return { spend: r.rows.reduce((a, x) => a + x.spend_cents, 0) / 100, trials: r.rows.reduce((a, x) => a + x.trials, 0), purchases: r.rows.reduce((a, x) => a + x.purchases, 0) };
}

// → [{ c, state, why, trialsMissing, proposalId? }]. A campaign over its limit becomes ONE pending proposal to pause it (none while one is waiting).
export async function runPass({ rows, today, preview = false, lookAt = week, settings }) {
  const live = rows.map(r => toCampaign(r.values, r.row)).filter(c => c.kind === 'pass' && c.status === 'running' && c.metaId && (!c.ends || today <= c.ends));
  if (!live.length || (!hasToken() && lookAt === week)) return [];
  const s = settings || await readPass(), have = await readProposals(), out = [];
  for (const c of live) {
    let ins; try { ins = await lookAt(c.metaId, today); } catch { continue; }
    const j = judgePass({ insights: ins, settings: s }), item = { c, state: j.state, why: j.why, trialsMissing: j.trialsMissing };
    if (j.state === 'over' && !preview && !have.some(p => p.kind === 'pass-cost' && String(p.campaign_row) === String(c.row) && ['pending', 'applying'].includes(p.status)))
      item.proposalId = await addProposal({ campaign: c.campaign, campaign_row: String(c.row), kind: 'pass-cost', why: j.why, status: 'pending' }, 'Ads morning check');
    out.push(item);
  }
  return out;
}

// From Wednesday for the coming Meditation Monday, once per Monday. events: the Master Schedule. → [{ ad, proposalId }]
export async function runMondayAd({ events, today, preview = false }) {
  if (!mondayAdDue(today)) return [];
  const date = nextMonday(today), e = events.find(x => String(x.track).toUpperCase() === 'MM' && x.date === date);
  if (!e) return [];
  if ((await readProposals()).some(p => p.kind === 'monday-ad' && p.campaign_row === date)) return [];
  const ad = mondayAd(e);
  if (preview) return [{ ad }];
  return [{ ad, proposalId: await addProposal({ campaign: ad.name, campaign_row: date, kind: 'monday-ad', why: ad.warning || ad.text, plan: JSON.stringify(ad), status: 'pending' }, 'Ads morning check') }];
}

export async function morningPass({ now = new Date(), preview = false, events, lookAt } = {}) {
  const today = nyDate(now), { rows } = await readPlain('Ads Schedule').catch(() => ({ rows: [] }));
  const pass = await runPass({ rows, today, preview, lookAt });
  const monday = await runMondayAd({ events: events || await loadCalendar({ fresh: true }).catch(() => []), today, preview });
  return { today, pass, monday };
}
// One email: a Pass over its limit, the missing trial event, and a Monday ad waiting. Nothing when there's nothing to say.
export async function sendPassEmail(run, { to, base }) {
  const over = run.pass.filter(r => r.proposalId), missing = run.pass.filter(r => r.trialsMissing), ads = run.monday.filter(r => r.proposalId);
  if (!to?.length || !(over.length || missing.length || ads.length)) return false;
  const html = layout('Ads: Meditation Pass',
    over.map(r => `<p><b>${esc(r.c.campaign)}</b> is costing too much per drop-in or trial.<br>${esc(r.why)}<br>Pausing it is waiting for your yes.</p>`).join('')
    + missing.map(r => `<p><b>${esc(r.c.campaign)}</b> has spent money but no trial starts have been counted. The website may not be sending the trial event to Meta, so the cost per trial can’t be trusted yet.</p>`).join('')
    + ads.map(r => `<p><b>${esc(r.ad.name)}</b> is drafted for you to approve.<br>${esc(r.ad.headline)}<br>${esc(r.ad.text)}${r.ad.warning ? `<br><i>${esc(r.ad.warning)}</i>` : ''}</p>`).join('')
    + button(`${base}/ops/campaigns?view=calendar`, 'Decide on the calendar'));
  for (const email of to) await sendEmail({ to: email, subject: `Ads ${run.today}: Meditation Pass${over.length ? ', over its limit' : ''}${ads.length ? ', Monday ad to approve' : ''}`, html });
  return true;
}
