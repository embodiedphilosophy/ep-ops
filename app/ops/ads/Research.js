'use client';
import { useEffect, useState } from 'react';

const API = '/api/ops/ads-outside';
const at = iso => iso ? new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }) : '';
const safe = u => /^https?:\/\//i.test(String(u || ''));
const cap = t => t.slice(0, 1).toUpperCase() + t.slice(1);
const LEVEL = { 'early': 'warn', 'some support': 'calm', 'well supported': 'good' };

function Ours({ o }) {
  return (
    <div className="ar-ours" aria-label="Your numbers">
      <h3>Your numbers</h3>
      <p className="sub">Ours, from your Meta results · the last {o.days} days. These are never sent to the search.</p>
      {o.figures.length > 0
        ? <ul className="ar-figs">{o.figures.map(f => <li key={f.key}><span className="sub">{f.label}</span><b>{f.value} {f.per}</b><span className="sub">from {f.basis}</span></li>)}</ul>
        : <p className="ops-empty" role="status">Not enough results in the last {o.days} days to show our own numbers yet, so none are shown.</p>}
    </div>);
}

function Links({ list }) {
  return list.filter(s => safe(s.url)).map((s, i) => <span key={`${s.id || ''}${s.url}`}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a>{s.host ? ` (${s.host}${s.published ? `, ${s.published}` : ''})` : ''}</span>);
}

function Suggestion({ s, busy, act, text }) {
  return (
    <li className="ar-card" data-kind={s.kind} data-confidence={s.confidence}>
      <div className="ar-chips"><span className="ads-pill calm">{cap(s.kind)}</span><span className={`ads-pill ${LEVEL[s.confidence] || 'calm'}`}>{cap(s.confidence)}</span>{s.status === 'Seen before' && <span className="ads-pill calm">Seen before</span>}</div>
      <h4>{s.headline}</h4>
      <p>{s.why}</p>
      <p className="sub ar-src"><b>Based on:</b> <Links list={s.outside} /></p>
      <p className="sub"><b>From our own numbers:</b> {s.ep.length ? s.ep.map(e => `${e.label}: ${e.text}`).join(' · ') : 'none used: this rests on the outside sources only.'}</p>
      <p><b>Try it small:</b> {s.try_small}</p>
      <p className="sub ar-conf">{s.confidence_text || text[s.confidence]}</p>
      <div className="soc-act">
        {s.can_send && !s.idea_id && <button className="soc-btn primary" disabled={busy} onClick={() => act('send', s.id)}>Send to Programs</button>}
        {s.idea_id && <a className="soc-btn" href="/ops/programs#ideas-from-ads">See it on Programs</a>}
        <button className="soc-btn" disabled={busy} onClick={() => act('dismiss', s.id)}>Dismiss</button>
      </div>
    </li>);
}

function Note({ n }) {
  return (
    <li className="ar-note" data-status={n.status}>
      <div className="ph"><p>{n.statement}</p><span className={`ads-pill ${n.status === 'New' ? 'warn' : 'calm'}`}>{n.status}</span></div>
      {n.compare && <p className="ar-cmp">{`Ours: ${n.compare.ours} ${n.compare.per}. Outside: ${n.compare.outside} ${n.compare.per} (${n.sources[0]?.title || 'source'}${n.sources[0]?.published ? `, published ${n.sources[0].published}` : ''}).`}</p>}
      <p className="sub ar-src">Source{n.sources.length === 1 ? '' : 's'}: {n.sources.filter(s => safe(s.url)).map((s, i) => <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a></span>)} · read on {at(n.read_at)}{n.sources[0]?.published ? ` · published ${n.sources[0].published}` : ''}</p>
      <div className="ar-words"><span className="sub">The words the statement rests on</span>{n.sources.map(s => <blockquote key={s.url}>“{s.snippet}”</blockquote>)}</div>
    </li>);
}

// The statements, grouped by what they answer (plain topic names, in the order of the questions)
function Grouped({ notes, names }) {
  const letters = Object.keys(names).filter(l => notes.some(n => n.topic === l));
  return letters.map(l => <div key={l} className="ar-topic"><h4>{names[l]}</h4><ol className="ar-notes">{notes.filter(n => n.topic === l).map(n => <Note key={n.id} n={n} />)}</ol></div>);
}

export default function Research() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [week, setWeek] = useState('');
  const load = w => fetch(`${API}${w ? `?week=${w}` : ''}`).then(r => r.json().then(j => r.ok ? (setD(j), setErr('')) : setErr(j.error || 'Couldn’t read the outside research'))).catch(() => setErr('Couldn’t read the outside research'));
  useEffect(() => { load(''); }, []);
  const post = async body => { const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'That didn’t work. Try again in a moment.'); return j; };
  const look = async () => {
    setBusy(true); setErr(''); setMsg('Looking… this takes up to two minutes.');
    try { const j = await post({ action: 'run' }); setMsg(j.message); setWeek(''); await load(''); }
    catch (e) { setMsg(''); setErr(e.message); }
    setBusy(false);
  };
  const act = async (action, id) => { setBusy(true); setErr(''); setMsg(''); try { const j = await post({ action, id }); setMsg(j.message || ''); await load(week); } catch (e) { setErr(e.message); } setBusy(false); };
  const w = d?.week, lk = d?.last_look, sg = d?.suggestions, shown = (sg?.items || []).filter(s => s.status !== 'Dismissed'), hidden = (sg?.items || []).length - shown.length;
  const pick = x => { setWeek(x); load(x); };
  return (
    <section className="ads-panel ar" id="outside" aria-label="Outside research">
      <div className="ph"><div><h2>Outside research</h2><p className="sub">Once a week, a look at what is happening outside EP that could matter to the ads and the courses: which ad approaches are working, which course topics are growing, how courses are priced, how ad costs are moving this season, and what Meta has changed. From those checked facts it then suggests a few things to try. It only informs: it changes no rule and no ad.</p></div>
        <button className="soc-btn" disabled={busy || !d} onClick={look}>Look now</button></div>
      <p className="ar-label" role="note"><span className="ads-pill calm">Outside information</span> This is outside information, not about our own ads.</p>
      <p className="sub">Every fact below links to the page it came from, and is left out if its link, its numbers or its words don’t check against what the search returned. “Look now” makes one search run (up to {d?.max_searches || 8} web searches and one write-up) and then one short request that writes the suggestions, on our Anthropic account, in addition to the Monday one.</p>
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
      {!d && !err && <p className="ops-empty">Reading the outside research…</p>}
      {d && !d.ai && <p className="ads-mode" role="status"><b>Not connected yet.</b> The look needs the Anthropic key, which isn’t set up. Nothing is searched until it is.{d.exists ? ' What was found earlier is shown below.' : ''}</p>}
      {d && d.ai && !d.exists && <p className="ops-empty">Nothing here yet. The first look is made on Monday morning. To try it now, press “Look now”.</p>}
      {d && d.exists && !d.made_this_week && d.ai && <p className="sub" role="note">No look has been made yet for {d.this_week.toLowerCase()}. The Monday one makes it, or press “Look now”.</p>}
      {d && lk && lk.why === 'nothing' && <p className="ads-mode" role="status">The last look on {at(lk.at)} found nothing new that could be checked against a source.{d.earlier ? ' What was found before is kept below, under “From an earlier look”, and is not shown as current.' : ''}</p>}
      {d && lk && lk.why === 'old_questions' && <p className="ads-mode" role="status">We have changed what we ask since the last look on {at(lk.at)}, so what it found is kept below under “From an earlier look”, not shown as current. Press “Look now” to ask the new questions.</p>}
      {d && d.exists && (
        <>
          <section className="ar-sugs" aria-label="What the outside research suggests">
            <h3>What the outside research suggests</h3>
            <p className="ar-label" role="note"><span className="ads-pill calm">Suggestion, not proof</span> This is what the outside sources and our own numbers point to. Nothing here changes a rule or an ad.</p>
            {shown.length > 0
              ? <ol className="ar-notes">{shown.map(s => <Suggestion key={s.id} s={s} busy={busy} act={act} text={d.confidence_text} />)}</ol>
              : <p className="ops-empty" role="status">{sg?.message || 'No suggestions this time.'}</p>}
            {sg?.left_out > 0 && <p className="sub">{sg.left_out} suggestion{sg.left_out === 1 ? ' was' : 's were'} left out because {sg.left_out === 1 ? 'it' : 'they'} didn’t check against the sources and numbers {sg.left_out === 1 ? 'it' : 'they'} named.</p>}
            {hidden > 0 && <p className="sub">{hidden} dismissed suggestion{hidden === 1 ? ' is' : 's are'} hidden.</p>}
          </section>
          {w && d.notes.length > 0 && <p className="sub">{w.label}{w.read_at ? `, pages read on ${at(w.read_at)}` : ''} · {w.searches} search{w.searches === 1 ? '' : 'es'}</p>}
          {d.notes.length > 0 && <details className="ar-facts"><summary>The outside facts behind these ({d.notes.length})</summary>
            <Grouped notes={d.notes} names={d.topic_names} />
            {w?.dropped > 0 && <p className="sub">{w.dropped} statement{w.dropped === 1 ? ' was' : 's were'} left out because {w.dropped === 1 ? 'its' : 'their'} source, numbers or words didn’t check.</p>}
          </details>}
          {d.earlier && <details className="ar-earlier"><summary>From an earlier look ({at(d.earlier.read_at)})</summary>
            <p className="sub">{d.earlier.old_questions ? 'These came from our earlier questions, and are kept only for reference. ' : ''}They are not current.</p>
            <Grouped notes={d.earlier.notes} names={d.topic_names} />
          </details>}
        </>)}
      {d?.ours && <Ours o={d.ours} />}
      {d?.weeks?.length > 1 && <nav className="ai-weeks" aria-label="Past outside research"><span className="sub">Past weeks</span>{d.weeks.map(x => <button key={x.week_start} type="button" className="ai-wk" aria-pressed={w?.week_start === x.week_start} onClick={() => pick(x.week_start)}>{x.label}</button>)}</nav>}
      {d && <details className="ai-all"><summary>What we ask</summary><ul>{d.questions.map(q => <li key={q}>{q}</li>)}</ul><p className="sub">Only these questions and a one-line description of EP’s kind of business go to the search. The suggestions step is sent only the checked outside statements and our own totals and shares (never a person, an email or an ad’s words).</p></details>}
    </section>);
}
