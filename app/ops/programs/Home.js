import { AddProgram } from '../events/ProgramEditor';
import { STAGES, stageWords } from '@/lib/ops/programstages';
import { kindLabel } from '@/lib/ops/moments';
import NewContainer from './NewContainer';

const dayShort = d => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : d || '—');
const PLANNED = { house: ['In house', ''], hybrid: ['Hybrid', 'soon'], teacher: ['Teacher', 'soon'] };

function Row({ r, part, depth = part ? 1 : 0 }) {
  return (
    <tr className={part ? 'ph-part' : undefined} style={depth > 1 ? { '--ph-depth': depth - 1 } : undefined}>
      <td>{part && <span className="ph-in" aria-hidden="true">↳ </span>}<a href={r.href}>{r.title}{r.tentative && <span className="ph-tent"> (tentative)</span>}</a>{r.kind && <span className="ph-tag">{r.kindText || kindLabel(r.kind)}</span>}{r.container && <span className="ph-tag">Program · {r.parts.length} part{r.parts.length === 1 ? '' : 's'}</span>}<br /><span className="ph-sub">{r.note ? `${r.note} · ` : ''}{r.container ? 'Holds its parts; no sessions of its own' : r.sub}</span></td>
      <td>{r.shape}</td>
      <td><span className="st" role="img" aria-label={stageWords(r.stages)}>{r.stages.map((s, i) => <i key={i} className={s} />)}</span></td>
      <td>{r.next}</td>
      <td>{r.by ? <span className={`ph-chip ${PLANNED[r.by][1]}`}>{PLANNED[r.by][0]}</span> : <span className="ph-sub">—</span>}</td>
      <td>{dayShort(r.launch)}</td>
    </tr>);
}

// A program, then its parts (each followed by its own parts), then its own events, one level further in each time
const branch = (r, path, depth) => [<Row key={path} r={r} part={depth > 0} depth={depth} />, ...(r.parts || []).flatMap(p => branch(p, `${path}/${p.key}`, depth + 1)), ...(r.moments || []).map(m => <Row key={`${path}/${m.key}`} r={m} part depth={depth + 1} />)];

// Program Design's front page (board PDHome): the programs still being built with how far each is through the 8 stages and the next
// thing it needs, the ideas waiting to become programs, and how Program Design fits.
export default function Home({ rows, ideas, editor, tracks, past, templates = [], pick, feedHref }) {
  return (
    <div className="ph">
      <div className="ph-top">
        <div><h1>Program Design</h1><span>Every program being built, and the next thing each one needs</span></div>
        {editor && <div className="ph-btns">
          {(past.length > 0 || templates.length > 0) && <AddProgram key="from" tracks={tracks} past={past} templates={templates} label="Start from an earlier program" secondary focusFrom />}
          <NewContainer />
          <AddProgram key={pick?.id || 'new'} tracks={tracks} past={past} templates={templates} label="Design a new program" initial={pick ? { name: pick.title, parent: pick.parent, track: pick.track } : null} />
        </div>}
      </div>
      <section className="ph-panel ph-table">
        <div className="ph-th"><h2>Needs filling in · {rows.length}</h2><span>{STAGES.map(s => <span key={s}>{s}</span>)}</span></div>
        {rows.length === 0 ? <p className="ops-empty">Nothing is waiting to be filled in. Everything else is on the Master Schedule.</p> : (
          <table>
            <thead><tr><th>Program</th><th>Shape</th><th>Progress through the 8 stages</th><th>Next thing it needs</th><th>Planned by</th><th>Launch</th></tr></thead>
            <tbody>{rows.flatMap(r => branch(r, r.key, 0))}</tbody>
          </table>)}
      </section>
      <div className="ph-two">
        <section className="ph-panel ph-ideas"><h2>Ideas waiting to become programs</h2>
          {ideas.length === 0 ? <p className="ph-sub">No ideas are waiting. Ideas from Audience insights and Ads show up here.</p> : ideas.map(i => (
            <div key={i.id} className="ph-idea"><span><b>{i.title}</b><br /><span className="ph-sub">{i.from}</span></span>
              {editor && <a className="ph-sbtn" href={`/ops/programs?idea=${encodeURIComponent(i.id)}`}>Start designing</a>}</div>))}
        </section>
        <section className="ph-fits"><b>How Program Design fits</b>
          <span>Every program starts with a launch date and a planning window (1, 3, 6 or 12 months). From those, Program Design schedules every task for everyone, sends the teacher their onboarding, and feeds Social Media, Campaigns, the Course Library, Circle and Kit as each piece is approved.{feedHref && <> <a href={feedHref}>See everything it feeds →</a></>}</span>
          <span>Teacher-led programs start in Teacher Outreach; a confirmed invitation sets the program up here with its teacher filled in.</span>
        </section>
      </div>
    </div>);
}
