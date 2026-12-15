'use client';
import { useEffect, useRef, useState } from 'react';
import { TEMPLATES, nextColourway, MAX_PASSAGES } from '@/lib/ops/templates/registry';

const t = TEMPLATES.verse;
const get = async qs => {
  const res = await fetch(`/api/ops/social/translations?${new URLSearchParams(qs)}`).catch(() => null);
  const j = await res?.json().catch(() => ({})) || {};
  return res?.ok ? j : { error: j.error || 'Couldn’t search the translations' };
};
const credit = p => [p.work, p.ref].filter(Boolean).join(' ');

// Inside the Composer (Dec 15 2026): make a yoga concept, storytelling or Sanskrit translation post from Jacob's translations
// (data/translations). Search yoga concepts (and search again, or ask for others), then search the translations for that concept;
// choosing a passage lays its Devanāgarī, IAST and translation out as carousel slides, copied exactly. Only the cover and closing are typed.
//   type: the post's type · value: the post's saved choices (template_fields.verse) · onUse(result) as TemplatePanel's
export default function TranslationPanel({ type = '', value, recent = [], onUse, onClose, onPreview }) {
  const conceptFirst = type !== 'Sanskrit translation';
  const [cq, setCq] = useState(value?.concept || '');
  const [concepts, setConcepts] = useState(null);     // null: not searched yet
  const [seenC, setSeenC] = useState([]);
  const [concept, setConcept] = useState(value?.concept || '');
  const [pq, setPq] = useState('');
  const [passages, setPassages] = useState(null);
  const [seenP, setSeenP] = useState([]);
  const [chosen, setChosen] = useState([]);           // passages, in order
  const [lib, setLib] = useState(null);               // { total, files, problems }
  const [title, setTitle] = useState(value?.title || '');
  const [subtitle, setSubtitle] = useState(value?.subtitle || '');
  const [cta, setCta] = useState(value?.cta || '');
  const [cw, setCw] = useState(value?.colourway || nextColourway(t, recent));
  const [previews, setPreviews] = useState([]);
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');
  const seq = useRef(0);
  // The slides show in the post preview on the left (Dec 15 2026), not in a box of their own here
  useEffect(() => { onPreview?.(previews.length ? previews : null, '4:5'); }, [previews]);
  useEffect(() => () => onPreview?.(null), []);

  const findConcepts = async (more = false) => {
    setErr(''); const skip = more ? [...seenC, ...(concepts || []).map(c => c.concept)] : [];
    const j = await get({ concepts: cq, skip: skip.join('|') });
    if (j.error) { setErr(j.error); return; }
    setLib(j); setSeenC(skip); setConcepts(j.concepts);
  };
  const findPassages = async (more = false, c = concept) => {
    setErr(''); const skip = more ? [...seenP, ...(passages || []).map(p => p.id)] : [];
    const j = await get({ passages: pq, concept: c, skip: [...skip, ...chosen.map(p => p.id)].join('|') });
    if (j.error) { setErr(j.error); return; }
    setLib(j); setSeenP(skip); setPassages(j.passages);
  };
  // How many translations there are, and any file that won't read
  useEffect(() => { get({ concepts: '' }).then(j => { if (!j.error) { setLib(j); if (conceptFirst) setConcepts(j.concepts); } }); }, []);
  // A saved post's passages come back chosen
  useEffect(() => { if (!value?.ids?.length) return;
    get({ ids: value.ids.join('|') }).then(j => setChosen(j.passages || [])); }, []);
  const pick = c => { setConcept(c); setTitle(x => x || c); setPassages(null); setSeenP([]); findPassages(false, c); };
  const toggle = p => setChosen(cs => cs.some(x => x.id === p.id) ? cs.filter(x => x.id !== p.id) : cs.length >= MAX_PASSAGES ? cs : [...cs, p]);

  const verse = { ids: chosen.map(p => p.id), title: title || concept || chosen[0]?.work || '', subtitle: subtitle || (chosen.length === 1 ? credit(chosen[0]) : ''), cta,
    eyebrow: type === 'Carousel: storytelling' ? 'Embodied Philosophy' : type || 'Sanskrit', concept };
  const body = extra => ({ template: 'verse', colourway: cw, size: '4:5', verse, ...extra });
  const call = extra => fetch('/api/ops/social/render', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body(extra)) });
  const ready = chosen.length > 0;
  const sig = JSON.stringify(body({}));
  useEffect(() => {
    if (!ready) { setPreviews([]); return undefined; }
    const my = ++seq.current; setState('loading'); setErr('');
    const timer = setTimeout(async () => {
      try {
        const urls = []; let total = 1;
        for (let i = 0; i < total; i++) {
          const res = await call({ slide: i }); if (my !== seq.current) return;
          if (!res.ok) { setErr((await res.json().catch(() => ({}))).error || 'Couldn’t draw the slides'); setState('idle'); return; }
          total = Number(res.headers.get('X-Slides')) || 1; urls.push(URL.createObjectURL(await res.blob()));
        }
        setPreviews(old => { old.forEach(u => URL.revokeObjectURL(u)); return urls; }); setState('idle');
      } catch { if (my === seq.current) { setErr('Couldn’t draw the slides'); setState('idle'); } }
    }, 500);
    return () => clearTimeout(timer);
  }, [sig, ready]);

  const use = async () => {
    setState('busy'); setErr('');
    const res = await call({ export: true }), j = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(j.error || 'Couldn’t save the slides'); setState('idle'); return; }
    setState('idle');
    onUse({ image_id: j.exports[0].image_id, image_url: j.exports[0].image_url, preview: previews[0], template_id: 'verse', colourway: cw, credit: j.credit, quote: null, exports: j.exports, carousel: true, keyword: '',
      template_fields: JSON.stringify({ size: '4:5', verse: { ...verse, title, subtitle, cta } }) });
  };

  const empty = lib && !lib.total;
  return (
    <div className="ops-tpl tr-pan">
      <div className="ops-tpl-head"><b>From the translations</b><button type="button" className="chip" onClick={onClose}>Close</button></div>
      {lib?.problems?.length > 0 && <p className="hint err">Some translation files couldn’t be read: {lib.problems.join('; ')}</p>}
      {empty ? <p className="hint">No translations have been uploaded yet. They go in <b>data/translations</b> in the ep-ops repository on GitHub; the README there says how.</p> : <>

        {conceptFirst && (
          <div className="grp"><span className="cap">1 · Search yoga concepts</span>
            <form className="tr-q" onSubmit={e => { e.preventDefault(); findConcepts(); }}>
              <input aria-label="Search yoga concepts" placeholder="e.g. spanda, heart, vibration…" value={cq} onChange={e => setCq(e.target.value)} />
              <button type="submit" className="chip">Search</button></form>
            {concepts && (concepts.length ? (
              <div className="row">{concepts.map(c => <button key={c.concept} type="button" className={`chip${concept === c.concept ? ' on' : ''}`} aria-pressed={concept === c.concept} onClick={() => pick(c.concept)}>
                {c.mentioned ? `Passages mentioning “${c.concept}”` : <>{c.concept}{c.devanagari && <span className="tr-dev"> · {c.devanagari}</span>}{c.rendering && <i> · {c.rendering}</i>}</>} <small>· {c.passages}</small></button>)}
                <button type="button" className="chip" onClick={() => findConcepts(true)}>Show me others</button></div>
            ) : <span className="hint">{seenC.length ? 'No more concepts for that search. Try other words.' : 'No concepts match. Try other words.'}</span>)}
          </div>)}

        {(!conceptFirst || concept) && (
          <div className="grp"><span className="cap">{conceptFirst ? `2 · Search the translations${concept ? ` on ${concept}` : ''}` : 'Search the translations'}</span>
            <form className="tr-q" onSubmit={e => { e.preventDefault(); findPassages(); }}>
              <input aria-label="Search the translations" placeholder={conceptFirst ? 'Optional: narrow by a word, text or verse' : 'A word, Sanskrit term, text or verse number'} value={pq} onChange={e => setPq(e.target.value)} />
              <button type="submit" className="chip">Search</button></form>
            {passages && (passages.length ? (
              <ul className="tr-list">{passages.map(p => { const on = chosen.some(x => x.id === p.id); return (
                <li key={p.id} className={on ? 'on' : ''}>
                  <span className="src">{credit(p)}{p.translator ? ` · tr. ${p.translator}` : ''}</span>
                  {p.devanagari && <span className="dev" lang="sa">{p.devanagari}</span>}
                  {p.iast && <span className="iast" lang="sa-Latn">{p.iast}</span>}
                  <span className="en">{p.translation}</span>
                  <button type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} disabled={!on && chosen.length >= MAX_PASSAGES} onClick={() => toggle(p)}>{on ? 'Chosen' : 'Choose'}</button>
                </li>); })}</ul>
            ) : <span className="hint">{seenP.length ? 'No more passages for that search.' : 'No passages match. Try other words.'}</span>)}
            {passages?.length > 0 && <div className="row"><button type="button" className="chip" onClick={() => findPassages(true)}>More passages</button></div>}
          </div>)}

        {chosen.length > 0 && (<>
          <div className="grp car">
            <span className="cap">Chosen ({chosen.length} of {MAX_PASSAGES}) · words locked to the translation</span>
            <ol className="tr-chosen">{chosen.map(p => <li key={p.id}><span>{credit(p)}</span><button type="button" className="chip" onClick={() => toggle(p)}>Remove</button></li>)}</ol>
            <label className="cap" htmlFor="tr-title">Cover title</label><input id="tr-title" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder={concept || chosen[0].work} />
            <label className="cap" htmlFor="tr-sub">Cover line (optional)</label><input id="tr-sub" value={subtitle} onChange={e => setSubtitle(e.target.value)} maxLength={140} placeholder={chosen.length === 1 ? credit(chosen[0]) : ''} />
            <label className="cap" htmlFor="tr-cta">Closing line</label><input id="tr-cta" value={cta} onChange={e => setCta(e.target.value)} maxLength={200} placeholder="Study the texts with us: link in our bio." />
          </div>
          <div className="grp"><span className="cap">Colourway · {cw}</span>
            <div className="row sw">{t.colourways.map(c => <button key={c[0]} type="button" className={c[0] === cw ? 'on' : ''} style={{ background: c[1] }} aria-label={c[0]} aria-pressed={c[0] === cw} onClick={() => setCw(c[0])} />)}</div></div>
          <p className="hint" role="status">{state === 'loading' || !previews.length ? 'Drawing the slides…' : `The preview on the left shows all ${previews.length} slides as they’ll be posted.`}</p>
        </>)}
        {err && <p className="hint err" role="alert">{err}</p>}
        <div className="row acts">
          <button type="button" className="chip primary" disabled={!ready || state !== 'idle'} onClick={use}>{state === 'busy' ? 'Saving…' : ready ? `Use these ${previews.length || chosen.length * 2 + 2} slides` : 'Choose a passage'}</button>
        </div>
      </>}
    </div>
  );
}
