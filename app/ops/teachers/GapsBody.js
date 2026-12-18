// Sessions to fill (Gaps) as it reads inside its pop-up over the Teacher Outreach inbox (Dec 18 2026): the counts, the program toggle, and
// one card per program with a row per session. Every link is built by the inbox (link), so a program choice keeps the pop-up open, and
// "Write to someone" / "Invite formally" open the composer pop-up over the inbox instead, with the program already chosen.
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const COLOR = { MM: '#B98A3E', LRL: '#2E3F86', WSML: '#20302A', WSQ: '#5B3E78', CHIT: '#8A4B2E' };
const colorOf = c => COLOR[c] || '#A5432A';
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

// all: sessionsToFill(); link({ program, open }) keeps the pop-up open; write(offering) opens the composer; waiting: the Waiting folder
export default function GapsBody({ all, today, editor, pick, onlyOpen, link, write, waiting }) {
  const groups = all.groups.filter(g => !pick || g.name === pick).map(g => ({ ...g, rows: onlyOpen ? g.rows.filter(r => r.state === 'needs_teacher') : g.rows })).filter(g => g.rows.length);
  const t = all.tiles, nextOpen = all.groups.filter(g => !pick || g.name === pick).flatMap(g => g.rows).find(r => r.state === 'needs_teacher');
  const end = all.groups.flatMap(g => g.rows).reduce((m, r) => (r.date > m ? r.date : m), today);
  return (
    <div className="sf gp">
      <div className="gp-head">
        <div><h2>Sessions to fill</h2>
          <p className="when">Which sessions still need a teacher, from the Calendar for the next 90 days ({day(today)} – {day(end)}). Updates itself as people reply.</p></div>
        {editor && nextOpen && <a className="sf-btn primary" href={write(nextOpen.offering)}>Invite for the next open session</a>}
      </div>
      <div className="sf-tiles five" aria-label="Counts">
        <a className="sf-tile hot" href={link({ open: '1' })}><b>{t.soon}</b><span>Open within 30 days</span><i>start with these</i></a>
        <a className="sf-tile" href={link({ open: '1' })}><b>{t.open}</b><span>Still open</span><i>no one asked, declined or draft</i></a>
        <a className="sf-tile" href={waiting}><b>{t.waiting}</b><span>Waiting on a reply</span><i>invited, no answer yet</i></a>
        <div className="sf-tile"><b>{t.byHand}</b><span>Added by hand</span><i>named in Programs, never invited here</i></div>
        <div className="sf-tile"><b>{t.confirmed}</b><span>Teacher confirmed</span><i>said yes or signed</i></div>
      </div>
      <nav className="sf-chips" aria-label="Program">
        <a href={link({ program: '' })} aria-current={!pick ? 'page' : undefined}>All programs</a>
        {all.groups.map(g => <a key={g.name} href={link({ program: g.name })} aria-current={pick === g.name ? 'page' : undefined}>{g.name}</a>)}
      </nav>
      <p className="sf-only"><a href={link({ open: onlyOpen ? '' : '1' })} role="switch" aria-checked={onlyOpen}><i className={onlyOpen ? 'on' : ''} aria-hidden="true" />Only sessions without a confirmed teacher</a></p>
      {groups.length === 0 && <p className="ops-empty">{pick ? `Every session of ${pick} in the next 90 days has a teacher.` : 'Every session in the next 90 days has a teacher.'}</p>}
      {groups.map(g => {
        const open = g.rows.filter(r => r.state === 'needs_teacher'), n = open.length;
        return (
          <section key={g.name} className="sf-card" aria-label={g.name}>
            <h2><span className="sf-code" style={{ background: colorOf(g.code) }}>{g.code}</span><em>{g.name}</em>
              <small>{g.filled} of {g.total} filled</small><span className="sf-bar" aria-hidden="true"><i style={{ width: `${(100 * g.filled) / g.total}%` }} /></span></h2>
            <ul>{g.rows.map(r => (
              <li key={r.id}>
                <span className="sf-date">{day(r.date)}</span>
                <span className="sf-title">{r.title}{r.soon && <small> · within 30 days</small>}</span>
                <span className="sf-state"><span className={`sf-pill ${r.state}`}>{r.word}</span> <span className="sf-note">{r.note}</span></span>
                <span className="sf-act">{editor && (r.state === 'needs_teacher' ? <a className="sf-btn primary" href={write(r.offering)}>Write to someone</a>
                  : r.state === 'invited_waiting' ? <a className="sf-btn" href={waiting}>Open conversation</a>
                  : r.state === 'added_by_hand' ? <a className="sf-btn" href={write(r.offering)}>Invite formally</a> : null)}</span>
              </li>))}
            </ul>
            {n > 0 && <p className="sf-foot">{n} session{n === 1 ? '' : 's'} open{open[0].date >= today ? ` and the first is in ${days(today, open[0].date)} days` : ''}.</p>}
          </section>);
      })}
    </div>);
}
