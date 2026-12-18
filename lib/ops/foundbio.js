// What we may already hold about a teacher before they onboard (Dec 18 2026, Jake: "add anything for him that we might already have"): a bio,
// role or headshot written for them elsewhere in our systems, matched by name. Read only. Sources, in order:
//   - a teacher profile kept under another email (the Teachers tab)
//   - the website's Teachers page (EP Website sheet, getAllTeachers)
//   - any landing page that lists them among its teachers or faculty: the pages made in Ops (Site Landing Pages › content) and the pages
//     whose words are in the website's code, as the website shows them now (siteContent)
// Each comes back as { source, name, role, bio, photo }, to offer in the onboarding editor; nothing is copied until staff choose it.
import { readPlain } from './store';
import { getAllTeachers, photoKey } from '../content';
import { LANDING_TAB, siteContent } from './landing';

// The landing pages whose words live in the website's code until Ops saves them (ep-website lib/lp/editable.js)
const CODE_PAGES = ['meditation-resolution', 'many-faces-of-kali', 'living-room-lectures', 'wisdom-school'];

const clean = s => String(s || '').trim();
// Every { name, bio } object inside a page's content, wherever the layout keeps its teachers
function people(node, out = []) {
  if (Array.isArray(node)) { for (const x of node) people(x, out); return out; }
  if (node && typeof node === 'object') {
    if (clean(node.name) && (clean(node.bio) || clean(node.photo))) out.push(node);
    for (const v of Object.values(node)) if (v && typeof v === 'object') people(v, out);
  }
  return out;
}

export async function foundBios(name, email = '') {
  const key = photoKey(name || '');
  if (!key) return [];
  const same = n => photoKey(n || '') === key;
  const out = [], seen = new Set();
  const add = (source, p) => { const bio = clean(p.bio), photo = clean(p.photo || p.photo_url), role = clean(p.role || p.title);
    const k = `${bio}|${photo}`; if ((!bio && !photo) || seen.has(k)) return; seen.add(k); out.push({ source, name: clean(p.name), role, bio, photo }); };
  const [profiles, site, pages] = await Promise.all([
    readPlain('Teachers', { light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
    getAllTeachers().catch(() => []),
    readPlain(LANDING_TAB, { light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
  ]);
  for (const p of profiles) if (same(p.name) && clean(p.email).toLowerCase() !== clean(email).toLowerCase()) add(`Their profile under ${p.email}`, p);
  for (const t of site) if (same(t.name)) add('The website’s Teachers page', t);
  const slugs = [...new Set([...CODE_PAGES, ...pages.map(p => clean(p.slug)).filter(Boolean)])];
  const shown = await Promise.all(slugs.map(async slug => {
    const live = await siteContent(slug).catch(() => null);
    if (live?.content) return { slug, c: live.content };
    const row = pages.find(p => clean(p.slug) === slug);
    try { return { slug, c: JSON.parse(row?.content || 'null') }; } catch { return { slug, c: null }; }
  }));
  for (const { slug, c } of shown) for (const p of people(c)) if (same(p.name)) add(`The ${clean(c?.hero?.title) || slug} landing page`, p);
  return out;
}
