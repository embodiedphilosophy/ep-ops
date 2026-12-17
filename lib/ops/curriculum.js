// Program Design › Curriculum (Jacob, 17 Dec 2026): what a program is made of, from one lecture to a year of several kinds of session.
// Kept in Ops only, on the program's Course Library entry (curriculum: the list below). It plans; it does not make or change anything on
// the schedule. The old Genre answer now comes from the shape of the curriculum (genreOf), so everything that reads Genre keeps working.
export const BASE_TYPES = [['course', 'Courses', 'course', 'courses'], ['lecture', 'Lectures', 'lecture', 'lectures'], ['workshop', 'Workshops', 'workshop', 'workshops'],
  ['meditation', 'Meditations', 'meditation', 'meditations']];
export const MAX_ITEMS = 12, MAX_COUNT = 99;
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const idOf = s => text(s, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// One line of the curriculum: { id, type ('course' | 'lecture' | 'workshop' | 'meditation' | a made-up type's id), label (made-up types only),
// count (how many), modules (courses only: how many modules in each course), note }
export function curriculumOf(o) {
  return (Array.isArray(o?.curriculum) ? o.curriculum : []).map((c, i) => ({ id: c.id || `c${i}`, type: c.type || 'workshop', label: c.label || '', count: Number(c.count) || 1, modules: Number(c.modules) || 0, note: c.note || '' }));
}
export function curriculumChanges(list) {
  if (!Array.isArray(list)) return { error: 'The curriculum needs a list.' };
  const out = [], made = [];
  for (const [i, c] of list.slice(0, MAX_ITEMS).entries()) {
    let type = text(c?.type, 40), label = '';
    if (!BASE_TYPES.some(t => t[0] === type)) {
      label = text(c?.label, 40); type = idOf(type) || idOf(label);
      if (!type || !label) return { error: 'Give the new type a name.' };
      made.push([type, label]);
    }
    const count = Math.round(Number(c?.count)), modules = Math.round(Number(c?.modules) || 0);
    if (!(count >= 1 && count <= MAX_COUNT)) return { error: 'How many? Choose a number from 1 to 99.' };
    if (type === 'course' && !(modules >= 1 && modules <= MAX_COUNT)) return { error: 'How many modules in each course?' };
    out.push({ id: text(c?.id, 24) || `c${Date.now().toString(36)}${i}`, type, label, count, modules: type === 'course' ? modules : 0, note: text(c?.note, 200) });
  }
  return { curriculum: out, made };
}
// The Genre this shape of program has (the same answers the old Genre question gave)
export function genreOf(items, current = '') {
  if (!items.length) return current;
  const kinds = new Set(items.map(c => c.type)), total = items.reduce((n, c) => n + c.count, 0), only = items[0].type;
  if (kinds.size > 1) return 'curriculum';
  if (only === 'course') return total === 1 ? 'course' : 'curriculum';
  if (only === 'lecture') return 'lecture';
  if (only === 'workshop' || only === 'meditation') return total === 1 ? 'workshop' : 'lecture';
  return total === 1 ? 'workshop' : 'curriculum';
}
// Modules of a program that is one course (what the old "Number of modules" held)
export const modulesOfCurriculum = items => (items.length === 1 && items[0].type === 'course' && items[0].count === 1 ? items[0].modules : null);
export const typeLabel = (type, custom = [], label = '') => (BASE_TYPES.find(t => t[0] === type) || [])[1] || label || (custom.find(c => c[0] === type) || [])[1] || type;
export function summaryOf(items, custom = []) {
  if (!items.length) return '';
  return items.map(c => {
    const t = BASE_TYPES.find(x => x[0] === c.type), word = t ? (c.count === 1 ? t[2] : t[3]) : (c.label || typeLabel(c.type, custom)).toLowerCase();
    return `${c.count} ${word}${c.type === 'course' ? ` of ${c.modules} module${c.modules === 1 ? '' : 's'}${c.count > 1 ? ' each' : ''}` : ''}`;
  }).join(' · ');
}
