import PartPick from './PartPick';
import { Rail } from './Builder';
import { STEPS } from '@/lib/ops/programtree';
import MomentPick from '../MomentPick';
import SaveTemplate from './SaveTemplate';
import Foundation from './Foundation';
import Curriculum from './Curriculum';
import FillFromPlan from './FillFromPlan';
import Mood from './Mood';
import Words from './Words';
import ContainerLaunch from './ContainerLaunch';
import { NewPart, MoveEvent } from './PartsEdit';
import { foundationOf } from '@/lib/ops/foundation';
import { isOldCurriculum, isWisdom } from '@/lib/ops/curriculum';
import { moodOf } from '@/lib/ops/mood';
import { wordsOf } from '@/lib/ops/words';

// The same steps every program has. A program made of parts keeps Curriculum (with its parts), Program Details, Mood board, Words and Promotion here; the rest happen in each part.
const HERE = [1, 2, 4, 5, 7];
// The steps that happen in each part: they open a short page that says so and links to that step in every part
const EACH = { 0: 'Each part has its own launch and plan, made on that part’s page. This program also has its own launch date, when promotion of the whole begins.',
  3: 'Teachers are chosen in each part, since each part has its own sessions.', 6: 'Each part has its own pages (landing page and Course Library entry).',
  8: 'Delivery, student emails and recordings are handled in each part.' };
const span = (a, b) => (a ? new Date(`${a}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) + (b && b !== a ? ` – ${new Date(`${b}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })}` : '') : 'no dates yet');

// A program made of parts (Meditation Pass, Wisdom School): no sessions of its own. Its Program Details, Mood board and Words are written once here and shared by every part.
export default function Container({ pass = null, entry, series, step, parts, attached = [], candidates, parent, editor, custom = [], fill = null }) {
  const fo = foundationOf(entry);
  if (!fo.title) fo.title = entry.title || series;
  const base = `/ops/programs/${encodeURIComponent(series)}`;
  // Where an event can be moved: any part of this program, or the program itself
  const homes = [{ key: series, title: `${entry.title || series} (no part)` }, ...parts.map(p => ({ key: p.key, title: p.title }))];
  const Ev = ({ a, at }) => (
    <div className="pc-part pc-ev"><span>{a.title}<br /><small>{a.kind}{a.date ? ` · ${span(a.date, a.date)}` : ''}</small></span>
      {editor && <span className="pc-acts"><MoveEvent sid={a.sid} kind={a.kindId} current={at} options={homes} /><MomentPick mode="take" sid={a.sid} /></span>}</div>);
  const rail = STEPS.map(x => HERE.includes(x.n) ? { ...x, name: x.name, state: 'todo', note: x.n === 2 ? `${parts.length} part${parts.length === 1 ? '' : 's'}` : x.n === 7 ? 'Whole program and each part' : 'Shared by every part', pieces: [] } : { ...x, state: 'todo', note: 'In each part', pieces: [] });
  return (
    <div className="pc">
      <a href="/ops/programs" className="pf-back">← Program Design</a>
      {(parent?.title || (editor && parent?.options?.length > 0)) && <div className="pt-partline">{editor
        ? <PartPick mode="parent" series={series} current={parent.key} label={parent.title} options={parent.options} />
        : <span>Part of <a href={`/ops/programs/${encodeURIComponent(parent.key)}`}>{parent.title}</a></span>}</div>}
      <div className="pd-layout"><Rail base={base} noOverview nowN={step} current={step} steps={rail} /><div className="pd-body">
      {step === 2 && fill && editor && <FillFromPlan series={series} proposal={fill} curriculum={fo.curriculum} updated={entry.updated_at || ''} />}
      {step === 2 && <Curriculum wisdom={isWisdom(entry.title)} pass={pass} old={isOldCurriculum(entry)} series={series} start={fo.curriculum} custom={custom} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 2 && (
        <section className="pf-panel pc-parts"><h2>Parts <span>· {parts.length}</span></h2>
          <p className="pc-note">This program has no sessions of its own. Each part has its own dates, sessions and teachers, and uses this program’s Program Details, Mood board and Words.</p>
          {parts.length === 0 && <p className="pc-none">{attached.length ? 'No parts yet. Make the parts below (for example Monthly Lectures, Weekend Seminars), then move each event into its part.' : 'No parts yet. Make one below, or add a program that already exists.'}</p>}
          {editor && <NewPart parent={series} />}
          {parts.map(p => (
            <div key={p.key} className="pc-partbox">
              <div className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(p.key)}`}>{p.title}</a><br /><small>{[p.sessions ? `${p.sessions} session${p.sessions === 1 ? '' : 's'} · ${span(p.first, p.last)}` : '', (p.events || []).length ? `${p.events.length} event${p.events.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · ') || 'empty: move events in, or add sessions on its page'}</small></span>
                {editor && <PartPick mode="take" series={p.key} />}</div>
              {(p.events || []).map(a => <Ev key={a.sid} a={a} at={p.key} />)}</div>))}
          {attached.length > 0 && <>
            <h3 className="pc-att">{parts.length ? 'Not in a part yet' : 'Events attached'} · {attached.length}</h3>
            {attached.map(a => <Ev key={a.sid} a={a} at={series} />)}
          </>}
          {editor && <PartPick mode="add" series={series} options={candidates} />}
          {editor && parts.length > 0 && <div className="pt-partline"><SaveTemplate series={series} suggest={entry.title || ''} /></div>}
        </section>)}
      {step === 7 && (
        <section className="pf-panel pc-promo"><h2>Promotion</h2>
          <p className="pc-note">{entry.title || series} is promoted as a whole on its own launch date. Each part below is promoted on its own too, in that part’s Promotion step, and the calendar shows both.</p>
          <ContainerLaunch series={series} current={entry.launch_date || ''} updated={entry.updated_at || ''} editable={editor} />
          <h3>Parts</h3>
          {parts.length === 0 ? <p className="pc-none">No parts yet.</p> : parts.map(p => (
            <div key={p.key} className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(p.key)}?step=7`}>{p.title}</a><br /><small>{p.launch ? `Launch ${span(p.launch)}` : 'No launch date yet'}{p.first ? ` · starts ${span(p.first)}` : ''}</small></span></div>))}
        </section>)}
      {EACH[step] && (
        <section className="pf-panel pc-promo"><h2>{STEPS[step].name}</h2>
          <p className="pc-note">{EACH[step]} Open a part to work on it there.</p>
          {step === 0 && <ContainerLaunch series={series} current={entry.launch_date || ''} updated={entry.updated_at || ''} editable={editor} />}
          {step === 0 && <h3>Parts</h3>}
          {parts.length === 0 ? <p className="pc-none">No parts yet. Make them in the Curriculum step.</p> : parts.map(p => (
            <div key={p.key} className="pc-part"><span><a href={`/ops/programs/${encodeURIComponent(p.key)}?step=${step}`}>{p.title}</a><br /><small>{step === 0
              ? [p.launch ? `Launch ${span(p.launch)}` : 'No launch date yet', p.first ? `starts ${span(p.first)}` : ''].filter(Boolean).join(' · ')
              : p.sessions ? `${p.sessions} session${p.sessions === 1 ? '' : 's'} · ${span(p.first, p.last)}` : 'No sessions yet'}</small></span>
              <a className="chip" href={`/ops/programs/${encodeURIComponent(p.key)}?step=${step}`}>Open {STEPS[step].name.toLowerCase()} →</a></div>))}
        </section>)}
      {step === 1 && <Foundation base={base} series={series} start={fo} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 4 && <Mood series={series} start={moodOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      {step === 5 && <Words series={series} start={wordsOf(entry)} startUpdated={entry.updated_at || ''} editable={editor} />}
      </div></div>
    </div>);
}
