import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { readPlain } from '@/lib/ops/store';
import { toCampaign, kindKey } from '@/lib/ops/adscalendar';
import { shortDay } from '@/lib/ops/marketing';
import { adsCheck, SOON_DAYS } from '@/lib/ops/adsnext';
import '../social/social.css';
import '../ads/ads.css';
import './marketing.css';
import Proposals from '../ads/Proposals';
import { pendingProposals, recentAutoChanges } from '@/lib/ops/adsproposals';

export const dynamic = 'force-dynamic';

const money = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
const results = (kind, w) => (kind === 'lead' ? `${w.leads} lead${w.leads === 1 ? '' : 's'}` : kind === 'purchase' ? `${w.purchases} sale${w.purchases === 1 ? '' : 's'}` : '—');
const ret = m => (!m ? '—' : m.type === 'roas' ? `${m.value.toFixed(2)}×` : m.value == null ? '—' : `${money(Math.round(m.value))} a lead`);
const KIND = { pwyc: 'Pay what you can', wisdom: 'Wisdom School', pass: 'Meditation Pass', quiz: 'Practice Report quiz', resolution: 'Meditation Resolution', enrolment: 'Enrolment', retreat: 'Retreat', event: 'Event' };

// Marketing › Ad Campaigns › Check on the ads (reworked Dec 17 2026: Jake found it too complicated). It answers, in this order: do the ads
// need me? (one line and three numbers), what do I do next (a short list, most costly first, one button each: lib/ops/adsnext.js), how is
// each running campaign doing, and what starts in the next six weeks. Everything else is a page of its own in the Ad Campaigns menu
// (app/ops/marketing/AdsNav.js): the funnel, morning rules and past lessons are How the ads work (AdsHow.js).
export default async function AdsView(props) {
  const user = await opsUser(canAds);
  const today = todayET();
  const [proposals, changes] = await Promise.all([pendingProposals().catch(() => []), recentAutoChanges().catch(() => [])]);
  const [sched, windows, live, uploads] = await Promise.all([
    readPlain('Ads Schedule', { light: true }).catch(() => null),
    readPlain('Site PWYC Windows', { light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
    import('@/lib/ops/adslive').then(m => m.liveView({ win: 7 })).catch(() => null),
    import('@/lib/ops/adsuploads').then(m => m.peekUploads()).catch(() => []),
  ]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const check = adsCheck({ campaigns, live, windows, proposals: proposals.length, today, planOk: !!sched, fresh: uploads.filter(u => u.status === 'new') });

  const N = check.numbers;

  return (
    <Shell user={user} current="campaigns" eyebrow="Ad Campaigns" title="Check on the ads"
      desc="Whether the ads need you, and what to do next. Nothing reaches Meta until someone presses a button.">
      <div className="mk">
        <section className={`mk-check ${check.tone}`} aria-labelledby="mk-check-h">
          <div className="say">
            <span className="mk-eyebrow">Today, {shortDay(today)}</span>
            <h2 id="mk-check-h">{check.headline}</h2>
            <p>{check.sub}</p>
          </div>
          {live && check.running.length > 0 && <dl className="nums">
            {[['Spent', N.spend], ['Sales', N.sales], ['Leads', N.leads]].filter(([, x]) => x).map(([k, x]) => (
              <div key={k}><dt>{k}</dt><dd className={x.tone || ''}>{x.text}</dd><dd className="sub">{x.sub}</dd></div>))}
          </dl>}
        </section>

        <Proposals items={proposals} changes={changes} />

        {check.todo.length > 0 && <section aria-labelledby="mk-todo-h" className="mk" style={{ gap: 12 }}>
          <h2 className="mk-h" id="mk-todo-h">What to do next</h2>
          <ol className="mk-todo">{check.todo.map((t, i) => (
            <li key={t.key} className={t.tone}>
              <span className="n" aria-hidden="true">{i + 1}</span>
              <div><b>{t.title}</b><p>{t.why}</p></div>
              <div className="act"><a className={`btn ${i === 0 ? 'btn-primary' : 'btn-ghost'}`} href={t.href}>{t.button}</a>
                {t.alt && <a className="alt" href={t.alt.href}>{t.alt.text}</a>}</div>
            </li>))}
          </ol>
        </section>}
        {!sched && <p className="mk-alert">Couldn’t read the plan (the Ads Schedule tab) just now. Try again in a minute.</p>}

        <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-run">
          <div className="mk-row"><h2 className="mk-h" id="mk-run">Running now</h2><a href="/ops/campaigns?view=live">Pause or change one in Live in Meta →</a></div>
          {!live ? <p className="mk-note">Couldn’t read Meta just now.</p> : check.running.length === 0 ? <p className="mk-note">Nothing is running in Meta right now.</p> : (
            <div className="mk-scroll"><table className="mk-t">
              <thead><tr><th scope="col" style={{ width: '38%' }}>Campaign</th><th scope="col" style={{ width: '12%' }}>Spent, 7 days</th><th scope="col" style={{ width: '12%' }}>Results</th><th scope="col" style={{ width: '12%' }}>Return</th><th scope="col" style={{ width: '26%' }}>How it’s doing</th></tr></thead>
              <tbody>{check.running.map(c => (
                <tr key={c.id}><th scope="row"><a href="/ops/campaigns?view=live">{c.name}</a>{c.end && <span className="sub">to {shortDay(c.end)}</span>}</th>
                  <td className="num">{money(c.w.spend_cents)}</td><td className="num">{results(c.kind, c.w)}</td><td className="num">{ret(c.w.measure)}</td>
                  <td><span className={`mk-pill ${c.state.tone}`}>{c.state.word}</span><span className="sub">{c.state.text}</span></td></tr>))}
              </tbody></table></div>)}
          {check.quietlyRunning.length > 0 && <p className="mk-note">{check.quietlyRunning.join(', ')} {check.quietlyRunning.length === 1 ? 'is' : 'are'} running in Meta but still marked planned in <a href="/ops/campaigns?view=calendar">the plan</a>; that’s fine, mark {check.quietlyRunning.length === 1 ? 'it' : 'them'} running there when you next pass.</p>}
        </section>

        <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-next">
          <div className="mk-row"><h2 className="mk-h" id="mk-next">Coming up · next six weeks</h2><a href="/ops/campaigns?view=calendar">The whole plan and timeline →</a></div>
          {check.ahead.length === 0 ? <p className="mk-note">Nothing starts in the next six weeks. Add a campaign in <a href="/ops/campaigns?view=calendar">the plan</a>.</p> : (
            <ul className="mk-ahead">{check.ahead.map(c => (
              <li key={c.row} className={`k-${kindKey(c.kind)}`}>
                <span className="when">{shortDay(c.starts)}</span>
                <span className="what"><b>{c.campaign}</b><small>{[KIND[c.kind] && !c.campaign.startsWith(KIND[c.kind]) ? KIND[c.kind] : '', c.feeds ? `leads on to ${c.feeds}` : ''].filter(Boolean).join(' · ') || 'Campaign'}</small></span>
                {c.ready ? <span className="mk-pill ok">Ready</span> : <span className={`mk-pill ${c.in <= SOON_DAYS ? 'risk' : ''}`}>{c.left} thing{c.left === 1 ? '' : 's'} to do</span>}
              </li>))}
            </ul>)}
        </section>

      </div>

    </Shell>
  );
}
