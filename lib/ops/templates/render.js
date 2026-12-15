// Draws a template to a picture on the server (Satori through next/og), at 1080 wide. The same function makes the live preview and the export,
// so what people see is exactly what is posted. Brand fonts are bundled in lib/ops/fonts.
import fs from 'node:fs/promises';
import path from 'node:path';
import { devanagariImage, devKey } from './devanagari';
import { ImageResponse } from 'next/og';
import { SIZES, templateOf, colourwayOf, slideList } from './registry';

const FONT_DIR = path.join(process.cwd(), 'lib/ops/fonts');
// The square EP logo (public/brand), as data URLs for Satori: white on the colourway's ground, black on the pale tint
let logosCache = null;
async function loadLogos() {
  if (logosCache) return logosCache;
  const read = async c => `data:image/png;base64,${(await fs.readFile(path.join(process.cwd(), `public/brand/ep-mark-${c}.png`))).toString('base64')}`;
  return (logosCache = { white: await read('white'), black: await read('black') });
}
const FONTS = [
  // [family, weight, style, files (first has the glyphs we need most, the rest are fallbacks for diacritics)]
  ['Cormorant', 500, 'normal', ['cormorant-garamond-latin-500-normal', 'cormorant-garamond-latin-ext-500-normal']],
  ['Cormorant', 600, 'normal', ['cormorant-garamond-latin-600-normal', 'cormorant-garamond-latin-ext-600-normal']],
  ['Cormorant', 500, 'italic', ['cormorant-garamond-latin-500-italic', 'cormorant-garamond-latin-ext-500-italic']],
  ['Cormorant', 600, 'italic', ['cormorant-garamond-latin-600-italic', 'cormorant-garamond-latin-ext-600-italic']],
  ['Inter', 400, 'normal', ['inter-latin-400-normal', 'inter-latin-ext-400-normal']],
  ['Inter', 500, 'normal', ['inter-latin-500-normal', 'inter-latin-ext-500-normal']],
  ['Inter', 600, 'normal', ['inter-latin-600-normal', 'inter-latin-ext-600-normal']],
  ['Devanagari', 400, 'normal', ['noto-serif-devanagari-devanagari-400-normal']],
  ['Devanagari', 600, 'normal', ['noto-serif-devanagari-devanagari-600-normal', 'noto-serif-devanagari-latin-ext-600-normal']],
];
let fontsCache = null;
async function loadFonts() {
  if (fontsCache) return fontsCache;
  const list = [];
  // Each extra file is its own family ("Cormorant 2"…), named in the font stacks below: Satori draws a family from its first file only,
  // so the diacritics in the latin-ext files (ā ṣ ṃ ḥ…) would otherwise fall back to a font fetched from Google at render time
  for (const [name, weight, style, files] of FONTS) for (const [k, f] of files.entries()) list.push({ name: k ? `${name} ${k + 1}` : name, weight, style, data: await fs.readFile(path.join(FONT_DIR, `${f}.woff`)) });
  return (fontsCache = list);
}

// A Devanāgarī block: the shaped picture made before drawing (see devanagari.js), or plain text if it couldn't be made
const Deva = ({ dev, spec, style = {} }) => { const img = dev?.get(devKey(spec));
  return img ? <div style={{ display: 'flex', justifyContent: spec.align === 'center' ? 'center' : 'flex-start', width: '100%' }}><img src={img.url} width={img.w} height={img.h} /></div>
    : <div style={{ display: 'flex', fontFamily: '"Devanagari", "Devanagari 2", serif', fontWeight: 600, fontSize: spec.size, lineHeight: 1.35, color: spec.color, justifyContent: spec.align === 'center' ? 'center' : 'flex-start', ...style }}>{spec.text}</div>; };
// The Devanāgarī each layout prints, with its size, colour and room (used to draw it before the card, and to place it in the card)
// The Sanskrit verse card shrinks everything together for a long verse, so Devanāgarī, IAST and translation all stay on the card
const sanskritScale = d => { const n = (d.devanagari || '').length * 1.6 + (d.quote || '').length + (d.translation || '').length; return n > 1100 ? .5 : n > 800 ? .6 : n > 560 ? .74 : n > 380 ? .88 : 1; };
const sanskritDev = (d, cw, w) => { const pad = Math.round(w * .047), frame = Math.round(w * .036); return d.devanagari ? { text: d.devanagari, size: Math.round(fit(d.devanagari.length * 2, 74) * sanskritScale(d)), color: cw[2], width: w - 2 * pad - 2 * frame - 2 * w * .09 } : null; };
const verseDev = (slide, cw, w) => slide?.part === 'sanskrit' && slide.devanagari ? { text: slide.devanagari, size: fit(slide.devanagari.length * 2, 70), color: cw[1], width: w - 2 * w * .09 } : null;
const conceptDev = (d, cw, w, h) => { const tall = h > w * 1.5, square = h === w, base = Math.round(fit(d.devanagari.length * 6, tall ? 190 : square ? 140 : 170));
  return { text: d.devanagari, size: d.verse ? Math.round(base * .8) : base, color: cw[2], width: w * .8, align: 'center' }; };

// Font sizes step down for long quotes so the words always fit (the words are never cut)
const fit = (len, base) => base * (len > 700 ? .5 : len > 520 ? .58 : len > 380 ? .68 : len > 260 ? .8 : len > 160 ? .92 : 1);
const SERIF = '"Cormorant", "Cormorant 2", "Devanagari", "Devanagari 2", serif', SANS = '"Inter", "Inter 2", "Devanagari", "Devanagari 2", sans-serif';
const hexToRgb = h => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const dark = hex => { const [r, g, b] = hexToRgb(hex); return (0.299 * r + 0.587 * g + 0.114 * b) < 140; };

// The quote with its bold phrase (if any) shown in bold. Words are laid out one by one so spaces survive; the words themselves are never changed.
function QuoteText({ quote, bold, style }) {
  const i = bold ? quote.indexOf(bold) : -1;
  if (i < 0) return <div style={{ display: 'flex', ...style }}>{quote}</div>;
  let at = 0;
  const words = quote.split(' ').map(w => { const start = at; at += w.length + 1; return { w, on: start < i + bold.length && start + w.length > i }; });
  return <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.28em', ...style }}>
    {words.map((x, k) => <div key={k} style={{ display: 'flex', fontWeight: x.on ? 600 : style.fontWeight }}>{x.w}</div>)}
  </div>;
}

function Tarka({ d, cw, w, h }) {
  const [, bg, fg, ac] = cw, tall = h > w * 1.5, q = d.quote;
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: bg, color: fg, padding: `${h * .09}px ${w * .11}px ${h * .07}px`, fontFamily: SANS }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 52, textAlign: 'center' }}>
        {d.author && <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, letterSpacing: 10, textTransform: 'uppercase', color: ac }}>{d.author}</div>}
        <QuoteText quote={q} bold={d.bold} style={{ fontSize: fit(q.length, tall ? 62 : 70), fontWeight: 500, lineHeight: 1.35, textAlign: 'center' }} />
      </div>
      {/* the wordmark keeps its own room; a long source label wraps on the right instead of running into it */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 48, paddingTop: 34, borderTop: `2px solid ${ac}`, color: ac }}>
        <div style={{ display: 'flex', flexShrink: 0, fontFamily: SERIF, fontSize: 56, fontWeight: 600, letterSpacing: 8 }}>TARKA</div>
        <div style={{ display: 'flex', flex: 1, justifyContent: 'flex-end', textAlign: 'right', fontSize: (d.label || '').length > 60 ? 26 : 31, lineHeight: 1.3 }}>{d.label || ''}</div>
      </div>
    </div>
  );
}

function Chit({ d, cw, w, h }) {
  const [, bg, fg] = cw, q = d.quote;
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: bg, color: fg, padding: `${h * .12}px ${w * .1}px ${h * .08}px`, fontFamily: SANS }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 44, textAlign: 'center', paddingTop: h * .06 }}>
        <div style={{ display: 'flex', fontFamily: SERIF, fontSize: fit(q.length, h > w * 1.5 ? 76 : 68), lineHeight: 1.22, textAlign: 'center', justifyContent: 'center' }}>{q}</div>
        <div style={{ display: 'flex', fontSize: 34 }}>— {[d.author, d.label].filter(Boolean).join(' · ')}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <div style={{ display: 'flex', width: 217, height: 217, border: `5px solid ${fg}`, borderRadius: 109 }} />
        <div style={{ display: 'flex', fontWeight: 600, fontSize: 63, letterSpacing: -1 }}>CHITHEADS</div>
      </div>
    </div>
  );
}

function QuoteArt({ d, cw, w, h, art }) {
  const [, bg, fg, ac] = cw, q = d.quote, layout = d.layout === 'panel' ? 'panel' : 'overlay', isDark = dark(bg);
  const mark = <div style={{ display: 'flex', width: 118, height: 118, borderRadius: 59, border: `4px solid ${fg}`, alignItems: 'center', justifyContent: 'center', fontFamily: SERIF, fontWeight: 600, fontSize: 44, color: fg }}>EP</div>;
  if (layout === 'panel') {
    const artH = Math.round(h * (h > w * 1.5 ? .52 : .56));
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', background: bg, color: fg }}>
        <div style={{ display: 'flex', width: w, height: artH, background: '#EADDC6' }}>{art && <img src={art} width={w} height={artH} style={{ objectFit: 'cover' }} />}</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: `${h * .04}px ${w * .09}px ${h * .035}px` }}>
          <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit(q.length, 62), lineHeight: 1.18 }}>{q}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontFamily: SANS, fontSize: 28 }}>
              <div style={{ display: 'flex', fontWeight: 600, letterSpacing: 6, textTransform: 'uppercase', color: ac }}>{d.author || ''}</div>
              {d.label && <div style={{ display: 'flex', fontStyle: 'italic' }}>{d.label}</div>}
            </div>
            {mark}
          </div>
        </div>
      </div>
    );
  }
  // overlay: the art fills the picture; a colour wash (the colourway's ground) keeps the words readable
  const [r, g, b] = hexToRgb(bg), wash = `rgba(${r},${g},${b},${isDark ? .62 : .5})`;
  return (
    <div style={{ width: w, height: h, display: 'flex', position: 'relative', background: bg, color: fg }}>
      {art && <img src={art} width={w} height={h} style={{ position: 'absolute', left: 0, top: 0, objectFit: 'cover' }} />}
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, display: 'flex', background: wash }} />
      <div style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: `${h * .08}px ${w * .1}px ${h * .06}px` }}>
        <div style={{ display: 'flex', fontFamily: SANS, fontSize: 28, fontWeight: 600, letterSpacing: 8, textTransform: 'uppercase', color: ac }}>{d.author || ''}</div>
        <div style={{ display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: SERIF, fontWeight: 600, fontSize: fit(q.length, h > w * 1.5 ? 84 : 78), lineHeight: 1.16 }}>{q}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontFamily: SANS, fontSize: 28 }}>
          <div style={{ display: 'flex', fontStyle: 'italic' }}>{d.label || ''}</div>
          {mark}
        </div>
      </div>
    </div>
  );
}

function Sanskrit({ d, cw, w, h, dev }) {
  const [, bg, fg] = cw, frame = Math.round(w * .036), q = d.quote.replace(/ (\|\|?|।|॥)\s*$/, '\u00A0$1'); // the closing mark stays with the last word
  const long = q.length > 90, k = sanskritScale(d);
  return (
    <div style={{ width: w, height: h, display: 'flex', background: bg, padding: Math.round(w * .047) }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: Math.round(40 * k), background: '#F6EEDC', border: `${frame}px solid ${bg}`, padding: `${h * .07}px ${w * .09}px`, color: '#1E1A14' }}>
        <div style={{ display: 'flex', fontFamily: SANS, fontSize: 29, fontWeight: 600, letterSpacing: 7, textTransform: 'uppercase', color: fg }}>Sanskrit practice</div>
        {d.devanagari && <Deva dev={dev} spec={sanskritDev(d, cw, w)} />}
        <div style={{ display: 'flex', fontFamily: SANS, fontWeight: 600, fontSize: fit(q.length * (long ? 1.4 : 1.1), 62) * k, lineHeight: 1.25, color: fg }}>{q}</div>
        {d.translation && <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 500, fontSize: fit(d.translation.length, 53) * k, lineHeight: 1.3 }}>{d.translation}</div>}
        <div style={{ display: 'flex', fontFamily: SANS, fontSize: 31, color: '#5A5346' }}>{d.author ? `— ${d.author}${d.label ? `, ${d.label}` : ''}` : ''}</div>
      </div>
    </div>
  );
}

// ---------- Programs: facts from the Master Schedule and onboarding ----------
// The square logo (228 × 240) at a given height
const LOGO = (src, size = 118) => <img src={src} width={Math.round(size * 228 / 240)} height={size} />;
const EPMARK = (fg, size = 118) => <div style={{ display: 'flex', width: size, height: size, borderRadius: size / 2, border: `4px solid ${fg}`, alignItems: 'center', justifyContent: 'center', fontFamily: SERIF, fontWeight: 600, fontSize: size * .37, color: fg }}>EP</div>;

function EventPromo({ d, cw, w, h }) {
  const [, bg, fg, ac] = cw, tall = h > w * 1.5;
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: bg, color: fg, padding: `${h * .08}px ${w * .1}px ${h * .06}px`, fontFamily: SANS }}>
      <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, letterSpacing: 9, textTransform: 'uppercase', color: ac }}>{d.program || 'Embodied Philosophy'}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
        <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.title.length * 2.4, tall ? 118 : 108), lineHeight: 1.02 }}>{d.title}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 42 }}>
          <div style={{ display: 'flex', fontWeight: 600 }}>{d.when}</div>
          {d.london && <div style={{ display: 'flex', fontSize: 32, color: ac }}>{d.london}</div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 36 }}>
          {d.teacher && <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontSize: 46 }}>with {d.teacher}</div>}
          <div style={{ display: 'flex' }}>{d.price}</div>
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', paddingTop: 30, borderTop: `2px solid ${ac}` }}>
        <div style={{ display: 'flex', fontSize: 32, fontWeight: 600, color: ac }}>{d.linkLabel}</div>
        {EPMARK(fg)}
      </div>
    </div>
  );
}

function TeacherCard({ d, cw, w, h, art }) {
  const [, bg, fg, ac] = cw, tall = h > w * 1.5, ph = Math.round(w * (tall ? .62 : .5));
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', background: bg, color: fg, padding: `${h * .07}px ${w * .1}px ${h * .06}px`, fontFamily: SANS, textAlign: 'center' }}>
      <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, letterSpacing: 9, textTransform: 'uppercase', color: ac }}>Meet the teacher</div>
      <div style={{ display: 'flex', width: ph, height: ph, borderRadius: ph / 2, overflow: 'hidden', background: '#EADDC6', border: `6px solid ${ac}` }}>{art && <img src={art} width={ph} height={ph} style={{ objectFit: 'cover' }} />}</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
        <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.name.length * 4, 104), lineHeight: 1 }}>{d.name}</div>
        {d.role && <div style={{ display: 'flex', fontSize: 30, letterSpacing: 6, textTransform: 'uppercase', color: ac }}>{d.role}</div>}
        <div style={{ display: 'flex', fontSize: fit(d.bio.length * 1.6, 40), lineHeight: 1.4, justifyContent: 'center' }}>{d.bio}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 600 }}>{d.program || ''}</div>{EPMARK(fg, 100)}
      </div>
    </div>
  );
}

// ---------- Carousels: cover on the colourway's ground, body slides on its paired tint, closing slide on the ground ----------
function CarouselSlide({ d, cw, w, h, art, slide, total, template, logos, dev }) {
  const [, ground, text, tint] = cw, ink = '#1E1A14';
  // This Week at EP carries the square white logo (black on the pale event slides); the other carousels keep the round mark
  const mark = (fg, size, onTint) => template === 'thisweek' && logos ? LOGO(onTint ? logos.black : logos.white, size) : EPMARK(fg, size);
  if (slide.type === 'cover') {
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: ground, color: text, padding: `${h * .09}px ${w * .09}px`, fontFamily: SANS }}>
        <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, letterSpacing: 8, textTransform: 'uppercase' }}>{template === 'thisweek' ? 'This week at EP' : (d.eyebrow || 'Embodied Philosophy')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 36 }}>
          <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit((d.title || '').length * 2.2, 124), lineHeight: 1.02 }}>{d.title}</div>
          {d.subtitle && <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 56 }}>{d.subtitle}</div>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, letterSpacing: 5 }}>{template === 'thisweek' ? 'Swipe for the week →' : 'Swipe →'}</div>{mark(text)}
        </div>
      </div>
    );
  }
  if (slide.type === 'cta') {
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'center', background: ground, color: text, padding: `${h * .1}px ${w * .1}px ${h * .07}px`, fontFamily: SANS, textAlign: 'center' }}>
        <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, letterSpacing: 8, textTransform: 'uppercase' }}>Embodied Philosophy</div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 44 }}>
          <div style={{ display: 'flex', justifyContent: 'center', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: fit((d.cta || '').length * 1.6, 72), lineHeight: 1.2 }}>{d.cta}</div>
          {d.keyword && <div style={{ display: 'flex', padding: '22px 54px', borderRadius: 80, background: text, color: ground, fontSize: 56, fontWeight: 600, letterSpacing: 8 }}>{d.keyword}</div>}
        </div>
        {mark(text)}
      </div>
    );
  }
  const n = String(slide.i + 1).padStart(2, '0'), pill = (txt) => <div style={{ display: 'flex', padding: '10px 26px', borderRadius: 40, background: ground, color: text, fontSize: 28, fontWeight: 600 }}>{txt}</div>;
  if (template === 'thisweek') {
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: tint, color: ink, padding: `${h * .09}px ${w * .09}px`, fontFamily: SANS }}>
        <div style={{ display: 'flex', fontSize: 30, fontWeight: 600, letterSpacing: 8, textTransform: 'uppercase', color: ground }}>{slide.day}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 34 }}>
          <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit(slide.title.length * 2.3, 98), lineHeight: 1.04 }}>{slide.title}</div>
          {slide.line && <div style={{ display: 'flex', fontSize: 40, lineHeight: 1.4 }}>{slide.line}</div>}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 38 }}><div style={{ display: 'flex', fontWeight: 600 }}>{slide.time}</div>{slide.london && <div style={{ display: 'flex', fontSize: 30, color: '#5A5346' }}>{slide.london}</div>}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>{slide.program ? pill(slide.program) : <div style={{ display: 'flex' }} />}{mark(ink, 96, true)}</div>
      </div>
    );
  }
  if (template === 'verse') {
    const foot = <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: SANS, fontSize: 28, color: '#5A5346' }}>
      <div style={{ display: 'flex' }}>{[slide.work, slide.ref].filter(Boolean).join(' ')}</div>{EPMARK(ink, 88)}</div>;
    if (slide.part === 'sanskrit') {
      const iast = slide.iast.replace(/ (\|\|?|।|॥)\s*$/, '\u00A0$1');
      return (
        <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: tint, color: ink, fontFamily: SANS, padding: `${h * .08}px ${w * .09}px ${h * .06}px` }}>
          <div style={{ display: 'flex', fontFamily: SANS, fontSize: 28, fontWeight: 600, letterSpacing: 7, textTransform: 'uppercase', color: ground }}>Sanskrit</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 44 }}>
            {slide.devanagari && <Deva dev={dev} spec={verseDev(slide, cw, w)} />}
            {iast && <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: fit(iast.length * 1.3, slide.devanagari ? 54 : 70), lineHeight: 1.3 }}>{iast}</div>}
          </div>
          {foot}
        </div>);
    }
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: tint, color: ink, fontFamily: SANS, padding: `${h * .08}px ${w * .09}px ${h * .06}px` }}>
        <div style={{ display: 'flex', fontFamily: SANS, fontSize: 28, fontWeight: 600, letterSpacing: 7, textTransform: 'uppercase', color: ground }}>Translation</div>
        <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 500, fontSize: fit(slide.translation.length, 66), lineHeight: 1.3 }}>{slide.translation}</div>
        {foot}
      </div>);
  }
  if (template === 'story') {
    const artH = Math.round(h * .62);
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', background: tint, color: ink }}>
        <div style={{ display: 'flex', width: w, height: artH, background: '#EADDC6' }}>{art && <img src={art} width={w} height={artH} style={{ objectFit: 'cover' }} />}</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: `${h * .04}px ${w * .09}px ${h * .035}px` }}>
          <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: fit((slide.body || '').length * 1.4, 58), lineHeight: 1.22 }}>{slide.body}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontFamily: SANS, fontSize: 28, color: '#5A5346' }}><div style={{ display: 'flex' }}>{n} / {String(total - 2).padStart(2, '0')}</div>{EPMARK(ink, 88)}</div>
        </div>
      </div>
    );
  }
  // educational / keyword: a numbered slide with a heading and a body
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: tint, color: ink, padding: `${h * .09}px ${w * .09}px`, fontFamily: SANS }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ display: 'flex', fontFamily: SANS, fontWeight: 600, fontSize: 132, lineHeight: .85, letterSpacing: -4, color: ground }}>{n}</div>
        <div style={{ display: 'flex', fontSize: 28, letterSpacing: 6, color: '#5A5346' }}>{n} / {String(total - 2).padStart(2, '0')}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
        {slide.heading && <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: fit((slide.heading || '').length * 2.4, 92), lineHeight: 1.05 }}>{slide.heading}</div>}
        <div style={{ display: 'flex', fontSize: fit((slide.body || '').length * 1.2, 42), lineHeight: 1.45 }}>{slide.body}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><div style={{ display: 'flex', fontSize: 28, fontWeight: 600, letterSpacing: 5 }}>→</div>{EPMARK(ink, 96)}</div>
    </div>
  );
}

// Yoga concept card: the Devanāgarī large, the IAST term, its English, and optionally one verse (IAST and translation) with its source
function Concept({ d, cw, w, h, dev }) {
  const [, bg, fg, ac] = cw, tall = h > w * 1.5, square = h === w, v = d.verse;
  const termSize = Math.round(fit(d.term.length * 5, tall ? 104 : square ? 80 : 92));
  return (
    <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', background: bg, color: fg, padding: `${h * .08}px ${w * .1}px ${h * .06}px`, fontFamily: SANS }}>
      <div style={{ display: 'flex', fontSize: 28, fontWeight: 600, letterSpacing: 9, textTransform: 'uppercase', color: ac }}>Yoga concept</div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: v ? 18 : 28 }}>
        <Deva dev={dev} spec={conceptDev(d, cw, w, h)} />
        <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 600, fontSize: v ? termSize * .85 : termSize, lineHeight: 1.1 }}>{d.term}</div>
        <div style={{ display: 'flex', fontSize: v ? 34 : 40, letterSpacing: 2, color: ac }}>{d.rendering}</div>
        {v && <div style={{ display: 'flex', width: w * .18, height: 2, background: ac, marginTop: 22, marginBottom: 10 }} />}
        {v && <div style={{ display: 'flex', fontFamily: SERIF, fontStyle: 'italic', fontSize: fit(v.iast.length * 1.6, 36), lineHeight: 1.35, justifyContent: 'center' }}>{v.iast}</div>}
        {v && <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 500, fontSize: fit(v.translation.length * 1.3, 42), lineHeight: 1.3, justifyContent: 'center' }}>{v.translation}</div>}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 40, fontSize: 25, lineHeight: 1.3 }}>
        <div style={{ display: 'flex', flex: 1, color: fg, opacity: .85 }}>{v ? v.source : 'Embodied Philosophy'}</div>
        {EPMARK(fg, 104)}
      </div>
    </div>
  );
}

const LAYOUTS = { concept: Concept, tarka: Tarka, chit: Chit, quoteart: QuoteArt, sanskrit: Sanskrit, event: EventPromo, teacher: TeacherCard };

// → { buffer, type, width, height }.  d: the template's data; art: a picture as a data URL (a carousel passes `arts`, one per body slide);
// slide: which slide of a carousel (0 = the cover)
export async function renderTemplate({ template, colourway, size = '4:5', data, art = '', arts = [], slide = 0, jpeg = false }) {
  const t = templateOf(template);
  if (!t || !(t.carousel || LAYOUTS[template])) throw new Error('Unknown template');
  if (!t.sizes.includes(size)) throw new Error(`${t.name} isn’t made at ${size}`);
  const { w, h } = SIZES[size], cw = colourwayOf(t, colourway);
  let el, sp = null;
  if (t.carousel) {
    const list = slideList(template, data);
    if (slide < 0 || slide >= list.length) throw new Error('That slide doesn’t exist');
    sp = list[slide];
  }
  // Devanāgarī is shaped and drawn first, then set into the card (a failure falls back to plain text rather than stopping the card)
  const dev = new Map();
  const want = [template === 'sanskrit' && sanskritDev(data, cw, w), template === 'verse' && verseDev(sp, cw, w), template === 'concept' && data.devanagari && conceptDev(data, cw, w, h)].filter(Boolean);
  for (const spec of want) { try { dev.set(devKey(spec), await devanagariImage(spec)); } catch (e) { console.error('Devanāgarī drawing failed', e.message); } }
  if (t.carousel) el = <CarouselSlide d={data} cw={cw} w={w} h={h} art={sp.type === 'body' ? arts[sp.i] || '' : ''} slide={sp} total={slideList(template, data).length} template={template} logos={template === 'thisweek' ? await loadLogos() : null} dev={dev} />;
  else { const Layout = LAYOUTS[template]; el = <Layout d={data} cw={cw} w={w} h={h} art={art} dev={dev} />; }
  const res = new ImageResponse(el, { width: w, height: h, fonts: await loadFonts() });
  let buffer = Buffer.from(await res.arrayBuffer());
  if (jpeg) { const sharp = (await import('sharp')).default; buffer = await sharp(buffer).flatten({ background: cw[1] }).jpeg({ quality: 92, mozjpeg: true }).toBuffer(); }
  return { buffer, type: jpeg ? 'image/jpeg' : 'image/png', width: w, height: h };
}
