'use client';
import { useCallback, useEffect, useRef, useState } from 'react';

// Tarka › Republishing, the five views and Setup (design: the "Tarka Republishing desk" canvas). Data and actions: /api/ops/tarka.
const STATUS = {
  available: ['Available', 'var(--pine)'], queued: ['Queued', 'var(--ochre)'], insubstack: ['In Substack', '#4E6F8C'], republished: ['Republished', 'var(--none)'],
  notforreuse: ['Not for reuse', 'ring'], new: ['New', 'var(--pine)'], shortlisted: ['Shortlisted', 'var(--ochre)'], asked: ['Permission asked', 'ring-pine'],
  granted: ['Permission granted', 'var(--pine)'], declined: ['Declined', 'ring'], dismissed: ['Dismissed', 'ring'],
};
const REASONS = ['Off-topic', 'Too academic', 'Too light', 'Already covered', 'Paywalled', 'Other'];
const ARCHIVE_STATUSES = ['available', 'queued', 'insubstack', 'republished', 'notforreuse'];
const WEB_STATUSES = ['new', 'shortlisted', 'asked', 'granted', 'declined', 'dismissed'];

export async function api(body) {
  const r = await fetch('/api/ops/tarka', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ error: `The server answered ${r.status}.` }));
  if (!r.ok && !j.error) j.error = `The server answered ${r.status}.`;
  return j;
}
const getJSON = async u => { const r = await fetch(u, { cache: 'no-store' }); return r.json().catch(() => ({ error: `The server answered ${r.status}.` })); };
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v])).toString();
const day = iso => { if (!iso) return ''; const t = Date.parse(String(iso).length === 10 ? iso + 'T12:00:00Z' : iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }) : ''; };
const year = iso => String(iso || '').slice(0, 4);
const ago = iso => { if (!iso) return ''; const n = Math.round((Date.now() - Date.parse(iso)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };

export function Status({ s, late }) {
  const [label, c] = STATUS[s] || [s, 'var(--none)'];
  const style = c === 'ring' ? { boxShadow: 'inset 0 0 0 1.5px var(--none)' } : c === 'ring-pine' ? { boxShadow: 'inset 0 0 0 1.5px var(--pine)' } : { background: late ? 'var(--risk)' : c };
  return <span className={`tk-st${late ? ' late' : ''}`}><span className="d" style={style} aria-hidden="true" />{late ? 'No reply, 14 days' : label}</span>;
}
function History({ items = [] }) {
  if (!items.length) return null;
  return (<div><span className="cap">History</span><ul className="tk-hist">{[...items].reverse().slice(0, 12).map((h, i) => <li key={i}><time>{day(h.at)}</time><span>{h.what}{h.who ? ` · ${h.who}` : ''}</span></li>)}</ul></div>);
}
const Msg = ({ m }) => m ? <p className={m.error ? 'ops-err' : 'tk-msg'} role={m.error ? 'alert' : 'status'}>{m.error || m.text}</p> : null;
const useMsg = () => { const [m, set] = useState(null); return [m, (j, ok) => set(j?.error ? { error: j.error } : ok ? { text: ok } : null)]; };

// ---------------------------------------------------------------- Archive
export function Archive({ director, imported }) {
  const [f, setF] = useState({ q: '', status: [], category: [], author: '', tag: '', year: '', issue: '', image: '', sort: '' });
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(null);
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState([]);
  const load = useCallback(async (off = 0) => {
    const j = await getJSON(`/api/ops/tarka?${qs({ view: 'archive', ...f, offset: off })}`);
    setData(j); setRows(r => off ? [...r, ...(j.rows || [])] : (j.rows || [])); setOffset(off);
  }, [f]);
  useEffect(() => { const t = setTimeout(() => load(0), f.q ? 250 : 0); return () => clearTimeout(t); }, [load, f.q]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const status = f.status.length ? f.status : data?.defaults?.status || [];
  const cats = f.category.length ? f.category : data?.defaults?.category || [];
  const toggle = (k, cur, v) => set(k, cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v]);
  const facets = data?.facets || {};
  return (
    <div className="tk">
      {director && <Importer imported={imported} onDone={() => load(0)} />}
      {data?.total === 0 ? <p className="ops-empty">The old site’s articles haven’t been imported yet.{director ? ' Use Import from the old site above.' : ' A director starts the import.'}</p> : (
        <div className="tk-cols">
          <aside className="tk-filters" aria-label="Filters">
            <label className="fld">Search<input type="search" placeholder="Title, author or full text" value={f.q} onChange={e => set('q', e.target.value)} /></label>
            <fieldset><legend>Status</legend>{(facets.status || []).map(s => (
              <label key={s.name} className="chk"><input type="checkbox" checked={status.includes(s.name)} onChange={() => toggle('status', status, s.name)} /><span>{s.label}</span><span className="n">{s.n}</span></label>))}</fieldset>
            <fieldset><legend>Category</legend>{(facets.category || []).map(c => (
              <label key={c.name} className="chk"><input type="checkbox" checked={cats.includes(c.name)} onChange={() => toggle('category', cats, c.name)} /><span>{c.name}{c.name === 'Podcast' && <small>Episode show notes · off by default</small>}</span><span className="n">{c.n}</span></label>))}</fieldset>
            <label className="fld">Author<select value={f.author} onChange={e => set('author', e.target.value)}><option value="">All authors ({(facets.author || []).length})</option>{(facets.author || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
            <label className="fld">Tag<select value={f.tag} onChange={e => set('tag', e.target.value)}><option value="">All tags ({(facets.tag || []).length})</option>{(facets.tag || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
            <label className="fld">Year published<select value={f.year} onChange={e => set('year', e.target.value)}><option value="">Any year</option>{(facets.year || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
            <label className="fld">First ran in Tarka<select value={f.issue} onChange={e => set('issue', e.target.value)}><option value="">Any, or none</option><option value="any">Any Tarka issue</option>{(facets.issue || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
            <fieldset><legend>Image</legend>
              {[['', 'Either'], ['yes', `Has a featured image`, facets.image?.yes], ['no', 'No image', facets.image?.no]].map(([v, l, n]) => (
                <label key={v} className="chk"><input type="radio" name="tk-img" checked={f.image === v} onChange={() => set('image', v)} /><span>{l}</span>{n != null && <span className="n">{n}</span>}</label>))}
            </fieldset>
            <button type="button" className="link" onClick={() => setF({ q: '', status: [], category: [], author: '', tag: '', year: '', issue: '', image: '', sort: '' })}>Clear filters</button>
          </aside>
          <section className="tk-main" aria-label="Articles">
            <div className="tk-bar">
              <span className="sub"><span className="tk-big">{data ? data.count : '…'}</span> article{data?.count === 1 ? '' : 's'}{data && !f.category.length ? ' · podcast posts hidden' : ''}</span>
              <label className="sub" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>Sort<select value={f.sort} onChange={e => set('sort', e.target.value)} style={{ width: 'auto' }}><option value="">Best fit, else newest</option><option value="newest">Newest</option><option value="oldest">Oldest</option><option value="longest">Longest</option></select></label>
            </div>
            {data?.error ? <p className="ops-err">{data.error}</p> : !data ? <p className="ops-empty">Loading…</p> : !rows.length ? <p className="ops-empty">Nothing matches these filters.</p> : (
              <ul className="tk-rows">
                <li className="hd" aria-hidden="true"><span>Title</span><span>Category</span><span>Year</span><span>Words</span><span>Status</span></li>
                {rows.map(d => (
                  <li key={d.id}><button type="button" className="r" aria-pressed={sel === d.id} onClick={() => setSel(d.id)}>
                    <span className="t"><b>{d.title}</b><span className="m">{d.author || 'Author unknown'}{d.repost_of && <span className="tk-flag">Possible repost</span>}{!d.image_url && <span className="tk-flag">No image</span>}</span><span className="m x">{[(d.categories || []).join(', '), year(d.published), d.word_count ? `${d.word_count.toLocaleString()} words` : ''].filter(Boolean).join(' · ')}</span></span>
                    <span className="m c">{(d.categories || []).join(', ')}</span><span className="m y">{year(d.published)}</span><span className="m w">{d.word_count ? d.word_count.toLocaleString() : ''}</span>
                    <Status s={d.status} />
                  </button></li>))}
              </ul>)}
            {data && rows.length < data.count && <button type="button" className="chip" onClick={() => load(offset + 50)}>Show 50 more ({data.count - rows.length} left)</button>}
          </section>
          <ArticleDrawer id={sel} onChange={() => load(0)} onClose={() => setSel(null)} />
        </div>)}
    </div>
  );
}

function Importer({ imported, onDone }) {
  const [run, setRun] = useState(null);
  const go = async () => {
    setRun({ text: 'Finding the articles on the old site…' });
    const post = b => fetch('/api/ops/tarka-import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
    const l = await post({ step: 'list' });
    if (l.error) return setRun({ error: l.error });
    let off = 0, saved = 0, added = 0; const failed = [];
    while (off != null) {
      setRun({ text: `Reading articles… ${Math.min(off, l.total)} of ${l.total}` });
      const b = await post({ step: 'batch', offset: off, size: 15 });
      if (b.error) return setRun({ error: b.error });
      saved += b.saved; added += b.added; failed.push(...b.failed); off = b.next;
    }
    const fin = await post({ step: 'finish', failed });
    setRun({ text: `Done: ${saved} articles read (${added} new)${failed.length ? `; ${failed.length} couldn’t be read (listed on Setup)` : ''}${fin.reposts ? `; ${fin.reposts} possible repost${fin.reposts === 1 ? '' : 's'} flagged` : ''}.` });
    onDone();
  };
  return (
    <div className="tk-bar">
      <span className="sub">{imported ? `Imported from the old site ${ago(imported.at)}${imported.by ? ` by ${imported.by}` : ''}. Run it again to refresh; what you’ve done with each article is kept.` : 'The 537 articles of the old embodiedphilosophy.com, read once from archive.embodiedphilosophy.com.'}</span>
      <span className="tk-acts">{run && <Msg m={run.error ? run : { text: run.text }} />}<button type="button" className="chip" disabled={run && !run.error && !run.text?.startsWith('Done')} onClick={go}>{imported ? 'Import again' : 'Import from the old site'}</button></span>
    </div>
  );
}

function ArticleDrawer({ id, onChange, onClose }) {
  const [d, setD] = useState(null);
  const [m, msg] = useMsg();
  const [reason, setReason] = useState(null);
  const [issue, setIssue] = useState(null);
  const load = useCallback(async () => { if (!id) return; const j = await getJSON(`/api/ops/tarka?id=${id}`); setD(j.piece || null); }, [id]);
  useEffect(() => { setD(null); setReason(null); setIssue(null); msg(null); load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!id) return <aside className="tk-side" aria-label="Article"><p className="sub">Pick an article to see it here: its first lines, where it came from and what has been done with it.</p></aside>;
  if (!d) return <aside className="tk-side" aria-label="Article"><p className="sub">Loading…</p></aside>;
  const act = async (body, ok) => { const j = await api({ id: d.id, ...body }); msg(j, ok); if (!j.error) { await load(); onChange(); } return j; };
  return (
    <aside className="tk-side" aria-label={d.title}>
      <div className="tk-bar"><Status s={d.status} /><button type="button" className="chip" aria-label="Close" onClick={onClose}>×</button></div>
      {d.image_url ? <img className="img" src={d.image_url} alt="" referrerPolicy="no-referrer" /> : null}
      <div><h2>{d.title}</h2><span className="sub">{[d.author, day(d.published), (d.categories || []).join(', '), d.word_count && `${d.word_count.toLocaleString()} words`].filter(Boolean).join(' · ')}</span></div>
      {(d.tags?.length > 0 || d.tarka_issue) && <div className="tk-acts">{d.tarka_issue && <span className="tk-tag" style={{ background: '#E4E9E3', color: 'var(--pine)' }}>First ran in Tarka {d.tarka_issue}</span>}{(d.tags || []).slice(0, 8).map(t => <span key={t} className="tk-tag">{t}</span>)}</div>}
      {d.repost_of && <p className="tk-msg">The address ends in a number, so this may repost an earlier article. Check before using both.</p>}
      {d.not_for_reuse && <p className="tk-msg">Not for reuse: {d.not_for_reuse}</p>}
      <p className="excerpt">{d.excerpt ? `${d.excerpt}${d.word_count > 300 ? '…' : ''}` : 'No text was found for this article.'}</p>
      <a href={d.url} target="_blank" rel="noopener" className="link">Read on the archive ↗</a>
      {issue != null ? (
        <div className="tk-acts"><input type="text" aria-label="Tarka issue" placeholder="e.g. Issue 7" value={issue} onChange={e => setIssue(e.target.value)} style={{ flex: 1 }} /><button className="chip" type="button" onClick={() => act({ action: 'issue', issue }, 'Saved.').then(j => !j.error && setIssue(null))}>Save</button></div>
      ) : <button type="button" className="link" onClick={() => setIssue(d.tarka_issue || '')}>{d.tarka_issue ? 'Change the Tarka issue' : 'It first ran in a Tarka issue…'}</button>}
      <History items={d.history} />
      {reason != null ? (
        <div className="tk-panel"><label className="fld">Why isn’t it for reuse?<input type="text" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. The author asked us to take it down" /></label>
          <div className="tk-acts"><button type="button" className="chip pine" onClick={() => act({ action: 'notforreuse', reason }, 'Marked not for reuse.').then(j => !j.error && setReason(null))}>Mark not for reuse</button><button type="button" className="link" onClick={() => setReason(null)}>Cancel</button></div></div>
      ) : (
        <div className="tk-acts">
          {d.status === 'available' && <button type="button" className="chip pine" onClick={() => act({ action: 'queue' }, 'Added to the queue.')}>Add to queue</button>}
          {d.status === 'available' && <button type="button" className="chip" onClick={() => setReason('')}>Not for reuse…</button>}
          {d.status === 'notforreuse' && <button type="button" className="chip" onClick={() => act({ action: 'restore' }, 'Available again.')}>Make available again</button>}
          {d.status === 'queued' && <a className="chip" href={`/ops/tarka?view=queue&id=${d.id}`}>Prepare in the queue</a>}
          {d.substack_url && <a className="chip" href={d.substack_url} target="_blank" rel="noopener">On Substack ↗</a>}
          <a className="chip" href={d.url} target="_blank" rel="noopener">Open original ↗</a>
        </div>)}
      <Msg m={m} />
    </aside>
  );
}

// ---------------------------------------------------------------- Discover
export function Discover({ canScan }) {
  const [f, setF] = useState({ q: '', status: [], min: '', topic: '', publication: '', licence: '', found: '' });
  const [data, setData] = useState(null);
  const [m, msg] = useMsg();
  const [scanning, setScanning] = useState(false);
  const [adding, setAdding] = useState(false);
  const load = useCallback(async () => setData(await getJSON(`/api/ops/tarka?${qs({ view: 'discover', ...f })}`)), [f]);
  useEffect(() => { const t = setTimeout(load, f.q ? 250 : 0); return () => clearTimeout(t); }, [load, f.q]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const status = f.status.length ? f.status : data?.defaults?.status || [];
  const scan = async () => {
    setScanning(true); msg(null);
    const r = await fetch('/api/ops/tarka-scan', { method: 'POST' }); const j = await r.json().catch(() => ({ error: `The server answered ${r.status}.` }));
    setScanning(false); msg(j, `Scan done: ${j.added} new candidate${j.added === 1 ? '' : 's'}${j.skipped ? ` (${j.skipped} already known or not usable)` : ''}.`); load();
  };
  const facets = data?.facets || {};
  return (
    <div className="tk">
      <div className="tk-panel tk-scan">
        <div className="tk-acts" style={{ alignItems: 'baseline' }}>
          <span className="tk-big">{data ? data.newSince : '…'}</span><span>new since the last scan</span>
          <span className="sub">{data?.scan ? `Weekly scan last ran ${day(data.scan.at)}` : 'The scan hasn’t run yet'} · {data?.sources ?? 0} source{data?.sources === 1 ? '' : 's'} watched · runs every Monday</span>
        </div>
        <div className="tk-acts">
          <button type="button" className="chip" onClick={() => setAdding(true)}>Add by link</button>
          <a className="chip" href="/ops/tarka?view=setup">Sources and vision</a>
          {canScan && <button type="button" className="chip pine" disabled={scanning || !data?.hasVision} onClick={scan} title={data?.hasVision ? '' : 'Write the editorial vision first (Sources and vision)'}>{scanning ? 'Scanning… (a minute or two)' : 'Scan now'}</button>}
        </div>
      </div>
      {data && !data.hasVision && <p className="ops-note">The scan scores every essay against Tarka’s editorial vision, so it waits until that’s written. A director writes it under Sources and vision.</p>}
      <Msg m={m} />
      {adding && <AddByLink onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
      <div className="tk-cols">
        <aside className="tk-filters" aria-label="Filters">
          <label className="fld">Search<input type="search" placeholder="Title, author or publication" value={f.q} onChange={e => set('q', e.target.value)} /></label>
          <fieldset><legend>Status</legend>{(facets.status || []).map(s => (
            <label key={s.name} className="chk"><input type="checkbox" checked={status.includes(s.name)} onChange={() => set('status', status.includes(s.name) ? status.filter(x => x !== s.name) : [...status, s.name])} /><span>{s.label}</span><span className="n">{s.n}</span></label>))}</fieldset>
          <label className="fld">Fit score at least<select value={f.min} onChange={e => set('min', e.target.value)}><option value="">Any score</option>{[90, 80, 70, 60, 50].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <label className="fld">Topic or tradition<select value={f.topic} onChange={e => set('topic', e.target.value)}><option value="">All topics</option>{(facets.topic || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
          <label className="fld">Source<select value={f.publication} onChange={e => set('publication', e.target.value)}><option value="">All sources</option>{(facets.publication || []).map(a => <option key={a.name} value={a.name}>{a.name} ({a.n})</option>)}</select></label>
          <label className="fld">Licence<select value={f.licence} onChange={e => set('licence', e.target.value)}><option value="">Any</option><option value="reuse">Allows reuse (Creative Commons)</option><option value="none">None stated</option></select></label>
          <label className="fld">Found<select value={f.found} onChange={e => set('found', e.target.value)}><option value="">Any time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option></select></label>
        </aside>
        <section className="tk-cards" aria-label="Candidates">
          {data?.error ? <p className="ops-err">{data.error}</p> : !data ? <p className="ops-empty">Loading…</p> : !data.rows.length ? <p className="ops-empty">{data.total ? 'Nothing here with these filters. Pieces already in the queue are under Queue.' : 'No candidates yet. Run a scan, or add an essay by its link.'}</p>
            : data.rows.map(d => <Card key={d.id} d={d} onChange={load} />)}
        </section>
      </div>
    </div>
  );
}

function Card({ d, onChange }) {
  const [mode, setMode] = useState('');
  const [reason, setReason] = useState(''); const [note, setNote] = useState('');
  const [m, msg] = useMsg();
  const act = async (body, ok) => { const j = await api({ id: d.id, ...body }); msg(j, ok); if (!j.error) { setMode(''); onChange(); } return j; };
  const reuse = /\bCC[- ]?BY\b|creative commons|public domain|CC0/i.test(d.licence || '');
  return (
    <article className={`tk-card${mode ? ' on' : ''}`}>
      <div className="top">
        <div style={{ minWidth: 0 }}><h3>{d.title}</h3><span className="sub">{[d.author, d.publication, day(d.published)].filter(Boolean).join(' · ')}</span></div>
        {d.fit_score != null && <div className="fit"><b>{d.fit_score}</b><small>fit</small></div>}
      </div>
      {d.summary && <p>{d.summary}</p>}
      {d.fit_reason && <p className="why"><b>Why it fits:</b> {d.fit_reason}</p>}
      <div className="tk-acts"><Status s={d.status} late={d.late} /><span className="tk-tag">{d.licence || 'No licence stated'}</span><a href={d.url} target="_blank" rel="noopener" className="link" style={{ marginLeft: 'auto' }}>Read ↗</a></div>
      {d.status === 'asked' && <span className="sub">Asked {day(d.permission?.asked_at)}{d.permission?.contact ? ` · ${d.permission.contact}` : ''}{d.permission?.followed_up_at ? ` · followed up ${day(d.permission.followed_up_at)}` : ''}</span>}
      {d.status === 'dismissed' && d.dismissed && <span className="sub">Dismissed: {d.dismissed.reason}{d.dismissed.note ? ` (${d.dismissed.note})` : ''}</span>}
      {mode === 'dismiss' && (
        <fieldset className="tk-panel" style={{ margin: 0 }}><legend className="cap">Why dismiss? The scan learns from this</legend>
          <div className="tk-reasons">{REASONS.map(r => <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)}>{r}</button>)}</div>
          <input type="text" aria-label="A note (optional)" placeholder="A note (optional)" value={note} onChange={e => setNote(e.target.value)} />
        </fieldset>)}
      {mode === 'ask' && <AskPermission d={d} onDone={() => { setMode(''); onChange(); }} />}
      {mode === 'reply' && <LogReply d={d} onDone={() => { setMode(''); onChange(); }} />}
      <div className="tk-acts foot">
        {mode === 'dismiss' ? (<><button type="button" className="chip pine" disabled={!reason} onClick={() => act({ action: 'dismiss', reason, note }, 'Dismissed.')}>Dismiss</button><button type="button" className="link" onClick={() => setMode('')}>Cancel</button></>)
          : mode ? <button type="button" className="link" onClick={() => setMode('')}>Cancel</button> : (<>
            {d.status === 'new' && <button type="button" className="chip pine" onClick={() => act({ action: 'shortlist' }, 'Shortlisted.')}>Shortlist</button>}
            {['new', 'shortlisted'].includes(d.status) && !reuse && <button type="button" className={`chip${d.status === 'shortlisted' ? ' pine' : ''}`} onClick={() => setMode('ask')}>Ask permission</button>}
            {(d.status === 'granted' || (reuse && ['new', 'shortlisted', 'asked'].includes(d.status))) && <button type="button" className="chip pine" onClick={() => act({ action: 'queue' }, 'Added to the queue.')}>Add to queue</button>}
            {d.status === 'asked' && <button type="button" className={`chip${d.late ? ' pine' : ''}`} onClick={() => setMode('reply')}>Log the reply</button>}
            {['new', 'shortlisted'].includes(d.status) && <button type="button" className="chip" onClick={() => setMode('dismiss')}>Dismiss</button>}
            {['dismissed', 'declined'].includes(d.status) && <button type="button" className="chip" onClick={() => act({ action: 'restore' }, 'Back in New.')}>Bring back</button>}
            {d.status === 'granted' && d.permission?.proof && <span className="sub">Written OK on file</span>}
          </>)}
      </div>
      <Msg m={m} />
    </article>
  );
}

function AskPermission({ d, onDone }) {
  const [mail, setMail] = useState(null);
  const [m, msg] = useMsg();
  useEffect(() => { getJSON(`/api/ops/tarka?id=${d.id}`).then(j => setMail(j.email ? { ...j.email, to: j.email.to || d.contact || '' } : null)); }, [d.id, d.contact]);
  if (!mail) return <p className="sub">Loading…</p>;
  const href = `mailto:${encodeURIComponent(mail.to)}?subject=${encodeURIComponent(mail.subject)}&body=${encodeURIComponent(mail.body)}`;
  return (
    <div className="tk-panel">
      <span className="sub">Edit the email, send it from your own mail, then say it’s sent. A reminder comes up after 14 days with no reply.</span>
      <label className="fld">To<input type="text" value={mail.to} placeholder="The author’s email, or where you’ll write to them" onChange={e => setMail({ ...mail, to: e.target.value })} /></label>
      <label className="fld">Subject<input type="text" value={mail.subject} onChange={e => setMail({ ...mail, subject: e.target.value })} /></label>
      <label className="fld">Email<textarea rows={10} value={mail.body} onChange={e => setMail({ ...mail, body: e.target.value })} /></label>
      <div className="tk-acts">
        <a className="chip" href={href}>Open in my email</a>
        <button type="button" className="chip" onClick={() => navigator.clipboard?.writeText(`${mail.subject}\n\n${mail.body}`).then(() => msg(null, 'Copied.'))}>Copy</button>
        <button type="button" className="chip pine" onClick={async () => { const j = await api({ id: d.id, action: 'ask', contact: mail.to }); msg(j); if (!j.error) onDone(); }}>I’ve sent it</button>
      </div>
      <Msg m={m} />
    </div>
  );
}
function LogReply({ d, onDone }) {
  const [proof, setProof] = useState('');
  const [m, msg] = useMsg();
  const send = async reply => { const j = await api({ id: d.id, action: 'reply', reply, proof, note: '' }); msg(j); if (!j.error) onDone(); };
  return (
    <div className="tk-panel">
      <label className="fld">The author’s reply (paste their yes, or a link to the email)<textarea rows={4} value={proof} onChange={e => setProof(e.target.value)} /></label>
      <div className="tk-acts">
        <button type="button" className="chip pine" disabled={!proof.trim()} onClick={() => send('granted')}>They said yes</button>
        <button type="button" className="chip" onClick={() => send('declined')}>They said no</button>
        <button type="button" className="chip" onClick={() => send('followed-up')}>I followed up</button>
      </div>
      <Msg m={m} />
    </div>
  );
}
function AddByLink({ onClose, onDone }) {
  const [v, setV] = useState({ url: '', title: '', author: '', publication: '', licence: '', contact: '' });
  const [m, msg] = useMsg();
  const save = async () => { const j = await api({ action: 'add', ...v }); if (j.existed) return msg({ error: 'That essay is already here.' }); msg(j); if (!j.error) onDone(); };
  return (
    <div className="tk-panel" role="group" aria-label="Add an essay by its link">
      <div className="tk-two">
        <label className="fld">Link<input type="url" value={v.url} placeholder="https://" onChange={e => setV({ ...v, url: e.target.value })} /></label>
        <label className="fld">Title<input type="text" value={v.title} onChange={e => setV({ ...v, title: e.target.value })} /></label>
        <label className="fld">Author<input type="text" value={v.author} onChange={e => setV({ ...v, author: e.target.value })} /></label>
        <label className="fld">Publication<input type="text" value={v.publication} onChange={e => setV({ ...v, publication: e.target.value })} /></label>
        <label className="fld">Licence, if the page states one<input type="text" value={v.licence} placeholder="e.g. CC BY 4.0" onChange={e => setV({ ...v, licence: e.target.value })} /></label>
        <label className="fld">How to reach the author<input type="text" value={v.contact} placeholder="Email, site or Substack" onChange={e => setV({ ...v, contact: e.target.value })} /></label>
      </div>
      <div className="tk-acts"><button type="button" className="chip pine" onClick={save}>Add to Discover</button><button type="button" className="link" onClick={onClose}>Cancel</button></div>
      <Msg m={m} />
    </div>
  );
}

// ---------------------------------------------------------------- Queue
export function Queue({ initial, team = [], connected }) {
  const [rows, setRows] = useState(null);
  const [sel, setSel] = useState(initial || null);
  const load = useCallback(async () => { const j = await getJSON('/api/ops/tarka?view=queue'); setRows(j.rows || []); setSel(s => (j.rows || []).some(r => r.id === s) ? s : (j.rows || [])[0]?.id || null); }, []);
  useEffect(() => { load(); }, [load]);
  const month = new Date().toISOString().slice(0, 7);
  const failed = (rows || []).filter(r => r.push_error);
  return (
    <div className="tk">
      {failed.map(r => (
        <div key={r.id} className="tk-alert" role="alert">
          <span><b>Push failed for {r.prep?.title || r.title}.</b> <span className="sub">{r.push_error.message} The piece is still here with everything you prepared.</span></span>
          <span className="tk-acts"><button type="button" className="chip" onClick={() => setSel(r.id)}>Open it</button><a className="chip" href="/ops/tarka?view=setup">Substack connection</a></span>
        </div>))}
      <div className="tk-bar"><span className="sub"><b style={{ color: 'var(--ink)' }}>{(rows || []).filter(r => String(r.planned_date).startsWith(month)).length} planned this month</b> · sorted by planned date</span><a className="chip" href="/ops/tarka">Add from the Archive</a></div>
      {!rows ? <p className="ops-empty">Loading…</p> : !rows.length ? <p className="ops-empty">Nothing is queued. Add an article from the Archive, or an outside piece once its author says yes.</p> : (
        <div className="tk-cols">
          <ul className="tk-queue" aria-label="Queued pieces">{rows.map(r => (
            <li key={r.id}><button type="button" aria-pressed={sel === r.id} onClick={() => setSel(r.id)}>
              <b>{r.prep?.title || r.title}</b>
              <small>{r.source === 'archive' ? 'EP archive' : r.publication || 'Outside'} · {r.editor || 'No editor'} · {r.planned_date ? day(r.planned_date) : 'No date'}</small>
              <small>Checklist {r.checklist.filter(c => c.done).length} of {r.checklist.length}</small>
            </button></li>))}</ul>
          {sel && <Prep key={sel} id={sel} team={team} connected={connected} onChange={load} />}
        </div>)}
    </div>
  );
}

function Prep({ id, team, connected, onChange }) {
  const [d, setD] = useState(null);
  const [p, setP] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [bodyDirty, setBodyDirty] = useState(false);
  const [busy, setBusy] = useState('');
  const [m, msg] = useMsg();
  const [pasted, setPasted] = useState(null);
  const body = useRef(null);
  const load = useCallback(async () => {
    const j = await getJSON(`/api/ops/tarka?id=${id}`);
    if (!j.piece) return;
    setD(j.piece); setP({ ...j.piece.prep, editor: j.piece.editor || '', planned_date: j.piece.planned_date || '' }); setDirty(false); setBodyDirty(false);
    if (body.current) body.current.innerHTML = j.piece.body_html || '';
  }, [id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (d && body.current && !bodyDirty) body.current.innerHTML = d.body_html || ''; }, [d]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !p) return <section className="tk-prep"><p className="sub">Loading…</p></section>;
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); setDirty(true); };
  const setCheck = (k, v) => { setP(x => ({ ...x, checks: { ...(x.checks || {}), [k]: v } })); setDirty(true); };
  const save = async () => {
    setBusy('save');
    const { editor, planned_date, ...prep } = p;
    const j = await api({ action: 'prep', id, prep, editor, planned_date, before: d.updated_at, ...(bodyDirty ? { body_html: body.current.innerHTML } : {}) });
    setBusy(''); msg(j, 'Saved.');
    if (!j.error) { await load(); onChange(); }
    return !j.error;
  };
  const push = async () => {
    if ((dirty || bodyDirty) && !(await save())) return;
    setBusy('push'); const j = await api({ action: 'push', id }); setBusy('');
    msg(j, `Draft made in Substack.${j.note ? ' ' + j.note : ''}`);
    if (!j.error && j.draft?.edit_url) window.open(j.draft.edit_url, '_blank', 'noopener');
    onChange(); load();
  };
  const copy = async () => {
    if ((dirty || bodyDirty) && !(await save())) return;
    const j = await api({ action: 'copy', id });
    if (j.error) return msg(j);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([j.html], { type: 'text/html' }), 'text/plain': new Blob([j.html.replace(/<[^>]+>/g, '\n').replace(/\n{2,}/g, '\n\n')], { type: 'text/plain' }) })]);
      msg(null, 'Copied. In Substack, start a new post and paste. Then say it’s pasted, below.');
    } catch { msg({ error: 'Your browser didn’t allow copying. Try again, or use Chrome.' }); }
    setPasted('');
  };
  const cmd = (c, v) => { body.current?.focus(); document.execCommand(c, false, v); setBodyDirty(true); };
  const checks = d.checklist.map(c => ({ ...c, done: c.key === 'permission' ? c.done : !!p.checks?.[c.key] }));
  const open = checks.filter(c => !c.done).length;
  return (<>
    <section className="tk-prep" aria-label="Prepare the piece">
      <div className="tk-bar" style={{ alignItems: 'flex-start' }}>
        <div><Status s={d.status} /><h2>{d.title}</h2><span className="sub">{d.source === 'archive' ? `From the EP archive · ${d.author || 'author unknown'}` : `${d.publication || 'Outside piece'} · ${d.author || ''}`}{d.word_count ? ` · ${d.word_count.toLocaleString()} words` : ''} · <a href={d.url} target="_blank" rel="noopener">original ↗</a></span></div>
        <div className="tk-acts">
          <label className="fld">Editor<select value={p.editor} onChange={e => set('editor', e.target.value)}><option value="">Nobody yet</option>{[...new Set([p.editor, ...team].filter(Boolean))].map(n => <option key={n}>{n}</option>)}</select></label>
          <label className="fld">Planned date<input type="date" value={p.planned_date} onChange={e => set('planned_date', e.target.value)} /></label>
        </div>
      </div>
      <div className="tk-two">
        <label className="fld">Substack title<input type="text" value={p.title || ''} onChange={e => set('title', e.target.value)} /></label>
        <label className="fld">Subtitle<input type="text" value={p.subtitle || ''} onChange={e => set('subtitle', e.target.value)} /></label>
      </div>
      <label className="fld">Republication note · goes at the top<input type="text" value={p.note || ''} onChange={e => set('note', e.target.value)} /></label>
      <div className="tk-two">
        <label className="fld">Author bio · goes at the end<textarea rows={4} value={p.bio || ''} onChange={e => set('bio', e.target.value)} placeholder="Two or three lines about the author" /></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="fld">Featured image (link)<input type="url" value={p.image_url || ''} onChange={e => set('image_url', e.target.value)} /></label>
          {p.image_url && <img src={p.image_url} alt="" style={{ width: '100%', maxHeight: 120, objectFit: 'cover' }} referrerPolicy="no-referrer" />}
          <label className="fld">Substack section (its number, if it goes in one)<input type="text" value={p.section || ''} onChange={e => set('section', e.target.value)} /></label>
        </div>
      </div>
      <div>
        <div className="tk-bar"><span className="fld">Body, cleaned</span><span className="sub">{d.footnotes ? `${d.footnotes} footnote${d.footnotes === 1 ? '' : 's'}: they become numbered notes; check the list at the end` : 'Old site markup removed'}{d.source === 'web' && <> · <button type="button" className="link" onClick={async () => { const j = await api({ action: 'refetch', id }); msg(j, 'Fetched again.'); if (!j.error) load(); }}>fetch again</button></>}</span></div>
        <div className="tk-tools" role="toolbar" aria-label="Formatting">
          <button type="button" onClick={() => cmd('bold')}>B</button><button type="button" onClick={() => cmd('italic')}><em>I</em></button>
          <button type="button" onClick={() => cmd('formatBlock', 'h2')}>Heading</button><button type="button" onClick={() => cmd('formatBlock', 'p')}>Paragraph</button>
          <button type="button" onClick={() => cmd('formatBlock', 'blockquote')}>Quote</button>
          <button type="button" onClick={() => { const u = prompt('Link address'); if (u) cmd('createLink', u); }}>Link</button>
          <button type="button" onClick={() => cmd('removeFormat')}>Clear</button>
        </div>
        <div ref={body} className="tk-body" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Article body" onInput={() => setBodyDirty(true)} />
      </div>
      <div className="tk-acts">
        <button type="button" className="chip pine" disabled={!(dirty || bodyDirty) || !!busy} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        {(dirty || bodyDirty) && <span className="sub">Unsaved changes</span>}
        <button type="button" className="link" style={{ marginLeft: 'auto' }} onClick={async () => { const j = await api({ action: 'unqueue', id }); msg(j); if (!j.error) onChange(); }}>Take out of the queue</button>
      </div>
      <Msg m={m} />
    </section>
    <aside className="tk-side" aria-label="Before it goes">
      <div><span className="cap">Before it goes</span><div className="tk-big" style={{ fontSize: 24 }}>{checks.length - open} of {checks.length} done</div></div>
      <ul className="tk-checks">{checks.map(c => (
        <li key={c.key}><label><input type="checkbox" checked={c.done} disabled={c.key === 'permission'} onChange={e => setCheck(c.key, e.target.checked)} /><span>{c.label}<small>{c.key === 'permission' ? (c.done ? (d.permission?.proof ? 'The author’s yes is on file' : 'The licence allows reuse') : 'Waiting for the author’s yes (Discover)') : c.sub}</small></span></label></li>))}</ul>
      <button type="button" className="chip pine big" disabled={!!busy || open > 0 || !connected} onClick={push}>{busy === 'push' ? 'Making the draft…' : 'Push to Substack draft'}</button>
      <button type="button" className="chip big" onClick={copy}>Copy for Substack</button>
      {pasted != null && (
        <div className="tk-panel">
          <label className="fld">Pasted it? The draft’s address in Substack (optional)<input type="url" value={pasted} placeholder="https://www.tarkajournal.com/publish/post/…" onChange={e => setPasted(e.target.value)} /></label>
          <button type="button" className="chip" onClick={async () => { const j = await api({ action: 'pasted', id, link: pasted }); msg(j); if (!j.error) onChange(); }}>It’s in Substack</button>
        </div>)}
      <span className="sub">{connected ? 'Makes a private draft on Tarka’s Substack. Ops never publishes: finish and schedule it in Substack.' : 'Substack isn’t connected yet, so Push is off. Copy for Substack works now.'}{open > 0 && connected ? ' Tick the checklist to switch Push on.' : ''}</span>
      <History items={d.history} />
    </aside>
  </>);
}

// ---------------------------------------------------------------- In Substack and Republished
export function InSubstack() {
  const [data, setData] = useState(null);
  const [m, msg] = useMsg();
  const load = useCallback(async () => setData(await getJSON('/api/ops/tarka?view=substack')), []);
  useEffect(() => { load(); }, [load]);
  const check = async () => { const r = await fetch('/api/ops/tarka-sync', { method: 'POST' }); const j = await r.json().catch(() => ({})); msg(j, `Checked: ${j.moved || 0} went live.`); load(); };
  return (
    <div className="tk">
      <div className="tk-bar"><span className="sub">Private drafts waiting in Substack. Ops checks Tarka’s posts every day; when a draft goes live it moves to Republished on its own.{data?.sync ? ` Last checked ${ago(data.sync.at)}.` : ''}</span><button type="button" className="chip" onClick={check}>Check Substack now</button></div>
      <Msg m={m} />
      {!data ? <p className="ops-empty">Loading…</p> : !data.rows?.length ? <p className="ops-empty">No drafts waiting in Substack.</p> : (
        <div className="tk-table"><table>
          <thead><tr><th>Piece</th><th>Source</th><th>Sent by</th><th>Sent</th><th>Status</th><th></th></tr></thead>
          <tbody>{data.rows.map(d => (
            <tr key={d.id}>
              <td className="t"><b>{d.prep?.title || d.title}</b>{d.author}</td>
              <td>{d.source === 'archive' ? 'EP archive' : `${d.publication || 'Outside'} · permission on file`}</td>
              <td>{d.pushed_by}{d.by_hand ? ' (pasted)' : ''}</td><td>{day(d.pushed_at)}</td><td><Status s={d.status} /></td>
              <td><span className="tk-acts">{d.substack_edit_url && <a className="chip" href={d.substack_edit_url} target="_blank" rel="noopener">Open in Substack ↗</a>}<button type="button" className="link" onClick={async () => { if (!confirm('Only do this if the draft was deleted in Substack. Back to the queue?')) return; const j = await api({ action: 'back', id: d.id }); msg(j); load(); }}>Back to queue</button></span></td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
}
// Posts that ran on Tarka's Substack before Ops: probable matches with archive articles, each confirmed or turned down by a person
function PastMatches({ onChange }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [m, msg] = useMsg();
  const load = useCallback(async () => setData(await getJSON('/api/ops/tarka?view=past')), []);
  useEffect(() => { load(); }, [load]);
  const find = async () => { setBusy(true); const j = await api({ action: 'past-find' }); setBusy(false); msg(j, `Read ${j.posts} posts on Tarka’s Substack: ${j.candidates} possible match${j.candidates === 1 ? '' : 'es'} to check.`); load(); };
  const decide = async (r, yes) => { const j = await api({ action: 'past-decide', postId: r.post.id, pieceId: r.pieceId, yes }); msg(j, yes ? `Marked “${r.piece.title}” as republished.` : 'Noted: not the same piece.'); load(); if (yes) onChange(); };
  const rows = data?.rows || [];
  return (
    <section className="tk-panel" aria-label="Already on Substack">
      <div className="tk-bar">
        <span><span className="cap">Already on Tarka’s Substack?</span><br /><span className="sub">Archive articles whose title matches a post Tarka has published. Check each pair: only a yes marks the article as republished.{data?.run ? ` Last looked ${ago(data.run.at)} (${data.run.posts} posts).` : ''}</span></span>
        <button type="button" className="chip" disabled={busy} onClick={find}>{busy ? 'Reading Substack…' : 'Look for matches now'}</button>
      </div>
      <Msg m={m} />
      {!data ? <p className="sub">Loading…</p> : !rows.length ? <p className="sub">{data.run ? 'No matches waiting.' : 'Not looked yet.'}</p> : (
        <div className="tk-table"><table>
          <thead><tr><th>In the archive</th><th>On Tarka’s Substack</th><th>Match</th><th></th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={`${r.post.id}:${r.pieceId}`}>
              <td className="t"><b>{r.piece.title}</b>{[r.piece.author, year(r.piece.published)].filter(Boolean).join(' · ')} · <a href={r.piece.url} target="_blank" rel="noopener">archive ↗</a></td>
              <td className="t"><b>{r.post.title}</b>{r.post.subtitle ? `${r.post.subtitle} · ` : ''}{day(r.post.date)} · <a href={r.post.url} target="_blank" rel="noopener">Substack ↗</a></td>
              <td>{r.score >= 0.99 ? 'Same title' : 'Close title'}</td>
              <td><span className="tk-acts"><button type="button" className="chip pine" onClick={() => decide(r, true)}>Yes, same piece</button><button type="button" className="chip" onClick={() => decide(r, false)}>Not a match</button></span></td>
            </tr>))}</tbody>
        </table></div>)}
    </section>
  );
}

export function Republished({ counts }) {
  const [rows, setRows] = useState(null);
  const [src, setSrc] = useState('');
  const loadRows = useCallback(() => getJSON('/api/ops/tarka?view=republished').then(j => setRows(j.rows || [])), []);
  useEffect(() => { loadRows(); }, [loadRows]);
  const shown = (rows || []).filter(d => !src || d.source === src);
  return (
    <div className="tk">
      <div className="ops-tiles" role="list">
        {[[counts.republished, 'republished in all'], [counts.republishedArchive, 'from the EP archive'], [counts.republishedWeb, 'outside pieces, with permission'], [counts.liveThisMonth, 'went live this month']].map(([n, l]) => <div className="ops-tile" role="listitem" key={l}><span className="n">{n}</span><span className="l">{l}</span></div>)}
      </div>
      <PastMatches onChange={loadRows} />
      <div className="tk-reasons" role="group" aria-label="Source">{[['', 'All'], ['archive', 'EP archive'], ['web', 'Outside']].map(([v, l]) => <button key={v} type="button" aria-pressed={src === v} onClick={() => setSrc(v)}>{l}</button>)}</div>
      {!rows ? <p className="ops-empty">Loading…</p> : !shown.length ? <p className="ops-empty">Nothing republished yet.</p> : (
        <div className="tk-table"><table>
          <thead><tr><th>Piece</th><th>Original source</th><th>Editor</th><th>Went live</th><th></th></tr></thead>
          <tbody>{shown.map(d => (
            <tr key={d.id}>
              <td className="t"><b>{d.prep?.title || d.title}</b>{d.author}</td>
              <td>{d.source === 'archive' ? `EP archive, ${year(d.published)}${d.tarka_issue ? ` · Tarka ${d.tarka_issue}` : ''}${d.matched_past ? ' · before Ops' : ''}` : `${d.publication || 'Outside'}, with permission`}</td>
              <td>{d.editor}</td><td>{day(d.published_at)}</td>
              <td>{d.substack_url && <a className="chip" href={d.substack_url} target="_blank" rel="noopener">On Substack ↗</a>}</td>
            </tr>))}</tbody>
        </table></div>)}
    </div>
  );
}

// ---------------------------------------------------------------- Setup
export function Setup({ settings, director, connected, pub }) {
  const [v, setV] = useState({ vision: settings.vision || '', sources: (settings.sources || []).join('\n'), audience: settings.audience || 'everyone' });
  const [conn, setConn] = useState(settings.connection || null);
  const [m, msg] = useMsg();
  const save = async () => { const j = await api({ action: 'setup', ...v }); msg(j, 'Saved.'); };
  const check = async () => { const j = await api({ action: 'check' }); setConn(j); };
  const failed = settings.lastImport?.failed || [];
  return (
    <div className="tk">
      <section className="tk-panel">
        <span className="cap">Tarka’s editorial vision</span>
        <span className="sub">What Tarka republishes: themes, traditions, tone, length, what it avoids. The research scan scores every essay against this, so a page of plain description works best.</span>
        <textarea rows={10} value={v.vision} disabled={!director} onChange={e => setV({ ...v, vision: e.target.value })} aria-label="Editorial vision" />
        <span className="cap">Sources to watch</span>
        <span className="sub">One per line: a publication, Substack, journal, scholar’s blog or open-access repository, by name or address. The scan looks here first.</span>
        <textarea rows={8} value={v.sources} disabled={!director} onChange={e => setV({ ...v, sources: e.target.value })} aria-label="Sources to watch" />
        <label className="fld" style={{ maxWidth: 320 }}>Republished pieces go to<select value={v.audience} disabled={!director} onChange={e => setV({ ...v, audience: e.target.value })}><option value="everyone">All Substack readers</option><option value="paid">Paid subscribers only</option></select></label>
        {director ? <div className="tk-acts"><button type="button" className="chip pine" onClick={save}>Save</button></div> : <span className="sub">Only directors change these.</span>}
        <Msg m={m} />
      </section>
      <section className="tk-panel">
        <span className="cap">Substack connection</span>
        <span className="tk-acts"><Status s={conn?.ok ? 'available' : 'declined'} /><span>{connected ? (conn ? conn.message : `Set up for ${pub}. Check it’s still signed in.`) : 'Not connected.'}</span>{conn?.at && <span className="sub">checked {ago(conn.at)}</span>}</span>
        <span className="sub">Ops makes drafts through Substack’s own editor endpoint, signed in as a Tarka staff account. It isn’t an official Substack feature: Substack can change it, and the sign-in expires every few months. When that happens, Push stops and says so; Copy for Substack always works. To connect or reconnect: sign in to Substack as the Tarka account in a browser, copy the cookie called substack.sid, and put it in the ep-ops project on Vercel as TARKA_SUBSTACK_SID (and the account’s user number as TARKA_SUBSTACK_USER_ID, for the byline).</span>
        {connected && <div className="tk-acts"><button type="button" className="chip" onClick={check}>Check the connection</button></div>}
      </section>
      <section className="tk-panel">
        <span className="cap">Archive import</span>
        <span className="sub">{settings.lastImport ? `Last run ${day(settings.lastImport.at)} by ${settings.lastImport.by}: ${settings.lastImport.total} articles found${failed.length ? `, ${failed.length} couldn’t be read` : ''}.` : 'Not run yet. A director runs it from the Archive tab.'}</span>
        {failed.length > 0 && <ul className="tk-hist">{failed.slice(0, 30).map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noopener">{x.url.replace(/^https?:\/\/[^/]+/, '')}</a><span>{x.error}</span></li>)}</ul>}
      </section>
    </div>
  );
}
