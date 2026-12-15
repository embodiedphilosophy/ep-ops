import { loadCalendar } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadInvites, signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { teacherCards, counts, FILTERS } from '@/lib/ops/teacherdir';
import { peopleChecks } from '@/lib/ops/peoplechecks';
import Shell, { opsUser } from '../Shell';

// Teachers › People (was Directory): everyone who teaches with EP, one record each. Above the list, the few things that need a person (bios to
// review, typed names to link, sessions whose teachers get no reminder), each opening its own page; those pages light this tab. Their sessions come from Programs, their invitations from the team
// inbox's list, their set-up from the Teachers tab; nothing is typed twice. Read only, so it can't drift from Programs.
const first = v => (Array.isArray(v) ? v[0] : v) || '';

export default async function DirectoryView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  const [cal, invites, profiles, signed] = await Promise.all([loadCalendar().catch(() => []), loadInvites().catch(() => []),
    teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]);
  const cards = teacherCards(cal, { invites, profiles, signed, today }), n = counts(cards);
  const checks = await peopleChecks(cal, profiles, today).catch(() => ({ bios: 0, names: 0, noEmail: 0 }));
  const needs = [
    [checks.bios, checks.bios === 1 ? 'bio or headshot waiting for a look' : 'bios or headshots waiting for a look', '/ops/teachers?view=review', 'Review them'],
    [checks.noEmail, checks.noEmail === 1 ? 'session in the next three weeks has no teacher email, so nobody is reminded' : 'sessions in the next three weeks have no teacher email, so nobody is reminded', '/ops/programs?view=teacher-reminders&problems=1', 'See teacher reminders'],
    editor && [checks.names, checks.names === 1 ? 'teacher name typed in Programs isn’t linked to anyone yet' : 'teacher names typed in Programs aren’t linked to anyone yet', '/ops/teachers?view=match', 'Match names'],
  ].filter(x => x && x[0] > 0);
  const f = FILTERS.some(([k]) => k === first(sp.f)) ? first(sp.f) : 'all', q = first(sp.q).trim().toLowerCase();
  const shown = cards.filter(c => (f === 'all' || c.group === f) && (!q || `${c.name} ${c.email} ${c.role} ${c.programs.map(p => p.title).join(' ')}`.toLowerCase().includes(q)));
  const cur = shown.find(c => c.key === first(sp.t)) || shown[0];
  const href = o => { const p = new URLSearchParams({ view: 'directory', ...(f !== 'all' && { f }), ...(q && { q }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  return (
    <Shell user={user} current="teachers" eyebrow="Teacher Outreach" title="People"
      desc="One record for each teacher. Their sessions come straight from Programs, and their invitations from the Inbox."
      head={<form className="td-find" action="/ops/teachers" method="get">
        <input type="hidden" name="view" value="directory" />{f !== 'all' && <input type="hidden" name="f" value={f} />}
        <input name="q" defaultValue={q} placeholder="Search by name or topic" aria-label="Search teachers" />
        {editor && <a className="sf-btn primary" href="/ops/teachers?view=invitations&new=1">Invite a teacher</a>}
      </form>}>
      <div className="sf td">
        {needs.length > 0 && (
          <ul className="td-needs" aria-label="Needs a person">
            {needs.map(([k, text, to, act]) => <li key={to}><span><b>{k}</b> {text}</span><a href={to}>{act} →</a></li>)}
          </ul>)}
        <nav className="sf-chips" aria-label="Filter">
          {FILTERS.map(([k, label]) => <a key={k} href={href({ f: k === 'all' ? '' : k, t: '' })} aria-current={f === k ? 'page' : undefined}>{label} <b>{n[k]}</b></a>)}
        </nav>
        {shown.length === 0 ? <p className="ops-empty">No one matches.</p> : (
          <div className="td-grid">
            <ul className="td-list" aria-label="Teachers">
              {shown.map(c => (
                <li key={c.key} aria-current={cur?.key === c.key ? 'true' : undefined}>
                  <a href={href({ t: c.key })}>
                    <span className="td-av">{c.initials}</span>
                    <span className="td-who"><b>{c.name}</b><small>{c.next}</small></span>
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
    </Shell>);
}
