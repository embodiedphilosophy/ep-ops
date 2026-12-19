// One source for the member Library (Dec 15 2026, Jake): the Course Library catalog. This moves what the two old sheets said
// ("Library Items": hand-kept rows; "Library Topics": how Circle spaces are filed) onto catalog entries, so the website's Circle
// Library (ep-website lib/library/load.js) can read the catalog alone.
//
// planMove is pure: given the two sheets' rows, the Course Library entries and Circle's spaces, it works out what the Library
// showed (the website's old rules, in its order: staff rows, then Circle's courses and filed spaces, then published listings)
// and the change to each entry that keeps it showing the same way. Every item keeps its star key (library_key: the heading it
// had before a topic re-filed it), so members' stars survive.
import { blankOffering, slugify } from './library.js';

// The website's own programme names (ep-website lib/catalog.js PROGRAMMES), the heading a listing had in the old Library
// The member Library's heading for each category. The two old keys keep the heading they had before Dec 19 2026, because a
// member's stars are keyed by it (see OLD_HEADING in library.js, which re-sorting keeps as the entry's library_key)
export const SITE_PROGRAMME = { meditation_pass: 'Meditation Pass', wisdom_school: 'Wisdom School', sadhana_school: 'Sādhana School', learning_pathways: 'Learning Pathways', specialization: 'Specialization', special_events: 'Special Events', on_demand: 'On Demand Courses', meditation_mondays: 'Meditation Mondays', seasonal: 'Seasonal Sādhanas' };
const plain = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const hidden = v => /^(false|no|hide)$/i.test(String(v || '').trim());
const levelOf = s => { const p = plain(s); return !p ? '' : p.startsWith('deep') ? 'Deepening' : p.startsWith('adv') ? 'Advanced' : 'Foundations'; };
const pick = (o, keys) => { for (const k of keys) { const v = k.split('.').reduce((x, p) => x?.[p], o); if (v !== undefined && v !== null && v !== '') return v; } return ''; };
const isCourse = sp => /course/i.test(String(pick(sp, ['space_type', 'type', 'kind'])));
const LIB_ACCESS = ['everyone', 'meditation', 'wisdom', 'wisdom plus', 'sadhana', 'mentee'];
const accessWord = s => { const p = plain(s).replace(/^(meditation pass)$/, 'meditation').replace(/^(wisdom school)$/, 'wisdom').replace(/^(ws plus)$/, 'wisdom plus').replace(/^(sadhana school)$/, 'sadhana').replace(/^mentees$/, 'mentee'); return !p || p === 'all' ? '' : LIB_ACCESS.includes(p) ? p : 'admins'; };

export function planMove({ items = [], topics = [], offerings = [], spaces = [] }) {
  // The topics tab: by Circle space id and by title; its order is the topic order
  const byId = new Map(), byTitle = new Map(), order = [];
  for (const t of topics) {
    const id = String(t.circle_space_id || '').trim(), ti = plain(t.title);
    if (id) byId.set(id, t);
    if (ti) byTitle.set(ti, t);
    const name = String(t.topic || '').trim();
    if (name && !hidden(t.show) && !order.some(x => plain(x) === plain(name))) order.push(name);
  }
  const topicFor = (title, spaceId) => (spaceId && byId.get(String(spaceId))) || byTitle.get(plain(title)) || null;
  const offByTitle = new Map(offerings.map(o => [plain(o.title), o]));
  const offByCourse = new Map(offerings.filter(o => o.circle_course_id).map(o => [String(o.circle_course_id), o]));
  const used = new Set(offerings.map(o => o.offering_id));
  const newId = title => { let base = slugify(title) || 'library-item', id = base, n = 2; while (used.has(id)) id = `${base}-${n++}`; used.add(id); return id; };

  const out = [], seen = new Set(), keep = [];
  // One Library item: its heading before re-filing (the star key), then the topic entry re-files it, as the website did
  const add = (src, base, offering) => {
    const ti = plain(base.title);
    if (!ti || seen.has(ti)) return;
    seen.add(ti);
    const t = topicFor(base.title, base.space_id);
    if (t && hidden(t.show)) { if (offering && offering.status === 'published') out.push({ action: 'hide', source: src, title: base.title, id: offering.offering_id, changes: { library: 'hide' } }); return; }
    const fields = {
      library_topic: (t?.topic || base.department || '').trim(), library_topic_2: String(t?.topic_2 || '').trim(),
      library_level: levelOf(t?.level || base.level), library_label: String(t?.format || base.label || '').trim(), library_note: String(t?.note || base.note || '').trim(),
      library_url: /^https?:\/\//.test(base.url || '') ? base.url : '', library_access: accessWord(base.access), library_key: base.department || '',
      circle_space_id: base.space_id || '',
    };
    if (!keep.includes(fields.library_topic) && fields.library_topic) keep.push(fields.library_topic);
    if (offering && offering.status === 'published') {
      // A listing already on the website: it stays there and gains its Library details
      out.push({ action: 'set', source: src, title: base.title, id: offering.offering_id, changes: { library: '', ...fields } });
    } else {
      // Not on the website (a pathway, a season's space, a draft from Circle): a Library-only entry, published to the catalog
      const id = offering?.offering_id || newId(base.title);
      const teachers = String(base.teachers || '').split(/,|;|\n/).map(n => n.trim()).filter(Boolean).map(name => ({ name, role: '', bio: '', photo: '' }));
      out.push({ action: offering ? 'library-only' : 'create', source: src, title: base.title, id,
        changes: { library: 'only', ...fields, ...(offering ? {} : { title: base.title, teachers, circle_course_id: base.course_id || '' }) } });
    }
  };

  // 1. The hand-kept rows (shown ones; a hidden row showed nothing)
  for (const r of items) if (!hidden(r.publish) && r.department && r.title) add('Library Items', { title: r.title, department: String(r.department).trim(), level: r.level, label: r.label, url: r.url, access: r.access, teachers: r.teachers }, offByTitle.get(plain(r.title)));
  // 2. Circle's courses, and spaces the topics tab files (seasons, Navarātri)
  for (const sp of spaces) {
    const id = String(pick(sp, ['id', 'space_id']) || ''), title = String(pick(sp, ['name', 'title']) || '');
    const t = byId.get(id), listed = !!(t && t.topic && !hidden(t.show));
    if (!isCourse(sp) && !listed) continue;
    const o = offByCourse.get(id) || offByTitle.get(plain(title));
    const group = String(pick(sp, ['space_group_name', 'space_group.name', 'group_name']) || (o && SITE_PROGRAMME[o.programme]) || 'Courses');
    const url = String(pick(sp, ['url', 'space_url', 'public_url']) || (pick(sp, ['slug']) ? `https://ss.embodiedphilosophy.com/c/${pick(sp, ['slug'])}` : ''));
    add('Circle', { title, department: group, level: o ? ({ 'Start here': 'Foundations', Deepen: 'Deepening', Formation: 'Advanced' }[o.depth] || '') : '', label: o?.card_label || o?.kind || 'Course', url, space_id: id, course_id: isCourse(sp) ? id : '', teachers: o ? '' : '' }, o);
  }
  // 3. Published listings nobody filed: they keep their programme as the heading (only a topic entry, if any, changes them)
  for (const o of offerings.filter(x => x.status === 'published')) {
    const ti = plain(o.title);
    if (seen.has(ti)) continue;
    const t = topicFor(o.title, '');
    if (!t) { seen.add(ti); const h = SITE_PROGRAMME[o.programme] || 'Courses'; if (!keep.includes(h)) keep.push(h); continue; }
    add('Library Topics', { title: o.title, department: SITE_PROGRAMME[o.programme] || 'Courses', level: { 'Start here': 'Foundations', Deepen: 'Deepening', Formation: 'Advanced' }[o.depth] || '', label: o.card_label || o.kind || '', url: '' }, o);
  }
  // The topic order: the topics tab's, then any heading the hand-kept rows used, in their order
  const topicsOrder = [...order, ...keep.filter(k => !order.some(x => plain(x) === plain(k)))];
  // Topic entries that found nothing to file (their Circle space isn't in the list, and no item has their title): shown in the preview
  const spaceIds = new Set(spaces.map(sp => String(pick(sp, ['id', 'space_id']) || ''))), titles = new Set([...seen, ...offerings.map(o => plain(o.title))]);
  const unmatched = topics.filter(t => !hidden(t.show) && t.topic && !(String(t.circle_space_id || '').trim() && spaceIds.has(String(t.circle_space_id).trim())) && !titles.has(plain(t.title))).map(t => t.title || t.circle_space_id);
  return { actions: out, topics: topicsOrder, unmatched };
}

// Apply one planned change to an entry (new entries start blank)
export const applyMove = (o, a) => ({ ...(o || blankOffering({ offering_id: a.id, found_at: new Date().toISOString() })), ...a.changes, offering_id: a.id, ...(a.action === 'hide' ? {} : { status: 'published', skipped: false }) });
