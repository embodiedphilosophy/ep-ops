'use client';
// "Add in bulk": many pictures, videos or quotes at once, with the details they share, kept together as a set in the order they're
// arranged, so a run of posts (a week of Meditation Resolution pictures, say) can go out one after the other. Opened from the
// Library and from the picture picker in the post builder. Pictures go to Drive one by one, then all land in the Image Library
// together (upload route, step 'register'); quotes go to the Quote Library (/api/ops/social/quotes).
import { useEffect, useMemo, useState } from 'react';
import { driveUpload } from '../content/SocialEngine';
import './social.css';

const ACCEPT = 'image/jpeg,image/png,image/webp,video/mp4,video/quicktime';
const isVideo = f => /^video\//.test(f.type);

// Pasted quotes → [{ quote, author, work, themes }]. Two ways to paste:
//  · rows copied from a spreadsheet (tabs between columns): quote, author, work, themes
//  · plain text, quotes separated by an empty line; a last line starting with — or - or ~ gives "Author, Work" for that quote
export function parseQuotes(text) {
  const t = String(text || '').replace(/\r/g, '').trim();
  if (!t) return [];
  if (t.split('\n').some(l => l.includes('\t'))) {
    return t.split('\n').map(l => l.split('\t').map(c => c.trim().replace(/^"(.*)"$/s, '$1'))).filter(c => c[0])
      .filter((c, i) => !(i === 0 && /^quote$/i.test(c[0])))
      .map(([quote, author = '', work = '', themes = '']) => ({ quote, author, work, themes }));
  }
  return t.split(/\n\s*\n/).map(block => {
    const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
    let author = '', work = '';
    const last = lines[lines.length - 1] || '';
    if (lines.length > 1 && /^(—|–|-{1,2}|~)\s*\S/.test(last)) {
      lines.pop();
      const by = last.replace(/^(—|–|-{1,2}|~)\s*/, ''), i = by.indexOf(',');
      [author, work] = i < 0 ? [by, ''] : [by.slice(0, i).trim(), by.slice(i + 1).trim()];
    }
    const quote = lines.join('\n').replace(/^[“"']\s*/, '').replace(/\s*[”"']$/, '');
    return { quote, author, work, themes: '' };
  }).filter(q => q.quote);
}

export default function BulkAdd({ onClose, onDone, start = 'files' }) {
  const [tab, setTab] = useState(start);
  const [facets, setFacets] = useState(null);
  useEffect(() => { fetch('/api/ops/social?view=art&offset=0').then(r => r.json()).then(j => setFacets(j.facets || {})).catch(() => setFacets({})); }, []);
  const sets = facets?.sets || [], styles = facets?.styles || [], programs = facets?.program || [];

  return (
    <div className="ops-se-modal" role="dialog" aria-modal="true" aria-label="Add in bulk" onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
      <div className="ops-se-comp ba">
        <header className="pm-head">
          <div><span className="eyebrow">Library</span><h2>Add in bulk</h2>
            <p className="sub">Add many pictures, videos or quotes at once. Give them a set name and they stay together in the order you put them in, so they can be posted one after the other.</p></div>
          <button type="button" className="soc-btn small" onClick={onClose} aria-label="Close">Close</button>
        </header>
        <div className="soc-seg" role="tablist">
          <button type="button" role="tab" aria-pressed={tab === 'files'} aria-selected={tab === 'files'} onClick={() => setTab('files')}>Pictures &amp; videos</button>
          <button type="button" role="tab" aria-pressed={tab === 'quotes'} aria-selected={tab === 'quotes'} onClick={() => setTab('quotes')}>Quotes</button>
        </div>
        <datalist id="ba-sets">{sets.map(s => <option key={s.name} value={s.name} />)}</datalist>
        {tab === 'files' ? <Files styles={styles} programs={programs} onDone={onDone} /> : <Quotes onDone={onDone} />}
      </div>
    </div>
  );
}

function SetField({ value, onChange, hint }) {
  return (
    <label className="ba-f"><span>Set name <small>optional</small></span>
      <input list="ba-sets" value={value} onChange={e => onChange(e.target.value)} placeholder="e.g. Meditation Resolution 2027" />
      <small className="hint">{hint}</small></label>
  );
}

function Files({ styles, programs, onDone }) {
  const [items, setItems] = useState([]); // { key, file, url, status: '' | 'uploading' | 'done' | 'error', pct, msg, id, kind, meta }
  const [meta, setMeta] = useState({ set_name: '', program: '', style: '', deity: '' });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [over, setOver] = useState(false);
  useEffect(() => () => items.forEach(i => URL.revokeObjectURL(i.url)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const add = files => {
    const ok = [...files].filter(f => ACCEPT.split(',').includes(f.type)), bad = files.length - ok.length;
    setItems(list => [...list, ...ok.map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, url: URL.createObjectURL(file), status: '', pct: 0 }))]);
    setMsg(bad ? `${bad} file${bad === 1 ? ' isn’t' : 's aren’t'} a JPG, PNG, WebP picture or an MP4/MOV video, so ${bad === 1 ? 'it was' : 'they were'} left out.` : '');
  };
  const move = (i, d) => setItems(l => { const j = i + d; if (j < 0 || j >= l.length) return l; const c = [...l]; [c[i], c[j]] = [c[j], c[i]]; return c; });
  const drop = i => setItems(l => { URL.revokeObjectURL(l[i].url); return l.filter((_, k) => k !== i); });
  const set = (i, ch) => setItems(l => l.map((x, k) => k === i ? { ...x, ...ch } : x));
  const famOf = st => styles.find(f => f.styles.some(x => x.name === st))?.name || '';
  const pics = items.filter(i => !isVideo(i.file)).length, vids = items.length - pics;

  const upload = async () => {
    setBusy(true); setMsg('');
    const done = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.status === 'done') { done.push(it.meta); continue; }
      set(i, { status: 'uploading', pct: 0, msg: '' });
      try {
        const r = await driveUpload(it.file, 'single', pct => set(i, { pct }), { defer: true });
        const m = { id: r.id, kind: r.kind, name: it.file.name, ...(r.m || {}) };
        set(i, { status: 'done', pct: 100, meta: m, msg: r.warn.join(' ') }); done.push(m);
      } catch (e) { set(i, { status: 'error', msg: e.message }); }
    }
    const failed = items.length - done.length;
    if (!done.length) { setBusy(false); setMsg('Nothing was uploaded. Check the messages beside each file and try again.'); return; }
    const res = await fetch('/api/ops/social/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ step: 'register', files: done, meta: { ...meta, style_family: famOf(meta.style) } }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) { setMsg(j.error || 'The files are in Drive but couldn’t be added to the library. Press “Add” again to retry.'); return; }
    setMsg(`Added ${done.length} file${done.length === 1 ? '' : 's'}${j.set_name ? ` to “${j.set_name}”` : ''}.${failed ? ` ${failed} didn’t upload: see the messages and try those again.` : ''}`);
    if (!failed) { setItems([]); onDone?.({ kind: 'files', set: j.set_name, files: j.files }); }
  };

  return (
    <div className="ba-body">
      <div className={`ba-drop${over ? ' over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={e => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
        <p>Drag pictures and videos here, or</p>
        <label className="soc-btn">Choose files<input type="file" multiple accept={ACCEPT} disabled={busy} onChange={e => { add(e.target.files); e.target.value = ''; }} /></label>
        <small className="hint">Art only: pictures with words on them (titles, dates, adverts) don’t belong in the library.</small>
      </div>
      {items.length > 0 && <>
        <p className="hint">{pics} picture{pics === 1 ? '' : 's'}{vids ? `, ${vids} video${vids === 1 ? '' : 's'}` : ''}, in this order. Use the arrows to change it: the top one is posted first.</p>
        <ol className="ba-list">{items.map((it, i) => (
          <li key={it.key} className={it.status}>
            <span className="n mono">{i + 1}</span>
            {isVideo(it.file) ? <video src={it.url} muted preload="metadata" /> : <img src={it.url} alt="" />}
            <span className="nm"><b>{it.file.name}</b>
              <small>{it.status === 'uploading' ? `Uploading… ${it.pct}%` : it.status === 'done' ? 'In Drive' : it.status === 'error' ? it.msg : `${(it.file.size / 1e6).toFixed(1)} MB`}{it.status === 'done' && it.msg ? ` · ${it.msg}` : ''}</small></span>
            <span className="acts">
              <button type="button" className="soc-btn small" disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${it.file.name} up`}>↑</button>
              <button type="button" className="soc-btn small" disabled={busy || i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${it.file.name} down`}>↓</button>
              <button type="button" className="soc-btn small" disabled={busy} onClick={() => drop(i)} aria-label={`Remove ${it.file.name}`}>✕</button>
            </span>
          </li>))}</ol>
        <fieldset className="ba-meta"><legend>For all of them</legend>
          <SetField value={meta.set_name} onChange={v => setMeta({ ...meta, set_name: v })} hint="Adding to a set that already exists puts these after the ones it has." />
          <label className="ba-f"><span>Program <small>optional</small></span><input list="ba-programs" value={meta.program} onChange={e => setMeta({ ...meta, program: e.target.value })} placeholder="e.g. Meditation Resolution" />
            <datalist id="ba-programs">{programs.map(p => <option key={p.name} value={p.name} />)}</datalist></label>
          <label className="ba-f"><span>Style <small>optional</small></span>
            <select value={meta.style} onChange={e => setMeta({ ...meta, style: e.target.value })}><option value="">Not sorted yet</option>
              {styles.filter(f => f.name !== 'Not sorted yet').map(f => <optgroup key={f.name} label={f.name}>{f.styles.filter(x => x.name !== 'Not sorted yet').map(x => <option key={x.name} value={x.name}>{x.name}</option>)}</optgroup>)}</select></label>
          <label className="ba-f"><span>Deity <small>optional</small></span><input value={meta.deity} onChange={e => setMeta({ ...meta, deity: e.target.value })} placeholder="e.g. Śiva" /></label>
        </fieldset>
        <div className="row"><button type="button" className="soc-btn primary" disabled={busy || !items.length} onClick={upload}>{busy ? 'Adding…' : `Add ${items.length} to the library`}</button></div>
      </>}
      {msg && <p className="hint" role="status">{msg}</p>}
    </div>
  );
}

function Quotes({ onDone }) {
  const [text, setText] = useState('');
  const [d, setD] = useState({ set_name: '', author: '', work: '', themes: '' });
  const [verified, setVerified] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const parsed = useMemo(() => parseQuotes(text), [text]);
  const list = parsed.map(q => ({ ...q, author: q.author || d.author, work: q.work || d.work, themes: q.themes || d.themes }));
  const noAuthor = list.filter(q => !q.author).length;
  const save = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/social/quotes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ quotes: list, set_name: d.set_name, verified }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) { setMsg(j.error || 'The quotes couldn’t be added. Try again.'); return; }
    setMsg(`Added ${j.added} quote${j.added === 1 ? '' : 's'}${d.set_name ? ` to “${d.set_name}”` : ''}.${j.skipped ? ` ${j.skipped} ${j.skipped === 1 ? 'was' : 'were'} already in the library, so ${j.skipped === 1 ? 'it was' : 'they were'} left out.` : ''}${verified ? '' : ' They’re marked as not checked yet: tick “verified” in Quotes & captions once each has been checked against its source.'}`);
    setText(''); onDone?.({ kind: 'quotes', set: d.set_name, ids: j.ids });
  };
  return (
    <div className="ba-body">
      <label className="ba-f wide"><span>Paste the quotes</span>
        <textarea rows={10} value={text} onChange={e => setText(e.target.value)} placeholder={'One quote per paragraph, with an empty line between them. End a quote with a line like\n— Abhinavagupta, Tantrāloka\nto say who wrote it.\n\nOr paste rows straight from a spreadsheet: quote, author, work, themes.'} /></label>
      <fieldset className="ba-meta"><legend>For any quote that doesn’t say</legend>
        <SetField value={d.set_name} onChange={v => setD({ ...d, set_name: v })} hint="Quotes without a work of their own are filed under the set's name, so the set shows as one group in the post builder." />
        <label className="ba-f"><span>Author</span><input value={d.author} onChange={e => setD({ ...d, author: e.target.value })} placeholder="e.g. Jacob Kyle" /></label>
        <label className="ba-f"><span>Work <small>book, article or talk</small></span><input value={d.work} onChange={e => setD({ ...d, work: e.target.value })} /></label>
        <label className="ba-f"><span>Themes <small>optional</small></span><input value={d.themes} onChange={e => setD({ ...d, themes: e.target.value })} placeholder="e.g. meditation, saṃyama" /></label>
      </fieldset>
      {list.length > 0 && <>
        <p className="hint">{list.length} quote{list.length === 1 ? '' : 's'}, in this order{noAuthor ? `. ${noAuthor} still need${noAuthor === 1 ? 's' : ''} an author: fill in Author above.` : '.'}</p>
        <ol className="ba-quotes">{list.map((q, i) => <li key={i}><q>{q.quote}</q><small>{[q.author || 'No author yet', q.work].filter(Boolean).join(', ')}</small></li>)}</ol>
        <label className="ba-check"><input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} /> I’ve checked every quote word for word against its source</label>
        <div className="row"><button type="button" className="soc-btn primary" disabled={busy || noAuthor > 0} onClick={save}>{busy ? 'Adding…' : `Add ${list.length} quote${list.length === 1 ? '' : 's'}`}</button></div>
      </>}
      {msg && <p className="hint" role="status">{msg}</p>}
    </div>
  );
}
