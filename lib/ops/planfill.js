// "Fill in from the faculty plan" (Jacob, 17 Dec 2026): what a yearly teacher plan (Teachers › Faculty plan, The Attention Project 2027) can tell the
// program it is for. Pure rules, no reads or writes: the page shows this as a preview, and only when staff press confirm is anything saved, on the
// program's own entry in Ops. It only adds: a summary that is empty, curriculum lines of a kind the program doesn't have yet, themes when there
// are none. Nothing staff have written is replaced. The plan, its people and the invitations stay in Teacher Outreach, untouched.
import { parseThemes } from './facultyplanmath';
import { summaryOf } from './curriculum';

const clip = (s, n) => (String(s || '').length > n ? `${String(s).slice(0, n - 1).trim()}…` : String(s || ''));

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Is this program the one the plan is for? "Wisdom School" is the general program; each year is developed as its own program named for that year's
// theme ("Wisdom School: The Attention Project"). So a title must hold the plan's theme name ("The Attention Project", the plan's name without its
// year), and the general "Wisdom School" does not match. A title with a year must be the plan's year; a part of another program is never matched.
export function planMatches(plan, title, partOf = '') {
  const t = norm(title), theme = norm(String(plan?.name || '').replace(/\b20\d\d\b/g, ''));
  if (!plan || !t || !theme || String(partOf || '').trim()) return false;
  const year = (t.match(/\b(20\d\d)\b/) || [])[1];
  if (year && plan.year && String(plan.year) !== year) return false;
  return t.includes(theme);
}

export function planProposal(plan, sessions, entry) {
  if (!plan) return null;
  const have = entry?.curriculum || [], themes = parseThemes(plan.themes);
  const add = [], lines = [];
  const lectures = themes.length || sessions?.lectures?.length || 0;
  if (lectures && !have.some(c => c.type === 'lecture')) {
    const bits = [plan.lecture_minutes && `${plan.lecture_minutes} minutes`, plan.lecture_fee && `$${plan.lecture_fee} each`].filter(Boolean).join(' · ');
    add.push({ type: 'lecture', count: lectures, note: clip(`One a month${bits ? ` · ${bits}` : ''}`, 200) });
  }
  const mondays = sessions?.mondays?.length || 0;
  if (mondays && !have.some(c => c.type === 'meditation')) {
    add.push({ type: 'meditation', count: Math.min(mondays, 99), note: clip(`Meditation Mondays, the Meditation Pass${plan.mm_fee ? ` · $${plan.mm_fee} each` : ''} · a guest teacher on the fourth Monday`, 200) });
  }
  if (add.length) lines.push(`Curriculum: add ${summaryOf(add.map(c => ({ ...c, id: '', label: '', modules: 0 })))}`);
  const summary = !String(entry?.summary || '').trim() && plan.theme_text ? clip(plan.theme_text, 2000) : '';
  if (summary) lines.push(`Program Details: the longer summary, from “${plan.theme_title || 'the year theme'}”`);
  const newThemes = !(entry?.themes || []).length && themes.length ? themes : [];
  if (newThemes.length) lines.push(`Curriculum: the ${newThemes.length} themes of the year, each with its question`);
  if (!lines.length) return { plan: plan.name, id: plan.id, empty: true, lines: [], add: [], summary: '', themes: [] };
  return { plan: plan.name, id: plan.id, empty: false, lines, add, summary, themes: newThemes };
}
