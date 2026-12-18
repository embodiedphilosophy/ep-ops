import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { readPlain } from '@/lib/ops/store';
import { toCampaign } from '@/lib/ops/adscalendar';
import { funnelOf } from '@/lib/ops/marketing';
import '../ads/ads.css';
import './marketing.css';

export const dynamic = 'force-dynamic';

const STRATEGY = 'https://claude.ai/artifact/2AJQub7xF3LUjiJdKKRxYp';   // the strategy doc: EP Meta ads strategy and schedule, Dec 2026 to May 2027
const BY = { ops: 'Ops', make: 'Make’s Ad Agent', nobody: 'nobody (people press the buttons)' };
const money = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);

// Ad Campaigns › How the ads work (Dec 18 2026, was folded at the foot of the check): the funnel, how every campaign is judged each morning,
// and what past ads tell us. Reads only what the check page read before.
export default async function AdsHow() {
  const user = await opsUser(canAds);
  const today = todayET();
  const [sched, history, live] = await Promise.all([
    readPlain('Ads Schedule', { light: true }).catch(() => null),
    import('@/lib/ops/adshistory').then(m => m.historyView()).catch(() => null),
    import('@/lib/ops/adslive').then(m => m.liveView({ win: 7 })).catch(() => null),
  ]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const working = history?.working || [], totals = history?.totals?.purchase;
  const pausing = live?.rules, by = live?.rules_by || 'make';
  return (
    <Shell user={user} current="campaigns" eyebrow="Ad Campaigns" title="How the ads work"
      desc="Who sees which ad, how every campaign is judged each morning, and what past ads have taught us.">
      <div className="mk">
        <section className="mk-funnel" aria-labelledby="mk-funnel-h">
          <div className="mk-row"><h2 className="mk-h" id="mk-funnel-h">The funnel</h2><a href={STRATEGY} target="_blank" rel="noopener">The whole strategy ↗</a></div>
          <p className="mk-note">Each person sees an ad for the next step up from where they already are with EP, never for something they already have. Only the cheap ways in are shown to new people.</p>
          <ol className="steps">
            {funnelOf(campaigns, today).map((r, i) => (
              <li key={r.n} className={`rung r${r.n}`}>
                <div className="band" style={{ '--w': `${100 - i * 18}%` }}><b>{r.temp}</b><span>{r.who}</span></div>
                <div className="what"><span className="mk-eyebrow">{r.n}. {r.name}{r.share ? ` · about ${r.share}% of ad spend` : ' · mostly email'}</span><b>{r.offer}</b><span>Goal: {r.goal}</span></div>
              </li>))}
          </ol>
          <ul className="mk-funnel-rules">
            <li>Members are left out of every warm and site-visitor campaign: they visit the site all the time.</li>
            <li>When only warm people should see an ad, the campaign is set up by hand. Advantage+ treats audiences as suggestions and goes wider.</li>
            <li>The other 10% of spend goes to retargeting and tests. Warm audiences are small, so their budgets stay modest and their pictures are changed once people have seen them about three times.</li>
          </ul>
        </section>
        {pausing && <section className="mk-judge" aria-label="How every campaign is judged">
          <div><span className="mk-eyebrow">Each morning</span><p>Judged on the last three whole days, once an ad set has spent {money(pausing.min_spend_cents)}. Done by {BY[by] || by}.</p></div>
          <div><b>{pausing.raise_at}× or more</b><p>Budget up {pausing.pct}%, at most every 48 hours, up to {money(pausing.ceiling_cents)} a day.</p></div>
          <div><b>under {pausing.pause_below}×</b><p>The ad set is paused ({money(pausing.no_sale_cents)} with no sale).</p></div>
          <div><b>In between</b><p>Left as it is.</p></div>
        </section>}
        {working.length > 0 && <section className="mk-lessons" aria-labelledby="mk-lessons">
          <div className="mk-row"><h2 className="mk-h" id="mk-lessons">What past ads tell us</h2><a href="/ops/campaigns?view=works">Every lesson, picture and audience →</a></div>
          {totals?.spend_cents > 0 && <p className="mk-note">{history.period ? `${history.period}: ` : ''}{money(totals.spend_cents)} on sales ads, {totals.ret != null ? `${totals.ret.toFixed(2)}× back` : 'return not known'}. The aim is 1.5×. Patterns, not proof.</p>}
          <ul>{working.slice(0, 3).map(f => <li key={f.key}>{f.text}</li>)}</ul>
        </section>}
      </div>
    </Shell>
  );
}
