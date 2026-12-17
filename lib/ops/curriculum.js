// Program Design › Curriculum (Jacob, 17 Dec 2026): what a program is made of. One row is one thing: a lecture, a workshop, a meditation, or a
// course with its modules nested under it (within Wisdom School a course is called a Learning Pathway). Rows are shown under a heading for
// their kind. Kept in Ops only, on the program's Course Library entry (curriculum: the list below). It plans; it does not make or change anything
// on the schedule. The old Genre answer comes from the shape of the curriculum (genreOf), so everything that reads Genre keeps working.
// Wisdom School includes the Meditation Pass: its meditations are planned in the Meditation Pass program, not here.
export const BASE_TYPES = [['course', 'Courses', 'course', 'courses'], ['lecture', 'Lectures', 'lecture', 'lectures'], ['workshop', 'Workshops', 'workshop', 'workshops'],
  ['meditation', 'Meditations', 'meditation', 'meditations']];
const PATHWAY = ['course', 'Learning Pathways', 'learning pathway', 'learning pathways'];
export const MAX_ITEMS = 120, MAX_MODULES = 24, NEW_MODULES = 4;
const text = (v, n) => String(v ?? '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, n);
const line = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const idOf = s => line(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const newId = (p, i) => `${p}${Date.now().toString(36)}${i}`;

// Wisdom School (the general program or a year of it): courses are Learning Pathways, and the Meditation Pass is included
export const isWisdom = title => /wisdom\s*school/i.test(String(title || ''));
// The kinds a program offers, with the names it uses for them: [id, heading, one, many]
export const kindsFor = wisdom => (wisdom ? [PATHWAY, ...BASE_TYPES.filter(t => t[0] !== 'course' && t[0] !== 'meditation')] : BASE_TYPES);
const blankModules = n => Array.from({ length: n }, (_, i) => ({ id: `m${i + 1}`, title: '' }));

// An entry saved before rows (17 Dec 2026) held lines with a count ("12 lectures"). It is shown in the new layout, one row per thing, the
// lectures titled from the themes of the year; nothing is stored until staff change something or press Save. Wisdom School's meditation
// lines are left out: they belong to the Meditation Pass.
const isOld = c => c && (c.count !== undefined || typeof c.modules === 'number' || c.note !== undefined) && !('title' in c);
function expand(list, themes, wisdom) {
  const out = [];
  let t = 0;
  for (const [i, c] of list.entries()) {
    const type = c.type || 'workshop', n = Math.max(1, Math.min(MAX_ITEMS, Number(c.count) || 1));
    if (wisdom && type === 'meditation') continue;
    for (let k = 0; k < n && out.length < MAX_ITEMS; k++) {
      const th = type === 'lecture' ? themes[t++] : null;
      out.push({ id: `${c.id || `c${i}`}-${k + 1}`, type, label: c.label || '', title: th?.title || '', description: th?.question || (k === 0 ? c.note || '' : ''),
        modules: type === 'course' ? blankModules(Math.max(1, Math.min(MAX_MODULES, Number(c.modules) || NEW_MODULES))) : [] });
    }
  }
  return out;
}

// The rows of an entry: { id, type ('course' | 'lecture' | 'workshop' | 'meditation' | a made-up type's id), label (made-up types only),
// title, description, modules (courses only: [{ id, title }]) }
export function curriculumOf(o) {
  const raw = Array.isArray(o?.curriculum) ? o.curriculum : [];
  if (raw.some(isOld)) return expand(raw, Array.isArray(o?.themes) ? o.themes : [], isWisdom(o?.title));
  return raw.map((c, i) => ({ id: c.id || `c${i}`, type: c.type || 'workshop', label: c.label || '', title: c.title || '', description: c.description || '',
    modules: c.type === 'course' ? (Array.isArray(c.modules) ? c.modules : []).map((m, j) => ({ id: m?.id || `m${j + 1}`, title: m?.title || '' })) : [] }));
}
// Does this entry still hold the old lines? (Then the page offers Save to keep it in the new layout.)
export const isOldCurriculum = o => (Array.isArray(o?.curriculum) ? o.curriculum : []).some(isOld);

export function curriculumChanges(list) {
  if (!Array.isArray(list)) return { error: 'The curriculum needs a list.' };
  if (list.length > MAX_ITEMS) return { error: `A curriculum can hold up to ${MAX_ITEMS} things.` };
  const out = [], made = [];
  for (const [i, c] of list.entries()) {
    let type = line(c?.type, 40), label = '';
    if (!BASE_TYPES.some(t => t[0] === type)) {
      label = line(c?.label, 40); type = idOf(type) || idOf(label);
      if (!type || !label) return { error: 'Give the new kind a name.' };
      made.push([type, label]);
    }
    const mods = type === 'course' ? (Array.isArray(c?.modules) ? c.modules : []).slice(0, MAX_MODULES + 1) : [];
    if (type === 'course' && !mods.length) return { error: 'A course or learning pathway needs at least one module.' };
    if (mods.length > MAX_MODULES) return { error: `A course can have up to ${MAX_MODULES} modules.` };
    out.push({ id: line(c?.id, 40) || newId('c', i), type, label, title: line(c?.title, 160), description: text(c?.description, 1500),
      modules: mods.map((m, j) => ({ id: line(m?.id, 24) || `m${j + 1}`, title: line(m?.title, 160) })) });
  }
  return { curriculum: out, made };
}
// The Genre this shape of program has (the same answers the old Genre question gave)
export function genreOf(items, current = '') {
  if (!items.length) return current;
  const kinds = new Set(items.map(c => c.type)), total = items.length, only = items[0].type;
  if (kinds.size > 1) return 'curriculum';
  if (only === 'course') return total === 1 ? 'course' : 'curriculum';
  if (only === 'lecture') return 'lecture';
  if (only === 'workshop' || only === 'meditation') return total === 1 ? 'workshop' : 'lecture';
  return total === 1 ? 'workshop' : 'curriculum';
}
// Modules of a program that is one course (what the old "Number of modules" held)
export const modulesOfCurriculum = items => (items.length === 1 && items[0].type === 'course' ? items[0].modules.length || null : null);
export const typeLabel = (type, custom = [], label = '', wisdom = false) => (kindsFor(wisdom).find(t => t[0] === type) || BASE_TYPES.find(t => t[0] === type) || [])[1] || label || (custom.find(c => c[0] === type) || [])[1] || type;
// The kind in the singular, for buttons: "lecture", "learning pathway", or a made-up kind's own name
export const typeOne = (type, custom = [], label = '', wisdom = false) => (kindsFor(wisdom).find(t => t[0] === type) || BASE_TYPES.find(t => t[0] === type) || [])[2] || (label || (custom.find(c => c[0] === type) || [])[1] || type).toLowerCase();
// "12 lectures · 2 learning pathways of 4 modules"
export function summaryOf(items, custom = [], wisdom = false) {
  const groups = [];
  for (const c of items) { const g = groups.find(x => x.type === c.type); if (g) g.list.push(c); else groups.push({ type: c.type, label: c.label, list: [c] }); }
  return groups.map(({ type, label, list }) => {
    const t = kindsFor(wisdom).find(x => x[0] === type) || BASE_TYPES.find(x => x[0] === type), n = list.length;
    const word = t ? (n === 1 ? t[2] : t[3]) : (label || typeLabel(type, custom)).toLowerCase();
    if (type !== 'course') return `${n} ${word}`;
    const ms = [...new Set(list.map(c => c.modules.length))];
    return `${n} ${word}${ms.length === 1 ? ` of ${ms[0]} module${ms[0] === 1 ? '' : 's'}${n > 1 ? ' each' : ''}` : ''}`;
  }).join(' · ');
}
