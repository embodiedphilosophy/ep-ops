'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ImagePicker, driveUpload, day } from '../content/SocialEngine';
import Cropper, { shrink, SHAPES } from '../content/Cropper';
import { typesWith, GENERAL_TYPES } from '@/lib/ops/feedplan';
import { BIO_ADDRESS } from '@/lib/ops/linkinbio';
import { useStills, bestStill } from './stills';
import PassagePicker from './PassagePicker';

// The painted feed's guided pop-up (Dec 16 2026). Each grid day has a type (lib/ops/feedplan.js); this makes that one type of post,
// asking for one thing at a time: the term, the painting, a line… with the real card drawn beside it as it fills in, then the caption,
// then when it goes out. The words keep their sources (Sanskrit library, translations, Quote Library, Master Schedule); only names,
// a book's title and author and two short lines are typed. Directors can still open the full post form from the foot of the pop-up.
const FOCUS = [['50% 18%', 'Top'], ['50% 42%', 'Middle'], ['50% 75%', 'Bottom']];
const words = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const sentences = s => String(s || '').split(/(?<=[.;!?])\s+/).map(x => x.trim()).filter(x => x.length > 12);
const json = async (url, init) => { const r = await fetch(url, init).catch(() => null); return r?.ok ? r.json().catch(() => ({})) : { error: (await r?.json().catch(() => ({})))?.error || 'Couldn’t load that' }; };

// ---------- the steps, one question each ----------
// keep: for a closing painting that can be left empty, what the slide shows then (the step can be passed without choosing)
function PaintingStep({ f, set, k = 'art', thumb = 'artThumb', note, keep }) {
  // Or upload one: it is saved to Drive and added to the Image Library (marked OK to reuse, no words on it), then chosen here
  const [up, setUp] = useState(''), [busy, setBusy] = useState(false);
  const upload = async file => {
    if (!file) return;
    setBusy(true); setUp('');
    try {
      const sh = await shrink(file);
      const r = await fetch('/api/ops/social/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'upload', name: file.name, data: sh.data }) }).catch(() => null);
      const j = await r?.json().catch(() => ({})) || {};
      if (!r?.ok) throw new Error(j.error || 'Couldn’t save the picture. Try again.');
      // The thumbnail is a short link to the saved picture, never the picture itself (that would be saved into the post or example)
      const driveId = (String(j.image_url || '').match(/\/d\/([\w-]{20,})/) || [])[1];
      set({ [k]: j.image_id, [thumb]: driveId ? `/api/ops/social/thumb?id=${driveId}` : '' });
      setUp(`Uploaded and added to the Image Library as ${j.image_id}.`);
    } catch (e) { setUp(e.message); } finally { setBusy(false); }
  };
  return (<>
    {note && <p className="pm-note">{note}</p>}
    <div className="pm-upload"><label className={`soc-btn small${busy ? ' busy' : ''}`}><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />{busy ? 'Uploading…' : 'Upload a picture'}</label>
      <span className="sub">Artwork we may use, with no words on it. Or choose one from the Library below.</span></div>
    {up && <p className="pm-note" role="status">{up}</p>}
    {f[k] && <div className="pm-chosen"><img src={f[thumb]} alt="" referrerPolicy="no-referrer" /><span>Chosen. Pick another below to change it.</span>
      {keep && <button type="button" className="pm-linkbtn" onClick={() => set({ [k]: '', [thumb]: '' })}>Keep {keep} instead</button>}</div>}
    {keep && !f[k] && <p className="pm-note">Keeping {keep}, as in the preview. Press Next to keep it, or choose another painting below.</p>}
    {k === 'art' && f.art && <div className="pm-row" role="group" aria-label="Which part of the painting to show"><span className="cap">Show the</span>{FOCUS.map(([v, l]) => <button key={v} type="button" className={`chip${(f.pos || '50% 42%') === v ? ' on' : ''}`} aria-pressed={(f.pos || '50% 42%') === v} onClick={() => set({ pos: v })}>{l}</button>)}</div>}
    <ImagePicker onPick={(id, t) => set({ [k]: id, [thumb]: t })} />
  </>);
}

function TermStep({ f, set, date }) {
  const [q, setQ] = useState(''), [list, setList] = useState(null);
  useEffect(() => { const tm = setTimeout(() => json(`/api/ops/social?${new URLSearchParams({ concepts: '1', q, ...(date && { week: date }) })}`).then(j => setList(j.concepts || [])), 200); return () => clearTimeout(tm); }, [q]);
  return (<>
    <input className="pm-search" placeholder="Search the Sanskrit library: spanda, heart, vibration…" value={q} onChange={e => setQ(e.target.value)} autoFocus aria-label="Search the Sanskrit library" />
    <ul className="pm-list">{(list || []).slice(0, 24).map(c => (
      <li key={c.id}><button type="button" className={f.concept_id === c.id ? 'on' : ''} aria-pressed={f.concept_id === c.id} onClick={() => set({ concept_id: c.id, conceptLine: `${c.iast} · ${c.rendering}`, _caption: f._captionTouched ? f._caption : c.text })}>
        <b lang="sa">{c.devanagari}</b><span><i>{c.iast}</i> · {c.rendering}</span></button></li>))}
      {list && !list.length && <li className="pm-empty">Nothing in the library matches.</li>}</ul>
  </>);
}

// The words of a teaching post, chosen in the passage picker (./PassagePicker.js): the step shows what was chosen and opens the picker,
// straight away the first time. mode 'verse' (Stotra) offers verses with Sanskrit; 'any' (Upadeśa) offers every source.
const credited = p => [p.work, p.ref].filter(Boolean).join(' ');
function ChooseStep({ f, set, mode, type }) {
  const chosen = mode === 'verse' ? (f.verse_id && f.verse) : (f.passage_id && f.passage);
  const [open, setOpen] = useState(!chosen);
  const pick = i => {
    setOpen(false);
    if (mode === 'verse') set({ src: i.src, group: i.group, verse_id: i.id, verse: { hymn: i.work, hymnEn: i.hymnEn || i.label || '', ref: i.src === 'song' ? i.verseRef : i.ref, iast: i.iast, translation: i.text, devanagari: i.devanagari, checked: i.checked, src: i.src },
      ...(!f._link && i.src === 'song' && { _link: 'https://press.embodiedphilosophy.com/products/song-of-sadhana' }) });
    else set({ src: i.src, group: i.group, passage_id: i.id, line: '', passage: { work: i.work, ref: i.ref, translation: i.text, iast: i.iast, devanagari: i.devanagari, needsCheck: i.needsCheck, checked: i.checked, kind: i.kind, credit: i.credit },
      ...(!f._captionTouched && { _caption: `${i.text}\n\n— ${i.kind === 'quote' || i.kind === 'sentence' ? i.credit.replace(/ · Embodied Philosophy$/, '') : credited(i)}` }) });
  };
  const v = chosen || {};
  return (<>
    {chosen ? (<div className="pm-passage">
      <span className="pp-ref">{mode === 'verse' ? `${v.hymn} · ${f.src === 'song' ? `verse ${v.ref}` : v.ref}` : credited(v) || v.credit}</span>
      {v.iast && <i className="pp-iast">{v.iast.split('\n')[0]}</i>}
      <span className="pp-text">{v.translation}</span>
    </div>) : <p className="pm-note">Nothing chosen yet.</p>}
    <div className="pm-upload"><button type="button" className="soc-btn small primary" onClick={() => setOpen(true)}>{chosen ? 'Choose a different one' : 'Open the library'}</button>
      <span className="sub">{mode === 'verse' ? 'Song of Sādhana and the Sādhaka’s Sourcebook, by hymn and text.' : 'EP articles, the translations, Song of Sādhana and the Sādhaka’s Sourcebook.'}</span></div>
    {open && <PassagePicker mode={mode} type={type} value={chosen ? { src: f.src || (mode === 'verse' ? 'song' : 'translations'), group: f.group, id: mode === 'verse' ? f.verse_id : f.passage_id } : null} onPick={pick} onClose={() => setOpen(false)} />}
  </>);
}

function LineStep({ f, set }) {
  const opts = sentences(f.passage?.translation);
  return (<>
    <p className="pm-note">The cover carries one line, copied exactly from the translation. Pick the one that stops a scroll.</p>
    <ul className="pm-list">{opts.map(s => <li key={s}><button type="button" className={f.line === s ? 'on' : ''} aria-pressed={f.line === s} onClick={() => set({ line: s.slice(0, 160) })}>“{s}”</button></li>)}</ul>
  </>);
}

// The check: the converted Devanāgarī beside the book's IAST and translation. A director corrects it if needed and confirms, or sets
// the verse aside when the book was misread (the wrong translation paired with it, say). Everyone else sees whether it has been checked.
function CheckStep({ f, set, director }) {
  const k = f.verse_id ? 'verse' : 'passage', v = f[k] || {}, id = f.verse_id || f.passage_id;
  const [deva, setDeva] = useState(v.devanagari || ''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  useEffect(() => { setDeva(v.devanagari || ''); }, [id]);
  const send = async status => {
    setBusy(true); setMsg('');
    const r = await json('/api/ops/social/stotra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status, devanagari: deva }) });
    setBusy(false);
    if (r.error) { setMsg(r.error); return; }
    if (status === 'set aside') { set({ [`${k}_id`]: '', [k]: null }); setMsg('Set aside. Go back and choose another verse.'); return; }
    set({ [k]: { ...v, devanagari: r.verse.devanagari, checked: r.verse.checked } });
    setMsg(status === 'checked' ? 'Checked. It can be posted now.' : 'Marked as not checked.');
  };
  if (!id) return <p className="pm-note">{msg || 'Choose a verse first.'}</p>;
  return (<>
    <p className="pm-note">{v.checked ? 'A director has checked this verse.' : 'The book prints this verse in IAST only, so its Devanāgarī was converted letter by letter. A director checks it before it can be posted.'}</p>
    <div className="pm-field"><span className="cap">IAST, as printed in {f.src === 'sourcebook' ? 'the Sourcebook' : 'the book'}</span><p className="pm-verse">{v.iast}</p></div>
    <div className="pm-field"><span className="cap">Translation, as printed in the book</span><p className="pm-verse">{v.translation}</p></div>
    {director ? (<>
      <label className="pm-field"><span className="cap">Devanāgarī</span>
        <textarea rows={5} lang="sa" value={deva} onChange={e => setDeva(e.target.value)} />
        <span className="sub">Correct any letter that’s wrong, then confirm. If the translation doesn’t belong to this verse, set it aside.</span></label>
      <div className="pm-upload">
        <button type="button" className="soc-btn small primary" disabled={busy || !deva.trim()} onClick={() => send('checked')}>{v.checked ? 'Save the correction' : 'This verse is right'}</button>
        <button type="button" className="soc-btn small" disabled={busy} onClick={() => send('set aside')}>Set this verse aside</button>
        {v.checked && <button type="button" className="soc-btn small" disabled={busy} onClick={() => send('unchecked')}>Mark as not checked</button>}
      </div></>)
      : <div className="pm-field"><span className="cap">Devanāgarī</span><p className="pm-verse" lang="sa">{v.devanagari}</p></div>}
    {msg && <p className="pm-note" role="status">{msg}</p>}
  </>);
}

function CourseStep({ f, set }) {
  const [list, setList] = useState(null);
  useEffect(() => { json('/api/ops/social/render?what=events').then(j => setList(j.events || [])); }, []);
  return (
    <ul className="pm-list tall">{(list || []).map(e => (
      <li key={e.id}><button type="button" disabled={e.missing.length > 0} className={f.event_id === e.id ? 'on' : ''} aria-pressed={f.event_id === e.id} onClick={() => set({ event_id: e.id, eventTitle: e.title, eventFacts: e.facts })}>
        <b>{e.title}</b><span>{day(e.date)}{e.last_date ? ` – ${day(e.last_date)}` : ''}{e.sessions > 1 ? ` · ${e.sessions} sessions` : ''}{e.missing.length ? ` · the Calendar is missing ${e.missing.join(', ')}` : ''}</span></button></li>))}
      {!list && <li className="pm-empty">Loading the Calendar…</li>}
      {list && !list.length && <li className="pm-empty">Nothing on the Calendar in the next four months.</li>}</ul>);
}

// A course post's colours: each part takes one of the feed's four grounds
const COURSE_PARTS = [['band', 'The cover band and the last slide', 'Pine', 0], ['whatGround', 'The “What it is” slide', 'Ivory', 1], ['withGround', 'The “With” slide', 'Terra', 2]];
function CourseColoursStep({ f, set, show }) {
  return (<>{COURSE_PARTS.map(([k, label, def, n]) => (
    <div key={k} className="pm-field"><span className="cap">{label}</span>
      <div className="pm-row" role="group" aria-label={label}>{FLAT_GROUNDS.map(([c, hex]) => (
        <button key={c} type="button" className={`chip pm-swatch${(f[k] || def) === c ? ' on' : ''}`} aria-pressed={(f[k] || def) === c} onClick={() => { set({ [k]: c }); show?.(n); }}>
          <i style={{ background: hex }} aria-hidden="true" />{c}</button>))}</div></div>))}
    <span className="sub">The preview turns to the slide you are colouring.</span></>);
}

// A course post's words: each starts as the Calendar has it; anything typed here is for this post only (the Calendar stays as it is)
const COURSE_WORDS = [['label', 'Above the title (cover)', 48, () => 'New course · the month', 0], ['t_title', 'Title (cover)', 90, x => x.title, 0],
  ['t_whatHead', 'Heading (“What it is” slide)', 30, () => 'What it is', 1], ['t_when', 'When (“What it is” slide)', 90, x => x.when, 1],
  ['t_withHead', 'Heading (“With” slide)', 30, () => 'With', 2], ['t_price', 'Price (“With” slide)', 60, x => x.price, 2],
  ['t_end', 'Last slide, large', 60, x => x.price || 'Join us', 3], ['t_endStep', 'Last slide, small', 30, () => 'Link in bio', 3]];
function CourseWordsStep({ f, set, show }) {
  const [facts, setFacts] = useState(f.eventFacts || null);
  useEffect(() => { if (!facts && f.event_id) json('/api/ops/social/render?what=events').then(j => setFacts((j.events || []).find(e => e.id === f.event_id)?.facts || {})); }, [f.event_id]);
  return (<>{COURSE_WORDS.map(([k, label, max, def, n]) => {
    const d = def(facts || {}) || '', v = f[k] ?? '';
    const teachers = k === 't_price' && <TeachersField key="teachers" f={f} set={set} show={show} calendar={facts?.teacher || ''} />;
    return [teachers, (<label key={k} className="pm-field"><span className="cap">{label}</span>
      <input value={v} maxLength={max} placeholder={d} onFocus={() => show?.(n)} onChange={e => set({ [k]: e.target.value || undefined })} />
      {v ? <span className="sub"><button type="button" className="pm-linkbtn" onClick={() => set({ [k]: undefined })}>Back to {d ? `“${d}”` : 'the Calendar'}</button></span> : null}</label>)];
  })}
    <span className="sub">Empty boxes use what the Calendar says. What you type changes this post only.</span></>);
}

// The “With” slide's teachers: one box each, as many as the course has. Starts from the Calendar's; typed, they are this post's.
const splitNames = v => String(v || '').split(/\s*(?:\n|;|,| · )\s*/).map(x => x.trim()).filter(Boolean);
function TeachersField({ f, set, show, calendar }) {
  const typed = f.t_teachers != null || f.t_teacher != null;
  const [list, setList] = useState(() => (typed ? String(f.t_teachers ?? f.t_teacher).split('\n') : splitNames(calendar)));
  useEffect(() => { if (!typed) setList(splitNames(calendar)); }, [calendar]);
  const save = next => { setList(next); set({ t_teachers: next.map(x => x.trim()).filter(Boolean).join('\n') || undefined, t_teacher: undefined }); show?.(2); };
  const rows = list.length ? list : [''];
  return (<fieldset className="pm-field pm-teachers"><legend className="cap">Teachers (“With” slide)</legend>
    {rows.map((n, i) => (<div key={i} className="pm-row">
      <input value={n} maxLength={60} aria-label={`Teacher ${i + 1}`} placeholder={i === 0 ? 'A teacher’s name' : 'Another teacher'} onFocus={() => show?.(2)} onChange={e => save(rows.map((x, j) => (j === i ? e.target.value : x)))} />
      {rows.length > 1 && <button type="button" className="chip" aria-label={`Remove ${n || `teacher ${i + 1}`}`} onClick={() => save(rows.filter((_, j) => j !== i))}>Remove</button>}</div>))}
    <div className="pm-row">{rows.length < 12 && <button type="button" className="chip" onClick={() => save([...rows, ''])}>+ Add a teacher</button>}
      {typed && <button type="button" className="pm-linkbtn" onClick={() => { set({ t_teachers: undefined, t_teacher: undefined }); setList(splitNames(calendar)); }}>Back to {calendar ? `the Calendar’s (${calendar})` : 'the Calendar'}</button>}</div>
    <span className="sub">{calendar ? 'Starts with the teachers on the Calendar.' : 'The Calendar names no teachers for this course: add them here.'} Up to twelve; with several, the slide lists them.</span></fieldset>);
}

// The video: a clip from the library (Reel clips from Videos arrive there with a caption in the teacher's words) or a new upload
function VideoStep({ f, set }) {
  const [pct, setPct] = useState(null), [msg, setMsg] = useState(''), [list, setList] = useState(null);
  useEffect(() => { json('/api/ops/social?view=videos').then(j => setList((j.rows || []).map(r => r.values).filter(v => v.drive_file_id && String(v.retired).toUpperCase() !== 'TRUE'))); }, []);
  const pick = async file => {
    if (!file) return; setMsg(''); setPct(0);
    try { const r = await driveUpload(file, 'reel', setPct); set({ video: { id: r.id, image_id: r.image_id || '', name: file.name }, _still: '', _stillAt: null }); setMsg(r.warn.join(' ')); }
    catch (e) { setMsg(e.message); } finally { setPct(null); }
  };
  // Choosing a clip brings its drafted caption, unless a caption has already been written
  const choose = v => set({ video: { id: v.drive_file_id, image_id: '', name: v.title || v.file_name }, ...(f.video?.id !== v.drive_file_id && { _still: '', _stillAt: null }), ...(v.caption && !f._captionTouched && { _caption: v.caption }) });
  const clips = (list || []).filter(v => v.source === 'Reel clip'), others = (list || []).filter(v => v.source !== 'Reel clip');
  const row = v => (
    <li key={v.drive_file_id}><button type="button" className={f.video?.id === v.drive_file_id ? 'on' : ''} aria-pressed={f.video?.id === v.drive_file_id} onClick={() => choose(v)}>
      <span className="pm-vthumb">{v.picture ? <img src={v.picture} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <i>▶</i>}</span>
      <span><b>{v.title || v.file_name}</b>
        {v.caption && <span className="pm-vquote">{String(v.caption).split('\n')[0].slice(0, 110)}{String(v.caption).split('\n')[0].length > 110 ? '…' : ''}</span>}
        <span className="cap">{[v.teacher, v.duration && `${Math.round(v.duration)} sec`, String(v.created_at || '').slice(0, 10)].filter(Boolean).join(' · ')}</span></span>
    </button></li>);
  return (<>
    {f.video && <p className="pm-chosen">The video “{f.video.name}” is in Drive.</p>}
    {list === null ? <p className="pm-note" role="status">Loading the clip library…</p> : list.length > 0 && <>
      <p className="pm-note">From the library{clips.length ? ': Reel clips from Videos come with a caption in the teacher’s words' : ''}</p>
      <ul className="pm-list pm-videos">{clips.slice(0, 24).map(row)}{others.slice(0, 12).map(row)}</ul>
    </>}
    <label className="pm-drop"><input type="file" accept="video/mp4,video/quicktime" onChange={e => pick(e.target.files?.[0])} />{pct != null ? `Uploading… ${pct}%` : f.video ? 'Or upload a different video' : 'Or upload a video (MP4, vertical 9:16, up to 90 seconds)'}</label>
    {msg && <p className="pm-note warn" role="status">{msg}</p>}
  </>);
}

// A Reel's cover: a still from its own video (drawn in the browser from the clip, the clearest one chosen to start with), or a painting
const at = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function ReelCoverStep({ f, set, stills }) {
  const { stills: list = [], busy, error, more } = stills || {};
  const painting = ch => set({ ...ch, ...(ch.art && { _still: '', _stillAt: null }) });
  if (!f.video?.id) return <PaintingStep f={f} set={set} />;
  return (<>
    <p className="pm-note">A still from the clip makes the clearest cover: the teacher, mid-thought. Pick one, or use a painting instead.</p>
    <div className="pm-stills" role="group" aria-label="Stills from the video">
      {list.map(s => <button key={s.t} type="button" className={f._still === s.url ? 'on' : ''} aria-pressed={f._still === s.url} onClick={() => set({ _still: s.url, _stillAt: s.t, art: '', artThumb: '' })}>
        <img src={s.url} alt={`Still at ${at(s.t)}`} /><span>{at(s.t)}</span></button>)}
      {busy && Array.from({ length: list.length ? 3 : 6 }, (_, i) => <span key={`w${i}`} className="pm-still-wait" aria-hidden="true" />)}
    </div>
    {busy ? <p className="pm-note" role="status">Finding stills in the video…</p>
      : error ? <p className="pm-note warn" role="status">{error}</p>
      : list.length > 0 && <div className="pm-row"><button type="button" className="soc-btn small" onClick={more}>Show more stills</button><span className="cap">From other moments in the clip</span></div>}
    <details className="pm-or" open={!!f.art}>
      <summary>Or use a painting</summary>
      <PaintingStep f={f} set={painting} />
    </details>
  </>);
}

// The cover words: typed, or picked from suggestions drawn from the clip's description (the teacher's words)
function CoverWordsStep({ f, set }) {
  const [opts, setOpts] = useState(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const source = String(f._caption || '').trim(), v = f.title || '';
  const load = async (avoid = []) => {
    setBusy(true); setMsg('');
    const j = await json('/api/ops/social/coverwords', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ caption: source, title: f.video?.name || '', avoid }) });
    setBusy(false);
    if (j.error) { setMsg(j.error); return; }
    const got = j.options || [];
    setOpts(o => avoid.length ? [...(o || []), ...got.filter(x => !(o || []).includes(x))] : got);
    if (avoid.length && !got.length) setMsg('No new ideas from the description. Type your own above.');
  };
  useEffect(() => { if (source) load(); else setOpts([]); }, []);
  return (<>
    <label className="pm-field"><span className="cap">Cover words</span>
      <input value={v} maxLength={40} placeholder="e.g. The branching heart" onChange={e => set({ title: e.target.value })} autoFocus />
      <span className="sub">Three words, four at most · {v.length} of 40{words(v) > 4 ? <b className="pm-warn"> That’s more than four words</b> : null}</span></label>
    <div className="pm-sugg">
      <span className="cap">{source ? 'Suggested from the description' : 'Suggestions come from the clip’s description. This video has none yet, so type your own.'}</span>
      {source && <div className="pm-row" role="group" aria-label="Suggested cover words">
        {(opts || []).map(o => <button key={o} type="button" className={`chip${v === o ? ' on' : ''}`} aria-pressed={v === o} onClick={() => set({ title: o })}>{o}</button>)}
        {opts === null || busy ? <span className="cap" role="status">Finding words…</span>
          : <button type="button" className="pm-linkbtn" onClick={() => load(opts)}>More suggestions</button>}
      </div>}
      {source && opts && !opts.length && !busy && <span className="cap">Nothing short enough in the description. Type your own above.</span>}
      {msg && <span className="cap" role="status">{msg}</span>}
    </div>
  </>);
}

const text = (k, label, { max, rows, placeholder, help } = {}) => function TextStep({ f, set }) {
  const v = f[k] || '', Tag = rows ? 'textarea' : 'input';
  return (<label className="pm-field"><span className="cap">{label}</span>
    <Tag value={v} rows={rows} maxLength={max} placeholder={placeholder} onChange={e => set({ [k]: e.target.value })} autoFocus />
    <span className="sub">{help ? `${help} · ` : ''}{max ? `${v.length} of ${max}` : ''}</span></label>);
};

function NameStep({ f, set }) {
  return (<>
    <label className="pm-field"><span className="cap">The sage’s name</span><input value={f.name || ''} maxLength={40} onChange={e => set({ name: e.target.value })} autoFocus placeholder="As we spell it, with diacritics" /></label>
    <label className="pm-field"><span className="cap">A few words beneath it (optional)</span><input value={f.epithet || ''} maxLength={50} onChange={e => set({ epithet: e.target.value })} placeholder="e.g. the sage-king of Videha" /></label>
  </>);
}

function BookStep({ f, set }) {
  return (<>
    <label className="pm-field"><span className="cap">The book’s title</span><input value={f.book || ''} maxLength={80} onChange={e => set({ book: e.target.value })} autoFocus /></label>
    <label className="pm-field"><span className="cap">Its author</span><input value={f.author || ''} maxLength={60} onChange={e => set({ author: e.target.value })} /></label>
  </>);
}

function LayoutStep({ f, set, archOk }) {
  return (<div className="pm-choices">
    <button type="button" className={f.layout !== 'arch' ? 'on' : ''} aria-pressed={f.layout !== 'arch'} onClick={() => set({ layout: 'plate' })}><b>Name plate</b><span>The painting full-bleed, with the mount and a small ivory plate.</span></button>
    <button type="button" className={f.layout === 'arch' ? 'on' : ''} aria-pressed={f.layout === 'arch'} disabled={!archOk} onClick={() => set({ layout: 'arch' })}><b>In the arch, on Terra</b><span>{archOk ? 'The portrait in the arch with the name beneath.' : 'Not this day: a neighbouring post in the grid already carries words.'}</span></button>
  </div>);
}

// Upadeśa's cover (Dec 17 2026): the painting in the arch, the painting full-bleed with the line on a panel, or a flat colour and only the words
const STYLES = [['arch', 'In the arch', 'The painting in the arch, the line beneath it on ivory.'], ['painting', 'The painting', 'The painting full-bleed with its mount, the line on an ivory panel.'],
  ['flat', 'Flat colour', 'No painting: the line on a plain ground.']];
const FLAT_GROUNDS = [['Pine', '#20302A'], ['Terra', '#A5432A'], ['Ivory', '#FAF5EB'], ['Sand', '#EADDC6']];
function StyleStep({ f, set }) {
  const st = f.style || 'arch';
  return (<>
    <div className="pm-choices">{STYLES.map(([k, l, d]) => (
      <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => set({ style: k })}><b>{l}</b><span>{d}</span></button>))}</div>
    {st === 'flat' && <div className="pm-field"><span className="cap">The colour</span>
      <div className="pm-row" role="group" aria-label="The colour">{FLAT_GROUNDS.map(([c, hex]) => (
        <button key={c} type="button" className={`chip pm-swatch${(f.ground || 'Pine') === c ? ' on' : ''}`} aria-pressed={(f.ground || 'Pine') === c} onClick={() => set({ ground: c })}>
          <i style={{ background: hex }} aria-hidden="true" />{c}</button>))}</div></div>}
  </>);
}

function GroundStep({ f, set }) {
  return (<div className="pm-choices">{[['Pine', 'Deep green ground, ivory words.'], ['Ivory', 'Pale ground, ink words.']].map(([c, l]) => (
    <button key={c} type="button" className={(f.ground || 'Pine') === c ? 'on' : ''} aria-pressed={(f.ground || 'Pine') === c} onClick={() => set({ ground: c })}><b>{c}</b><span>{l}</span></button>))}</div>);
}

// The caption: written fresh, or started from words in the libraries (EP articles and quotes, the translations, Song of Sādhana, the
// Sourcebook), then edited freely. Words from a library go in with their source beneath them.
function CaptionStep({ f, set, credit }) {
  const v = f._caption || '', [open, setOpen] = useState(false);
  const pick = i => {
    setOpen(false);
    const src = i.kind === 'quote' || i.kind === 'sentence' ? String(i.credit || '').replace(/ · Embodied Philosophy$/, '') : credited(i) || i.credit || '';
    const words = `${i.text}${src ? `\n\n— ${src}` : ''}`;
    set({ _caption: v.trim() ? `${v.trim()}\n\n${words}` : words, _captionTouched: true });
  };
  return (<>
    <div className="pm-upload"><button type="button" className="soc-btn small" onClick={() => setOpen(true)}>{v.trim() ? 'Add words from the library' : 'Start from the library'}</button>
      <span className="sub">Or write it fresh below. Either way, it stays yours to edit.</span></div>
    <label className="pm-field"><span className="cap">Caption</span>
      <textarea rows={9} value={v} maxLength={2000} onChange={e => set({ _caption: e.target.value, _captionTouched: true })} autoFocus />
      <span className="sub">{v.length} of 2,000.{credit ? ' The painting’s credit line is added at the end for you.' : ''} Keep the long text here, not on the picture.</span></label>
    {open && <PassagePicker mode="any" onPick={pick} onClose={() => setOpen(false)} />}
  </>);
}

// The day and time. If the feed plan suggests a different type for that day, the post can go out beside the suggestion (which still
// needs making) or take its place (the suggestion is dismissed and the plan moves things round it).
const besideIt = (a, type, f) => !!a && a.type !== type && f._extra !== false;
function WhenStep({ f, set, advice, type }) {
  const a = /^\d{4}-\d{2}-\d{2}$/.test(f._date || '') ? advice?.(f._date) : null, other = a && a.type !== type;
  return (<>
    <div className="pm-when">
      <label className="pm-field"><span className="cap">Day</span><input type="date" value={f._date || ''} onChange={e => set({ _date: e.target.value })} /></label>
      <label className="pm-field"><span className="cap">Time (New York)</span><input type="time" value={f._time || '11:00'} onChange={e => set({ _time: e.target.value })} /></label>
    </div>
    {a && !other && <p className="pm-note">This is the day the feed plan set aside for a {a.name}. This post fills it.</p>}
    {other && <div className="pm-field"><span className="cap">The feed plan suggests a {a.name} ({a.plain}) for this day</span>
      <div className="pm-choices">
        <button type="button" className={besideIt(a, type, f) ? 'on' : ''} aria-pressed={besideIt(a, type, f)} onClick={() => set({ _extra: true })}><b>Post beside it</b><span>This post goes out as well. The {a.name} stays on the plan, still to make.</span></button>
        <button type="button" className={!besideIt(a, type, f) ? 'on' : ''} aria-pressed={!besideIt(a, type, f)} onClick={() => set({ _extra: false })}><b>Take its place</b><span>Dismiss the {a.name} for this day. The plan fits the rest of the mix around this post.</span></button>
      </div></div>}
  </>);
}

// The small label at the top of the card: its default words, which can be changed (an empty box keeps the default)
// A post type renamed on the Template View gives its cards its new name as their default label.
const LABELS = { stotra: f => (f.src === 'sourcebook' ? 'Stotra · The Sourcebook' : 'Stotra · Song of Sādhana'), sabda: () => 'Śabda · Yoga concept', rsi: f => (f.layout === 'arch' ? 'Ṛṣi · The sages' : 'Ṛṣi'), shelf: () => 'On the shelf', upadesa: () => 'Upadeśa · Teaching', course: () => '' };
const labelDefault = (type, f, renamed) => (renamed && type !== 'course' ? renamed : LABELS[type]?.(f) || '');
function LabelStep({ f, set, type, renamed }) {
  const def = labelDefault(type, f, renamed);
  return (<label className="pm-field"><span className="cap">The words at the top of the card</span>
    <input value={f.label ?? def} maxLength={48} placeholder={type === 'course' ? 'New course · the course’s month' : def} onChange={e => set({ label: e.target.value })} autoFocus />
    <span className="sub">{type === 'course' ? 'Leave it empty for “New course” and the month. ' : ''}Keep it short: a series name, a word or two. {f.label != null && f.label !== def && <button type="button" className="pm-linkbtn" onClick={() => set({ label: undefined })}>Back to “{def || 'New course · month'}”</button>}</span></label>);
}
const LABEL = ['The words on the card', LabelStep, () => true];

// The book post's slides after the cover. Each is a step of its own: the slide's name is only for the pop-up, never printed on the picture.
// [key, step title, what to write, most characters, smallest sensible length]
const SHELF_SLIDES = [
  ['questions', 'The questions', 'The two or three questions this book helps you think about. They open the carousel, so make them the hook.', 220, 15],
  ['about', 'About the book', 'Its title, author and year, what it draws on and what it covers. A few lines, not a summary.', 360, 30],
  ['idea', 'The key idea', 'The one idea at its centre, said plainly, and why it’s worth sitting with.', 340, 30],
  ['forwhom', 'Who it’s for', 'How demanding it is, how to read it, and who we’d recommend it to.', 300, 20],
];
const shelfSlide = ([k, , help, max]) => ({ f, set }) => {
  const v = f[k] || '';
  return (<label className="pm-field"><span className="cap">The words on this slide</span>
    <textarea rows={5} value={v} maxLength={max} onChange={e => set({ [k]: e.target.value })} autoFocus />
    <span className="sub">{help} {v.length} of {max}; shorter reads better on a slide.</span></label>);
};
const SHELF_STEPS = SHELF_SLIDES.map(s => [s[1], shelfSlide(s), f => String(f[s[0]] || '').trim().length >= s[4]]);
// The last slide: where to find the book. Starts from EP's standing words, which can be changed.
const FIND_DEFAULT = 'Find this book and other informative reads on our free Yoga Philosophy Reading List.';
function FindStep({ f, set }) {
  return (<>
    <label className="pm-field"><span className="cap">Where to find it</span>
      <textarea rows={3} value={f.find ?? FIND_DEFAULT} maxLength={160} onChange={e => set({ find: e.target.value })} autoFocus />
      {f.find != null && f.find !== FIND_DEFAULT && <span className="sub"><button type="button" className="pm-linkbtn" onClick={() => set({ find: undefined })}>Back to the standard words</button></span>}</label>
    <label className="pm-field"><span className="cap">The next step, beside it</span>
      <input value={f.endStep ?? 'Link in bio'} maxLength={20} onChange={e => set({ endStep: e.target.value })} /></label>
  </>);
}

// The book's own cover, uploaded (a photo or scan of the front, words and all). It is kept in the Image Library as a book cover,
// so it never turns up among the paintings.
const COVER_SHAPE = [['2:3', 2 / 3, 'Book cover (2:3)']];
function CoverStep({ f, set }) {
  // Choose a file → crop it to the book's shape (drag, zoom) → saved. The file stays here, so it can be cropped again.
  const [up, setUp] = useState(''), [busy, setBusy] = useState(false), [orig, setOrig] = useState(''), [cropping, setCropping] = useState(false);
  const choose = async file => {
    if (!file) return;
    setUp('');
    try { const sh = await shrink(file); setOrig(sh.preview); setCropping(true); } catch (e) { setUp(e.message); }
  };
  const save = async ({ data, small }) => {
    setCropping(false); setBusy(true); setUp('');
    try {
      const r = await fetch('/api/ops/social/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'cover', name: 'book-cover', data }) }).catch(() => null);
      const j = await r?.json().catch(() => ({})) || {};
      if (!r?.ok) throw new Error(j.error || 'Couldn’t save the cover. Try again.');
      const driveId = (String(j.image_url || '').match(/\/d\/([\w-]{20,})/) || [])[1];
      set({ cover: j.image_id, coverThumb: driveId ? `/api/ops/social/thumb?id=${driveId}` : '' });
      setUp(small ? 'The cover is saved, but it’s a small picture and may look soft. A larger image of the cover would print more crisply.' : 'The cover is saved.');
    } catch (e) { setUp(e.message); } finally { setBusy(false); }
  };
  if (cropping && orig) return (<>
    <p className="pm-note">Drag the cover so its edges sit on the frame; zoom in to trim any background or table around it.</p>
    <Cropper src={orig} shapes={COVER_SHAPE} onDone={save} onCancel={() => setCropping(false)} />
  </>);
  return (<>
    <div className="pm-upload"><label className={`soc-btn small${busy ? ' busy' : ''}`}><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e => { choose(e.target.files?.[0]); e.target.value = ''; }} />{busy ? 'Saving…' : f.cover ? 'Upload a different cover' : 'Upload the book cover'}</label>
      {orig && !busy && <button type="button" className="soc-btn small" onClick={() => setCropping(true)}>Crop it again</button>}
      <span className="sub">The front cover, straight on, as large as you have it (the publisher’s image is best). You crop it next. The title and author go under it on the card.</span></div>
    {up && <p className="pm-note" role="status">{up}</p>}
    {f.cover && <div className="pm-chosen"><img src={f.coverThumb} alt="" referrerPolicy="no-referrer" /><span>This cover goes on the first slide.</span></div>}
  </>);
}

// Where the picture leads from the link in bio page (the post's link). Empty: a course post opens its course's page, any other the post itself.
function LinkStep({ f, set, type }) {
  const v = f._link || '';
  return (<label className="pm-field"><span className="cap">Where it leads from the link in bio</span>
    <input type="url" inputMode="url" value={v} placeholder={type === 'course' ? 'Empty: the course’s registration page' : 'https://embodiedphilosophy.com/…'} onChange={e => set({ _link: e.target.value.trim() })} autoFocus />
    <span className="sub">This post’s picture appears again on {BIO_ADDRESS}; tapping it opens this link. {type === 'course' ? 'Leave it empty to send people to the course’s registration page.' : 'Leave it empty and it opens the post on Instagram.'}{v && !/^https:\/\/\S+$/.test(v) ? <b className="pm-warn"> Start the link with https://</b> : null}</span></label>);
}
const LINK = ['Where it leads', LinkStep, f => !f._link || /^https:\/\/\S+$/.test(f._link)];

// ---------- Create Post's general types ----------
// Image: a picture from the Library or an upload, cropped to the feed's shape. The crop is the post's picture (no designed card).
const FEED_SHAPES = SHAPES.filter(x => ['4:5', '1:1'].includes(x[0]));
const driveOf = u => (String(u || '').match(/\/d\/([\w-]{20,})/) || String(u || '').match(/[?&]id=([\w-]{20,})/) || [])[1] || '';
function PhotoStep({ f, set }) {
  const [src, setSrc] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const upload = async file => { if (!file) return; setMsg(''); try { const sh = await shrink(file); setSrc({ url: sh.preview, kind: 'upload', name: file.name }); } catch (e) { setMsg(e.message); } };
  const done = async ({ data, preview, shape, small }) => {
    setBusy(true); setMsg('');
    const j = await json('/api/ops/social/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: src.kind === 'upload' ? 'upload' : 'crop', name: src.kind === 'upload' ? src.name : `${src.id}-crop`, data }) });
    setBusy(false);
    if (j.error || !j.image_url) { setMsg(j.error || 'Couldn’t save the picture. Try again.'); return; }
    const id = driveOf(j.image_url);
    set({ photo_id: j.image_id || src.id || '', photo_url: j.image_url, photoShape: shape, photoThumb: id ? `/api/ops/social/thumb?id=${id}` : '', _photoPreview: preview });
    setSrc(null);
    setMsg(small ? 'Saved. It’s a small picture, so it may look soft on a phone.' : src.kind === 'upload' ? `Saved, and added to the Image Library as ${j.image_id}.` : 'Cropped and saved.');
  };
  if (src) return (<>
    <p className="pm-note">Drag the picture to choose what’s in the frame, and zoom to tighten it. 4:5 fills the most of a phone screen.</p>
    <Cropper src={src.url} shapes={FEED_SHAPES} onDone={done} onCancel={() => setSrc(null)} />
    {busy && <p className="pm-note" role="status">Saving the picture…</p>}
  </>);
  return (<>
    {f.photo_url && <div className="pm-chosen"><img src={f._photoPreview || f.photoThumb} alt="" referrerPolicy="no-referrer" /><span>This is the post’s picture{f.photoShape ? ` (${f.photoShape})` : ''}. Choose another below to change it.</span></div>}
    <div className="pm-upload"><label className="soc-btn small"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} />Upload your own</label>
      <span className="sub">A picture we may use. You crop it next.</span></div>
    {msg && <p className="pm-note" role="status">{msg}</p>}
    <p className="pm-note">Or search the Image Library:</p>
    <ImagePicker onPick={(id, thumb, driveId) => { setMsg(''); if (!driveId) { setMsg('That picture has no file in Drive, so it can’t be cropped. Choose another.'); return; } setSrc({ url: `/api/ops/social/image?id=${driveId}`, kind: 'library', id }); }} />
  </>);
}

// Quote: the words, chosen from the libraries or typed, with who said them
const QUOTE_MAX = 320;
function QuoteWordsStep({ f, set }) {
  const [open, setOpen] = useState(false), v = f.text || '';
  const pick = i => { setOpen(false); set({ text: i.text, by: i.kind === 'quote' || i.kind === 'sentence' ? String(i.credit || '').replace(/ · Embodied Philosophy$/, '') : credited(i) || i.credit || '' }); };
  return (<>
    <div className="pm-upload"><button type="button" className="soc-btn small primary" onClick={() => setOpen(true)}>Choose from the library</button>
      <span className="sub">EP articles and quotes, the translations, Song of Sādhana and the Sourcebook. Or type your own below.</span></div>
    <label className="pm-field"><span className="cap">The words</span>
      <textarea rows={5} value={v} onChange={e => set({ text: e.target.value })} autoFocus />
      <span className="sub">{v.length} of {QUOTE_MAX}{v.length > QUOTE_MAX ? <b className="pm-warn"> Too long for a card: shorten it, or use part of it.</b> : '. Short reads best; you can trim it once you see it on the picture.'}</span></label>
    <label className="pm-field"><span className="cap">Who said it (optional)</span><input value={f.by || ''} maxLength={80} onChange={e => set({ by: e.target.value })} placeholder="e.g. Abhinavagupta, Tantrāloka 1.1" /></label>
    {open && <PassagePicker mode="any" onPick={pick} onClose={() => setOpen(false)} />}
  </>);
}
const QUOTE_STYLES = [['panel', 'On the painting', 'The painting full-bleed with its mount, the words on an ivory panel.'], ['arch', 'In the arch', 'The painting in the arch, the words beneath it on ivory.'], ['flat', 'Flat colour', 'No painting: the words on a plain ground.']];
function QuoteLookStep({ f, set }) {
  const st = f.style || 'panel';
  return (<>
    <div className="pm-choices">{QUOTE_STYLES.map(([k, l, d]) => <button key={k} type="button" className={st === k ? 'on' : ''} aria-pressed={st === k} onClick={() => set({ style: k })}><b>{l}</b><span>{d}</span></button>)}</div>
    {st === 'flat' && <div className="pm-field"><span className="cap">The colour</span>
      <div className="pm-row" role="group" aria-label="The colour">{FLAT_GROUNDS.map(([c, hex]) => (
        <button key={c} type="button" className={`chip pm-swatch${(f.ground || 'Pine') === c ? ' on' : ''}`} aria-pressed={(f.ground || 'Pine') === c} onClick={() => set({ ground: c })}><i style={{ background: hex }} aria-hidden="true" />{c}</button>))}</div></div>}
  </>);
}
// Make it fit: edit the words while watching the card, size them, and move them
const SIZES = [[-2, 'Smallest'], [-1, 'Smaller'], [0, 'Standard'], [1, 'Larger'], [2, 'Largest']];
function QuoteFitStep({ f, set }) {
  const v = f.text || '', size = Number(f.size) || 0, bySize = Number(f.bySize) || 0, st = f.style || 'panel', place = f.place || (st === 'flat' ? 'middle' : 'bottom');
  return (<>
    <p className="pm-note">Edit the words here and watch the card. Press Enter for a line break where the line should turn.</p>
    <label className="pm-field"><span className="cap">The words on the card</span>
      <textarea rows={5} value={v} onChange={e => set({ text: e.target.value })} autoFocus />
      <span className="sub">{v.length} of {QUOTE_MAX}{v.length > QUOTE_MAX ? <b className="pm-warn"> Too long for a card</b> : ''}</span></label>
    <div className="pm-row" role="group" aria-label="Size of the words"><span className="cap">Size</span>
      <button type="button" className="chip" disabled={size <= -2} onClick={() => set({ size: size - 1 })} aria-label="Smaller words">A−</button>
      <b className="pm-size">{SIZES.find(x => x[0] === size)?.[1]}</b>
      <button type="button" className="chip" disabled={size >= 2} onClick={() => set({ size: size + 1 })} aria-label="Larger words">A+</button></div>
    {st !== 'arch' && <div className="pm-row" role="group" aria-label="Where the words sit"><span className="cap">Place</span>
      {[['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']].map(([k, l]) => <button key={k} type="button" className={`chip${place === k ? ' on' : ''}`} aria-pressed={place === k} onClick={() => set({ place: k })}>{l}</button>)}</div>}
    <label className="pm-check"><input type="checkbox" checked={f.marks !== false} onChange={e => set({ marks: e.target.checked })} /> Quotation marks around the words</label>
    <label className="pm-field"><span className="cap">Who said it (optional)</span><input value={f.by || ''} maxLength={80} onChange={e => set({ by: e.target.value })} /></label>
    {f.by && <div className="pm-row" role="group" aria-label="Size of who said it"><span className="cap">Its size</span>
      <button type="button" className="chip" disabled={bySize <= -2} onClick={() => set({ bySize: bySize - 1 })} aria-label="Smaller name">A−</button>
      <b className="pm-size">{SIZES.find(x => x[0] === bySize)?.[1]}</b>
      <button type="button" className="chip" disabled={bySize >= 2} onClick={() => set({ bySize: bySize + 1 })} aria-label="Larger name">A+</button></div>}
    <label className="pm-field"><span className="cap">Small words at the top (optional)</span><input value={f.label || ''} maxLength={48} onChange={e => set({ label: e.target.value })} placeholder="e.g. Upadeśa · Teaching" /></label>
  </>);
}

// Each type's steps: [title, Step, ready(f)]
const PAINTING = ['Choose the painting', PaintingStep, f => !!f.art];
const CAPTION = ['Write the caption', CaptionStep, f => !!String(f._caption || '').trim()];
const WHEN = ['When it goes out', WhenStep, f => /^\d{4}-\d{2}-\d{2}$/.test(f._date || '') && /^\d{2}:\d{2}$/.test(f._time || '')];
// Upadeśa from Song of Sādhana or the Sourcebook's verses: their Devanāgarī is checked first, as on a Stotra post (dropped for other passages)
const CHECK_PASSAGE = ['Check the verse', CheckStep, f => !f.passage?.needsCheck || !!f.passage?.checked];
// with a flat colour there is no painting to choose
const UPADESA_PAINTING = ['Choose the painting', PaintingStep, f => !!f.art];
const QUOTE_PAINTING = ['Choose the painting', PaintingStep, f => !!f.art];
const STEPS = {
  darsana: [PAINTING, CAPTION, LINK, WHEN],
  sabda: [['Choose the term', TermStep, f => !!f.concept_id], ['Choose the painting for the arch', PaintingStep, f => !!f.art], ['Choose the ground', GroundStep, () => true], LABEL, CAPTION, LINK, WHEN],
  reel: [['Add the video', VideoStep, f => !!f.video?.id], ['Choose the cover', ReelCoverStep, f => !!f.art || !!f._still], ['Name it in three words', CoverWordsStep, f => words(f.title) <= 4], CAPTION, LINK, WHEN],
  shelf: [['The book', BookStep, f => !!String(f.book || '').trim() && !!String(f.author || '').trim()], ['Upload the book cover', CoverStep, f => !!f.cover], ...SHELF_STEPS,
    ['Where to find it', FindStep, () => true], ['Choose the closing painting', props => <PaintingStep {...props} k="art2" thumb="art2Thumb" note="The last slide is this painting with the “where to find it” words over it." keep="the book’s cover" />, () => true], LABEL, CAPTION, LINK, WHEN],
  stotra: [['Choose the verse', props => <ChooseStep {...props} mode="verse" />, f => !!f.verse_id], ['Check the verse', CheckStep, f => !!f.verse?.checked], PAINTING,
    ['Choose the closing painting', props => <PaintingStep {...props} k="art2" thumb="art2Thumb" note="The last slide is this painting with the book’s name and “Learn more · link in bio”." keep="the cover’s painting" />, () => true], LABEL, CAPTION, LINK, WHEN],
  upadesa: [['Choose the passage', props => <ChooseStep {...props} mode="any" />, f => !!f.passage_id], CHECK_PASSAGE, ['Pick the cover line', LineStep, f => !!f.line], ['Choose the style', StyleStep, () => true], UPADESA_PAINTING, LABEL, CAPTION, LINK, WHEN],
  rsi: [PAINTING, ['Name the sage', NameStep, f => !!String(f.name || '').trim()], ['Choose the layout', LayoutStep, () => true], LABEL, CAPTION, LINK, WHEN],
  image: [['Choose the picture', PhotoStep, f => !!f.photo_url], CAPTION, LINK, WHEN],
  video: [['Add the video', VideoStep, f => !!f.video?.id], ['Choose the cover', ReelCoverStep, f => !!f.art || !!f._still], ['Cover words (optional)', CoverWordsStep, f => words(f.title) <= 4], CAPTION, LINK, WHEN],
  quote: [['Choose the words', QuoteWordsStep, f => !!String(f.text || '').trim() && String(f.text).length <= QUOTE_MAX], ['Choose the look', QuoteLookStep, () => true], QUOTE_PAINTING,
    ['Make it fit', QuoteFitStep, f => !!String(f.text || '').trim() && String(f.text).length <= QUOTE_MAX], CAPTION, LINK, WHEN],
  course: [['Choose the course', CourseStep, f => !!f.event_id, 0], ['Choose the painting', PaintingStep, f => !!f.art, 0], ['What it is, in one line', text('line', 'One line', { max: 110, placeholder: 'e.g. A New Year symposium on saṃyama' }), f => String(f.line || '').trim().length > 5, 1], ['Choose the colours', CourseColoursStep, () => true], ['The words on the card', CourseWordsStep, () => true], CAPTION, LINK, WHEN],
};
// A caption to start from, once the facts are in (never overwrites one the person has typed)
const startCaption = (type, f) => type === 'stotra' && f.verse ? (f.src === 'sourcebook' ? `${f.verse.iast}\n\n${f.verse.translation}\n\n— ${f.verse.hymn}, ${f.verse.ref}, from the Sādhaka’s Sourcebook, our study companion for Sādhana School.` : `${f.verse.iast}\n\n${f.verse.translation}\n\n— ${f.verse.hymn} ${f.verse.ref}, from Song of Sādhana, our book of chants and hymns. Learn more through the link in our bio.`)
  : type === 'shelf' && f.book ? `${f.book}${f.author ? `, by ${f.author}` : ''}.\n\n${f.questions || ''}`.trim()
  : type === 'quote' && f.text ? `${f.text}${f.by ? `\n\n— ${f.by}` : ''}`
  : type === 'rsi' && f.name ? `${f.name}${f.epithet ? `, ${f.epithet}` : ''}.` : type === 'course' && f.eventTitle ? `${f.eventTitle}. ${f.line || ''}\n\nDetails and registration at the link in our bio.`.trim() : '';

// The steps a type takes, by title (Create Post's example page lists them)
export const stepTitles = type => (STEPS[type] || []).filter(st => st !== CHECK_PASSAGE).map(st => st[0]);

// With `example` (the look's Post types), the same steps make that type's example post instead: no video, no day, and saving keeps
// the pictures and caption as the example (Rules tab) rather than scheduling a post.
export default function PostMaker({ type, date, row, post, seed = null, canPublish, director, archOk = true, onClose, onDone, onBack, advice, fullHref, example = null, names: given = {}, onRenamed }) {
  const [names, setNames] = useState(given), [renaming, setRenaming] = useState(null), [renameMsg, setRenameMsg] = useState('');
  const T = typesWith(names)[type] || GENERAL_TYPES[type];
  const reelish = type === 'reel' || type === 'video';
  const editing = !!post;
  const [f, setF] = useState(() => {
    if (example) return { ...(example.fields || {}), _caption: example.caption || '', _captionTouched: !!example.custom };
    let saved = {}; try { saved = JSON.parse(post?.template_fields || '{}'); } catch {}
    return { ...saved, ...(seed || {}), _date: post?.publish_date || date || '', _time: post?.publish_time_ET || '11:00', _caption: saved._caption ?? post?.caption ?? seed?._caption ?? '', _link: post?.link || '', ...(editing && { _captionTouched: true }) };
  });
  const [step, setStep] = useState(editing && !example ? Math.max(0, (STEPS[type] || []).indexOf(CAPTION)) : 0);
  const [img, setImg] = useState(''), [slide, setSlide] = useState(0), [slides, setSlides] = useState(1), [credit, setCredit] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = ch => setF(x => { const n = { ...x, ...ch }; if (!n._captionTouched && !('_caption' in ch)) { const c = startCaption(type, n); if (c) n._caption = c; } return n; });
  const steps = (STEPS[type] || []).filter(st => (!example || (st !== WHEN && st !== LINK && st[1] !== VideoStep)) && (st !== CHECK_PASSAGE || f.passage?.needsCheck) && (st !== UPADESA_PAINTING || f.style !== 'flat') && (st !== QUOTE_PAINTING || f.style !== 'flat'));
  const [title, Step, ready] = steps[step] || [];
  // A Reel's cover stills, drawn from its video as soon as there is one; the clearest becomes the cover until another is chosen
  const stills = useStills(reelish && !example ? f.video?.id : '');
  useEffect(() => {
    if (f.art || f._still || !stills.stills.length) return;
    const b = bestStill(stills.stills); if (b) setF(x => (x.art || x._still ? x : { ...x, _still: b.url, _stillAt: b.t }));
  }, [stills.stills]);
  const tpl = T?.template, size = reelish ? '9:16' : '4:5', colourway = type === 'sabda' ? (f.ground || 'Pine') : undefined;
  const renamed = names[type]?.name || '';
  const fields = useMemo(() => ({ ...(renamed && type !== 'course' && f.label == null && { label: renamed }),
    ...Object.fromEntries(Object.entries(f).filter(([k]) => !k.startsWith('_') && !/Thumb$|^conceptLine$|^passage$|^verse$|^quoteText$|^eventTitle$|^eventFacts$/.test(k))) }), [f, renamed]);
  // What is kept with a post or example: its answers and the short labels that show them again, never embedded picture data
  const keepable = obj => Object.fromEntries(Object.entries(obj).filter(([, v]) => !(typeof v === 'string' && (v.startsWith('data:') || v.length > 4000))));
  const key = JSON.stringify(fields), fieldsNow = fields;
  // The live preview: the real card, drawn on the server, redrawn a moment after each change
  const last = useRef('');
  useEffect(() => {
    if (!tpl) return undefined;
    const still = reelish && !f.art ? f._still || '' : '';
    const want = `${key}|${slide}|${colourway}|${still.length}:${still.slice(-40)}`, tm = setTimeout(async () => {
      last.current = want;
      const r = await fetch('/api/ops/social/render', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: tpl, colourway, size, fields, slide, ...(still && { still }) }) }).catch(() => null);
      if (last.current !== want) return;
      if (!r?.ok) { const j = await r?.json().catch(() => ({})); setErr(j?.error && !/Choose the term|Choose the passage|Choose the course/.test(j.error) ? j.error : ''); setImg(''); return; }
      setErr(''); setSlides(Number(r.headers.get('X-Slides')) || 1); setCredit(decodeURIComponent(r.headers.get('X-Credit') || ''));
      const url = URL.createObjectURL(await r.blob()); setImg(old => { if (old) URL.revokeObjectURL(old); return url; });
    }, 350);
    return () => clearTimeout(tm);
  }, [key, slide, colourway, f._still, f.art]);
  useEffect(() => { if (slide >= slides) setSlide(Math.max(0, slides - 1)); }, [slides]);
  // A step that is about one slide shows that slide (the fourth entry of a step: its slide number)
  useEffect(() => { const n = steps[step]?.[3]; if (typeof n === 'number') setSlide(n); }, [step, type]);
  useEffect(() => { const k = e => { if (e.key === 'Escape' && !busy) onClose(); }; document.addEventListener('keydown', k); return () => document.removeEventListener('keydown', k); }, [busy]);

  // Make the pictures (saved to Drive and the Image Library), then add or update the post
  const save = async () => {
    setBusy(true); setErr('');
    try {
      // A still chosen as a Reel's cover is saved to the Library now (hidden there: it belongs to this Reel), and becomes its art
      let fields = fieldsNow;
      if (reelish && !f.art && f._still) {
        const up = await json('/api/ops/social/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind: 'still', name: `reel-cover-${String(f.video?.name || 'still').slice(0, 40)}`, data: f._still.split(',')[1] }) });
        if (!up.image_id) throw new Error(up.error || 'Couldn’t save the cover still. Try again.');
        const driveId = (String(up.image_url || '').match(/\/d\/([\w-]{20,})/) || [])[1];
        const ch = { art: up.image_id, artThumb: driveId ? `/api/ops/social/thumb?id=${driveId}` : '', pos: '50% 50%', stillAt: f._stillAt ?? '' };
        setF(x => ({ ...x, ...ch, _still: '' }));
        fields = { ...fieldsNow, art: ch.art, pos: ch.pos, stillAt: ch.stillAt };
      }
      // An Image post's picture is the crop itself: nothing to draw
      let j = { exports: [{ image_id: f.photo_id || '', image_url: f.photo_url }], credit: '' };
      if (tpl) {
        const r = await fetch('/api/ops/social/render', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ template: tpl, colourway, size, fields, export: true }) }).catch(() => null);
        j = await r?.json().catch(() => ({})) || {};
        if (!r?.ok) throw new Error(j.error || 'The pictures couldn’t be made');
      }
      const ex = j.exports || [], caption = [String(f._caption || '').trim(), j.credit].filter(Boolean).join('\n\n');
      if (example) {
        const keep = Object.fromEntries(Object.entries(f).filter(([k]) => /Thumb$|^conceptLine$|^passage$|^verse$|^quoteText$|^eventTitle$|^eventFacts$/.test(k)));
        const res = await api({ view: 'plan', feedExample: { type, slides: ex.map(e => ({ drive_file_id: e.drive_file_id, image_url: e.image_url })), caption, fields: keepable({ ...fields, ...keep }) } });
        if (!res.ok) throw new Error(res.error || 'Couldn’t save the example');
        onDone(`The ${T.name} example is saved. Everyone sees it now.`, res.examples);
        return;
      }
      const media = reelish ? { media_kind: 'reel', platforms: 'IG Reel, Facebook', format: 'Reel', slides_json: JSON.stringify([{ kind: 'video', drive_file_id: f.video.id, ...(f.video.image_id && { image_id: f.video.image_id }) }]), image_id: ex[0].image_id, image_url: ex[0].image_url }
        : T.kind === 'carousel' ? { media_kind: 'carousel', platforms: 'IG Feed, Facebook', format: 'Carousel', slides_json: JSON.stringify(ex.map(e => ({ kind: 'image', drive_file_id: e.drive_file_id, image_id: e.image_id }))), image_id: ex[0].image_id, image_url: ex[0].image_url }
        : { media_kind: 'single', platforms: 'IG Feed, Facebook', format: 'Feed single', slides_json: '', image_id: ex[0].image_id, image_url: ex[0].image_url };
      // Beside the day's suggestion, or in its place (WhenStep); a general type is marked so it reopens in its own steps
      const extra = besideIt(advice?.(f._date), type, f);
      const values = { publish_date: f._date, publish_time_ET: f._time, pillar: T.plain, content_pillar: T.name, caption, template_id: tpl === 'reelcover' ? 'reel' : tpl, colourway: colourway || '', ...media,
        template_fields: JSON.stringify(keepable({ ...Object.fromEntries(Object.entries(f).filter(([k]) => /Thumb$|^conceptLine$|^passage$|^verse$|^quoteText$|^eventTitle$|^eventFacts$/.test(k))), ...fields, _caption: f._caption, ...(fields.art !== f.art && { artThumb: '' }),
          ...(T.general && { _general: type }), ...(extra && { _extra: true }) })),
        quote_id: j.quote?.quote_id && type === 'shelf' ? j.quote.quote_id : '', linked_event: type === 'course' ? f.event_id : '', link: f._link || '', status: canPublish ? 'Approved' : 'Proposed' };
      const res = editing
        ? await api({ view: 'plan', row: post._row, changes: values, before: Object.fromEntries(Object.keys(values).map(k => [k, post._raw?.[k] ?? ''])) })
        : await api({ view: 'plan', add: true, values });
      if (!res.ok) throw new Error(res.errors ? Object.values(res.errors)[0] : res.error || 'Couldn’t save the post');
      onDone(canPublish ? `Scheduled for ${day(f._date)} at ${f._time}.` : `Saved for ${day(f._date)}. Someone who schedules posts will approve it.`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  // Rename this post type (its name and short description), from here as well as from its example
  const rename = async (name, plain, reset) => {
    const j = await api({ view: 'plan', feedName: { type, name, plain, ...(reset && { reset: true }) } });
    if (j.ok) { setNames(j.names); onRenamed?.(j.names); setRenaming(null); } else setRenameMsg(j.error || 'Couldn’t save the name. Try again.');
  };
  if (!T) return null;
  const lastStep = step === steps.length - 1;
  return (
    <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label={`${T.name}: ${T.plain}`} onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="ops-se-comp pm">
        <header className="pm-head">
          {renaming ? (
            <form className="ex-rename" onSubmit={e => { e.preventDefault(); rename(renaming.name.trim(), renaming.plain.trim()); }}>
              <span className="eyebrow">Rename this post type</span>
              <label><span>Name</span><input value={renaming.name} maxLength={40} required autoFocus onChange={e => setRenaming({ ...renaming, name: e.target.value })} /></label>
              <label><span>Short description</span><input value={renaming.plain} maxLength={60} onChange={e => setRenaming({ ...renaming, plain: e.target.value })} /></label>
              <span className="ex-act"><button type="submit" className="soc-btn small primary">Save the name</button><button type="button" className="soc-btn small" onClick={() => setRenaming(null)}>Cancel</button>
                {T.renamed && <button type="button" className="soc-btn small" onClick={() => rename('', '', true)}>Use the original name</button>}</span>
              {renameMsg && <span className="sub" role="status">{renameMsg}</span>}
            </form>)
            : <div><span className="eyebrow">{example ? 'Example post' : !editing && !f._date ? 'Create a post' : `${editing ? 'Edit' : 'Make'} · ${day(f._date)}`}</span><h2>{T.name} <small>{T.plain}</small></h2>
              {(canPublish || director) && !T.general && <button type="button" className="ex-renamebtn" onClick={() => { setRenameMsg(''); setRenaming({ name: T.name, plain: T.plain }); }}>Rename</button>}<p className="sub">{T.look}</p></div>}
          <button type="button" className="soc-btn small" onClick={onClose} disabled={busy} aria-label="Close">Close</button>
        </header>
        <div className="pm-cols">
          <figure className={`pm-preview${size === '9:16' ? ' tall' : ''}${type === 'image' && f.photoShape === '1:1' ? ' square' : ''}`}>
            {!tpl ? (f._photoPreview || f.photoThumb ? <img src={f._photoPreview || f.photoThumb} alt="Preview of the picture" referrerPolicy="no-referrer" /> : <div className="pm-blank">The picture appears here once it’s cropped.</div>)
              : img ? <img src={img} alt={`Preview of the ${T.name} post${slides > 1 ? `, slide ${slide + 1} of ${slides}` : ''}`} /> : <div className="pm-blank">{err || 'The card appears here as you go.'}</div>}
            {slides > 1 && <div className="pm-dots" role="group" aria-label="Slides">{Array.from({ length: slides }, (_, i) => <button key={i} type="button" className={i === slide ? 'on' : ''} aria-label={`Slide ${i + 1}`} aria-pressed={i === slide} onClick={() => setSlide(i)} />)}</div>}
          </figure>
          <section className="pm-step">
            <ol className="pm-rail" aria-label="Steps">{steps.map(([t], i) => <li key={t} className={i === step ? 'on' : i < step ? 'done' : ''}><button type="button" disabled={i > step && !steps.slice(0, i).every(s => s[2](f))} onClick={() => setStep(i)}>{t}</button></li>)}</ol>
            <h3>{title}</h3>
            <div className="pm-body"><Step f={f} set={set} show={setSlide} stills={stills} date={f._date} archOk={archOk} credit={credit} type={type} advice={advice} renamed={names[type]?.name || ''} director={director} /></div>
            {err && img && <p className="pm-note warn" role="alert">{err}</p>}
            {err && !img && lastStep && <p className="pm-note warn" role="alert">{err}</p>}
            <div className="pm-foot">
              <button type="button" className="soc-btn" disabled={(step === 0 && !onBack) || busy} onClick={() => (step === 0 ? onBack() : setStep(step - 1))}>Back</button>
              {lastStep ? <button type="button" className="soc-btn primary" disabled={busy || !steps.every(s => s[2](f))} onClick={save}>{busy ? 'Making the pictures…' : example ? 'Save as the example' : canPublish ? (editing ? 'Save and schedule' : 'Schedule it') : 'Save it'}</button>
                : <button type="button" className="soc-btn primary" disabled={!ready(f)} onClick={() => setStep(step + 1)}>Next</button>}
            </div>
            {director && fullHref && !example && <p className="pm-full"><a href={fullHref}>Open the full post form</a> (directors, for fixes)</p>}
          </section>
        </div>
      </div>
    </div>);
}
