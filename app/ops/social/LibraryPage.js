'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useView, api, day, Row, newSeed } from '../content/SocialEngine';
import { fold, UNSORTED } from '@/lib/ops/socialengine';
import BulkAdd from './BulkAdd';
import SocialEngine from '../content/SocialEngine';
import PassagePicker from './PassagePicker';
import Uploads from '../ads/Uploads';
import '../marketing/marketing.css';

// Promo graphics (pictures with words on them) left the Library in Dec 2026 (the old ones are kept in the sheet's Image Library Archive tab);
// Promo came back on Dec 19 2026 for a program's own promo pictures (Meditation Resolution's countdown), in a folder per program. A program's
// Promo pictures are offered to its teachers in onboarding to share with their own audience (lib/ops/promoimages.js).
const TABS = [['art', 'Art'], ['promo', 'Promo'], ['videos', 'Video'], ['designs', 'Designs'], ['canva', 'Canva archive']];
// The words and the Library's own tables live here too (Dec 19 2026), not on pages of their own: quotes, captions, the texts and
// translations the passage reader draws on, and (directors) the image categories and archive folders
const WORDS = [['quotes', 'Quotes'], ['captions', 'Captions'], ['texts', 'Texts & translations']];
const TABLES = [['categories', 'Categories'], ['sources', 'Folders']];
const MEDIA = TABS.map(([k]) => k);
// Ad creative (Dec 19 2026): the pictures and videos for the ads are a Library tab for directors and the Ads role, not a page of their own;
// Marketing › Ad Campaigns › Ad creative shows the same uploads inside Ad Campaigns (app/ops/ads/UploadsView.js)
const ADS = ['ads', 'Ad creative'];
const T = v => String(v ?? '').toUpperCase() === 'TRUE';
const ago = d => { if (!d) return 'never'; const n = Math.round((Date.now() - Date.parse(String(d).slice(0, 10) + 'T12:00:00Z')) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : `${Math.round(n / 30)} months ago`; };
const licenceOf = v => String(v.license || v.licence || '').trim();
const creditOf = v => String(v.credit_line || '').trim() || (licenceOf(v) ? [v.artist, v.source_institution].filter(Boolean).join(', ') : '');

// The Library (design: "Media library"): filters on the left, the pictures in the middle, provenance on the right
export default function LibraryPage({ canEdit, director = false, ads: canAdsTab = false, onClose = null, initialTab = 'art' }) {
  const tabs = [...TABS.slice(0, 4), ...(canAdsTab ? [ADS] : []), ...TABS.slice(4), ...WORDS, ...(director ? TABLES : [])];
  const [tab, setTabState] = useState(tabs.some(([k]) => k === initialTab) ? initialTab : 'art');
  // On its own page the address follows the tab, so a link to Quotes or Folders opens there
  const setTab = k => { setTabState(k); if (!onClose) { try { history.replaceState(null, '', `/ops/publish?view=library${k === 'art' ? '' : `&s=${k}`}`); } catch {} } };
  const isMedia = MEDIA.includes(tab);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState(''); const [deity, setDeity] = useState(''); const [program, setProgram] = useState('');
  const [family, setFamily] = useState(''); const [style, setStyle] = useState(''); const [seed, setSeed] = useState(''); const [set, setSet] = useState('');
  const [adding, setAdding] = useState(false);
  const [styleFacets, setStyleFacets] = useState(null);
  const [use, setUse] = useState({ reuse: true, nowords: true, gap: false, licence: false });
  const [offset, setOffset] = useState(0);
  const [sel, setSel] = useState(null);           // the row whose provenance is open
  const [picking, setPicking] = useState(false);  // bulk-select mode
  const [picked, setPicked] = useState({});
  const [bulk, setBulk] = useState({ category: '', program: '', deity: '', hidden: '', reuse_ok: '', has_text: '', style: '' });
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState('');
  const [counts, setCounts] = useState(null);
  const view = !isMedia ? null : tab === 'canva' ? 'art' : tab;
  const flags = [use.reuse && 'reuse', use.nowords && tab === 'art' && 'nowords', use.gap && 'gap', use.licence && 'licence'].filter(Boolean).join(',');
  const extra = `&f=${flags}&category=${encodeURIComponent(category)}&deity=${encodeURIComponent(deity)}&program=${encodeURIComponent(program)}&family=${encodeURIComponent(family)}&style=${encodeURIComponent(style)}&set=${encodeURIComponent(set)}${seed ? `&seed=${seed}` : ''}`;
  const [data, reload] = useView(view, q, offset, tab === 'videos' ? '' : extra);
  const [plan] = useView('plan');
  const [rows, setRows] = useState([]);
  const sig = `${tab}|${q}|${category}|${deity}|${program}|${flags}|${family}|${style}|${seed}|${set}`;
  const lastSig = useRef('');
  useEffect(() => { if (lastSig.current !== sig) { lastSig.current = sig; setOffset(0); setRows([]); setSel(null); } }, [sig]);
  useEffect(() => { if (data?.facets) setStyleFacets(data.facets); }, [data]);
  useEffect(() => { if (data?.rows) setRows(r => offset === 0 ? data.rows : [...r, ...data.rows.filter(x => !r.some(y => y.row === x.row))]); }, [data]);
  useEffect(() => { fetch('/api/ops/social?view=art&counts=1').then(r => r.json()).then(j => setCounts(j.counts)).catch(() => {}); }, []);

  const facets = styleFacets || {};   // kept while the next page loads, so the search's suggestions don't vanish
  const usedIn = id => (plan?.rows || []).filter(r => r.values.image_id === id).map(r => r.values);
  const selected = rows.find(r => r.row === sel);
  const tileFlag = r => { const v = r.values; return tab === 'videos' ? ((+v.height && +v.width && Math.abs(+v.width / +v.height - 9 / 16) > .03) ? 'Wrong shape for Reels' : '') : !r.thumb ? 'Missing preview · fix' : !licenceOf(v) ? 'Licence missing' : !T(v.reuse_ok) ? 'Not for reuse' : T(v.hidden) ? 'Hidden from the planner' : ''; };
  const useInPost = () => { try { sessionStorage.setItem('ep-social-seed', JSON.stringify({ image_id: selected.values.image_id, thumb: selected.thumb, drive: selected.values.drive_file_id })); } catch {} window.location.href = '/ops/publish?view=compose&seed=1'; };
  const openTemplate = () => { try { sessionStorage.setItem('ep-social-seed', JSON.stringify({ image_id: selected.values.image_id, thumb: selected.thumb, drive: selected.values.drive_file_id, openCard: true })); } catch {} window.location.href = '/ops/publish?view=compose&seed=1'; };
  const hide = async () => { const j = await api({ view, row: selected.row, changes: { hidden: T(selected.values.hidden) ? 'FALSE' : 'TRUE' }, before: selected.values }); setMsg(j.ok ? (T(selected.values.hidden) ? 'Back in the planner.' : 'Hidden from the planner.') : j.error); reload(); };
  const applyBulk = async () => {
    const { style: st, ...rest } = bulk;
    const changes = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== ''));
    if (st) { const fam = (styleFacets?.styles || []).find(f => f.styles.some(x => x.name === st)); Object.assign(changes, { style: st, style_family: fam?.name || '' }); }
    const list = rows.filter(r => picked[r.row]).map(r => ({ row: r.row, before: r.values }));
    const j = await api({ view, bulk: { rows: list, changes } });
    setMsg(j.ok ? `Changed ${j.changed} picture${j.changed === 1 ? '' : 's'}${j.skipped?.length ? `; ${j.skipped.length} were changed by someone else and left alone` : ''}.` : (j.errors ? Object.values(j.errors).join(' ') : j.error));
    if (j.ok) { setPicked({}); setBulk({ category: '', program: '', deity: '', hidden: '', reuse_ok: '', has_text: '', style: '' }); setOffset(0); reload(); }
  };
  const pickedN = Object.values(picked).filter(Boolean).length;
  // Send to Ad creative (Dec 19 2026): for directors and the Ads role, who see Ad creative's campaigns; anyone else doesn't get the option
  const [ads, setAds] = useState(null), [adsFor, setAdsFor] = useState(''), [sending, setSending] = useState(false);
  useEffect(() => { if (picking && ads === null) fetch('/api/ops/ads-uploads').then(r => r.ok ? r.json() : null).then(j => setAds(j ? j.campaigns || [] : false)).catch(() => setAds(false)); }, [picking, ads]);
  const sendToAds = async () => {
    const list = rows.filter(r => picked[r.row]).map(r => ({ row: r.row }));
    if (!window.confirm(`Send ${list.length} picture${list.length === 1 ? '' : 's'} to Ad creative${adsFor ? ` for ${adsFor}` : ''}?\n\nEach is copied into the Ad creative tab, and filed here under the category “Ad creative”, so it leaves Art and Promo.`)) return;
    setSending(true);
    const j = await api({ view, sendToAds: { rows: list, campaign: adsFor } });
    setSending(false);
    setMsg(j.ok ? `Sent to Ad creative: ${j.added} new${j.already ? `, ${j.already} already there` : ''}.${j.failed?.length ? ` ${j.failed.length} couldn’t be copied: ${j.failed.map(f => f.name).join(', ')}.` : ''}` : j.error);
    if (j.ok) { setPicked({}); setOffset(0); reload(); }
  };
  // A passage chosen under Texts & translations starts a post with its words and where they come from
  const startFromPassage = sel => { try { sessionStorage.setItem('ep-social-seed', JSON.stringify({ caption: `“${sel.text}”\n— ${sel.credit || [sel.work, sel.ref].filter(Boolean).join(' ')}` })); } catch {} window.location.href = '/ops/publish?view=compose&seed=1'; };

  // One search for the whole Library (Dec 19 2026): typing offers the deities, styles, sets, categories and programs that match, and
  // choosing one narrows the pictures to it; Enter searches the words themselves. Whatever is narrowing the pictures shows once, in
  // the "Showing" line above them, each with its own ×.
  const choose = o => {
    if (o.kind === 'q') { setQ(o.name); return; }
    setQ('');
    if (o.kind === 'deity') setDeity(o.name); else if (o.kind === 'category') setCategory(o.name); else if (o.kind === 'program') setProgram(o.name);
    else if (o.kind === 'set') { setSet(o.name); setSeed(''); }
    else if (o.kind === 'family') { setFamily(o.name); setStyle(''); } else if (o.kind === 'style') { setFamily(o.family); setStyle(o.name); }
  };
  const showing = [
    q && { key: 'q', text: `“${q}”`, clear: () => setQ('') },
    set && { key: 'set', text: `Set: ${set}`, clear: () => setSet('') },
    family && { key: 'style', text: `Style: ${style ? `${family} › ${style}` : family}`, clear: () => { setFamily(''); setStyle(''); } },
    deity && { key: 'deity', text: `Deity: ${deity}`, clear: () => setDeity('') },
    category && { key: 'category', text: `Category: ${category}`, clear: () => setCategory('') },
    program && { key: 'program', text: `Program: ${program}`, clear: () => setProgram('') },
  ].filter(Boolean);
  const clearAll = () => { setQ(''); setSet(''); setFamily(''); setStyle(''); setDeity(''); setCategory(''); setProgram(''); setSeed(''); };

  return (
    <div className="soc lib">
      {adding && <BulkAdd onClose={() => setAdding(false)} onDone={r => { if (r.kind === 'files') { setAdding(false); setTab('art'); if (r.set) { setSet(r.set); setFamily(''); setStyle(''); setSeed(''); } setOffset(0); reload(); } }} />}
      <header className="soc-head">
        <div><span className="eyebrow">{onClose ? 'Media' : 'Content · Social'}</span><h1>Library</h1><p>One place for art, video, finished designs and the words that go with them: quotes, captions, texts and translations.</p></div>
        <div className="soc-act">
          {canEdit && <button type="button" className="soc-btn primary" onClick={() => setAdding(true)}>Add pictures, videos or quotes</button>}
          {onClose && <button type="button" className="soc-btn" onClick={onClose} aria-label="Close the library">Close</button>}
        </div>
      </header>
      <nav className="ops-soc-tabs lib-tabs" aria-label="Library">{tabs.map(([k, l]) => (
        <a key={k} href={`#${k}`} className={k === WORDS[0][0] || k === TABLES[0][0] ? 'lib-tab-sep' : undefined} aria-current={k === tab ? 'page' : undefined} onClick={e => { e.preventDefault(); setTab(k); }}>{l}{counts && counts[k] != null && <span className="mono n"> {counts[k]}</span>}</a>))}</nav>
      {tab === 'ads' ? <div className="lib-ads"><p className="sub">Pictures and videos for the ads. Upload them here with a note; whoever builds the ads uses them and marks them used. Pictures also show up when choosing a campaign’s pictures.</p><Uploads /></div>
        : tab === 'texts' ? <PassagePicker inline onPick={startFromPassage} onClose={() => setTab('art')} />
        : !isMedia ? <SocialEngine key={tab} director={director} keys={[tab]} />
        : <div className="lib-cols">
        <aside className="lib-filters" aria-label="Filters">
          <label className="cap" htmlFor="lib-q">Search</label>
          <LibrarySearch q={q} onQ={setQ} facets={tab === 'videos' || tab === 'canva' ? null : facets} onChoose={choose} />
          {tab !== 'videos' && tab !== 'canva' && <>
            <StyleList facets={styleFacets} family={family} style={style} onFamily={f => { setFamily(f); setStyle(''); }} onStyle={setStyle} />
            <span className="cap">Only show</span>
            {[['reuse', 'Reuse OK only'], ['nowords', 'No words on image'], ['gap', 'Clear of 90-day reuse gap'], ['licence', 'Has a licence on file']].map(([k, l]) => (
              <label key={k} className="chk"><input type="checkbox" checked={use[k]} disabled={k === 'nowords' && tab !== 'art'} onChange={e => setUse(u => ({ ...u, [k]: e.target.checked }))} /> {l}</label>))}
          </>}
          {canEdit && <div className="dropz" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); drop([...e.dataTransfer.files]); }}>
            <b>Drop files here</b><span>JPG, PNG, MP4, MOV · video is checked against Instagram specs</span></div>}
        </aside>
        <section className="lib-main">
          {tab === 'canva' ? <p className="ops-empty">The Canva archive (about 220 finished pages) isn’t imported yet. Once it is, each page will appear here as a Designed asset you can reuse.</p> : (<>
            {showing.length > 0 && <div className="lib-showing" role="group" aria-label="What the pictures are narrowed to">
              <span className="cap">Showing</span>
              {showing.map(x => <button key={x.key} type="button" className="chip on" onClick={x.clear} aria-label={`Remove ${x.text}`}>{x.text} <span aria-hidden="true">×</span></button>)}
              {showing.length > 1 && <button type="button" className="link" onClick={clearAll}>Clear all</button>}
            </div>}
            <div className="lib-bar">
              <span className="sub">{data ? `${data.total} ${tab === 'videos' ? 'videos' : 'pictures'}${flags.includes('reuse') ? ' · reuse OK' : ''}` : 'Loading…'}</span>
              <span className="soc-act">
                {tab !== 'videos' && <span className="lib-order" role="group" aria-label="Order">
                  <button type="button" aria-pressed={!seed} onClick={() => setSeed('')}>{set ? 'Set order' : 'Library order'}</button>
                  <button type="button" aria-pressed={!!seed} onClick={() => setSeed(newSeed())} title="Shuffle so different pictures come to the top (ones used lately go last)">⟳ {seed ? 'Remix again' : 'Remix'}</button>
                </span>}
                {canEdit && tab !== 'videos' && <button className="soc-btn small" aria-pressed={picking} onClick={() => { setPicking(x => !x); setPicked({}); }}>{picking ? 'Done selecting' : 'Select'}</button>}
              </span>
            </div>
            {picking && pickedN > 0 && (
              <div className="lib-bulk" role="group" aria-label="Bulk edit">
                <b>{pickedN} selected</b>
                <input placeholder="Category" aria-label="Category" value={bulk.category} onChange={e => setBulk({ ...bulk, category: e.target.value })} />
                <input placeholder="Program" aria-label="Program" value={bulk.program} onChange={e => setBulk({ ...bulk, program: e.target.value })} />
                <input placeholder="Deity" aria-label="Deity" value={bulk.deity} onChange={e => setBulk({ ...bulk, deity: e.target.value })} />
                <select aria-label="Style" value={bulk.style} onChange={e => setBulk({ ...bulk, style: e.target.value })}><option value="">Style: no change</option>{(styleFacets?.styles || []).filter(f => f.name !== 'Not sorted yet').map(f => <optgroup key={f.name} label={f.name}>{f.styles.filter(x => x.name !== 'Not sorted yet').map(x => <option key={x.name} value={x.name}>{x.name}</option>)}</optgroup>)}</select>
                <select aria-label="Reuse" value={bulk.reuse_ok} onChange={e => setBulk({ ...bulk, reuse_ok: e.target.value })}><option value="">Reuse: no change</option><option value="TRUE">Reuse OK</option><option value="FALSE">Not for reuse</option></select>
                <select aria-label="Move to" value={bulk.has_text} onChange={e => setBulk({ ...bulk, has_text: e.target.value })}><option value="">Move: no change</option><option value="TRUE">Move to Promo (words on it)</option><option value="FALSE">Move to Art (no words)</option></select>
                <select aria-label="Planner" value={bulk.hidden} onChange={e => setBulk({ ...bulk, hidden: e.target.value })}><option value="">Planner: no change</option><option value="TRUE">Hide from the planner</option><option value="FALSE">Show to the planner</option></select>
                <button className="soc-btn small" onClick={applyBulk} disabled={!Object.values(bulk).some(Boolean)}>Apply to {pickedN}</button>
                {Array.isArray(ads) && <span className="lib-toads"><select aria-label="Ad creative for which campaign" value={adsFor} onChange={e => setAdsFor(e.target.value)}><option value="">Any campaign</option>{ads.map(c => <option key={c}>{c}</option>)}</select>
                  <button className="soc-btn small" onClick={sendToAds} disabled={sending}>{sending ? 'Sending…' : `Send ${pickedN} to Ad creative`}</button></span>}
              </div>)}
            {msg && <p className="hint" role="status">{msg}</p>}
            {tab === 'promo' && (facets.program || []).length > 0 && (
              <nav className="lib-folders" aria-label="Promo folders, one per program">
                <button type="button" aria-pressed={!program} onClick={() => setProgram('')}>All promo</button>
                {facets.program.map(f => <button key={f.name} type="button" aria-pressed={program === f.name} onClick={() => setProgram(program === f.name ? '' : f.name)}>{f.name} <span className="mono n">{f.n}</span></button>)}
              </nav>)}
            {data?.error ? <p className="ops-empty">{data.error}</p> : !data ? <p className="ops-empty">Loading…</p> : !rows.length ? <p className="ops-empty">Nothing matches. {showing.length > 0 && <button type="button" className="link" onClick={clearAll}>Clear the search</button>}</p> : (
              <ul className="lib-grid">{rows.map(r => { const fl = tileFlag(r); return (
                <li key={r.row} className={`${sel === r.row ? 'on' : ''}${T(r.values.hidden) ? ' off' : ''}`}>
                  <button type="button" onClick={() => picking ? setPicked(p => ({ ...p, [r.row]: !p[r.row] })) : (setSel(r.row), setEditing(false))} aria-pressed={picking ? !!picked[r.row] : sel === r.row}>
                    <span className="th">{r.thumb || (tab === 'videos' && r.values.picture) ? <img src={r.thumb || r.values.picture} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <i>{tab === 'videos' ? '▶' : 'no preview'}</i>}{picking && <span className={`tick${picked[r.row] ? ' on' : ''}`}>{picked[r.row] ? '✓' : ''}</span>}</span>
                    <b>{(tab === 'videos' && r.values.title) || r.values.file_name}</b>
                    <small>{[r.values.style || r.values.category, r.values.program || r.values.deity].filter(Boolean).join(' · ') || (tab === 'videos' ? [r.values.teacher || r.values.uploaded_by, r.values.duration && `${Math.round(r.values.duration)}s`].filter(Boolean).join(' · ') : '')}</small>
                    {fl && <em>{fl}</em>}
                  </button>
                </li>); })}
                {data && rows.length < data.total && <li className="more"><button type="button" className="soc-btn small" onClick={() => setOffset(rows.length)}>Show more ({data.total - rows.length} left)</button></li>}
              </ul>)}
          </>)}
        </section>
        <aside className="lib-side" aria-label="Details">
          {!selected ? <p className="sub">Select a picture to see where it came from, its licence and where it has been used.</p> : (<>
            <div className="big">{selected.thumb ? <img src={selected.thumb} alt="" referrerPolicy="no-referrer" /> : <i>no preview</i>}</div>
            <h2>{selected.values.file_name}</h2>
            <span className="sub">{[selected.values.style_family && `${selected.values.style_family} › ${selected.values.style}`, selected.values.category, selected.values.program, selected.values.deity].filter(Boolean).join(' · ')}</span>
            {editing ? <Row view={{ key: view, tab: 'Image Library' }} head={data.head} locked={data.locked} row={selected.row} values={selected.values} thumb={selected.thumb} canEdit={canEdit} onDone={c => { setEditing(false); if (c) reload(); }} /> : (
              <dl className="prov">
                {[['Licence', licenceOf(selected.values) || 'Missing'], ['Artist', selected.values.artist], ['Date', selected.values.date], ['Source', selected.values.source_institution],
                  ['Last used', ago(selected.used || selected.values.last_used)], ['Used in', usedIn(selected.values.image_id).map(v => `${v.post_id} (${day(v.publish_date)})`).join(', ') || 'No post yet']].filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
                {selected.values.commons_page && <div><dt>Commons page</dt><dd><a href={selected.values.commons_page} target="_blank" rel="noopener">Open ↗</a></dd></div>}
                {selected.values.drive_link && <div><dt>Drive file</dt><dd><a href={selected.values.drive_link} target="_blank" rel="noopener">Open ↗</a></dd></div>}
              </dl>)}
            {creditOf(selected.values) && <div className="credit"><span className="cap">Credit line · added to captions automatically</span>{creditOf(selected.values)}</div>}
            <div className="acts">
              {canEdit && <button className="soc-btn" style={{ background: 'var(--pine)', color: 'var(--ground)' }} disabled={!T(selected.values.reuse_ok) || T(selected.values.hasText) || T(selected.values.has_text) || T(selected.values.hidden)} onClick={useInPost} title={T(selected.values.reuse_ok) && !T(selected.values.has_text) ? '' : 'Only Art that is OK to reuse can go in a post'}>Use in a post</button>}
              {canEdit && <button className="soc-btn" disabled={!T(selected.values.reuse_ok) || T(selected.values.has_text) || T(selected.values.hidden)} onClick={openTemplate}>Open in a template</button>}
              {canEdit && <button className="soc-btn small" onClick={() => setEditing(e => !e)}>{editing ? 'Cancel editing' : 'Edit details'}</button>}
              {canEdit && <button className="link" onClick={hide}>{T(selected.values.hidden) ? 'Show to the planner' : 'Hide from the planner'}</button>}
            </div>
          </>)}
        </aside>
      </div>}
    </div>
  );
}

// The Library's search box. Empty and focused, it offers the sets (newest uploads) and the most-used deities and styles, so people
// can see what it understands; typing narrows the list. Spelling doesn't matter (Ganesha finds Gaṇeśa, see fold()).
const KIND = { deity: 'Deity', family: 'Style', style: 'Style', set: 'Set', category: 'Category', program: 'Program' };
function LibrarySearch({ q, onQ, facets, onChoose }) {
  const [text, setText] = useState(q), [open, setOpen] = useState(false), [at, setAt] = useState(0);
  useEffect(() => { setText(q); }, [q]);
  const all = useMemo(() => !facets ? [] : [
    ...(facets.sets || []).map(x => ({ kind: 'set', ...x })),
    ...(facets.deity || []).map(x => ({ kind: 'deity', ...x })),
    ...(facets.styles || []).filter(f => f.name !== UNSORTED).flatMap(f => [{ kind: 'family', name: f.name, n: f.n },
      ...(f.styles.length > 1 ? f.styles.filter(x => x.name !== UNSORTED && x.name !== f.name).map(x => ({ kind: 'style', name: x.name, n: x.n, family: f.name })) : [])]),
    ...(facets.category || []).map(x => ({ kind: 'category', ...x })),
    ...(facets.program || []).map(x => ({ kind: 'program', ...x })),
  ], [facets]);
  const t = text.trim(), words = fold(t).split(/\s+/).filter(Boolean);
  const list = !t
    ? [...all.filter(o => o.kind === 'set'), ...all.filter(o => o.kind === 'deity').slice(0, 4), ...all.filter(o => o.kind === 'family').slice(0, 3)].slice(0, 9)
    : [{ kind: 'q', name: t },
      ...all.filter(o => words.every(w => fold(`${o.name} ${o.family || ''}`).includes(w)))
        .sort((a, b) => fold(b.name).startsWith(words[0]) - fold(a.name).startsWith(words[0]) || b.n - a.n).slice(0, 8)];
  const pick = o => { onChoose(o); setText(o.kind === 'q' ? o.name : ''); setOpen(false); setAt(0); };
  const key = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); setAt(i => (i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % Math.max(list.length, 1)); }
    else if (e.key === 'Enter') { e.preventDefault(); if (open && list[at]) pick(list[at]); else onQ(t); }
    else if (e.key === 'Escape') setOpen(false);
  };
  const shown = open && list.length > 0;
  return (
    <div className="lib-search">
      <input id="lib-q" role="combobox" aria-expanded={shown} aria-controls="lib-sugg" aria-autocomplete="list" aria-activedescendant={shown ? `lib-sugg-${at}` : undefined}
        placeholder="Gaṇeśa, Kalighat, a set…" value={text} autoComplete="off"
        onChange={e => { setText(e.target.value); setOpen(true); setAt(0); if (!e.target.value) onQ(''); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={key} />
      {shown && <ul id="lib-sugg" role="listbox" className="lib-sugg">
        {list.map((o, i) => <li key={`${o.kind}|${o.family || ''}|${o.name}`} id={`lib-sugg-${i}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''}
          onMouseDown={e => { e.preventDefault(); pick(o); }} onMouseEnter={() => setAt(i)}>
          {o.kind === 'q' ? <span>Search for <b>“{o.name}”</b></span>
            : <><span><small>{o.kind === 'style' ? o.family : KIND[o.kind]}</small> {o.name}</span><span className="mono n">{o.n}</span></>}
        </li>)}
      </ul>}
    </div>
  );
}

// The styles as a list in the left panel (Dec 19 2026), not a second row of tabs over the pictures: a family opens to its own styles
function StyleList({ facets, family, style, onFamily, onStyle }) {
  const fams = facets?.styles || [];
  if (!fams.length) return null;
  return (
    <nav className="lib-styles" aria-label="Styles">
      <span className="cap">Style</span>
      <ul>
        <li><button type="button" aria-pressed={!family} onClick={() => onFamily('')}>All styles</button></li>
        {fams.map(f => <li key={f.name}>
          <button type="button" aria-pressed={family === f.name && !style} aria-expanded={f.styles.length > 1 ? family === f.name : undefined} onClick={() => { if (family === f.name && !style) onFamily(''); else onFamily(f.name); }}>
            <span>{f.name}</span><span className="mono n">{f.n}</span></button>
          {family === f.name && f.styles.length > 1 && <ul>{f.styles.map(x => <li key={x.name}>
            <button type="button" aria-pressed={style === x.name} onClick={() => onStyle(style === x.name ? '' : x.name)}><span>{x.name}</span><span className="mono n">{x.n}</span></button></li>)}</ul>}
        </li>)}
      </ul>
    </nav>
  );
}
