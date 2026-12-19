'use client';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LIBRARY_LEVELS, LIBRARY_ACCESS } from '@/lib/ops/library';

// Website › Course Library (the folds under the list): the topic order, an item only for the Library, and the one-time move off the old sheets.
async function call(body) {
  const res = await fetch('/api/ops/library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  if (!res?.ok) throw new Error(j?.error || 'Couldn’t do that. Try again.');
  return j;
}

export function TopicOrder({ initial = [] }) {
  const [list, setList] = useState(initial), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [add, setAdd] = useState('');
  const move = (i, d) => setList(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = async () => { setBusy(true); setMsg(''); try { const j = await call({ action: 'library_topics', topics: list }); setList(j.topics); setMsg(j.note); } catch (e) { setMsg(e.message); } setBusy(false); };
  return (
    <div className="ops-lib-order">
      <ol>{list.map((t, i) => (
        <li key={t}><span>{t}</span>
          <span className="bar"><button type="button" className="chip" aria-label={`Move ${t} up`} disabled={i === 0 || busy} onClick={() => move(i, -1)}>↑</button>
            <button type="button" className="chip" aria-label={`Move ${t} down`} disabled={i === list.length - 1 || busy} onClick={() => move(i, 1)}>↓</button>
            <button type="button" className="chip" aria-label={`Take ${t} off the list`} disabled={busy} onClick={() => setList(l => l.filter(x => x !== t))}>✕</button></span></li>))}</ol>
      <form className="inline" onSubmit={e => { e.preventDefault(); const t = add.trim(); if (t && !list.includes(t)) setList(l => [...l, t]); setAdd(''); }}>
        <input value={add} onChange={e => setAdd(e.target.value)} placeholder="Add a topic" aria-label="Add a topic" />
        <button type="submit" className="chip">Add</button>
      </form>
      <p className="hint">A topic with nothing in it doesn’t show in Circle. One that isn’t in this list goes at the end.</p>
      <button type="button" className="chip primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save the order'}</button>
      {msg && <span className="hint" role="status"> {msg}</span>}
    </div>
  );
}

const FIELDS = [['title', 'Title', 'text', ''], ['library_topic', 'Topic', 'text', 'e.g. Tantra'], ['library_url', 'Link for members', 'url', 'https://ss.embodiedphilosophy.com/c/…'], ['library_label', 'Badge', 'text', 'e.g. Learning pathway'], ['teachers', 'Teachers', 'text', 'Names, comma-separated']];
export function AddLibraryItem({ topics = [] }) {
  const router = useRouter(), sending = useRef(false);
  const [v, setV] = useState({ library_level: 'Foundations', library_access: '' }), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    if (sending.current) return;
    sending.current = true; setBusy(true); setMsg('');
    try { const j = await call({ action: 'library_add', ...v }); setMsg(j.note); setV({ library_level: 'Foundations', library_access: '' }); router.refresh(); }
    catch (e) { setMsg(e.message); }
    sending.current = false; setBusy(false);
  };
  return (
    <form className="ops-edit" onSubmit={e => { e.preventDefault(); go(); }}>
      {FIELDS.map(([k, l, t, ph]) => (
        <div key={k} className="row"><label htmlFor={`li-${k}`}>{l}</label>
          <input id={`li-${k}`} type={t} value={v[k] || ''} placeholder={ph} list={k === 'library_topic' ? 'li-topics' : undefined} disabled={busy} onChange={e => setV(s => ({ ...s, [k]: e.target.value }))} /></div>))}
      <div className="row"><label htmlFor="li-level">Level</label>
        <select id="li-level" value={v.library_level} disabled={busy} onChange={e => setV(s => ({ ...s, library_level: e.target.value }))}>{LIBRARY_LEVELS.map(l => <option key={l} value={l}>{l}</option>)}</select></div>
      <div className="row"><label htmlFor="li-access">Who sees it</label>
        <select id="li-access" value={v.library_access} disabled={busy} onChange={e => setV(s => ({ ...s, library_access: e.target.value }))}>{LIBRARY_ACCESS.filter(([k]) => k).map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="">Everyone</option></select></div>
      <datalist id="li-topics">{topics.map(t => <option key={t} value={t} />)}</datalist>
      <div className="bar"><button type="submit" className="chip primary" disabled={busy}>{busy ? 'Adding…' : 'Add to the Library'}</button>{msg && <span className="hint" role="status">{msg}</span>}</div>
    </form>
  );
}

// Once: the old "Library Items" and "Library Topics" sheets onto the catalog. A preview first; nothing changes until "Move them".
const WHAT = { set: 'Gets its Library topic', create: 'New, Library only', 'library-only': 'Library only (not on the website)', hide: 'Kept out of the Library' };
export function MoveOldLibrary() {
  const router = useRouter();
  const [plan, setPlan] = useState(null), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const run = async apply => {
    if (apply && !confirm(`Move ${plan.actions.length} items onto the Course Library? The Library in Circle then reads only the catalog. The old sheets are kept as they are.`)) return;
    setBusy(apply ? 'move' : 'look'); setMsg('');
    try { const j = await call({ action: 'library_move', apply }); setPlan(j.plan); if (j.done) { setMsg(j.note); router.refresh(); } }
    catch (e) { setMsg(e.message); }
    setBusy('');
  };
  return (
    <section className="ops-col ops-lib-move" aria-label="Move the old Library sheets">
      <h2>Move the old Library sheets onto the Course Library</h2>
      <p className="ops-more">The Library in Circle still reads the old “Library Items” and “Library Topics” sheets, with Circle’s courses. This copies what they say onto Course Library entries (topic, level, badge, who sees it), keeps everyone’s stars, and makes a Library-only entry for anything that isn’t a course on the website. Look first; nothing changes until you press Move them.</p>
      <div className="bar">
        <button type="button" className="chip" disabled={!!busy} onClick={() => run(false)}>{busy === 'look' ? 'Looking…' : plan ? 'Look again' : 'Show what would move'}</button>
        {plan && !msg && <button type="button" className="chip primary" disabled={!!busy || !plan.actions.length} onClick={() => run(true)}>{busy === 'move' ? 'Moving…' : `Move them (${plan.actions.length})`}</button>}
      </div>
      {msg && <p className="ops-note" role="status">{msg}</p>}
      {plan && <>
        <p className="hint">Read {plan.from.items} rows of Library Items, {plan.from.topics} of Library Topics, {plan.from.spaces} Circle spaces and {plan.from.listings} Course Library entries. Topics in order: {plan.topics.join(' · ') || 'none'}.</p>
        {plan.unmatched?.length > 0 && <p className="ops-note">{plan.unmatched.length} Library Topics row{plan.unmatched.length === 1 ? '' : 's'} found nothing to file, so {plan.unmatched.length === 1 ? 'it' : 'they'} won’t move: {plan.unmatched.join(' · ')}. Their Circle space may be gone or renamed; add them afterwards as items only for the Library if they’re still wanted.</p>}
        <ul className="ops-my-grid">{plan.actions.map(a => <li key={a.id + a.action}><span>{a.title} <span className="sub">from {a.source}</span></span><b>{WHAT[a.action]}{a.topic ? ` · ${a.topic}` : ''}</b></li>)}</ul>
      </>}
    </section>
  );
}

// Re-sort into the categories, kinds and topics of Dec 19 2026 (Jake). Ops suggests each course's category, kind and topics; staff
// check and change them here, tick the ones to save, and save them together. Nothing changes until "Save the ticked ones".
const SHOW_RESORT = [['changed', 'Suggested changes'], ['all', 'Every course']];
export function Resort() {
  const router = useRouter();
  const [rows, setRows] = useState(null), [ch, setCh] = useState(null), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const [view, setView] = useState('changed'), [cat, setCat] = useState('');
  const look = async () => {
    setBusy('look'); setMsg('');
    try { const j = await call({ action: 'resort_look' }); setCh(j.choices); setRows(j.rows.map(r => ({ ...r, tick: r.changed }))); }
    catch (e) { setMsg(e.message); }
    setBusy('');
  };
  const edit = (id, k, v) => setRows(rs => rs.map(r => r.id === id ? { ...r, [k]: v, tick: k === 'tick' ? v : true } : r));
  const ticked = (rows || []).filter(r => r.tick);
  const apply = async () => {
    if (!ticked.length || !confirm(`Save the new category, kind and topics for ${ticked.length} course${ticked.length === 1 ? '' : 's'}? Live ones change on the website now.`)) return;
    setBusy('save'); setMsg('');
    try { const j = await call({ action: 'resort_apply', rows: ticked.map(({ id, programme, kind, topics }) => ({ id, programme, kind, topics })) }); setMsg(j.note); setRows(null); router.refresh(); }
    catch (e) { setMsg(e.message); }
    setBusy('');
  };
  const name = k => (ch?.programmes.find(p => p[0] === k) || [])[1] || k || 'none';
  const shown = (rows || []).filter(r => (view === 'all' || r.changed) && (!cat || r.programme === cat));
  return (
    <div className="ops-resort">
      <div className="bar">
        <button type="button" className="chip" disabled={!!busy} onClick={look}>{busy === 'look' ? 'Looking…' : rows ? 'Suggest again' : 'Suggest for every course'}</button>
        {rows && <button type="button" className="chip primary" disabled={!!busy || !ticked.length} onClick={apply}>{busy === 'save' ? 'Saving…' : `Save the ticked ones (${ticked.length})`}</button>}
      </div>
      {msg && <p className="ops-note" role="status">{msg}</p>}
      {rows && <>
        <nav className="ops-filters" aria-label="Which courses">
          {SHOW_RESORT.map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={view === k} onClick={() => setView(k)}>{l} <span className="chipn mono">{k === 'all' ? rows.length : rows.filter(r => r.changed).length}</span></button>)}
          <select aria-label="Only this category" value={cat} onChange={e => setCat(e.target.value)}><option value="">Every category</option>{ch.programmes.map(([k, l]) => <option key={k} value={k}>{l} ({rows.filter(r => r.programme === k).length})</option>)}</select>
        </nav>
        {!shown.length && <p className="hint">Nothing to show here. Every course is already sorted this way.</p>}
        <ul className="ops-resort-list">{shown.map(r => (
          <li key={r.id} className={r.tick ? 'on' : ''}>
            <label className="tick"><input type="checkbox" checked={!!r.tick} onChange={e => edit(r.id, 'tick', e.target.checked)} /><b>{r.title}</b>{r.status === 'published' && <span className="chip-pine">Live</span>}</label>
            <p className="was">Now: {name(r.before.programme)} · {r.before.kind || 'no kind'} · {r.before.topics.join(', ') || 'no topics'}{r.why.length ? <> — <i>{r.why.join('; ')}</i></> : null}</p>
            <div className="pick">
              <label>Category<select value={r.programme} onChange={e => edit(r.id, 'programme', e.target.value)}><option value="">Choose…</option>{ch.programmes.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Kind<select value={r.kind} onChange={e => edit(r.id, 'kind', e.target.value)}><option value="">Choose…</option>{ch.kinds.map(k => <option key={k}>{k}</option>)}</select></label>
            </div>
            <div className="ops-chips" role="group" aria-label={`Topics for ${r.title}`}>
              {ch.topics.map(t => { const on = r.topics.includes(t); return <button key={t} type="button" className={`ops-chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => edit(r.id, 'topics', on ? r.topics.filter(x => x !== t) : ch.topics.filter(x => x === t || r.topics.includes(x)))}>{t}</button>; })}
            </div>
          </li>))}</ul>
      </>}
    </div>
  );
}
