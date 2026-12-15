// Vimeo videos the website embeds must play there. A video can be set up in Vimeo so its player refuses EP's pages
// ("To play your video here, change its privacy settings…"): private or password-only, embedding switched off, or
// embedding limited to a list of domains that doesn't name the page's domain. This finds those and puts them right.
//
//   checkEmbed(video)             what is wrong, without changing anything
//   ensureEmbeddable(video, opts) checks, then fixes: view → "hide from vimeo.com", embed → "only on these domains",
//                                 and adds every missing EP domain to the list. Never makes a video public on vimeo.com.
//   sweepEmbeds()                 every Vimeo id the website embeds (Event Details, Course Pages, the Site * tabs that hold
//                                 players), ensured one by one. Daily cron: /api/ops/vimeo-embed.
//
// Called when someone saves a Vimeo video id in Ops (events today; the offer path editor's Module 1 video and the
// landing page editor should call it too), by the daily sweep, and by hand for a preview address.
// Switched off with VIMEO_EMBED_FIX=off (then it only reports). Needs VIMEO_TOKEN (the same token the replay pipeline uses).
import { readRange } from '@/lib/google';

const VIMEO = () => process.env.VIMEO_API_BASE || 'https://api.vimeo.com';
// The places EP embeds Vimeo: the website (with and without www) and Circle (ss.), where replays and lessons play.
export const EMBED_HOSTS = () => (process.env.VIMEO_EMBED_HOSTS || 'embodiedphilosophy.com,www.embodiedphilosophy.com,ss.embodiedphilosophy.com')
  .split(',').map(h => h.trim().toLowerCase()).filter(Boolean);
// Extra hosts a person may add by hand: only this team's Vercel preview addresses
const PREVIEW = /^[a-z0-9-]+-embodied-philosophy\.vercel\.app$/;
export const isPreviewHost = h => PREVIEW.test(String(h || '').toLowerCase());
export const fixOn = () => process.env.VIMEO_EMBED_FIX !== 'off' && !!process.env.VIMEO_TOKEN;

// "123456789", "123456789/abc123", "https://vimeo.com/123456789", "https://player.vimeo.com/video/123456789?h=…" → "123456789"
export function vimeoId(v) {
  const s = String(v || '').trim();
  const m = s.match(/(?:vimeo\.com\/(?:video\/|manage\/videos\/)?)?(\d{6,})(?:[/?#]|$)/);
  return m ? m[1] : '';
}

// What has to change for the video to play on `hosts`. Pure, for the tests.
// privacy.view: nobody / password / users / contacts stop an embed from playing; anybody, unlisted and disable don't.
// privacy.embed: public plays anywhere (nothing to do); private plays nowhere; whitelist plays on its listed domains.
export function planFix(privacy = {}, listed = [], hosts = EMBED_HOSTS()) {
  const changes = [], patch = {};
  if (['nobody', 'password', 'users', 'contacts'].includes(privacy.view)) {
    patch.view = 'disable';
    changes.push(`Privacy was “${privacy.view}”, so the player refused to play. Now hidden from vimeo.com but plays on EP’s pages.`);
  }
  let add = [];
  if (privacy.embed !== 'public') {
    if (privacy.embed !== 'whitelist') {
      patch.embed = 'whitelist';
      changes.push(`Embedding was “${privacy.embed || 'off'}”. Now allowed on EP’s pages only.`);
    }
    const have = new Set(listed.map(d => String(d).toLowerCase()));
    add = hosts.filter(h => !have.has(h));
    if (add.length) changes.push(`Allowed on ${add.join(', ')}.`);
  }
  return { ok: !changes.length, patch, add, changes };
}

async function vimeo(path, { method = 'GET', body } = {}) {
  const res = await fetch(VIMEO() + path, { method, cache: 'no-store', signal: AbortSignal.timeout(30000),
    headers: { Authorization: `Bearer ${process.env.VIMEO_TOKEN}`, Accept: 'application/vnd.vimeo.*+json;version=3.4', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
  const j = await res.json().catch(() => ({}));
  return { status: res.status, body: j };
}

async function readState(id) {
  const v = await vimeo(`/videos/${id}?fields=name,privacy.view,privacy.embed`);
  if (v.status === 404) throw new Error(`Vimeo has no video ${id} (or it belongs to another account)`);
  if (v.status >= 300) throw new Error(`Vimeo said ${v.status} for video ${id}`);
  let listed = [];
  if (v.body.privacy?.embed === 'whitelist') {
    const d = await vimeo(`/videos/${id}/privacy/domains?per_page=100`);
    if (d.status < 300) listed = (d.body.data || []).map(x => x.domain);
  }
  return { name: v.body.name || '', privacy: v.body.privacy || {}, listed };
}

export async function checkEmbed(video, { hosts = [] } = {}) {
  const id = vimeoId(video);
  if (!id) throw new Error('That isn’t a Vimeo video id or link');
  if (!process.env.VIMEO_TOKEN) return { id, ok: null, changes: [], note: 'VIMEO_TOKEN isn’t set, so the video couldn’t be checked.' };
  const s = await readState(id);
  return { id, name: s.name, ...planFix(s.privacy, s.listed, [...EMBED_HOSTS(), ...hosts.filter(isPreviewHost)]) };
}

// hosts: extra preview addresses (only *-embodied-philosophy.vercel.app). dry: report only.
export async function ensureEmbeddable(video, { hosts = [], dry = !fixOn() } = {}) {
  const r = await checkEmbed(video, { hosts });
  if (r.ok !== false || dry) return { ...r, fixed: false, dry: r.ok === false && dry };
  if (Object.keys(r.patch).length) {
    const p = await vimeo(`/videos/${r.id}`, { method: 'PATCH', body: { privacy: r.patch } });
    if (p.status >= 300) throw new Error(`Vimeo didn’t accept the privacy change for ${r.id} (${p.status})`);
  }
  for (const h of r.add) {
    const p = await vimeo(`/videos/${r.id}/privacy/domains/${encodeURIComponent(h)}`, { method: 'PUT' });
    if (p.status >= 300) throw new Error(`Vimeo didn’t accept ${h} for ${r.id} (${p.status})`);
  }
  return { ...r, fixed: true };
}

// One line for a save message: '' when the video already plays everywhere.
export async function embedNote(video) {
  try {
    const r = await ensureEmbeddable(video);
    if (r.fixed) return ` The video’s Vimeo settings were fixed so it plays on the website.`;
    if (r.dry) return ` The video won’t play on the website until its Vimeo settings change: ${r.changes.join(' ')}`;
    return '';
  } catch (e) {
    console.error('Vimeo embed check failed', e.message);
    return ` Couldn’t check the video’s Vimeo settings (${e.message}).`;
  }
}

// ---- the daily sweep ----
// Every tab that can hold a player for the website, and how to find ids in it: any column whose header mentions Vimeo or
// video, plus Vimeo links and {"video":{"id":"…"}} inside any cell (landing page and offer path content is JSON).
const SWEEP_TABS = ['Event Details', 'Course Pages', 'Site Landing Pages', 'Site Offer Paths'];
export function idsInTable(values = []) {
  const ids = new Set();
  const head = values.findIndex(r => (r || []).some(c => /vimeo|video/i.test(String(c))));
  const cols = head >= 0 && head < 6 ? values[head].map((c, i) => (/vimeo|video/i.test(String(c)) ? i : -1)).filter(i => i >= 0) : [];
  values.forEach((row, ri) => (row || []).forEach((cell, ci) => {
    const s = String(cell ?? '');
    if (!s) return;
    if (ri > head && cols.includes(ci) && /^\s*\d{6,}(\/[0-9a-f]+)?\s*$/i.test(s)) ids.add(vimeoId(s));
    for (const m of s.matchAll(/vimeo\.com\/(?:video\/)?(\d{6,})/g)) ids.add(m[1]);
    for (const m of s.matchAll(/"video"\s*:\s*\{[^}]*?"id"\s*:\s*"?(\d{6,})/g)) ids.add(m[1]);
  }));
  return [...ids].filter(Boolean);
}

export async function sweepEmbeds({ dry = !fixOn(), limit = 200 } = {}) {
  const sheet = process.env.CALENDAR_SHEET_ID;
  const ids = new Set(), skipped = [];
  for (const tab of SWEEP_TABS) {
    try { idsInTable(await readRange(sheet, `'${tab}'`, { fresh: true })).forEach(i => ids.add(i)); }
    catch (e) { skipped.push(`${tab}: ${/parse range/i.test(e.message) ? 'no such tab yet' : e.message}`); }
  }
  const out = { checked: 0, fixed: [], needsFix: [], failed: [], skipped, dry };
  for (const id of [...ids].slice(0, limit)) {
    try {
      const r = await ensureEmbeddable(id, { dry });
      out.checked++;
      if (r.fixed) out.fixed.push({ id, name: r.name, changes: r.changes });
      else if (r.dry) out.needsFix.push({ id, name: r.name, changes: r.changes });
    } catch (e) { out.failed.push({ id, error: e.message }); }
  }
  return out;
}
