// A teacher's own session inside a larger program (Dec 19 2026, Jake: Meditation Resolution 2027). In onboarding they don't write a course
// page: they give the title and description of the session they teach (choosing one of the program's title options if it has none yet), and
// their bio and headshot. What they send goes onto the program's landing page (/lp/meditation-resolution: the day's lecture or meditation, and
// the teachers list) and onto their session in the schedule (its Public Title and Summary, which the website reads).
import { landingFor, saveLanding, landingRows } from './landing';
import { readLandingPages } from './landingpages';

const lower = s => String(s || '').trim().toLowerCase();
const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// "Lecture: Patañjali’s map of the mind" → { kind: 'Lecture', title: 'Patañjali’s map of the mind' }
export function splitTalk(talk) {
  const m = String(talk || '').match(/^(lecture|meditation|talk|practice|session|class|workshop)\s*[:—–-]\s*(.+)$/i);
  return m ? { kind: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), title: m[2].trim() } : { kind: '', title: String(talk || '').trim() };
}
// A placeholder title is no title yet: the teacher chooses one
export const noTitle = t => !String(t || '').trim() || /^(tbd|tba|to be (confirmed|announced|decided)|title to come|untitled)\b/i.test(String(t).trim());

// The day on a symposium page (Meditation Resolution's layout) that a session falls on: by its date ("Fri Jan 1"), else by its place in the run
function dayIndex(list, date, first = '') {
  const d = new Date(`${date}T12:00:00Z`), mon = MON[d.getUTCMonth()], dn = String(d.getUTCDate());
  const i = list.findIndex(x => { const s = lower(x.date).replace(/,/g, ' '); return s.includes(mon) && s.split(/\s+/).includes(dn); });
  if (i >= 0 || !first) return i;
  const n = Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 864e5);
  return n >= 0 && n < list.length ? n : -1;
}
const fieldsFor = kind => /meditat|practice/i.test(kind) ? ['med_title', 'med_text'] : ['lecture_title', 'lecture_text'];

// What the page says about this session now → { title, text } ('' where it says nothing)
export function sessionOnPage(content, { date, kind, first = '' }) {
  const list = content?.days?.list; if (!Array.isArray(list)) return { title: '', text: '' };
  const i = dayIndex(list, date, first); if (i < 0) return { title: '', text: '' };
  const [t, x] = fieldsFor(kind);
  return { title: String(list[i][t] || ''), text: String(list[i][x] || '') };
}

// The page with this session's title and description, and this teacher's bio, role and headshot, put in. Pure.
// → { content, changed: ['the session', 'the teacher'] } (changed is empty when there was nothing to change)
export function patchPage(content, { date, kind, first = '', title, text, teacher = null }) {
  const c = JSON.parse(JSON.stringify(content || {})), changed = [];
  const list = c.days?.list;
  if (Array.isArray(list) && (title !== undefined || text !== undefined)) {
    const i = dayIndex(list, date, first);
    if (i >= 0) {
      const [tk, xk] = fieldsFor(kind), was = JSON.stringify(list[i]);
      if (title !== undefined && String(title).trim()) list[i][tk] = String(title).trim();
      if (text !== undefined && String(text).trim()) list[i][xk] = String(text).trim();
      if (JSON.stringify(list[i]) !== was) changed.push('the session');
    }
  }
  if (teacher?.name) {
    // the teachers list, wherever the layout keeps it
    const box = c.teachers?.list ? c.teachers : c.faculty?.list ? c.faculty : (c.teachers = { ...(c.teachers || {}), list: [] });
    const at = box.list.findIndex(p => lower(p.name) === lower(teacher.name));
    const now = at >= 0 ? { ...box.list[at] } : { name: teacher.name, role: '', bio: '', photo: '' }, was = JSON.stringify(now);
    for (const [k, v] of [['role', teacher.role], ['bio', teacher.bio], ['photo', teacher.photo]]) if (String(v || '').trim()) now[k] = String(v).trim();
    if (JSON.stringify(now) !== was) { if (at >= 0) box.list[at] = now; else box.list.push(now); changed.push('the teacher'); }
  }
  return { content: c, changed };
}

// The program's landing page for an offering: the page its onboarding links to (/lp/<slug>), else the one made for its series
export async function pageFor(o) {
  const slug = (String(o.pageUrl || '').match(/\/lp\/([a-z0-9-]+)/) || [])[1] || '';
  return landingFor(o.series || o.key, slug).catch(() => null);
}

// Put a teacher's session (and/or their bio) on the program's landing page. Not a page made elsewhere or one the website couldn't read.
// → { saved: true, slug, changed } or { saved: false, why }
export async function writeToPage(o, change, user) {
  const page = await pageFor(o);
  if (!page || page.linked || page.unreadable || !page.content) return { saved: false, why: 'its landing page isn’t one Ops can edit' };
  const { content, changed } = patchPage(page.content, { date: o.sessions?.[0]?.date || o.start, kind: change.kind || '', first: o.programStart || '', ...change });
  if (!changed.length) return { saved: true, slug: page.slug, changed };
  const rows = await landingRows({ fresh: true }), row = rows.find(r => r.slug === page.slug);
  const folder = !row && (await readLandingPages().catch(() => ({ pages: [] }))).pages.some(p => p.slug === page.slug);
  await saveLanding({ slug: page.slug, series: row ? (row.series || '') : (o.series || o.key), content, before: page.before || '', status: !row && folder ? 'live' : undefined }, user);
  return { saved: true, slug: page.slug, changed };
}
