import { AddProgram } from '../events/ProgramEditor';
import { STAGES } from '@/lib/ops/programstages';
import HomeTable from './HomeTable';
import NewContainer from './NewContainer';

// Program Design's front page (board PDHome): the programs still being built with how far each is through the 8 stages and the next
// thing it needs, the ideas waiting to become programs, and how Program Design fits.
export default function Home({ rows, ideas, editor, tracks, past, templates = [], pick, feedHref, openAll = false }) {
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
          <HomeTable rows={rows} openAll={openAll} />)}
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
