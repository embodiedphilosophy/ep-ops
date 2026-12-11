import { canEditEvents, isStaff } from '@/lib/ops/nav';
import { loadInvites } from '@/lib/ops/faculty';
import { loadMessages } from '@/lib/ops/inbox';
import { loadTeam } from '@/lib/calendar';
import { todayET } from '@/lib/events';
import { buildThreads, folderCounts, inFolder, FOLDERS } from '@/lib/ops/inboxthreads';
import { Composer, Rail, SyncMailbox } from './InboxActions';
import { gmailConfigured } from '@/lib/ops/gmail';
import Shell, { opsUser } from '../Shell';

// Teachers › Invitations (I1): the team's inbox for invitations. A conversation for every invitation: the invitation itself, their yes or no, the
// replies we send from team@, and private team notes. Their tracking and what to do next sit on the right.
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const when = iso => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'), n = Date.now(), diff = Math.floor((n - d) / 864e5);
  return diff < 7 ? d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : diff < 60 ? `${Math.floor(diff / 7)}w` : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
const stamp = iso => new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const COLORS = ['#B5473F', '#20302A', '#2E3F86', '#B98A3E', '#5B3E78', '#3F7A5A'];
const SNIPPETS = [['fee & recording policy', 'Our standard honorarium applies, and sessions are recorded for members unless you would rather they weren’t. Just say.'], ['session dates', 'The session dates are on the Master Schedule and in the invitation above. Let me know if any don’t work.']];

export default async function InboxView({ searchParams } = {}) {
  const sp = (await searchParams) || {}, user = await opsUser(isStaff), editor = canEditEvents(user), today = todayET();
  const [invites, messages, team] = await Promise.all([loadInvites().catch(() => []), loadMessages().catch(() => []), loadTeam().catch(() => [])]);
  const all = buildThreads(invites, messages, { today }), counts = folderCounts(all);
  const folder = FOLDERS.some(([k]) => k === first(sp.folder)) ? first(sp.folder) : 'inbox', prog = first(sp.p), who = first(sp.a);
  const programs = [...new Map(all.filter(t => !t.folder.archived).map(t => [t.subject.replace(/\s*·.*$/, ''), t])).entries()].map(([name, t], i) => ({ name, code: t.code, color: COLORS[i % COLORS.length] }));
  const list = inFolder(all, folder).filter(t => (!prog || t.subject.replace(/\s*·.*$/, '') === prog) && (!who || t.assigned === who));
  const cur = list.find(t => t.id === first(sp.t)) || list[0];
  const href = o => { const p = new URLSearchParams({ view: 'invitations', ...(folder !== 'inbox' && { folder }), ...(prog && { p: prog }), ...(who && { a: who }), ...o }); [...p].forEach(([k, v]) => !v && p.delete(k)); return `/ops/teachers?${p}`; };
  const owners = [...all.filter(t => !t.folder.archived).reduce((m, t) => m.set(t.assigned, (m.get(t.assigned) || 0) + 1), new Map())];
  const names = team.filter(m => m.name && String(m.type).toLowerCase() !== 'teacher').map(m => String(m.name).split(' ')[0]);
  return (
    <Shell user={user} current="teachers" eyebrow="" title="" desc="">
      <div className="ib">
        <div className="ib-bar">
          <span className="ib-sum">{counts.needs} need our reply · {counts.waiting} waiting on them</span>
          {editor && gmailConfigured() && <SyncMailbox />}
          {editor && <a className="sf-btn primary" href="/ops/teachers?view=invitations&new=1">+ New invitation</a>}
        </div>
        <div className="ib-grid">
          <nav className="ib-side" aria-label="Folders">
            {FOLDERS.map(([k, label]) => <a key={k} href={href({ folder: k === 'inbox' ? '' : k, t: '' })} aria-current={folder === k ? 'page' : undefined}>{label}{counts[k] > 0 && <b>{counts[k]}</b>}</a>)}
            <h4>Programs</h4>
            {programs.map(p => <a key={p.name} href={href({ p: prog === p.name ? '' : p.name, t: '' })} aria-current={prog === p.name ? 'page' : undefined}><i style={{ background: p.color }} />{p.name}</a>)}
            <h4>Assigned to</h4>
            {owners.map(([n, c]) => <a key={n} href={href({ a: who === n ? '' : n, t: '' })} aria-current={who === n ? 'page' : undefined}>{n} · {c}</a>)}
          </nav>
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
                    {t.folder.confirmed && <span className="ib-pill ok">Confirmed</span>}{t.folder.declined && <span className="ib-pill">Declined</span>}{t.hint && <em className={t.folder.needs ? 'hot' : ''}>{t.hint}</em>}</span>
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
                <Composer thread={cur.id} name={cur.name.split(' ')[0]} draft={cur.draft} canSend={editor} snippet={SNIPPETS} />
              </article>
              <aside className="ib-rail" aria-label="Where this stands">
                <h4>Where this stands</h4>
                <ol className="ib-steps">{cur.steps.map(s => <li key={s.label} className={s.done ? 'done' : s.next ? 'next' : ''}><i aria-hidden="true" /><span>{s.label}{s.when && <small>{s.when}</small>}{s.next && <small>next</small>}</span></li>)}</ol>
                <Rail thread={cur.id} canEdit={editor} status={cur.inv.status} assigned={cur.assigned} team={names} archived={cur.archived} />
              </aside>
            </>) : <p className="td-none" style={{ gridColumn: 'span 2', padding: 16 }}>Pick a conversation.</p>}
        </div>
      </div>
    </Shell>);
}
