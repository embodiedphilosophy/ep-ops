'use client';
import { useEffect, useState } from 'react';
import { useView, Composer, blankPost, KINDS } from '../content/SocialEngine';
import { isThisWeekPost, TEXT_TYPES } from '@/lib/ops/socialweek';

// The Composer. Social › Calendar opens it as a popup over the calendar (onClose and onOpen given, sharing the calendar's one read of
// the Weekly Plan); anywhere else it is a page. row=N edits a post; without row it starts a new one (optionally from a picture or words
// carried over from the Library or Sources, or a type or date from the Calendar).
export default function ComposePage({ row, type, date, kind, concept, seeded, plan, onClose, onOpen }) {
  const own = useView(plan ? null : 'plan');
  const [data, reload] = plan || own;
  const [seed, setSeed] = useState(null);
  // A yoga-concept post from the week starts with the week's concept and one of its verses (the verse locked, from the Quote Library)
  const [conceptSeed, setConceptSeed] = useState(concept ? null : false);
  useEffect(() => {
    if (!concept || row) return;
    fetch(`/api/ops/social?${new URLSearchParams({ concept, ...(date && { week: date }) })}`).then(r => r.json()).then(j => setConceptSeed(j.concept ? { caption: j.concept.text, quote_id: j.concept.quote_id } : false)).catch(() => setConceptSeed(false));
  }, [concept, row, date]);
  useEffect(() => { if (seeded) { try { setSeed(JSON.parse(sessionStorage.getItem('ep-social-seed') || 'null')); sessionStorage.removeItem('ep-social-seed'); } catch {} } }, [seeded]);
  // A This Week at EP post is built in its own popup (its template reads the Master Schedule): open that for its Sunday instead
  const tw = row && data?.rows ? data.rows.find(r => r.row === Number(row) && isThisWeekPost(r.values) && /^\d{4}-\d{2}-\d{2}$/.test(r.values.publish_date || '')) : null;
  useEffect(() => { if (tw && onOpen) onOpen({ thisWeek: true, date: tw.values.publish_date }); }, [tw?.row]);
  const popup = !!onClose;
  const wrap = el => popup ? <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="Post" onClick={e => { if (e.target === e.currentTarget) onClose(); }}><div className="ops-se-comp">{el}</div></div> : el;
  if (!data || (concept && !row && conceptSeed === null)) return wrap(<p className="ops-empty">Loading…</p>);
  if (data.error) return wrap(<p className="ops-empty">{data.error}</p>);
  if (tw) return wrap(<p className="ops-empty">This Week at EP is built from the Master Schedule. <a href={`/ops/publish?view=this-week&date=${tw.values.publish_date}`}>Open it</a></p>);
  const posts = data.rows.map(r => ({ ...r.values, status: r.display_status || r.values.status, _row: r.row, _thumb: r.thumb, _src: r.src, _raw: r.values }));
  const recentColourways = posts.filter(x => x.colourway).sort((a, b) => (b.publish_date || '').localeCompare(a.publish_date || '')).map(x => x.colourway);
  const back = popup ? onClose : () => { window.location.href = '/ops/publish'; };
  const added = popup ? () => { reload(); onClose(); } : back;
  const i = row ? posts.findIndex(p => p._row === Number(row)) : -1;
  if (row && i < 0) return wrap(<p className="ops-empty">That post isn’t in the plan any more. {popup ? <button type="button" className="soc-btn small" onClick={onClose}>Back to the calendar</button> : <a href="/ops/publish">Back to the calendar</a>}</p>);
  const nav = to => () => { if (onOpen) onOpen({ row: String(to._row) }); else window.location.href = `/ops/publish?view=compose&row=${to._row}`; };
  if (!row) {
    const p = blankPost(seed || conceptSeed || null);
    if (type) { p.pillar = type; p._raw = { ...p._raw, pillar: type }; p._openTexts = TEXT_TYPES.includes(type); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(date || '')) { p.publish_date = date; p._raw = { ...p._raw, publish_date: date }; }
    // A slot of the preset week can ask for a kind of post (a course clip is a Reel)
    const k = KINDS.find(x => x[0] === kind);
    if (k) { p.media_kind = k[0]; p.platforms = k[2]; p.format = k[3]; p._raw = { ...p._raw, media_kind: k[0], platforms: k[2], format: k[3] }; }
    return <Composer page={!popup} recentColourways={recentColourways} team={data.team || []} key={`new-${seed ? 's' : 'n'}-${type || ''}-${date || ''}-${kind || ''}-${concept || ''}`} p={p} events={data.events || []} canEdit={data.canEdit} canPublish={data.canPublish} onSaved={reload} close={back} onAdded={added} />;
  }
  return <Composer page={!popup} recentColourways={recentColourways} team={data.team || []} key={posts[i]._row} p={posts[i]} events={data.events || []} canEdit={data.canEdit} canPublish={data.canPublish} onSaved={reload}
    prev={i > 0 ? nav(posts[i - 1]) : null} next={i < posts.length - 1 ? nav(posts[i + 1]) : null} close={back} />;
}
