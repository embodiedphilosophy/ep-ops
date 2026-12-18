'use client';
import { useEffect, useRef, useState } from 'react';
import { upload } from '@vercel/blob/client';

// Ad Campaigns › Ad creative: upload pictures and videos for whoever builds the ads, with the campaign each is for and a note; they mark
// each one used or set aside. API: /api/ops/ads-uploads (list, add, edit, remove) and ./blob (the file goes straight to Blob).
const API = '/api/ops/ads-uploads';
const IMAGE = ['image/jpeg', 'image/png', 'image/webp'], VIDEO = ['video/mp4', 'video/quicktime', 'video/webm'];
const FILTERS = [['new', 'New'], ['used', 'Used'], ['set_aside', 'Set aside'], ['all', 'All']];
const RATIOS = [['9:16', 9 / 16], ['4:5', 0.8], ['1:1', 1], ['1.91:1', 1.91]];
const day = iso => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }) : '');
const mb = n => (n >= 1048576 ? `${(n / 1048576).toFixed(n >= 10485760 ? 0 : 1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
// The shape it comes in, by the nearest of Meta's four (Ops cuts a picture to all four; a video should already be the shape it's used in)
const shapeOf = (w, h) => (!w || !h ? '' : RATIOS.reduce((b, r) => (Math.abs(w / h - r[1]) < Math.abs(w / h - b[1]) ? r : b))[0]);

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
  const [forC, setForC] = useState(''), [note, setNote] = useState(''), [going, setGoing] = useState([]), [over, setOver] = useState(false), [msg, setMsg] = useState('');
  const pick = useRef(null);
  const load = async () => {
    const r = await fetch(API).catch(() => null), j = await r?.json().catch(() => ({}));
    if (!r?.ok) { setErr(j?.error || 'Couldn’t read the ad creative just now.'); return; }
    setErr(''); setD(j);
  };
  useEffect(() => { load(); }, []);

  const send = async files => {
    const list = [...files];
    if (!list.length || !d) return;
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
        const base = { action: 'add', name: file.name.replace(/\.[a-z0-9]+$/i, ''), kind, size_bytes: file.size, width, height, for_campaign: forC, note, type: file.type };
        if (d.storage === 'blob') {
          const blob = await upload(`ads-creative/${file.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-')}`, file, { access: 'public', handleUploadUrl: `${API}/blob`, multipart: file.size > 20 * 1048576 });
          await post({ ...base, url: blob.url });
        } else if (d.storage === 'inline') await post({ ...base, data: await base64(file) });
        else throw new Error('File storage isn’t connected here (BLOB_READ_WRITE_TOKEN).');
        setGoing(g => g.filter(x => x.key !== key));
      } catch (e) { say(e.message || 'That didn’t upload. Try again.'); }
    }
    setShow('new'); await load();
  };
  const act = async (body, done) => { try { await post(body); setMsg(done || ''); await load(); } catch (e) { setMsg(e.message); } };

  if (err) return <p className="mk-alert" role="alert">{err}</p>;
  if (!d) return <p className="mk-note">Opening…</p>;
  const rows = d.uploads.filter(u => show === 'all' || u.status === show);
  const options = [...new Set([...d.campaigns, ...d.uploads.map(u => u.for_campaign).filter(Boolean)])];

  return (
    <div className="mk" style={{ gap: 18 }}>
      <section className={`mk-drop${over ? ' over' : ''}`} aria-label="Upload ad creative"
        onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}>
        <div className="say">
          <b>Drop pictures or videos here</b>
          <span>Pictures up to {d.max_mb.image} MB (JPEG, PNG, WebP); Ops cuts each one to Meta’s four shapes when it’s used. Videos up to {d.max_mb.video} MB (MP4, MOV, WebM), ideally already 9:16 or 4:5.</span>
          <button type="button" className="btn btn-primary" onClick={() => pick.current?.click()} disabled={d.storage === 'none'}>Choose files</button>
          <input ref={pick} type="file" multiple accept={[...IMAGE, ...VIDEO].join(',')} hidden onChange={e => { send(e.target.files); e.target.value = ''; }} />
          {d.storage === 'none' && <span className="mk-alert">File storage isn’t connected here, so nothing can be uploaded.</span>}
        </div>
        <div className="with">
          <label>For which campaign<select value={forC} onChange={e => setForC(e.target.value)}><option value="">Any campaign</option>{options.map(c => <option key={c}>{c}</option>)}</select></label>
          <label>A note for whoever builds the ads<textarea rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. Use this for the cold audiences; the headline should be about the 28 Dec start." /></label>
          <span className="mk-note">These go with everything you upload next. You can change them on each one afterwards.</span>
        </div>
      </section>
      {going.length > 0 && <ul className="mk-going" aria-live="polite">{going.map(g => <li key={g.key}><b>{g.name}</b> {g.text}</li>)}</ul>}
      {msg && <p className="mk-note" role="status">{msg}</p>}

      <nav className="mk-orders" aria-label="Show">
        {FILTERS.map(([k, l]) => <a key={k} href={`#${k}`} aria-current={show === k ? 'page' : undefined} onClick={e => { e.preventDefault(); setShow(k); }}>{l}{k === 'all' ? '' : ` (${d.counts[k] || 0})`}</a>)}
      </nav>

      {rows.length === 0 ? <p className="mk-note">{show === 'new' ? (d.uploads.length ? 'Nothing new: everything uploaded has been used or set aside.' : 'Nothing uploaded yet. Pictures and videos you drop above show here for whoever builds the ads.') : 'Nothing here.'}</p> : (
        <ul className="mk-cre">{rows.map(u => {
          const mine = d.director || u.uploaded_by === d.me, shape = shapeOf(u.width, u.height);
          return (
            <li key={u.id} className={u.status}>
              <div className="pic">{u.kind === 'video' ? <video src={u.url} controls preload="metadata" /> : <img src={u.url} alt={u.name} loading="lazy" />}</div>
              <div className="body">
                <div className="top"><b>{u.name}</b><span className={`mk-pill ${u.status === 'new' ? 'risk' : u.status === 'used' ? 'ok' : ''}`}>{u.status === 'used' ? `Used${u.used_in ? ` in ${u.used_in}` : ''}` : u.status === 'new' ? 'New' : 'Set aside'}</span></div>
                <span className="sub">{u.kind === 'video' ? 'Video' : 'Picture'}{u.width ? ` · ${u.width}×${u.height}${shape ? ` (about ${shape})` : ''}` : ''}{u.size_bytes ? ` · ${mb(u.size_bytes)}` : ''} · from {u.uploaded_by || 'someone'}, {day(u.created_at)}</span>
                <label>For<select value={u.for_campaign} onChange={e => act({ action: 'edit', id: u.id, for_campaign: e.target.value })}><option value="">Any campaign</option>{options.map(c => <option key={c}>{c}</option>)}</select></label>
                <label>Note<textarea rows={2} defaultValue={u.note} placeholder="No note" onBlur={e => e.target.value !== u.note && act({ action: 'edit', id: u.id, note: e.target.value }, 'Note saved.')} /></label>
                <div className="acts">
                  <a className="btn btn-ghost" href={u.url} download={u.name} target="_blank" rel="noopener">Download</a>
                  {u.status !== 'used' && <button type="button" className="btn btn-ghost" onClick={() => { const w = window.prompt('Which campaign was it used in?', u.for_campaign || ''); if (w !== null) act({ action: 'edit', id: u.id, status: 'used', used_in: w }, 'Marked used.'); }}>Mark used</button>}
                  {u.status === 'new' && <button type="button" className="btn btn-ghost" onClick={() => act({ action: 'edit', id: u.id, status: 'set_aside' }, 'Set aside.')}>Set aside</button>}
                  {u.status !== 'new' && <button type="button" className="mk-link" onClick={() => act({ action: 'edit', id: u.id, status: 'new' }, 'Back to new.')}>Back to new</button>}
                  {mine && <button type="button" className="mk-link" onClick={() => confirm(`Remove “${u.name}”? The file is deleted too. Ads already built with it in Meta keep their own copy.`) && act({ action: 'remove', id: u.id }, 'Removed.')}>Remove</button>}
                </div>
              </div>
            </li>);
        })}</ul>)}
    </div>
  );
}
