// "Fill in from the faculty plan" (Jacob, 17 Dec 2026): what a yearly teacher plan (Teachers › Faculty plan, The Attention Project 2027) can tell the
// program it is for. Pure rules, no reads or writes: the page shows this as a preview, and only when staff press confirm is anything saved, on the
// program's own entry in Ops. It only adds: a summary that is empty, one row per lecture when the program has no lectures yet, themes when there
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
  // One row per lecture, titled from the theme of its month. The Meditation Mondays are left out: they belong to the Meditation Pass.
  const lectures = themes.length || sessions?.lectures?.length || 0;
  if (lectures && !have.some(c => c.type === 'lecture')) {
    for (let i = 0; i < lectures; i++) add.push({ type: 'lecture', title: themes[i]?.title || '', description: themes[i]?.question || '' });
    lines.push(`Curriculum: add ${summaryOf(add.map((c, i) => ({ ...c, id: `${i}`, label: '', modules: [] })))}${themes.length ? ', one for each theme of the year, titled with its question' : ''}`);
  }
  const summary = !String(entry?.summary || '').trim() && plan.theme_text ? clip(plan.theme_text, 2000) : '';
  if (summary) lines.push(`Program Details: the longer summary, from “${plan.theme_title || 'the year theme'}”`);
  // The themes are also kept on the program, as the plan has them
  const newThemes = !(entry?.themes || []).length && themes.length ? themes : [];
  if (newThemes.length && !add.length) lines.push(`Curriculum: the ${newThemes.length} themes of the year, each with its question`);
  if (!lines.length) return { plan: plan.name, id: plan.id, empty: true, lines: [], add: [], summary: '', themes: [] };
  return { plan: plan.name, id: plan.id, empty: false, lines, add, summary, themes: newThemes };
}
