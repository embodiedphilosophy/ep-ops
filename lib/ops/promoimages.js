// Promo images for a teacher to share with their own audience (Dec 19 2026, Jake: "the promo images that we've uploaded in marketing … in case
// teachers wish to promote to their own audiences"). Found automatically for each offering, nothing to connect by hand:
//   - the Media library's Promo pictures (Social Media › Media › Promo, a folder per program; the social sheet's Image Library, words on
//     them) and its Designs, by their program or tags naming the offering's program (Meditation Resolution's MR27_* pictures)
//   - Ad creative (Ad Campaigns › Ad creative), pictures marked for a campaign that names it ("Meditation Resolution (MR27)")
// Library pictures are shown and downloaded through app/api/teach/promo (no sign-in, promo pictures only). Read only.
import { readPlain } from './store';
import { DRIVE_ID, driveIdOf } from './socialimages';

const yes = v => String(v ?? '').trim().toUpperCase() === 'TRUE';
// "Meditation Resolution 2027", "Meditation Resolution (MR27)" → "meditation resolution": the words that name a program, without years or codes
export const nameKey = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\([^)]*\)/g, ' ').replace(/\b(19|20)\d\d\b/g, ' ')
  .replace(/[^a-z0-9]+/g, ' ').trim();
// The names an offering goes by: the larger program it's part of, the program name Ops shows, its title
export const namesOf = o => [...new Set([o.whole, o.programName, o.title].map(nameKey).filter(k => k.length >= 6))];
// A label names the program when it is the program's name, or contains it whole ("course: meditation resolution"); a word it shares ("meditation") doesn't
const matches = (names, ...labels) => labels.flatMap(l => String(l || '').split(/[,;]/)).map(nameKey).filter(Boolean).some(k => names.some(n => k === n || ` ${k} `.includes(` ${n} `)));

// Pure: the pictures for an offering from the library rows and the Ad creative rows → [{ id, name, url, download, source }]
export function promoFor(o, libRows = [], adRows = []) {
  const names = namesOf(o); if (!names.length) return [];
  // Only promo pictures (Media › Promo: words on them) and finished designs, not the program's plain artwork
  // (not one sent on to Ad creative: its copy there is offered instead)
  const lib = libRows.filter(v => !yes(v.hidden) && (yes(v.has_text) || String(v.type || '') === 'Design') && String(v.category || '').trim().toLowerCase() !== 'ad creative' && (v.drive_file_id || v.public_url) && matches(names, v.program, v.tags, v.set_name)).map(v => {
    const id = DRIVE_ID.test(v.drive_file_id || '') ? v.drive_file_id : driveIdOf(v.public_url);
    // shown and downloaded through Ops (app/api/teach/promo): Google's own links don't load reliably for people outside EP's Google account
    return id ? { id: v.image_id || id, name: v.file_name || v.image_id, url: `/api/teach/promo?id=${id}`, download: `/api/teach/promo?id=${id}&download=1`, source: 'Media library' } : null;
  }).filter(Boolean);
  const ads = adRows.filter(u => u.kind === 'image' && u.status !== 'set_aside' && matches(names, u.for_campaign)).map(u => ({ id: `ad:${u.id}`, name: u.name, url: u.url, download: u.url, source: 'Ad creative' }));
  const seen = new Set();
  return [...lib, ...ads].filter(x => !seen.has(x.url) && seen.add(x.url)).sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
}

// Read both places once → o => pictures
export async function promoLoader() {
  const [lib, ads] = await Promise.all([
    readPlain('Image Library', { sheet: 'social', light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
    import('./adsuploads').then(m => m.peekUploads()).catch(() => []),
  ]);
  return o => promoFor(o, lib, ads);
}

// Groups (Dec 19 2026, Jake: "add other images to the promo images (or remove them) and add a description about one group of images or another").
// Saved for an offering in Ops (its Course Pages row, onb_promo_sets: JSON [{ title, text, ids }]), so they hold for everyone teaching in its program.
// Nothing saved: one group of the program's Promo pictures from the Media library (its Ad creative is there to add from). A picture that is no
// longer found (removed from Promo, or hidden) quietly drops out of its group; a group left with no pictures isn't shown.
export function parseSets(raw) {
  try { const a = JSON.parse(String(raw || '')); return Array.isArray(a) ? a.slice(0, 12).map(g => ({ title: String(g?.title || '').slice(0, 120), text: String(g?.text || '').slice(0, 1200), ids: (Array.isArray(g?.ids) ? g.ids : []).map(String).slice(0, 80) })) : null; }
  catch { return null; }
}
export const defaultSets = found => { const lib = found.filter(x => x.source === 'Media library'); return lib.length ? [{ title: '', text: '', ids: lib.map(x => x.id) }] : []; };
export function groupsFor(found = [], sets = null) {
  const by = new Map(found.map(x => [x.id, x]));
  return (sets || defaultSets(found)).map(g => ({ title: g.title, text: g.text, items: g.ids.map(id => by.get(id)).filter(Boolean) })).filter(g => g.items.length);
}

// Words teachers can use to promote (Dec 19 2026): versions of copy, each with a label (where it's for) and its text. Saved per program in Ops
// (Course Pages: onb_promo_words, JSON [{ label, text }]); nothing saved: three proposed from the program's name, dates and page.
export function parseWords(raw) {
  try { const a = JSON.parse(String(raw || '')); return Array.isArray(a) ? a.slice(0, 12).map(w => ({ label: String(w?.label || '').slice(0, 80), text: String(w?.text || '').slice(0, 3000) })).filter(w => w.text.trim()) : null; }
  catch { return null; }
}
const SITE = 'https://www.embodiedphilosophy.com';
const fmt = d => { const x = new Date(`${String(d).slice(0, 10)}T12:00:00Z`); return isNaN(x) ? '' : x.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); };
// o: an onboarding offering (whole, title, talk, sessions, pageUrl, sessionNow, mode)
export function proposeWords(o = {}) {
  const name = o.whole || o.programName || o.title || 'this program';
  const dates = (o.sessions || []).map(s => s.date).filter(Boolean).sort();
  const when = dates.length > 1 ? `from ${fmt(dates[0])} to ${fmt(dates[dates.length - 1])}` : dates.length ? `on ${fmt(dates[0])}` : '';
  const slug = o.sessionNow?.page, link = o.pageUrl || (slug ? `${SITE}/lp/${slug}` : SITE);
  const mine = o.mode === 'session' ? (o.sessionNow?.title || String(o.talk || '').replace(/^[^:]*:\s*/, '')) : '';
  const part = mine ? `I’m giving a session, “${mine}”, as part of ${name}` : `I’m teaching ${name}`;
  return [
    { label: 'Social media post', text: `${part} with Embodied Philosophy${when ? `, ${when}` : ''}. It would be lovely to see some of you there. Details and sign-up: ${link}` },
    { label: 'Newsletter or email', text: `A note for those of you who like to study with me: ${part} at Embodied Philosophy${when ? `, ${when}` : ''}. It’s live online, and recordings are shared with everyone who joins. You can read more and sign up here: ${link}` },
    { label: 'Short message', text: `${part}${when ? ` ${when}` : ''}. Join me: ${link}` },
  ];
}
export const wordsFor = (o, saved) => saved && saved.length ? saved : proposeWords(o);
