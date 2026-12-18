import { Rail } from './Builder';
import { STEPS } from '@/lib/ops/programtree';
import Foundation from './Foundation';
import Curriculum from './Curriculum';
import FillFromPlan from './FillFromPlan';
import Mood from './Mood';
import Words from './Words';
import CopyFill from './CopyFill';
import ContainerDates from './ContainerDates';
import { launchesOf } from '@/lib/ops/launchdates';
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

const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '');
// What the steps that live on each event say here, with each event linked to that step on its own page
const ON_EVENT = { 6: 'Each event has its own pages. Open an event to work on its landing page and Course Library entry.',
  8: 'Delivery, student emails and recordings are handled on each event.' };

// A program with no sessions of its own (Wisdom School, the Meditation Pass): its events are attached to it and listed in its Curriculum, each with
// its date and time. Programs are no longer made of parts (Jacob, 17 Dec 2026): everything is on this one page.
export default function Container({ entry, series, step, inside = [], events = [], tracks = [], editor, custom = [], fill = null, pass = null, library = null, book = [], known = {}, planHref = '', promo = null, copy = null }) {
  const fo = foundationOf(entry), page = sharedPageForTitle(entry.title);
  if (!fo.title) fo.title = entry.title || series;
  const base = `/ops/programs/${encodeURIComponent(series)}`, rows = fo.curriculum.length;
  const launches = launchesOf(entry);
  if (step === 0) step = 1; // Launch & plan is part of Program Details here (Jacob, 17 Dec 2026)
  const rail = STEPS.filter(x => x.n !== 0).map(x => ({ ...x, state: 'todo', pieces: [], note: x.n === 2 ? `${rows} thing${rows === 1 ? '' : 's'}` : x.n === 0 ? (entry.start_date ? `Starts ${day(entry.start_date)}` : entry.launch_date ? `Launches ${day(entry.launch_date)}` : 'No dates yet') : '' }));
  const dated = events.filter(e => e.date);
  const list = n => (dated.length === 0 ? <p className="pc-none">No events with a date yet. Give the rows in the <a href={`${base}?step=2`}>Curriculum</a> a date.</p>
    : dated.map(e => (
      <div key={e.sid} className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(e.sid)}${n ? `?step=${n}` : ''}`}>{e.title}</a><br /><small>{[day(e.date), e.time, n === 7 && e.launch ? `launch ${day(e.launch)}` : ''].filter(Boolean).join(' · ')}</small></span></div>)));
  return (
    <div className="pc">
      <a href="/ops/programs" className="pf-back">← Program Design</a>
      <div className="pd-layout"><Rail base={base} noOverview nowN={step} current={step} steps={rail} /><div className="pd-body">
      {step === 1 && <Foundation base={base} series={series} start={fo} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 1 && (
        <section className="pf-panel pc-promo"><h2>Dates</h2>
          <ContainerDates series={series} saved={entry} updated={entry.updated_at || ''} editable={editor} />
        </section>)}
      {step === 1 && <Tiers series={series} start={entry.tiers || []} updated={entry.updated_at || ''} editable={editor}
        suggest={isWisdom(entry.title) ? [{ name: 'Wisdom School', price: '', includes: `The lectures, workshops and learning pathways planned in the Curriculum${pass ? `, and the ${pass.title}` : ''}.` },
          { name: 'Wisdom School Plus', price: '$497', includes: `Everything in Wisdom School, plus the Library${library ? `: ${library.count} Learning Pathway${library.count === 1 ? "" : "s"}` : ''}, the archive of past courses and programs. Each new pathway joins it when it ends.` }] : []} />}
      {step === 1 && editor && events.length === 0 && rows === 0 && inside.length === 0 && <DeleteProgram series={series} title={entry.title || series} />}
      {step === 2 && fill && editor && <FillFromPlan series={series} proposal={fill} curriculum={fo.curriculum} updated={entry.updated_at || ''} />}
      {step === 2 && inside.length > 0 && (
        <section className="pf-panel pc-promo"><h2>Programs in {entry.title || 'it'}</h2>
          <p className="pc-note">Each has its own sessions and its own page; on Program Design it sits inside {entry.title || 'this program'}.</p>
          {inside.map(x => <div key={x.key} className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(x.key)}`}>{x.title}</a><br /><small>{[x.date && (x.end && x.end !== x.date ? `${day(x.date)} – ${day(x.end)}` : day(x.date)), x.count ? `${x.count} session${x.count === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ')}</small></span></div>)}
        </section>)}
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
      {step === 3 && <TeacherPicks series={series} rows={fo.curriculum} book={book} known={known} planHref={planHref} start={entry.picks || {}} startUpdated={entry.updated_at || ''} editable={editor} wisdom={isWisdom(entry.title)} events={Object.fromEntries(events.map(e => [e.sid, e]))} />}
      {(step === 4 || step === 5) && <MadeBy key={step} series={series} part={step === 4 ? 'mood' : 'copy'} current={entry.made_by?.[step === 4 ? 'mood' : 'copy'] || 'teacher'} updated={entry.updated_at || ''} editable={editor} />}
      {step === 4 && <Mood series={series} start={moodOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 5 && copy && editor && <CopyFill series={series} proposal={copy} words={wordsOf(entry)} updated={entry.updated_at || ''} />}
      {step === 5 && <Words key={entry.updated_at || 'w'} series={series} start={wordsOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 7 && (
        <section className="pf-panel pc-promo"><h2>Promotion</h2>
          <p className="pc-note">{launches.start ? <>{entry.title || series} starts <b>{day(launches.start)}</b>. The Weekly Scaffolding newsletter tells people from <b>{day(launches.newsletter)}</b>, ads and emails from <b>{day(launches.ads)}</b>.</> : <>No start date yet.</>} The dates are set in <a href={`${base}?step=1`}>Program Details</a>. Each event can be promoted on its own too, from its own Promotion step.</p>
          {promo && <>
            <h3>Emails <span className="mute">· {promo.emails.length}</span></h3>
            {promo.emails.length === 0 ? <p className="pc-none">No emails in the Email Plan for this program yet.</p> : <ul className="pp-list">{promo.emails.map(e => (
              <li key={e.id}><span className="pp-when">{e.date ? day(e.date) : 'No date yet'}</span><span><b>{e.subject}</b><small>{[e.id, e.status, e.event_id || e.step].filter(Boolean).join(' · ')}</small>{e.note && <small className="pp-note">{e.note}</small>}</span>
                {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">In Kit ↗</a> : <span className="mute">Not in Kit yet</span>}</li>))}</ul>}
            <p className="pc-note"><a href="/ops/emails?view=emails">Email Promotions →</a> to write, move or schedule them.</p>
            {promo.campaigns.length > 0 && <>
              <h3>Ads <span className="mute">· a campaign for the two weeks before each lecture, and a week of retargeting after</span></h3>
              <ul className="pp-list">{promo.campaigns.map(c => (
                <li key={c.sid}><span className="pp-when">{day(c.date)}</span><span><b>{c.title}</b>
                  <small>Campaign {day(c.main.starts)} – {day(c.main.ends)} · {c.main.status || 'not made yet'}</small>
                  <small>Retargeting {day(c.retarget.starts)} – {day(c.retarget.ends)} · {c.retarget.status || 'not made yet'}</small></span></li>))}</ul>
              <p className="pc-note"><a href="/ops/campaigns?view=calendar">Ad Campaigns →</a> where the drafts are made and started.</p></>}
          </>}
          {!promo && list(7)}
        </section>)}
      </div></div>
    </div>);
}
