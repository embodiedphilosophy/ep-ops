'use client';
import { useEffect, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';

// Ad Campaigns › Ad creative: upload pictures and videos for whoever builds the ads, sorted by category (Pay What You Can, Lead Campaign,
// Membership Drive, Flagship Launch, Special Event, or one staff add) and then course or program, with a note; they mark each one used or set aside.
// (Dec 19 2026, Jake) Nothing uploads until a category and a course are chosen; the menu along the top is All creative, then one
// drop-down per category listing All and each of its courses. API: /api/ops/ads-uploads (list, add, edit, remove) and ./blob (the file goes straight to Blob).
const API = '/api/ops/ads-uploads';
const IMAGE = ['image/jpeg', 'image/png', 'image/webp'], VIDEO = ['video/mp4', 'video/quicktime', 'video/webm'];
const FILTERS = [['new', 'New'], ['used', 'Used'], ['set_aside', 'Set aside'], ['all', 'All']];
const RATIOS = [['9:16', 9 / 16], ['4:5', 0.8], ['1:1', 1], ['1.91:1', 1.91]];
const day = iso => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }) : '');
const mb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
// The shape it comes in, by the nearest of Meta's four (Ops cuts a picture to all four; a video should already be the shape it's used in)
const shapeOf = (w, h) => (!w || !h ? '' : RATIOS.reduce((b, r) => (Math.abs(w / h - r[1]) < Math.abs(w / h - b[1]) ? r : b))[0]);

// One design in several placements is one row (Dec 19 2026, Jake): files are named like "MR27_Ad02_Inner-limbs_Feed-4x5", so what's left
// once the placement ("_Story-9x16", "_Feed-1x1", "_Link-1.91x1") is taken off says which design it is. A file named any other way is a row of its own.
const PLACE = /[_\s-]+(?:([a-z]+)[_\s-]*)?(\d+(?:\.\d+)?)\s*[x×:]\s*(\d+)$/i;
const ORDER = RATIOS.map(r => r[0]);
const nice = stem => { const parts = stem.split('_'); return (parts.length > 2 && /^[A-Z0-9]{2,8}$/.test(parts[0]) ? parts.slice(1) : parts).join(' · ').replace(/-/g, ' ').replace(/\bAd ?0?(\d+)\b/, (m, n) => `Ad ${n}`); };
function styles(list) {
  const by = new Map();
  for (const u of list) {
    const m = u.kind === 'image' ? String(u.name).match(PLACE) : null;
    const stem = m ? u.name.slice(0, m.index) : u.name, key = `${u.kind}|${m ? stem : u.id}`;
    if (!by.has(key)) by.set(key, { key, label: nice(stem) || (u.kind === 'video' ? 'Video' : 'Picture'), items: [] });
    by.get(key).items.push({ u, word: m?.[1] || '', shape: shapeOf(u.width, u.height) || (m ? `${m[2]}:${m[3]}` : '') });
  }
  return [...by.values()].sort((a, b) => a.label.localeCompare(b.label, 'en', { numeric: true })).map(g => {
    const placed = g.items.slice().sort((a, b) => (ORDER.indexOf(a.shape) + 1 || 9) - (ORDER.indexOf(b.shape) + 1 || 9));
    const label = x => [x.word && x.word[0].toUpperCase() + x.word.slice(1).toLowerCase(), x.shape].filter(Boolean).join(' · ') || 'File';
    // a design made in several placements keeps a place for each of Meta's four, so a missing one shows
    const slots = g.items.length > 1 && g.items[0].u.kind === 'image'
      ? [...ORDER.map(sh => { const x = placed.find(y => y.shape === sh); return x ? { u: x.u, label: label(x) } : { shape: sh, label: sh }; }), ...placed.filter(x => !ORDER.includes(x.shape)).map(x => ({ u: x.u, label: label(x) }))]
      : placed.map(x => ({ u: x.u, label: label(x) }));
    return { key: g.key, label: g.label, items: g.items.map(x => x.u), slots };
  });
}

const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const NEW = '__new__';
const sortKey = (cat, course) => `${cat}\u0001${course}`;

const post = async body => {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'That didn’t work. Try again in a moment.');
  return j;
};
// Width and height, read in the browser before the file goes up
const measure = file => new Promise(res => {
  const url = URL.createObjectURL(file), done = (w, h) => { URL.revokeObjectURL(url); res([w || 0, h || 0]); };
  if (file.type.startsWith('image/')) { const i = new Image(); i.onload = () => done(i.naturalWidth, i.naturalHeight); i.onerror = () => done(); i.src = url; }
  else { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => done(v.videoWidth, v.videoHeight); v.onerror = () => done(); v.src = url; }
});
const base64 = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });

export default function Uploads() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [show, setShow] = useState('new');
  const [view, setView] = useState({ cat: null, course: null }), [menu, setMenu] = useState(''), [sel, setSel] = useState(null);   // what the menu shows (cat null: all creative; course null: all of that category), which drop-down is open, the file whose details are open
  const [cat, setCat] = useState(''), [course, setCourse] = useState(''), [adding, setAdding] = useState(''), [newName, setNewName] = useState('');   // the upload box: category, course, and a name being added ('cat' or 'course')
  const [note, setNote] = useState(''), [going, setGoing] = useState([]), [over, setOver] = useState(false), [msg, setMsg] = useState('');
  const pick = useRef(null);
  const load = async () => {
    const r = await fetch(API).catch(() => null), j = await r?.json().catch(() => ({}));
    if (!r?.ok) { setErr(j?.error || 'Couldn’t read the ad creative just now.'); return; }
    setErr(''); setD(j);
  };
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!menu) return; const shut = e => { if (!e.target.closest?.('.mk-menu')) setMenu(''); }; document.addEventListener('click', shut); return () => document.removeEventListener('click', shut); }, [menu]);
  const ready = !!(cat && course);
  // The plan campaign an upload goes with (the draft picker and the promo pictures still match on it): the plan's own name if one mentions the course
  const campaignFor = c => (d?.campaigns || []).find(x => norm(x).includes(norm(c))) || c;

  const send = async files => {
    const list = [...files];
    if (!list.length || !d) return;
    if (!ready) { setMsg('First choose a category, then the course or program these are for.'); return; }
    setMsg('');
    for (const file of list) {
      const kind = IMAGE.includes(file.type) ? 'image' : VIDEO.includes(file.type) ? 'video' : '';
      const key = `${file.name}-${file.size}-${Math.random()}`;
      const say = text => setGoing(g => [...g.filter(x => x.key !== key), { key, name: file.name, text }]);
      if (!kind) { say('Not a picture or video Ops can take (JPEG, PNG, WebP, MP4, MOV or WebM).'); continue; }
      if (file.size > d.max_mb[kind] * 1048576) { say(`Too big: ${kind === 'video' ? 'videos' : 'pictures'} can be up to ${d.max_mb[kind]} MB.`); continue; }
      say('Uploading…');
      try {
        const [width, height] = await measure(file);
        const base = { action: 'add', name: file.name.replace(/\.[a-z0-9]+$/i, ''), kind, size_bytes: file.size, width, height, for_campaign: campaignFor(course), category: cat, course, note, type: file.type };
        if (d.storage === 'blob') {
          const blob = await upload(`ads-creative/${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`, file, { access: 'public', handleUploadUrl: `${API}/blob`, multipart: file.size > 20 * 1048576 });
          await post({ ...base, url: blob.url });
        } else if (d.storage === 'inline') await post({ ...base, data: await base64(file) });
        else throw new Error('File storage isn’t connected here (BLOB_READ_WRITE_TOKEN).');
        setGoing(g => g.filter(x => x.key !== key));
      } catch (e) { say(e.message || 'That didn’t upload. Try again.'); }
    }
    setShow('new'); setView({ cat, course }); await load();
  };
  // Add a category, or a course within the chosen one, and choose it
  const addName = async () => {
    const name = newName.trim(); if (!name) return;
    try {
      const j = await post(adding === 'cat' ? { action: 'sort', category: name } : { action: 'sort', category: cat, course: name });
      if (adding === 'cat') { setCat(j.added.category); setCourse(''); } else setCourse(j.added.course);
      setAdding(''); setNewName(''); await load();
    } catch (e) { setMsg(e.message); }
  };
  const act = async (body, done) => { try { await post(body); setMsg(done || ''); await load(); } catch (e) { setMsg(e.message); } };

  if (err) return <p className="mk-alert" role="alert">{err}</p>;
  if (!d) return <p className="mk-note">Opening…</p>;
  const sorting = d.sorting || [];
  const catOf = name => sorting.find(c => c.name === name);
  const matching = d.uploads.filter(u => show === 'all' || u.status === show);
  const inSort = (c, k) => matching.filter(u => (u.category || '') === c && (u.course || '') === k);
  // One section per category and course, in the menu's order, then anything not sorted yet (only under All creative)
  const sections = [...sorting.flatMap(c => [...c.courses, ...new Set(matching.filter(u => u.category === c.name && !c.courses.includes(u.course || '')).map(u => u.course || ''))].map(k => ({ cat: c.name, course: k }))),
    ...[...new Set(matching.filter(u => !catOf(u.category || '')).map(u => u.course || ''))].map(k => ({ cat: '', course: k }))]
    .filter(x => inSort(x.cat, x.course).length);
  const shownSecs = sections.filter(x => view.cat === null || (x.cat === view.cat && (view.course === null || x.course === view.course)));
  const designs = list => styles(list).length;
  const countCat = c => designs(matching.filter(u => u.category === c));
  const countCourse = (c, k) => designs(inSort(c, k));
  const title = x => x.cat ? `${x.course || 'No course given'}` : (x.course ? `Not sorted yet: ${x.course}` : 'Not sorted yet');
  const choose = (c, k) => { setView({ cat: c, course: k }); setMenu(''); if (c !== null && k !== null) { setCat(c); setCourse(k); setAdding(''); } else if (c !== null && !cat) setCat(c); };
  // A whole course filed under the wrong category moves in one go, keeping its name
  const moveCourse = (x, to) => { const list = inSort(x.cat, x.course); if (!to || !list.length) return; many(list, u => ({ action: 'edit', id: u.id, category: to, course: x.course }), `Moved ${x.course || 'these'} to ${to}.`).then(() => setView(v => (v.cat === x.cat ? { cat: to, course: v.course } : v))); };
  const moveTo = (list, v) => { const [c, k] = v ? v.split('\u0001') : ['', '']; many(list, u => ({ action: 'edit', id: u.id, category: c, course: k, for_campaign: k ? campaignFor(k) : '' }), k ? `Moved to ${k}.` : 'Moved to Not sorted yet.'); };
  const many = (list, body, done) => (async () => { try { for (const u of list) await post(body(u)); setMsg(done || ''); await load(); } catch (e) { setMsg(e.message); } })();

  return (
    <div className="mk" style={{ gap: 18 }}>
      <section className={`mk-drop${over && ready ? ' over' : ''}${ready ? '' : ' locked'}`} aria-label="Upload ad creative"
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}>
        <header className="top"><b>Upload ad creative</b><span>Pictures and videos for whoever builds the ads. Say what they’re for, then add them.</span></header>
        <div className="with">
          <label><span className="lbl"><span className="step">1</span>Category</span>
            <select value={adding === 'cat' ? NEW : cat} onChange={e => { const v = e.target.value; if (v === NEW) { setAdding('cat'); setNewName(''); } else { setAdding(''); setCat(v); setCourse(''); } }}>
              <option value="">Choose a category…</option>
              {sorting.map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              <option value={NEW}>+ New category…</option>
            </select>
          </label>
          {adding === 'cat' && <span className="mk-add"><input autoFocus value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addName()} placeholder="e.g. Retreats" aria-label="New category name" /><button type="button" className="btn btn-ghost" onClick={addName}>Add</button><button type="button" className="mk-link" onClick={() => setAdding('')}>Cancel</button></span>}
          <label><span className="lbl"><span className="step">2</span>Course or program</span>
            <select value={adding === 'course' ? NEW : course} disabled={!cat || adding === 'cat'} onChange={e => { const v = e.target.value; if (v === NEW) { setAdding('course'); setNewName(''); } else { setAdding(''); setCourse(v); } }}>
              <option value="">{cat ? 'Choose the course or program…' : 'Choose a category first'}</option>
              {(catOf(cat)?.courses || []).map(k => <option key={k} value={k}>{k}</option>)}
              <option value={NEW}>+ Add a new one…</option>
            </select>
          </label>
          {adding === 'course' && <span className="mk-add"><input autoFocus value={newName} onChange={e => setNewName(e.target.value)} onKeyDown={e => e.key === 'Enter' && addName()} placeholder={`A course or program in ${cat}`} aria-label="New course or program" /><button type="button" className="btn btn-ghost" onClick={addName}>Add</button><button type="button" className="mk-link" onClick={() => setAdding('')}>Cancel</button></span>}
          <label>A note for whoever builds the ads<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Use this for the cold audiences; the headline should be about the 28 Dec start." /></label>
        </div>
        <div className={`say${ready ? ' ready' : ''}`}>
          <b>{ready ? 'Drop pictures or videos here' : 'Choose what they’re for first'}</b>
          {ready ? <span>For <strong>{course}</strong> ({cat}). Pictures up to {d.max_mb.image} MB (JPEG, PNG, WebP); Ops cuts each one to Meta’s four shapes when it’s used. Videos up to {d.max_mb.video} MB (MP4, MOV, WebM), ideally already 9:16 or 4:5.</span>
            : <span>Pick a category and then the course or program first. Once both are chosen you can drop files here or press Upload Ad Images. The note and these choices go with everything you upload next; you can move each one afterwards.</span>}
          <button type="button" className="btn btn-primary" onClick={() => pick.current?.click()} disabled={d.storage === 'none' || !ready}>Upload Ad Images</button>
          <input ref={pick} type="file" multiple accept={[...IMAGE, ...VIDEO].join(',')} hidden onChange={e => { send(e.target.files); e.target.value = ''; }} />
          {d.storage === 'none' && <span className="mk-alert">File storage isn’t connected here, so nothing can be uploaded.</span>}
        </div>
      </section>
      {going.length > 0 && <ul className="mk-going" aria-live="polite">{going.map(g => <li key={g.key}><b>{g.name}</b> {g.text}</li>)}</ul>}
      {msg && <p className="mk-note" role="status">{msg}</p>}

      <nav className="mk-orders" aria-label="Show">
        {FILTERS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={show === k ? 'page' : undefined} onClick={e => { e.preventDefault(); setShow(k); }}>{l}{k === 'all' ? '' : ` (${d.counts[k] || 0})`}</a>)}
      </nav>

      <nav className="sf-chips mk-camps" aria-label="Which creative">
        <a href="#all" aria-current={view.cat === null ? 'page' : undefined} onClick={e => { e.preventDefault(); choose(null, null); }}>All creative</a>
        {sorting.map(c => (
          <span key={c.name} className="mk-menu">
            <a href={`#${encodeURIComponent(c.name)}`} aria-haspopup="menu" aria-expanded={menu === c.name} aria-current={view.cat === c.name ? 'page' : undefined}
              onClick={e => { e.preventDefault(); setMenu(menu === c.name ? '' : c.name); }}>{c.nav}{view.cat === c.name && view.course !== null ? `: ${view.course}` : ''} <span aria-hidden="true" className="caret">▾</span></a>
            {menu === c.name && (
              <span className="list" role="menu">
                <button type="button" role="menuitem" aria-current={view.cat === c.name && view.course === null ? 'true' : undefined} onClick={() => choose(c.name, null)}>All <small>{countCat(c.name)}</small></button>
                {c.courses.map(k => <button key={k} type="button" role="menuitem" aria-current={view.cat === c.name && view.course === k ? 'true' : undefined} onClick={() => choose(c.name, k)}>{k} <small>{countCourse(c.name, k)}</small></button>)}
                {c.courses.length === 0 && <span className="none">Nothing here yet. Add a course or program when you upload.</span>}
              </span>)}
          </span>))}
      </nav>

      {shownSecs.length === 0 ? <p className="mk-note">{show === 'new' ? (d.uploads.length ? 'Nothing new: everything uploaded has been used or set aside.' : 'Nothing uploaded yet. Pictures and videos you drop above show here for whoever builds the ads.') : view.cat !== null ? 'Nothing here yet.' : 'Nothing here.'}</p>
        : shownSecs.map(x => { const rows = styles(inSort(x.cat, x.course)), n = rows.reduce((t, r) => t + r.items.length, 0), key = sortKey(x.cat, x.course); return (
        <section key={key} className="mk-cg" aria-label={title(x)}>
          <div className="cg-head">
            <h3 className="mk-h3 cg">{x.cat && <span className="kicker">{x.cat}</span>}{title(x)} <small>{rows.length} {rows.length === 1 ? 'design' : 'designs'}, {n} {n === 1 ? 'file' : 'files'}</small></h3>
            {x.course && <label className="cg-move">In the wrong category? Move all of it to
              <select value="" aria-label={`Move ${x.course} to another category`} onChange={e => moveCourse(x, e.target.value)}>
                <option value="">Choose a category…</option>
                {sorting.filter(c => c.name !== x.cat).map(c => <option key={c.name} value={c.name}>{c.name}</option>)}
              </select>
            </label>}
          </div>
          <ul className="mk-styles">{rows.map(r => {
            const st = [...new Set(r.items.map(u => u.status))], one = st.length === 1 ? st[0] : '';
            const open = r.items.find(u => u.id === sel);
            return (
              <li key={r.key} className={`mk-style${one === 'new' ? ' new' : ''}`}>
                <div className="head">
                  <b>{r.label}</b>
                  <span className={`mk-pill ${one === 'new' ? 'risk' : one === 'used' ? 'ok' : ''}`}>{one === 'used' ? `Used${r.items[0].used_in ? ` in ${r.items[0].used_in}` : ''}` : one === 'new' ? 'New' : one === 'set_aside' ? 'Set aside' : 'Mixed'}</span>
                  <span className="acts">
                    <label className="mv">Move to<select aria-label={`Course or program for ${r.label}`} value={r.items.every(u => u.category === r.items[0].category && u.course === r.items[0].course) && r.items[0].category ? sortKey(r.items[0].category, r.items[0].course) : ''} onChange={e => moveTo(r.items, e.target.value)}>
                      <option value="">Not sorted yet</option>
                      {sorting.map(c => <optgroup key={c.name} label={c.name}>{[...new Set([...c.courses, ...(r.items[0].category === c.name && r.items[0].course && !c.courses.includes(r.items[0].course) ? [r.items[0].course] : [])])].map(k => <option key={k} value={sortKey(c.name, k)}>{k}</option>)}</optgroup>)}
                    </select></label>
                    {one !== 'used' && <button type="button" className="btn btn-ghost" onClick={() => { const w = window.prompt('Which campaign was it used in?', r.items[0].for_campaign || r.items[0].course || ''); if (w !== null) many(r.items, u => ({ action: 'edit', id: u.id, status: 'used', used_in: w }), 'Marked used.'); }}>Mark used</button>}
                    {one === 'new' && <button type="button" className="btn btn-ghost" onClick={() => many(r.items, u => ({ action: 'edit', id: u.id, status: 'set_aside' }), 'Set aside.')}>Set aside</button>}
                    {one !== 'new' && <button type="button" className="mk-link" onClick={() => many(r.items, u => ({ action: 'edit', id: u.id, status: 'new' }), 'Back to new.')}>Back to new</button>}
                  </span>
                </div>
                <div className="slots">{r.slots.map(x => x.u ? (
                  <button key={x.u.id} type="button" className="slot" aria-pressed={sel === x.u.id} title={`${x.u.name}: open its details`} onClick={() => setSel(sel === x.u.id ? null : x.u.id)}>
                    {x.u.kind === 'video' ? <video src={x.u.url} preload="metadata" muted /> : <img src={x.u.url} alt={x.u.name} loading="lazy" />}
                    <span>{x.label}</span>
                  </button>) : <span key={x.label} className="slot gap"><i>No {x.shape}</i><span>{x.label}</span></span>)}
                </div>
                {open && (() => { const u = open, mine = d.director || u.uploaded_by === d.me, shape = shapeOf(u.width, u.height); return (
                  <div className="one">
                    <span className="sub"><b>{u.name}</b> · {u.kind === 'video' ? 'Video' : 'Picture'}{u.width ? ` · ${u.width}×${u.height}${shape ? ` (about ${shape})` : ''}` : ''}{u.size_bytes ? ` · ${mb(u.size_bytes)}` : ''} · from {u.uploaded_by || 'someone'}, {day(u.created_at)}</span>
                    {u.kind === 'video' && <video src={u.url} controls preload="metadata" />}
                    <label>Note<textarea rows={2} defaultValue={u.note} placeholder="No note" onBlur={e => e.target.value !== u.note && act({ action: 'edit', id: u.id, note: e.target.value }, 'Note saved.')} /></label>
                    <span className="acts">
                      <a className="btn btn-ghost" href={u.url} download={u.name} target="_blank" rel="noopener">Download</a>
                      {mine && <button type="button" className="mk-link" onClick={() => confirm(`Remove “${u.name}”? The file is deleted too. Ads already built with it in Meta keep their own copy.`) && act({ action: 'remove', id: u.id }, 'Removed.').then(() => setSel(null))}>Remove</button>}
                    </span>
                  </div>); })()}
              </li>);
          })}</ul>
        </section>); })}
    </div>
  );
}
