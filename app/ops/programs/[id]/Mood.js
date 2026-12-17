'use client';
import { useRef, useState } from 'react';
import { paletteOf, noRights, SIZES } from '@/lib/ops/mood';

const COLOURS = ['#20302A', '#A5432A', '#D9B26A', '#E9DCC5', '#8E9C8A'];
const dataUrl = file => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });

// Step 4 · Mood board: pictures (uploaded, pasted as a link, or picked from the Image Library) and colours. Each change saves as it is made.
export default function Mood({ series, start, startUpdated, editable }) {
  const [tiles, setTiles] = useState(start.tiles), [ready, setReady] = useState(start.ready), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState('');
  const [sel, setSel] = useState(''), [link, setLink] = useState(''), [lib, setLib] = useState(null), [q, setQ] = useState(''), [hex, setHex] = useState('#A5432A'), [drag, setDrag] = useState(false);
  const file = useRef(null);
  const save = async (nextTiles, nextReady) => {
    const changes = {}; if (nextTiles) changes.mood = nextTiles; if (nextReady != null) changes.ready = nextReady;
    setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'mood', series, changes, before: upd }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (res?.ok) { setUpd(j.updated_at || ''); setMsg('Saved'); return true; }
    setMsg(j?.error || 'Couldn’t save.'); return false;
  };
  const put = next => { setTiles(next); if (editable) save(next, null); };
  const addImage = (url, label = '') => put([...tiles, { id: `m${Date.now().toString(36)}${tiles.length}`, kind: 'image', url, hex: '', label, rights: '' }]);
  const upload = async files => {
    for (const f of [...files]) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setMsg('Send JPEG, PNG or WebP pictures.'); continue; }
      const res = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'upload', data: await dataUrl(f), slug: series }) }).catch(() => null);
      const j = await res?.json().catch(() => ({}));
      if (res?.ok && j.url) addImage(j.url, f.name.replace(/\.[a-z]+$/i, '')); else setMsg(j?.error || 'Couldn’t upload that picture.');
    }
  };
  const openLib = async () => {
    setLib('loading');
    const j = await (await fetch(`/api/ops/landing?images=${encodeURIComponent(q)}`).catch(() => null))?.json().catch(() => ({}));
    setLib(j?.images || []);
  };
  const cur = tiles.find(t => t.id === sel);
  const patch = p => setTiles(tiles.map(t => (t.id === sel ? { ...t, ...p } : t)));
  const pal = paletteOf(tiles), miss = noRights(tiles);
  return (
    <>
    <section className="pf-panel pk pk-pic">
      <div className="pk-top"><div><h2>Pictures <span className="pk-new">NEW</span></h2><p>The mood board, and ad pictures made from it</p></div>
        <div className="pk-acts"><button type="button" className="pk-btn" disabled title="The picture maker is switched off for now">Make 5 more</button>
          <button type="button" className="pk-send" disabled title="Nothing to send yet">Send to Build ads</button></div></div>
      <div className="pk-cols"><div className="pk-left">
      <div className="pk-hd"><h2>Mood board · {tiles.length}</h2>
        {editable && <button type="button" className={`pk-ready${ready ? ' on' : ''}`} aria-pressed={ready} onClick={async () => { const n = !ready; if (await save(null, n)) setReady(n); }}>{ready ? 'Board ready ✓' : 'Mark the board ready'}</button>}</div>
      <div className="pk-grid">
        {tiles.length === 0 && <p className="pk-none">Nothing on the board yet.</p>}
        {tiles.map(t => (
          <button type="button" key={t.id} className={`pk-tile${sel === t.id ? ' on' : ''}`} style={t.kind === 'colour' ? { background: t.hex } : { backgroundImage: `url(${t.url})` }} onClick={() => setSel(sel === t.id ? '' : t.id)}
            aria-label={t.label || (t.kind === 'colour' ? t.hex : 'Picture')}>
            <span>{t.label || (t.kind === 'colour' ? t.hex : 'No name yet')}</span>{t.kind === 'image' && !t.rights && <i title="Rights not noted yet">!</i>}</button>))}
      </div>
      {cur && (
        <div className="pk-edit">
          <input className="pf-in" aria-label="Name" placeholder="A few words for what this is" value={cur.label} disabled={!editable} onChange={e => patch({ label: e.target.value })} onBlur={() => editable && save(tiles, null)} />
          {cur.kind === 'image' && <input className="pf-in" aria-label="Rights" placeholder="Rights: ours, licensed (where), the teacher’s own…" value={cur.rights} disabled={!editable} onChange={e => patch({ rights: e.target.value })} onBlur={() => editable && save(tiles, null)} />}
          {editable && <button type="button" className="pk-x" onClick={() => { put(tiles.filter(t => t.id !== sel)); setSel(''); }}>Remove</button>}
        </div>)}
      {editable && (
        <div className={`pk-drop${drag ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={e => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
          <span>Drop files here, <button type="button" className="pk-link" onClick={() => file.current?.click()}>choose files</button>, paste a link, or <button type="button" className="pk-link" onClick={openLib}>pick from the EP image library</button></span>
          <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden aria-label="Choose pictures" onChange={e => { upload(e.target.files); e.target.value = ''; }} />
          <div className="pk-paste"><input className="pf-in" aria-label="Picture link" placeholder="https://…" value={link} onChange={e => setLink(e.target.value)} />
            <button type="button" className="pk-btn" onClick={() => { if (link.trim()) { addImage(link.trim()); setLink(''); } }}>Add the link</button></div>
        </div>)}
      {lib && (
        <div className="pk-lib"><div className="pk-paste"><input className="pf-in" aria-label="Search the library" placeholder="Search the image library" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && openLib()} />
          <button type="button" className="pk-btn" onClick={openLib}>Search</button><button type="button" className="pk-btn" onClick={() => setLib(null)}>Close</button></div>
          {lib === 'loading' ? <p className="pk-none">Looking…</p> : lib.length === 0 ? <p className="pk-none">Nothing found.</p>
            : <div className="pk-libgrid">{lib.map(im => <button type="button" key={im.id} className="pk-li" style={{ backgroundImage: `url(${im.url})` }} title={im.name} aria-label={`Add ${im.name}`} onClick={() => addImage(im.url, im.name.replace(/\.[a-z]+$/i, ''))} />)}</div>}
        </div>)}
      {editable && (
        <div className="pk-col"><b>Add a colour</b>
          {COLOURS.map(c => <button type="button" key={c} className="pk-sw" style={{ background: c }} aria-label={`Colour ${c}`} onClick={() => setHex(c)} />)}
          <input type="color" aria-label="Pick a colour" value={hex} onChange={e => setHex(e.target.value)} />
          <button type="button" className="pk-btn" onClick={() => put([...tiles, { id: `m${Date.now().toString(36)}${tiles.length}`, kind: 'colour', hex: hex.toUpperCase(), url: '', label: '', rights: '' }])}>Add to the board</button></div>)}
      <div className="pk-pal"><b>Palette drawn from the board</b>{pal.length ? pal.map(c => <span key={c} className="pk-sw" style={{ background: c }} title={c} />) : <span className="pk-mute">Add colours above</span>}
        <span className="pk-mute">· used by the landing page and ad images</span></div>
      </div>
      <div className="pk-right"><div className="pk-empty"><b>No ad pictures yet</b><p>Once the picture maker is switched on, each picture made from the mood board appears here in the four sizes, with Approve, Revise and Edit words. Nothing is made or sent today.</p></div></div></div>
      <div className="pk-sizes"><b>Image sizes made from the board:</b> {SIZES} Rights noted on every image <span className="miss">EASY TO FORGET</span>
        {miss > 0 && <span className="pk-warn"> · {miss} picture{miss === 1 ? ' is' : 's are'} still missing rights</span>}</div>
      {msg && <span className="pk-msg" role="status">{msg}</span>}
    </section>
    <div className="pk-notes">
      <div className="pk-note"><b>Where approved pictures go</b><p>Campaigns › Build ads: each approved picture becomes a creative with all four sizes filled, the same shape Build ads already uses. Social Media: added to the library, ready for the program’s countdown posts.</p></div>
      <div className="pk-note"><b>What is new</b><p>Today Build ads crops pictures that already exist into the four sizes; nothing makes a new picture, and laying words over a picture needs an image generator Ops doesn’t have. This section adds the mood board and that generator.</p></div>
    </div>
    </>);
}
