'use client';
import { useEffect, useRef, useState } from 'react';
import { VIEWS, colType, PLAN_EDITABLE, readSlides, MAX_SLIDES, MIN_SLIDES, POST_TYPES, MAX_HASHTAGS, hashtagCount, isFeed, daysBetween } from '@/lib/ops/socialengine';

import Cropper, { shrink } from './Cropper';
import TemplatePanel from '../social/TemplatePanel';
import TranslationPanel from '../social/TranslationPanel';
import BulkAdd from '../social/BulkAdd';
import { TEXT_TYPES } from '@/lib/ops/socialweek';
import { TEMPLATES } from '@/lib/ops/templates/registry';
import { guardrails } from '@/lib/ops/socialrules';

const label = h => h === 'publish_time_ET' ? 'Time (ET)' : h === 'pillar' ? 'Type of post' : h === 'jake_notes' ? 'Notes for the planner' : h.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
export const day = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? new Date(`${s}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : s || 'No date';
export const time = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})$/); if (!m) return t || ''; const h = +m[1]; return `${h % 12 || 12}${m[2] === '00' ? '' : ':' + m[2]}${h >= 12 ? 'pm' : 'am'}`; };
export const isStory = p => p.media_kind === 'story' || !isFeed(p);
export const kindLabel = p => p.media_kind === 'carousel' ? `Carousel · ${readSlides(p).length}` : p.media_kind === 'reel' ? 'Reel' : isStory(p) ? 'Story' : '';
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const ago = d => { if (!d) return ''; const n = daysBetween(d, today()); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `${Math.round(n / 30)} months ago`; };
export const api = async (body) => {
  const res = await fetch('/api/ops/social', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return { ok: !!res?.ok, status: res?.status, ...j };
};

// Content → Social: the whole EP Social Engine. Make still publishes Approved posts at their date and time.
export default function SocialEngine({ director, keys, initial, base = '/ops/publish?view=library' }) {
  const views = (keys ? keys.map(k => VIEWS.find(v => v.key === k)) : VIEWS).filter(v => v && !v.virtual && v.key !== 'plan' && (!v.director || director));
  const [view, setView] = useState(views.some(v => v.key === initial) ? initial : views[0]?.key);
  const [seed, setSeed] = useState(null); // "Use in a post": carried to the Composer page
  const go = k => { setView(k); try { history.replaceState(null, '', `${base}${base.includes('?') ? '&' : '?'}s=${k}`); } catch {} };
  // Starting a post from a picture or words: the Composer is its own page
  const useIn = s => { try { sessionStorage.setItem('ep-social-seed', JSON.stringify(s)); } catch {} window.location.href = '/ops/publish?view=compose&seed=1'; };
  return (
    <section className="ops-se">
      {views.length > 1 && (
        <nav className="ops-soc-tabs" aria-label="Sections">
          {views.map(v => <a key={v.key} href={`${base}${base.includes('?') ? '&' : '?'}s=${v.key}`} aria-current={v.key === view ? 'page' : undefined} onClick={e => { e.preventDefault(); go(v.key); }}>{v.label}</a>)}
        </nav>)}
      {view === 'history' ? <History /> : <Library key={view} view={views.find(v => v.key === view)} onUse={useIn} />}
    </section>
  );
}

export function useView(view, q = '', offset = 0, extra = '') {
  const [data, setData] = useState(null);
  const load = async () => {
    const res = await fetch(`/api/ops/social?view=${view}&q=${encodeURIComponent(q)}&offset=${offset}${extra}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setData(res?.ok ? j : { error: j?.error || 'Couldn’t load the Social Engine' });
  };
  useEffect(() => { if (!view) return undefined; setData(null); const t = setTimeout(load, q ? 300 : 0); return () => clearTimeout(t); }, [view, q, offset, extra]);   // no view: the caller already has the data
  return [data, load];
}

const tomorrow = () => { const d = new Date(Date.now() + 864e5); return d.toLocaleDateString('en-CA', { timeZone: 'America/New_York' }); };
export const blankPost = seed => {
  const v = { publish_date: tomorrow(), publish_time_ET: '11:00', platforms: 'IG Feed, Facebook', format: 'Feed single', media_kind: 'single', pillar: '', status: 'Proposed',
    ...(seed?.caption && { caption: seed.caption }), ...(seed?.quote_id && { quote_id: seed.quote_id }), ...(seed?.image_id && { image_id: seed.image_id, image_url: '' }) };
  return { ...v, _row: null, _raw: v, _new: true, _openCard: !!seed?.openCard, _seedPic: seed?.thumb ? { preview: seed.thumb, src: seed.drive ? `/api/ops/social/image?id=${seed.drive}` : '' } : null };
};
// What the team reads for each status: saving schedules a post (no approval step since Dec 15 2026)
const STATUS_WORD = { Approved: 'Scheduled', Manual: 'Post by hand', Proposed: 'Not scheduled', Draft: 'Not scheduled', 'Needs edit': 'Not scheduled', Skip: 'Not scheduled', Expired: 'Missed', Unconfirmed: 'Checking' };
export const KINDS = [['single', 'Single', 'IG Feed, Facebook', 'Feed single'], ['carousel', 'Carousel', 'IG Feed, Facebook', 'Carousel'], ['reel', 'Video / Reel', 'IG Reel, Facebook', 'Reel'], ['story', 'Story frame', 'IG Story', 'Story']];

// One post, laid out like it will appear: the picture on one side, its words and settings on the other.
// Everything about the post is edited here; one Save writes all the changes.
export function Composer({ p, page = false, recentColourways = [], events = [], team = [], types = POST_TYPES, canEdit, canPublish, onSaved, onAdded, prev, next, close }) {
  const [vals, setVals] = useState(p._raw);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(p._openCard ? 'card' : null);
  const [drawn, setDrawn] = useState(null); // { urls, size }: the card or slides the open panel is drawing, shown in the phone preview
  const onPreview = (urls, size) => setDrawn(urls?.length ? { urls, size: size || '4:5' } : null); // null | 'library' | 'crop' | 'card' | 'texts' (from the translations)
  const [pic, setPic] = useState(p._seedPic || null); // { preview, src } once the picture changes here
  const [picMsg, setPicMsg] = useState('');
  const [pv, setPv] = useState('4:5'); // the phone preview's shape for a feed post
  const isNew = !!p._new;
  const changed = PLAN_EDITABLE.filter(k => k !== 'status' && String(vals[k] ?? '') !== String(p._raw[k] ?? ''));
  const [inserting, setInserting] = useState(null); // null | 'captions' | 'quotes' | 'concepts' | 'hashtags'
  const capRef = useRef(null);
  const insert = text => {
    const el = capRef.current, cur = String(vals.caption || '');
    const at = el && document.activeElement === el ? el.selectionStart : (el?.dataset.at ? Number(el.dataset.at) : cur.length);
    const before = cur.slice(0, at), after = cur.slice(at);
    const glue = before && !/\n\n$/.test(before) ? (/\n$/.test(before) ? '\n' : '\n\n') : '';
    if (errors.caption) setErrors(x => ({ ...x, caption: undefined }));
    setVals(v => ({ ...v, caption: before + glue + text + (after && !/^\n/.test(after) ? '\n\n' : '') + after }));
    if (el) el.dataset.at = (before + glue + text).length; // the next insert goes after this one
  };
  const kind = vals.media_kind || 'single';
  const slides = readSlides(vals);
  const setSlides = list => { setVals(v => ({ ...v, slides_json: list.length ? JSON.stringify(list) : '' })); setErrors(x => ({ ...x, slides_json: undefined })); };
  const setKind = k => {
    const [, , platforms, format] = KINDS.find(x => x[0] === k);
    setVals(v => ({ ...v, media_kind: k, ...(isNew && { platforms, format }) }));
  };
  // Manual only locks a plain picture post: carousels, Reels and Stories wait there to be posted by hand
  const locked = p.status === 'Posted' || (p.status === 'Manual' && kind === 'single'), dis = !canEdit || locked || busy;
  const canDelete = canEdit && !isNew && ['Proposed', 'Needs edit', 'Skip', 'Expired', 'Draft'].includes(p.status);
  const remove = async () => {
    if (!confirm('Delete this post? It disappears from the plan. A post that has already gone out can’t be deleted here.')) return;
    setBusy(true);
    const j = await api({ view: 'plan', delete: [{ row: p._row }] });
    setBusy(false);
    if (j.ok && j.deleted) { onSaved(); close(); } else setMsg(j.error || 'That post can’t be deleted (it may be approved or published).');
  };
  const [live, setLive] = useState(false);
  useEffect(() => { if (canPublish) fetch('/api/ops/social?view=plan&flags=1').then(r => r.json()).then(j => setLive(!!j.publishLive)).catch(() => {}); }, [canPublish]);
  const postNow = async () => {
    if (!confirm('Post this to Instagram now? It goes out straight away and can’t be undone from here.')) return;
    setBusy(true); const j = await api({ view: 'plan', publishNow: { row: p._row } }); setBusy(false);
    if (j.ok) { onSaved(); setMsg('Posted to Instagram.'); } else { onSaved(); setMsg(j.error || 'Couldn’t post it'); }
  };
  const markPosted = async () => {
    setBusy(true); const j = await api({ view: 'plan', markPosted: { row: p._row } }); setBusy(false);
    if (j.ok) { onSaved(); setMsg('Marked posted.'); } else setMsg(j.error || 'Couldn’t mark it posted');
  };
  const dirty = !!(isNew ? String(vals.caption || '').trim() || vals.image_id : changed.length);
  // An edited post is saved before you go elsewhere (closing the popup, Escape, the arrows; on a page ← Calendar and the sidebar), so a change is never
  // lost by leaving without pressing Save. A new post isn't added on the way out: you're asked instead.
  const leavingRef = useRef(false);
  const leave = go => async () => {
    if (!dirty) return go();
    if (!isNew) {
      setMsg('Saving your changes…');
      if (!(await save())) { // stay, and bring the reason into view: it sits at the foot of the form
        setTimeout(() => document.querySelector('.ops-se-comp [role="status"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
        return;
      }
      leavingRef.current = true; return go();
    }
    if (confirm('Leave without saving your changes?')) { leavingRef.current = true; go(); }
  };
  useEffect(() => {
    if (page) return undefined; // a page, not a pop-up: no Escape-to-close, no scroll lock
    const key = e => {
      if (e.key === 'Escape') leave(close)();
      if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
      if (e.key === 'ArrowLeft' && prev) leave(prev)();
      if (e.key === 'ArrowRight' && next) leave(next)();
    };
    document.addEventListener('keydown', key);
    const o = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', key); document.body.style.overflow = o; };
  });
  const save = async (extra = {}) => {
    setBusy(true); setErrors({}); setMsg('');
    if (isNew) {
      const values = Object.fromEntries(PLAN_EDITABLE.filter(k => String(vals[k] ?? '').trim()).map(k => [k, vals[k]]));
      const j = await api({ view: 'plan', add: true, values: { ...values, ...extra } });
      setBusy(false);
      if (j.ok) { leavingRef.current = true; onSaved(); onAdded?.(j.post_id); return true; }
      setErrors(j.errors || {}); setMsg(j.error || 'Couldn’t add the post'); return false;
    }
    const j = await api({ view: 'plan', row: p._row, changes: { ...Object.fromEntries(changed.map(k => [k, vals[k]])), ...extra }, before: p._raw });
    setBusy(false);
    if (j.ok) { leavingRef.current = true; setMsg('Saved.'); setPicMsg(''); onSaved(); return true; }
    if (j.status === 409) { setMsg(`${j.error}. Showing their version.`); onSaved(); return false; }
    setErrors(j.errors || {}); setMsg(j.error || 'Couldn’t save'); return false;
  };
  const set = k => e => { setVals(s => ({ ...s, [k]: e.target.value })); if (errors[k]) setErrors(x => ({ ...x, [k]: undefined })); };
  // The page's own links (← Calendar, the sidebar, the Publish tabs) sit outside this form: catch them while there are unsaved changes,
  // and warn before the tab is closed or reloaded.
  const leaveRef = useRef(leave); leaveRef.current = leave;
  useEffect(() => { leavingRef.current = false; }, [vals]); // a fresh edit after a save is unsaved again
  // (As a popup over the Calendar the popup covers those links, but closing or reloading the tab still warns.)
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = e => { if (leavingRef.current) return; e.preventDefault(); e.returnValue = ''; };
    if (!page) { window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }
    const click = e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest?.('a[href]');
      if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || (url.pathname === window.location.pathname && url.search === window.location.search)) return;
      e.preventDefault(); e.stopPropagation();
      leaveRef.current(() => { window.location.href = url.href; })();
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', click, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', click, true); };
  }, [page, dirty]);
  const field = (k, el, lab = label(k)) => (
    <div className={`row${errors[k] ? ' bad' : ''}${changed.includes(k) ? ' changed' : ''}`}>
      <label htmlFor={`c-${k}`}>{lab}</label>{el}{errors[k] && <span className="hint">{errors[k]}</span>}
    </div>
  );
  const thumb = pic?.preview || p._thumb;
  const cropSrc = pic?.src || (p._src ? `/api/ops/social/image?id=${p._src}` : '');
  const sendPic = async (kind, name, data) => {
    setPicMsg(kind === 'upload' ? 'Uploading to Drive…' : 'Saving the crop to Drive…');
    const res = await fetch('/api/ops/social/image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, name, data }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setPicMsg(j.error || 'Couldn’t save the picture. Try again.'); return null; }
    return j;
  };
  const upload = async file => {
    if (!file) return;
    try {
      const s = await shrink(file);
      const j = await sendPic('upload', file.name, s.data); if (!j) return;
      setVals(v => ({ ...v, image_id: j.image_id, image_url: j.image_url })); setErrors(x => ({ ...x, image_id: undefined, image_url: undefined }));
      setPic({ preview: s.preview, src: s.preview });
      setPicMsg(`Uploaded and added to the Image Library as ${j.image_id}. Crop it, or ${isNew ? 'use it as it is' : 'save to use it as it is'}.`);
      setMode('crop');
    } catch (e) { setPicMsg(e.message); }
  };
  const cropped = async c => {
    const j = await sendPic('crop', vals.image_id || 'post', c.data); if (!j) return;
    setVals(v => ({ ...v, image_url: j.image_url }));
    setPic(x => ({ preview: c.preview, src: x?.src || cropSrc }));
    setMode(null);
    setPicMsg(`Cropped to ${c.shape}.${c.small ? ' It’s a small part of a small picture, so it may look soft.' : ''}${isNew ? '' : ' Save to use it.'}`);
  };
  const shapeOf = isStory(p) ? '9:16' : '4:5';
  // A card made from a template: its picture becomes the post's picture, its quote the post's quote (the server re-checks it), its credit line joins the caption
  const useCard = r => {
    const slidesJson = r.carousel ? JSON.stringify(r.exports.map(e => ({ kind: 'image', drive_file_id: e.drive_file_id, image_id: e.image_id }))) : undefined;
    setVals(v => ({ ...v, image_id: r.image_id, image_url: r.image_url, template_id: r.template_id, colourway: r.colourway, template_fields: r.template_fields, quote_id: r.quote?.quote_id || '',
      ...(r.carousel && { media_kind: 'carousel', slides_json: slidesJson, keyword: r.keyword || '' }),
      caption: r.credit && !String(v.caption || '').includes(r.credit) ? `${String(v.caption || '').trimEnd()}${v.caption ? '\n\n' : ''}${r.credit}` : v.caption }));
    if (!r.carousel) setPic({ preview: r.preview, src: '' });
    setErrors(x => ({ ...x, image_id: undefined, image_url: undefined, slides_json: undefined }));
    setMode(null); setPicMsg(r.carousel ? `${r.exports.length} slides saved to the Library.${isNew ? '' : ' Save to use them.'}` : `Card saved to the Library as ${r.image_id}.${isNew ? '' : ' Save to use it.'}`);
  };
  const card = (() => { try { return JSON.parse(vals.template_fields || 'null'); } catch { return null; } })();
  const status = p.status || 'Proposed';
  const sizeShown = kind === 'reel' || kind === 'story' ? '9:16' : pv;
  const platforms = String(vals.platforms || '').split(',').map(x => x.trim()).filter(Boolean);
  const hasPlat = n => platforms.some(x => x.toLowerCase() === n.toLowerCase());
  const togglePlat = n => setVals(v => { const cur = String(v.platforms || '').split(',').map(x => x.trim()).filter(Boolean); const on = cur.some(x => x.toLowerCase() === n.toLowerCase()); return { ...v, platforms: (on ? cur.filter(x => x.toLowerCase() !== n.toLowerCase()) : [...cur, n]).join(', ') }; });
  const london = londonLabel(vals.publish_date, vals.publish_time_ET);
  const g = guardrails({ ...vals, quote_check: vals.quote_id ? 'Verbatim' : p._raw.quote_check }, { eventLabels: new Set(events) });
  const draftBits = String(vals.caption || '').match(/\[DRAFT[^\]]*\]/gi) || [];
  const checks = [
    ...g.blocked.map(x => ({ t: 'bad', x })), ...g.flags.map(x => ({ t: 'warn', x })),
    ...(vals.quote_id || p._raw.quote_check === 'Verbatim' ? [{ t: 'ok', x: 'Quote copied verbatim from the Quote Library' }] : []),
    ...(vals.quote_id || p._raw.quote_check === 'Verbatim' ? [{ t: 'ok', x: 'Sanskrit diacritics kept exactly as in the source' }] : []),
    ...(!draftBits.length ? [{ t: 'ok', x: 'No DRAFT sentences left in the caption' }] : []),
    ...(vals.image_id || vals.image_url || slides.length ? [{ t: 'ok', x: vals.template_id ? 'Picture made from a template, saved in the Library' : 'Picture chosen' }] : []),
    ...(String(vals.caption || '').length <= 2200 ? [{ t: 'ok', x: `Caption ${String(vals.caption || '').length} of 2,200 characters` }] : []),
  ];
  const thread = (<Thread post={p.post_id} canComment={!isNew} />);
  return (
    <div className={`ops-se-modal${page ? ' page' : ''}`} role={page ? undefined : 'dialog'} aria-modal={page ? undefined : 'true'} aria-label="Post" onClick={e => { if (!page && e.target === e.currentTarget) leave(close)(); }}>
      <div className="ops-se-comp cmp">
        <div className="top">
          <span className={`pill s-${status.replace(/\s/g, '')}`}>{isNew ? 'New post' : STATUS_WORD[status] || status}</span>
          <span className="when">{day(isNew ? vals.publish_date : p.publish_date)} · {time(isNew ? vals.publish_time_ET : p.publish_time_ET)} ET · {kindLabel(isNew ? vals : p) || p.platforms || 'Feed'}</span>
          <span className="nav">
            {!isNew && <button className="chip" disabled={!prev} onClick={leave(prev)} aria-label="Previous post">←</button>}
            {!isNew && <button className="chip" disabled={!next} onClick={leave(next)} aria-label="Next post">→</button>}
            {!page && <button className="chip" onClick={leave(close)} aria-label="Close">✕</button>}
          </span>
        </div>
        {(isNew || (!locked && canEdit)) && (
          <div className="cmp-bar">
            <div className="ops-kinds" role="radiogroup" aria-label="What kind of post">
              {KINDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={`chip${kind === k ? ' on' : ''}`} disabled={dis} onClick={() => setKind(k)}>{l}</button>)}
            </div>
            {kind !== 'reel' && kind !== 'story' && <div className="ops-kinds" role="group" aria-label="Size">{['4:5', '1:1'].map(z => <button key={z} type="button" className={`chip mono${pv === z ? ' on' : ''}`} aria-pressed={pv === z} onClick={() => setPv(z)}>{z}</button>)}</div>}
          </div>)}
        <div className="cmp-cols">
          <div className="cmp-phone">
            <PhonePreview size={drawn?.size || sizeShown} kind={kind} thumb={thumb} slides={slides} caption={vals.caption} live={drawn?.urls} />
          </div>
          <div className="cmp-media media">
            {/* The translations are one option among several, opened only when asked for (Dec 15 2026) */}
            {!mode && !dis && TEXT_TYPES.includes(vals.pillar) && (
              <div className="tr-opt"><button type="button" className="chip" title="Search a yoga concept, then a passage: its Devanāgarī, IAST and translation become the slides, word for word."
                onClick={() => { setMode('texts'); setPicMsg(''); }}>{vals.template_id === 'verse' ? 'Change the passage' : 'Use a passage from the translations'}</button></div>)}
            {mode === 'texts' ? <TranslationPanel type={vals.pillar} value={card?.verse ? { ...card.verse, colourway: vals.colourway } : null} recent={recentColourways} onUse={useCard} onClose={() => setMode(null)} onPreview={onPreview} />
              : mode === 'card' ? <TemplatePanel kind={kind === 'carousel' ? 'carousel' : 'single'} value={card ? { ...card, template: vals.template_id, colourway: vals.colourway } : p._openCard ? { template: 'quoteart', art: vals.image_id } : null} recent={recentColourways} useView={useView} ImagePicker={ImagePicker} onUse={useCard} onClose={() => setMode(null)} onPreview={onPreview} />
              : kind === 'single' ? (<>
                <span className="lbl">Template</span>
                <div className="cmp-card"><span><b>{vals.template_id ? (TEMPLATES[vals.template_id]?.name || vals.template_id) : 'No template'}</b><small>{vals.template_id ? `${vals.colourway || ''} · text locked to its source` : 'Make a card from a verified quote, an event or a teacher, or use a picture.'}</small></span>
                  {!dis && <button type="button" className="chip" onClick={() => { setMode('card'); setPicMsg(''); }}>{vals.template_id ? 'Edit the card' : 'Make a card'}</button>}</div>
                <span className="lbl">Art</span>
                {mode === 'crop' && cropSrc ? <Cropper src={cropSrc} initial={shapeOf} onDone={cropped} onCancel={() => setMode(null)} /> : (
                  <div className="cmp-card"><span className="th">{thumb ? <img src={thumb} alt="" referrerPolicy="no-referrer" /> : <i>none</i>}</span>
                    <span><b>{vals.image_id || (thumb ? 'Picture' : 'No picture yet')}</b><small>{vals.template_id ? 'Designed card' : 'From the Library · reuse OK'}</small></span></div>)}
                {!dis && mode !== 'crop' && (
                  <div className="picacts">
                    {cropSrc && <button type="button" className="chip" onClick={() => { setMode('crop'); setPicMsg(''); }}>Crop</button>}
                    <button type="button" className="chip" onClick={() => setMode(m => m === 'library' ? null : 'library')}>{mode === 'library' ? 'Close the library' : thumb ? 'Search the library' : 'Choose from the library'}</button>
                    <label className="chip upl">Upload a photo<input type="file" accept="image/*" onChange={e => { upload(e.target.files?.[0]); e.target.value = ''; }} /></label>
                  </div>)}
                {picMsg ? <p className="hint">{picMsg}</p> : (vals.image_id !== p._raw.image_id || vals.image_url !== p._raw.image_url) && <p className="hint">New picture chosen. Save to use it.</p>}
                {(errors.image_id || errors.image_url) && <p className="hint err">{errors.image_id || errors.image_url}</p>}
                {mode === 'library' && <ImagePicker onPick={(id, t, drive) => { setVals(s => ({ ...s, image_id: id, image_url: '' })); setErrors(x => ({ ...x, image_id: undefined, image_url: undefined })); setPic({ preview: t, src: drive ? `/api/ops/social/image?id=${drive}` : '' }); setPicMsg(''); setMode(null); }} />}
                {p.quote_text && <p className="quo">“{p.quote_text}”{p.quote_source ? ` — ${p.quote_source}` : ''} <span className={p.quote_check === 'Verbatim' ? 'ok' : 'warn'}>{p.quote_check || 'not checked'}</span></p>}
                {p.error && <p className="err">Make: {p.error}</p>}
                {p.post_links && <p className="ev"><a href={p.post_links.split(/\s|,/)[0]} target="_blank" rel="noopener">View the post ↗</a></p>}
              </>)
              : (<>
                <SlidesEditor kind={kind} slides={slides} onChange={setSlides} disabled={dis} error={errors.slides_json} onTemplate={kind === 'carousel' ? () => { setMode(vals.template_id === 'verse' ? 'texts' : 'card'); setPicMsg(''); } : null} />
                {kind === 'carousel' && vals.keyword && <p className="hint">Keyword <b>{vals.keyword}</b> is logged on the post, so comments can be counted and an auto-reply can key off it.</p>}
                {kind === 'reel' && <ul className="cmp-spec"><li className="ok">Reels are vertical (9:16), up to 90 seconds, H.264 video with AAC sound.</li><li>Clip from Rebecka · edited in Descript to remove filler words.</li><li>Caption: 1–2 sentences on the clip (Floss confirms) plus the standard “extract from our recent course” footer.</li></ul>}
                {kind === 'story' && (
                  <div className="cmp-story">
                    <b>Stories are posted by hand</b>
                    <span>Meta doesn’t let the dashboard add a link sticker, so a person posts it. Whoever is assigned gets the frame and the link ready to paste.</span>
                    <div className="row">
                      {slides[0]?.drive_file_id && <a className="chip" href={`https://drive.google.com/uc?export=download&id=${slides[0].drive_file_id}`} target="_blank" rel="noopener">Download frame</a>}
                      <button type="button" className="chip" disabled={!vals.link} onClick={() => { navigator.clipboard?.writeText(vals.link); setMsg('Sticker link copied.'); }}>Copy sticker link</button>
                      {canPublish && !isNew && p.status === 'Manual' && <button type="button" className="chip" disabled={busy} onClick={markPosted}>Mark posted</button>}
                    </div>
                  </div>)}
              </>)}
            <div className="cmp-guard"><span className="lbl">Guardrail checks</span>
              {checks.map((c, i) => <span key={i} className={`g ${c.t}`}>{c.t === 'ok' ? '✓' : c.t === 'bad' ? '✗' : '!'} {c.x}</span>)}
              {!checks.length && <span className="g">Nothing to check yet.</span>}</div>
          </div>
          <form className="cmp-details words ops-edit" onSubmit={async e => { e.preventDefault(); await save(); }}>
            {locked && <p className="hint">Already {status.toLowerCase()}: shown as it went out.</p>}
            <div className="grp"><span className="lbl">Publish to</span>
              <div className="row">{[['IG Feed', kind === 'reel' ? 'IG Reel' : 'IG Feed'], ['Facebook Page', 'Facebook'], ['+ Story frame', 'IG Story']].map(([l, n]) => (
                <label key={n} className="tog"><input type="checkbox" checked={hasPlat(n)} disabled={dis} onChange={() => togglePlat(n)} /> {l}</label>))}</div></div>
            <div className="two">
              {field('pillar', <select id="c-pillar" value={vals.pillar || ''} disabled={dis} onChange={set('pillar')}><option value="">Choose…</option>{[...new Set([...types, vals.pillar].filter(Boolean))].map(t => <option key={t}>{t}</option>)}</select>, 'Post type')}
              {field('content_pillar', <select id="c-content_pillar" value={vals.content_pillar || ''} disabled={dis} onChange={set('content_pillar')}><option value="">Choose…</option>{['Content', 'Practice', 'Marketing'].map(t => <option key={t}>{t}</option>)}</select>, 'Pillar')}
              {field('publish_date', <input id="c-publish_date" type="date" value={vals.publish_date || ''} disabled={dis} onChange={set('publish_date')} />, 'Date')}
              {field('publish_time_ET', <><input id="c-publish_time_ET" value={vals.publish_time_ET || ''} disabled={dis} placeholder="11:00" onChange={set('publish_time_ET')} />{london && <small className="hint mono">{london}</small>}</>, 'Time · ET')}
            </div>
            {field('linked_event', <select id="c-linked_event" value={vals.linked_event || ''} disabled={dis} onChange={set('linked_event')}><option value="">None, evergreen post</option>{[...new Set([...events, vals.linked_event].filter(Boolean))].map(e => <option key={e}>{e}</option>)}</select>, 'Event (from Calendar)')}
            {kind !== 'story' && (<>
              <div className="capwrap">
                {field('caption', <textarea id="c-caption" ref={capRef} className="capbox" rows={9} value={vals.caption || ''} disabled={dis} onChange={set('caption')}
                  onBlur={e => { e.target.dataset.at = e.target.selectionStart; }} placeholder="Write the caption…" />, 'Caption')}
                <span className="count mono">{String(vals.caption || '').length} / 2,200</span>
              </div>
              <div className="cmp-parts">
                {(vals.quote_id || p.quote_text) && <div className="blk lock"><span>Locked · quote, verbatim</span>{p.quote_text || `From the Quote Library (${vals.quote_id})`}</div>}
                {draftBits.map((d, i) => <div key={i} className="blk draft"><span>Draft · needs review</span>{d}</div>)}
              </div>
              <div className="capbar">
                {!dis && <>
                  <button type="button" className={`chip${inserting === 'captions' ? ' on' : ''}`} onClick={() => setInserting(x => x === 'captions' ? null : 'captions')}>Insert a snippet</button>
                  <button type="button" className={`chip${inserting === 'quotes' ? ' on' : ''}`} onClick={() => setInserting(x => x === 'quotes' ? null : 'quotes')}>Insert a quote or verse</button>
                  <button type="button" className={`chip${inserting === 'concepts' ? ' on' : ''}`} onClick={() => setInserting(x => x === 'concepts' ? null : 'concepts')}>Insert a concept</button>
                  <button type="button" className={`chip${inserting === 'hashtags' ? ' on' : ''}`} onClick={() => setInserting(x => x === 'hashtags' ? null : 'hashtags')}>Hashtag set</button>
                </>}
              </div>
              {inserting === 'concepts' && <ConceptInserter week={vals.publish_date} onPick={c => { insert(c.text); if (c.quote_id) setVals(v => ({ ...v, quote_id: c.quote_id })); setInserting(null); }} />}
              {inserting && inserting !== 'concepts' && <Inserter kind={inserting === 'quotes' ? 'quotes' : 'captions'} onlyType={inserting === 'hashtags' ? /hashtag/i : null} onPick={(t, id) => { if (inserting === 'hashtags') setVals(v => ({ ...v, hashtags: [v.hashtags, t].filter(Boolean).join(' ') })); else { insert(t); if (id) setVals(v => ({ ...v, quote_id: id })); } setInserting(null); }} />}
              {field('hashtags', <textarea id="c-hashtags" rows={2} value={vals.hashtags || ''} disabled={dis} onChange={set('hashtags')} />)}
              {hashtagCount(vals.hashtags) + hashtagCount(vals.caption) > MAX_HASHTAGS && <p className="hint warnline">That’s {hashtagCount(vals.hashtags) + hashtagCount(vals.caption)} hashtags. Instagram now allows {MAX_HASHTAGS} per post, so trim it down.</p>}
              {field('first_comment', <textarea id="c-first_comment" rows={2} value={vals.first_comment || ''} disabled={dis} onChange={set('first_comment')} placeholder="Optional: posted as the first comment" />, 'First comment')}
            </>)}
            {field('link', <input id="c-link" value={vals.link || ''} disabled={dis} placeholder="https://" onChange={set('link')} />, kind === 'story' ? 'Sticker link' : 'Link')}
            <div className="two">
              {field('assignee', <select id="c-assignee" value={vals.assignee || ''} disabled={dis} onChange={set('assignee')}><option value="">Nobody yet</option>{[...new Set([...team, vals.assignee].filter(Boolean))].map(n => <option key={n}>{n}</option>)}</select>, 'Assignee')}
              {field('jake_notes', <textarea id="c-jake_notes" rows={2} value={vals.jake_notes || ''} disabled={dis} onChange={set('jake_notes')} placeholder="What should change?" />, 'Notes for the planner')}
            </div>
            {!isNew && (p.created_by || p.approved_by || p.updated_by) && (
              <p className="hint by">{[p.created_by && `Added by ${p.created_by}`, p.approved_by && `scheduled by ${p.approved_by}`, p.updated_by && p.updated_by !== p.created_by && `last changed by ${p.updated_by}`, p.override_reason && `override: ${p.override_reason}`].filter(Boolean).join(' · ')}</p>)}
            {thread}
            {status === 'Unconfirmed' && <p className="hint">Scheduled, but Instagram hasn’t confirmed it went out. The hourly check marks it Posted once it finds it.</p>}
            {status === 'Expired' && <p className="hint">This wasn’t scheduled before its time, so it didn’t go out. Move it to a new date and schedule it, or delete it.</p>}
            {live && canPublish && !isNew && ['Approved', 'Manual', 'Failed'].includes(p.status) && <button type="button" className="chip primary" disabled={busy} onClick={postNow}>Post to Instagram now</button>}
            {!live && kind !== 'single' && canPublish && <p className="hint">A carousel, Reel or Story is marked “Post by hand” when scheduled: whoever is assigned posts it. Automatic posting for these starts with the next update.</p>}
            {canEdit && isNew && (
              <div className="bar">
                <button type="button" className="chip primary" disabled={busy} onClick={() => save({ status: 'Approved' })}>Schedule</button>
                <button type="button" className="chip" onClick={leave(close)}>Cancel</button>
              </div>)}
            {canEdit && !locked && !isNew && (
              <div className="bar">
                {!['Approved', 'Manual'].includes(status)
                  ? <button type="button" className="chip primary" disabled={busy} onClick={async () => { if (await save({ status: 'Approved' })) close(); }}>{changed.length ? 'Save and schedule' : 'Schedule'}</button>
                  : <button type="submit" className="chip primary" disabled={busy || !changed.length}>{changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'No changes'}</button>}
                {['Approved', 'Manual'].includes(status) && <button type="button" className="chip" disabled={busy} onClick={() => save({ status: 'Proposed' })}>Unschedule</button>}
                {canDelete && <button type="button" className="chip danger" disabled={busy} onClick={remove}>Delete</button>}
              </div>)}
            {msg && <p className="hint" role="status">{msg}</p>}
          </form>
        </div>
      </div>
    </div>
  );
}

// ET on a date → the same moment in London, for "Time · ET (16:00 London)"
function londonLabel(date, t) {
  const m = String(t || '').match(/^(\d{1,2}):(\d{2})/);
  if (!m || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '';
  const guess = new Date(`${date}T${m[1].padStart(2, '0')}:${m[2]}:00Z`);
  const ny = new Date(guess.toLocaleString('en-US', { timeZone: 'America/New_York' }));
  const instant = new Date(guess.getTime() + (guess - ny));
  return `${instant.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })} London`;
}

// The post as it will look on a phone: Instagram chrome, the picture in its real shape, the carousel dots, the caption
// live: the card or slides a panel is drawing right now (not saved yet); they show here, one at a time, with ‹ › to step through
function PhonePreview({ size, kind, thumb, slides, caption, live }) {
  const [at, setAt] = useState(0);
  useEffect(() => { if (!live || at >= live.length) setAt(0); }, [live]);
  const first = live?.length ? live[Math.min(at, live.length - 1)] : kind === 'carousel' || kind === 'reel' || kind === 'story' ? (slides[0] && slideThumb(slides[0])) || thumb : thumb;
  const ratio = { '4:5': '4 / 5', '1:1': '1 / 1', '9:16': '9 / 16' }[size];
  return (
    <div className="phone">
      <div className="who"><i /><b>embodiedphilosophy</b><span className="mono">{live?.length ? `Preview${live.length > 1 ? ` · ${Math.min(at, live.length - 1) + 1}/${live.length}` : ''}` : kind === 'reel' ? 'Reel' : kind === 'story' ? 'Story' : size}</span></div>
      <div className="frame" style={{ aspectRatio: ratio }}>
        {live?.length > 1 && <>
          <button type="button" className="pv-step prev" aria-label="Previous slide" disabled={at === 0} onClick={() => setAt(i => Math.max(0, i - 1))}>‹</button>
          <button type="button" className="pv-step next" aria-label="Next slide" disabled={at >= live.length - 1} onClick={() => setAt(i => Math.min(live.length - 1, i + 1))}>›</button></>}
        {first ? <img src={first} alt="" referrerPolicy="no-referrer" /> : <span className="empty">{kind === 'reel' ? 'Add the video' : kind === 'carousel' ? 'Add slides' : 'Add a picture'}</span>}
        {kind === 'reel' && <span className="badge">▶ Reel</span>}
        {kind === 'story' && <span className="bar" />}
      </div>
      {live?.length > 1 ? <div className="dots">{live.map((_, i) => <i key={i} className={i === at ? 'on' : ''} />)}</div>
        : kind === 'carousel' && slides.length > 1 && <div className="dots">{slides.map((_, i) => <i key={i} className={i === 0 ? 'on' : ''} />)}</div>}
      {kind !== 'story' && <p className="pcap"><b>embodiedphilosophy</b> {String(caption || '').replace(/\s+/g, ' ').slice(0, 140) || <i>The caption shows here.</i>}</p>}
    </div>
  );
}

// Comments and who did what, per post (everyone on staff can comment; @name is kept as typed)
function Thread({ post, canComment }) {
  const [list, setList] = useState(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => { const r = await fetch(`/api/ops/social?view=comments&post=${encodeURIComponent(post || '')}`).catch(() => null); const j = await r?.json().catch(() => ({})); setList(j?.comments || []); };
  useEffect(() => { if (post) load(); else setList([]); }, [post]);
  const send = async e => {
    e.preventDefault(); if (!text.trim()) return;
    setBusy(true); const j = await api({ view: 'plan', comment: { post_id: post, body: text } }); setBusy(false);
    if (j.ok) { setText(''); load(); }
  };
  return (
    <div className="cmp-thread">
      <span className="lbl">Thread &amp; history</span>
      {list === null ? <p className="hint">Loading…</p> : list.length ? <ul>{list.map((c, i) => <li key={i}><b>{c.author}</b> <small className="mono">{String(c.created_at).slice(0, 16).replace('T', ' ')}</small><p>{c.body}</p></li>)}</ul> : <p className="hint">No comments yet.</p>}
      {canComment && post && <div className="send"><textarea aria-label="Comment, or @mention someone" rows={2} value={text} placeholder="Comment, or @mention someone…" onChange={e => setText(e.target.value)} />
        <button type="button" className="chip" disabled={busy || !text.trim()} onClick={send}>Comment</button></div>}
    </div>
  );
}

// Approved Caption Bank snippets and verified quotes (copied exactly), to drop into a caption
function Inserter({ kind, onPick, onlyType = null }) {
  const [q, setQ] = useState('');
  const [data] = useView(kind, q);
  const ok = r => kind === 'captions' ? String(r.values.approved).toUpperCase() === 'TRUE' : String(r.values.verified).toUpperCase() === 'TRUE';
  // A Sanskrit verse (it has a translation) goes in as Devanāgarī, IAST, translation and source; an English quote in quote marks.
  // Either way the post keeps the quote's id, so the words are locked and counted as copied verbatim from the Quote Library.
  const text = r => kind === 'captions' ? r.values.text : r.values.translation
    ? [r.values.devanagari, r.values.quote, '', r.values.translation, `— ${[r.values.author, r.values.work].filter(Boolean).join(', ')}${r.values.location ? `, ${r.values.location}` : ''}${r.values.publication ? ` (${r.values.publication})` : ''}`].filter((x, i) => x || i === 2).join('\n')
    : `“${r.values.quote}”\n— ${[r.values.author, r.values.work].filter(Boolean).join(', ')}`;
  const rows = (data?.rows?.filter(ok) || []).filter(r => !onlyType || onlyType.test(r.values.type || ''));
  return (
    <div className="ops-se-ins">
      <input placeholder={kind === 'captions' ? 'Search snippets…' : 'Search quotes and verses by words, author, work, verse (V001)…'} value={q} onChange={e => setQ(e.target.value)} autoFocus />
      {!data ? <p className="hint">Loading…</p> : data.error ? <p className="hint">{data.error}</p> : !rows.length ? <p className="hint">{kind === 'captions' ? 'No approved snippets match.' : 'No verified quotes match.'}</p> : (
        <ul>{rows.slice(0, 40).map(r => (
          <li key={r.row}><button type="button" onClick={() => onPick(text(r), kind === 'quotes' ? r.values.quote_id : '')}>
            <span className="t">{kind === 'captions' ? r.values.text : r.values.translation ? <>{r.values.quote}<br /><i>{r.values.translation}</i></> : `“${r.values.quote}”`}</span>
            <span className="s">{kind === 'captions' ? [r.values.type, r.values.program].filter(Boolean).join(' · ') : [r.values.author, r.values.work].filter(Boolean).join(', ')}{r.used ? <b className="used"> · used {ago(r.used)}</b> : ''}</span>
          </button></li>))}</ul>
      )}
    </div>
  );
}

// The Sanskrit library's concepts: picking one inserts its term line and a verse (locked to that verse in the Quote Library).
// The short note under each term is a draft, shown to help choose but never inserted.
function ConceptInserter({ week, onPick }) {
  const [q, setQ] = useState('');
  const [data, setData] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => fetch(`/api/ops/social?${new URLSearchParams({ concepts: '1', q, ...(week && { week }) })}`).then(r => r.json()).then(setData).catch(() => setData({ error: 'Couldn’t load the concepts. Try again.' })), 200);
    return () => clearTimeout(t);
  }, [q, week]);
  const rows = data?.concepts || [];
  return (
    <div className="ops-se-ins">
      <input placeholder="Search concepts: spanda, heart, freedom…" value={q} onChange={e => setQ(e.target.value)} autoFocus />
      {!data ? <p className="hint">Loading…</p> : data.error ? <p className="hint">{data.error}</p> : !rows.length ? <p className="hint">No concepts match.</p> : (
        <ul>{rows.map(c => (
          <li key={c.id}><button type="button" disabled={!c.quote_id} onClick={() => onPick(c)}>
            <span className="t">{c.iast} · {c.devanagari} · <i>{c.rendering}</i></span>
            <span className="s">{c.group} · {c.quote_id ? `with verse ${c.quote_id}` : 'no verse in the library yet'} · <span title="Draft note, not inserted">{c.note}</span></span>
          </button></li>))}</ul>
      )}
    </div>
  );
}

// Every picture that may be reused, newest first, 60 at a time; the grid scrolls inside the editor.
// Chips narrow it to one style (and a style within it); Remix shuffles what comes to the top, least used lately first.
export const newSeed = () => Math.random().toString(36).slice(2, 10);
export function StyleChips({ facets, family, style, onFamily, onStyle, seed, onRemix, label = 'Styles' }) {
  const fams = facets?.styles || [], open = fams.find(f => f.name === family);
  return (
    <div className="ops-se-styles">
      <div className="row" role="group" aria-label={label}>
        {onRemix && <button type="button" className={`chip remix${seed ? ' on' : ''}`} onClick={onRemix} title="Shuffle the pictures so different ones come to the top (ones used lately go last)">⟳ {seed ? 'Remix again' : 'Remix'}</button>}
        <button type="button" className={`chip${!family ? ' on' : ''}`} aria-pressed={!family} onClick={() => onFamily('')}>All styles</button>
        {fams.map(f => <button key={f.name} type="button" className={`chip${family === f.name ? ' on' : ''}`} aria-pressed={family === f.name} onClick={() => onFamily(family === f.name ? '' : f.name)}>{f.name} <span className="mono">{f.n}</span></button>)}
      </div>
      {open && open.styles.length > 1 && <div className="row sub" role="group" aria-label={`Within ${open.name}`}>
        <button type="button" className={`chip${!style ? ' on' : ''}`} aria-pressed={!style} onClick={() => onStyle('')}>All {open.name}</button>
        {open.styles.map(x => <button key={x.name} type="button" className={`chip${style === x.name ? ' on' : ''}`} aria-pressed={style === x.name} onClick={() => onStyle(style === x.name ? '' : x.name)}>{x.name} <span className="mono">{x.n}</span></button>)}
      </div>}
    </div>
  );
}
// Sets added together through "Add in bulk": choosing one shows it in order, the next one not posted yet first
export function SetChips({ sets, value, onChange }) {
  if (!sets?.length) return null;
  return (
    <div className="ops-se-styles sets">
      <div className="row" role="group" aria-label="Sets">
        <span className="lbl">Sets</span>
        {sets.map(x => <button key={x.name} type="button" className={`chip${value === x.name ? ' on' : ''}`} aria-pressed={value === x.name} onClick={() => onChange(value === x.name ? '' : x.name)}>{x.name} <span className="mono">{x.n}</span></button>)}
      </div>
      {value && <p className="hint">In the order they were added, the next one not used in a post yet first.</p>}
    </div>
  );
}
export function ImagePicker({ onPick }) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState([]);
  const [fresh, setFresh] = useState(false); // hide pictures used in the last 60 days
  const [family, setFamily] = useState(''), [style, setStyle] = useState(''), [seed, setSeed] = useState(''), [set, setSet] = useState('');
  const [facets, setFacets] = useState(null);  // kept while a page loads, so the chips don't flicker
  const [adding, setAdding] = useState(false), [tick, setTick] = useState(0);
  const extra = `&pick=1&family=${encodeURIComponent(family)}&style=${encodeURIComponent(style)}&set=${encodeURIComponent(set)}${seed ? `&seed=${seed}` : ''}&t=${tick}`;
  const [data] = useView('art', q, offset, extra);
  useEffect(() => { setOffset(0); setRows([]); }, [q, extra]);
  useEffect(() => { if (data?.facets) setFacets(data.facets); }, [data]);
  useEffect(() => { if (data?.rows) setRows(r => offset === 0 ? data.rows : [...r, ...data.rows.filter(x => !r.some(y => y.row === x.row))]); }, [data]);
  const recent = r => r.used && daysBetween(r.used, today()) <= 60;
  const shown = fresh ? rows.filter(r => !recent(r)) : rows;
  const more = data && !data.error && rows.length < data.total;
  // The next 60 load by themselves when the end of the grid scrolls into view (the button stays for keyboards)
  const moreRef = useRef(null);
  useEffect(() => {
    const el = moreRef.current;
    if (!el || !more || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) setOffset(rows.length); }, { root: el.closest('ul'), rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [more, rows.length]);
  // The popup sits beside the picker, not inside it: the picker's tile style would turn its buttons into squares
  return (<>
    {adding && <BulkAdd onClose={() => setAdding(false)} onDone={r => { if (r.kind === 'files') { setAdding(false); if (r.set) { setSet(r.set); setFamily(''); setStyle(''); setSeed(''); } setTick(t => t + 1); } }} />}
    <div className="ops-se-picker">
      <div className="ops-se-pickbar">
        <input placeholder="Search images by name, tag, style, set…" value={q} onChange={e => setQ(e.target.value)} autoFocus />
        <button type="button" className="chip" onClick={() => setAdding(true)}>+ Add new</button>
      </div>
      <SetChips sets={facets?.sets} value={set} onChange={v => { setSet(v); setSeed(''); }} />
      <StyleChips facets={facets} family={family} style={style} seed={seed} onFamily={f => { setFamily(f); setStyle(''); }} onStyle={setStyle} onRemix={() => setSeed(newSeed())} />
      <label className="hint fresh"><input type="checkbox" checked={fresh} onChange={e => setFresh(e.target.checked)} /> Hide pictures used in the last 2 months</label>
      {data?.error ? <p className="hint">{data.error}</p> : !rows.length && !data ? <p className="hint">Loading…</p> : !rows.length ? <p className="hint">No pictures match.</p> : (<>
        <ul className="grid">{shown.map(r => (
          <li key={r.row}><button type="button" onClick={() => onPick(r.values.image_id, r.thumb, r.values.drive_file_id, r.values.public_url)} title={r.used ? `${r.values.file_name} · used ${ago(r.used)}` : r.values.file_name}>
            {r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="none">{r.values.file_name}</span>}
            {r.used && <span className={`usedtag${recent(r) ? ' recent' : ''}`}>Used {ago(r.used)}</span>}
          </button></li>))}
          {more && <li className="morecell" ref={moreRef}><button type="button" disabled={!data} onClick={() => setOffset(rows.length)}>{data ? 'Show more' : 'Loading…'}</button></li>}
        </ul>
        <p className="hint">{data?.total != null ? `${fresh ? `${shown.length} unused lately, from ` : ''}${rows.length} of ${data.total} pictures` : ''}</p>
      </>)}
    </div>
  </>);
}

// ---------- Published: a grid like Instagram's, with each post's type and numbers ----------
function History() {
  const [offset, setOffset] = useState(0);
  const [data] = useView('history', '', offset);
  const [type, setType] = useState('');
  if (!data) return <p className="ops-empty">Loading…</p>;
  if (data.error) return <p className="ops-empty">{data.error}</p>;
  const types = [...new Set(data.rows.map(r => r.type).filter(Boolean))];
  const rows = type ? data.rows.filter(r => r.type === type) : data.rows;
  return (
    <div>
      <p className="ops-empty">What went out on Instagram, newest first ({data.total} posts). Tap a post to open it on Instagram.</p>
      {types.length > 0 && <div className="ops-se-types" role="group" aria-label="Types of post">
        <button className={`chip${!type ? ' on' : ''}`} aria-pressed={!type} onClick={() => setType('')}>All types</button>
        {types.map(t => <button key={t} className={`chip${type === t ? ' on' : ''}`} aria-pressed={type === t} onClick={() => setType(type === t ? '' : t)}>{t}</button>)}
      </div>}
      <ul className="ops-se-pubgrid">{rows.map(r => { const v = r.values, inner = (<>
        <span className="pic">{r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="none txt">{String(v.caption || '').slice(0, 110)}</span>}
          {r.type && <span className="kind">{r.type}</span>}</span>
        <span className="meta">{day(String(v.posted_at).slice(0, 10))} · ♥ {v.like_count || 0} · 💬 {v.comments_count || 0}</span>
        <span className="cap">{String(v.caption || '').slice(0, 120)}</span></>);
        return <li key={r.row}>{v.permalink ? <a href={v.permalink} target="_blank" rel="noopener">{inner}</a> : <div>{inner}</div>}</li>; })}</ul>
      <Pager data={data} setOffset={setOffset} />
    </div>
  );
}

function Pager({ data, setOffset }) {
  if (data.total <= 60) return null;
  return (
    <p className="ops-se-pager">
      <button className="chip" disabled={data.offset === 0} onClick={() => setOffset(Math.max(0, data.offset - 60))}>← Newer</button>
      <span className="hint">{data.offset + 1}–{Math.min(data.total, data.offset + 60)} of {data.total}</span>
      <button className="chip" disabled={data.offset + 60 >= data.total} onClick={() => setOffset(data.offset + 60)}>Older →</button>
    </p>
  );
}

// ---------- Libraries: quotes, images, captions, rules, categories, archive folders ----------
function Library({ view, onUse }) {
  const [q, setQ] = useState('');
  const [offset, setOffset] = useState(0);
  const [data, reload] = useView(view.key, q, offset);
  const [sel, setSel] = useState(null);
  return (
    <div>
      {view.help && <p className="ops-empty">{view.help}</p>}
      <div className="ops-se-bar">
        {view.search && <input className="ops-se-search" placeholder="Search…" value={q} onChange={e => { setQ(e.target.value); setOffset(0); }} />}
        {data?.canEdit && view.add && sel !== 'new' && <button className="chip" onClick={() => setSel('new')}>Add</button>}
        {data && !data.error && <span className="hint">{data.total} {data.total === 1 ? 'row' : 'rows'}</span>}
      </div>
      {!data ? <p className="ops-empty">Loading…</p> : data.error ? <p className="ops-empty">{data.error}</p> : (<>
        {sel === 'new' && <Row view={view} head={data.head} locked={data.locked} row={null} values={{}} canEdit onDone={() => { setSel(null); reload(); }} />}
        {view.images ? (
          <ul className="ops-se-imgs">{data.rows.map(r => (
            <li key={r.row} className={String(r.values.hidden).toUpperCase() === 'TRUE' ? 'off' : ''}>
              {sel === r.row ? <Row view={view} head={data.head} locked={data.locked} row={r.row} values={r.values} thumb={r.thumb} onUse={data.canEdit && onUse} canEdit={data.canEdit} onDone={c => { setSel(null); if (c) reload(); }} /> : (
                <button onClick={() => setSel(r.row)} title={r.values.file_name}>
                  {r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span className="none">{r.values.file_name}</span>}
                  <span className="cap">{r.values.category || r.values.type}{String(r.values.reuse_ok).toUpperCase() !== 'TRUE' ? ' · not for reuse' : ''}</span>
                </button>)}
            </li>))}</ul>
        ) : (
          <ul className="ops-site-rows">{data.rows.map(r => (
            <li key={r.row}>{sel === r.row ? <Row view={view} head={data.head} locked={data.locked} row={r.row} values={r.values} onUse={data.canEdit && onUse} canEdit={data.canEdit} onDone={c => { setSel(null); if (c) reload(); }} /> : (
              <button className="ops-site-row" onClick={() => setSel(r.row)}>
                <span className="n">{String(view.name(r.values) || `Row ${r.row}`).slice(0, view.key === 'rules' ? 600 : 160)}</span>
                {view.sub?.(r.values) && <span className="s">{String(view.sub(r.values)).slice(0, view.key === 'rules' ? 1200 : 140)}</span>}
              </button>)}</li>))}</ul>
        )}
        <Pager data={data} setOffset={setOffset} />
      </>)}
    </div>
  );
}

export function Row({ view, head, locked, row, values, thumb, onUse, canEdit, onDone }) {
  const [vals, setVals] = useState(values);
  const [orig, setOrig] = useState(values);
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = head.filter(h => h && String(vals[h] ?? '') !== String(orig[h] ?? ''));
  const T = x => String(x ?? '').toUpperCase() === 'TRUE';
  // "Use in a post": a picture that may be reused, a verified quote (copied exactly), or an approved snippet
  const useSeed = !onUse ? null
    : view.key === 'art' ? { label: 'Use in a post', ok: T(values.reuse_ok) && !T(values.hidden) && !T(values.has_text), why: 'This picture isn’t marked OK to reuse', seed: { image_id: values.image_id, thumb, drive: values.drive_file_id } }
    : view.key === 'quotes' ? { label: 'Start a post from this quote', ok: T(values.verified), why: 'Only verified quotes can be used', seed: { caption: `“${values.quote}”\n— ${[values.author, values.work].filter(Boolean).join(', ')}` } }
    : view.key === 'captions' ? { label: 'Start a post with this', ok: T(values.approved), why: 'Only approved snippets can be used', seed: { caption: values.text } } : null;
  const save = async e => {
    e.preventDefault(); setBusy(true); setErrors({}); setMsg('');
    const j = await api(row == null ? { view: view.key, add: true, values: Object.fromEntries(changed.map(h => [h, vals[h]])) }
      : { view: view.key, row, changes: Object.fromEntries(changed.map(h => [h, vals[h]])), before: orig });
    setBusy(false);
    if (j.ok) return onDone(true);
    if (j.status === 409) { setMsg(`${j.error}. Their version is shown now.`); setOrig(j.conflict); setVals(j.conflict); return; }
    setErrors(j.errors || {}); setMsg(j.error || 'Couldn’t save');
  };
  return (
    <form className="ops-edit" onSubmit={save}>
      {head.filter(Boolean).filter(h => !(row == null && locked.includes(h))).map(h => {
        const type = colType(view.tab, h), dis = !canEdit || busy || locked.includes(h), set = x => setVals(s => ({ ...s, [h]: x }));
        return (
          <div key={h} className={`row${errors[h] ? ' bad' : ''}${changed.includes(h) ? ' changed' : ''}`}>
            <label>{label(h)}</label>
            {type === 'bool' ? <select value={String(vals[h] || '').toUpperCase()} disabled={dis} onChange={e => set(e.target.value)}><option value="">—</option><option value="TRUE">Yes</option><option value="FALSE">No</option></select>
              : type === 'long' ? <textarea rows={Math.min(8, Math.max(2, Math.ceil(String(vals[h] || '').length / 80)))} value={vals[h] || ''} disabled={dis} onChange={e => set(e.target.value)} />
              : <input value={vals[h] || ''} disabled={dis} onChange={e => set(e.target.value)} />}
            {errors[h] && <span className="hint">{errors[h]}</span>}
          </div>
        );
      })}
      <div className="bar">
        {useSeed && row != null && <button type="button" className="chip primary" disabled={!useSeed.ok} title={useSeed.ok ? '' : useSeed.why} onClick={() => onUse(useSeed.seed)}>{useSeed.label}</button>}
        {canEdit && <button type="submit" className="chip primary" disabled={busy || !changed.length}>{row == null ? 'Add' : changed.length ? `Save ${changed.length} change${changed.length === 1 ? '' : 's'}` : 'No changes'}</button>}
        <button type="button" className="chip" onClick={() => onDone(false)}>{canEdit ? 'Cancel' : 'Close'}</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
    </form>
  );
}

// ---------- Carousel, Reel and Story media ----------
// The slides of one post, in order. Drag a slide (or use the arrows) to reorder; add pictures from the library
// or upload pictures and video straight to Drive.
const slideThumb = sl => sl.drive_file_id ? `https://lh3.googleusercontent.com/d/${sl.drive_file_id}=w240` : sl.url && sl.kind !== 'video' ? sl.url : '';
function SlidesEditor({ kind, slides, onChange, disabled, error, onTemplate }) {
  const [picking, setPicking] = useState(false);
  const [drag, setDrag] = useState(null);
  const [note, setNote] = useState(''); // what the last upload said (kept here: the upload button goes away once a Reel or Story has its one file)
  const max = kind === 'carousel' ? MAX_SLIDES : 1;
  const full = slides.length >= max;
  const move = (i, j) => { if (j < 0 || j >= slides.length || i === j) return; const a = slides.slice(); a.splice(j, 0, a.splice(i, 1)[0]); onChange(a); };
  const add = sl => onChange(kind === 'carousel' ? [...slides, sl] : [sl]);
  const noun = kind === 'reel' ? 'video' : kind === 'story' ? 'frame' : 'slide';
  return (
    <div className="ops-slides">
      <p className="hint">{kind === 'carousel' ? `Slides in the order people swipe: ${MIN_SLIDES} to ${MAX_SLIDES}. Pictures and video can be mixed.` : kind === 'reel' ? 'One vertical video (9:16), up to 90 seconds.' : 'One designed 9:16 frame. Stories can’t carry a link sticker through the website: post by hand when it needs one.'}</p>
      {slides.length === 0 && <p className="ops-empty">No {noun}s yet.</p>}
      <ol>
        {slides.map((sl, i) => (
          <li key={i} draggable={!disabled} onDragStart={() => setDrag(i)} onDragOver={e => e.preventDefault()} onDrop={() => { if (drag != null) move(drag, i); setDrag(null); }} className={drag === i ? 'drag' : ''}>
            <span className="n">{i + 1}</span>
            <span className="t">{slideThumb(sl) ? <img src={slideThumb(sl)} alt="" referrerPolicy="no-referrer" /> : <span className="none">{sl.kind === 'video' ? 'Video' : 'Picture'}</span>}</span>
            <span className="l">{sl.kind === 'video' ? 'Video' : sl.image_id || 'Picture'}</span>
            {!disabled && <span className="a">
              {kind === 'carousel' && <><button type="button" className="chip" disabled={i === 0} onClick={() => move(i, i - 1)} aria-label={`Move slide ${i + 1} earlier`}>↑</button>
                <button type="button" className="chip" disabled={i === slides.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move slide ${i + 1} later`}>↓</button></>}
              <button type="button" className="chip" onClick={() => onChange(slides.filter((_, k) => k !== i))} aria-label={`Remove slide ${i + 1}`}>Remove</button>
            </span>}
          </li>))}
      </ol>
      {!disabled && !full && (
        <div className="picacts">
          {onTemplate && <button type="button" className="chip" onClick={onTemplate}>Make slides from a template</button>}
          {kind !== 'reel' && <button type="button" className={`chip${picking ? ' on' : ''}`} onClick={() => setPicking(x => !x)}>{picking ? 'Close the library' : kind === 'carousel' ? '+ Picture from the library' : 'Choose from the library'}</button>}
          <UploadBox kind={kind} onDone={(f, warn) => { add({ kind: f.kind, drive_file_id: f.id, ...(f.image_id && { image_id: f.image_id }) }); setNote(`Uploaded to Drive.${warn.length ? ' ' + warn.join(' ') : ''}`); }} />
        </div>)}
      {note && <p className="hint note" role="status">{note}</p>}
      {full && !disabled && kind === 'carousel' && <p className="hint">That’s the most Instagram allows ({MAX_SLIDES}).</p>}
      {picking && <ImagePicker onPick={(id, t, drive, url) => { add({ kind: 'image', ...(drive ? { drive_file_id: drive } : { url }), image_id: id }); setPicking(false); }} />}
      {error && <p className="hint err">{error}</p>}
    </div>
  );
}

// Reads a picture's or video's size (and a video's length) in the browser, to warn before anything uploads
function probe(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), isVideo = file.type.startsWith('video/');
    const el = isVideo ? document.createElement('video') : new Image();
    const done = v => { URL.revokeObjectURL(url); resolve(v); };
    el.onerror = () => { URL.revokeObjectURL(url); isVideo ? done({ kind: 'video', width: 0, height: 0, duration: 0, unread: true }) : reject(new Error('That picture couldn’t be read')); };
    if (isVideo) { el.preload = 'metadata'; el.onloadedmetadata = () => done({ kind: 'video', width: el.videoWidth, height: el.videoHeight, duration: Math.round(el.duration * 10) / 10 }); }
    else el.onload = () => done({ kind: 'image', width: el.naturalWidth, height: el.naturalHeight, duration: 0 });
    el.src = url;
  });
}
// Plain-language checks against what Instagram accepts. Warnings only: the post can still be made.
export function specWarnings(m, file, postKind) {
  const w = [], r = m.width && m.height ? m.width / m.height : 0, vertical = postKind === 'reel' || postKind === 'story';
  if (vertical && r && Math.abs(r - 9 / 16) > 0.03) w.push(`This is ${m.width}×${m.height}. ${postKind === 'reel' ? 'Reels' : 'Stories'} are vertical, 9:16 (1080×1920).`);
  if (!vertical && r && (r < 0.79 || r > 1.92)) w.push(`This shape (${m.width}×${m.height}) will be cropped. Feed posts work best at 4:5 or 1:1.`);
  if (m.kind === 'video' && postKind === 'reel' && m.duration > 90) w.push(`This video runs ${Math.round(m.duration)} seconds. Reels can be up to 90.`);
  if (m.kind === 'video' && /quicktime/.test(file.type)) w.push('This is a .mov file. MP4 (H.264 video, AAC sound) is the safest format for Instagram.');
  return w;
}

// One file straight to Drive: the server opens the upload, the browser sends the file to Google, the server records it.
// → { id, kind, image_id, warn: [plain-language spec warnings] }
export async function driveUpload(file, postKind, onPct = () => {}, { defer = false } = {}) {
  const post = async body => {
    const res = await fetch('/api/ops/social/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) throw new Error(j.error || 'The upload didn’t work. Try again.');
    return j;
  };
  const put = (url, f) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url); x.setRequestHeader('Content-Type', f.type);
    x.upload.onprogress = e => e.lengthComputable && onPct(Math.round(100 * e.loaded / e.total));
    x.onload = () => { try { const j = JSON.parse(x.responseText); x.status < 300 && j.id ? resolve(j.id) : reject(new Error('Drive didn’t accept the file')); } catch { reject(new Error('Drive didn’t accept the file')); } };
    x.onerror = () => reject(new Error('The connection dropped. Try again.'));
    x.send(f);
  });
  const m = await probe(file), warn = specWarnings(m, file, postKind);
  const { url } = await post({ step: 'start', name: file.name, size: file.size, type: file.type });
  const id = await put(url, file);
  const facts = { width: m.width, height: m.height, duration: m.duration, codec_ok: !/quicktime/.test(file.type) };
  // defer: "Add in bulk" registers the whole batch in the sheets afterwards, in order (upload route, step 'register')
  const d = await post({ step: 'done', id, name: file.name, kind: m.kind, defer, ...facts });
  return { id, kind: m.kind, image_id: d.image_id, warn, m: facts };
}

function UploadBox({ kind, onDone }) {
  const [msg, setMsg] = useState('');
  const [pct, setPct] = useState(null);
  const accept = kind === 'reel' ? 'video/mp4,video/quicktime' : 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime';
  const pick = async file => {
    if (!file) return;
    setMsg(''); setPct(0);
    try { const r = await driveUpload(file, kind, setPct); setMsg(''); onDone({ id: r.id, kind: r.kind, image_id: r.image_id }, r.warn); }
    catch (e) { setMsg(e.message); } finally { setPct(null); }
  };
  return (
    <>
      <label className="chip upl">{pct != null ? `Uploading… ${pct}%` : kind === 'reel' ? 'Upload a video' : 'Upload a picture or video'}
        <input type="file" accept={accept} disabled={pct != null} onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {msg && <span className="hint" role="status">{msg}</span>}
    </>
  );
}




// ---------- Calendar: a week of seven days (or the month), each with its category, and drag to reschedule ----------
const out = p => ['Posted', 'Manual'].includes(p.status);
