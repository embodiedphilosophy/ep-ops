// Step 1 · Program Details (was Foundation): what the program is. It is kept on the program's Course Library entry (every program has one from the
// start), so a finished program is already in the Library. Pure rules here; the save is in app/api/ops/program/route.js.
import { curriculumOf, curriculumChanges, genreOf, modulesOfCurriculum } from './curriculum';
export const TYPES = [['free', 'Free'], ['paid', 'Paid'], ['pwyc', 'Pay what you can']];
export const RUNS = [['live', 'Live, dated'], ['self', 'Self-paced'], ['both', 'Live, then on demand']];
export const GENRES = [['podcast', 'Podcast series'], ['course', 'Multi-module course'], ['lecture', 'Lecture series'], ['curriculum', 'Complex curriculum'], ['retreat', 'Retreat'], ['workshop', 'Single workshop'], ['challenge', 'Practice challenge']];
// Who plans the program: shown as "Planned by" on Program Design's front page
export const PLANNERS = [['house', 'In house'], ['hybrid', 'Hybrid'], ['teacher', 'Teacher']];
export const SCHOOLS = ['Sādhana School', 'Wisdom School', 'Tarka', 'CHITHEADS'];
export const HOMES = [['course', 'Course'], ['space', 'Space'], ['none', 'Not in Circle']];
export const SHORT_MAX = 160;
export const OPENS = [['all', 'All at once'], ['weekly', 'Weekly drip'], ['dates', 'On set dates']];
export const FORGET = ['Teacher’s written OK to resell the recording, and their revenue share (goes to Payroll)', 'Trim and caption each recording; add a transcript for search and access',
  'Handouts, readings or a practice sheet per module', 'Prerequisites and what to have ready (mat, blocks, notebook)', 'Hours toward continuing education, if it will carry a certificate'];

const one = (v, list) => (list.some(x => (Array.isArray(x) ? x[0] : x) === v) ? v : '');
const text = (v, n) => String(v ?? '').trim().slice(0, n);

// The Foundation values of an entry, as the form shows them
export const foundationOf = o => ({
  curriculum: curriculumOf(o), themes: Array.isArray(o.themes) ? o.themes : [], title: o.title || '', short: o.short || '', summary: o.summary || o.description || '',
  learn: (o.learn || []).filter(Boolean), ptype: o.ptype || '', price_note: o.price_note || '', runs: o.runs || '', genre: o.genre || '',
  modules: Number.isInteger(o.modules) ? o.modules : '', school: o.school || '', home: o.circle_home || '', audience: o.audience || '', goal: o.goal || '', planned_by: o.planned_by || '',
});

// Only these may be written, each checked. Returns the changes to put on the entry, or { error }.
export function foundationChanges(c) {
  const out = {};
  if ('title' in c) { out.title = text(c.title, 120); if (!out.title) return { error: 'Give the program a title.' }; }
  if ('short' in c) { out.short = text(c.short, SHORT_MAX + 1); if (out.short.length > SHORT_MAX) return { error: `The short description is over ${SHORT_MAX} characters.` }; }
  if ('summary' in c) out.summary = text(c.summary, 2000);
  if ('learn' in c) out.learn = (Array.isArray(c.learn) ? c.learn : []).map(x => text(x, 200)).filter(Boolean).slice(0, 12);
  if ('ptype' in c) out.ptype = one(c.ptype, TYPES);
  if ('price_note' in c) out.price_note = text(c.price_note, 200);
  if ('runs' in c) out.runs = one(c.runs, RUNS);
  if ('genre' in c) out.genre = one(c.genre, GENRES);
  if ('modules' in c) { const n = Number(c.modules); out.modules = Number.isInteger(n) && n >= 1 && n <= 60 ? n : null; }
  if ('school' in c) out.school = one(c.school, SCHOOLS);
  if ('home' in c) out.circle_home = c.home === 'none' ? '' : one(c.home, HOMES);
  if ('planned_by' in c) out.planned_by = one(c.planned_by, PLANNERS);
  if ('curriculum' in c) {
    const k = curriculumChanges(c.curriculum); if (k.error) return k;
    out.curriculum = k.curriculum; out.made = k.made;
    const g = genreOf(k.curriculum, c.genre_now || ''); if (g) out.genre = g;
    const m = modulesOfCurriculum(k.curriculum); if (m) out.modules = m;
  }
  if ('themes' in c) out.themes = (Array.isArray(c.themes) ? c.themes : []).slice(0, 60).map(t => ({ title: text(t?.title, 120), question: text(t?.question, 200) })).filter(t => t.title);
  if ('audience' in c) out.audience = text(c.audience, 200);
  if ('goal' in c) out.goal = text(c.goal, 200);
  if ('opens' in c) out.opens = one(c.opens, OPENS);
  if ('forget' in c) out.forget = FORGET.map((_, i) => !!(c.forget || [])[i]);
  return out;
}

const word = (list, k) => (list.find(x => x[0] === k) || [])[1] || '';
// "The tree, as you type": the branches the choices grow
export function treeOf(f) {
  const lines = [];
  const n = f.modules;
  if (f.genre === 'course' || f.genre === 'curriculum') lines.push(`${n || 'Some'} modules · each: video, notes, reading`);
  if (f.genre === 'podcast') lines.push('Episodes: guest, record date, release date · show notes');
  if (f.genre === 'lecture') lines.push('Dated lectures: teacher, Zoom link, recording, replay window');
  if (f.genre === 'retreat') lines.push('Venue · rooms and prices · deposit · day-by-day schedule');
  if (f.genre === 'workshop') lines.push('One dated session: teacher, Zoom link, recording');
  if (f.genre === 'challenge') lines.push('Daily practice: a prompt each day, a check-in space');
  if (f.genre === 'course') lines.push('Module 1 opens free');
  if (f.ptype === 'pwyc') lines.push('PWYC checkout + window dates');
  else if (f.ptype === 'paid') lines.push('Checkout and price');
  else if (f.ptype === 'free') lines.push('Sign-up form, then a nurture sequence to a paid offer');
  if (f.home === 'course') lines.push('Circle course' + (f.genre === 'course' ? ' with gated modules' : ''));
  if (f.home === 'space') lines.push('Circle space for the group');
  if (f.runs === 'self') lines.push('Self-paced: no Zoom, no session reminders');
  if (f.runs === 'live') lines.push('Live sessions: Zoom link and reminders');
  if (f.runs === 'both') lines.push('Live sessions, then recordings on demand');
  return { title: f.title || 'Untitled program', sub: [word(GENRES, f.genre), word(TYPES, f.ptype).toLowerCase(), word(RUNS, f.runs).toLowerCase()].filter(Boolean).join(' · '), lines };
}
