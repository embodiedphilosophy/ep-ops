// Loads what lib/ops/forecastwiden.js needs (the dashboard's own Ads tables; nothing is sent to Meta) and makes the "wider test" draft.
import { adsTablesExist, listRows, listResults, getRow } from './adsstore';
import { readRealState } from './adsrealsales';
import { nyDate, addDays } from './adssync';
import { opportunities, WINDOW } from './forecastwiden';
import { relaunch } from './adsrelaunch';
import { useLibraryAudience } from './adsdraft';

export async function loadOpportunities(now = new Date()) {
  if (!(await adsTablesExist().catch(() => false))) return [];
  const today = nyDate(now), campaigns = (await listRows('campaigns')).filter(c => c.status === 'live' && c.goal === 'Purchase');
  if (!campaigns.length) return [];
  const [adsets, rules, audiences, audienceResults, real] = await Promise.all([listRows('adsets', {}, { limit: 2000 }), listRows('rules', {}, { limit: 2000 }), listRows('audiences', {}, { limit: 2000 }), listRows('audience_results', {}, { limit: 5000 }), readRealState()]);
  const results = (await Promise.all(campaigns.map(c => listResults(c.id, addDays(today, -WINDOW)).catch(() => [])))).flat();
  return opportunities({ campaigns, adsets, rules, results, real, audiences, audienceResults, today });
}

// "Draft a wider test": the usual relaunch (a NEW unsent draft, nothing sent to Meta), then the untried audiences swapped into its ad sets for a person to review.
export async function draftWiderTest(campaignId, who) {
  const found = (await loadOpportunities()).find(o => o.campaign_id === campaignId);
  if (!found) throw Object.assign(new Error('That offer isn’t on the list any more.'), { user: true });
  const r = await relaunch(campaignId, { who });
  if (r.existing) return { id: r.campaign.id, name: r.campaign.name, existing: true, notes: ['A draft made from this campaign is already waiting for review, so it was not made again.'], swapped: 0 };
  const sets = (await listRows('adsets', { campaign_id: r.campaign.id })).sort((a, b) => a.position - b.position);
  let swapped = 0; const notes = [...(r.notes || [])];
  if (r.campaign.structure !== 'test') notes.push('This draft is Advantage+ (Meta finds the audience), so the untried audiences were not swapped in. Switch it to a targeting test and use the Audience library on step 1.');
  else for (const [i, a] of sets.entries()) { const aud = found.candidates[i] && (await getRow('audiences', found.candidates[i].id)); if (!aud) break; await useLibraryAudience(r.campaign.id, a.id, aud); swapped++; }
  if (swapped) notes.push(`${swapped} untried audience${swapped === 1 ? '' : 's'} swapped into the ad sets. Check the copy, the pictures and the audiences before anything is sent.`);
  return { id: r.campaign.id, name: r.campaign.name, existing: false, notes, swapped };
}
