// Devanāgarī on cards (Dec 15 2026). The card renderer (Satori) can't join Devanāgarī letters: स्पन्द came out as स्‌पन्‌द with its
// conjuncts split and the halant showing. So every Devanāgarī line is drawn by Pango/HarfBuzz (inside sharp), which shapes it properly,
// in the cards' own Noto Serif Devanāgarī, and set into the card as a picture. The words are exactly the text given.
import zlib from 'node:zlib';

// WOFF 1.0 → TrueType: the text engine loads a TrueType file, and only the WOFF ships with the app (lib/ops/fonts)
export function woffToTtf(buf) {
  const flavor = buf.readUInt32BE(4), n = buf.readUInt16BE(12), tables = [];
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20, off = buf.readUInt32BE(o + 4), comp = buf.readUInt32BE(o + 8), orig = buf.readUInt32BE(o + 12), raw = buf.subarray(off, off + comp);
    tables.push({ tag: buf.readUInt32BE(o), sum: buf.readUInt32BE(o + 16), data: comp < orig ? zlib.inflateSync(raw) : raw });
  }
  let es = 0; while ((1 << (es + 1)) <= n) es++;
  const sr = (1 << es) * 16, head = Buffer.alloc(12 + n * 16), parts = [head];
  head.writeUInt32BE(flavor, 0); head.writeUInt16BE(n, 4); head.writeUInt16BE(sr, 6); head.writeUInt16BE(es, 8); head.writeUInt16BE(n * 16 - sr, 10);
  let off = head.length;
  tables.forEach((t, i) => {
    const o = 12 + i * 16, pad = (4 - t.data.length % 4) % 4;
    head.writeUInt32BE(t.tag, o); head.writeUInt32BE(t.sum, o + 4); head.writeUInt32BE(off, o + 8); head.writeUInt32BE(t.data.length, o + 12);
    parts.push(t.data, Buffer.alloc(pad)); off += t.data.length + pad;
  });
  return Buffer.concat(parts);
}

let fontFile = null;
async function font() {
  if (fontFile) return fontFile;
  const fs = await import('node:fs/promises'), path = await import('node:path'), os = await import('node:os');
  const ttf = woffToTtf(await fs.readFile(path.join(process.cwd(), 'lib/ops/fonts/noto-serif-devanagari-devanagari-600-normal.woff')));
  const file = path.join(os.tmpdir(), 'ep-noto-serif-devanagari-600.ttf');
  await fs.writeFile(file, ttf);
  return (fontFile = file);
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const devKey = s => [s.text, Math.round(s.size), s.color, Math.round(s.width), s.align || 'left'].join('|');

// One Devanāgarī block as a picture: { url (PNG data URL), w, h } in card pixels. Drawn at twice the size for sharp edges.
// size: font size in card pixels; width: the most it may be (it wraps between words, or inside a long compound if it must); align: 'left' | 'center'
export async function devanagariImage({ text, size, color, width, align = 'left' }) {
  const sharp = (await import('sharp')).default;
  const markup = `<span foreground="${color}" font_family="Noto Serif Devanagari SemiBold" size="${Math.round(size * 2 * 1024)}">${esc(text)}</span>`;
  const png = await sharp({ text: { text: markup, fontfile: await font(), rgba: true, dpi: 72, width: Math.round(width * 2), align: align === 'center' ? 'centre' : 'left', wrap: 'word-char', spacing: Math.round(size * .35) } }).png().toBuffer();
  const m = await sharp(png).metadata();
  return { url: `data:image/png;base64,${png.toString('base64')}`, w: Math.round(m.width / 2), h: Math.round(m.height / 2) };
}
