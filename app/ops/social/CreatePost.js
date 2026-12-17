'use client';
import { useEffect, useState } from 'react';
import { typesWith, TYPE_KEYS, GENERAL_TYPES, GENERAL_KEYS } from '@/lib/ops/feedplan';
import { stepTitles } from './PostMaker';

// Create Post (Dec 17 2026): the first pages of the composer, opened from the Instagram Feed's "Create Post" button. Page one asks what
// kind of post to make: the feed's own types, and three general ones (any picture, any video, words on a picture). Choosing one shows an
// example of it and the steps it takes; Next opens the guided steps (PostMaker), whose Back returns here.
// A Quote has no stored example: it is drawn live from its template, on a flat colour.
const QUOTE_SAMPLE = { text: 'The heart is the place where everything rests.', by: 'Embodied Philosophy', style: 'flat', ground: 'Pine', marks: true };
const EXAMPLE_CAPTION = {
  image: 'A picture we love, cropped to fit the feed. The caption says what it is, where it comes from, and why it is worth a look.',
  video: 'A short clip from one of our courses or events. The caption says who is speaking and where the full session lives.',
  quote: 'The words on the card, then a few lines in the caption: where they come from, and what they ask of us.',
};

function useQuoteExample(on) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!on || src) return undefined;
    let url = '', live = true;
    fetch('/api/ops/social/render', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: 'quote', size: '4:5', fields: QUOTE_SAMPLE }) })
      .then(r => (r.ok ? r.blob() : null)).then(b => { if (b && live) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => {});
    return () => { live = false; };
  }, [on]);
  return src;
}

export default function CreatePost({ examples = {}, names = {}, initial = '', onPick, onClose }) {
  const FT = typesWith(names);
  const [type, setType] = useState(initial);
  const [i, setI] = useState(0);
  const quoteSrc = useQuoteExample(type === 'quote' || !type);
  useEffect(() => { setI(0); }, [type]);
  useEffect(() => { const k = e => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, []);
  const T = FT[type] || GENERAL_TYPES[type];
  const slidesOf = k => (GENERAL_TYPES[k] ? [{ src: k === 'quote' ? quoteSrc : GENERAL_TYPES[k].example }] : examples[k]?.slides || [{ src: FT[k].example }]);
  const card = (k, t) => (
    <li key={k}><button type="button" className="cp-type" onClick={() => setType(k)}>
      <span className="cp-pic">{slidesOf(k)[0]?.src ? <img src={slidesOf(k)[0].src} alt="" referrerPolicy="no-referrer" /> : <i aria-hidden="true" />}</span>
      <b>{t.name}</b><span>{t.plain}</span></button></li>);

  return (
    <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="Create a post" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="ops-se-comp cp">
        <header className="pm-head">
          <div><span className="eyebrow">Create a post</span>
            <h2>{T ? <>{T.name} <small>{T.plain}</small></> : 'What kind of post do you want to make?'}</h2>
            <p className="sub">{T ? 'Here is what one looks like. Next, you make yours step by step.' : 'Pick one to see an example. The feed plan suggests a type for each day, but you can make any of these for any day.'}</p></div>
          <button type="button" className="soc-btn small" onClick={onClose} aria-label="Close">Close</button>
        </header>

        {!T ? (<div className="cp-body">
          <section><h3>Feed post types</h3><p className="sub">Made from the approved designs, so the grid keeps its look.</p>
            <ul className="cp-grid">{TYPE_KEYS.map(k => card(k, FT[k]))}</ul></section>
          <section><h3>General</h3><p className="sub">For anything else: a picture, a video, or words on a picture.</p>
            <ul className="cp-grid">{GENERAL_KEYS.map(k => card(k, GENERAL_TYPES[k]))}</ul></section>
        </div>) : (() => {
          const slides = slidesOf(type), n = slides.length, caption = GENERAL_TYPES[type] ? EXAMPLE_CAPTION[type] : examples[type]?.caption || '';
          return (<div className="pm-cols">
            <article className="ex-post cp-ex">
              <div className="who"><i /><b>embodiedphilosophy</b>{n > 1 && <span className="mono">{i + 1} / {n}</span>}</div>
              <div className={`ex-pic${type === 'reel' || type === 'video' ? ' tall' : ''}`}>
                {slides[i]?.src ? <img src={slides[i].src} alt={`Example ${T.name} post${n > 1 ? `, slide ${i + 1} of ${n}` : ''}`} referrerPolicy="no-referrer" /> : <div className="pm-blank">Drawing the example…</div>}
                {n > 1 && i > 0 && <button type="button" className="ex-arrow l" aria-label="Previous slide" onClick={() => setI(i - 1)}>‹</button>}
                {n > 1 && i < n - 1 && <button type="button" className="ex-arrow r" aria-label="Next slide" onClick={() => setI(i + 1)}>›</button>}
              </div>
              {n > 1 && <div className="pm-dots" role="group" aria-label="Slides">{slides.map((_, k) => <button key={k} type="button" className={k === i ? 'on' : ''} aria-label={`Slide ${k + 1}`} aria-pressed={k === i} onClick={() => setI(k)} />)}</div>}
              <p className="ex-cap"><b>embodiedphilosophy</b> {caption}</p>
            </article>
            <section className="pm-step">
              <h3>What it is</h3>
              <p className="cp-look">{T.look}</p>
              <h3>What you’ll do</h3>
              <ol className="cp-steps">{stepTitles(type).map(s => <li key={s}>{s}</li>)}</ol>
              <div className="pm-foot">
                <button type="button" className="soc-btn" onClick={() => setType('')}>Back</button>
                <button type="button" className="soc-btn primary" onClick={() => onPick(type)} autoFocus>Next</button>
              </div>
            </section>
          </div>);
        })()}
      </div>
    </div>);
}
