// The painted feed (Dec 16 2026): the aesthetic Jake set for the EP Instagram grid, and the planner that decides each day's post type.
//   Eight post types. Five carry words (Śabda, Upadeśa, Stotra, On the shelf, New course); three are led by a painting (Darśana, Reel, Ṛṣi).
//   The rule that keeps the grid calm: two word-led posts never touch, side by side or stacked. In a newest-first grid of three, a post's
//   neighbours are the posts just before and after it (side by side) and three before and after (stacked), so a word-led post never
//   sits one or three places from another. Every second post at most can carry words.
//   How often each type comes round is a weight per week (Rules tab, feed_weight_<type>); a half means every other week.
// Plain functions (no network), shared by the Social page, the API and the tests. Posts are Weekly Plan values.
import { isFeed } from './socialengine';

export const FEED_TYPES = {
  darsana: { key: 'darsana', example: '/social/look/02-darsana.jpg', name: 'Darśana', plain: 'Indian iconography', wordy: false, kind: 'single', template: 'darsana',
    look: 'A painting, full-bleed, with the fine ivory mount. No words on it.', colour: '#7A5A86' },
  sabda: { key: 'sabda', example: '/social/look/03-sabda.jpg', name: 'Śabda', plain: 'Sanskrit vocabulary', wordy: true, kind: 'single', template: 'sabda',
    look: 'One term from the Sanskrit library: the painting in the arch, then Devanāgarī, IAST and one meaning.', colour: '#20302A' },
  reel: { key: 'reel', example: '/social/look/06-reel.jpg', name: 'Reel', plain: 'Video reel', wordy: false, kind: 'reel', template: 'reelcover',
    look: 'A video, with a painting or still as its cover and three words at most.', colour: '#3B1512' },
  shelf: { key: 'shelf', example: '/social/look/11-shelf.jpg', name: 'On the shelf', plain: 'Book recommendation', wordy: true, kind: 'carousel', template: 'shelf',
    look: 'A carousel: the book’s cover on Sand, then the questions it takes up, what it is, its key idea, who it’s for, and where to find it.', colour: '#EADDC6' },
  upadesa: { key: 'upadesa', example: '/social/look/07-upadesa.jpg', name: 'Upadeśa', plain: 'Wisdom teaching', wordy: true, kind: 'carousel', template: 'upadesa',
    look: 'A carousel from the library: one line on the cover (with a painting in the arch, the painting full-bleed, or a flat colour), then the verse, the translation and a slide to save.', colour: '#FAF5EB' },
  stotra: { key: 'stotra', example: '/social/look/13-stotra.jpg', name: 'Stotra', plain: 'Hymn verse', wordy: true, kind: 'carousel', template: 'stotra',
    look: 'A carousel from Song of Sādhana: the hymn’s name over a painting in the arch, then the verse in Devanāgarī and IAST, its translation, and the book.', colour: '#F2E8D6' },
  rsi: { key: 'rsi', example: '/social/look/05-rsi.jpg', name: 'Ṛṣi', plain: 'Ancient sages', wordy: false, kind: 'single', template: 'rsi',
    look: 'A great teacher, ancient or modern: the portrait full-bleed with a name plate, or in the arch on Terra when its neighbours allow.', colour: '#A5432A' },
  course: { key: 'course', example: '/social/look/01-course.jpg', name: 'New course', plain: 'Course carousel', wordy: true, kind: 'carousel', template: 'course',
    look: 'A carousel from the Calendar: a painting over a coloured band with the title and month, then what it is, who teaches, how to join. Each part’s colour can be changed, and any of the words retyped for the post.', colour: '#B98A3E' },
};
export const TYPE_KEYS = Object.keys(FEED_TYPES);
// Create Post's general types (Dec 17 2026), beside the feed's own: any picture, any video, or words on a picture. They take a place in
// the grid but are never one of the planner's suggestions; a post made from one carries _general in its template_fields.
export const GENERAL_TYPES = {
  image: { key: 'image', general: true, example: '/social/look/10-darsana.jpg', name: 'Image', plain: 'Any picture, cropped', wordy: false, kind: 'single', template: '',
    look: 'Any picture from the Image Library, or one of your own, cropped to the feed’s shape. No designed card: the picture itself.', colour: '#5A5346' },
  video: { key: 'video', general: true, example: '/social/look/08-reel.jpg', name: 'Video', plain: 'Any video', wordy: false, kind: 'reel', template: 'reelcover',
    look: 'A video from the clip library or your own upload, with a still from it (or a painting) as its cover. Cover words are optional.', colour: '#3B1512' },
  quote: { key: 'quote', general: true, example: '', name: 'Quote', plain: 'Words on a picture', wordy: true, kind: 'single', template: 'quote',
    look: 'A line from the libraries, or your own words, set on a painting, in the arch or on a flat colour. Edit the words until they sit well on the picture.', colour: '#A5432A' },
};
export const GENERAL_KEYS = Object.keys(GENERAL_TYPES);
export const generalOf = p => { try { const g = JSON.parse(p.template_fields || '{}')._general; return GENERAL_TYPES[g] ? g : ''; } catch { return ''; } };
// The example feed staff study before they make posts (public/social/look, drawn from the real templates with EP paintings), newest first
export const EXAMPLE_GRID = ['01-course', '02-darsana', '03-sabda', '04-darsana', '05-rsi', '06-reel', '07-upadesa', '08-reel', '09-darsana', '10-darsana', '11-shelf', '12-rsi'].map(f => `/social/look/${f}.jpg`);
// Each type's example post, shown in a pop-up from the look's Post types. These are the starting ones (public/social/look/examples, drawn
// from the real templates); a director or approver can replace one by making it in the guided pop-up (saved in the Rules tab as
// feed_example_<type>: JSON { slides: [{ drive_file_id, image_url }], caption, fields }).
const ex = (type, n) => Array.from({ length: n }, (_, i) => ({ src: `/social/look/examples/${type}-${i + 1}.jpg` }));
export const DEFAULT_EXAMPLES = {
  darsana: { slides: ex('darsana', 1), caption: 'A painting from our collection, shown whole. The caption says who or what it depicts, where it comes from, and what to notice.' },
  sabda: { slides: ex('sabda', 1), caption: 'spanda · स्पन्द · vibration\n\nThe caption explains the term in plain language: what it means, where it appears, and why it matters in practice.' },
  reel: { slides: ex('reel', 1), caption: 'A short clip from one of our courses. The cover carries three words; the caption says who is teaching and where the full session lives.' },
  shelf: { slides: ex('shelf', 3), caption: 'The Triadic Heart of Śiva, by Paul Muller-Ortega.\n\nThe questions it takes up, what it is, its key idea, and who it is for.' },
  upadesa: { slides: ex('upadesa', 4), caption: 'Your claim is to the act alone, never to its fruits.\n\n— Bhagavad Gītā 2.47' },
  stotra: { slides: ex('stotra', 4), caption: 'cidānanda-rūpaḥ śivo’haṃ śivo’ham\n\nI am of the form of consciousness-bliss: I am Śiva, I am Śiva.\n\n— Nirvāṇa-ṣaṭkam 1, from Song of Sādhana, our book of chants and hymns. Learn more through the link in our bio.' },
  rsi: { slides: ex('rsi', 1), caption: 'Janaka, the sage-king of Videha. The caption says who the teacher was and why we remember them.' },
  course: { slides: ex('course', 4), caption: 'The Meditation Resolution. A New Year symposium on saṃyama: five meditations, five lectures.\n\nDetails and registration at the link in our bio.' },
};
// The examples in use: a saved one where there is one, else the starting one. { type: { slides: [{ src }], caption, fields, custom } }
export function examplesOf(rows = []) {
  const by = Object.fromEntries(rows.map(r => [String(r.values?.setting ?? r.setting ?? '').trim().toLowerCase(), r.values?.value ?? r.value]));
  return Object.fromEntries(TYPE_KEYS.map(k => {
    try {
      const v = JSON.parse(by[`feed_example_${k}`] || 'null');
      if (v && Array.isArray(v.slides) && v.slides.length) return [k, { slides: v.slides.map(x => ({ src: x.drive_file_id ? `/api/ops/social/image?id=${encodeURIComponent(x.drive_file_id)}` : x.image_url })), caption: String(v.caption || ''), fields: v.fields || {}, custom: true }];
    } catch {}
    return [k, { ...DEFAULT_EXAMPLES[k], fields: {}, custom: false }];
  }));
}

// Each type's name and short description can be renamed by editors and approvers (Rules tab, feed_name_<type>: JSON { name, plain }).
// The key, template and planner never change, so posts already made keep their type.
export function namesOf(rows = []) {
  const by = Object.fromEntries(rows.map(r => [String(r.values?.setting ?? r.setting ?? '').trim().toLowerCase(), r.values?.value ?? r.value]));
  const out = {};
  for (const k of TYPE_KEYS) { try { const v = JSON.parse(by[`feed_name_${k}`] || 'null'); if (v && (v.name || v.plain)) out[k] = { ...(v.name && { name: String(v.name).slice(0, 40) }), ...(v.plain && { plain: String(v.plain).slice(0, 60) }) }; } catch {} }
  return out;
}
// The types with any renames applied
export const typesWith = (names = {}) => Object.fromEntries(TYPE_KEYS.map(k => [k, { ...FEED_TYPES[k], ...(names?.[k] || {}), renamed: !!names?.[k] }]));

export const DEFAULT_WEIGHTS = { darsana: 2, reel: 1, sabda: 1, upadesa: 1, rsi: 1, shelf: 0.5, course: 0.5, stotra: 0.5 };
// The guidelines staff read on the look before they make a post (Jake's text, Dec 16 2026)
export const RULES_TEXT = [
  ['Give every post a clear purpose', 'Teach, introduce an idea or teacher, start a conversation, or share a relevant offering. Know what someone gains from seeing it.'],
  ['Choose content that feels like us', 'Stay close to our teachings, traditions, and community. Keep the voice warm and thoughtful, and explain unfamiliar terms plainly.'],
  ['Choose imagery that fits the teaching', 'Know who or what the artwork shows, and that it suits the tradition: Krishna is no stand-in for Non‑Dual Tantra. If unsure, ask the teaching team.'],
  ['Use the approved designs', 'Start from a template, on Pine, Terra, Ivory, or Sand. Keep its fonts, spacing, and image treatment, and keep covers simple.'],
  ['Make it easy to read', 'Check it on a phone. Clear contrast, alt text on images, captions on videos, and the key details in the caption too.'],
  ['Balance the upcoming posts', 'Mix teachings, artwork, community, and promotions. Don’t repeat topics or bunch text-heavy posts, and leave room for timely news.'],
  ['Check the facts and the next step', 'Confirm names, quotes, credits, dates, times, and links. For promotions, say what’s offered and how to sign up.'],
  ['Choose a useful time to publish', 'Give enough notice for events and courses, and space out important announcements so each is seen.'],
];
export const RULES_CHECK = 'Before scheduling: is it useful, clear, accurate, consistent, and timely? If not, revise it first.';

const T = v => String(v ?? '').trim().toUpperCase();
const addD = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const monOf = d => addD(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));
const gone = p => ['Deleted', 'Skip', 'Failed', 'Needs edit'].includes(p.status);
// A post that takes a place in the grid (a feed post, not a story, not the old standing This Week at EP carousel)
export const inGrid = p => !gone(p) && isFeed(p) && T(p.is_standing) !== 'TRUE' && /^\d{4}-\d{2}-\d{2}$/.test(p.publish_date || '');
// A post made from "Create Post" can go out beside its day's suggested type rather than in its place (Dec 17 2026): its template_fields
// carry _extra. It takes its place in the grid, but the day still asks for the suggested post.
export const isExtra = p => { try { return JSON.parse(p.template_fields || '{}')._extra === true; } catch { return false; } };

// Weights from the Rules tab rows (setting feed_weight_<type>), else the defaults. Numbers from 0 to 7, in halves.
export function weightsOf(rows = []) {
  const by = Object.fromEntries(rows.map(r => [String(r.values?.setting ?? r.setting ?? '').trim().toLowerCase(), r.values?.value ?? r.value]));
  return Object.fromEntries(TYPE_KEYS.map(k => { const v = Number(String(by[`feed_weight_${k}`] ?? '').trim()); return [k, by[`feed_weight_${k}`] !== undefined && Number.isFinite(v) && v >= 0 && v <= 7 ? Math.round(v * 2) / 2 : DEFAULT_WEIGHTS[k]]; }));
}
export const weeklyTotal = w => TYPE_KEYS.reduce((n, k) => n + (Number(w[k]) || 0), 0);

// Which type a post is: the template it was made from, else its post type, else a guess (a Reel is a Reel; a designed card or a
// carousel carries words; anything else is taken to be a painting)
export function typeOf(p) {
  const tpl = String(p.template_id || '');
  const hit = TYPE_KEYS.find(k => FEED_TYPES[k].template === tpl || k === tpl);
  if (hit) return hit;
  const label = `${p.content_pillar || ''} ${p.pillar || ''}`.toLowerCase();
  const named = TYPE_KEYS.find(k => label.includes(FEED_TYPES[k].name.toLowerCase()) || label.includes(FEED_TYPES[k].plain.toLowerCase()));
  if (named) return named;
  if (p.media_kind === 'reel') return 'reel';
  if (['concept', 'sanskrit'].includes(tpl) || /yoga concept|sanskrit/.test(label)) return 'sabda';
  if (tpl === 'verse' || /translation|teaching/.test(label)) return 'upadesa';
  if (tpl === 'event' || /course|promo|launch/.test(label)) return 'course';
  return null;
}
export function isWordy(p) {
  if (T(p.text_heavy) === 'TRUE') return true;
  if (T(p.text_heavy) === 'FALSE') return false;
  const k = typeOf(p);
  if (k === 'rsi') { try { return JSON.parse(p.template_fields || '{}').layout === 'arch'; } catch { return false; } }
  if (k) return FEED_TYPES[k].wordy;
  return !!p.template_id || p.media_kind === 'carousel';
}

// How many of each type a fortnight should hold: twice the weekly weight, rounded
const fortnight = w => Object.fromEntries(TYPE_KEYS.map(k => [k, Math.max(0, Math.round((Number(w[k]) || 0) * 2))]));
// The fortnights run in pairs of weeks from a fixed Monday, so every page agrees on where one starts
const EPOCH = '2026-01-05';
export const fortnightOf = date => { const m = monOf(date), weeks = Math.round((Date.parse(m) - Date.parse(EPOCH)) / 6048e5); return addD(EPOCH, 7 * (weeks - (((weeks % 2) + 2) % 2))); };

// The plan: one entry per day from `from` for `days` days.
//   { date, type, wordy, posts: [the grid posts that day], extras: [posts beside a still-open suggestion], planned: true when nothing is made yet (the type is Ops' pick), missed: a past day with nothing }
// Days already holding a post keep it; empty days get a type so that the fortnight's mix comes out right and no two word-led posts touch.
export function planFeed({ posts = [], from, days = 14, weights = DEFAULT_WEIGHTS, today = '' } = {}) {
  const grid = posts.filter(inGrid);
  const end = addD(from, days - 1);
  const blockStart = fortnightOf(from), blockEnd = addD(fortnightOf(end), 13);
  // Every day of the whole fortnights that cover the range, so the mix is counted over full fortnights
  const all = [];
  for (let d = blockStart; d <= blockEnd; d = addD(d, 1)) all.push(d);
  const byDay = Object.fromEntries(all.map(d => [d, grid.filter(p => p.publish_date === d)]));
  // The sequence as the grid will show it: earlier posts (the last few, for the neighbour rule), then one place per day
  const before = grid.filter(p => p.publish_date < blockStart).sort((a, b) => (a.publish_date + (a.publish_time_ET || '')).localeCompare(b.publish_date + (b.publish_time_ET || ''))).slice(-3).map(p => ({ wordy: isWordy(p), type: typeOf(p) }));
  const seq = [...before];
  const slots = []; // indexes in seq of days to decide
  for (const d of all) {
    for (const p of byDay[d]) seq.push({ date: d, wordy: isWordy(p), type: typeOf(p), fixed: true, extra: isExtra(p) });
    if (byDay[d].some(p => !isExtra(p))) continue;
    if (today && d < today) continue; // a day that passed with nothing posted takes no place in the grid
    slots.push(seq.length); seq.push({ date: d, wordy: null, type: null, fixed: false });
  }
  // Each fortnight's quota, less what its days already hold
  for (const bs of [...new Set(all.map(fortnightOf))]) {
    const be = addD(bs, 13), q = fortnight(weights);
    for (const s of seq) if (s.fixed && !s.extra && s.date >= bs && s.date <= be && s.type && q[s.type] > 0) q[s.type]--;
    const mine = slots.filter(i => seq[i].date >= bs && seq[i].date <= be);
    // A quota bigger than the free days loses its lightest types first; free days left over become paintings (Darśana)
    let bag = TYPE_KEYS.flatMap(k => Array(q[k]).fill(k));
    if (bag.length > mine.length) bag = TYPE_KEYS.flatMap(k => Array(q[k]).fill(k)).sort((a, b) => (weights[b] || 0) - (weights[a] || 0)).slice(0, mine.length);
    while (bag.length < mine.length) bag.push('darsana');
    assign(seq, mine, bag);
  }
  const plan = [];
  for (let d = from; d <= end; d = addD(d, 1)) {
    const own = byDay[d] || [], fill = own.filter(p => !isExtra(p)), extras = own.filter(isExtra);
    const s = !fill.length && seq.find(x => x.date === d && !x.fixed);
    // extras: posts that go out beside the day's suggestion, which still stands
    if (s) plan.push({ date: d, type: s.type, wordy: s.wordy, posts: [], extras, planned: true });
    else if (own.length) plan.push({ date: d, type: typeOf(fill[0] || own[0]), wordy: own.some(isWordy), posts: own, extras: [], planned: false });
    else plan.push({ date: d, type: null, wordy: false, posts: [], extras: [], planned: false, missed: true });
  }
  return plan;
}

// Put the bag of types on the free places: no word-led post one or three places from another (hard), and as few repeats of the
// type just before as possible (soft). A small search; if the bag can't fit, the leftover word-led types become paintings.
function assign(seq, places, bag) {
  const wordyAt = i => seq[i]?.wordy === true;
  const clash = i => wordyAt(i - 1) || wordyAt(i - 3) || wordyAt(i + 1) || wordyAt(i + 3);
  const counts = {}; for (const k of bag) counts[k] = (counts[k] || 0) + 1;
  // Word-led posts are tried first at evenly spaced places, so they spread through the fortnight instead of bunching at its start
  const m = bag.filter(k => FEED_TYPES[k].wordy).length, P = places.length;
  const ideal = new Set(Array.from({ length: m }, (_, j) => Math.min(P - 1, Math.floor((j + 0.5) * P / m))));
  let best = null, steps = 0;
  const go = (n, repeats) => {
    if (++steps > 20000 || (best && repeats >= best.repeats)) return;
    if (n === places.length) { best = { repeats, picks: places.map(i => seq[i].type) }; return; }
    const i = places[n], prev = seq[i - 1]?.type, want = ideal.has(n) ? 1 : 0;
    const keys = Object.keys(counts).filter(k => counts[k] > 0).sort((a, b) => (Math.abs(FEED_TYPES[a].wordy - want) - Math.abs(FEED_TYPES[b].wordy - want)) || ((a === prev) - (b === prev)) || (counts[b] - counts[a]) || a.localeCompare(b));
    for (const k of keys) {
      const w = FEED_TYPES[k].wordy;
      if (w && clash(i)) continue;
      counts[k]--; seq[i].type = k; seq[i].wordy = w;
      go(n + 1, repeats + (k === prev ? 1 : 0));
      counts[k]++; seq[i].type = null; seq[i].wordy = null;
      if (best && best.repeats === 0) return;
    }
  };
  go(0, 0);
  if (best) { places.forEach((i, n) => { seq[i].type = best.picks[n]; seq[i].wordy = FEED_TYPES[best.picks[n]].wordy; }); return; }
  // No arrangement fits: place greedily, swapping in a painting where a word-led type would touch another
  const left = [...bag];
  for (const i of places) {
    const k = left.find(x => !FEED_TYPES[x].wordy || !clash(i)) || 'darsana';
    if (left.includes(k)) left.splice(left.indexOf(k), 1);
    seq[i].type = k; seq[i].wordy = FEED_TYPES[k].wordy;
  }
}

// May a Ṛṣi post on this day use the arch (which carries words)? Only when neither grid neighbour, side by side or stacked, carries words.
export function archAllowed(plan, date) {
  const flat = plan.flatMap(d => (d.posts.length ? d.posts.map(() => d) : [d]));
  const i = flat.findIndex(d => d.date === date);
  if (i < 0) return true;
  return ![i - 3, i - 1, i + 1, i + 3].some(j => flat[j] && flat[j].date !== date && flat[j].wordy);
}
