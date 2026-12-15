import { loadOpsYear } from '@/lib/ops/menteeyearops';
import { todayET } from '@/lib/events';
import { canMentor } from '@/lib/ops/nav';
import { openSlots } from '@/lib/mentee/calendly';
import { windowFor } from '@/lib/mentee/home';
import { mentorOnList, firstName } from '@/lib/mentee/mentors';
import config from '@/data/mentee.json';
import Shell, { opsUser } from '../Shell';
import OneToOneActions from './OneToOneActions';

const fmt = (iso, tz, o) => new Date(iso).toLocaleString('en-GB', { timeZone: tz, ...o });
const when = iso => `${fmt(iso, 'Europe/London', { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmt(iso, 'Europe/London', { hour: 'numeric', minute: '2-digit', hour12: true })} UK · ${fmt(iso, 'America/New_York', { hour: 'numeric', minute: '2-digit', hour12: true })} ET`;
const dayOf = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const FILTERS = [['all', 'All'], ['none', 'No summary'], ['unbooked', 'Not booked'], ['past', 'Past']];

// The booked one-to-ones with what each mentee wrote to prepare (their own summary from the page, or Calendly's answer), the Zoom link,
// Start as host and Cancel. Directors see every mentor's, with who mentors when; a guest mentor (Mary Reilly Nichols) sees only their own
// and their open times. Times are UK and New York, as the sessions sit in UK evenings.
export default async function OneToOnesView({ searchParams }) {
  const user = await opsUser(canMentor);
  const all = !!user.director, sp = await searchParams;
  const f = FILTERS.some(x => x[0] === sp?.f) ? sp.f : 'all';
  const today = todayET();
  const y = await loadOpsYear({ today, mentorEmail: all ? '' : user.email }).catch(e => ({ error: e.message, bookings: [], notBooked: [], mentors: [], configured: true }));
  const mentors = y.mentors || [], me = mentors.find(m => m.email === String(user.email).toLowerCase());
  const pick = all && mentors.some(m => m.email === sp?.m) ? sp.m : '';
  const mine = pick ? y.bookings.filter(b => b.mentor?.email === pick) : y.bookings;
  const rows = f === 'unbooked' ? [] : mine.filter(b => f === 'all' ? !b.past : f === 'none' ? !b.past && !b.summary.length : b.past);
  const hrefOf = (k, m = pick) => `/ops/helpdesk?${new URLSearchParams(Object.entries({ view: 'one-to-ones', f: k === 'all' ? '' : k, m }).filter(([, v]) => v))}`;
  // The next booking window, who holds it, and (for a guest mentor) their open times in it
  const win = windowFor(config.windows, today), onDuty = win ? mentorOnList(mentors, win.from, config) : null;
  const slots = !all && me?.eventType && win ? await openSlots(me.eventType, win.from, win.to, Date.now(), 20).catch(() => []) : [];
  const missingType = mentors.filter(m => m.url && !m.eventType);
  return (
    <Shell user={user} current="helpdesk" eyebrow="Sahṛdaya Upāya" title={all ? 'One-to-ones' : 'Your one-to-ones'}
      head={<nav className="ops-filters" aria-label="Filter one-to-ones">{FILTERS.map(([k, l]) => <a key={k} href={hrefOf(k)} aria-current={f === k ? 'page' : undefined}>{l}</a>)}</nav>}>
      {!y.configured && <p className="ops-note">Calendly isn’t connected here yet (CALENDLY_TOKEN). Once it is, each booking appears with what the mentee wrote.</p>}
      {y.error && <p className="ops-note" role="alert">Couldn’t read the one-to-ones just now. Try again shortly.</p>}
      {sp?.zoom === 'none' && <p className="ops-note" role="alert">That booking has no Zoom link yet. Calendly adds one when the event type’s location is Zoom.</p>}
      {y.configured && !y.error && (<>
        {all && (
          <section className="ops-col ops-o2o-rota">
            <h2>Who mentors when</h2>
            <ul className="ops-my-grid">
              {mentors.map(m => <li key={m.email + m.from}><span>{m.name || m.email}{m.from || m.to ? ` · ${m.from ? dayOf(m.from) : '…'} to ${m.to ? dayOf(m.to) : '…'}` : ' · the rest of the year'}</span>
                <b>{m.eventType ? <a href={hrefOf(f, m.email)}>{y.bookings.filter(b => !b.past && b.mentor?.email === m.email).length} booked</a> : 'Link not found'}</b></li>)}
            </ul>
            {missingType.length > 0 && <p className="ops-note">Ops can’t find {missingType.map(m => m.name || m.email).join(' and ')}’s booking link on EP’s Calendly, so their bookings won’t show. Check the link in Settings: it should be the event type’s own link, like calendly.com/embodied-philosophy/….</p>}
            <p className="ops-more">{onDuty ? <>Next booking window: {dayOf(win.from)} to {dayOf(win.to)}, with {onDuty.name || 'Jacob Kyle'}. </> : null}Change who mentors when in <a href="/ops/settings?view=website&s=mmentors">Settings → Sahṛdaya Upāya → One-to-one mentors</a>.{pick && <> Showing {mentors.find(m => m.email === pick)?.name}’s bookings. <a href={hrefOf(f, '')}>Show everyone’s</a></>}</p>
          </section>
        )}
        {!all && win && onDuty?.email === me?.email && (
          <section className="ops-col ops-o2o-rota">
            <h2>Your open times <span>{slots.length}</span></h2>
            <p className="ops-more">Mentees book between {dayOf(win.from)} and {dayOf(win.to)}. These times can still be booked:</p>
            {slots.length ? <ul className="ops-o2o-slots">{slots.map(s => <li key={s.start}>{when(s.start)}</li>)}</ul> : <p className="ops-empty">No open times left in this window.</p>}
            <p className="ops-more">To change your hours, tell Jacob or Floss: they set them in Calendly.</p>
          </section>
        )}
        <section className="ops-col">
          {f === 'unbooked' ? (<>
            <h2>Not booked <span>{y.notBooked.length}</span></h2>
            {y.notBooked.length === 0 ? <p className="ops-empty">Everyone has a one-to-one booked.</p> : <ul className="ops-my-grid">{y.notBooked.map(m => <li key={m.email}><span>{m.name}</span><b>Not booked</b></li>)}</ul>}
            {!all && <p className="ops-more">These mentees haven’t booked with you yet. They can until the window ends.</p>}
          </>) : (<>
            <h2>{f === 'past' ? 'Past, last 30 days' : 'Booked'} <span>{rows.length}</span></h2>
            {rows.length === 0 ? <p className="ops-empty">{f === 'none' ? 'Every booking has a summary.' : f === 'past' ? 'Nothing in the last 30 days.' : 'Nothing is booked in the next three months.'}</p> : (
              <div>{rows.map(x => (
                <details key={x.uuid} className="ops-o2o-row">
                  <summary><span className="w">{when(x.start)}</span><b>{x.name || x.email}{all && x.mentor?.name ? <small className="ops-o2o-with"> with {firstName(x.mentor)}</small> : null}</b><span className="pv">{x.summary.length ? x.summary.map(s => s.a).join(' ').slice(0, 120) : ''}</span><span className={`ops-pill ${x.status.key}`}>{x.status.label}</span></summary>
                  <div className="full">
                    {x.summary.length ? x.summary.map((s, i) => <p key={i} style={{ margin: '0 0 6px' }}><em style={{ fontStyle: 'normal', color: 'var(--mute)', fontSize: 12.5 }}>{s.q}</em><br />{s.a}</p>) : 'No summary yet. They are reminded three days before.'}
                    {!x.past && <OneToOneActions uuid={x.uuid} joinUrl={x.joinUrl} who={String(x.name || '').split(' ')[0]} />}
                  </div>
                </details>))}</div>)}
          </>)}
          <p className="ops-more">Summaries come from the Calendly question or the mentee page. Amber 3 days before the session, red 1 day before. Start as host opens the Zoom meeting with host controls.</p>
        </section>
      </>)}
    </Shell>
  );
}
