'use client';
import { useState } from 'react';
import { ProgramEditor } from '../events/ProgramEditor';
import SessionEditor from './SessionEditor';
import ZoomLink from './ZoomLink';
import Weekends from './Weekends';
import LandingEditor from './LandingEditor';

// Programs › Sādhana School / Wisdom School / Special Events, laid out the way the program runs (lib/ops/programoutline.js):
// seasons, then the weekend workshops; years, then monthly lectures, quarterly workshops and learning pathways; special events.
// Each item unfolds right here with its editing: a season or pathway gets the whole program editor (every session's title,
// description, faculty, host and one-hour email, plus what every session shares); a single session gets its own editor; both get
// the Zoom link. What's inside an item is only drawn once it's opened. "Full page" keeps Launch, Circle and Recordings.
// The program's landing page, edited right in the card: every word, picture, price and link (drawn only once opened)
function LandingFold({ landing }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="ol-lp" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary><b>Landing page</b> <span className="sub">{landing.url ? landing.url.replace(/^https?:\/\/(www\.)?/, '') : 'none yet: start one here'}</span></summary>
      {open && <LandingEditor series={landing.owner} slug={landing.slug} />}
    </details>);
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
          </span>
        </summary>
        {open && (
          <div className="ol-body">
            {editor && it.zoom && (
              <div className="ol-zoom"><span className="ol-k">Join</span>
                <ZoomLink id={it.zoom.id} link={it.zoom.link} recipients={it.zoom.recipients} series={it.zoom.series} title={it.title} own={it.zoom.own} missing={it.zoom.missing} circle={it.zoom.circle} circleLink={it.zoom.circleLink} /></div>)}
            {editor && it.ids?.length ? <ProgramEditor ids={it.ids} reminders={staff} shown={it.shown} faculty={faculty} />
              : editor && it.program ? <ProgramEditor series={it.program} reminders={staff} shown={it.shown} faculty={faculty} />
              : editor && it.sessionId ? <SessionEditor id={it.sessionId} date={it.date} faculty={faculty} reminders={staff} title={it.title} />
              : <p className="hint">{it.teachers || 'Teacher to be named'} · {it.when}</p>}
            {it.landing?.code && <p className="ol-more">Landing page: <a href={it.landing.url} target="_blank" rel="noopener">{it.landing.url.replace(/^https?:\/\/(www\.)?/, '')}</a> (written in the website’s code, so it’s changed there)</p>}
            {it.landing?.owner && <LandingFold landing={it.landing} />}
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
