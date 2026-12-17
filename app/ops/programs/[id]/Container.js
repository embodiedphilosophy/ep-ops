import { Rail } from './Builder';
import { STEPS } from '@/lib/ops/programtree';
import Foundation from './Foundation';
import Curriculum from './Curriculum';
import FillFromPlan from './FillFromPlan';
import Mood from './Mood';
import Words from './Words';
import ContainerDates from './ContainerDates';
import DeleteProgram from './DeleteProgram';
import TeacherPicks from './TeacherPicks';
import MadeBy from './MadeBy';
import LandingEditor from '../LandingEditor';
import { sharedPageForTitle, eventLinkOf } from '@/lib/ops/sharedpages';
import Tiers from './Tiers';
import { foundationOf } from '@/lib/ops/foundation';
import { moodOf } from '@/lib/ops/mood';
import { wordsOf } from '@/lib/ops/words';
import { isOldCurriculum, isWisdom } from '@/lib/ops/curriculum';

const weeks = (a, b) => { if (!a || !b) return ''; const n = Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / (7 * 864e5)); return n > 0 ? ` That is ${n} week${n === 1 ? '' : 's'} of promotion.` : ''; };
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
// What the steps that live on each event say here, with each event linked to that step on its own page
const ON_EVENT = { 6: 'Each event has its own pages. Open an event to work on its landing page and Course Library entry.',
  8: 'Delivery, student emails and recordings are handled on each event.' };

// A program with no sessions of its own (Wisdom School, the Meditation Pass): its events are attached to it and listed in its Curriculum, each with
// its date and time. Programs are no longer made of parts (Jacob, 17 Dec 2026): everything is on this one page.
export default function Container({ entry, series, step, events = [], tracks = [], editor, custom = [], fill = null, pass = null, library = null, book = [] }) {
  const fo = foundationOf(entry), page = sharedPageForTitle(entry.title);
  if (!fo.title) fo.title = entry.title || series;
  const base = `/ops/programs/${encodeURIComponent(series)}`, rows = fo.curriculum.length;
  const rail = STEPS.map(x => ({ ...x, state: 'todo', pieces: [], note: x.n === 2 ? `${rows} thing${rows === 1 ? '' : 's'}` : x.n === 0 ? (entry.start_date ? `Starts ${day(entry.start_date)}` : entry.launch_date ? `Launches ${day(entry.launch_date)}` : 'No dates yet') : '' }));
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
          {entry.start_date || entry.launch_date ? <p className="pc-note">{[entry.launch_date && <>Promotion begins <b>{day(entry.launch_date)}</b></>, entry.start_date && <>{entry.title || series} starts <b>{day(entry.start_date)}</b></>].filter(Boolean).reduce((a, x, i) => (i ? [...a, ', and ', x] : [x]), [])}.{weeks(entry.launch_date, entry.start_date)}</p>
            : <p className="pc-note">No dates yet.</p>}
          <p className="pc-note">The start and launch dates are set in <a href={`${base}?step=1`}>Program Details</a>.</p>
        </section>)}
      {step === 1 && <Foundation base={base} series={series} start={fo} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 1 && (
        <section className="pf-panel pc-promo"><h2>Dates</h2>
          <p className="pc-note">When {entry.title || series} begins, and when promotion of the whole begins. Each event can still have its own launch for its own promotion.</p>
          <ContainerDates series={series} start={entry.start_date || ''} launch={entry.launch_date || ''} updated={entry.updated_at || ''} editable={editor} />
        </section>)}
      {step === 1 && <Tiers series={series} start={entry.tiers || []} updated={entry.updated_at || ''} editable={editor}
        suggest={isWisdom(entry.title) ? [{ name: 'Wisdom School', price: '', includes: `The lectures, workshops and learning pathways planned in the Curriculum${pass ? `, and the ${pass.title}` : ''}.` },
          { name: 'Wisdom School Plus', price: '$497', includes: `Everything in Wisdom School, plus the Library${library ? `: ${library.count} Learning Pathway${library.count === 1 ? "" : "s"}` : ''}, the archive of past courses and programs. Each new pathway joins it when it ends.` }] : []} />}
      {step === 1 && editor && events.length === 0 && rows === 0 && <DeleteProgram series={series} title={entry.title || series} />}
      {step === 2 && fill && editor && <FillFromPlan series={series} proposal={fill} curriculum={fo.curriculum} updated={entry.updated_at || ''} />}
      {step === 2 && <Curriculum wisdom={isWisdom(entry.title)} pass={pass} library={library} old={isOldCurriculum(entry)} events={events} tracks={tracks} series={series} start={fo.curriculum} custom={custom} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 6 && page && (
        <section className="pf-panel pc-promo wp"><h2>The {page.name} page</h2>
          <p className="pc-note"><a href={page.url} target="_blank" rel="noopener noreferrer">{page.url.replace(/^https?:\/\/(www\.)?/, '')} ↗</a> · one page for the whole year, already live. It leads with the next lecture or seminar and moves on by itself, so it never needs rebuilding. The year’s themes, the learning pathways, the faculty and the prices on it come from their own places and stay up to date.</p>
          <h3>Each lecture’s link</h3>
          <p className="pc-note">A monthly ad opens the page on its lecture with this link.</p>
          {events.filter(e => e.date && !/pathway|course/i.test(`${e.kindId} ${e.kind}`)).length === 0 ? <p className="pc-none">No dated lectures yet.</p>
            : <ul className="wp-links">{events.filter(e => e.date && !/pathway|course/i.test(`${e.kindId} ${e.kind}`)).map(e => <li key={e.sid}><span>{day(e.date)} · <b>{e.title}</b></span><a className="mono" href={eventLinkOf(page, e.title)} target="_blank" rel="noopener noreferrer">{eventLinkOf(page, e.title).replace(/^https?:\/\/(www\.)?/, '')}</a></li>)}</ul>}
          {fo.curriculum.some(r => r.type === 'course' && r.sid) && <><h3>Learning pathways</h3><p className="pc-note">A pathway can have a page of its own, made on its event.</p>
            {fo.curriculum.filter(r => r.type === 'course' && r.sid).map(r => <div key={r.id} className="pc-part"><span>{r.title || 'A learning pathway'}</span><a className="chip" href={`/ops/programs/${encodeURIComponent(r.sid)}?step=6`}>Its page →</a></div>)}</>}
        </section>)}
      {step === 6 && page && editor && <section className="pf-panel wp-edit"><h2>The page’s words</h2><LandingEditor series={page.series} slug={page.slug} /></section>}
      {ON_EVENT[step] && !(step === 6 && page) && (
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
