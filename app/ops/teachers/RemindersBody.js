// Teacher reminders as a pop-up over the Teacher Outreach inbox (18 Dec 2026, Jake: "when the reminders are scheduled automatically for
// each teacher once they are confirmed, then a list of recent ones that were successful or unsuccessful"). Data: lib/ops/remindersched.js.
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const at = iso => new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
const STATE = {
  scheduled: s => ['', `${day(s.due)}, 8:00 ET`],
  today: () => ['', 'Today, 8:00 ET'],
  sent: s => [s.error ? 'flag' : 'ok', `Sent ${at(s.at)}`],
  failed: s => ['bad', `Didn’t send: ${s.error || 'the email failed'}`],
  missed: s => ['bad', `Missed (was due ${day(s.due)})`],
  unknown: s => ['', `${day(s.due)}, before records began`],
};

export default function RemindersBody({ data, tab = 'scheduled', link, editor }) {
  const { scheduled, noEmail, recent, logged, sent, failed, calOk } = data;
  return (
    <div className="rm-body">
      <h2>Teacher reminders</h2>
      <p className="when">Once a teacher is confirmed on a session (their email is on it), three reminders go to them on their own: a week before, the day before and the day of, at 8:00 ET, each with the session’s Zoom link. Nobody else gets them.</p>
      {!calOk && <p className="ops-err" role="alert">Couldn’t read the Calendar. Try again shortly.</p>}
      {!logged && <p className="ops-note">The reminder record isn’t available right now, so this shows what is scheduled but not what was sent.</p>}
      <nav className="ops-filters" aria-label="Which list">
        <a href={link('scheduled')} aria-current={tab === 'scheduled' ? 'page' : undefined}>Scheduled · {scheduled.length} teacher{scheduled.length === 1 ? '' : 's'}</a>
        <a href={link('recent')} aria-current={tab === 'recent' ? 'page' : undefined}>Recent · {sent} sent{failed ? `, ${failed} didn’t` : ''}</a>
      </nav>

      {tab === 'scheduled' ? <>
        {noEmail.length > 0 && (
          <section className="rm-warn" aria-label="Sessions nobody is reminded about">
            <b>{noEmail.length} session{noEmail.length === 1 ? '' : 's'} with no teacher email, so no reminders</b>
            <ul>{noEmail.map(s => <li key={s.id + s.date}>{day(s.date)}{s.time ? ` · ${s.time}` : ''} · {editor ? <a href={`/ops/programs/${encodeURIComponent(s.id)}`}>{s.title}</a> : s.title}</li>)}</ul>
            <p className="sub">Add the teacher’s email under “Reminder emails” on the session and their reminders are scheduled straight away.</p>
          </section>)}
        {!scheduled.length && <p className="ops-empty">No confirmed teachers on sessions in the next six weeks.</p>}
        {scheduled.map(t => (
          <section key={t.email} className="rm-teacher" aria-label={t.name}>
            <h3>{t.name} <span className="sub">{t.email}</span></h3>
            <ul>{t.sessions.map(s => (
              <li key={s.id + s.date}>
                <div className="rm-s"><span className="mono">{day(s.date)}{s.time ? ` · ${s.time}` : ''}</span> {editor ? <a href={`/ops/programs/${encodeURIComponent(s.id)}`}>{s.title}</a> : s.title}{s.role === 'hosting' ? <span className="sub"> · hosting</span> : null}</div>
                <div className="chips">{s.stages.map(x => { const [cls, text] = STATE[x.state](x); return <span key={x.k} className={`gchip ${cls}`}><b>{x.label}:</b> {text}</span>; })}</div>
              </li>))}</ul>
          </section>))}
      </> : <>
        {!recent.length && <p className="ops-empty">{logged ? 'No reminders in the last two weeks.' : 'Nothing to show without the reminder record.'}</p>}
        {recent.length > 0 && (
          <table className="rm-recent">
            <thead><tr><th>When</th><th>Teacher</th><th>Session</th><th>Which</th><th>Result</th></tr></thead>
            <tbody>{recent.map((r, i) => (
              <tr key={i} className={r.ok ? '' : 'bad'}>
                <td className="mono">{r.state === 'missed' ? day(r.when.slice(0, 10)) : at(r.when)}</td>
                <td>{r.name || r.email}{r.name ? <span className="sub"> {r.email}</span> : null}</td>
                <td>{day(r.date)} · {r.title}</td>
                <td>{r.stage}</td>
                <td>{r.ok ? <span className={`gchip ${r.note ? 'flag' : 'ok'}`}>Sent{r.note ? ` · ${r.note.toLowerCase()}` : ''}</span> : <span className="gchip bad">{r.state === 'missed' ? 'Missed' : 'Didn’t send'}: {r.note}</span>}</td>
              </tr>))}</tbody>
          </table>)}
      </>}
    </div>);
}
