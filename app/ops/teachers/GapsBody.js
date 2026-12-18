// Sessions to fill as it reads inside its pop-up over the Teacher Outreach inbox (Dec 18 2026): the program toggle, the open-only switch,
// and every session of the next 90 days in one list by date, programs mixed where their dates overlap, each day in time order. Every link is
// built by the inbox (link), so a program choice keeps the pop-up open, and "Write to someone" / "Invite formally" open the composer pop-up
// over the inbox instead, with that session already chosen.
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const short = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const COLOR = { MM: '#B98A3E', LRL: '#2E3F86', WSML: '#20302A', WSQ: '#5B3E78', CHIT: '#8A4B2E' };
const colorOf = c => COLOR[c] || '#A5432A';
// The session's own name, without the program's name in front of it when it repeats it ("Meditation Resolution 2027: Lecture: …" → "Lecture: …")
// (a title that is only the program and a number, "Open Session 1", stays whole)
const own = r => { const t = String(r.title || ''); if (!t.toLowerCase().startsWith(r.program.toLowerCase())) return t; const rest = t.slice(r.program.length).replace(/^\s*[:—–-]\s*/, ''); return rest.length < 4 || /^\d+$/.test(rest) ? t : rest; };

// all: sessionsToFill(); link({ program, open }) keeps the pop-up open; write(offering) opens the composer; waiting: the Waiting folder
export default function GapsBody({ all, today, editor, pick, onlyOpen, link, write, waiting }) {
  const rows = all.rows.filter(r => (!pick || r.program === pick) && (!onlyOpen || r.state === 'needs_teacher'));
  const end = all.rows.reduce((m, r) => (r.date > m ? r.date : m), today);
  const days = [...rows.reduce((m, r) => m.set(r.date, [...(m.get(r.date) || []), r]), new Map())];
  return (
    <div className="sf gp">
      <h2>Sessions to fill</h2>
      <p className="when">Every session in the next 90 days ({short(today)} – {short(end)}) by date, and who is teaching it. Updates itself as people reply.</p>
      <nav className="sf-chips" aria-label="Program">
        <a href={link({ program: '' })} aria-current={!pick ? 'page' : undefined}>All programs</a>
        {all.groups.map(g => <a key={g.name} href={link({ program: g.name })} aria-current={pick === g.name ? 'page' : undefined}>{g.name}</a>)}
      </nav>
      <p className="sf-only"><a href={link({ open: onlyOpen ? '' : '1' })} role="switch" aria-checked={onlyOpen}><i className={onlyOpen ? 'on' : ''} aria-hidden="true" />Only sessions without a confirmed teacher</a></p>
      {rows.length === 0 && <p className="ops-empty">{pick ? `Every session of ${pick} in the next 90 days has a teacher.` : 'Every session in the next 90 days has a teacher.'}</p>}
      <div className="gp-list">
        {days.map(([d, list], i) => (
          <section key={d} className="gp-day" aria-label={day(d)}>
            {(i === 0 || month(d) !== month(days[i - 1][0])) && <h3 className="gp-month">{month(d)}</h3>}
            <h4>{day(d)}</h4>
            <ul>{list.map(r => (
              <li key={r.id}>
                <span className="gp-time">{r.time.replace(/\s*ET$/i, '') || '—'}</span>
                <span className="gp-what"><span className="gp-prog"><i style={{ background: colorOf(r.code) }} aria-hidden="true" />{r.program}</span>
                  <b>{own(r)}</b>{r.soon && <small> · within 30 days</small>}</span>
                <span className="sf-state"><span className={`sf-pill ${r.state}`}>{r.word}</span> <span className="sf-note">{r.note}</span></span>
                <span className="sf-act">{editor && (r.state === 'needs_teacher' ? <a className="sf-btn primary" href={write(r.offering)}>Write to someone</a>
                  : r.state === 'invited_waiting' ? <a className="sf-btn" href={waiting}>Open conversation</a>
                  : r.state === 'added_by_hand' ? <a className="sf-btn" href={write(r.offering)}>Invite formally</a> : null)}</span>
              </li>))}
            </ul>
          </section>))}
      </div>
    </div>);
}
