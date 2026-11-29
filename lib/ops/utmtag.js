// The campaign tag a launch carries on its links. One place, so the ad drafts (lib/ops/adsdraft.js), the email links (lib/ops/emailtags.js) and Launch results (lib/ops/launchresults.js) always agree.
export const slug = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
export const launchTag = launch => slug(launch?.name) || 'launch';
// Ad links: source meta, medium paid_social, campaign = the launch's tag
export const utmFor = launch => ({ utm_source: 'meta', utm_medium: 'paid_social', utm_campaign: launchTag(launch) });
// Email links (only when Settings › "Tag email links" is on): source kit, medium email, campaign = the launch's tag, content = the email's id in the Email Plan, lower case (em012)
export const emailUtm = (launch, planId) => ({ utm_source: 'kit', utm_medium: 'email', utm_campaign: launchTag(launch), utm_content: String(planId || '').trim().toLowerCase() });

// Email HTML: add the tags to every link to EP's own sites that has none of its own (never a Zoom or other outside link; a link already carrying a utm_ tag keeps it, so nothing is tagged twice).
const EP_HOST = /(^|\.)embodiedphilosophy\.com$/i;
const unesc = s => String(s).replace(/&amp;/g, '&');
// html → html with the tags added to every EP link that has none of its own. Pure.
export function tagHtml(html, utm) {
  if (!utm) return html;
  return String(html).replace(/(<a\b[^>]*?\shref=")(https?:\/\/[^"]+)(")/gi, (m, a, href, z) => {
    let u; try { u = new URL(unesc(href)); } catch { return m; }
    if (!EP_HOST.test(u.hostname)) return m;
    if ([...u.searchParams.keys()].some(k => /^utm_/i.test(k))) return m;   // already tagged (by hand, or by an earlier pass): left exactly as it is
    for (const [k, v] of Object.entries(utm)) if (v) u.searchParams.set(k, v);
    return `${a}${u.toString().replace(/&/g, '&amp;')}${z}`;
  });
}
