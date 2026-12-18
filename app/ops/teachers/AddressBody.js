import AddTeacher from './AddTeacher';

// The address book (Teachers › People) as a pop-up over the Teacher Outreach inbox (Dec 18 2026): everyone who teaches with EP, one record each,
// with the few things that need a person above the list. Read only, so it can't drift from Programs. Every link is built by the inbox (link), so
// choosing a filter or a person keeps the pop-up open. Data: lib/ops/teacherdir.js (teacherCards, counts, FILTERS), lib/ops/peoplechecks.js.
export default function AddressBody({ cards, n, FILTERS, needs, f, q, cur, shown, editor, link, search }) {
  return (<>
    <div className="ab-head">
      <div><h2>Address book</h2><p className="when">One record for each teacher. Their sessions come straight from Programs, and their invitations from the Inbox.</p></div>
      <form className="td-find" action="/ops/teachers" method="get">
        {search.map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
        <input name="aq" defaultValue={q} placeholder="Search by name or topic" aria-label="Search teachers" />
      </form>
    </div>
    {editor && <AddTeacher />}
      <div className="sf td">
        {needs.length > 0 && (
          <ul className="td-needs" aria-label="Needs a person">
            {needs.map(([k, text, to, act]) => <li key={to}><span><b>{k}</b> {text}</span><a href={to}>{act} →</a></li>)}
          </ul>)}
        <nav className="sf-chips" aria-label="Filter">
          {FILTERS.map(([k, label]) => <a key={k} href={link({ f: k === 'all' ? '' : k, t: '' })} aria-current={f === k ? 'page' : undefined}>{label} <b>{n[k]}</b></a>)}
        </nav>
        {shown.length === 0 ? <p className="ops-empty">No one matches.</p> : (
          <div className="td-grid">
            <ul className="td-list" aria-label="Teachers">
              {shown.map(c => (
                <li key={c.key} aria-current={cur?.key === c.key ? 'true' : undefined}>
                  <a href={link({ t: c.key })}>
                    <span className="td-av">{c.initials}</span>
                    <span className="td-who"><b>{c.name}</b><small>{c.programs.length === 0 && c.added ? 'Added by hand · not asked yet' : c.next}</small></span>
                    <span className={`td-pill ${c.group}`}>{c.word}</span>
                  </a>
                </li>))}
            </ul>
            {cur && (
              <div className="td-rec">
                <section className="td-card td-top">
                  <span className="td-av big">{cur.initials}</span>
                  <div><h2>{cur.name}</h2><p>{cur.role || 'Teacher'}</p><code>{cur.email.replace(/@.*/, '@…')}</code></div>
                  <div className="td-acts">
                    {cur.invites.length > 0 && <a className="sf-btn" href={`/ops/teachers?view=invitations&e=${encodeURIComponent(cur.email)}`}>Their conversations</a>}
                    {editor && cur.email && <a className="sf-btn" href={`/ops/teachers?view=onboarding&email=${encodeURIComponent(cur.email)}`}>Preview their onboarding</a>}
                    {editor && <a className="sf-btn primary" href={`/ops/teachers?view=invitations&new=1&e=${encodeURIComponent(cur.email)}&n=${encodeURIComponent(cur.name)}`}>Invite to something</a>}
                  </div>
                </section>
                <section className="td-card">
                  <h3>Teaching, from Program Design <span>Live from Program Design · edit there or here, both update</span></h3>
                  {cur.programs.length === 0 ? <p className="td-none">Nothing scheduled.</p> : <ul className="td-rows">{cur.programs.map(p => (
                    <li key={p.key}><span className="sf-date">{p.when}</span><span><b>{p.title}</b><small>{p.sessions} session{p.sessions === 1 ? '' : 's'}</small></span>
                      <span className={`td-pill ${p.confirmed ? 'set' : 'hand'}`}>{p.confirmed ? 'Confirmed' : 'Added by hand'}</span><a href={p.href}>Open in Program Design →</a></li>))}</ul>}
                </section>
                <div className="td-two">
                  <section className="td-card"><h3>Onboarding &amp; materials</h3>
                    <ul className="td-check">{cur.setup.map(s => <li key={s.label}><i className={s.done ? 'on' : ''} aria-hidden="true" /><span>{s.label}</span><small>{s.text}</small></li>)}</ul></section>
                  <section className="td-card"><h3>Invitations</h3>
                    {cur.invites.length === 0 ? <p className="td-none">No invitations yet.</p> : <ul className="td-inv">{cur.invites.map(i => <li key={i.id}><b>{i.title}</b><small>{i.text}</small></li>)}</ul>}</section>
                </div>
                <section className="td-note"><h3>How this stays in step</h3>
                  <p>Programs owns sessions; Teachers owns people. A session holds a link to a teacher record, never a typed copy of their name. Add a teacher to a session in Programs and they appear here. Accept an invitation here and the session fills in Programs. Change an email or bio here and every program page, landing page and reminder uses the new one.</p></section>
              </div>)}
          </div>)}
      </div>
  </>);
}
