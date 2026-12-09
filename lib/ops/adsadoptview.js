// Ads › Autonomy › "Campaigns under Ops' rules": what the page shows. Every campaign in the real Meta account (the list the account view already reads, kept five minutes), beside what a director
// decided about it (lib/ops/adsadopt.js), what the hourly sync saw, and what Ops would do with it today in words. Read only: it asks Meta for nothing new and writes nothing.
import { accountView } from './adsaccount.js';
import { readAdoption, readAdoptState, inferGoal, MODE_WORD, watched } from './adsadoptstore.js';
import { loadUnits } from './adsadopt.js';
import { decideCampaign } from './adsrules.js';
import { scopeOf, SCOPE_WORD, STEPS, RULE_STEP_IDS, readAutonomy } from './adsautonomy.js';
import { tagCounts, realSentence } from './adsrealsales.js';
import { leadsSentence } from './adsrealleads.js';
import { readPageVisits, visitsFor, visitLines } from './pagevisits.js';
import { listResults } from './adsstore.js';
import { adsTablesExist, listRows } from './adsstore.js';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// What Ops would do with one adopted campaign today, from what is saved (no Meta, no Kit, no Circle). → { text, off, raise }
export function wouldDo(unit, real, now) {
  if (unit.why) return { text: unit.why, off: 0, raise: 0 };
  const ds = decideCampaign({ campaign: unit.campaign, adsets: unit.adsets, ads: [], rule: unit.rule, rows: unit.rows, lifetime: unit.lifetime, actions: unit.actions, now, live: false, real, shape: null });
  const off = ds.filter(d => d.kind === 'turn_off').length, raise = ds.filter(d => d.kind === 'raise_budget').length;
  const bits = [off ? `Would turn off ${plural(off, 'ad set')}` : '', raise ? `${off ? 'would raise' : 'Would raise'} ${plural(raise, 'ad set')}` : ''].filter(Boolean);
  return { text: bits.length ? bits.join(', ') : 'Nothing to do', off, raise };
}

export async function adoptionView({ now = new Date(), refresh = false, who = '' } = {}) {
  const [acct, adoption, state, made] = await Promise.all([accountView({ refresh, who, now }), readAdoption(), readAdoptState(), (async () => ((await adsTablesExist()) ? listRows('campaigns') : []))()]);
  const out = { state: acct.status.state, message: acct.status.message || '', notes: acct.status.notes || [], as_of: acct.status.as_of, stale: !!acct.status.stale, rows: [], summary: null, scopes: [], refresh_wait: acct.status.refresh_wait || 0 };
  const a = await readAutonomy(), hasAdopted = watched(adoption).length > 0;
  out.scopes = RULE_STEP_IDS.map(id => ({ id, title: STEPS[id].title, scope: scopeOf(a, id, hasAdopted), set: !!a.steps[id].scope_set, word: SCOPE_WORD[scopeOf(a, id, hasAdopted)] }));
  const { units } = await loadUnits({ now }), unitOf = new Map(units.map(u => [u.campaign.id, u]));
  const tags = tagCounts([...made, ...watched(adoption).map(r => ({ meta_campaign_id: r.id, utm: { utm_campaign: r.tag || '' } }))]);
  // Page visits for the adopted campaigns, the last 7 full days (read once; Vercel Web Analytics; shown only, never used by the rules)
  const vTo = (() => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - 1); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); })();
  const vFrom = (() => { const d = new Date(now); d.setUTCDate(d.getUTCDate() - 7); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); })();
  const pv = watched(adoption).length ? await readPageVisits({ from: vFrom, to: vTo }).catch(() => null) : null;
  for (const r of acct.rows || []) {
    const rec = adoption.campaigns[r.id], mode = rec?.mode || 'none', g = inferGoal(r.objective), st = state.campaigns[r.id], unit = unitOf.get(r.id);
    const adoptable = !r.made_in_ops && !!g.goal && !['archived', 'deleted'].includes(r.status);
    const why = r.made_in_ops ? 'Made in Ops: its rules are on its own page.' : !g.goal ? g.why : ['archived', 'deleted'].includes(r.status) ? 'Archived in Meta.' : '';
    const real3 = st?.real3, real7 = st?.real7;
    let adjusted = null;
    const leads7 = st?.leads7;
    if (g.goal === 'Lead') adjusted = leads7?.attributable ? { kind: 'real', text: leadsSentence(leads7, 'the last 7 full days') } : { kind: 'meta_only', text: leads7 && leads7.readable === false ? 'Meta’s number only: the quiz’s leads couldn’t be read.' : `Meta’s number only${rec?.tag ? (leads7?.why ? `: ${leads7.why}` : '') : ': no campaign tag set yet'}.` };
    if (g.goal === 'Purchase') adjusted = real7?.attributable ? { kind: 'real', text: realSentence(real7, 'the last 7 full days') } : { kind: 'meta_only', text: real7 && real7.readable === false ? 'Meta’s number only: real sales couldn’t be read.' : `Meta’s number only${rec?.tag ? (real7?.why ? `: ${real7.why}` : '') : ': no campaign tag set yet'}.` };
    out.rows.push({
      id: r.id, name: r.name, status: r.status, status_word: r.status_word, objective: r.objective, goal: g.goal, goal_word: g.goal === 'Purchase' ? 'Sales (judged on return)' : g.goal === 'Lead' ? 'Sign-ups (judged on cost per lead)' : 'No automatic rules', made_in_ops: !!r.made_in_ops,
      adoptable, why_not: why, mode, mode_word: MODE_WORD[mode], d7: r.d7 ? { spend_cents: r.d7.spend_cents, ret: r.d7.ret } : null, adjusted,
      visits: mode !== 'none' && pv ? visitLines(visitsFor(pv, { tag: rec?.tag, metaId: r.id, meta: { clicks: (await listResults(r.id, vFrom).catch(() => [])).filter(x => !x.ad_id && x.date <= vTo).reduce((n, x) => n + (x.clicks || 0), 0) } }), 'the last 7 full days') : null,
      would: mode === 'none' ? null : unit ? wouldDo(unit, rec.goal === 'Lead' ? st?.leads3 || null : real3 || null, now) : { text: 'Not read from Meta yet', off: 0, raise: 0 },
      tag: rec?.tag || '', tag_shared: !!rec?.tag && (tags.get(rec.tag.toLowerCase()) || 0) > 1, rule: rec?.rule || null, metric: rec?.rule?.metric || (g.goal === 'Lead' ? 'cpl' : 'roas'),
      by: rec?.by || '', at: rec?.at || '', history: (rec?.history || []).slice(0, 6), sync: st ? { at: st.at || st.tried || '', ok: !!st.ok, error: st.error || '', sets: (st.sets || []).length } : null, manager_url: r.manager_url,
    });
  }
  out.rows.sort((x, y) => (y.mode !== 'none') - (x.mode !== 'none') || (y.d7?.spend_cents || 0) - (x.d7?.spend_cents || 0) || x.name.localeCompare(y.name));
  const on = out.rows.filter(x => x.mode === 'on').length, rec = out.rows.filter(x => x.mode === 'recommend').length;
  out.summary = { campaigns: out.rows.length, on, recommend: rec, none: out.rows.length - on - rec, adoptable_running: out.rows.filter(x => x.adoptable && x.mode === 'none' && x.status === 'active').length };
  return out;
}
