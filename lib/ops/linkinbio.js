// The link in bio (embodiedphilosophy.com/links): Instagram's grid again, where each picture opens the link that post points to.
// Plain functions (no network), shared by the public /api/links routes, the Instagram Feed page and the tests.
// Posts are Weekly Plan values; the buttons above the grid are kept on the Rules tab (setting linkbio_buttons, JSON).

export const SITE = 'https://embodiedphilosophy.com';
export const INSTAGRAM = 'https://www.instagram.com/embodiedphilosophy/';
export const BIO_ADDRESS = 'embodiedphilosophy.com/links';
export const MAX_BUTTONS = 8;
export const DEFAULT_BUTTONS = [
  { label: 'Upcoming courses & events', url: `${SITE}/events` },
  { label: 'Sādhana School', url: `${SITE}/sadhana-school` },
  { label: 'Wisdom School', url: `${SITE}/wisdom-school` },
  { label: 'CHITHEADS podcast', url: `${SITE}/podcast` },
];

const https = v => /^https:\/\/\S+$/.test(String(v || '').trim());
const DRIVE = /^[\w-]{20,}$/;

// The buttons above the grid: the saved list, or the defaults
export function buttonsOf(rulesRows = []) {
  const row = rulesRows.find(r => String(r.values?.setting || '').trim().toLowerCase() === 'linkbio_buttons');
  if (!row) return DEFAULT_BUTTONS;
  try { return cleanButtons(JSON.parse(row.values.value || '[]')); } catch { return DEFAULT_BUTTONS; }
}
export const cleanButtons = list => (Array.isArray(list) ? list : [])
  .map(b => ({ label: String(b?.label || '').trim().slice(0, 60), url: String(b?.url || '').trim() }))
  .filter(b => b.label && https(b.url)).slice(0, MAX_BUTTONS);

const slidesOf = v => { try { const a = JSON.parse(v.slides_json || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const idIn = url => (String(url || '').match(/\/d\/([A-Za-z0-9_-]{20,})/) || String(url || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || [])[1] || '';

// The Drive picture that shows a post in the grid: its first picture slide (a Reel's cover), else its image
export function pictureOf(v, library = {}) {
  const first = slidesOf(v).find(s => s.kind !== 'video' && DRIVE.test(s.drive_file_id || ''));
  if (first) return first.drive_file_id;
  const img = library[v.image_id] || {};
  return idIn(v.image_url) || (DRIVE.test(img.drive_file_id || '') ? img.drive_file_id : '') || idIn(img.public_url);
}

// Where a picture leads: the post's own link; a course post without one goes to its course's page; else the post on Instagram
export function hrefOf(v, events = {}) {
  if (https(v.link)) return String(v.link).trim();
  const ev = v.linked_event && events[String(v.linked_event).trim()];
  if (ev) return https(ev.registration_url) ? ev.registration_url : `${SITE}/events`;
  const perma = String(v.permalink || v.post_links || '').split(/[\s,]+/).find(https);
  return perma || INSTAGRAM;
}

// A post is on the grid once it has gone out to the feed: Posted, or a hand-posted (Manual) one whose time has passed.
// Stories, This Week at EP and deleted or skipped posts never are.
const onGrid = (v, now) => {
  const st = String(v.status || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.publish_date || '')) return false;
  if (v.media_kind === 'story' || v.template_id === 'thisweek') return false;
  const p = String(v.platforms || '');
  if (/story/i.test(p) && !/feed|reel/i.test(p)) return false;
  if (st === 'Posted') return true;
  return st === 'Manual' && `${v.publish_date}T${String(v.publish_time_ET || '23:59').padStart(5, '0')}` < now;
};

// The grid, newest first: [{ id, date, href, drive, alt }]. `now` is New York time as YYYY-MM-DDTHH:MM.
export function bioFeed(posts = [], { events = {}, library = {}, now = '9999', limit = 36 } = {}) {
  return posts
    .filter(v => v.post_id && onGrid(v, now))
    .map(v => ({ id: String(v.post_id), date: v.publish_date, time: v.publish_time_ET || '', href: hrefOf(v, events), drive: pictureOf(v, library), alt: altOf(v) }))
    .filter(p => p.drive)
    .sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time))
    .slice(0, limit)
    .map(({ time, ...p }) => p);
}
const altOf = v => String(v.caption || '').split('\n').find(s => s.trim())?.trim().slice(0, 120) || 'An Embodied Philosophy post';
