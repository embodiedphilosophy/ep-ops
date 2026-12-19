'use client';
import { useEffect, useRef, useState } from 'react';
import { splitSentences, MAX_CARD_TEXT } from '@/lib/ops/sentences';

// The passage picker (Dec 17 2026; design: the "Quote picker for social posts" canvas). Opens over the post maker when a teaching post
// asks for its words. Sources across the top; the chosen source's contents on the left (hymns, texts, the Sourcebook's sections, EP's
// articles by category); that part's passages in order in the middle, with Previous and Next to read straight through; the passage
// whole on the right, with where it comes from, before it is used. It opens on the part used least lately (lib/ops/passages.js), so the
// feed moves through a book rather than starting it again. An article can be read in full, and any sentence of it becomes the quote.
const get = async url => { const r = await fetch(url).catch(() => null); const j = await r?.json().catch(() => ({})) || {}; return r?.ok ? j : { error: j.error || 'Couldn’t load that. Try again.' }; };
const unit = (n, u) => (n ? `${n} ${u}${n === 1 ? '' : 's'}` : '');

// inline (Dec 19 2026): the same reader as a tab of the Library, to browse the texts and translations; "Use this" there starts a post
export default function PassagePicker({ mode = 'any', type = '', value = null, onPick, onClose, inline = false }) {
  const api = p => `/api/ops/social/passages?${new URLSearchParams({ mode, ...p })}`;
  const [sources, setSources] = useState(null), [src, setSrc] = useState(value?.src || ''), [box, setBox] = useState(null);
  const [cat, setCat] = useState(''), [group, setGroup] = useState(value?.group || ''), [part, setPart] = useState(null), [read, setRead] = useState(false);
  const [q, setQ] = useState(''), [all, setAll] = useState(false), [found, setFound] = useState(null), [sel, setSel] = useState(null), [err, setErr] = useState('');
  const [span, setSpan] = useState(null); // part of a long passage: [first, last] sentence
  useEffect(() => { setSpan(null); }, [sel?.id]);
  const mid = useRef(null), first = useRef(true), jump = useRef('');

  useEffect(() => { get(api({})).then(j => { if (j.error) return setErr(j.error); setSources(j.sources); if (!src) setSrc(j.sources.find(s => s.key === (mode === 'verse' ? 'song' : 'translations'))?.key || j.sources[0].key); }); }, []);
  // a source's contents, opening on the part used least lately (or, the first time, on the passage already chosen)
  useEffect(() => {
    if (!src) return;
    setBox(null); setPart(null); setCat(''); setGroup(''); setErr('');
    get(api({ src, type })).then(j => {
      if (j.error) return setErr(j.error);
      setErr(''); setBox(j);
      const want = jump.current || (first.current ? value?.group : '');
      setGroup(want && j.groups.some(g => g.id === want) ? want : j.start || j.groups[0]?.id || '');
      first.current = false; jump.current = '';
    });
  }, [src]);
  useEffect(() => {
    // wait for this source's contents, so a part of the source just left is never asked for
    if (!src || !group || box?.source?.key !== src || !box.groups.some(g => g.id === group)) return;
    setPart(null); setRead(false);
    get(api({ src, group })).then(j => {
      if (j.error) return setErr(j.error);
      setPart(j); mid.current?.scrollTo?.({ top: 0 });
      if (value?.id && j.items.some(i => i.id === value.id) && !sel) setSel(j.items.find(i => i.id === value.id));
      // an article with nothing saved from it opens on its text
      if (src === 'articles' && !j.items.length && j.text) setRead(true);
    });
  }, [src, group, box]);
  useEffect(() => {
    const t = q.trim();
    if (!t) { setFound(null); return; }
    const tm = setTimeout(() => get(api({ src: all ? 'all' : src, q: t })).then(j => setFound(j.error ? { error: j.error } : j)), 250);
    return () => clearTimeout(tm);
  }, [q, all, src]);
  useEffect(() => { if (inline) return undefined; const k = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }; document.addEventListener('keydown', k, true); return () => document.removeEventListener('keydown', k, true); }, []);

  const groups = (box?.groups || []).filter(g => !cat || g.cat === cat);
  const pos = groups.findIndex(g => g.id === group);
  const move = d => { if (!groups.length) return; setGroup(groups[(Math.max(0, pos) + d + groups.length) % groups.length].id); };
  const surprise = async () => {
    const pool = (box?.groups || []).filter(g => g.count > 0);
    const g = pool[Math.floor(Math.random() * pool.length)]; if (!g) return;
    const j = await get(api({ src, group: g.id })); if (j.error || !j.items.length) return;
    setQ(''); setCat(''); setGroup(g.id); setSel(j.items[Math.floor(Math.random() * j.items.length)]);
  };
  const sentence = (article, s) => ({ id: `${article.id}#${s.n}`, src: 'articles', group: article.id, ref: '', kind: 'sentence', iast: '', devanagari: '', text: s.text, commentary: [],
    needsCheck: false, checked: true, credit: `${[article.author, `“${article.title}”`].filter(Boolean).join(', ')} · Embodied Philosophy`, work: article.title, author: article.author });
  const S = sources?.find(s => s.key === src);
  const row = i => (
    <li key={i.id}><button type="button" className={sel?.id === i.id ? 'on' : ''} aria-pressed={sel?.id === i.id} onClick={() => setSel(i)}>
      <span className="pp-ref">{[i.ref, i.label].filter(Boolean).join(' · ') || (i.kind === 'quote' ? 'Saved quote' : '')}</span>
      {i.iast && <i className="pp-iast">{i.iast.split('\n')[0]}</i>}
      <span className="pp-text">{i.text}</span>
      {i.needsCheck && !i.checked && <span className="pp-pill warn">Needs a director’s check</span>}
      {i.unverified && <span className="pp-pill warn">Not checked against the article</span>}
    </button></li>);

  return (
    <div className={`pp${inline ? ' inline' : ''}`} role={inline ? 'region' : 'dialog'} aria-modal={inline ? undefined : 'true'} aria-label={inline ? 'Texts and translations' : 'Choose the passage'}>
      <div className="pp-box">
        <header className="pp-head">
          <div><span className="eyebrow">{mode === 'verse' ? 'A verse with its Sanskrit' : 'Any passage'}</span><h2>{inline ? 'Texts & translations' : 'Choose the passage'}</h2></div>
          <div className="pp-tools">
            <label className="pp-search"><span className="sr-only">Search</span>
              <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={all ? 'Search every source…' : `Search ${S?.name || ''}…`} autoFocus={!inline} /></label>
            <button type="button" className={`soc-btn small${all ? ' primary' : ''}`} aria-pressed={all} onClick={() => setAll(!all)}>Every source</button>
            <button type="button" className="soc-btn small" onClick={surprise} disabled={!box}>Surprise me</button>
            {!inline && <button type="button" className="soc-btn small" onClick={onClose}>Close</button>}
          </div>
        </header>
        <div className="pp-sources" role="tablist" aria-label="Where the words come from">
          {(sources || []).map(s => <button key={s.key} type="button" role="tab" aria-selected={s.key === src} className={s.key === src ? 'on' : ''} onClick={() => { setQ(''); setSrc(s.key); }}>
            <b>{s.name}</b><span>{s.key === src && box?.blurb ? box.blurb : s.kind}</span></button>)}
        </div>
        {err && <p className="pm-note warn" role="alert">{err}</p>}
        <div className="pp-cols">
          <nav className="pp-toc" aria-label={S?.kind || 'Contents'}>
            {box?.cats && <div className="pp-cats" role="group" aria-label="Category">
              <button type="button" className={`chip${!cat ? ' on' : ''}`} aria-pressed={!cat} onClick={() => setCat('')}>All</button>
              {box.cats.map(c => <button key={c.name} type="button" className={`chip${cat === c.name ? ' on' : ''}`} aria-pressed={cat === c.name} onClick={() => { setCat(c.name); const f = box.groups.find(g => g.cat === c.name); if (f) setGroup(f.id); }}>{c.name} {c.count}</button>)}
            </div>}
            {!box ? <p className="pm-note" role="status">Opening {S?.name || 'the library'}…</p> : (
              <ul>{groups.map(g => <li key={g.id}><button type="button" className={g.id === group && !q ? 'on' : ''} aria-pressed={g.id === group} onClick={() => { setQ(''); setGroup(g.id); }}>
                <span className="pp-gname">{g.name}</span><span className="pp-gsub">{g.sub}</span>
                <span className="pp-gcount">{unit(g.count, g.unit)}{g.id === box.start ? <em> · up next</em> : ''}</span></button></li>)}</ul>)}
          </nav>
          <section className="pp-mid" ref={mid}>
            {q.trim() ? (<>
              <h3>{!found ? 'Searching…' : found.error || (found.results.length ? `Found in ${unit(found.results.length, 'place')}` : `Nothing matches “${q.trim()}”`)}</h3>
              <p className="pm-note">{all ? 'From every source, grouped by where each passage comes from.' : `In ${S?.name}. Choose “Every source” to look further.`}</p>
              {(found?.results || []).map(r => (
                <div key={`${r.src}${r.group.id}`} className="pp-hit">
                  <button type="button" className="pp-hitgroup" onClick={() => { setQ(''); if (r.src !== src) { jump.current = r.group.id; setSrc(r.src); } else setGroup(r.group.id); }}>
                    {r.group.name}{all ? <small> · {sources.find(s => s.key === r.src)?.name}</small> : null}</button>
                  {r.items.length ? <ul className="pp-items">{r.items.map(row)}</ul> : <p className="pm-note">The title matches. Open it to read the article.</p>}
                </div>))}
            </>) : !part ? <p className="pm-note" role="status">Opening…</p> : (<>
              <div className="pp-midhead">
                <span className="cap">{S?.kind === 'Articles' ? 'Article' : S?.kind === 'Hymns' ? 'Hymn' : 'Part'} {pos + 1} of {groups.length}</span>
                <h3>{part.group.name}</h3><p className="sub">{part.group.sub}</p>
                <div className="pp-row">
                  {src === 'articles' && <>
                    <button type="button" className={`chip${!read ? ' on' : ''}`} aria-pressed={!read} onClick={() => setRead(false)}>Saved quotes · {part.items.length}</button>
                    <button type="button" className={`chip${read ? ' on' : ''}`} aria-pressed={read} onClick={() => setRead(true)} disabled={!part.text}>Read the article</button></>}
                  <button type="button" className="chip" onClick={() => move(-1)}>← Previous</button>
                  <button type="button" className="chip" onClick={() => move(1)}>Next →</button>
                </div>
              </div>
              {read && part.text ? (<div className="pp-read">
                <p className="pm-note">Click any sentence to make it the quote. It is copied exactly from the article.</p>
                {part.text.numbered.map((p, k) => <p key={k}>{p.map(s => {
                  const it = sentence(part.text.article, s), on = sel?.id === it.id;
                  return <button key={s.n} type="button" className={`pp-sent${on ? ' on' : ''}`} aria-pressed={on} onClick={() => setSel(it)}>{s.text} </button>;
                })}</p>)}
              </div>) : part.items.length ? <ul className="pp-items">{part.items.map(row)}</ul>
                : <p className="pm-note">{src === 'articles' ? (part.text ? 'Nothing saved from this article yet. Choose “Read the article” to pick a sentence from it.' : 'This article’s text isn’t in the archive.') : 'Nothing here yet.'}</p>}
            </>)}
          </section>
          <aside className="pp-read-one" aria-label="The passage you picked">
            {sel ? (<>
              <div className="pp-whole">
                <span className="eyebrow">{[sel.work, sel.ref].filter(Boolean).join(' · ')}</span>
                {sel.label && <span className="pp-label">{sel.label}</span>}
                {sel.devanagari && <p lang="sa" className="pp-deva">{sel.devanagari}</p>}
                {sel.iast && <p className="pp-iastfull">{sel.iast}</p>}
                {sel.text.length > MAX_CARD_TEXT ? (<div className="pp-long">
                  <p className="pm-note">Too long for one card. Click the first and last sentences you want; the card takes those and everything between.</p>
                  <p className="pp-tr">{splitSentences(sel.text).map((t, k) => {
                    const on = span && k >= span[0] && k <= span[1];
                    return <button key={k} type="button" className={`pp-sent${on ? ' on' : ''}`} aria-pressed={!!on} onClick={() => setSpan(!span || span[0] !== span[1] ? [k, k] : [Math.min(span[0], k), Math.max(span[0], k)])}>{t} </button>;
                  })}</p></div>)
                  : <p className={sel.kind === 'quote' || sel.kind === 'sentence' ? 'pp-quote' : 'pp-tr'}>{sel.text}</p>}
                {sel.commentary?.length > 0 && <details className="pp-comm"><summary>The commentary</summary>{sel.commentary.map((c, k) => <p key={k}>{c}</p>)}</details>}
                <p className="pm-note">{sel.needsCheck ? (sel.checked ? 'A director has checked this verse’s Devanāgarī.' : 'The book prints this verse in IAST only, so its Devanāgarī was converted letter by letter. A director checks it on the next step before it can be posted.')
                  : sel.kind === 'sentence' ? 'A new quote from the article. It is saved to the Quote Library when the post is made.'
                  : sel.unverified ? 'This saved quote hasn’t been checked against its article. Pick the sentence from the article itself instead.'
                  : 'Copied exactly from its source.'}</p>
              </div>
              <div className="pp-use"><span className="cap">{sel.credit}</span>
                {sel.text.length > MAX_CARD_TEXT ? (() => {
                  const part = span && splitSentences(sel.text).slice(span[0], span[1] + 1).join(' ');
                  return <button type="button" className="soc-btn primary" disabled={!part || part.length > MAX_CARD_TEXT} onClick={() => onPick({ ...sel, id: `${sel.id}~${span[0]}-${span[1]}`, text: part, excerpt: true })}>
                    {!part ? 'Choose the sentences' : part.length > MAX_CARD_TEXT ? 'Still too long' : (inline ? 'Start a post with these sentences' : 'Use these sentences')}</button>;
                })() : <button type="button" className="soc-btn primary" onClick={() => onPick(sel)}>{inline ? 'Start a post with this' : 'Use this'}</button>}</div>
            </>) : <div className="pp-empty"><b>Read before you choose</b><span>Click a passage to see it whole, with where it comes from.</span></div>}
          </aside>
        </div>
      </div>
    </div>);
}
