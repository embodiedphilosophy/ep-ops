// Step 5 · Copy: "Fill in from what we already use" (Jake, 17 Dec 2026: fill out what's here with what was built before this system).
// Proposes only what is missing, from words already in use elsewhere:
//   positioning ← the year's theme tagline (Website copy › Annual themes), when the program is that year's theme
//   FAQ ← the questions on the program's landing page as the website shows it now (marked Approved: they are live)
//   email subject lines ← the program's emails in the Email Plan (Approved once scheduled or sent in Kit, otherwise Draft)
// Nothing here writes anything: the panel shows the proposal and saves it through the existing "words" action on Confirm.
import { TABS } from './words';

const clean = v => String(v ?? '').replace(/\r/g, '').trim();
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
const short = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';

// The landing page's FAQ: items are "Question|Answer" strings (the website's own form) or { q, a } / { question, answer }
export function faqOf(content) {
  const items = content?.faq?.items;
  return (Array.isArray(items) ? items : []).map(x => {
    if (typeof x === 'string') { const i = x.indexOf('|'); return i < 0 ? null : { q: clean(x.slice(0, i)), a: clean(x.slice(i + 1)) }; }
    return x && typeof x === 'object' ? { q: clean(x.q ?? x.question), a: clean(x.a ?? x.answer) } : null;
  }).filter(x => x && x.q && x.a);
}

// The year's theme that this program is: its title holds the theme's title (Wisdom School 2027: The Attention Project)
export function themeFor(title, themes = []) {
  const t = clean(title).toLowerCase();
  return themes.find(v => clean(v.title) && t.includes(clean(v.title).toLowerCase()) && (!clean(v.year) || t.includes(clean(v.year)))) || null;
}

// words: wordsOf(entry). theme: a Site Annual Themes row or null. page: { name, content } or null. emails: promoOf(...).emails
export function copyProposal({ words, theme = null, page = null, emails = [] }) {
  const have = k => words?.words?.[k] || [];
  const out = { positioning: '', add: Object.fromEntries(TABS.map(([k]) => [k, []])), lines: [], sources: [] };

  const tag = clean(theme?.tagline);
  if (tag && !clean(words?.positioning)) { out.positioning = tag.slice(0, 300); out.lines.push(`Positioning: “${out.positioning}” (the ${clean(theme.year)} theme’s tagline)`); }
  if (tag) out.sources.push(`the ${clean(theme.year)} theme (${clean(theme.title)})`);

  const faq = faqOf(page?.content);
  for (const { q, a } of faq) {
    if (have('faq').some(x => same(x.label, q) || same(x.text, a)) || out.add.faq.some(x => same(x.label, q))) continue;
    out.add.faq.push(q.length <= 80 ? { label: q, text: a, status: 'Approved' } : { label: `${q.slice(0, 79)}…`, text: `${q}\n${a}`, status: 'Approved' });
  }
  if (faq.length) out.sources.push(`the questions on ${page.name || 'its page'}`);
  if (out.add.faq.length) out.lines.push(`FAQ: ${out.add.faq.length} question${out.add.faq.length === 1 ? '' : 's'} from ${page.name || 'the landing page'}, as the website shows them now (marked Approved)`);

  for (const e of emails) {
    const s = clean(e.subject);
    if (!s || s === '(no subject)' || have('subjects').some(x => same(x.text, s)) || out.add.subjects.some(x => same(x.text, s))) continue;
    out.add.subjects.push({ label: [e.id, short(e.date)].filter(Boolean).join(' · ').slice(0, 80), text: s, status: /^(scheduled|sent)$/i.test(clean(e.status)) ? 'Approved' : 'Draft' });
  }
  if (emails.length) out.sources.push('its emails in the Email Plan');
  if (out.add.subjects.length) out.lines.push(`Email subject lines: ${out.add.subjects.length} from the Email Plan (Draft until the email is scheduled in Kit)`);

  out.empty = !out.positioning && TABS.every(([k]) => !out.add[k].length);
  return out;
}

// What Confirm saves: the proposal added after what is already there (ids made fresh), through wordsChanges on the server
export function copyFillChanges(words, p, stamp = Date.now().toString(36)) {
  const c = {};
  if (p.positioning && !clean(words?.positioning)) c.positioning = p.positioning;
  if (TABS.some(([k]) => p.add[k]?.length)) c.words = Object.fromEntries(TABS.map(([k]) => [k, [...(words?.words?.[k] || []), ...(p.add[k] || []).map((x, i) => ({ id: `f${stamp}${k.slice(0, 2)}${i}`.slice(0, 20), ...x }))]]));
  return c;
}
