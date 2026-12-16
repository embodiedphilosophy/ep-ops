import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadMessages } from '@/lib/ops/inbox';
import { loadTeam } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { buildThreads, folderCounts, inFolder, FOLDERS } from '@/lib/ops/inboxthreads';
import { Composer, Rail, SyncMailbox, InvitePop } from './InboxActions';
import { gmailConfigured } from '@/lib/ops/gmail';
import { loadPlan } from '@/lib/ops/facultyplan';
import { loadInvites, loadTemplates, offerings, KINDS, FEE_UNITS } from '@/lib/ops/faculty';
import { InviteForm } from '../staff/Invitations';
import Shell, { opsUser } from '../Shell';
import { readinessRows } from '@/lib/ops/readiness';
import { entryFor } from '@/lib/ops/programentry';
import { planOf } from '@/lib/ops/plan';
import { modulesOf } from '@/lib/ops/structure';
import { stepsOf, remindersOf } from '@/lib/ops/onboarding';
import { onboardSent } from '@/lib/ops/reminderlog';
import { onboardLive, STAGES } from '@/lib/ops/onboardreminders';

// Teachers › Inbox: the team's inbox for invitations. A conversation for every invitation: the invitation itself, their yes or no, the
// replies we send from team@, and private team notes. Their tracking and what to do next sit on the right. Laid out like the other Teachers
// tabs (the page header, chips to filter, then the list): the folders are chips, not a second sidebar. A year's faculty plan shows above the
// list with what is waiting in it. Inviting someone opens in a pop-up over the inbox (?new=1, or ?for=<offering> from Gaps and Programs).
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const when = iso => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), n = Date.now(), diff = Math.floor((n - d) / 864e5);
  return diff < 7 ? d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : diff < 60 ? `${Math.floor(diff / 7)}w` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const stamp = iso => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const SNIPPETS = [['fee & recording policy', 'Our standard honorarium applies, and sessions are recorded for members unless you would rather they weren’t. Just say.'], ['session dates', 'The session dates are on the Master Schedule and in the invitation above. Let me know if any don’t work.']];

export default async function InboxView({ searchParams, invite } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  const [invites, messages, team, planData, drawer] = await Promise.all([loadInvites().catch(() => []), loadMessages().catch(() => []), loadTeam().catch(() => []),
    editor ? loadPlan('', { light: true }).catch(() => null) : null,
    invite && editor ? Promise.all([loadTemplates().catch(() => []), offerings().catch(() => [])]) : null]);
  const all = buildThreads(invites, messages, { today }), counts = folderCounts(all);
  const folder = FOLDERS.some(([k]) => k === first(sp.folder)) ? first(sp.folder) : 'inbox', prog = first(sp.p), who = first(sp.a), mail = first(sp.e).toLowerCase();
  const programs = [...new Map(all.filter(t => !t.folder.archived).map(t => [t.subject.replace(/\s*·.*$/, ''), t])).keys()];
  const list = inFolder(all, folder).filter(t => (!prog || t.subject.replace(/\s*·.*$/, '') === prog) && (!who || t.assigned === who) && (!mail || String(t.email).toLowerCase() === mail));
  const cur = list.find(t => t.id === first(sp.t)) || list[0];
  const href = o => { const p = new URLSearchParams({ view: 'invitations', ...(folder !== 'inbox' && { folder }), ...(prog && { p: prog }), ...(who && { a: who }), ...(mail && { e: mail }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  const owners = [...all.filter(t => !t.folder.archived).reduce((m, t) => m.set(t.assigned, (m.get(t.assigned) || 0) + 1), new Map())];
  const names = team.filter(m => m.name && String(m.type).toLowerCase() !== 'teacher').map(m => String(m.name).split(' ')[0]);
  const plan = planData?.plan ? planSummary(planData) : null;
  // A teacher who said yes to a whole program: what they still go through, as set up in Program Design › Step 3 (read only here)
  const series = cur && /^series:/.test(cur.inv.offering || '') && ['accepted', 'signed'].includes(cur.inv.status) ? String(cur.inv.offering).slice(7) : '';
  // Each accepted program invitation in the list carries where its teacher is in the eight onboarding steps ("Step 3 of 8 · Agreement"); the same rules as the thread's own list
  const seriesOf = t => /^series:/.test(t.inv.offering || '') && ['accepted', 'signed'].includes(t.inv.status) ? String(t.inv.offering).slice(7) : '';
  const rrows = list.some(seriesOf) ? await readinessRows(user, [], { weeks: 104 }).catch(() => []) : [];
  const stepTag = new Map();
  for (const t of list) { const k = seriesOf(t); if (k) { const o = await onboardingFor(k, t.inv, user, today, rrows).catch(() => null); if (o) stepTag.set(t.id, o.now ? { text: `Step ${o.now.n} of ${o.steps.length}`, hint: `Next: ${o.now.title}` } : { text: 'Onboarding up to date', hint: 'Nothing is waiting on this teacher' }); } }
  const onb = series ? await onboardingFor(series, cur.inv, user, today, rrows) : null;
  // Check for replies and + New invitation sit with the conversations they act on, below the faculty plan, not up in the page header
  const acts = (
    <div className="ib-acts">
      {editor && gmailConfigured() && <SyncMailbox />}
      {editor && <a className="sf-btn primary" href={href({ new: '1', t: first(sp.t) })}>+ New invitation</a>}
    </div>);
  return (
    <Shell user={user} current="teachers" eyebrow="Teacher Outreach" title="Inbox"
      desc={`Every invitation to teach, and every reply. ${counts.needs} need our reply · ${counts.waiting} waiting on them.`}>
      <div className="ib">
        {plan && (
          <a className="ib-plan" href={plan.href}>
            <span><small>{plan.program} · faculty plan</small><b>{plan.name}</b></span>
            <span className="ib-plan-n">{plan.bits.map(([n, label, hot]) => <span key={label} className={hot && n ? 'hot' : ''}><b>{n}</b> {label}</span>)}</span>
            <span className="sf-btn">Open the plan</span>
          </a>)}
        <div className="ib-bar">
          <nav className="sf-chips" aria-label="Folders">
            {FOLDERS.map(([k, label]) => <a key={k} href={href({ folder: k === 'inbox' ? '' : k, t: '' })} aria-current={folder === k ? 'page' : undefined}>{label}{counts[k] > 0 && <b>{counts[k]}</b>}</a>)}
          </nav>
          {acts}
        </div>
        {(programs.length > 1 || owners.length > 1 || prog || who || mail) && (
          <p className="ib-filters">
            {programs.length > 1 && <span><em>Program</em>{programs.map(n => <a key={n} href={href({ p: prog === n ? '' : n, t: '' })} aria-current={prog === n ? 'page' : undefined}>{n}</a>)}</span>}
            {owners.length > 1 && <span><em>Assigned to</em>{owners.map(([n, c]) => <a key={n} href={href({ a: who === n ? '' : n, t: '' })} aria-current={who === n ? 'page' : undefined}>{n} · {c}</a>)}</span>}
            {mail && <span><em>Teacher</em><a href={href({ e: '', t: '' })} aria-current="page">{all.find(t => String(t.email).toLowerCase() === mail)?.name || mail.replace(/@.*/, '@…')} ×</a></span>}
          </p>)}
        <div className="ib-grid">
          <section className="ib-list" aria-label="Conversations">
            <h2>{FOLDERS.find(([k]) => k === folder)[1]} <small>{list.length} conversation{list.length === 1 ? '' : 's'}</small></h2>
            {list.length === 0 && <p className="td-none" style={{ padding: 16 }}>Nothing here.</p>}
            <ul>{list.map(t => (
              <li key={t.id} aria-current={cur?.id === t.id ? 'true' : undefined}>
                <a href={href({ t: t.id })}>
                  <span className="ib-l1"><b>{t.name}</b><time>{when(t.at)}</time></span>
                  <span className="ib-l2">{t.subject}</span>
                  <span className="ib-l3">{t.preview}</span>
                  <span className="ib-l4"><span className="ib-code">{t.code}</span>{t.folder.needs && <span className="ib-pill hot">Needs reply</span>}{t.folder.waiting && <span className="ib-pill">Invited</span>}
                    {t.folder.confirmed && <span className="ib-pill ok">Confirmed</span>}{t.folder.declined && <span className="ib-pill">Declined</span>}{stepTag.get(t.id) && <span className="ib-pill ib-step" title={stepTag.get(t.id).hint}>{stepTag.get(t.id).text}</span>}{t.hint && <em className={t.folder.needs ? 'hot' : ''}>{t.hint}</em>}</span>
                </a>
              </li>))}</ul>
          </section>
          {cur ? (
            <>
              <article className="ib-thread" aria-label="Conversation">
                <h2>{cur.subject}</h2>
                <p className="ib-with">with {cur.name} · {cur.email.replace(/@.*/, '@…')}</p>
                {cur.msgs.map((m, i) => m.kind === 'note' ? (
                  <div key={i} className="ib-msg-note"><b>{m.author} · team note</b><small>only the team sees this · {stamp(m.at)}</small><p>{m.body}</p></div>
                ) : (
                  <div key={i} className={`ib-msg ${m.dir}`}>
                    <div className="ib-mh"><span className={`td-av ${m.dir === 'in' ? 'ochre' : ''}`}>{String(m.author || '?')[0].toUpperCase()}</span><span><b>{m.author}</b><small>{m.dir === 'out' ? `to ${cur.name}` : `to team@`}{m.via ? ` · ${m.via}` : ''}</small></span><time>{stamp(m.at)}</time></div>
                    {m.body && <p>{m.body}</p>}
                    {m.kind === 'invitation' && (
                      <div className="ib-inv"><h4>The invitation</h4>
                        <dl><dt>Program</dt><dd>{cur.inv.offering_title}</dd><dt>Sessions</dt><dd>{String(cur.inv.dates || '').split(',').map(d => d.trim()).filter(Boolean).map(d => /^\d{4}-\d\d-\d\d$/.test(d) ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : d).join(' · ') || '—'}</dd>
                          <dt>Honorarium</dt><dd>{cur.inv.fee ? `$${cur.inv.fee} ${cur.inv.fee_unit === 'flat' ? 'for the whole offering' : 'per session'}` : 'To be agreed'}</dd></dl></div>)}
                  </div>))}
                {onb?.now && (
                  <div className="ib-planned" aria-label="Planned messages">
                    <b>{onb.live ? 'Reminders' : 'Planned · not sending yet'}</b>
                    {onb.rem.map(x => <div key={x.when} className="ib-pl"><span>{x.when}</span><small>{x.sent ? `Sent ${stamp(`${x.sent}T12:00:00Z`)}` : stamp(`${x.on}T12:00:00Z`)}</small></div>)}
                    <small>Reminders for “{onb.now.title}”. {onb.live ? 'Each goes out once, on its day, from EP Admin.' : 'They show here first; nothing goes out until sending is switched on.'}</small>
                  </div>)}
                <Composer thread={cur.id} name={cur.name.split(' ')[0]} draft={cur.draft} canSend={editor} snippet={SNIPPETS} />
              </article>
              <aside className="ib-rail" aria-label="Where this stands">
                <h4>Where this stands</h4>
                <ol className="ib-steps">{cur.steps.map(s => <li key={s.label} className={s.done ? 'done' : s.next ? 'next' : ''}><i aria-hidden="true" /><span>{s.label}{s.when && <small>{s.when}</small>}{s.next && <small>next</small>}</span></li>)}</ol>
                {onb && (
                  <>
                    <h4 className="ib-lab">Onboarding</h4>
                    <ol className="ib-steps">{onb.steps.map(x => <li key={x.key} className={x.kind === 'done' ? 'done' : x.now ? 'next' : ''}><i aria-hidden="true" /><span>{x.title}<small>{x.kind === 'done' ? 'Done' : x.kind === 'soon' ? 'Coming soon' : `Due ${stamp(`${x.due}T12:00:00Z`)}${x.late ? ` · ${x.late} day${x.late === 1 ? '' : 's'} late` : ''}`}</small></span></li>)}</ol>
                    <a className="ib-person" href={`/ops/programs/${encodeURIComponent(series)}?step=3`}>Set up in Program Design →</a>
                  </>)}
                <Rail thread={cur.id} canEdit={editor} status={cur.inv.status} assigned={cur.assigned} team={names} archived={cur.archived} />
                <a className="ib-person" href={`/ops/teachers?view=directory&t=${encodeURIComponent(String(cur.email).toLowerCase())}`}>Their record in People →</a>
              </aside>
            </>) : <p className="td-none" style={{ gridColumn: 'span 2', padding: 16 }}>{list.length ? 'Pick a conversation.' : folder === 'inbox' ? 'No invitations yet. Start one with + New invitation, or from Gaps.' : 'No conversations in this folder.'}</p>}
        </div>
      </div>
      {drawer && (
        <InvitePop closeHref={href({ new: '', for: '', t: first(sp.t) })}>
          <h2>Invite a teacher</h2>
          <p className="when">They get an email with Yes and No. Saying yes adds them to every session of the program and sends their onboarding link.</p>
          <InviteForm offerings={drawer[1]} templates={drawer[0].map(t => t.name)} kinds={KINDS} units={FEE_UNITS} forOffering={invite.forOffering} prefill={invite.prefill} />
          <p className="ops-meta" style={{ marginTop: 16 }}>With an agreement, they read and sign it online first; it is countersigned for EP automatically and archived with the invitation. Agreements live in <a href="/ops/settings?view=templates&s=contracts">Settings → Contracts</a>.</p>
        </InvitePop>)}
    </Shell>);
}

// The onboarding steps for one teacher on one program, from the same rules as Program Design › Step 3 (nothing is written)
async function onboardingFor(series, inv, user, today, rows = null) {
  const r = (rows || await readinessRows(user, [], { weeks: 104 }).catch(() => [])).find(x => x.key === series || x.program === series);
  if (!r) return null;
  const all = r.events || [], plan = planOf(all), entry = await entryFor(series).catch(() => null);
  const steps = stepsOf({ invite: inv, checks: r.checks, mods: modulesOf(all), launch: plan?.launch || r.date, saved: entry?.onboard_due || {}, today });
  const now = steps.find(x => x.now);
  const sent = now ? await onboardSent(`inv:${inv.id}:${now.key}`).catch(() => null) : null;
  const rem = now ? remindersOf(now.due).map((x, i) => ({ ...x, sent: (sent || []).find(y => y.stage === STAGES[i][0])?.day || '' })) : [];
  return { steps, now, rem, live: onboardLive() };
}

// The faculty plan's line in the inbox: what is waiting in it, as the plan itself counts it
function planSummary({ plan, people = [], board = [] }) {
  const n = st => people.filter(p => (Array.isArray(st) ? st : [st]).includes(p.standing?.state)).length;
  return { name: plan.name, program: plan.program, href: `/ops/teachers?view=planning&plan=${encodeURIComponent(plan.id)}`,
    bits: [[n('ready'), 'drafts ready', true], [n('nudge'), 'nudges due', true], [n(['sent', 'nudged']), 'waiting'], [n('replied'), 'offered dates', true],
      board.length > 0 && [`${board.filter(r => r.placed).length} of ${board.length}`, 'lectures placed']].filter(Boolean) };
}
