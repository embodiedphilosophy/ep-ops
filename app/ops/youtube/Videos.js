'use client';
import { useEffect, useState } from 'react';
import { Proposals, hms } from './Studio';

// Videos (Dec 2026, was YouTube): choose this week's videos. A course video can become a YouTube cut, Instagram Reel clips, or both.
async function call(body) {
  const r = await fetch('/api/ops/youtube', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
const day = iso => iso ? new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
const when = iso => iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
const ago = iso => iso ? (Date.now() - Date.parse(iso)) / 60e3 : 0;
const mmss = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// ---------- Choose a video: recent course videos, the Monday suggestions, or a search of Vimeo ----------
export function Choose({ proposals, series, hasWeek }) {
  const [src, setSrc] = useState('recent');
  const waiting = proposals.filter(p => p.status === 'proposed').length;
  const SRC = [['recent', 'Recent course videos'], ['suggested', `Suggested for YouTube${waiting ? ` (${waiting})` : ''}`], ['search', 'Search Vimeo']];
  return (
    <section className="vid-choose" aria-label="Choose a video">
      <div className="vid-src" role="tablist" aria-label="Where the videos come from">
        {SRC.map(([k, name]) => <button key={k} type="button" role="tab" aria-selected={src === k} className={src === k ? 'on' : ''} onClick={() => setSrc(k)}>{name}</button>)}
      </div>
      {src === 'recent' && <><p className="ops-help">The newest course recordings on Vimeo, the same replays that go to Circle.</p><VideoList series={series} /></>}
      {src === 'suggested' && <><p className="ops-help">Five talks from the Studio-Produced archive, picked each Monday for YouTube.</p><Proposals rows={proposals} series={series} hasWeek={hasWeek} /></>}
      {src === 'search' && <Search series={series} />}
    </section>);
}

function Search({ series }) {
  const [q, setQ] = useState(''), [go, setGo] = useState('');
  return (<>
    <form className="vid-search" onSubmit={e => { e.preventDefault(); setGo(q.trim()); }}>
      <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="A teacher, a topic, a course title…" aria-label="Search Vimeo" />
      <button className="btn primary" disabled={q.trim().length < 2}>Search</button>
    </form>
    {go ? <VideoList key={go} q={go} series={series} /> : <p className="ops-help">Searches every video in EP’s Vimeo account.</p>}
  </>);
}

function VideoList({ q = '', series }) {
  const [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    let live = true;
    fetch(`/api/ops/youtube?${q ? `q=${encodeURIComponent(q)}` : 'videos=recent'}`).then(r => r.json().then(j => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (!live) return; if (!ok) throw new Error(j.error); setList(j.videos || []); })
      .catch(e => live && setErr(e.message || 'Couldn’t reach Vimeo'));
    return () => { live = false; };
  }, [q]);
  if (err) return <p className="ops-err" role="alert">{err}</p>;
  if (!list) return <p className="ops-help" role="status">Loading videos from Vimeo…</p>;
  if (!list.length) return <p className="ops-empty-box">{q ? 'Nothing on Vimeo matches that.' : 'No recent course videos on Vimeo.'}</p>;
  return <ul className="vid-grid">{list.map(v => <VideoCard key={v.vimeo_id} v={v} series={series} />)}</ul>;
}

function VideoCard({ v, series }) {
  const [mode, setMode] = useState(''), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [done, setDone] = useState({});
  const [teacher, setTeacher] = useState(''), [ser, setSer] = useState(series[series.length - 1]);
  async function act(action, extra, said) {
    setBusy(action); setErr('');
    try { await call({ action, vimeo_id: v.vimeo_id, ...extra }); setDone(d => ({ ...d, [action]: said })); setMode(''); }
    catch (e) { setErr(e.message); }
    setBusy('');
  }
  return (
    <li className="vid-card">
      <a className="pic" href={v.link} target="_blank" rel="noreferrer">{v.picture ? <img src={v.picture} alt="" loading="lazy" /> : <small>No preview</small>}{v.duration_sec ? <span className="len mono">{hms(v.duration_sec)}</span> : null}</a>
      <span className="ttl">{v.title}</span>
      <span className="ops-help mono">{day(v.created)}</span>
      {err && <span className="ops-err" role="alert">{err}</span>}
      {Object.values(done).map(t => <span key={t} className="ops-say" role="status">{t}</span>)}
      {mode === 'clips' ? (
        <span className="vid-form">
          <label>Teacher<input value={teacher} onChange={e => setTeacher(e.target.value)} placeholder="Who is speaking" autoFocus /></label>
          <span className="ops-help">The pipeline finds 4–5 moments and cuts each to 9:16 with captions. They go to the Social library with a caption in the teacher’s words, signed with this name.</span>
          <span className="acts"><button className="btn primary" disabled={!!busy || !teacher.trim()} onClick={() => act('clips', { teacher }, 'Finding Reel clips. They appear under Instagram clips in about 10–15 minutes.')}>{busy ? 'Starting…' : 'Find the clips'}</button>
            <button className="btn ghost" onClick={() => setMode('')}>Cancel</button></span>
        </span>
      ) : mode === 'yt' ? (
        <span className="vid-form">
          <label>Teacher<input value={teacher} onChange={e => setTeacher(e.target.value)} placeholder="Who is speaking" autoFocus /></label>
          <label>Series<select value={ser} onChange={e => setSer(e.target.value)}>{series.map(s => <option key={s}>{s}</option>)}</select></label>
          <span className="ops-help">The pipeline picks the best 15–20 minutes. The cut waits under YouTube review, where everything can be changed.</span>
          <span className="acts"><button className="btn primary" disabled={!!busy || !teacher.trim()} onClick={() => act('youtube', { teacher, series: ser }, 'Cutting for YouTube. It appears under YouTube review in about 10 minutes.')}>{busy ? 'Starting…' : 'Make the cut'}</button>
            <button className="btn ghost" onClick={() => setMode('')}>Cancel</button></span>
        </span>
      ) : (
        <span className="acts">
          {!done.clips && <button className="btn primary" disabled={!!busy} onClick={() => setMode('clips')}>Find Reel clips</button>}
          {!done.youtube && <button className="btn ghost" disabled={!!busy} onClick={() => setMode('yt')}>Make a YouTube cut</button>}
        </span>
      )}
    </li>);
}

// ---------- Instagram clips: each video sent for clips, and its vertical moments ----------
export function ClipSets({ sets }) {
  if (!sets.length) return <p className="ops-empty-box">No clips yet. Choose a video and press Find Reel clips.</p>;
  return <div className="vid-sets">{sets.map(s => <ClipSet key={s.id} s={s} />)}</div>;
}

function ClipSet({ s: initial }) {
  const [s, setS] = useState(initial), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [editing, setEditing] = useState(-1);
  // A set straight from the API has no player addresses yet; the clips keep the ones the page was given
  const keepPlayers = set => setS(prev => ({ ...set, clips: (set.clips || []).map((c, k) => ({ ...c, player: prev.clips?.[k]?.player })) }));
  async function retry() {
    setBusy('retry'); setErr('');
    try { const { set } = await call({ action: 'clips-retry', id: s.id }); setS(set); } catch (e) { setErr(e.message); }
    setBusy('');
  }
  async function useClip(i) {
    setBusy(`use${i}`); setErr('');
    try {
      const { video } = await call({ action: 'reel', id: s.id, index: i });
      sessionStorage.setItem('ep-reel-seed', JSON.stringify({ video: { id: video.id, image_id: '', name: video.name }, ...(video.caption && { _caption: video.caption }) }));
      window.location.href = '/ops/publish?view=compose&make=reel&seed=1';
    } catch (e) { setErr(e.message); setBusy(''); }
  }
  return (
    <article className="ops-panel vid-set">
      <header className="head">
        <span><span className="ops-eyebrow">Asked for by {s.asked_by} · {when(s.asked_at)}</span><h2><a href={s.link} target="_blank" rel="noreferrer">{s.title}</a></h2></span>
        <span className="st"><i className={`sq ${s.status === 'ready' ? 'green' : s.status === 'failed' ? 'red' : 'amber'}`} />{s.status === 'ready' ? `${s.clips.length} clips` : s.status === 'failed' ? 'Didn’t work' : 'Finding moments…'}</span>
      </header>
      {err && <p className="ops-err" role="alert">{err}</p>}
      <Library s={s} setS={keepPlayers} />
      {s.status === 'finding' && <p className="ops-help">The pipeline is reading the transcript for moments that stand alone, then cutting each to 9:16 with captions. This usually takes 10–15 minutes.
        {ago(s.asked_at) > 40 && <> Taking longer than it should. <button className="btn ghost" disabled={!!busy} onClick={retry}>Start it again</button></>}</p>}
      {s.status === 'failed' && <p className="ops-help">{s.error || 'The clips job stopped.'} <button className="btn ghost" disabled={!!busy} onClick={retry}>Try again</button></p>}
      {s.status === 'ready' && (
        <ul className="vid-clips">
          {s.clips.map((c, i) => (
            <li key={c.vimeo_id} className={[s.reel_index === i ? 'chosen' : '', editing === i ? 'editing' : ''].filter(Boolean).join(' ')}>
              <div className="frame"><iframe src={c.player} title={`Clip ${i + 1} of ${s.title}`} allow="fullscreen; picture-in-picture" loading="lazy" /></div>
              <span className="mono">{hms(c.start_sec)}–{hms(c.end_sec)} · {Math.round(c.end_sec - c.start_sec)} sec</span>
              {c.opening_words && <span className="quote">“{c.opening_words}”</span>}
              {c.why && <span className="ops-help">{c.why}</span>}
              <Captions s={s} i={i} open={editing === i} setOpen={o => setEditing(o ? i : -1)} onSet={keepPlayers} />
              {c.resend && !c.drive_id && <span className="ops-help">The captions were corrected after {c.chosen_by || 'someone'} chose this clip. Use it again to send the corrected version to the Reel maker.</span>}
              {editing !== i && (c.drive_id ? <span className="acts"><span className="ops-say">Chosen for a Reel by {c.chosen_by}</span>
                <button className="btn ghost" disabled={!!busy} onClick={() => useClip(i)}>Open the Reel maker again</button></span>
                : <button className="btn primary" disabled={!!busy || c.recaptioning} onClick={() => useClip(i)}>{busy === `use${i}` ? 'Copying to Drive…' : 'Use for this week’s Reel'}</button>)}
            </li>))}
        </ul>)}
    </article>);
}

// Captions on one clip: corrected line by line, then the clip is made again with the new words (same timing and style)
function Captions({ s, i, open, setOpen, onSet }) {
  const c = s.clips[i];
  const [texts, setTexts] = useState([]), [saving, setSaving] = useState(false), [err, setErr] = useState('');
  if (!c.captions?.length) return null;
  const working = c.recaptioning && ago(c.recaption_asked_at) <= 20;
  function start() { setTexts(c.captions.map(l => l.words.map(w => w.w).join(' '))); setErr(''); setOpen(true); }
  async function save() {
    setSaving(true); setErr('');
    try { const { set } = await call({ action: 'clip-captions', id: s.id, index: i, lines: texts }); onSet(set); setOpen(false); }
    catch (e) { setErr(e.message); }
    setSaving(false);
  }
  if (open) return (
    <div className="vid-caps">
      <p className="ops-help">Fix any word that’s wrong, such as a name or a Sanskrit term. Clear a line to drop it. The clip is then made again with your words, in the same style and timing.</p>
      <ol>{c.captions.map((l, k) => (
        <li key={k}><span className="mono">{mmss(l.s)}</span>
          <input value={texts[k] ?? ''} onChange={e => setTexts(t => t.map((x, j) => j === k ? e.target.value : x))} aria-label={`Caption at ${mmss(l.s)}`} /></li>))}
      </ol>
      {err && <p className="ops-err" role="alert">{err}</p>}
      <span className="acts"><button className="btn primary" disabled={saving} onClick={save}>{saving ? 'Sending…' : 'Remake the clip with these captions'}</button>
        <button className="btn ghost" disabled={saving} onClick={() => setOpen(false)}>Cancel</button></span>
    </div>);
  if (working) return <span className="ops-say" role="status">Putting the corrected captions into the video. The new clip replaces this one in about 3–5 minutes; refresh the page to see it.</span>;
  return (<>
    {c.recaptioning && <span className="ops-help">The corrected captions haven’t come back. You can send them again.</span>}
    {c.recaption_error && <span className="ops-err" role="alert">The captions couldn’t be redone: {c.recaption_error}</span>}
    <span className="acts"><button className="btn ghost" onClick={start}>Edit captions</button></span>
  </>);
}

// Who is speaking, and whether the clips have reached the Social library (where the Reel maker offers them)
function Library({ s, setS }) {
  const [name, setName] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  async function send(body) {
    setBusy(true); setErr('');
    try { const { set } = await call(body); setS(set); setName(''); } catch (e) { setErr(e.message); }
    setBusy(false);
  }
  const inLib = (s.clips || []).filter(c => c.library_id).length, failed = (s.clips || []).filter(c => c.library_error && !c.library_id);
  if (!s.teacher) return (
    <form className="vid-teacher" onSubmit={e => { e.preventDefault(); send({ action: 'clips-teacher', id: s.id, teacher: name }); }}>
      <label>Who is speaking?<input value={name} onChange={e => setName(e.target.value)} placeholder="The teacher’s name" /></label>
      <button className="btn primary" disabled={busy || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>
      <span className="ops-help">{s.status === 'ready' ? 'Needed before the clips go to the Social library, where each gets a caption signed with this name.' : 'The clips go to the Social library when they’re ready, each with a caption signed with this name.'}</span>
      {err && <span className="ops-err" role="alert">{err}</span>}
    </form>);
  return (
    <p className="ops-help vid-lib">Teacher: {s.teacher}
      {s.status === 'ready' && (s.library === 'sending' || (!s.library && !inLib) ? <> · <span role="status">Sending the clips to the Social library…</span></>
        : inLib ? <> · {inLib === s.clips.length ? 'All' : `${inLib} of ${s.clips.length}`} clips are in the Social library, ready for the Reel maker.</> : null)}
      {s.status === 'ready' && failed.length > 0 && s.library !== 'sending' && <> <span className="ops-err">{failed.length === 1 ? 'One clip' : `${failed.length} clips`} didn’t reach the library: {failed[0].library_error}</span>
        <button className="btn ghost" disabled={busy} onClick={() => send({ action: 'clips-library', id: s.id })}>Try again</button></>}
      {err && <span className="ops-err" role="alert"> {err}</span>}
    </p>);
}
