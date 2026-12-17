// The painted feed's cards (Dec 16 2026), drawn by render.js (Satori). The look Jake approved on the "EP feed aesthetic" canvas:
// the arch (a temple-niche window) for any post with words, the ivory mount on a full-bleed painting, Pine / Terra / Ivory / Sand grounds,
// Cormorant for names and lines, Inter for the small series labels. Sizes are for 1080 wide (4:5 = 1350 tall, a Reel cover 1920).
const SERIF = '"Cormorant", "Cormorant 2", "Devanagari", "Devanagari 2", serif', SANS = '"Inter", "Inter 2", "Devanagari", "Devanagari 2", sans-serif';
const IVORY = '#FAF5EB', INK = '#1E1A14', SOFT = '#5A5346', PINE = '#20302A', TERRA = '#A5432A', OCHRE = '#B98A3E', SAND = '#EADDC6', CREAM = '#F2E8D6';
// Font sizes step down for long lines so the words always fit (never cut)
// Upadeśa's flat grounds: the feed's four colours, each with its words, accent and quieter line
const FLAT = { Pine: { ground: PINE, text: IVORY, accent: OCHRE, soft: SAND }, Terra: { ground: TERRA, text: IVORY, accent: CREAM, soft: CREAM },
  Ivory: { ground: IVORY, text: INK, accent: TERRA, soft: SOFT }, Sand: { ground: SAND, text: INK, accent: TERRA, soft: SOFT } };
const fit = (len, base) => base * (len > 700 ? .5 : len > 520 ? .58 : len > 380 ? .68 : len > 260 ? .8 : len > 160 ? .92 : 1);
const box = (style, children) => <div style={{ display: 'flex', ...style }}>{children}</div>;
const eyebrow = (text, color, style = {}) => box({ fontFamily: SANS, fontSize: 30, fontWeight: 600, letterSpacing: 9, textTransform: 'uppercase', color, ...style }, text);
// The small label at the top of a cover (d.label) can be changed in the guided pop-up; each card has its own default
const Art = ({ src, w, h, pos = '50% 35%' }) => src ? <img src={src} width={w} height={h} style={{ objectFit: 'cover', objectPosition: pos }} /> : box({ width: w, height: h, background: SAND });
// A painting in the arch: rounded top, square foot
const Arch = ({ src, w, h, border = 0, borderColor = IVORY, pos }) => box({ width: w, height: h, borderTopLeftRadius: w / 2, borderTopRightRadius: w / 2, overflow: 'hidden', border: border ? `${border}px solid ${borderColor}` : 'none', background: SAND },
  <Art src={src} w={w - 2 * border} h={h - 2 * border} pos={pos} />);
// A full-bleed painting with the ivory mount
const Mounted = ({ src, w, h, pos, children }) => (
  <div style={{ width: w, height: h, display: 'flex', position: 'relative', background: PINE }}>
    <div style={{ position: 'absolute', left: 0, top: 0, display: 'flex' }}><Art src={src} w={w} h={h} pos={pos} /></div>
    <div style={{ position: 'absolute', left: 42, top: 42, width: w - 84, height: h - 84, display: 'flex', border: '3px solid rgba(250,245,235,0.72)' }} />
    {children}
  </div>);
const Logo = ({ src, size = 78 }) => src ? <img src={src} width={Math.round(size * 228 / 240)} height={size} style={{ position: 'absolute', right: 54, bottom: 48 }} /> : null;
// A drawn arrow (a line and its head) at the foot of a cover, pointing to the next slide
const SwipeArrow = ({ color }) => (
  <svg width="132" height="40" viewBox="0 0 132 40" style={{ position: 'absolute', right: 70, bottom: 62 }}>
    <path d="M2 20 H124" stroke={color} strokeWidth="5" strokeLinecap="round" fill="none" />
    <path d="M106 4 L126 20 L106 36" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
  </svg>);
const count = (n, total, color) => box({ position: 'absolute', left: 54, bottom: 50, fontFamily: SANS, fontSize: 28, fontWeight: 500, letterSpacing: 2, color }, `${n} / ${total}`);
// The bar along the foot of an end slide: a short line and the next step
const EndBar = ({ w, line, step, dark = false }) => box({ position: 'absolute', left: 72, bottom: 72, width: w - 144, justifyContent: 'space-between', alignItems: 'center', padding: '40px 46px', background: dark ? PINE : IVORY },
  [box({ key: 'l', fontFamily: SERIF, fontWeight: 600, fontSize: 50, color: dark ? IVORY : INK }, line), box({ key: 's', fontFamily: SANS, fontWeight: 600, fontSize: 28, letterSpacing: 3, textTransform: 'uppercase', color: dark ? OCHRE : TERRA }, step)]);

// The Devanāgarī each card prints, drawn before the card (devanagari.js) so its letters join properly
export function paintedDev(template, d, slide, w) {
  if (template === 'sabda' && d.devanagari) return [{ text: d.devanagari, size: Math.round(fit(d.devanagari.length * 6, 150)), color: d.cw?.[2] || IVORY, width: w * .8, align: 'center' }];
  if ((template === 'upadesa' || template === 'stotra') && slide?.part === 'sanskrit' && d.passage?.devanagari) return [{ text: d.passage.devanagari, size: Math.round(fit(d.passage.devanagari.length * 2.2, 58)), color: IVORY, width: w - 2 * w * .1, align: 'center' }];
  return [];
}

export function Painted({ template, d, cw, w, h, art, arts = [], slide, total, logos = {}, dev, Deva }) {
  const [, ground, text, accent] = cw;
  const light = logos.white, darkLogo = logos.black;
  if (template === 'darsana') return <Mounted src={art} w={w} h={h} pos={d.pos} />;

  if (template === 'sabda') {
    const spec = paintedDev('sabda', { ...d, cw }, null, w)[0];
    return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', background: ground, color: text, padding: '90px 90px 70px' }}>
        {eyebrow(d.label || 'Śabda · Yoga concept', accent, { alignSelf: 'flex-start' })}
        {/* The arch, the word and its meaning as one block, centred between the label and the logo, with air under the arch */}
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', width: '100%', paddingBottom: 40 }}>
          <Arch src={art} w={480} h={596} border={3} borderColor={accent} pos={d.pos} />
          <div style={{ display: 'flex', marginTop: 70, width: '100%' }}>{spec ? <Deva dev={dev} spec={spec} /> : null}</div>
          {box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 72, lineHeight: 1.05, marginTop: 14 }, d.term)}
          {box({ fontFamily: SANS, fontSize: 34, letterSpacing: 4, color: accent, marginTop: 26 }, d.rendering)}
        </div>
        <Logo src={text === IVORY ? light : darkLogo} />
      </div>);
  }

  if (template === 'rsi') {
    if (d.layout === 'arch') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', background: TERRA, color: IVORY, padding: '90px 90px 70px' }}>
        {eyebrow(d.label || 'Ṛṣi · The sages', CREAM, { alignSelf: 'flex-start' })}
        <div style={{ display: 'flex', marginTop: 56 }}><Arch src={art} w={612} h={786} border={15} pos={d.pos} /></div>
        {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.name.length * 5, 100), lineHeight: 1, marginTop: 50 }, d.name)}
        {d.epithet ? box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 48, color: CREAM, marginTop: 12 }, d.epithet) : null}
        <Logo src={light} />
      </div>);
    return (
      <Mounted src={art} w={w} h={h} pos={d.pos}>
        <div style={{ position: 'absolute', left: 84, bottom: 84, display: 'flex', flexDirection: 'column', gap: 10, background: IVORY, padding: '28px 40px 32px' }}>
          {eyebrow(d.label || 'Ṛṣi', TERRA, { fontSize: 24, letterSpacing: 7 })}
          {box({ fontFamily: SERIF, fontWeight: 600, fontSize: 56, lineHeight: 1, color: INK }, d.name)}
          {d.epithet ? box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 34, color: SOFT }, d.epithet) : null}
        </div>
      </Mounted>);
  }

  if (template === 'reelcover') return (
    // The title sits inside the centre 4:5 area so the grid's crop keeps it
    <div style={{ width: w, height: h, display: 'flex', position: 'relative', background: PINE }}>
      <div style={{ position: 'absolute', left: 0, top: 0, display: 'flex' }}><Art src={art} w={w} h={h} pos={d.pos} /></div>
      {d.title ? box({ position: 'absolute', left: 72, top: 1430, background: 'rgba(30,26,20,0.82)', padding: '18px 36px 24px', fontFamily: SERIF, fontStyle: 'italic', fontWeight: 600, fontSize: 84, color: IVORY }, d.title) : null}
    </div>);

  // Quote (Dec 17 2026, Create Post): words the person chose and edited until they sit well, on the painting (an ivory panel at the top,
  // middle or foot), under the painting in the arch, or on a flat colour. size steps the words smaller or larger (-2 … 2).
  if (template === 'quote') {
    const words = d.text || 'Your words appear here.', k = [0.74, 0.87, 1, 1.14, 1.3][(Number(d.size) || 0) + 2] || 1;
    const shown = d.marks ? `“${words}”` : words, fs = base => Math.round(fit(words.length * 1.5, base) * k);
    // Who said it: its own size (bySize, -2 … 2), in the ground's quieter colour so it reads on every ground
    const bk = [0.8, 0.9, 1, 1.15, 1.3][(Number(d.bySize) || 0) + 2] || 1, bySz = base => Math.round(base * bk);
    const by = (color, base) => (d.by ? box({ fontFamily: SANS, fontSize: bySz(base), fontWeight: 500, letterSpacing: 1, color }, `— ${d.by}`) : null);
    const text = (base, style = {}) => box({ fontFamily: SERIF, fontWeight: 500, fontSize: fs(base), lineHeight: 1.2, whiteSpace: 'pre-line', ...style }, shown);
    if (d.style === 'flat') {
      const g = FLAT[d.ground] || FLAT.Pine;
      return (
        <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: d.place === 'top' ? 'flex-start' : d.place === 'bottom' ? 'flex-end' : 'center', gap: 40, position: 'relative', background: g.ground, color: g.text, padding: '150px 110px 170px' }}>
          {d.label ? eyebrow(d.label, g.accent, { position: 'absolute', left: 110, top: 84 }) : null}
          {text(84)}
          <div style={{ display: 'flex', width: 120, height: 3, background: g.accent }} />
          {by(g.soft, 38)}
          <Logo src={g.ground === IVORY || g.ground === SAND ? darkLogo : light} />
        </div>);
    }
    if (d.style === 'arch') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', background: IVORY, color: INK, padding: '84px 96px 70px' }}>
        {d.label ? eyebrow(d.label, TERRA, { alignSelf: 'flex-start' }) : null}
        <div style={{ display: 'flex', marginTop: d.label ? 44 : 10 }}><Arch src={art} w={480} h={580} border={3} borderColor={TERRA} pos={d.pos} /></div>
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 22, textAlign: 'center', width: '100%' }}>
          {text(64, { justifyContent: 'center', textAlign: 'center' })}
          {by(SOFT, 34)}
        </div>
        <Logo src={darkLogo} size={64} />
      </div>);
    const at = d.place === 'top' ? { top: 84 } : d.place === 'middle' ? { top: Math.round(h * 0.3) } : { bottom: 84 };
    return (
      <Mounted src={art} w={w} h={h} pos={d.pos}>
        <div style={{ position: 'absolute', left: 84, right: 84, ...at, display: 'flex', flexDirection: 'column', gap: 20, background: IVORY, color: INK, padding: '44px 50px 46px' }}>
          {d.label ? eyebrow(d.label, TERRA, { fontSize: 24, letterSpacing: 7 }) : null}
          {text(60)}
          {by(SOFT, 32)}
        </div>
      </Mounted>);
  }

  const part = slide?.part, n = (slide?.i ?? 0) + 1;
  if (template === 'shelf') {
    // The cover: the book's own uploaded cover, its title and author beneath, and an arrow to swipe
    if (part === 'cover') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', background: SAND, color: INK, padding: '86px 86px 70px' }}>
        {eyebrow(d.label || 'On the shelf', TERRA, { alignSelf: 'flex-start' })}
        <div style={{ display: 'flex', marginTop: 50, boxShadow: '28px 32px 0 -8px rgba(30,26,20,0.14)' }}><Art src={art} w={520} h={780} pos="50% 50%" /></div>
        {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.book.length * 3, 64), lineHeight: 1.06, marginTop: 48, textAlign: 'center', justifyContent: 'center', maxWidth: 820 }, d.book)}
        {box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: 44, color: SOFT, marginTop: 12 }, d.author)}
        <SwipeArrow color={TERRA} />
      </div>);
    // The words slides carry no heading: just the words, set large, with the slide count. Grounds alternate so a swipe feels like a page turn.
    const WORDS = { questions: [PINE, IVORY, SAND, 76, true], about: [IVORY, INK, SOFT, 62], idea: [SAND, INK, SOFT, 62], forwhom: [IVORY, INK, SOFT, 62] };
    if (WORDS[part]) {
      const [bg, fg, soft, size, italic] = WORDS[part], words = d[part] || '';
      return (
        <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', position: 'relative', background: bg, color: fg, padding: '0 104px' }}>
          {box({ fontFamily: SERIF, fontStyle: italic ? 'italic' : 'normal', fontWeight: 500, fontSize: fit(words.length, size), lineHeight: 1.24 }, words)}
          {count(n, total, soft)}
        </div>);
    }
    // Where to find it: the closing painting, with the words on an ivory panel
    return (
      <Mounted src={arts[0] || art} w={w} h={h} pos="50% 30%">
        <div style={{ position: 'absolute', left: 72, right: 72, bottom: 72, display: 'flex', flexDirection: 'column', gap: 22, background: IVORY, padding: '42px 48px' }}>
          {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit((d.find || '').length * 1.6, 48), lineHeight: 1.2, color: INK }, d.find || 'Find this book and other informative reads on our free Yoga Philosophy Reading List.')}
          {box({ fontFamily: SANS, fontWeight: 600, fontSize: 28, letterSpacing: 3, textTransform: 'uppercase', color: TERRA }, d.endStep || 'Link in bio')}
        </div>
      </Mounted>);
  }

  if (template === 'upadesa') {
    const p = d.passage || {};
    // The cover in one of three styles (Dec 17 2026): the painting in the arch, the painting full-bleed with the line on an ivory panel,
    // or a flat ground (Pine, Terra, Ivory or Sand) with only the words
    const src = [p.work, p.ref].filter(Boolean).join(' '), swipe = p.iast || p.devanagari ? 'swipe for the verse' : 'swipe to read';
    const flat = FLAT[d.ground] || FLAT.Pine, dark = d.style === 'flat' && flat.text === IVORY;
    if (part === 'cover' && d.style === 'flat') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', position: 'relative', background: flat.ground, color: flat.text, padding: '96px 96px 80px' }}>
        {eyebrow(d.label || 'Upadeśa · Teaching', flat.accent)}
        <div style={{ display: 'flex', flex: 1, flexDirection: 'column', justifyContent: 'center', paddingBottom: 30 }}>
          {box({ fontFamily: SERIF, fontWeight: 500, fontSize: fit(d.line.length * 1.4, 96), lineHeight: 1.12 }, `“${d.line}”`)}
          <div style={{ display: 'flex', width: 120, height: 3, background: flat.accent, marginTop: 52 }} />
          {box({ fontFamily: SANS, fontSize: 30, color: flat.soft, marginTop: 30 }, `${src} · ${swipe}`)}
        </div>
        <Logo src={dark ? light : darkLogo} />
      </div>);
    if (part === 'cover' && d.style === 'painting') return (
      <Mounted src={art} w={w} h={h} pos={d.pos}>
        <div style={{ position: 'absolute', left: 72, right: 72, bottom: 72, display: 'flex', flexDirection: 'column', gap: 20, background: IVORY, color: INK, padding: '44px 50px' }}>
          {eyebrow(d.label || 'Upadeśa · Teaching', TERRA, { fontSize: 24, letterSpacing: 7 })}
          {box({ fontFamily: SERIF, fontWeight: 500, fontSize: fit(d.line.length * 1.8, 64), lineHeight: 1.14 }, `“${d.line}”`)}
          {box({ fontFamily: SANS, fontSize: 26, color: SOFT }, `${src} · ${swipe}`)}
        </div>
      </Mounted>);
    if (part === 'cover') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', position: 'relative', background: IVORY, color: INK, padding: '84px 84px 70px' }}>
        {eyebrow(d.label || 'Upadeśa · Teaching', TERRA)}
        <div style={{ display: 'flex', marginTop: 54 }}><Arch src={art} w={912} h={636} pos={d.pos} /></div>
        {box({ fontFamily: SERIF, fontWeight: 500, fontSize: fit(d.line.length * 1.6, 76), lineHeight: 1.14, marginTop: 56, paddingRight: 90 }, `“${d.line}”`)}
        {box({ fontFamily: SANS, fontSize: 30, color: SOFT, marginTop: 26 }, `${src} · ${swipe}`)}
        <Logo src={darkLogo} />
      </div>);
    if (part === 'sanskrit') {
      const spec = paintedDev('upadesa', d, slide, w)[0];
      return (
        <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 46, position: 'relative', background: PINE, color: IVORY, padding: '0 108px', textAlign: 'center' }}>
          {eyebrow([p.work, p.ref].filter(Boolean).join(' '), OCHRE)}
          {spec ? <div style={{ display: 'flex', width: '100%' }}><Deva dev={dev} spec={spec} /></div> : null}
          <div style={{ display: 'flex', width: 120, height: 3, background: OCHRE }} />
          {p.iast ? box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 500, fontSize: fit(p.iast.length * 1.3, 48), lineHeight: 1.4, color: SAND, justifyContent: 'center', textAlign: 'center', whiteSpace: 'pre-line' }, p.iast) : null}
          {count(n, total, SAND)}
        </div>);
    }
    if (part === 'translation') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 46, position: 'relative', background: IVORY, color: INK, padding: '0 100px' }}>
        {box({ fontFamily: SERIF, fontWeight: 500, fontSize: fit(p.translation.length * 1.2, 66), lineHeight: 1.28 }, p.translation)}
        {box({ fontFamily: SANS, fontSize: 30, color: SOFT }, d.credit || [p.work, p.ref].filter(Boolean).join(' '))}
        {count(n, total, SOFT)}
      </div>);
    const save = p.iast || p.devanagari ? 'Save this verse' : 'Save this';
    // with no painting, the last slide is the flat ground again
    if (d.style === 'flat') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 34, position: 'relative', background: flat.ground, color: flat.text }}>
        {box({ fontFamily: SERIF, fontWeight: 600, fontSize: 92, lineHeight: 1.05 }, save)}
        <div style={{ display: 'flex', width: 120, height: 3, background: flat.accent }} />
        {box({ fontFamily: SANS, fontWeight: 600, fontSize: 30, letterSpacing: 5, textTransform: 'uppercase', color: flat.accent }, 'More in Tarka')}
        {count(n, total, flat.soft)}
        <Logo src={dark ? light : darkLogo} />
      </div>);
    return <Mounted src={art} w={w} h={h} pos="62% 40%"><EndBar w={w} line={save} step="More in Tarka" /></Mounted>;
  }

  // Stotra: a verse from Song of Sādhana. The cover names the hymn (never the verse's words in English, which follow); the verse
  // in Devanāgarī and IAST and its translation are drawn as Upadeśa draws them; the last slide is a painting with the book
  if (template === 'stotra') {
    const p = d.passage || {};
    if (part === 'cover') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', alignItems: 'center', position: 'relative', background: IVORY, color: INK, padding: '84px 84px 70px' }}>
        {eyebrow(d.label || 'Stotra · Song of Sādhana', TERRA, { alignSelf: 'flex-start' })}
        <div style={{ display: 'flex', marginTop: 54 }}><Arch src={art} w={640} h={760} border={3} borderColor={TERRA} pos={d.pos} /></div>
        {box({ fontFamily: SERIF, fontStyle: 'italic', fontWeight: 600, fontSize: fit(d.hymn.length * 2.6, 84), lineHeight: 1.04, marginTop: 50, textAlign: 'center', justifyContent: 'center', maxWidth: 880 }, d.hymn)}
        {d.hymnEn ? box({ fontFamily: SERIF, fontWeight: 500, fontSize: 44, color: SOFT, marginTop: 14, textAlign: 'center', justifyContent: 'center' }, `“${d.hymnEn}”`) : null}
        {box({ fontFamily: SANS, fontSize: 28, letterSpacing: 2, color: SOFT, marginTop: 22 }, d.refLabel || `Verse ${d.ref}`)}
        <SwipeArrow color={TERRA} />
      </div>);
    if (part === 'sanskrit' || part === 'translation') return Painted({ template: 'upadesa', d: { ...d, credit: d.credit }, cw, w, h, art, arts, slide, total, logos, dev, Deva });
    return (
      <Mounted src={arts[0] || art} w={w} h={h} pos="50% 35%">
        <div style={{ position: 'absolute', left: 72, right: 72, bottom: 72, display: 'flex', flexDirection: 'column', gap: 22, background: IVORY, padding: '42px 48px' }}>
          {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit((d.endLine || '').length * 1.6, 48), lineHeight: 1.2, color: INK }, d.endLine)}
          {box({ fontFamily: SANS, fontWeight: 600, fontSize: 28, letterSpacing: 3, textTransform: 'uppercase', color: TERRA }, d.endStep || 'Learn more · link in bio')}
        </div>
      </Mounted>);
  }

  if (template === 'course') {
    // Each part's ground is one of the feed's four colours (chosen in the post maker); words keep their Calendar facts unless retyped
    const g = (k, def) => FLAT[d[k]] || FLAT[def];
    const band = g('band', 'Pine'), what = g('whatGround', 'Ivory'), withG = g('withGround', 'Terra');
    if (part === 'cover') return (
      <div style={{ width: w, height: h, display: 'flex', position: 'relative', background: band.ground }}>
        <div style={{ position: 'absolute', left: 0, top: 0, display: 'flex' }}><Art src={art} w={w} h={900} pos={d.pos || '50% 25%'} /></div>
        <div style={{ position: 'absolute', left: 0, top: 900, width: w, height: h - 900, display: 'flex', flexDirection: 'column', gap: 22, padding: '60px 72px', color: band.text }}>
          {eyebrow(d.label || `New course · ${d.month}`, band.accent)}
          {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.title.length * 2.4, 88), lineHeight: 1.02, paddingRight: 120 }, d.title)}
        </div>
        <Logo src={band.ground === IVORY || band.ground === SAND ? darkLogo : light} />
      </div>);
    if (part === 'what') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 46, position: 'relative', background: what.ground, color: what.text, padding: '0 100px' }}>
        {eyebrow(d.whatHead || 'What it is', what.accent)}
        {box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit(d.line.length * 1.6, 84), lineHeight: 1.06 }, d.line)}
        {box({ fontFamily: SANS, fontSize: 38, fontWeight: 500, color: what.soft }, d.when)}
        {count(n, total, what.soft)}
      </div>);
    if (part === 'with') return (
      <div style={{ width: w, height: h, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 34, position: 'relative', background: withG.ground, color: withG.text, padding: '0 100px', textAlign: 'center' }}>
        {eyebrow(d.withHead || 'With', withG.accent)}
        {(() => {
          // one teacher large; several as a list, smaller the more there are (two columns past eight)
          const names = d.teachers?.length ? d.teachers : [d.teacher || 'Embodied Philosophy'];
          if (names.length === 1) return box({ fontFamily: SERIF, fontWeight: 600, fontSize: fit(names[0].length * 3, 96), lineHeight: 1.05, justifyContent: 'center' }, names[0]);
          const cols = names.length > 8 ? 2 : 1, rows = Math.ceil(names.length / cols), longest = Math.max(...names.map(n => n.length));
          const size = Math.min(76, Math.floor(760 / rows / 1.2), Math.floor((w - 200) / cols / (longest * 0.5)));
          return box({ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', width: w - 200, rowGap: Math.round(size * 0.3) },
            names.map((n, i) => box({ key: i, width: (w - 200) / cols, justifyContent: 'center', fontFamily: SERIF, fontWeight: 600, fontSize: size, lineHeight: 1.08 }, n)));
        })()}
        {box({ fontFamily: SANS, fontSize: 38, color: withG.soft }, d.price)}
        {count(n, total, withG.soft)}
      </div>);
    return (<Mounted src={art} w={w} h={h} pos="50% 70%">{box({ position: 'absolute', left: 72, bottom: 72, width: w - 144, justifyContent: 'space-between', alignItems: 'center', gap: 30, padding: '40px 46px', background: band.ground },
      [box({ key: 'l', fontFamily: SERIF, fontWeight: 600, fontSize: fit((d.endLine || '').length * 2.2, 50), color: band.text }, d.endLine), box({ key: 's', fontFamily: SANS, fontWeight: 600, fontSize: 28, letterSpacing: 3, textTransform: 'uppercase', color: band.accent }, d.linkLabel || 'Link in bio')])}</Mounted>);
  }
  return box({ width: w, height: h, background: ground });
}
