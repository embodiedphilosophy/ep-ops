import Shell, { opsUser } from '../Shell';
import { isStaff, canEditEmail } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { emailList } from '@/lib/ops/emailkit';
import { kitStatsFor } from '@/lib/kit';
import { emailGroups, shortDay, pct } from '@/lib/ops/marketing';
import './marketing.css';

export const dynamic = 'force-dynamic';

const SHOW = { unscheduled: 'Not scheduled yet', scheduled: 'Scheduled', sent: 'Sent · last 30 days' };
const etWhen = iso => (iso ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }).replace(',', '') + ' ET' : '');
const dayName = iso => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const num = n => Number(n || 0).toLocaleString('en-US');
const where = x => x.event_title || (x.program === 'Scaffolding' ? 'The Scaffolding' : '') || '—';
const Open = ({ x }) => (<>{x.plan_id && <><a href={`/ops/emails?view=compose-email&id=${x.plan_id}`}>Edit in Ops</a>{x.url && <br />}</>}{x.url && <a href={x.url} target="_blank" rel="noopener">Open in Kit ↗</a>}</>);

// Marketing › Email Promotions: every promotional email in Kit, in three groups (not scheduled yet, scheduled, sent in the last 30
// days), each with where to edit it. A draft's date and what it still needs come from the team's note on it in Kit (lib/ops/marketing.js);
// Kit's own totals give the sent ones' results. Scheduling stays in Kit. The launch builder and the older email tools open from the links.
export default async function EmailsView({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {}, show = SHOW[sp.show] ? sp.show : '', today = todayET();
  const list = await emailList().catch(() => null);
  const g = list ? emailGroups(list.emails, today) : null;
  const sentIds = g ? g.sent.slice(0, 20).map(x => x.kit_id) : [];
  const { stats } = sentIds.length && (!show || show === 'sent') ? await kitStatsFor(sentIds, { maxMs: 15000 }).catch(() => ({ stats: {} })) : { stats: {} };
  const on = k => !show || show === k;
  const tile = (k, n, title, small, risk) => (
    <a className="mk-tile" href={show === k ? '/ops/emails' : `/ops/emails?show=${k}`} aria-current={show === k ? 'page' : undefined}>
      <b className={`n${risk && n ? ' risk' : ''}`}>{n}</b><span><b>{title}</b><small>{small}</small></span></a>);

  return (
    <Shell user={user} current="emails" eyebrow="Marketing" title="Email Promotions"
      desc="Every promotional email in Kit: what still needs scheduling, what’s set to go, and how the sent ones did. Scheduling happens in Kit."
      head={<div className="mk-links">
        {canEditEmail(user) && <a className="btn btn-primary" href="/ops/emails?view=compose-email">+ New email</a>}
        <a className="btn btn-ghost" href="/ops/emails?view=launches">Launches</a>
        <a className="btn btn-ghost" href="/ops/emails?view=email-calendar">Email calendar</a>
      </div>}>
      <div className="mk">
        {!list && <p className="mk-alert">Couldn’t read Kit just now. Try again in a minute.</p>}
        {list?.error && <p className="mk-alert">{list.error}</p>}
        {g && <>
          <section className="mk-tiles" aria-label="Filter">
            {tile('unscheduled', g.dated.length + g.undated.length, 'Not scheduled yet', `${g.dated.length} with a date · ${g.undated.length} without one`, true)}
            {tile('scheduled', g.scheduled.length, 'Scheduled', g.reminders.length ? `plus ${g.reminders.length} session reminder${g.reminders.length === 1 ? '' : 's'}` : 'promotions and The Scaffolding')}
            {tile('sent', g.sent.length, 'Sent · last 30 days', 'with Kit’s results')}
          </section>

          {on('unscheduled') && <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-un">
            <h2 className="mk-h" id="mk-un">Not scheduled yet</h2>
            <p className="mk-note">Written, but nothing sends until someone schedules it in Kit. The date and the “Needs” come from the note on each email in Kit. Sort out what’s in Needs first.</p>
            {g.dated.length === 0 ? <p className="mk-note">Nothing with a date is waiting.</p> : (
              <div className="mk-scroll"><table className="mk-t">
                <thead><tr><th scope="col" style={{ width: '12%' }}>Send on</th><th scope="col" style={{ width: '32%' }}>Email</th><th scope="col" style={{ width: '22%' }}>Audience</th><th scope="col" style={{ width: '20%' }}>Needs</th><th scope="col" style={{ width: '14%' }}><span className="sr">Open</span></th></tr></thead>
                <tbody>{g.dated.map(x => (
                  <tr key={x.kit_id}>
                    <td className="num">{dayName(x.planned)}{x.late && <span className="sub" style={{ color: 'var(--risk)' }}>date has passed</span>}</td>
                    <th scope="row">{x.subject}<span className="sub">{where(x)}</span></th>
                    <td>{x.audience}</td>
                    <td>{x.needs ? <span className="mk-pill risk">{x.needs}</span> : <span className="mk-pill">Nothing noted</span>}</td>
                    <td><Open x={x} /></td>
                  </tr>))}
                </tbody></table></div>)}
            {g.undated.length > 0 && <>
              <h3 className="mk-h3">No date yet · needs a decision</h3>
              <div className="mk-scroll"><table className="mk-t">
                <thead><tr><th scope="col" style={{ width: '38%' }}>Email</th><th scope="col" style={{ width: '22%' }}>Audience</th><th scope="col" style={{ width: '26%' }}>Its note in Kit</th><th scope="col" style={{ width: '14%' }}><span className="sr">Open</span></th></tr></thead>
                <tbody>{g.undated.map(x => (
                  <tr key={x.kit_id}><th scope="row">{x.subject}<span className="sub">{where(x)}</span></th><td>{x.audience}</td><td>{x.needs || x.description || '—'}</td><td><Open x={x} /></td></tr>))}
                </tbody></table></div>
            </>}
          </section>}

          {on('scheduled') && <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-sc">
            <h2 className="mk-h" id="mk-sc">Scheduled</h2>
            {g.scheduled.length === 0 ? <p className="mk-note">Nothing promotional is scheduled.</p> : (
              <div className="mk-scroll"><table className="mk-t">
                <thead><tr><th scope="col" style={{ width: '17%' }}>Sends</th><th scope="col" style={{ width: '35%' }}>Email</th><th scope="col" style={{ width: '34%' }}>Audience</th><th scope="col" style={{ width: '14%' }}><span className="sr">Open</span></th></tr></thead>
                <tbody>{g.scheduled.map(x => (
                  <tr key={x.kit_id}><td className="num">{etWhen(x.when)}</td><th scope="row">{x.subject}<span className="sub">{where(x)}</span></th><td>{x.audience}</td><td><Open x={x} /></td></tr>))}
                </tbody></table></div>)}
            {g.reminders.length > 0 && <p className="mk-note">{g.reminders.length} one-hour session reminder{g.reminders.length === 1 ? ' is' : 's are'} scheduled too. They’re set up with each program: <a href="/ops/programs?view=reminders">Student reminders</a>.</p>}
          </section>}

          {on('sent') && <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-se">
            <h2 className="mk-h" id="mk-se">Sent · last 30 days</h2>
            {g.sent.length === 0 ? <p className="mk-note">No promotional email went out in the last 30 days.</p> : (
              <div className="mk-scroll"><table className="mk-t">
                <thead><tr><th scope="col" style={{ width: '13%' }}>Sent</th><th scope="col" style={{ width: '43%' }}>Email</th><th scope="col" style={{ width: '15%' }}>Recipients</th><th scope="col" style={{ width: '14%' }}>Opened</th><th scope="col" style={{ width: '15%' }}>Clicked</th></tr></thead>
                <tbody>{g.sent.map(x => { const s = stats[x.kit_id]; return (
                  <tr key={x.kit_id}><td className="num">{shortDay(x.date)}</td><th scope="row"><a href={x.url} target="_blank" rel="noopener">{x.subject}</a><span className="sub">{where(x)}</span></th>
                    <td className="num">{s ? num(s.recipients) : '—'}</td><td className="num">{s ? pct(s.opens / Math.max(1, s.recipients)) : '—'}</td><td className="num">{s ? pct(s.clicks / Math.max(1, s.recipients)) : '—'}</td></tr>); })}
                </tbody></table></div>)}
            <p className="mk-note">Results across emails, the Practice Report and ads are in <a href="/ops/ads">Performance</a>.</p>
          </section>}

          <p className="mk-note">
            Also here: <a href="/ops/emails?view=emails">Promo emails by event</a> (what each upcoming event plans) · <a href="/ops/emails?view=kit">Every email in Kit</a>
            {g.stale ? <> · <a href="/ops/emails?view=kit&show=tidy">{g.stale} old draft{g.stale === 1 ? '' : 's'} to put away</a></> : null}
          </p>
        </>}
      </div>
    </Shell>
  );
}
