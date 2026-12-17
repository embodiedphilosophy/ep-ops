import Shell, { opsUser } from '../Shell';
import { isStaff, canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { loadCalendar } from '@/lib/calendar';
import { emailList } from '@/lib/ops/emailkit';
import { readPlain } from '@/lib/ops/store';
import { toCampaign, kindKey } from '@/lib/ops/adscalendar';
import { emailGroups, programStarts, monthWeeks, monthOf, shiftMonth, monthName, monthStrip, notBuiltBy, isRunning, isPlanned, isBuilt, shortDay } from '@/lib/ops/marketing';
import Layers from './Layers';
import '../ads/ads.css';
import './marketing.css';

export const dynamic = 'force-dynamic';

// The strip's grid rows: the day numbers are row 1, then one row for each line of each lane
const stripRows = strip => { let row = 1; return strip.lanes.flatMap(l => Array.from({ length: l.lines }, (_, line) => ({ lane: l.name, line, row: ++row, bars: l.bars.filter(b => b.line === line) }))); };
const DOWS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const Ext = ({ href, className, children }) => (/^https?:/.test(href) ? <a className={className} href={href} target="_blank" rel="noopener">{children}</a> : <a className={className} href={href}>{children}</a>);

// Marketing › Marketing Calendar: one month of what starts (courses and events), what goes out (emails scheduled, sent, or written but
// not scheduled) and the ads (running across the month; a new campaign on its first day). Every item opens where it is worked on.
export default async function CalendarView({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {}, today = todayET(), ads = canAds(user);
  const month = monthOf(sp.m, today), weeks = monthWeeks(month), from = weeks[0][0].date, to = weeks.at(-1)[6].date;
  const [events, kit, sched] = await Promise.all([
    loadCalendar().catch(() => null),
    emailList().catch(() => null),
    readPlain('Ads Schedule', { light: true }).catch(() => null),
  ]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const groups = kit ? emailGroups(kit.emails, today) : null;

  // One list of chips per day
  const byDay = {};
  const put = (d, chip) => { if (d >= from && d <= to) (byDay[d] ||= []).push(chip); };
  for (const p of programStarts(events || [], from, to)) put(p.date, { kind: 'start', text: p.series ? `${p.title} begins` : p.title, href: `/ops/programs/${encodeURIComponent(p.id)}` });
  if (kit) {
    const open = kit.emails.filter(x => !x.archived && x.kind !== 'reminder' && !x.mm && x.state !== 'draft');
    for (const x of open) put(x.date, { kind: x.state === 'sent' ? 'sent' : 'sched', text: `${x.state === 'sent' ? 'Sent' : '✓'} ${x.subject}`, href: x.plan_id ? `/ops/emails?view=compose-email&id=${x.plan_id}` : x.url });
    for (const x of groups.dated) put(x.planned, { kind: 'draft', text: `Not scheduled: ${x.subject}`, href: x.plan_id ? `/ops/emails?view=compose-email&id=${x.plan_id}` : x.url });
  }
  if (ads) for (const c of campaigns.filter(c => c.starts && isPlanned(c))) put(c.starts, { kind: !isBuilt(c) && c.starts >= today ? 'adlate' : 'ad', text: `◆ ${c.campaign} starts${isBuilt(c) ? '' : ' · not built'}`, href: `/ops/campaigns?view=calendar#r${c.row}` });

  const strip = ads ? monthStrip(campaigns, month) : null;
  const late = ads ? notBuiltBy(campaigns, today, 40) : [];
  const running = campaigns.filter(isRunning);
  const nextDraft = groups?.dated.find(x => x.planned >= today) || groups?.dated[0];
  const qs = m => (m === today.slice(0, 7) ? '/ops/marketing' : `/ops/marketing?m=${m}`);

  return (
    <Shell user={user} current="marketing" eyebrow="Marketing" title="Marketing Calendar"
      desc="Everything that starts, goes out or needs starting, on one page. Dashed means it still needs doing.">
      <div className="mk" data-hide="">
        <section className="mk-tiles" aria-label="Needs attention">
          {groups && <a className="mk-tile" href="/ops/emails?show=unscheduled"><b className={`n${groups.dated.length ? ' risk' : ''}`}>{groups.dated.length}</b>
            <span><b>{groups.dated.length === 1 ? 'email has a date but isn’t scheduled' : 'emails have a date but aren’t scheduled'}</b><small>{nextDraft ? `Next: ${shortDay(nextDraft.planned)}, ${nextDraft.subject}` : 'Open Email Promotions'}</small></span></a>}
          {ads && <a className="mk-tile" href="/ops/campaigns"><b className={`n${late.length ? ' risk' : ''}`}>{late.length}</b>
            <span><b>{late.length === 1 ? 'ad campaign starts within 40 days, not built yet' : 'ad campaigns start within 40 days, not built yet'}</b><small>{late[0] ? `First: ${late[0].campaign}, ${shortDay(late[0].starts)}` : 'Open Ad Campaigns'}</small></span></a>}
          {ads && <a className="mk-tile" href="/ops/campaigns?view=live"><b className="n">{running.length}</b>
            <span><b>{running.length === 1 ? 'campaign running' : 'campaigns running'}</b><small>{running.slice(0, 4).map(c => c.campaign).join(', ') || 'None right now'}</small></span></a>}
        </section>
        {!kit && <p className="mk-alert">Couldn’t read Kit just now, so emails are missing from the month. Try again in a minute.</p>}
        {!events && <p className="mk-alert">Couldn’t read the calendar sheet just now, so course starts are missing.</p>}

        <div className="mk-row">
          <nav className="mk-links" aria-label="Month">
            <a className="btn btn-ghost" href={qs(shiftMonth(month, -1))} aria-label="Previous month">‹</a>
            <b style={{ font: '600 22px var(--serif)', alignSelf: 'center', padding: '0 6px' }}>{monthName(month)}</b>
            <a className="btn btn-ghost" href={qs(shiftMonth(month, 1))} aria-label="Next month">›</a>
            {month !== today.slice(0, 7) && <a className="btn btn-ghost" href="/ops/marketing">This month</a>}
          </nav>
          <Layers showAds={ads} />
        </div>

        {strip && strip.lanes.length > 0 && (
          <section className="mk-strip" aria-label="Ads this month">
            <div className="mk-row" style={{ marginBottom: 10 }}>
              <h2 className="mk-h3">Ads this month</h2>
              <span className="mk-key"><span><i className="run" />running</span><span><i />planned</span><span><i className="prop" />dates not fixed</span><a href="/ops/campaigns">All campaigns →</a></span>
            </div>
            <div className="grid" style={{ '--days': strip.days }}>
              {[1, 5, 10, 15, 20, 25, 30].filter(d => d <= strip.days).map(d => <span key={d} className="dn" style={{ gridRow: 1, gridColumn: d + 1 }}>{d}</span>)}
              {stripRows(strip).flatMap(({ lane, line, row, bars }) => [
                <span key={`${lane}-${line}`} className="ln" style={{ gridRow: row }}>{line === 0 ? lane : ''}</span>,
                ...bars.map(b => (
                  <a key={b.row} className={`mk-bar k-${kindKey(b.kind)}${b.running ? ' run' : ''}${b.proposed ? ' prop' : ''}`} style={{ gridRow: row, gridColumn: `${b.a + 1} / ${b.b + 2}` }}
                    href={`/ops/campaigns?view=calendar#r${b.row}`} title={`${b.campaign} · ${b.starts || 'running'} to ${b.ends || 'evergreen'}`}>
                    {b.campaign}{b.more ? ' →' : ''}
                  </a>)),
              ])}
            </div>
          </section>)}

        <section className="mk-month" aria-label={monthName(month)}>
          <div className="dows">{DOWS.map(d => <span key={d}>{d}</span>)}</div>
          {weeks.map(w => (
            <div className="wk" key={w[0].date}>
              {w.map(d => (
                <div key={d.date} className={`day${d.inMonth ? '' : ' out'}${d.date === today ? ' today' : ''}`}>
                  <span className="dnum">{Number(d.date.slice(8))}{d.date === today ? ' · today' : ''}</span>
                  {(byDay[d.date] || []).map((c, i) => <Ext key={i} className={`mk-chip ${c.kind}`} href={c.href}>{c.text}</Ext>)}
                </div>))}
            </div>))}
        </section>
        <p className="mk-note">Each item opens where it’s worked on: an email in Email Promotions or Kit, a course in Program Design{ads ? ', an ad in Ad Campaigns' : ''}. Meditation Mondays and the one-hour session reminders aren’t shown here; they’re in Program Design. {groups && groups.reminders.length > 0 ? `${plural(groups.reminders.length, 'session reminder is', 'session reminders are')} scheduled.` : ''}</p>
      </div>
    </Shell>
  );
}
