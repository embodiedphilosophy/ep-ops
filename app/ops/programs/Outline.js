'use client';
import { useState } from 'react';
import { ProgramEditor } from '../events/ProgramEditor';
import SessionEditor from './SessionEditor';
import ZoomLink from './ZoomLink';
import Weekends from './Weekends';
import LandingEditor from './LandingEditor';
import BuildPage from './BuildPage';
import ConnectPage from './ConnectPage';

// Programs › Sādhana School / Wisdom School / Special Events, laid out the way the program runs (lib/ops/programoutline.js):
// seasons, then the weekend workshops; years, then monthly lectures, quarterly workshops and learning pathways; special events.
// Each item unfolds right here with its editing: a season or pathway gets the whole program editor (every session's title,
// description, faculty, host and one-hour email, plus what every session shares); a single session gets its own editor; both get
// the Zoom link. What's inside an item is only drawn once it's opened. "Full page" keeps Launch, Circle and Recordings.
// The program's landing page, as a row of its own near the top of the card (Jake, 9 Dec 2026): what it is, a link that looks
// like one, and a button to edit it right here (the form is drawn only once asked for). No page yet: say so, and offer to build one.
function LandingRow({ landing }) {
  const [open, setOpen] = useState(false), [building, setBuilding] = useState(false), [made, setMade] = useState(null);
  const [linking, setLinking] = useState(false), [linked, setLinked] = useState(landing.linked ? landing.url : null), [note, setNote] = useState('');
  const short = u => u.replace(/^https?:\/\/(www\.)?/, '');
  const url = landing.url || made?.url || '';
  const connected = (u, m) => { setLinked(u || ''); setLinking(false); setNote(m || ''); };
  // A page made elsewhere and connected by its link (or just connected/taken off here)
  if (linked !== null && (linked || landing.linked)) return (
    <div className="ol-lp">
      <div className="ol-lp-row">
        <span className="ol-k">Landing page</span>
        {linked ? <a className="ol-link" href={linked} target="_blank" rel="noopener">{short(linked)} <span aria-hidden="true">↗</span></a> : <span className="ol-none">No landing page yet</span>}
        {linked && <span className="sub">made outside Ops, so it’s changed where it was made</span>}
        {linked ? <button type="button" className="chip small" aria-expanded={linking} onClick={() => setLinking(o => !o)}>{linking ? 'Close' : 'Change the link'}</button>
          : <>
            <button type="button" className="chip small primary" onClick={() => setBuilding(true)}>Build a landing page</button>
            <button type="button" className="chip small" onClick={() => setLinking(true)}>Connect an existing page</button>
          </>}
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      {linking && <div className="ol-lp-body"><ConnectPage series={landing.owner} current={linked} onDone={connected} onCancel={() => setLinking(false)} /></div>}
      {building && <BuildPage owner={landing.owner} claim={landing.slug} onClose={() => setBuilding(false)} onDone={j => { setBuilding(false); setMade(j); setLinked(null); setOpen(true); }} />}
    </div>);
  return (
    <div className="ol-lp">
      <div className="ol-lp-row">
        <span className="ol-k">Landing page</span>
        {landing.url && !landing.draft ? <a className="ol-link" href={landing.url} target="_blank" rel="noopener">{short(landing.url)} <span aria-hidden="true">↗</span></a>
          : landing.draft || made ? <span className="ol-none">{short(url)} <span className="ops-status soon">Draft: not live yet</span></span>
          : <span className="ol-none">No landing page yet</span>}
        {landing.shared && <span className="sub">{landing.shared}</span>}
        {landing.code ? <span className="sub">written in the website’s code, so it’s changed there</span>
          : url || made ? <button type="button" className="chip small" aria-expanded={open} onClick={() => setOpen(o => !o)}>{open ? 'Close' : landing.draft || (made && !landing.url) ? 'Read, preview and publish the draft' : 'Edit the page'}</button>
          : <>
            <button type="button" className="chip small primary" onClick={() => setBuilding(true)}>Build a landing page</button>
            <button type="button" className="chip small" aria-expanded={linking} onClick={() => setLinking(o => !o)}>Connect an existing page</button>
          </>}
      </div>
      {note && <p className="hint" role="status">{note}</p>}
      {linking && <div className="ol-lp-body"><ConnectPage series={landing.owner} onDone={connected} onCancel={() => setLinking(false)} /></div>}
      {building && <BuildPage owner={landing.owner} claim={landing.slug} onClose={() => setBuilding(false)} onDone={j => { setBuilding(false); setMade(j); setOpen(true); }} />}
      {open && <div className="ol-lp-body"><LandingEditor series={landing.owner} slug={landing.slug} /></div>}
    </div>);
}

function Item({ it, today, faculty, editor, staff }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`ol-item${open ? ' open' : ''}`}>
      <details onToggle={e => setOpen(e.currentTarget.open)}>
        <summary>
          <span className="ol-head">
            {it.label && <span className="ol-label">{it.label}</span>}
            <b className="ol-title">{it.title}</b>
            <span className="ol-meta">{it.when}{it.count > 1 ? ` · ${it.count} sessions` : ''}{it.teachers ? ` · ${it.teachers}` : ''}</span>
          </span>
          <span className="ol-side">
            <span className={`ops-status ${it.ready.cls}`}>{it.ready.word}</span>
            {it.ready.next && <span className="sub ol-next">{it.ready.next}</span>}
            {it.teacher && <><span className={`ops-status ${it.teacher.cls}`}>{it.teacher.label}</span><span className="sub ol-next">{it.teacher.note}</span></>}
          </span>
        </summary>
        {open && (
          <div className="ol-body">
            {editor && it.zoom && (
              <div className="ol-zoom"><span className="ol-k">Join</span>
                <ZoomLink id={it.zoom.id} link={it.zoom.link} recipients={it.zoom.recipients} series={it.zoom.series} title={it.title} own={it.zoom.own} missing={it.zoom.missing} circle={it.zoom.circle} circleLink={it.zoom.circleLink} /></div>)}
            {editor && it.landing && (it.landing.owner || it.landing.code) && <LandingRow landing={it.landing} />}
            {editor && it.ids?.length ? <ProgramEditor ids={it.ids} reminders={staff} shown={it.shown} faculty={faculty} />
              : editor && it.program ? <ProgramEditor series={it.program} reminders={staff} shown={it.shown} faculty={faculty} />
              : editor && it.sessionId ? <SessionEditor id={it.sessionId} date={it.date} faculty={faculty} reminders={staff} title={it.title} />
              : !it.collection && <p className="hint">{it.teachers || 'Teacher to be named'} · {it.when}</p>}
            {it.children?.length > 0 && (
              <div className="ol-kids">
                {it.childrenTitle && <h3>{it.childrenTitle}</h3>}
                <ol className="ol-list">{it.children.map(k => <Item key={k.key} it={k} today={today} faculty={faculty} editor={editor} staff={staff} />)}</ol>
              </div>)}
            {it.href && <p className="ol-more"><a href={it.href}>Full page: launch, Circle, recordings, tasks →</a></p>}
          </div>)}
      </details>
    </li>);
}

export default function Outline({ outline, today, faculty = [], editor = false, staff = false }) {
  if (!outline?.sections?.length) return <p className="ops-empty pg-empty">Nothing coming up here yet.</p>;
  return (
    <div className="ol">
      {outline.sections.map(s => (
        <section key={s.id} className="ol-sec" aria-label={s.title}>
          <div className="ol-sec-head"><h2>{s.title}</h2>{s.sub && <span className="sub">{s.sub}</span>}</div>
          {s.weekends && (editor ? <Weekends series={s.weekends} today={today} faculty={faculty} /> : <p className="hint">The weekend workshops are edited by the events team.</p>)}
          {s.groups.map(g => (
            <div key={g.title || 'all'} className="ol-group">
              {g.title && <h3>{g.title}{g.sub && <span className="sub"> · {g.sub} · {g.items.length} coming</span>}</h3>}
              <ol className="ol-list">{g.items.map(it => <Item key={it.key} it={it} today={today} faculty={faculty} editor={editor} staff={staff} />)}</ol>
            </div>))}
        </section>))}
    </div>);
}
