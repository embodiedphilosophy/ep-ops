import { canEditEvents } from '@/lib/ops/nav';
import { loadPlan, draftEmail, draftNudge, defaultSender } from '@/lib/ops/facultyplan';
import { GROUPS, groupLabel, ROLE_LABEL, linesOf } from '@/lib/ops/facultyplanmath';
import { facultySenders } from '@/lib/ops/gmail';
import Shell, { opsUser } from '../Shell';
import { SeedButton, OverviewEditor, PlaceButton, Unplace, StartGroup, RotaApprove, PersonEditor, StatusButtons, Composer, AddPerson } from './PlanningClient';

// Teachers › Faculty planning: a year's teacher coordination and scheduling. It opens with the overview (what the year is, what needs filling,
// how we invite and why in this order), so whoever does the work reads the basics first, then this week's steps, then the boards. Nobody is
// given a date in advance: invitations link to a reply page where teachers choose a topic and every date they could teach; staff place them.
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const month = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const STATE = { reserve: '', ready: 'soon', sent: '', nudged: '', nudge: 'risk', cutoff: 'risk', replied: 'ok', declined: '', skipped: '' };

export default async function PlanningView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(canEditEvents);
  const d = await loadPlan(first(sp.plan), { light: true });
  const tab = ['lectures', 'meditation', 'people'].includes(first(sp.tab)) ? first(sp.tab) : 'lectures';
  if (!d.plan) return (
    <Shell user={user} current="teachers" eyebrow="" title="" desc="">
      <div className="fp-page">
        <p className="sf-eyebrow">Teachers · faculty planning</p>
        <h1 className="fp-h1">Faculty planning</h1>
        <p className="fp-lead">A year’s teachers in one place: who to invite and why, the invitations themselves, what each teacher offered, and who goes where.</p>
        <section className="fp-card"><h2>The Attention Project 2027</h2>
          <p>Load Wisdom School’s 2027 plan: the overview, the twelve themes, and everyone in the invitation groups with a drafted opening line for each.</p>
          <SeedButton /></section>
      </div>
    </Shell>);
  const { plan, people, board, rota, guests, steps, lectureGroups, guestGroups, unpicked, today } = d;
  const base = `/ops/teachers?view=planning&plan=${encodeURIComponent(plan.id)}`;
  const P = Object.fromEntries(people.map(p => [p.id, p]));
  const sender = user.name || 'Floss Harry', gmail = facultySenders();
  const openDates = board.filter(r => !r.placed && r.date >= today).map(r => r.date);
  const placedCount = board.filter(r => r.placed).length;
  const tabs = [['lectures', 'Overview and lectures'], ['meditation', 'Meditation Mondays'], ['people', 'People and invitations']];
  return (
    <Shell user={user} current="teachers" eyebrow="" title="" desc="">
      <div className="fp-page">
        <header className="fp-head">
          <div><p className="sf-eyebrow">{plan.program} · faculty plan</p><h1 className="fp-h1">{plan.name}</h1></div>
          <nav className="fp-tabs" aria-label="Faculty plan">{tabs.map(([k, l]) => <a key={k} href={`${base}&tab=${k}`} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}</nav>
        </header>

        {tab === 'lectures' && <>
          <details className="fp-card fp-overview" open>
            <summary><span className="sf-eyebrow">Start here</span><b>{plan.theme_title || 'This year’s theme'}</b></summary>
            <p className="fp-lead">{plan.theme_text}</p>
            <div className="fp-three">
              <div><h3>What needs filling</h3><ul>{linesOf(plan.needs).map(l => <li key={l}>{l}</li>)}</ul></div>
              <div><h3>How we invite</h3><ul>{linesOf(plan.how).map(l => <li key={l}>{l}</li>)}</ul></div>
              <div><h3>Order of invitations</h3><p>{plan.order_note}</p></div>
            </div>
            <p className="fp-dates"><b>Key dates</b>
              {lectureGroups.current && <span>{groupLabel('lecture', lectureGroups.current)} cut-off · {lectureGroups.cutoff ? day(lectureGroups.cutoff) : 'once sent'}</span>}
              <span>{placedCount} of {board.length} lectures placed</span></p>
            <OverviewEditor plan={plan} />
          </details>

          <section className="fp-card" aria-label="This week">
            <h2>This week</h2>
            {steps.length === 0 ? <p className="ops-empty">Nothing waiting on you here this week.</p> : <ol className="fp-steps">{steps.map(s => (
              <li key={s.key} className={s.risk ? 'risk' : ''}><div><b>{s.what}</b><p><span>Why now:</span> {s.why}</p></div><a className="sf-btn primary" href={s.href}>Open</a></li>))}</ol>}
            <p className="fp-weekly">Every week: <a href="/ops/teachers?view=sessions">check Sessions to fill</a> for anything coming up without a teacher, and <a href="/ops/programs?view=reminders">confirm this week’s student reminder emails are scheduled</a>.</p>
          </section>

          <section aria-label="Lectures">
            <h2 className="fp-h2">Lectures: who has offered, and who goes where</h2>
            <p className="fp-desc">Placing someone confirms that lecture, takes them off their other dates, gives the lecture their topic as its title, and sends their Ops invitation for that date.</p>
            <div className="fp-split">
              <div className="fp-scroll"><table className="fp-table">
                <thead><tr><th scope="col" style={{ width: '13%' }}>Date</th><th scope="col" style={{ width: '49%' }}>Who has offered, and their topic</th><th scope="col" style={{ width: '38%' }}>Placed</th></tr></thead>
                <tbody>{board.map(r => (
                  <tr key={r.session} className={!r.placed && r.date >= today && r.date <= openDates[0] ? 'next' : ''}>
                    <th scope="row">{day(r.date)}{r.date <= `${plan.year}-03-31` && <small>First three months</small>}</th>
                    <td>{r.offered.length === 0 && !r.placed && <span className="fp-muted">No one has offered this date yet</span>}
                      {r.offered.map(o => (
                        <div key={o.offer} className="fp-offer"><div><b>{o.name}</b><span>{o.topic}{o.own && ' (their own topic)'}{o.other.length > 0 && ` · also offered ${o.other.map(day).join(', ')}`}{o.placedElsewhere && ` · placed on ${day(o.placedElsewhere)}`}</span>
                          {o.note && <i>{o.note}</i>}{o.remark && <i>“{o.remark}”</i>}</div>
                          {!r.placed && !o.placedElsewhere && <PlaceButton plan={plan.id} session={r.session} candidate={o.candidate} topic={o.topic} name={o.name} date={day(r.date)} />}</div>))}</td>
                    <td>{r.placed ? <div className="fp-placed"><b>{r.placed.name}</b><span>{r.placed.topic || r.title}</span><Unplace plan={plan.id} id={r.placed.id} name={r.placed.name} /></div> : <span className="fp-muted">Not placed</span>}</td>
                  </tr>))}</tbody>
              </table></div>
              <aside className="fp-aside">
                <section className="fp-card"><h3>Invitations</h3>
                  {GROUPS.lecture.map(([g, label]) => { const ps = people.filter(p => p.role === 'lecture' && p.group === g); if (!ps.length) return null;
                    const n = s => ps.filter(p => p.standing.state === s).length;
                    return <div key={g} className="fp-group"><b>{label} · {ps.length}</b><span>{[n('replied') && `${n('replied')} offered`, n('declined') && `${n('declined')} not this year`, (n('sent') + n('nudged') + n('nudge')) && `${n('sent') + n('nudged') + n('nudge')} waiting`, n('cutoff') && `${n('cutoff')} past the cut-off`, n('ready') && `${n('ready')} draft${n('ready') === 1 ? '' : 's'} ready`].filter(Boolean).join(' · ') || (g === 'bench' ? 'Quick yeses for any late gap' : 'Not invited yet')}</span>
                      {g !== 'bench' && g === lectureGroups.next && <StartGroup plan={plan.id} role="lecture" group={g} label={label} due={lectureGroups.due} />}</div>; })}
                </section>
                {unpicked.length > 0 && <section className="fp-card"><h3>Themes nobody has picked yet</h3><p>{unpicked.map(t => t.title).join(', ')}. Worth mentioning in the next invitations.</p></section>}
              </aside>
            </div>
          </section>
        </>}

        {tab === 'meditation' && <>
          <section aria-label="Core rota">
            <h2 className="fp-h2">Core rota, January to March</h2>
            <p className="fp-desc">Core teachers mark the Mondays they can’t make. Ops spreads the sits evenly around those dates; change any Monday before you approve. Approving puts each teacher on their Mondays (no invitation: they already teach with EP).</p>
            {rota.length === 0 ? <p className="ops-empty">There are no core Mondays on the Master Schedule for {plan.year} yet.</p> : <RotaApprove plan={plan.id}
              rows={rota.map(r => ({ session: r.session, date: day(r.date), pick: r.pick, placed: r.placed ? P[r.placed.candidate]?.name || r.placed.name : '', free: r.free, away: r.away }))}
              core={people.filter(p => p.role === 'mm_core' && p.group === 'core').map(p => ({ id: p.id, name: p.name, answered: p.standing.state === 'replied' }))}
              waiting={rota[0]?.unanswered.map(id => P[id]?.name).filter(Boolean) || []} />}
          </section>
          <section aria-label="Guest Mondays">
            <h2 className="fp-h2">Guest sits, fourth Monday of each month</h2>
            <p className="fp-desc">Guest teachers tick every fourth Monday they could do. Place one person on each month; placing sends their Ops invitation. {plan.guest_note}</p>
            <div className="fp-scroll"><table className="fp-table">
              <thead><tr><th scope="col" style={{ width: '16%' }}>Monday</th><th scope="col" style={{ width: '50%' }}>Who has offered</th><th scope="col" style={{ width: '34%' }}>Placed</th></tr></thead>
              <tbody>{guests.map(g => (
                <tr key={g.session}><th scope="row">{day(g.date)}</th>
                  <td>{g.offered.length === 0 && !g.placed && <span className="fp-muted">No guest has offered this Monday. Move the sit to another Monday in {month(g.date)}, or give it to a core teacher.</span>}
                    {g.offered.map(o => <div key={o.offer} className="fp-offer"><div><b>{o.name}</b>{o.title && <span>{o.title}</span>}{o.placedElsewhere && <span>already has a Monday</span>}</div>
                      {!g.placed && <PlaceButton plan={plan.id} session={g.session} candidate={o.candidate} name={o.name} date={day(g.date)} others={g.others.map(m => ({ session: m.session, label: day(m.date) }))} />}</div>)}
                    {!g.placed && g.offered.length === 0 && <PlaceButton plan={plan.id} session={g.session} date={day(g.date)} name="" core={people.filter(p => p.role === 'mm_core' && p.group === 'core').map(p => ({ id: p.id, name: p.name }))} others={g.others.map(m => ({ session: m.session, label: day(m.date) }))} />}</td>
                  <td>{g.placed ? <div className="fp-placed"><b>{g.placed.name}</b><span>{day(g.placed.date)}</span><Unplace plan={plan.id} id={g.placed.id} name={g.placed.name} /></div> : <span className="fp-muted">Not placed</span>}</td></tr>))}</tbody>
            </table></div>
            <div className="fp-card fp-inline"><h3>Guest invitations</h3>
              {GROUPS.mm_guest.map(([g, label]) => { const ps = people.filter(p => p.role === 'mm_guest' && p.group === g); if (!ps.length) return null;
                return <div key={g} className="fp-group"><b>{label} · {ps.length}</b><span>{ps.map(p => `${p.name} (${p.standing.word.toLowerCase()})`).join(', ')}</span>
                  {g === guestGroups.next && <StartGroup plan={plan.id} role="mm_guest" group={g} label={label} due={guestGroups.due} />}</div>; })}
            </div>
          </section>
        </>}

        {tab === 'people' && <PeopleTab {...{ plan, people, sp, base, sender, gmail, openDates, today }} />}
      </div>
    </Shell>);
}

function PeopleTab({ plan, people, sp, base, sender, gmail, openDates }) {
  const show = first(sp.show) || 'all', pick = people.find(p => p.id === first(sp.person));
  const filters = [['all', 'Everyone'], ['ready', 'Drafts ready'], ['nudge', 'Nudge due'], ['waiting', 'Waiting'], ['replied', 'Offered dates'], ['reserve', 'Not invited yet']];
  const match = p => show === 'all' || (show === 'waiting' ? ['sent', 'nudged'].includes(p.standing.state) : p.standing.state === show);
  const roles = ['lecture', 'mm_core', 'mm_guest'];
  return (
    <div className="fp-people">
      <div className="fp-list">
        <nav className="sf-chips" aria-label="Show">{filters.map(([k, l]) => <a key={k} href={`${base}&tab=people&show=${k}`} aria-current={show === k ? 'page' : undefined}>{l} · {people.filter(p => k === 'all' || (k === 'waiting' ? ['sent', 'nudged'].includes(p.standing.state) : p.standing.state === k)).length}</a>)}</nav>
        {roles.map(role => { const ps = people.filter(p => p.role === role && match(p)); if (!ps.length) return null;
          return <section key={role} aria-label={ROLE_LABEL[role]}><h2 className="fp-h2">{ROLE_LABEL[role]}</h2>
            <ul className="fp-rows">{ps.sort((a, b) => GROUPS[role].findIndex(([g]) => g === a.group) - GROUPS[role].findIndex(([g]) => g === b.group) || Number(a.rank) - Number(b.rank)).map(p => (
              <li key={p.id} className={pick?.id === p.id ? 'on' : ''}><a href={`${base}&tab=people&show=${show}&person=${p.id}`}>
                <b>{p.name}</b><span>{groupLabel(role, p.group)} · {p.approach}</span></a>
                <span className={`fp-state ${STATE[p.standing.state] || ''}`}>{p.standing.word}</span></li>))}</ul></section>; })}
        <AddPerson plan={plan.id} />
      </div>
      <div className="fp-detail">
        {!pick ? <p className="ops-empty-box">Choose someone to see why they’re on the list and their invitation.</p> : <Person {...{ plan, p: pick, sender, gmail, openDates }} />}
      </div>
    </div>);
}

function Person({ plan, p, sender, gmail, openDates }) {
  const base = p.email ? (process.env.OPS_URL || 'https://ops.embodiedphilosophy.com') : '';
  // Jacob or Floss: the email is signed by whoever it goes out as (a nudge by whoever sent the invitation)
  const as = defaultSender(p, gmail), by = as?.name || (p.sent_at && p.sent_by) || sender;
  const draft = draftEmail(plan, p, { base, sender: by, openDates }), nudge = draftNudge(plan, p, { base, sender: by }), s = p.standing.state, offer = p.offers[p.offers.length - 1];
  return (
    <section className="fp-card" aria-label={p.name}>
      <div className="fp-person-head"><h2>{p.name}</h2><span className={`fp-state ${STATE[s] || ''}`}>{p.standing.word}</span></div>
      <dl className="fp-facts">
        <div><dt>{ROLE_LABEL[p.role]}</dt><dd>{groupLabel(p.role, p.group)}, rank {p.rank}</dd></div>
        <div><dt>Their approach</dt><dd>{p.approach || '—'}</dd></div>
        {p.fits && <div><dt>Themes that may suit</dt><dd>{p.fits}. They choose.</dd></div>}
        <div><dt>Why them</dt><dd>{p.why || '—'}</dd></div>
        {p.check && <div><dt>Check first</dt><dd>{p.check}</dd></div>}
        {p.sent_at && <div><dt>Invited</dt><dd>{String(p.sent_at).slice(0, 10)} by {p.sent_by} ({p.sent_via}){p.nudged_at && `, nudged ${String(p.nudged_at).slice(0, 10)}`}</dd></div>}
        {offer && <div><dt>Their answer</dt><dd>{p.role === 'mm_core' ? (offer.dates ? `Can’t make ${offer.dates}` : 'Can make every Monday') : `${offer.own_title || offer.topic || ''}${offer.dates ? ` · ${offer.dates}` : ''}`}{offer.note && ` · “${offer.note}”`}</dd></div>}
      </dl>
      <PersonEditor id={p.id} person={{ email: p.email, research: p.research, opening: p.opening, note: p.note }} />
      {!p.sent_at && s !== 'declined' && <Composer key={`i-${p.id}`} id={p.id} name={p.name} draft={draft} drafted={p.opening} senders={gmail} as={as?.email || ''} hasEmail={!!p.email} status={s} />}
      {p.sent_at && ['nudge', 'sent', 'nudged', 'cutoff'].includes(s) && !p.nudged_at && <Composer key={`n-${p.id}`} id={p.id} name={p.name} nudge draft={{ subject: nudge.subject, greeting: '', opening: '', rest: nudge.body }} senders={gmail.filter(x => !p.sent_from || x.email === String(p.sent_from).toLowerCase())} as={as?.email || ''} hasEmail status={s} />}
      <StatusButtons id={p.id} status={p.status} sent={!!p.sent_at} />
    </section>);
}

