import Shell, { opsUser } from '../Shell';
import { isStaff, canEditEmail } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { emailList } from '@/lib/ops/emailkit';
import { kitStatsFor } from '@/lib/kit';
import { emailGroups, emailRows, EMAIL_ORDERS, shortDay, pct } from '@/lib/ops/marketing';
import { colourOf } from '@/lib/ops/emailprograms';
import SkipEmail from './SkipEmail';
import './marketing.css';

export const dynamic = 'force-dynamic';

const etDay = iso => (iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'America/New_York' }) : '');
const etTime = iso => (iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).replace(':00', '').toLowerCase().replace(' ', '') + ' ET' : '');
const etWhen = iso => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).replace(',', '') + ' ET' : '');
const dayName = iso => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const num = n => Number(n || 0).toLocaleString('en-US');
const where = x => x.event_title || (x.program === 'Scaffolding' ? 'The Scaffolding' : '') || '—';
const Open = ({ x }) => (<>{x.plan_id && <><a href={`/ops/emails?view=compose-email&id=${x.plan_id}`}>Edit in Ops</a>{x.url && <br />}</>}{x.url && <a href={x.url} target="_blank" rel="noopener">Open in Kit ↗</a>}</>);

// An audience is often a long list of tags and segments: show the first, and a "+N more" button that opens the rest (no script needed)
function Audience({ text }) {
  const parts = String(text || '').split(/,\s+(?=[^,])/).map(t => t.trim()).filter(Boolean);
  if (parts.length < 2) return text || '—';
  return <details className="mk-aud"><summary>{parts[0]} <span className="more">+{parts.length - 1} more</span></summary><span className="rest">{parts.slice(1).join(', ')}</span></details>;
}

// One email as a table row: when, the email (and its program), where it stands, the audience, what it needs or how it did, and where to open it
function Row({ r, stats, today, canSkip }) {
  const { x, state } = r, st = stats[x.kit_id];
  const when = state === 'scheduled' ? etDay(x.when) : state === 'sent' ? shortDay(x.date) : x.planned ? dayName(x.planned) : 'No date yet';
  return (
    <tr>
      <td className="num">{when}{state === 'scheduled' && <span className="sub">{etTime(x.when)}</span>}{state === 'draft' && x.late && <span className="sub" style={{ color: 'var(--risk)' }}>date has passed</span>}</td>
      <th scope="row"><span className="mk-dot" style={{ background: colourOf(x.program)[0] }} aria-hidden="true" />{x.subject}<span className="sub">{where(x)}</span></th>
      <td><span className={`mk-pill${state === 'draft' ? ' risk' : state === 'scheduled' ? ' ok' : ''}`}>{state === 'draft' ? 'Not scheduled' : state === 'scheduled' ? 'Scheduled' : 'Sent'}</span></td>
      <td><Audience text={x.audience} /></td>
      <td>{state === 'sent' ? (st ? `${num(st.recipients)} sent · ${pct(st.opens / Math.max(1, st.recipients))} opened · ${pct(st.clicks / Math.max(1, st.recipients))} clicked` : '—')
        : state === 'draft' ? (x.needs ? <span className="mk-pill risk">{x.needs}</span> : x.planned ? <span className="mk-pill">Nothing noted</span> : (x.description || '—')) : ''}</td>
      <td className="end"><Open x={x} />{canSkip && state !== 'sent' && <><br /><SkipEmail id={x.kit_id} subject={x.subject} scheduled={state === 'scheduled'} when={state === 'scheduled' ? etWhen(x.when) : ''} /></>}</td>
    </tr>);
}
const Table = ({ rows, stats, today, canSkip }) => (
  <div className="mk-scroll"><table className="mk-t fit">
    <thead><tr><th scope="col" style={{ width: '10%' }}>When</th><th scope="col" style={{ width: '34%' }}>Email</th><th scope="col" style={{ width: '12%' }}>Where it stands</th><th scope="col" style={{ width: '15%' }}>Audience</th><th scope="col" style={{ width: '15%' }}>Needs · results</th><th scope="col" className="end" style={{ width: '14%' }}><span className="sr">Open</span></th></tr></thead>
    <tbody>{rows.map(r => <Row key={`${r.state}${r.x.kit_id}`} r={r} stats={stats} today={today} canSkip={canSkip} />)}</tbody></table></div>);

// Marketing › Email Promotions: every promotional email in Kit, in one list that can be put in five orders (?show=: by date from today,
// by program, not scheduled, scheduled, sent in the last 30 days; lib/ops/marketing.js emailRows), each with where to edit it. A draft's date and what it still needs come from the team's note on it in Kit (lib/ops/marketing.js);
// Kit's own totals give the sent ones' results. Scheduling stays in Kit. The launch builder and the older email tools open from the links.
const EMPTY = { date: 'Nothing is planned from today on.', unscheduled: 'Every email is scheduled.', scheduled: 'Nothing promotional is scheduled.', sent: 'No promotional email went out in the last 30 days.' };

export default async function EmailsView({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {}, today = todayET(), order = EMAIL_ORDERS.some(([k]) => k === sp.show) ? sp.show : 'date';
  const list = await emailList().catch(() => null);
  const g = list ? emailGroups(list.emails, today) : null;
  const sentIds = g ? g.sent.slice(0, 20).map(x => x.kit_id) : [];
  const { stats } = sentIds.length && ['sent', 'program'].includes(order) ? await kitStatsFor(sentIds, { maxMs: 15000 }).catch(() => ({ stats: {} })) : { stats: {} };
  const view = g ? emailRows(g, order, today) : null;
  const counts = g ? { unscheduled: g.dated.length + g.undated.length, scheduled: g.scheduled.length, sent: g.sent.length } : {};

  return (
    <Shell user={user} current="emails" eyebrow="Marketing" title="Email Promotions"
      desc="Every promotional email in Kit: what still needs scheduling, what’s set to go, and how the sent ones did. Scheduling happens in Kit; a draft’s planned date and what it still needs come from its note there.">
      <div className="mk">
        {!list && <p className="mk-alert">Couldn’t read Kit just now. Try again in a minute.</p>}
        {list?.error && <p className="mk-alert">{list.error}</p>}
        {g && <>
          <div className="mk-row">
            <nav className="mk-seg mk-orders" aria-label="Show the emails">
              {EMAIL_ORDERS.map(([k, label]) => <a key={k} href={k === 'date' ? '/ops/emails' : `/ops/emails?show=${k}`} aria-current={order === k ? 'page' : undefined}>{label}{counts[k] != null ? ` · ${counts[k]}` : ''}</a>)}
            </nav>
            {canEditEmail(user) && <a className="btn btn-primary" href="/ops/emails?view=compose-email">+ New email</a>}
          </div>
          {view.groups ? (view.groups.length ? view.groups.map(gr => (
            <section key={gr.name} className="mk" style={{ gap: 8 }} aria-label={gr.name}><h2 className="mk-h3">{gr.name}</h2><Table rows={gr.rows} stats={stats} today={today} canSkip={canEditEmail(user)} /></section>))
            : <p className="mk-note">No promotional emails.</p>)
            : view.rows.length ? <Table rows={view.rows} stats={stats} today={today} canSkip={canEditEmail(user)} /> : <p className="mk-note">{EMPTY[order]}</p>}
          {order !== 'sent' && order !== 'unscheduled' && g.reminders.length > 0 && <p className="mk-note">{g.reminders.length} one-hour session reminder{g.reminders.length === 1 ? ' is' : 's are'} scheduled too. They’re set up with each program: <a href="/ops/programs?view=reminders">Student reminders</a>.</p>}

          <p className="mk-note">
            Also here: <a href="/ops/emails?view=kit">Every email in Kit</a> · results across emails, the Practice Report and ads are in <a href="/ops/ads">Performance</a>
            {g.stale ? <> · <a href="/ops/emails?view=kit&show=tidy">{g.stale} old draft{g.stale === 1 ? '' : 's'} to put away</a></> : null}
          </p>
        </>}
      </div>
    </Shell>
  );
}
