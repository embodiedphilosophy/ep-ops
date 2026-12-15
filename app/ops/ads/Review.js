'use client';
import { useEffect, useState } from 'react';
import { usd, TYPES } from './Campaigns';

const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'no date';
const when = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const CROPS = [['1:1', 'square', [36, 36]], ['4:5', 'feed', [32, 40]], ['9:16', 'stories', [27, 48]], ['1.91:1', 'landscape', [48, 25]]];

// The review page for a draft that came from a suggestion: everything a person needs on one page (why it was suggested, the words to edit, the pictures with a way to ask for a change, the audiences, budget and dates,
// the checks that stop Launch, the notes) and the two buttons. Editing uses the same saves as the four steps.
export default function Review({ d, c, locked, act, go, id, load, setErr, setMsg }) {
  const sg = c.meta_settings.suggestion, by = c.meta_settings._edited_by || {}, notes = c.meta_settings.review_notes || [], ch = d.checks, dry = d.mode !== 'live';
  const [floor, setFloor] = useState(undefined), [busy, setBusy] = useState(''), [result, setResult] = useState(null), [note, setNote] = useState('');
  useEffect(() => { fetch('/api/ops/ads-floor').then(r => r.json()).then(j => setFloor(j.floor ? j.floor.headline : (j.reason || ''))).catch(() => setFloor('')); }, []);
  const post = async body => { const r = await fetch('/api/ops/ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({})); return { ok: r.ok, j }; };
  const launch = async () => {
    const ask = `This creates the campaign in Meta and starts it at ${usd(d.total_cents)} a day from ${c.start_date ? day(c.start_date) : 'its start date'}. Copy and pictures are as shown.${dry ? '\n\nLive changes are off, so this will only be recorded: Meta will not be changed.' : ''}`;
    if (!confirm(ask)) return;
    setErr(''); setMsg(''); setResult(null); setBusy('launch');
    const { ok, j } = await post({ action: 'launch', id, confirm: true }); setResult({ ok, ...j }); await load(0); setBusy('');
  };
  const saveDraft = async () => { setBusy('save'); const { ok, j } = await post({ action: 'saveDraft', id }); setResult({ ok, message: j.message, error: j.error }); await load(0); setBusy(''); };
  const addNote = async (ad, text, done) => { const { ok, j } = await post({ action: 'reviewNote', id, ad, text }); if (!ok) setErr(j.error || 'Couldn’t save the note.'); else { setMsg('Note saved.'); done?.(); await load(0); } };
  const canEdit = !locked;
  return (
    <div className="stack" aria-label="Review">
      <section className="ads-panel" aria-label="Why this was suggested">
        <div className="ph"><h2>{sg.kind_label}: {sg.headline}</h2><span className="ads-pill calm">{sg.note}</span></div>
        {sg.why_worded && <p className="sug-worded">{sg.why_worded}</p>}
        <ul className="sug-lines">{sg.lines.map((l, i) => <li key={i}>{l.text} <a href={l.href}>{l.label}</a></li>)}</ul>
        <p className="sub">{sg.confidence.text} Built by {sg.built_by}, {when(sg.built_at)}. <a href="/ops/campaigns?view=next&part=suggestions">Back to Suggestions</a></p>
        {sg.auto && <p className="ads-mode" role="note"><b>Waiting for approval.</b> Ops built this draft by itself ({when(sg.built_at)}). Nothing has been sent to Meta. A person has to read the words and look at the pictures, change anything that is not right, and press Launch.</p>}
        <p className="sug-floor"><b>The revenue floor.</b> {floor === undefined ? 'Reading it…' : floor || 'Ops couldn’t work out the revenue floor just now.'}</p>
      </section>

      <section className="ads-panel" aria-label="Before it can launch">
        <div className="ph"><h2>Before it can launch</h2></div>
        {!ch ? <p className="ops-empty">Checking the draft…</p> : <ul className="ads-checks">{ch.items.map(i => (
          <li key={i.key} className={i.ok ? 'ok' : 'no'}><span className="mark" aria-hidden="true">{i.ok ? '✓' : '✕'}</span><span className="t"><span className="sr">{i.ok ? 'Passed: ' : 'Stops Launch: '}</span>{i.label}</span>
            {!i.ok && i.step < 4 && canEdit && <button className="lnk" onClick={() => go(i.step)}>Fix</button>}</li>))}</ul>}
        {ch && !ch.canStart && <p className="sub" role="status">Launch stays switched off until every line above has a tick.</p>}
      </section>

      <section className="ads-panel" aria-label="The words">
        <div className="ph"><h2>The words</h2><span className="sub">click in a box to edit; it saves when you click away</span></div>
        {d.copysets.map(s => (
          <div key={s.id} className="rev-copy">
            <label>Main text {s.position}<textarea rows={3} defaultValue={s.main_text} key={s.main_text} disabled={!canEdit} onBlur={e => e.target.value !== s.main_text && act({ action: 'editCopy', id, copy_id: s.id, main_text: e.target.value, headline: s.headline }, 'Saved.')} /></label>
            <label>Headline {s.position}<input defaultValue={s.headline} key={s.headline} disabled={!canEdit} onBlur={e => e.target.value !== s.headline && act({ action: 'editCopy', id, copy_id: s.id, main_text: s.main_text, headline: e.target.value }, 'Saved.')} /></label>
            <span className="sub"><span className={`ads-pill ${s.is_placeholder ? 'warn' : 'calm'}`}>{s.source_ref || 'No source'}</span>{by.copy?.[s.position] && ` Edited by ${by.copy[s.position].by}, ${when(by.copy[s.position].at)}`}</span>
          </div>))}
      </section>

      <section className="ads-panel" aria-label="The pictures">
        <div className="ph"><h2>The pictures</h2><span className="sub">each ad in Meta’s sizes</span></div>
        <ul className="rev-ads">{d.creatives.map(x => (
          <li key={x.id} className="rev-ad" aria-label={`Ad ${x.position}`}>
            <b>Ad {x.position}</b><span className="sub">{x.source || 'No picture yet'}{by.creatives?.[x.position] && ` · changed by ${by.creatives[x.position].by}`}</span>
            <span className="sizes">{CROPS.map(([k, name, [w, h]]) => x.images?.[k] ? <img key={k} src={x.images[k]} alt={`Ad ${x.position}, ${name} crop (${k})`} style={{ width: w * 1.6, height: h * 1.6 }} /> : <span key={k} className="blank" style={{ width: w * 1.6, height: h * 1.6 }}>{k}</span>)}</span>
            {notes.filter(n => n.ad === x.position).map((n, i) => <p key={i} className="sub">Note from {n.by}, {when(n.at)}: {n.text}</p>)}
            <AdChange x={x} d={d} canEdit={canEdit} act={act} id={id} addNote={addNote} />
          </li>))}</ul>
      </section>

      <section className="ads-panel" aria-label="Audiences, budget and dates">
        <div className="ph"><h2>Audiences, budget and dates</h2></div>
        <ul className="sug-lines"><li>{TYPES[c.structure]}: {d.adsets.map(a => a.audience_name).join(' · ')}. <button className="lnk" onClick={() => go(1)}>Change</button></li>
          <li>{usd(d.total_cents)} a day · {c.start_date ? `${day(c.start_date)} to ${day(c.end_date)}` : 'no dates yet'}. <button className="lnk" onClick={() => go(3)}>Change</button></li></ul>
      </section>

      <section className="ads-panel rev-note" aria-label="Notes for the next editor">
        <div className="ph"><h2>Notes</h2><span className="sub">stay on the draft for whoever edits next</span></div>
        {notes.length === 0 ? <p className="sub">No notes yet.</p> : <ul className="sug-lines">{notes.map((n, i) => <li key={i}>{n.text} <span className="sub">{n.by}, {when(n.at)}{n.ad ? `, ad ${n.ad}` : ''}</span></li>)}</ul>}
        <label>Leave a note<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} aria-label="Leave a note on the draft" /></label>
        <button className="soc-btn" disabled={note.trim().length < 3} onClick={() => addNote(0, note, () => setNote(''))}>Save the note</button>
      </section>

      {!locked || c.status === 'sent_paused' ? <section className="ads-panel" aria-label="Launch">
        <div className="rev-act">
          <button className="soc-btn primary" disabled={!ch?.canStart || !!busy} onClick={launch}>{busy === 'launch' ? 'Launching…' : 'Launch'}</button>
          {c.status === 'draft' && <button className="soc-btn" disabled={!!busy} onClick={saveDraft}>Save as paused draft</button>}
        </div>
        <p className="sub">Launch sends the campaign to Meta paused, then starts it. {dry ? 'Live changes are off, so it is only recorded.' : ''} Its automatic rules stay off until you switch them on.</p>
        {result && <p className={result.ok ? 'hint' : 'hint err'} role={result.ok ? 'status' : 'alert'}>{result.message || result.error}</p>}
      </section> : null}
      <section aria-label="History"><details><summary className="sub">History of this draft</summary><ul className="sug-lines">{(d.actions || []).map(a => <li key={a.id}>{a.detail || a.kind} <span className="sub">{a.by}, {when(a.at)}{a.dry_run ? ', recorded only' : ''}</span></li>)}</ul></details></section>
    </div>);
}

function AdChange({ x, d, canEdit, act, id, addNote }) {
  const [text, setText] = useState(''), [focus, setFocus] = useState('attention');
  if (!canEdit) return null;
  return (
    <details><summary>Suggest a change</summary>
      <div>
        <label>Swap the picture
          <select value="" aria-label={`Swap the picture for ad ${x.position}`} onChange={e => e.target.value && act({ action: 'chooseArt', id, creative_id: x.id, image_id: e.target.value }, 'The picture was swapped and cut to four sizes.')}>
            <option value="">{d.gallery ? 'Pick another picture…' : 'Loading…'}</option>{(d.gallery || []).map(g => <option key={g.id} value={g.id}>{g.name} · {g.note}</option>)}</select></label>
        <label>Adjust the crop
          <select value={focus} onChange={e => setFocus(e.target.value)} aria-label={`Where to centre ad ${x.position}`}>{(d.crop_focus || []).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <button className="soc-btn" onClick={() => act({ action: 'recrop', id, creative_id: x.id, focus }, 'Cut again.')}>Cut the picture again</button>
        <label>Ask for a change Ops can’t make itself (words on the picture, a different look)
          <textarea rows={2} value={text} onChange={e => setText(e.target.value)} aria-label={`Note for ad ${x.position}`} placeholder="For example: put the offer’s name across the top" /></label>
        <button className="soc-btn" disabled={text.trim().length < 3} onClick={() => addNote(x.position, text, () => setText(''))}>Save the note on ad {x.position}</button>
      </div></details>);
}
