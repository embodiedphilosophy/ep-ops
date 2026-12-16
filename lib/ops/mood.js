// Step 4 · Mood board (board PDStory, left panel): pictures and colours that say what the program should feel like. Kept on the program's Course
// Library entry (mood: the tiles, mood_ready: the board is signed off). Pictures come from uploads, pasted links or the Image Library: none are made
// by AI. Every picture notes its rights. Nothing is posted or sent from here.
const HEX = /^#[0-9a-f]{6}$/i, URL_OK = /^https?:\/\/\S{3,580}$/i;
const text = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
export const MAX_TILES = 40;
export const SIZES = '9:16 · 4:5 · 1:1 · 1.91:1 for ads and social, 16:9 for the landing page hero, square for the Course Library card and Circle cover.';

export function moodOf(o) {
  const tiles = (Array.isArray(o?.mood) ? o.mood : []).map((t, i) => ({ id: t.id || `m${i}`, kind: t.kind === 'colour' ? 'colour' : 'image', url: t.url || '', hex: t.hex || '', label: t.label || '', rights: t.rights || '' }));
  return { tiles, ready: !!o?.mood_ready };
}
export function moodChanges(c) {
  const out = {};
  if ('mood' in c) {
    const list = (Array.isArray(c.mood) ? c.mood : []).slice(0, MAX_TILES), tiles = [];
    for (const [i, t] of list.entries()) {
      const colour = t?.kind === 'colour', label = text(t?.label, 80), id = text(t?.id, 24) || `m${i}`;
      if (colour) { if (!HEX.test(t.hex || '')) return { error: 'A colour needs to look like #A5432A' }; tiles.push({ id, kind: 'colour', hex: t.hex.toUpperCase(), label, url: '', rights: '' }); }
      else { const url = String(t?.url || '').trim(); if (!URL_OK.test(url)) return { error: 'A picture needs a link starting with https://' }; tiles.push({ id, kind: 'image', url, hex: '', label, rights: text(t?.rights, 120) }); }
    }
    out.mood = tiles;
  }
  if ('ready' in c) out.mood_ready = !!c.ready;
  return out;
}
// The palette strip: the colours on the board, first five
export const paletteOf = tiles => [...new Set(tiles.filter(t => t.kind === 'colour').map(t => t.hex))].slice(0, 5);
export const noRights = tiles => tiles.filter(t => t.kind === 'image' && !t.rights).length;
