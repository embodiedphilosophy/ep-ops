'use client';
import { useRouter } from 'next/navigation';
import { EventOptions } from '../AddTask';

// Tasks & Workflows › All tasks: whose tasks and which program, as two small dropdowns that apply as soon as you pick (no Show button),
// and a Clear link when either is set. href(changes) builds the address with the rest of the view kept.
// people: names (directors only; [] hides the person picker); who: 'all' or a name; event: '' | a session id | prog:<series>
export default function TaskFilters({ people = [], who = 'all', events = [], event = '', base }) {
  const router = useRouter();
  const go = (key, value) => {
    const u = new URL(base, window.location.origin);
    if (value && !(key === 'who' && value === 'all')) u.searchParams.set(key, value); else u.searchParams.delete(key);
    router.push(`${u.pathname}${u.search}`);
  };
  const filtered = (people.length && who !== 'all') || event;
  return (
    <div className="tq-filters">
      <span className="tq-lbl">Showing</span>
      {people.length > 0 && (
        <select aria-label="Whose tasks" value={who} onChange={e => go('who', e.target.value)}>
          <option value="all">Everyone’s tasks</option>
          {people.map(n => <option key={n} value={n}>{n}</option>)}
        </select>
      )}
      <select name="event" aria-label="Which program" value={event} onChange={e => go('event', e.target.value)}>
        <option value="">Every program</option>
        <EventOptions events={events} />
      </select>
      {filtered && <button type="button" className="linkish" onClick={() => { const u = new URL(base, window.location.origin); u.searchParams.delete('who'); u.searchParams.delete('event'); router.push(`${u.pathname}${u.search}`); }}>Clear</button>}
    </div>
  );
}
