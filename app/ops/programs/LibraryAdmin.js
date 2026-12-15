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
