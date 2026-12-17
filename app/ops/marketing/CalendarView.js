import Shell, { opsUser } from '../Shell';
import { isStaff, canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { emailList } from '@/lib/ops/emailkit';
import { readPlain } from '@/lib/ops/store';
import { toCampaign } from '@/lib/ops/adscalendar';
import { emailGroups, monthOf, notBuiltBy, isRunning, shortDay } from '@/lib/ops/marketing';
import MonthCalendar from './MonthCalendar';
import '../ads/ads.css';
import './marketing.css';

export const dynamic = 'force-dynamic';

// Marketing › Marketing Calendar: the one marketing calendar (Dec 17 2026: it replaced Email Promotions' Email calendar). The ads strip,
// three small counts of what needs doing, then the month (MonthCalendar, in the browser): emails, program sessions, launch dates and ads.
export default async function CalendarView({ searchParams }) {
  const user = await opsUser(isStaff);
  const sp = (await searchParams) || {}, today = todayET(), ads = canAds(user);
  const month = monthOf(sp.m, today);
  const [kit, sched] = await Promise.all([emailList().catch(() => null), ads ? readPlain('Ads Schedule', { light: true }).catch(() => null) : null]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const groups = kit ? emailGroups(kit.emails, today) : null;
  const late = ads ? notBuiltBy(campaigns, today, 40) : [];
  const running = campaigns.filter(isRunning);
  const nextDraft = groups?.dated.find(x => x.planned >= today) || groups?.dated[0];

  return (
    <Shell user={user} current="marketing" eyebrow="Marketing" title="Marketing Calendar"
      desc="Every email, program session, launch date and ad on one calendar, coloured by programme. Drag a planned email to move it; scheduled ones ask first.">
      <MonthCalendar start={month === today.slice(0, 7) ? today : `${month}-01`}>
        <section className="mk-tiles compact" aria-label="Needs attention">
          {groups && <a className="mk-tile" href="/ops/emails?show=unscheduled"><b className={`n${groups.dated.length ? ' risk' : ''}`}>{groups.dated.length}</b>
            <span><b>{groups.dated.length === 1 ? 'email has a date but isn’t scheduled' : 'emails have a date but aren’t scheduled'}</b><small>{nextDraft ? `Next: ${shortDay(nextDraft.planned)}, ${nextDraft.subject}` : 'Open Email Promotions'}</small></span></a>}
          {ads && <a className="mk-tile" href="/ops/campaigns"><b className={`n${late.length ? ' risk' : ''}`}>{late.length}</b>
            <span><b>{late.length === 1 ? 'ad campaign starts within 40 days, not built yet' : 'ad campaigns start within 40 days, not built yet'}</b><small>{late[0] ? `First: ${late[0].campaign}, ${shortDay(late[0].starts)}` : 'Open Ad Campaigns'}</small></span></a>}
          {ads && <a className="mk-tile" href="/ops/campaigns?panel=live"><b className="n">{running.length}</b>
            <span><b>{running.length === 1 ? 'campaign running' : 'campaigns running'}</b><small>{running.slice(0, 4).map(c => c.campaign).join(', ') || 'None right now'}</small></span></a>}
        </section>
        {!kit && <p className="mk-alert">Couldn’t read Kit just now, so the counts above are missing. Try again in a minute.</p>}
      </MonthCalendar>
    </Shell>
  );
}
