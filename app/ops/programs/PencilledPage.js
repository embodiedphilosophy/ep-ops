import { pencilledRows, STEPS, leftFor } from '@/lib/ops/pencilled';
import { programHref } from '@/lib/ops/programindex';
import { canEditEvents } from '@/lib/ops/nav';
import Shell from '../Shell';
import PencilActions from './PencilActions';

// A program held as Pencilled, or one a teacher's yes has set up (P3a and P3b). Before the yes: dates held, nothing public, the invitation.
// After the yes: what Ops did by itself (with any step that failed or is waiting) and what is left for a person.
const day = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const WORD = { done: ['ok', 'Done by Ops'], skipped: ['ok', 'Not needed'], waiting: ['soon', 'Waiting'], failed: ['risk', 'Needs a look'] };

export default async function PencilledPage({ id, user }) {
  const p = (await pencilledRows({ fresh: true })).find(r => r.id === id);
  if (!p) return <Shell user={user} current="programs" title="We can’t find that program"><p className="ops-empty"><a href="/ops/programs">Back to everything EP runs</a></p></Shell>;
  const editor = canEditEvents(user), setUp = p.status === 'set_up', dropped = p.status === 'dropped';
  const left = setUp ? leftFor(p) : [];
  const inviteHref = `/ops/teachers?view=invitations&for=${encodeURIComponent(`pencil:${p.id}`)}`;
  return (
    <Shell user={user} current="programs" eyebrow={[p.parent, p.kind].filter(Boolean).join(' · ') || 'Program'} title={p.name}
      desc={`${day(p.start)} · ${p.count} session${p.count === 1 ? '' : 's'}${setUp ? '' : ' · held, not public'}`}
      head={<span className={`ops-status ${setUp ? 'ok' : dropped ? 'none' : 'soon'}`}>{setUp ? `Set up · ${left.length} thing${left.length === 1 ? '' : 's'} left` : dropped ? 'Let go' : 'Pencilled · waiting on the teacher’s yes'}</span>}>
      <p><a href="/ops/programs">← Everything EP runs</a></p>
      {!setUp && !dropped && (
        <div className="ops-note">
          <b>Dates are held; nothing is public.</b> There is no landing page, Kit tag, Circle space or email until a teacher says yes. Then Ops attaches them, makes the sessions with Zoom links,
          names the Kit tag, drafts the Circle space and the landing page, and sends onboarding.
          {editor && <> <a href={inviteHref}>Write the invitation →</a></>}
        </div>)}
      {setUp && (
        <div className="ops-note"><b>{p.teacher_name} said yes, so Ops set up the program.</b> What is done, and what is left, is below. <a href={programHref(`P-${p.series}`)}>Open the program →</a></div>)}
      <div className="ops-grid">
        <section className="ops-col">
          <h2>Setup</h2>
          <ul className="ops-hours-req" aria-label="Setup">
            <li><span><b>Dates held</b> <span className="sub">{day(p.start)} · {p.count} session{p.count === 1 ? '' : 's'}, {p.every}</span></span><span className="ops-status ok">Done</span></li>
            {STEPS.map(([k, label]) => {
              const l = p.log[k], w = l ? WORD[l.state] || ['none', l.state] : ['none', setUp ? 'Not run yet' : 'After the yes'];
              return <li key={k}><span><b>{label}</b>{l?.note && <span className="sub"> {l.note}</span>}</span><span className={`ops-status ${w[0]}`}>{w[1]}</span></li>;
            })}
            {setUp && left.filter(x => x.who === 'You').map(x => <li key={x.key}><span><b>{x.label}</b> <span className="sub">{x.note}</span></span><span className="ops-status risk">You</span></li>)}
          </ul>
          {editor && !dropped && <PencilActions id={p.id} canRetry={!!p.teacher_email} canDrop={!setUp} />}
        </section>
        <aside className="ops-col">
          <h2>Teacher</h2>
          {p.teacher_name ? <p><b>{p.teacher_name}</b><br /><span className="sub">{p.teacher_email} · said yes through Invitations</span></p> : <p className="ops-empty">No one has said yes yet.</p>}
          {editor && !setUp && !dropped && <p><a className="chip primary" href={inviteHref}>{p.teacher_name ? 'Open invitations' : 'Write to someone'}</a></p>}
          <p className="ops-meta">Every message goes from team@ and is tracked in Invitations.</p>
        </aside>
      </div>
    </Shell>);
}
