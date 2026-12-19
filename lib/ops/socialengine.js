// The EP Social Engine inside the dashboard (Content → Social). Its data stays in the EP Social Engine
// spreadsheet because Make publishes from it (and writes Posted / Failed / IDs back), so these screens read
// and write that sheet through lib/ops/store.js (sheet: 'social'). Shared by the server and the screens.
//
// Status values come from its Rules tab: Proposed (planner wrote it) → Approved (Make publishes at the
// date and time) / Needs edit (note in jake_notes, the planner revises) / Skip. Posted, Failed and Manual
// are set by Make. Nothing posts unless it is Approved.
//
// Content v2 adds three states the dashboard works out itself, so Make is never confused:
//   Expired     a Proposed row whose time has passed (shown, never written)
//   Unconfirmed an Approved row past its time that the Instagram sync hasn't matched to a live post yet (shown, never written)
//   Deleted     a post removed in the dashboard. The row stays (so row numbers never shift under Make) and is hidden.
export const STATUSES = ['Proposed', 'Approved', 'Needs edit', 'Skip', 'Posted', 'Failed', 'Manual', 'Deleted', 'Draft'];
export const SETTABLE = ['Proposed', 'Approved', 'Needs edit', 'Skip', 'Draft']; // Deleted is only set by the delete action
// Who made / approved / last touched each post. Added to the Weekly Plan tab the first time one is written.
export const AUTHOR_COLS = ['created_by', 'approved_by', 'updated_by', 'updated_at'];
// A post is a single picture, a carousel (ordered slides in slides_json), a Reel or a Story frame
export const MEDIA_KINDS = ['single', 'carousel', 'reel', 'story'];
export const V2_COLS = [...AUTHOR_COLS, 'media_kind', 'slides_json', 'override_reason', 'template_id', 'colourway', 'template_fields', 'keyword', 'is_standing', 'content_pillar', 'first_comment', 'assignee'];
// Instagram's carousel limit through the API (re-check against Meta's docs before raising it)
export const MAX_SLIDES = 10;
export const MIN_SLIDES = 2;


export const VIEWS = [
  { key: 'plan', tab: 'Weekly Plan', label: 'Plan' },
  { key: 'calendar', tab: 'Weekly Plan', label: 'Calendar', virtual: true, plan: true },
  { key: 'comments', tab: 'Comments', label: 'Comments', virtual: true },
  { key: 'review', tab: 'Weekly Plan', label: 'Review', virtual: true },
  { key: 'history', tab: 'Post History', label: 'Published' },
  { key: 'videos', tab: 'Upload Log', label: 'Videos', name: r => r.file_name, sub: r => [r.uploaded_by, String(r.created_at).slice(0, 10), r.duration && `${Math.round(r.duration)}s`].filter(Boolean).join(' · '),
    help: 'Videos uploaded from the dashboard. They live in the Social Uploads folder in Drive.' },
  { key: 'quotes', tab: 'Quote Library', label: 'Quotes', add: true, name: r => r.quote, sub: r => [r.author, r.work].filter(Boolean).join(', '),
    search: ['quote', 'author', 'work', 'themes', 'translation', 'location', 'quote_id', 'devanagari', 'set_name'], help: 'Only quotes marked verified are used, copied exactly. Add new ones here. The Sanskrit library’s verses (V001–V254) carry their Devanāgarī and translation.' },
  // The Image Library in two tabs by its has_text column (the sheet's "label" column shows the same split):
  // Art = no words on the picture, the only kind offered for posts; Promo Images = course graphics, ads, title cards
  { key: 'art', tab: 'Image Library', label: 'Art', images: true, only: v => !hasText(v) && !inAds(v), name: r => r.file_name, search: ['file_name', 'tags', 'category', 'program', 'folder', 'type', 'style_family', 'style', 'deity', 'set_name'],
    help: 'Pictures with no words on them. Only these are offered when you choose a picture for a post, and only those with reuse OK. Hide an image to keep it out of the plan.' },
  { key: 'designs', tab: 'Image Library', label: 'Designs', images: true, only: v => String(v.type || '') === 'Design', name: r => r.file_name, search: ['file_name', 'tags', 'category', 'program', 'folder', 'type', 'style_family', 'style', 'deity', 'set_name'],
    help: 'Cards and slides made in the dashboard (exports from the template studio).' },
  { key: 'promo', tab: 'Image Library', label: 'Promo Images', images: true, only: v => hasText(v) && String(v.type || '') !== 'Design' && !inAds(v), name: r => r.file_name, search: ['file_name', 'tags', 'category', 'program', 'folder', 'type', 'style_family', 'style', 'deity', 'set_name'],
    help: 'Pictures with words on them: course graphics, ads, title cards. They are never offered for posts. In the wrong tab? Open it and change “Has text”.' },
  { key: 'captions', tab: 'Caption Bank', label: 'Captions', add: true, name: r => r.text, sub: r => [r.type, r.program].filter(Boolean).join(' · '),
    search: ['text', 'type', 'program'], help: 'Approved snippets are the only wording the planner puts around a quote.' },
  { key: 'health', tab: 'Weekly Plan', label: 'Health', virtual: true },
  { key: 'rules', tab: 'Rules', label: 'Rules', name: r => r.setting, sub: r => r.value, search: ['setting', 'value', 'notes'], director: true,
    help: 'How the planner works: posts per week, the mix, times, reuse gaps and guardrails.' },
  { key: 'categories', tab: 'Image Categories', label: 'Image categories', add: true, name: r => r.category, sub: r => r.notes, director: true },
  { key: 'sources', tab: 'Archive Sources', label: 'Archive folders', add: true, name: r => r.name, sub: r => r.folder_id, director: true,
    help: 'Drive folders the Image Library is filled from.' },
];
// "images" was the one tab before Art / Promo Images: old links open Art
export const viewOf = k => VIEWS.find(v => v.key === (k === 'images' ? 'art' : k));
// Words on the picture (a title, a date, a call to action) → Promo Images; none → Art
export const hasText = v => String(v?.has_text ?? '').trim().toUpperCase() === 'TRUE';
// A picture sent on to Ad creative (Dec 19 2026: "the new ones in 4 placements to Ads Promo") is filed under the category "Ad creative":
// it's the ads' now, so it leaves Art and Promo (its copy lives in Ad Campaigns › Ad creative). Changing the category back brings it back.
export const inAds = v => String(v?.category ?? '').trim().toLowerCase() === 'ad creative';

// Styles (Dec 17 2026 audit): every picture has a style_family (Traditional Indian Art, Photography…) and, within it, a style
// (Kalighat & Folk, Nature & Place…). The Style Guide tab of the Social Engine says what each looks like. Pictures added since
// the audit have none until someone sets it, and show as "Not sorted yet".
export const UNSORTED = 'Not sorted yet';
export const familyOf = v => String(v?.style_family || '').trim() || UNSORTED;
export const styleOf = v => String(v?.style || '').trim() || UNSORTED;
// The style choices with their counts, families biggest first: [{ name, n, styles: [{ name, n }] }]
export function styleFacets(list) {
  const fam = {};
  for (const v of list) { const f = fam[familyOf(v)] || (fam[familyOf(v)] = { name: familyOf(v), n: 0, s: {} }); f.n++; f.s[styleOf(v)] = (f.s[styleOf(v)] || 0) + 1; }
  return Object.values(fam).sort((a, b) => (a.name === UNSORTED) - (b.name === UNSORTED) || b.n - a.n)
    .map(f => ({ name: f.name, n: f.n, styles: Object.entries(f.s).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })) }));
}
// Search that doesn't care how a Sanskrit name is spelt: Śiva, Shiva and Siva; Gaṇeśa, Ganesha and Ganesh; Kṛṣṇa and Krishna;
// Lakṣmī and Lakshmi; Kālī and Kaali all match. Both the search and what it searches are folded the same way: ś ṣ → s, ṛ → ri,
// accents dropped, the h of sh / kh / bh… dropped, doubled vowels made single, w → v (Saraswati / Sarasvatī).
export const fold = s => String(s ?? '').toLowerCase().replace(/[śṣ]/g, 's').replace(/[ṛṝ]/g, 'ri').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/([bcdgjkpst])h/g, '$1').replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/w/g, 'v');
// Sets (Dec 2026): pictures, videos and quotes added together through "Add in bulk" share a set_name (e.g. "Meditation Resolution
// 2027") and keep the order they were put in (set_order), so a run of posts can go out one after the other.
export const setOf = v => String(v?.set_name || '').trim();
export function setFacets(list) {
  const n = {};
  for (const v of list) { const s = setOf(v); if (s) n[s] = (n[s] || 0) + 1; }
  return Object.entries(n).sort((a, b) => a[0].localeCompare(b[0])).map(([name, k]) => ({ name, n: k }));
}
// A set's pictures in their order, with the ones not used yet first, so the next one to post is always at the top
export const inSetOrder = rows => [...rows].sort((a, b) => (!!a.used - !!b.used) || (Number(a.values.set_order) || 1e9) - (Number(b.values.set_order) || 1e9));
// A picture's deities, one by one: "Kṛṣṇa, Arjuna" is both Kṛṣṇa and Arjuna (a comma inside brackets, as in
// "Ardhanārīśvara (Śiva, Pārvatī)", stays part of the name), so choosing Kṛṣṇa finds every picture he is in
export const deitiesOf = v => String(v?.deity || '').split(/,(?![^()]*\))/).map(x => x.trim()).filter(Boolean);
export const matchesStyle =(v, family, style) => (!family || familyOf(v) === family) && (!style || styleOf(v) === style);

// "Remix": the same pictures in a shuffled order, so different ones come to the top. The order comes from the seed, so the
// next page of the same remix carries on from the first; pictures used in the last 60 days go after the rest.
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
export function remix(rows, seed, { idOf = r => r.values?.image_id || r.row, recent = () => false } = {}) {
  const key = new Map(rows.map(r => [r, hash(`${seed}:${idOf(r)}`)]));
  return [...rows].sort((a, b) => recent(a) - recent(b) || key.get(a) - key.get(b));
}

// Is a post's date and time (New York) before `now`?
export const etNow = (d = new Date()) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map(x => [x.type, x.value])); return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`; };
export const isPastDue = (date, time, now = etNow()) => /^\d{4}-\d{2}-\d{2}$/.test(date || '') && `${date}T${String(time || '23:59').padStart(5, '0')}` < now;
// What the screens show: Proposed past its time reads Expired; Approved past its time with no Posted confirmation reads Unconfirmed
export function displayStatus(v, now = etNow()) {
  const st = v.status || 'Proposed', late = isPastDue(v.publish_date, v.publish_time_ET, now);
  if (st === 'Proposed' && late) return 'Expired';
  // Give the sync and Make 2 hours before calling an approved post unconfirmed
  if (st === 'Approved' && late && isPastDue(v.publish_date, v.publish_time_ET, etNow(new Date(Date.now() - 2 * 3600e3)))) return 'Unconfirmed';
  return st;
}
// The ordered slides of a carousel: [{ drive_file_id, kind: image|video, image_id?, url? }]
export function readSlides(v) { try { const a = JSON.parse(v.slides_json || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
export function checkSlides(list) {
  if (!Array.isArray(list)) return { error: 'Slides must be a list' };
  if (list.length < 1) return { error: 'Add at least one picture or video' };
  if (list.length > MAX_SLIDES) return { error: `Instagram allows ${MAX_SLIDES} slides at most` };
  const out = [];
  for (const s of list) {
    const kind = s?.kind === 'video' ? 'video' : 'image';
    const ref = String(s?.drive_file_id || '').trim(), url = String(s?.url || '').trim();
    if (!/^[A-Za-z0-9_-]{20,80}$/.test(ref) && !/^https:\/\/\S+$/.test(url)) return { error: 'Every slide needs a picture or video' };
    out.push({ kind, ...(ref && { drive_file_id: ref }), ...(url && { url }), ...(s.image_id && { image_id: String(s.image_id) }) });
  }
  return { value: JSON.stringify(out) };
}

// A post made in the dashboard: the planner's id pattern (SP-20261012-03) and its week (the Monday)
export const mondayOf = d => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
export const postIdFor = (date, ids) => {
  const pre = `SP-${date.replace(/-/g, '')}-`;
  const n = Math.max(0, ...ids.filter(i => String(i).startsWith(pre)).map(i => Number(String(i).slice(pre.length)) || 0)) + 1;
  return pre + String(n).padStart(2, '0');
};
// Social posts tie to an event as "Event name — YYYY-MM-DD" (the readiness check reads it)
export const eventLabel = ev => `${ev.internal_title || ev.title} — ${ev.date}`;

// The kinds of post the team wants to keep cycling through (from the social meeting). The Weekly Plan's
// `pillar` column holds a post's type; these are suggestions, anything typed there is kept and shown too.
export const POST_TYPES = ['Yoga concept', 'Quote on an image', 'Sanskrit translation', 'Teacher video', 'Meet the teacher', 'South Asian art', 'Carousel: educational',
  'Carousel: storytelling', 'Past or upcoming course', 'Suggested reading', 'Event nearby', 'From our publications'];
// Instagram now allows five hashtags a post
export const MAX_HASHTAGS = 5;
export const hashtagCount = s => (String(s || '').match(/#[^\s#]+/g) || []).length;
// "9:00" and "11:00" in time order (plain text sorting puts 11 before 9)
export const timeKey = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? m[1].padStart(2, '0') + ':' + m[2] : '99:99'; };
export const isFeed = p => !(/story/i.test(p.platforms || '') && !/feed/i.test(p.platforms || ''));
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);

// Weekly Plan columns people may change; everything else is the planner's or Make's
export const PLAN_EDITABLE = ['publish_date', 'publish_time_ET', 'platforms', 'pillar', 'format', 'caption', 'hashtags', 'link', 'status', 'jake_notes', 'image_id', 'image_url', 'image_review', 'linked_event', 'media_kind', 'slides_json', 'template_id', 'colourway', 'template_fields', 'quote_id', 'keyword', 'is_standing', 'content_pillar', 'first_comment', 'assignee'];
// Library columns that are never edited by hand (ids, counters, sync fields)
export const LOCKED = {
  'Quote Library': ['quote_id', 'times_used', 'last_used', 'added_by'],
  'Image Library': ['image_id', 'drive_file_id', 'public_url', 'preview', 'source_file_id', 'times_used', 'last_used', 'drive_link', 'file_name', 'label'],
  'Caption Bank': ['snippet_id'],
  'Archive Sources': ['last_synced', 'images_added'],
  'Post History': ['*'],
  'Upload Log': ['*'],
  'Comments': ['*'],
};
export const isLocked = (tab, col) => {
  if (tab === 'Weekly Plan') return !PLAN_EDITABLE.includes(col);
  const l = LOCKED[tab] || [];
  return l.includes('*') || l.includes(col) || col === 'preview';
};

const BOOL_COLS = ['include', 'verified', 'reuse_ok', 'has_text', 'hidden', 'approved', 'use_in_auto_pick'];
export function colType(tab, col) {
  if (BOOL_COLS.includes(col)) return 'bool';
  if (col === 'status' && tab === 'Weekly Plan') return 'status';
  if (col === 'publish_date') return 'date';
  if (col === 'publish_time_ET') return 'hhmm';
  if (['caption', 'quote', 'text', 'notes', 'jake_notes', 'hashtags', 'slides_json'].includes(col)) return 'long';
  if (col === 'image_url' && tab === 'Weekly Plan') return 'drivepic';
  if (['link', 'source_link'].includes(col)) return 'link';
  return 'text';
}

// → { value } or { error }
export function checkSocial(tab, col, raw) {
  const v = String(raw ?? '').trim(), type = colType(tab, col);
  if (!v) return col === 'status' ? { error: 'Pick a status' } : { value: '' };
  if (type === 'bool') return ['TRUE', 'FALSE'].includes(v.toUpperCase()) ? { value: v.toUpperCase() } : { error: 'Yes or no' };
  if (type === 'status') return SETTABLE.includes(v) ? { value: v } : { error: `Pick ${SETTABLE.join(', ')}` };
  if (type === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? { value: v } : { error: 'A date like 2026-10-21' };
  if (type === 'hhmm') return /^([01]?\d|2[0-3]):[0-5]\d$/.test(v) ? { value: v.padStart(5, '0') } : { error: 'A 24-hour time like 11:00' };
  // Make downloads the post's picture from Drive, so it must be a Drive picture link
  if (type === 'drivepic') return /^https:\/\/lh3\.googleusercontent\.com\/d\/[A-Za-z0-9_-]{20,}$/.test(v) ? { value: v } : { error: 'A Drive picture' };
  if (col === 'media_kind') return MEDIA_KINDS.includes(v) ? { value: v } : { error: `Pick ${MEDIA_KINDS.join(', ')}` };
  if (col === 'slides_json') { let a; try { a = JSON.parse(v); } catch { return { error: 'Slides couldn’t be read' }; } return checkSlides(a); }
  if (type === 'link') return /^https:\/\/\S+$/.test(v) ? { value: v } : { error: 'A full link starting with https://' };
  return v.length > (col === 'slides_json' ? 20000 : 5000) ? { error: 'Too long' } : { value: v };
}

// Drive image → a thumbnail the browser can show
export function thumbOf(url, driveId) {
  const id = driveId || (String(url || '').match(/\/d\/([A-Za-z0-9_-]{20,})/) || [])[1] || (String(url || '').match(/[?&]id=([A-Za-z0-9_-]{20,})/) || [])[1];
  return id ? `/api/ops/social/thumb?id=${id}` : (/^https:\/\//.test(url || '') ? url : '');
}
