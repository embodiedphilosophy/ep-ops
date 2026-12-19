// Course Library: the offering record, its choices, and the rules for when it can be published.
// Pure functions only (no network), so the desk, the form and the tests share one set of rules.

// Dec 19 2026 (Jake): the Course Library's categories, kinds and topics. The key `programme` is kept (the catalog column and the
// website read it); staff see it as "Category". The website (ep-website lib/catalog.js) carries the same lists and the same old names.
export const PROGRAMMES = [['meditation_pass', 'Meditation Pass'], ['wisdom_school', 'Wisdom School'], ['sadhana_school', 'Sādhana School'], ['seasonal', 'Seasonal Sādhanas'], ['learning_pathways', 'Learning Pathways'], ['specialization', 'Specialization'], ['special_events', 'Special Events'], ['on_demand', 'On Demand Courses']];
export const PROGRAMME_COLOURS = { meditation_pass: '#B98A3E', wisdom_school: '#A5432A', sadhana_school: '#20302A', seasonal: '#7D3F52', learning_pathways: '#83341F', specialization: '#3F5A6B', special_events: '#6B5B2E', on_demand: '#5A5346' };
export const ACCESS_BADGE = { pwyc: 'PWYC', purchase: 'COURSE', meditation_pass: 'MEDITATION PASS', wisdom_school: 'WISDOM SCHOOL', ws_plus: 'WS PLUS', sadhana_school: 'SĀDHANA SCHOOL' };
export const ACCESS = [['pwyc', 'Pay what you can'], ['purchase', 'Buy once (fixed price)'], ['meditation_pass', 'Meditation Pass'], ['wisdom_school', 'Wisdom School'], ['ws_plus', 'Wisdom School Plus'], ['sadhana_school', 'Sādhana School']];
export const KINDS = ['Live Online', 'Workshop', 'Course', 'Thematic Sādhanas', 'Seasonal Deep Dives', 'Certificate Programs'];
export const FORMATS = ['Live', 'On demand', 'In person'];
export const DEPTHS = ['Start here', 'Deepen', 'Formation'];
export const TOPICS = ['Non-Dual Śākta-Śaiva', 'Tantra', 'Yoga Philosophy', 'Meditation', 'Breathwork', 'Buddhism', 'Western Philosophy', 'Divine Feminine', 'Somatic Approaches', 'Skills for Yoga Teachers', 'Sanskrit & Mantra'];
// The names used before Dec 19 2026, read as the new ones until an entry is re-sorted (the website reads them the same way)
export const OLD_PROGRAMMES = { meditation_mondays: 'meditation_pass' };
export const OLD_KINDS = { 'seasonal sādhanas': 'Seasonal Deep Dives', 'seasonal sadhanas': 'Seasonal Deep Dives', 'live practice': 'Live Online', certificate: 'Certificate Programs', season: 'Thematic Sādhanas', 'learning pathway': 'Course', 'immersion / retreat': 'Workshop' };
export const OLD_TOPICS = { mantra: 'Sanskrit & Mantra', sanskrit: 'Sanskrit & Mantra' };
// The member Library's heading each old category had on the website before Dec 19 2026. A member's stars are keyed by an item's
// heading, so re-sorting an entry that has no Library topic of its own keeps its old heading as its library_key.
export const OLD_HEADING = { meditation_mondays: 'Meditation Mondays', wisdom_school: 'Wisdom School', learning_pathways: 'Learning Pathways', sadhana_school: 'Sādhana School', seasonal: 'Seasonal Sādhanas', on_demand: 'On demand' };
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const programmeKey = v => { const k = String(v || '').trim(); return PROGRAMMES.some(p => p[0] === k) ? k : OLD_PROGRAMMES[k] || ''; };
export const kindName = v => KINDS.find(k => fold(k) === fold(v)) || OLD_KINDS[fold(v)] || '';
export const topicNames = list => [...new Set((list || []).map(t => TOPICS.find(x => fold(x) === fold(t)) || OLD_TOPICS[fold(t)]).filter(Boolean))];
// An entry read in today's names (what the form and the desk show); `legacy` says whether anything was still in the old ones
export function inNewNames(o) {
  const programme = programmeKey(o.programme), kind = kindName(o.kind), topics = topicNames(o.topics);
  const legacy = programme !== (o.programme || '') || kind !== (o.kind || '') || JSON.stringify(topics) !== JSON.stringify(o.topics || []);
  return { ...o, programme, kind, topics, legacy };
}

// Re-sorting (Website › Course Library, "Re-sort into the categories"): a suggestion for every entry, from its old names, its
// title and its description. Staff check each one before it is saved; nothing here writes.
const RULES = [
  ['Non-Dual Śākta-Śaiva', /saiva|shaiva|kashmir|pratyabhij|recognition|spanda|siva sutra|shiva sutra|abhinava|utpala|ksemaraja|trika|sakta/],
  ['Tantra', /tantr|chakra|cakra|kundalini|matsyendra|srividya|sri vidya|kali|tripura/],
  ['Yoga Philosophy', /yoga sutra|patanjali|yoga philosoph|samkhya|bhagavad|upanisad|upanishad|vedanta|darsana|darshana/],
  ['Meditation', /meditat|dhyana|samadhi|samyama|mindful|sit\b|contemplat/],
  ['Breathwork', /breath|pranayama|prana\b|hamsa|swan song/],
  ['Buddhism', /buddh|dharma talk|tibetan|bardo|zen|vipassana|madhyamaka|nagarjuna|yogacara|dzogchen/],
  ['Western Philosophy', /western|plato|aristot|stoic|kant|hegel|spinoza|nietzsche|heidegger|mystic|christian|neoplaton|socrat/],
  ['Divine Feminine', /goddess|devi|kali|sakti|shakti|lalita|tripura|feminine|navaratri|durga|laksmi|lakshmi|sarasvati|saraswati/],
  ['Somatic Approaches', /somatic|body|embodi|trauma|nervous system|alignment|movement|asana/],
  ['Skills for Yoga Teachers', /teacher|teaching|ytt|toolkit|sequenc|cueing|200.hour|300.hour|slbt|upaya/],
  ['Sanskrit & Mantra', /sanskrit|mantra|chant|japa|nada|devanagari/],
];
export function suggestSorting(o) {
  const now = inNewNames(o);
  const text = fold([o.title, o.card_label, o.series, o.description, ...(o.included || [])].join(' '));
  const oldKind = fold(o.kind), oldProg = String(o.programme || '').trim();
  const why = [];
  // Category
  let programme = now.programme;
  if (/certific/.test(oldKind) || /certific/.test(text)) { programme = 'specialization'; why.push('a certificate, so Specialization'); }
  else if (oldKind === 'learning pathway' || /learning pathway/.test(text)) { programme = 'learning_pathways'; why.push('a learning pathway'); }
  else if (oldKind === 'immersion / retreat' || /retreat|summit|symposium|resolution|conference/.test(text)) { programme = 'special_events'; why.push('an event, retreat or summit'); }
  else if (oldProg === 'meditation_mondays') why.push('Meditation Mondays is now the Meditation Pass');
  // Kind (Jake, Dec 19 2026): the festival and seasonal practices (Navarātri, the 21-day haṃsa sādhana) go
  // under the Seasonal Sādhanas category as Seasonal Deep Dives; Thematic Sādhanas are the Sādhana School terms (each season's theme, 2024 on)
  let kind = now.kind;
  const ssTerm = oldKind === 'season' || /sadhana school/.test(text) && /\b(fall|autumn|winter|spring|summer|term|season|semester)\b/.test(text);
  if (programme === 'specialization') kind = 'Certificate Programs';
  else if (oldProg === 'seasonal' || /navaratri|navratri|21.day|twenty.one.day|swan song|hamsa/.test(text)) { programme = 'seasonal'; kind = 'Seasonal Deep Dives'; why.push('a seasonal sādhana: Seasonal Sādhanas, Seasonal Deep Dives'); }
  else if (ssTerm) { kind = 'Thematic Sādhanas'; why.push('a Sādhana School term'); }
  else if (/workshop|open session|practicum|weekend/.test(text)) kind = 'Workshop';
  else if (!kind && (programme === 'meditation_pass' || /\blive\b|weekly|mondays/.test(text))) kind = 'Live Online';
  else if (!kind) kind = 'Course';
  if (kind !== now.kind) why.push(now.kind ? `kind ${now.kind} → ${kind}` : `kind ${kind}`);
  // Topics: what it already has, plus what its words point to
  const found = RULES.filter(([, re]) => re.test(text)).map(([t]) => t);
  const topics = TOPICS.filter(t => now.topics.includes(t) || found.includes(t));
  const added = topics.filter(t => !now.topics.includes(t));
  if (added.length) why.push(`topics from its words: ${added.join(', ')}`);
  const changed = programme !== (o.programme || '') || kind !== (o.kind || '') || JSON.stringify(topics) !== JSON.stringify(o.topics || []);
  return { id: o.offering_id, title: o.title || 'Untitled', status: o.status, before: { programme: o.programme || '', kind: o.kind || '', topics: o.topics || [] }, programme, kind, topics, why, changed };
}
export const MULTI_TEACHER = ['wisdom_school', 'sadhana_school'];
// The member Library in Circle (Dec 15 2026: one source). Every Course Library entry says whether and how it shows there; the
// website's Circle Library reads only these (ep-website lib/library/load.js). Blank fields fall back to the listing's own.
export const LIBRARY_SHOW = [['', 'On the website and in the member Library'], ['hide', 'On the website only'], ['only', 'In the member Library only']];
export const LIBRARY_LEVELS = ['Foundations', 'Deepening', 'Advanced'];
// Who sees it in the Library, in the Library's own words (each also opens it to the memberships above). Blank: from the access level.
export const LIBRARY_ACCESS = [['', 'From the access level'], ['everyone', 'Everyone'], ['meditation', 'Meditation Pass'], ['wisdom', 'Wisdom School'], ['wisdom plus', 'Wisdom School Plus'], ['sadhana', 'Sādhana School'], ['mentee', 'Mentees']];
export const libraryOnly = o => o.library === 'only';
// Where a program lives in Circle (Dec 15 2026, Jake: set in Program Design). Push to Circle builds whichever it is.
export const CIRCLE_HOMES = [
  ['course', 'A course', 'Lessons in order, one per session, with the readings and the replay under each. For something taught from start to finish: a workshop series, an immersion, an on-demand course.'],
  ['space', 'A space', 'A place where members gather: posts and discussion, with the live sessions as events. For something ongoing: a season, a practice group, a membership.'],
];
// What Push to Circle would do, in plain words (the form shows it before the button)
export function pushWouldDo(o, { hasHome = false } = {}) {
  if (!o.circle_home) return 'Choose whether it’s a course or a space first.';
  if (hasHome || o.circle_course_id || o.circle_space_id) return 'Its name in Circle is brought in step with this title.';
  return o.circle_home === 'space'
    ? 'Makes a hidden space for members to gather, and an events space for the live sessions.'
    : 'Makes a hidden course space with a draft lesson for each session, and an events space for the live sessions.';
}

// The program's track → its Course Library programme (a guess staff can change)
const TRACK_PROGRAMME = { MM: 'meditation_pass', WS: 'wisdom_school', WSML: 'wisdom_school', WSQ: 'wisdom_school', SS: 'sadhana_school', SU: 'sadhana_school', SEASON: 'seasonal', EVENT: 'on_demand', LRL: 'on_demand' };
export const programmeForTrack = t => TRACK_PROGRAMME[String(t || '').toUpperCase()] || '';

// Where an entry goes, in staff's words (the button's label and the note under it). The publish button's label (lib/ops/publishall.js).
export function placesFor(o) {
  const out = [];
  if (o.library !== 'only') out.push('the website');
  if (o.library !== 'hide') out.push('the member Library');
  if (o.circle_home) out.push('Circle');
  return out;
}
export const placesLine = list => list.length <= 1 ? (list[0] || 'the Course Library') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;

export const label = (list, v) => (list.find(([k]) => k === v) || [])[1] || v || '';
export const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// Fields Circle owns: staff change these in Circle, never here (Dec 15 2026: not the title any more, which is set here and sent to Circle). Used for "Changed in Circle" and the read-only panel.
export const CIRCLE_FIELDS = ['price_label', 'checkout_url', 'cover_url', 'circle_status'];
// Fields that come from teacher onboarding and stay editable
export const ONBOARDING_FIELDS = ['description', 'included', 'sessions', 'teachers', 'length', 'next_date'];

export function blankOffering(over = {}) {
  return {
    offering_id: '', circle_course_id: '', circle_paywall_id: '', onboarding_id: '', onboarding_source: '',
    title: '', cover_url: '', cover_override: '', price_label: '', checkout_url: '', circle_status: 'published',
    access: '', requires: '', unlock_note: '', programme: '', card_label: '', kind: '', format: '', depth: '', topics: [],
    teachers: [], length: '', next_date: '', next_session: '', ce_hours: '', description: '', included: [], sessions: [],
    director_email: '', promise: '', live_label: '', when_label: '', sort_order: '', pwyc_amounts: '', sources: {},
    series: '', circle_home: '',
    library: '', library_topic: '', library_topic_2: '', library_level: '', library_label: '', library_note: '', library_url: '', library_access: '', library_key: '', circle_space_id: '',
    status: 'draft', skipped: false, found_at: '', published_at: '', updated_at: '',
    published_snapshot: null, flags: { circle: null, onboarding: null },
    ...over,
  };
}

export const coverOf = o => o.cover_override || o.cover_url || '';

// The nine fields on the inbox progress bar
export const NINE = [
  ['programme', o => !!o.programme], ['card_label', o => !!o.card_label.trim()], ['kind', o => !!o.kind], ['format', o => !!o.format], ['depth', o => !!o.depth],
  ['topics', o => o.topics.length > 0], ['teachers', o => o.teachers.length > 0], ['description', o => !!o.description.trim()], ['included', o => o.included.some(l => l.trim())],
];
export const progress = o => NINE.filter(([, ok]) => ok(o)).length;

// Faculty who still owe onboarding. `faculty` is [{ email, name, done }] from the onboarding link.
export const facultyPending = o => (o.faculty || []).filter(f => !f.done);

// What must be true before Publish. Each item: { key, label, ok, required }.
export function checklist(o, { faculty = null } = {}) {
  // An item only in the member Library (a pathway, a season's space) needs a title, a topic and a link, nothing the website's card needs
  if (libraryOnly(o)) return [['title', 'Title', !!String(o.title).trim()], ['library_topic', 'Library topic chosen', !!String(o.library_topic).trim()], ['library_url', 'Link for members', /^https:\/\//.test(o.library_url || '')]]
    .map(([key, text, ok]) => ({ key, label: text, ok, required: true }));
  const req = [
    ['programme', 'Category chosen', !!o.programme], ['kind', 'Kind chosen', !!o.kind], ['card_label', 'Card label written', !!o.card_label.trim()],
    ['description', 'Description written', !!o.description.trim()], ['included', 'At least one “What’s included” line', o.included.some(l => l.trim())],
  ].map(([key, text, ok]) => ({ key, label: text, ok, required: true }));
  const pend = faculty ?? facultyPending(o);
  const multi = MULTI_TEACHER.includes(o.programme) || (o.faculty || []).length > 1;
  if (multi && (o.faculty || []).length) req.push({ key: 'faculty', label: pend.length ? `Waiting on ${pend.map(f => f.name || f.email).join(', ')}` : 'Every faculty member has submitted', ok: !pend.length, required: true });
  req.push(
    { key: 'access', label: 'Access level set', ok: !!o.access, required: false },
    { key: 'checkout', label: 'Checkout link from Circle', ok: !!o.checkout_url, required: false },
    { key: 'cover', label: 'Cover picture', ok: !!coverOf(o), required: false },
    { key: 'format', label: 'Format and depth chosen', ok: !!(o.format && o.depth), required: false },
  );
  return req;
}
export const canPublish = (o, ctx) => checklist(o, ctx).filter(c => c.required).every(c => c.ok);

// Everything still missing, by where it shows (Dec 15 2026): the website card, the member Library, Circle. Plain words for the form,
// the program page and the desk. Website items are the publish checklist's; Library and Circle are what makes the entry whole.
export function missingByArea(o) {
  const website = o.library === 'only' ? [] : checklist(o).filter(c => !c.ok).map(c => c.label.replace(/ chosen$| written$| set$/, '') + (c.required ? '' : ' (optional)'));
  const library = o.library === 'hide' ? [] : o.library === 'only' ? checklist(o).filter(c => !c.ok).map(c => c.label) : (o.library_topic ? [] : ['A Library topic (until then it sits under its category)']);
  const circle = [];
  if (!o.circle_home) circle.push('Course or space');
  if (!o.circle_space_id && !o.circle_course_id) circle.push('Not in Circle yet');
  return { website, library, circle };
}
export const missingCount = o => Object.values(missingByArea(o)).flat().filter(x => !/\(optional\)|until then/.test(x)).length;

// Every filter the card will appear under on the site, in plain words
export function filtersLine(o) {
  const parts = [o.programme && label(PROGRAMMES, o.programme), o.kind, o.format, o.depth, ...(o.topics || [])].filter(Boolean);
  if (o.ce_hours) parts.push('CE credit');
  return parts.length ? `Will appear under: ${parts.join(' · ')}` : 'Choose a category, kind, format and topics to see where this appears.';
}

// ---- Flags ----
const same = (a, b) => JSON.stringify(a ?? '') === JSON.stringify(b ?? '');
export const circleSnapshot = o => Object.fromEntries(CIRCLE_FIELDS.map(f => [f, o[f] ?? '']));
export const onboardingSnapshot = o => Object.fromEntries(ONBOARDING_FIELDS.map(f => [f, o.onboarding_values?.[f] ?? '']));
export function circleChanges(o) {
  if (o.status !== 'published' || !o.published_snapshot?.circle) return [];
  return CIRCLE_FIELDS.filter(f => !same(o.published_snapshot.circle[f], o[f]));
}
export function onboardingChanges(o) {
  if (o.status !== 'published' || !o.published_snapshot?.onboarding) return [];
  return ONBOARDING_FIELDS.filter(f => !same(o.published_snapshot.onboarding[f], o.onboarding_values?.[f]));
}

export const FIELD_NAMES = { title: 'Title', price_label: 'Price', checkout_url: 'Checkout link', cover_url: 'Cover picture', circle_status: 'Status', description: 'Description', included: 'What’s included', sessions: 'Sessions', teachers: 'Teachers', length: 'Length', next_date: 'Next date' };

// The state the desk shows: new | changed | published | skipped
export function bucketOf(o) {
  if (o.skipped) return 'skipped';
  if (o.status === 'published') return circleChanges(o).length || onboardingChanges(o).length ? 'changed' : 'published';
  if (o.status === 'unpublished') return 'skipped';
  return 'new';
}
