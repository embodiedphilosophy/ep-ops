// Step 5 · Words (board PDStory): the positioning sentence everything else comes from, the voice, and the pieces of writing for each place
// (social posts, ad copy, email subject lines, FAQ, the teacher share kit). Staff write them here; each piece moves Draft → Ready for review → Approved.
// Kept on the program's Course Library entry (positioning, voice, avoid, words). Nothing is posted or sent from here.
export const VOICES = [['scholarly', 'Scholarly'], ['warm', 'Warm'], ['direct', 'Direct']];
export const STATUS = ['Draft', 'Ready for review', 'Approved'];
// key, tab label, what the small label above each piece is called, a hint for it
export const TABS = [
  ['posts', 'Social posts', 'Where it goes', 'Instagram · carousel'],
  ['ads', 'Ad copy', 'Which set', 'Set 1 · headline and text'],
  ['subjects', 'Email subject lines', 'Which email', 'Promo #1'],
  ['faq', 'FAQ', 'Question', 'Do I need to attend live?'],
  ['kit', 'Teacher share kit', 'What it is', 'A caption teachers can share'],
];
const MAX_ITEMS = 60;
const text = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);

export function wordsOf(o) {
  const w = o?.words || {};
  return { positioning: o?.positioning || '', voice: o?.voice || '', avoid: o?.avoid || '',
    words: Object.fromEntries(TABS.map(([k]) => [k, (Array.isArray(w[k]) ? w[k] : []).map((x, i) => ({ id: x.id || `${k}${i}`, label: x.label || '', text: x.text || '', status: STATUS.includes(x.status) ? x.status : 'Draft' }))])) };
}
export function wordsChanges(c) {
  const out = {};
  if ('positioning' in c) out.positioning = text(c.positioning, 300);
  if ('voice' in c) { const v = String(c.voice || ''); out.voice = VOICES.some(x => x[0] === v) ? v : ''; }
  if ('avoid' in c) out.avoid = text(c.avoid, 300);
  if ('words' in c) {
    const w = c.words && typeof c.words === 'object' ? c.words : {};
    out.words = Object.fromEntries(TABS.map(([k]) => [k, (Array.isArray(w[k]) ? w[k] : []).slice(0, MAX_ITEMS).map((x, i) => ({
      id: text(x?.id, 20) || `${k}${i}`, label: text(x?.label, 80), text: text(x?.text, 2000), status: STATUS.includes(x?.status) ? x.status : 'Draft' })).filter(x => x.label || x.text)]));
  }
  return out;
}
