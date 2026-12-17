import { Rail } from './Builder';
import { STEPS } from '@/lib/ops/programtree';
import Foundation from './Foundation';
import Curriculum from './Curriculum';
import FillFromPlan from './FillFromPlan';
import Mood from './Mood';
import Words from './Words';
import ContainerLaunch from './ContainerLaunch';
import DeleteProgram from './DeleteProgram';
import TeacherPicks from './TeacherPicks';
import MadeBy from './MadeBy';
import { foundationOf } from '@/lib/ops/foundation';
import { moodOf } from '@/lib/ops/mood';
import { wordsOf } from '@/lib/ops/words';
import { isOldCurriculum, isWisdom } from '@/lib/ops/curriculum';

const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
// What the steps that live on each event say here, with each event linked to that step on its own page
const ON_EVENT = { 6: 'Each event has its own pages. Open an event to work on its landing page and Course Library entry.',
  8: 'Delivery, student emails and recordings are handled on each event.' };

// A program with no sessions of its own (Wisdom School, the Meditation Pass): its events are attached to it and listed in its Curriculum, each with
// its date and time. Programs are no longer made of parts (Jacob, 17 Dec 2026): everything is on this one page.
export default function Container({ entry, series, step, events = [], tracks = [], editor, custom = [], fill = null, pass = null, book = [] }) {
  const fo = foundationOf(entry);
  if (!fo.title) fo.title = entry.title || series;
  const base = `/ops/programs/${encodeURIComponent(series)}`, rows = fo.curriculum.length;
  const rail = STEPS.map(x => ({ ...x, state: 'todo', pieces: [], note: x.n === 2 ? `${rows} thing${rows === 1 ? '' : 's'}` : x.n === 0 ? (entry.launch_date ? `Launches ${day(entry.launch_date)}` : 'No launch date yet') : '' }));
  const dated = events.filter(e => e.date);
  const list = n => (dated.length === 0 ? <p className="pc-none">No events with a date yet. Give the rows in the <a href={`${base}?step=2`}>Curriculum</a> a date.</p>
    : dated.map(e => (
      <div key={e.sid} className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(e.sid)}${n ? `?step=${n}` : ''}`}>{e.title}</a><br /><small>{[day(e.date), e.time, n === 7 && e.launch ? `launch ${day(e.launch)}` : ''].filter(Boolean).join(' · ')}</small></span></div>)));
  return (
    <div className="pc">
      <a href="/ops/programs" className="pf-back">← Program Design</a>
      <div className="pd-layout"><Rail base={base} noOverview nowN={step} current={step} steps={rail} /><div className="pd-body">
      {step === 0 && (
        <section className="pf-panel pc-promo"><h2>Launch &amp; plan</h2>
          <p className="pc-note">{entry.launch_date ? <>Promotion of {entry.title || series} begins on <b>{day(entry.launch_date)}</b>.</> : <>No launch date yet.</>} The launch date is set in <a href={`${base}?step=1`}>Program Details</a>.</p>
          <h3>The year, in order</h3>{list(0)}
        </section>)}
      {step === 1 && <Foundation base={base} series={series} start={fo} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 1 && (
        <section className="pf-panel pc-promo"><h2>Launch date</h2>
          <p className="pc-note">The day promotion of the whole program begins. Each event can still have its own launch for its own promotion.</p>
          <ContainerLaunch series={series} current={entry.launch_date || ''} updated={entry.updated_at || ''} editable={editor} />
        </section>)}
      {step === 1 && editor && events.length === 0 && rows === 0 && <DeleteProgram series={series} title={entry.title || series} />}
      {step === 2 && fill && editor && <FillFromPlan series={series} proposal={fill} curriculum={fo.curriculum} updated={entry.updated_at || ''} />}
      {step === 2 && <Curriculum wisdom={isWisdom(entry.title)} pass={pass} old={isOldCurriculum(entry)} events={events} tracks={tracks} series={series} start={fo.curriculum} custom={custom} startUpdated={entry.updated_at || ''} editable={editor} />}
      {ON_EVENT[step] && (
        <section className="pf-panel pc-promo"><h2>{STEPS[step].name}</h2><p className="pc-note">{ON_EVENT[step]}</p>{list(step)}</section>)}
      {step === 3 && <TeacherPicks series={series} rows={fo.curriculum} book={book} start={entry.picks || {}} startUpdated={entry.updated_at || ''} editable={editor} wisdom={isWisdom(entry.title)} events={Object.fromEntries(events.map(e => [e.sid, e]))} />}
      {(step === 4 || step === 5) && <MadeBy key={step} series={series} part={step === 4 ? 'mood' : 'copy'} current={entry.made_by?.[step === 4 ? 'mood' : 'copy'] || 'teacher'} updated={entry.updated_at || ''} editable={editor} />}
      {step === 4 && <Mood series={series} start={moodOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 5 && <Words series={series} start={wordsOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 7 && (
        <section className="pf-panel pc-promo"><h2>Promotion</h2>
          <p className="pc-note">{entry.title || series} is promoted as a whole from its launch date{entry.launch_date ? <> (<b>{day(entry.launch_date)}</b>)</> : ''}, set in <a href={`${base}?step=1`}>Program Details</a>. Each event can be promoted on its own too, from its own Promotion step.</p>
          {list(7)}
        </section>)}
      </div></div>
    </div>);
}
