import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { readPlain } from '@/lib/ops/store';
import { toCampaign, kindKey } from '@/lib/ops/adscalendar';
import { shortDay, funnelOf } from '@/lib/ops/marketing';
import { adsCheck, SOON_DAYS } from '@/lib/ops/adsnext';
import '../social/social.css';
import '../ads/ads.css';
import './marketing.css';
import Proposals from '../ads/Proposals';
import { pendingProposals, recentAutoChanges } from '@/lib/ops/adsproposals';

export const dynamic = 'force-dynamic';

const STRATEGY = 'https://claude.ai/artifact/2AJQub7xF3LUjiJdKKRxYp';   // the strategy doc: EP Meta ads strategy and schedule, Dec 2026 to May 2027
const PANELS = {
  live: { title: 'Live in Meta', desc: 'What is running in your Meta account, whether it is making money, and the buttons to pause or change it.', load: () => import('../ads/LiveView') },
  rules: { title: 'Rules & automation', desc: 'What changes by itself each morning, who does it, and the defaults every new campaign gets.', load: () => import('../ads/SettingsView') },
  works: { title: 'What works', desc: 'Read from the ads already run: patterns, not proof. Nothing here changes anything in Meta.', load: () => import('../ads/WorksView') },
};
const money = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
const results = (kind, w) => (kind === 'lead' ? `${w.leads} lead${w.leads === 1 ? '' : 's'}` : kind === 'purchase' ? `${w.purchases} sale${w.purchases === 1 ? '' : 's'}` : '—');
const ret = m => (!m ? '—' : m.type === 'roas' ? `${m.value.toFixed(2)}×` : m.value == null ? '—' : `${money(Math.round(m.value))} a lead`);
const KIND = { pwyc: 'Pay what you can', wisdom: 'Wisdom School', pass: 'Meditation Pass', quiz: 'Practice Report quiz', resolution: 'Meditation Resolution', enrolment: 'Enrolment', retreat: 'Retreat', event: 'Event' };
const BY = { ops: 'Ops', make: 'Make’s Ad Agent', nobody: 'nobody (people press the buttons)' };

// Marketing › Ad Campaigns (reworked Dec 17 2026: Jake found it too complicated). It answers, in this order: do the ads need me? (one line
// and three numbers), what do I do next (a short list, most costly first, one button each: lib/ops/adscheck.js), how is each running
// campaign doing, and what starts in the next six weeks. How the ads work (the funnel, the morning rules, past lessons) sits folded at the
// bottom. Rules & automation, What works and Live in Meta still open as side panels (?panel=rules|works|live&part=).
export default async function AdsView(props) {
  const user = await opsUser(canAds);
  const sp = (await props.searchParams) || {}, today = todayET();
  const [proposals, changes] = await Promise.all([pendingProposals().catch(() => []), recentAutoChanges().catch(() => [])]);
  const [sched, windows, history, live] = await Promise.all([
    readPlain('Ads Schedule', { light: true }).catch(() => null),
    readPlain('Site PWYC Windows', { light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
    import('@/lib/ops/adshistory').then(m => m.historyView()).catch(() => null),
    import('@/lib/ops/adslive').then(m => m.liveView({ win: 7 })).catch(() => null),
  ]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const check = adsCheck({ campaigns, live, windows, proposals: proposals.length, today, planOk: !!sched });
  const working = history?.working || [], totals = history?.totals?.purchase;
  const pausing = live?.rules, by = live?.rules_by || 'make';

  const P = PANELS[sp.panel || (sp.view === 'live' ? 'live' : '')];
  let panel = null;
  if (P) { const el = await (await P.load()).default(props); panel = el?.props?.children; }
  const N = check.numbers;

  return (
    <Shell user={user} current="campaigns" eyebrow="Marketing" title="Ad Campaigns"
      desc="Check whether the ads need you, then do the next thing. Nothing reaches Meta until someone presses a button."
      head={<div className="mk-links">
        <a className="btn btn-primary" href="/ops/campaigns?panel=live">Live in Meta</a>
        <a className="btn btn-ghost" href="/ops/campaigns?view=calendar">The plan</a>
      </div>}>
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
          <div className="mk-row"><h2 className="mk-h" id="mk-run">Running now</h2><a href="/ops/campaigns?panel=live">Pause or change one in Live in Meta →</a></div>
          {!live ? <p className="mk-note">Couldn’t read Meta just now.</p> : check.running.length === 0 ? <p className="mk-note">Nothing is running in Meta right now.</p> : (
            <div className="mk-scroll"><table className="mk-t">
              <thead><tr><th scope="col" style={{ width: '38%' }}>Campaign</th><th scope="col" style={{ width: '12%' }}>Spent, 7 days</th><th scope="col" style={{ width: '12%' }}>Results</th><th scope="col" style={{ width: '12%' }}>Return</th><th scope="col" style={{ width: '26%' }}>How it’s doing</th></tr></thead>
              <tbody>{check.running.map(c => (
                <tr key={c.id}><th scope="row"><a href="/ops/campaigns?panel=live">{c.name}</a>{c.end && <span className="sub">to {shortDay(c.end)}</span>}</th>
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

        <details className="mk-how">
          <summary>How the ads work: the funnel, the morning rules and what past ads taught us</summary>
          <div className="mk" style={{ gap: 22, paddingTop: 16 }}>
            <section className="mk-funnel" aria-labelledby="mk-funnel-h">
              <div className="mk-row"><h3 className="mk-h3" id="mk-funnel-h">The funnel</h3><a href={STRATEGY} target="_blank" rel="noopener">The whole strategy ↗</a></div>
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
              <div className="mk-row"><h3 className="mk-h3" id="mk-lessons">What past ads tell us</h3><a href="/ops/campaigns?panel=works">Every lesson, picture and audience →</a></div>
              {totals?.spend_cents > 0 && <p className="mk-note">{history.period ? `${history.period}: ` : ''}{money(totals.spend_cents)} on sales ads, {totals.ret != null ? `${totals.ret.toFixed(2)}× back` : 'return not known'}. The aim is 1.5×. Patterns, not proof.</p>}
              <ul>{working.slice(0, 3).map(f => <li key={f.key}>{f.text}</li>)}</ul>
            </section>}
          </div>
        </details>
        <p className="mk-note">Also here: <a href="/ops/campaigns?panel=rules">Rules &amp; automation</a> · <a href="/ops/campaigns?panel=works">What works</a> · <a href="/ops/campaigns?view=campaigns">Build by hand</a> · <a href="/ops/campaigns?view=build">Build dashboard</a> · <a href="/ops/campaigns?view=next">Ideas to try</a></p>
      </div>

      {P && <>
        <a className="mk-panel-back" href="/ops/campaigns" aria-label="Close the panel" />
        <aside className="mk-panel" aria-label={P.title}>
          <header><div><span className="mk-eyebrow">Ad Campaigns</span><h2>{P.title}</h2><p>{P.desc}</p></div><a className="x" href="/ops/campaigns" aria-label="Close">×</a></header>
          {panel}
        </aside>
      </>}
    </Shell>
  );
}
