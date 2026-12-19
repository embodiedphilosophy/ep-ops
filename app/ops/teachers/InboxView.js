import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadMessages } from '@/lib/ops/inbox';
import { loadTeam } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { buildThreads, folderCounts, inFolder, FOLDERS, STRIP, MORE } from '@/lib/ops/inboxthreads';
import { Composer, Rail, SyncMailbox, InvitePop } from './InboxActions';
import { gmailConfigured, inviteSenders } from '@/lib/ops/gmail';
import { loadPlan } from '@/lib/ops/facultyplan';
import { loadInvites, loadTemplates, offerings, KINDS, FEE_UNITS } from '@/lib/ops/faculty';
import { OfferForm } from '../staff/Invitations';
import { WriteToTeacher } from './WriteToTeacher';
import InviteDraft from './InviteDraft';
import { defaultReplyBy } from '@/lib/ops/invitechain';
import { loadCalendar } from '@/lib/calendar';
import { signedEmails } from '@/lib/ops/faculty';
import { teacherRows } from '@/lib/ops/teachers';
import { sessionsToFill } from '@/lib/ops/sessionsfill';
import GapsBody from './GapsBody';
import RemindersBody from './RemindersBody';
import AddressBody from './AddressBody';
import NavSelect from './NavSelect';
import { teacherCards, counts as cardCounts, FILTERS as CARD_FILTERS } from '@/lib/ops/teacherdir';
import { peopleChecks } from '@/lib/ops/peoplechecks';
import { loadContacts } from '@/lib/ops/teachercontacts';
import { loadReminders } from '@/lib/ops/remindersched';
import Shell, { opsUser } from '../Shell';
import { readinessRows } from '@/lib/ops/readiness';
import { entryFor } from '@/lib/ops/programentry';
import { planOf } from '@/lib/ops/plan';
import { modulesOf } from '@/lib/ops/structure';
import { stepsOf, remindersOf } from '@/lib/ops/onboarding';
import { onboardSent } from '@/lib/ops/reminderlog';
import { onboardingState } from '@/lib/teach';
import { SeeOnboarding } from './SeeOnboarding';
import { onboardLive, STAGES } from '@/lib/ops/onboardreminders';

// Teachers › Inbox (board A of the "Teacher Inbox portal" canvas): one Gmail-like window with no tab row. A strip of count cards is the filter; quiet links
// under it reach Declined, Sent, Archived and the other Teacher Outreach pages. The team's inbox for invitations. A conversation for every invitation: the invitation itself, their yes or no, the
// replies we send from team@, and private team notes. Their tracking and what to do next sit on the right. Laid out like the other Teachers
// tabs (the page header, chips to filter, then the list): the folders are chips, not a second sidebar. A year's faculty plan shows above the
// list with what is waiting in it. Inviting someone opens in a pop-up over the inbox (?new=1, or ?for=<offering> from Gaps and Programs).
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const when = iso => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), n = Date.now(), diff = Math.floor((n - d) / 864e5);
  return diff < 7 ? d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : diff < 60 ? `${Math.floor(diff / 7)}w` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const stamp = iso => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const SNIPPETS = [['fee & recording policy', 'Our standard honorarium applies, and sessions are recorded for members unless you would rather they weren’t. Just say.'], ['session dates', 'The session dates are the ones in my first email. Let me know if any don’t work for you.']];

export default async function InboxView({ searchParams, invite, gaps: gapsView = false, reminders: remView = false, addressBook = null } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  // Sessions to fill as a pop-up over the inbox (?gaps=1, with ?gp=<program> and ?go=1 for only the open ones; the older ?view=sessions too)
  const showGaps = gapsView || first(sp.gaps) === '1';
  // Teacher reminders as a pop-up over the inbox (?rem=1, with ?rt=recent for the recent list; the older ?view=reminders too)
  const showRem = remView || first(sp.rem) === '1', remTab = first(sp.rt) === 'recent' || first(sp.when) === 'past' ? 'recent' : 'scheduled';
  const remData = showRem ? loadReminders(todayET()) : null;
  // The address book as a pop-up over the inbox (?ab=1, with ?af= filter, ?aq= search, ?at=<person>; the older ?view=directory too)
  const showAb = !!addressBook || first(sp.ab) === '1';
  const af0 = addressBook ? addressBook.f : first(sp.af), aq = (addressBook ? addressBook.q : first(sp.aq)).trim().toLowerCase(), at = addressBook ? addressBook.t : first(sp.at);
  const gp = first(sp.gp) || (gapsView ? first(sp.program) : ''), go = first(sp.go) === '1' || (gapsView && first(sp.open) === '1');
  // Read every time (18 Dec 2026): the Sessions to fill card at the top counts confirmed / still uninvited sessions (cached sheet reads)
  const gapsData = Promise.all([loadCalendar().catch(() => []), teacherRows({ fresh: false }).then(r => r.map(x => x.values)).catch(() => []), signedEmails().catch(() => new Set())]);
  const [invites, messages, team, planData, drawer] = await Promise.all([loadInvites().catch(() => []), loadMessages().catch(() => []), loadTeam().catch(() => []),
    editor ? loadPlan('', { light: true }).catch(() => null) : null,
    (invite || first(sp.offer)) && editor ? Promise.all([loadTemplates().catch(() => []), invite ? offerings().catch(() => []) : []]) : null]);
  const all = buildThreads(invites, messages, { today });
  const fillAll = await gapsData.then(([cal, profiles, signed]) => sessionsToFill(cal, { invites, profiles, signed, today })).catch(() => null);
  const fill = showGaps ? fillAll : null;
  // The address book's people and what needs a person, read only when it is open
  let book = null;
  if (showAb) {
    const [[cal, profiles, signed], contacts] = await Promise.all([gapsData, loadContacts().catch(() => [])]);
    const cards = teacherCards(cal, { invites, profiles, contacts, signed, today }), checks = await peopleChecks(cal, profiles, today).catch(() => ({ bios: 0, names: 0, noEmail: 0 }));
    const af = CARD_FILTERS.some(([k]) => k === af0) ? af0 : 'all';
    const shown = cards.filter(c => (af === 'all' || c.group === af) && (!aq || `${c.name} ${c.email} ${c.role} ${c.programs.map(p => p.title).join(' ')}`.toLowerCase().includes(aq)));
    book = { cards, n: cardCounts(cards), af, shown, cur: shown.find(c => c.key === at) || shown[0],
      needs: [
        [checks.bios, checks.bios === 1 ? 'bio or headshot waiting for a look' : 'bios or headshots waiting for a look', '/ops/teachers?view=review', 'Review them'],
        [checks.noEmail, checks.noEmail === 1 ? 'session in the next three weeks has no teacher email, so nobody is reminded' : 'sessions in the next three weeks have no teacher email, so nobody is reminded', '/ops/teachers?view=reminders&problems=1', 'See teacher reminders'],
        editor && [checks.names, checks.names === 1 ? 'teacher name typed in Programs isn’t linked to anyone yet' : 'teacher names typed in Programs aren’t linked to anyone yet', '/ops/teachers?view=match', 'Match names'],
      ].filter(x => x && x[0] > 0) };
  }
  // Each accepted program invitation carries where its teacher is in the eight onboarding steps ("Step 3 of 8"), worked out for every open
  // conversation (not only the folder shown) so the strip can count "Onboarding behind": said yes to a program, and a step is past due
  const seriesOf = t => /^series:/.test(t.inv.offering || '') && ['accepted', 'signed'].includes(t.inv.status) ? String(t.inv.offering).slice(7) : '';
  const open = all.filter(t => !t.folder.archived && seriesOf(t)), rrows = open.length ? await readinessRows(user, [], { weeks: 104 }).catch(() => []) : [];
  const onbOf = new Map(await Promise.all(open.map(async t => [t.id, await onboardingFor(seriesOf(t), t.inv, user, today, rrows).catch(() => null)])));
  const stepTag = new Map();
  for (const t of open) { const o = onbOf.get(t.id); if (!o) continue;
    t.folder.behind = o.steps.some(x => x.late > 0);
    stepTag.set(t.id, o.now ? { text: `Step ${o.now.n} of ${o.steps.length}`, hint: `Next: ${o.now.title}` } : { text: 'Onboarding up to date', hint: 'Nothing is waiting on this teacher' }); }
  const counts = folderCounts(all);
  const folder = FOLDERS.some(([k]) => k === first(sp.folder)) ? first(sp.folder) : 'inbox', prog = first(sp.p), who = first(sp.a), mail = first(sp.e).toLowerCase();
  const programs = [...new Map(all.filter(t => !t.folder.archived).map(t => [t.subject.replace(/\s*·.*$/, ''), t])).keys()];
  const list = inFolder(all, folder).filter(t => (!prog || t.subject.replace(/\s*·.*$/, '') === prog) && (!who || t.assigned === who) && (!mail || String(t.email).toLowerCase() === mail));
  const cur = list.find(t => t.id === first(sp.t)) || list[0];
  const href = o => { const p = new URLSearchParams({ view: 'invitations', ...(folder !== 'inbox' && { folder }), ...(prog && { p: prog }), ...(who && { a: who }), ...(mail && { e: mail }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  const owners = [...all.filter(t => !t.folder.archived).reduce((m, t) => m.set(t.assigned, (m.get(t.assigned) || 0) + 1), new Map())];
  const names = team.filter(m => m.name && String(m.type).toLowerCase() !== 'teacher').map(m => String(m.name).split(' ')[0]);
  const plan = planData?.plan ? planSummary(planData) : null;
  // A teacher who said yes to a whole program: what they still go through, as set up in Program Design › Step 3 (read only here)
  const onb = cur ? onbOf.get(cur.id) || null : null;
  // A single talk or event (not a whole program) has no Program Design steps: show what they've done in onboarding itself (18 Dec 2026, Jake)
  const lite = cur && !onb && cur.folder.confirmed ? await liteOnboarding(cur).catch(() => null) : null;
  // Check for replies and + Write to a teacher sit with the conversations they act on, below the faculty plan, not up in the page header
  const acts = (
    <div className="ib-acts">
      {editor && gmailConfigured() && <SyncMailbox />}
      {editor && <a className="sf-btn primary" href={href({ new: '1', t: first(sp.t) })}>+ Write to a teacher</a>}
    </div>);
  return (
    <Shell user={user} current="teachers" eyebrow="Teacher Outreach" title="Inbox"
      desc={`Every invitation to teach, and every reply. ${counts.needs} need our reply · ${counts.waiting} waiting on them.`}>
      <div className="ib">
        {/* Sessions to fill (18 Dec 2026, Jake): one card at the top, in place of The Attention Project's faculty-plan card and the row of
            stage boxes. The sessions in the next 90 days by state (lib/ops/sessionsfill.js tiles), then the conversations by stage; each
            number filters (the stages) or opens the Sessions to fill pop-up (the sessions). The faculty plan is a quiet link inside it. */}
        <section className="ib-fill" aria-label="Sessions to fill">
          <div className="ib-fill-head">
            <span><small>Next 90 days</small><b>Sessions to fill</b></span>
            <a className="sf-btn" href={href({ gaps: '1', t: first(sp.t) })}>Open sessions to fill</a>
          </div>
          {fillAll ? (
            <p className="ib-fill-n" aria-label="Sessions">
              <a href={href({ gaps: '1', t: first(sp.t) })}><b>{fillAll.tiles.confirmed}</b> confirmed</a>
              <a href={href({ gaps: '1', go: '1', t: first(sp.t) })} className={fillAll.tiles.open ? 'hot' : ''}><b>{fillAll.tiles.open}</b> still uninvited{fillAll.tiles.soon ? <em> · {fillAll.tiles.soon} within 30 days</em> : null}</a>
              <a href={href({ gaps: '1', t: first(sp.t) })}><b>{fillAll.tiles.waiting}</b> invited, no answer yet</a>
              {fillAll.tiles.byHand > 0 && <a href={href({ gaps: '1', t: first(sp.t) })}><b>{fillAll.tiles.byHand}</b> added by hand</a>}
            </p>) : <p className="ib-fill-n"><span>Couldn’t count the sessions just now.</span></p>}
          {plan && <a className="ib-fill-plan" href={plan.href}>{plan.program} faculty plan: {plan.name} →</a>}
        </section>
        {/* One line above the inbox (18 Dec 2026, Jake): the program filter, Address book and Reminders on the left, Check for replies and
            + Write to a teacher on the right, sitting straight on the inbox box */}
        <div className="ib-bar">
          <p className="ib-filters">
            {programs.length > 1 && <NavSelect label="" value={prog} options={[['', 'All programs', href({ p: '', t: '' })], ...programs.map(n => [n, n, href({ p: n, t: '' })])]} />}
            {owners.length > 1 && <NavSelect label="Assigned to" value={who} options={[['', 'Anyone', href({ a: '', t: '' })], ...owners.map(([n, c]) => [n, `${n} · ${c}`, href({ a: n, t: '' })])]} />}
            {mail && <span><em>Teacher</em><a href={href({ e: '', t: '' })} aria-current="page">{all.find(t => String(t.email).toLowerCase() === mail)?.name || mail.replace(/@.*/, '@…')} ×</a></span>}
            <span className="ib-more" aria-label="More"><a href={href({ ab: '1', t: first(sp.t) })}>Address book</a><a href={href({ rem: '1', t: first(sp.t) })}>Reminders</a></span>
          </p>
          {acts}
        </div>
        <div className="ib-grid">
          <section className="ib-list" aria-label="Conversations">
            {/* The stages and the quieter folders as one dropdown with their counts (Dec 18 2026), in place of the counts line above */}
            <h2><NavSelect className="ib-folder" label="" value={folder} options={[...STRIP.filter(k => k !== 'inbox'), ...MORE].reduce((o, k) => [...o, [k, `${FOLDERS.find(([x]) => x === k)[1]} · ${counts[k]}`, href({ folder: k, t: '' })]], [['inbox', `Everyone · ${counts.inbox}`, href({ folder: '', t: '' })]])} />
              <small>{list.length} conversation{list.length === 1 ? '' : 's'}{folder === 'inbox' && counts.needs > 0 ? <b className="hot"> · {counts.needs} need our reply</b> : null}</small></h2>
            {list.length === 0 && <p className="td-none" style={{ padding: 16 }}>Nothing here.</p>}
            <ul>{list.map(t => (
              <li key={t.id} aria-current={cur?.id === t.id ? 'true' : undefined}>
                <a href={href({ t: t.id })}>
                  <span className="ib-l1"><b>{t.name}</b><time>{when(t.at)}</time></span>
                  <span className="ib-l2">{t.subject}</span>
                  <span className="ib-l3">{t.preview}</span>
                  <span className="ib-l4"><span className="ib-code">{t.code}</span><span className="ib-dots" role="img" aria-label={`Where this stands: ${t.steps.filter(x => x.done).length} of ${t.steps.length} steps done`}>{t.steps.map(x => <i key={x.label} className={x.done ? 'done' : x.next ? 'next' : ''} title={x.label} />)}</span>{t.folder.needs && <span className="ib-pill hot">Needs reply</span>}{t.folder.waiting && <span className="ib-pill">{t.inv.status === 'asked' ? 'Asked' : 'Invited'}</span>}
                    {t.folder.confirmed && <span className="ib-pill ok">Said yes</span>}{t.folder.declined && <span className="ib-pill">Declined</span>}{stepTag.get(t.id) && <span className="ib-pill ib-step" title={stepTag.get(t.id).hint}>{stepTag.get(t.id).text}</span>}{t.hint && !(t.folder.confirmed && t.hint === 'Said yes') && !(t.folder.declined && t.hint === 'Declined') && <em className={t.folder.needs ? 'hot' : ''}>{t.hint}</em>}</span>
                </a>
              </li>))}</ul>
          </section>
          {cur ? (
            <>
              <article className="ib-thread" aria-label="Conversation">
                <header className="ib-head">
                  <small className="ib-eyebrow" title={cur.subject}>{cur.subject}</small>
                  <h2>{cur.name}</h2>
                  <p className="ib-with">{cur.email.replace(/@.*/, '@…')} · assigned to {cur.assigned} <span className={`ib-wait ${waitingOn(cur, onb).hot ? 'hot' : ''}`}>{waitingOn(cur, onb).text}</span>{cur.inv.reply_by && cur.inv.status === 'sent' && <span className="ib-wait"> · reply by {stamp(`${cur.inv.reply_by}T12:00:00Z`)}</span>}</p>
                  <ol className="ib-track" aria-label="Where this stands">{cur.steps.map(s => <li key={s.label} className={s.done ? 'done' : s.next ? 'next' : ''}><i aria-hidden="true" /><span>{s.label}{(s.when || s.next) && <small>{s.when || 'next'}</small>}</span></li>)}</ol>
                </header>
                {['draft', 'held'].includes(cur.inv.status) && <InviteDraft key={cur.id} inv={cur.inv} senders={editor ? inviteSenders() : []} editable={editor} replyBy={defaultReplyBy(today)}
                  programHref={`/ops/programs/${encodeURIComponent(cur.inv.program || '')}?step=3`}
                  before={invites.filter(i => i.chain && i.chain === cur.inv.chain && Number(i.pick) < Number(cur.inv.pick) && i.status !== 'cancelled').sort((a, b) => Number(a.pick) - Number(b.pick)).map(i => ({ name: i.name, status: i.status }))} />}
                {cur.msgs.map((m, i) => m.kind === 'note' ? (
                  <div key={i} className="ib-msg-note"><b>{m.author} · team note</b><small>only the team sees this · {stamp(m.at)}</small><p>{m.body}</p></div>
                ) : (
                  <div key={i} className={`ib-msg ${m.dir}`}>
                    <div className="ib-mh"><span className={`td-av ${m.dir === 'in' ? 'ochre' : ''}`}>{String(m.author || '?')[0].toUpperCase()}</span><span><b>{m.author}</b><small>{m.dir === 'out' ? `to ${cur.name}` : `to team@`}{m.via ? ` · ${m.via}` : ''}</small></span><time>{stamp(m.at)}</time></div>
                    {m.kind === 'ask' && m.subject && <p className="ib-subj">{m.subject}</p>}
                    {m.body && <p>{m.body}</p>}
                    {m.kind === 'invitation' && (
                      <div className="ib-inv"><h4>{cur.inv.offered_at ? 'The formal invitation' : 'The invitation'}</h4>
                        <dl><dt>Program</dt><dd>{cur.inv.offering_title}</dd><dt>Sessions</dt><dd>{String(cur.inv.dates || '').split(',').map(d => d.trim()).filter(Boolean).map(d => /^\d{4}-\d\d-\d\d$/.test(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : d).join(' · ') || '—'}</dd>
                          <dt>Honorarium</dt><dd>{cur.inv.fee ? `$${cur.inv.fee} ${cur.inv.fee_unit === 'flat' ? 'for the whole offering' : 'per session'}` : 'To be agreed'}</dd></dl></div>)}
                  </div>))}
                {onb?.now && (
                  <div className="ib-planned" aria-label="Planned messages">
                    <b>{onb.live ? 'Reminders' : 'Planned · not sending yet'}</b>
                    {onb.rem.map(x => <div key={x.when} className="ib-pl"><span>{x.when}</span><small>{x.sent ? `Sent ${stamp(`${x.sent}T12:00:00Z`)}` : stamp(`${x.on}T12:00:00Z`)}</small></div>)}
                    <small>Reminders for “{onb.now.title}”. {onb.live ? 'Each goes out once, on its day, from EP Admin.' : 'They show here first; nothing goes out until sending is switched on.'}</small>
                  </div>)}
                {editor && cur.inv.status === 'asked' && (
                  <p className="ib-next">{cur.msgs.some(m => m.dir === 'in') ? 'Are they in?' : 'When they’re interested:'} <a href={href({ t: cur.id, offer: '1' })}>Send the formal invitation →</a> <small>fee, agreement and the Yes button</small></p>)}
                {!['draft', 'held'].includes(cur.inv.status) && <Composer thread={cur.id} from={cur.inv.sent_from || 'team@embodiedphilosophy.com'} name={cur.name.split(' ')[0]} draft={cur.draft} canSend={editor} snippet={SNIPPETS} />}
              </article>
              <aside className="ib-rail" aria-label="About this conversation">
                <div className="ib-rail-a">
                {onb && (
                  <>
                    <h4 className="ib-lab">Onboarding</h4>
                    <ol className="ib-steps">{onb.steps.map(x => <li key={x.key} className={x.kind === 'done' ? 'done' : x.now ? 'next' : ''}><i aria-hidden="true" /><span>{x.title}<small>{x.kind === 'done' ? 'Done' : x.kind === 'soon' ? 'Coming soon' : `Due ${stamp(`${x.due}T12:00:00Z`)}${x.late ? ` · ${x.late} day${x.late === 1 ? '' : 's'} late` : ''}`}</small></span></li>)}</ol>
                  </>)}
                {lite && (
                  <>
                    <h4 className="ib-lab">Onboarding</h4>
                    <ol className="ib-steps">{lite.map(x => <li key={x.title} className={x.done ? 'done' : x.next ? 'next' : ''}><i aria-hidden="true" /><span>{x.title}<small>{x.note}</small></span></li>)}</ol>
                  </>)}
                {editor && cur.email && <a className="sf-btn ib-seeob" href={href({ t: cur.id, ob: '1' })}>Review onboarding</a>}
                </div>
                <div className="ib-rail-b">
                <ProgramBox cur={cur} />
                <Rail thread={cur.id} offerHref={href({ t: cur.id, offer: '1' })} canEdit={editor} status={cur.inv.status} assigned={cur.assigned} team={names} archived={cur.archived} who={{ name: cur.name, email: String(cur.email || ''), offering: cur.inv.offering }} />
                <a className="ib-person" href={href({ ab: '1', at: String(cur.email).toLowerCase(), t: cur.id })}>Their record in the address book →</a>
                </div>
              </aside>
            </>) : <p className="td-none" style={{ gridColumn: 'span 2', padding: 16 }}>{list.length ? 'Pick a conversation.' : folder === 'inbox' ? 'No invitations yet. Start one with + Write to a teacher, or from Sessions to fill.' : 'No conversations in this folder.'}</p>}
        </div>
      </div>
      {drawer && invite && (
        <InvitePop label="Write to a teacher" closeHref={first(sp.from) === 'gaps' ? href({ gaps: '1', gp, go: go ? '1' : '', t: first(sp.t) }) : href({ new: '', for: '', t: first(sp.t) })}>
          <h2>Write to a teacher</h2>
          <p className="when">An informal first email about the program, from team@ or from Jacob’s or Floss’s own Gmail, with room for their questions. Their reply lands on the conversation; once they’re interested, you send the formal invitation from there.</p>
          <WriteToTeacher offerings={drawer[1]} forOffering={invite.forOffering} prefill={invite.prefill} me={user.name || ''} meEmail={user.email} senders={inviteSenders()} />
        </InvitePop>)}
      {remData && !invite && !fill && (
        <InvitePop label="Teacher reminders" wide closeHref={href({ t: first(sp.t) })}>
          <RemindersBody data={await remData} tab={remTab} editor={editor} link={rt => href({ rem: '1', rt: rt === 'recent' ? 'recent' : '', t: first(sp.t) })} />
        </InvitePop>)}
      {book && !invite && !fill && !remData && (
        <InvitePop label="Address book" wide closeHref={href({ t: first(sp.t) })}>
          <AddressBody {...book} FILTERS={CARD_FILTERS} f={book.af} q={aq} editor={editor}
            link={o => href({ ab: '1', af: 'f' in o ? o.f : book.af === 'all' ? '' : book.af, aq, at: 't' in o ? o.t : at, t: first(sp.t) })}
            search={[['view', 'invitations'], ['ab', '1'], ...(book.af !== 'all' ? [['af', book.af]] : []), ...(first(sp.t) ? [['t', first(sp.t)]] : [])]} />
        </InvitePop>)}
      {fill && !invite && (
        <InvitePop label="Sessions to fill" wide closeHref={href({ t: first(sp.t) })}>
          <GapsBody all={fill} today={today} editor={editor} pick={gp} onlyOpen={go}
            link={o => href({ gaps: '1', gp: 'program' in o ? o.program : gp, go: 'open' in o ? o.open : go ? '1' : '', t: first(sp.t) })}
            write={offering => href({ for: offering, from: 'gaps', gp, go: go ? '1' : '', t: first(sp.t) })} waiting={href({ folder: 'waiting', t: '' })} />
        </InvitePop>)}
      {editor && cur && first(sp.ob) === '1' && !invite && !fill && !remData && !book && (
        <InvitePop label="Review onboarding" wide closeHref={href({ t: cur.id })}>
          <h2>Review {cur.name.split(' ')[0]}’s onboarding</h2>
          <p className="when">In the Editor, go through the standard steps: switch off any {cur.name.split(' ')[0]} doesn’t need, and change what’s particular to them or the words. The Preview shows exactly what they’ll see. Then check and send.</p>
          <SeeOnboarding email={String(cur.email).toLowerCase()} name={cur.name} />
        </InvitePop>)}
      {drawer && !invite && cur && cur.inv.status === 'asked' && (
        <InvitePop label="Send the formal invitation" closeHref={href({ t: cur.id, offer: '' })}>
          <h2>Formal invitation for {cur.name.split(' ')[0]}</h2>
          <p className="when">{cur.subject}. They get an email with Yes and Not this time. Saying yes adds them to the sessions and sends their onboarding link.</p>
          <OfferForm id={cur.inv.id} name={cur.name} email={cur.email} offering={cur.inv.offering} title={cur.inv.offering_title} kind={cur.inv.kind} templates={drawer[0].map(t => t.name)} kinds={KINDS} units={FEE_UNITS} />
          <p className="ops-meta" style={{ marginTop: 16 }}>With an agreement, they read and sign it online first; it is countersigned for EP automatically and archived with the invitation. Agreements live in <a href="/ops/settings?view=templates&s=contracts">Settings → Contracts</a>.</p>
        </InvitePop>)}
    </Shell>);
}

// The onboarding steps for one teacher on one program, from the same rules as Program Design › Step 3 (nothing is written)
async function onboardingFor(series, inv, user, today, rows = null) {
  const r = (rows || await readinessRows(user, [], { weeks: 104 }).catch(() => [])).find(x => x.key === series || x.program === series);
  if (!r) return null;
  const all = r.events || [], plan = planOf(all), entry = await entryFor(series).catch(() => null);
  const steps = stepsOf({ invite: inv, checks: r.checks, mods: modulesOf(all), launch: plan?.launch || r.date, saved: entry?.onboard_due || {}, made: entry?.made_by || {}, today });
  const now = steps.find(x => x.now);
  const sent = now ? await onboardSent(`inv:${inv.id}:${now.key}`).catch(() => null) : null;
  const rem = now ? remindersOf(now.due).map((x, i) => ({ ...x, sent: (sent || []).find(y => y.stage === STAGES[i][0])?.day || '' })) : [];
  return { steps, now, rem, live: onboardLive() };
}

// Where a teacher on a single talk or event is in onboarding itself (/teach): read from their profile and course pages, nothing written
async function liteOnboarding(cur) {
  const { pageMode, skipsOf, siteTeacher } = await import('@/lib/teach');
  const st = await onboardingState(cur.email), p = st.profile, signed = cur.inv.status === 'signed' || !!cur.inv.signed_at, skip = skipsOf(p);
  // A talk inside a larger program describes its session; anything else writes its course page (Dec 19 2026)
  const ses = st.offerings.length > 0 && st.offerings.every(o => pageMode(o, st.pages[o.key]) === 'session');
  const done = st.offerings.length - st.pending.length;
  const site = !p?.bio ? await siteTeacher(p?.name || cur.name).catch(() => null) : null;
  const steps = [
    { title: 'Agreement signed', done: signed || !!p?.onboarded_on || skip.includes('agreement'), note: signed ? 'With the invitation' : skip.includes('agreement') ? 'Left out of their onboarding' : p?.onboarded_on ? 'Done' : 'They sign it in onboarding' },
    { title: 'Bio & headshot', done: !!(p?.bio && p?.photo_url) || skip.includes('profile'), note: skip.includes('profile') ? 'Left out of their onboarding' : p?.bio && p?.photo_url ? `Saved ${p.updated_on || ''}`.trim() : p?.bio ? 'Bio in · no headshot yet' : p?.photo_url ? 'Headshot in · no bio yet' : site?.bio ? 'On file from the website: they confirm it' : 'Not yet' },
    { title: ses ? 'Session described' : 'Course page sent', done: st.offerings.length > 0 && !st.pending.length,
      note: !st.offerings.length ? 'Not on a session yet' : skip.includes('course') ? 'Left out of their onboarding' : ses ? (st.pending.length ? 'Title and description not sent yet' : 'Title and description sent') : `${done} of ${st.offerings.length} sent` },
    { title: 'Finished onboarding', done: !!p?.onboarded_on, note: p?.onboarded_on ? `On ${p.onboarded_on}` : 'Not yet' },
  ];
  const nx = steps.find(x => !x.done); if (nx) nx.next = true;
  return steps;
}

// The faculty plan's line in the inbox: what is waiting in it, as the plan itself counts it
function planSummary({ plan, people = [], board = [] }) {
  const n = st => people.filter(p => (Array.isArray(st) ? st : [st]).includes(p.standing?.state)).length;
  return { name: plan.name, program: plan.program, href: `/ops/teachers?view=planning&plan=${encodeURIComponent(plan.id)}`,
    bits: [[n('ready'), 'drafts ready', true], [n('nudge'), 'nudges due', true], [n(['sent', 'nudged']), 'waiting'], [n('replied'), 'offered dates', true],
      board.length > 0 && [`${board.filter(r => r.placed).length} of ${board.length}`, 'lectures placed']].filter(Boolean) };
}

// Who the conversation is waiting on, in one line for the header's pill
function waitingOn(t, onb) {
  const first = String(t.name || '').split(' ')[0] || 'them';
  if (t.archived) return { text: 'Archived' };
  if (t.inv.status === 'draft') return { text: 'Draft · not sent yet', hot: true };
  if (t.inv.status === 'held') return { text: 'Held back' };
  if (t.inv.status === 'expired') return { text: 'No answer in time' };
  if (t.folder.needs) return { text: 'Waiting on us', hot: true };
  if (t.folder.declined) return { text: 'Declined' };
  if (t.folder.confirmed) return onb?.steps.some(x => x.late > 0) ? { text: `Waiting on ${first} · onboarding behind`, hot: true } : { text: 'Said yes' };
  return { text: `Waiting on ${first}` };
}

// "In Program Design": the program this invitation is for, its dates, whether they're on the sessions, and where to see it
function ProgramBox({ cur }) {
  const o = String(cur.inv.offering || ''), kind = o.startsWith('series:') ? 'series' : o.startsWith('pencil:') ? 'pencil' : 'event', agreed = ['accepted', 'signed'].includes(cur.inv.status);
  if (cur.inv.program) return (
    <div className="ib-prog"><h4 className="ib-lab">In Program Design</h4><b>{cur.inv.offering_title || o}</b>
      <small>{cur.inv.dates ? stamp(`${String(cur.inv.dates).split(',')[0].trim()}T12:00:00Z`) : 'No date yet'} · choice {cur.inv.pick || 1}</small>
      <small className={agreed ? 'ok' : ''}>{agreed ? (o.startsWith('plan:') ? 'Said yes · goes on the event once it has a date' : 'On the event') : 'Not on the event yet · added when they say yes'}</small>
      <a className="ib-person" href={`/ops/programs/${encodeURIComponent(cur.inv.program)}?step=3`}>The choices in Program Design →</a></div>);
  const link = kind === 'series' ? [`/ops/programs/${encodeURIComponent(o.slice(7))}?step=3`, 'Open in Program Design →'] : kind === 'pencil' ? ['/ops/programs', 'Open Program Design →'] : ['/ops/schedule', 'See it on the Calendar →'];
  const dates = String(cur.inv.dates || '').split(',').map(d => d.trim()).filter(Boolean).map(d => /^\d{4}-\d\d-\d\d$/.test(d) ? stamp(d + 'T12:00:00Z') : d);
  return (
    <div className="ib-prog">
      <h4 className="ib-lab">In Program Design</h4>
      <b>{cur.inv.offering_title || o}</b>
      <small>{dates.length ? dates.join(' · ') : 'Dates to be agreed'}</small>
      <small className={agreed ? 'ok' : ''}>{agreed ? 'On the sessions' : cur.inv.status === 'declined' ? 'Not on the sessions' : cur.inv.status === 'asked' ? 'Not on the sessions yet · added when they accept the formal invitation' : 'Not on the sessions yet · added when they say yes'}</small>
      <a className="ib-person" href={link[0]}>{link[1]}</a>
    </div>);
}
