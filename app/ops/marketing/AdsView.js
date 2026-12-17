import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { readPlain } from '@/lib/ops/store';
import { toCampaign, timeline, kindKey } from '@/lib/ops/adscalendar';
import { comingUp, needsFor, hintFor, isRunning, shortDay, addDays, funnelOf } from '@/lib/ops/marketing';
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
const BY = { ops: 'Ops', make: 'Make’s Ad Agent', nobody: 'nobody (people press the buttons)' };

// Marketing › Ad Campaigns: the four kinds of campaign, the timeline from this month to six months on, the lessons from past ads, the
// next campaigns with what each still needs, and what's running. Rules & automation (the old Ads › Settings) and What works open as side
// panels over this page (?panel=rules|works&part=), each showing the same parts it always had. Live in Meta opens the same way
// (?panel=live; its older address ?view=live lands here too).
export default async function AdsView(props) {
  const user = await opsUser(canAds);
  const sp = (await props.searchParams) || {}, today = todayET();
  const from = `${today.slice(0, 7)}-01`, to = addDays(`${addDays(from, 190).slice(0, 7)}-01`, -1);
  const [proposals, changes] = await Promise.all([pendingProposals().catch(() => []), recentAutoChanges().catch(() => [])]);
  const [sched, windows, history, live] = await Promise.all([
    readPlain('Ads Schedule', { light: true }).catch(() => null),
    readPlain('Site PWYC Windows', { light: true }).then(t => t.rows.map(r => r.values)).catch(() => []),
    import('@/lib/ops/adshistory').then(m => m.historyView()).catch(() => null),
    import('@/lib/ops/adslive').then(m => m.liveView({ win: 7 })).catch(() => null),
  ]);
  const campaigns = (sched?.rows || []).map(r => toCampaign(r.values, r.row)).filter(c => c.campaign);
  const t = sched ? timeline(sched.rows, from, to, today) : null;
  const next = comingUp(campaigns, today, 4);
  const working = history?.working || [];
  const totals = history?.totals?.purchase;
  const running = (live?.campaigns || []).filter(c => c.running);
  const pausing = live?.rules, by = live?.rules_by || 'make';
  const late = campaigns.filter(c => c.starts && c.starts < today && ['', 'planned'].includes(c.status) && (!c.ends || c.ends >= today));

  // A side panel: the Settings or What works group, its own page's content (and its row of parts), over this page
  const P = PANELS[sp.panel || (sp.view === 'live' ? 'live' : '')];
  let panel = null;
  if (P) { const el = await (await P.load()).default(props); panel = el?.props?.children; }

  return (
    <Shell user={user} current="campaigns" eyebrow="Marketing" title="Ad Campaigns"
      desc="What’s running, what’s coming, and what each campaign needs before it can start. Nothing reaches Meta until someone presses a button."
      head={<div className="mk-links">
        <a className="btn btn-primary" href="/ops/campaigns?panel=live">Live in Meta</a>
        <a className="btn btn-ghost" href="/ops/campaigns?panel=rules">Rules &amp; automation</a>
        <a className="btn btn-ghost" href="/ops/campaigns?panel=works">What works</a>
        <a className="btn btn-ghost" href="/ops/campaigns?view=build">Build dashboard</a>
      </div>}>
      <div className="mk">
        <section className="mk-funnel" aria-labelledby="mk-funnel-h">
          <div className="mk-row"><h2 className="mk-h" id="mk-funnel-h">The funnel</h2><a href={STRATEGY} target="_blank" rel="noopener">The whole strategy ↗</a></div>
          <p className="mk-note">Each person sees an ad for the next step up from where they already are with EP, never for something they already have. Only the cheap ways in are shown to new people.</p>
          <ol className="steps">
            {funnelOf(campaigns, today).map((r, i) => (
              <li key={r.n} className={`rung r${r.n}`}>
                <div className="band" style={{ '--w': `${100 - i * 18}%` }}><b>{r.temp}</b><span>{r.who}</span></div>
                <div className="what"><span className="mk-eyebrow">{r.n}. {r.name}{r.share ? ` · about ${r.share}% of ad spend` : ' · mostly email'}</span><b>{r.offer}</b><span>Goal: {r.goal}</span></div>
                <div className="now">{r.running.length ? <><b>Running</b> {r.running.map(c => c.campaign).join(', ')}</> : <><b>Running</b> nothing now</>}
                  {r.next && <span>Next: {r.next.campaign}, {shortDay(r.next.starts)}</span>}</div>
              </li>))}
          </ol>
          <ul className="mk-funnel-rules">
            <li>Members are left out of every warm and site-visitor campaign: they visit the site all the time.</li>
            <li>When only warm people should see an ad, the campaign is set up by hand. Advantage+ treats audiences as suggestions and goes wider.</li>
            <li>The other 10% of spend goes to retargeting and tests. Warm audiences are small, so their budgets stay modest and their pictures are changed once people have seen them about three times.</li>
          </ul>
        </section>

        <Proposals items={proposals} changes={changes} />
        {late.length > 0 && <p className="mk-alert">{late.map(c => c.campaign).join(', ')} {late.length === 1 ? 'was' : 'were'} planned to start by now and {late.length === 1 ? 'isn’t' : 'aren’t'} marked running. Start {late.length === 1 ? 'it' : 'them'} in Meta, or change the dates in <a href="/ops/campaigns?view=calendar">the plan</a>.</p>}

        {t && <section className="ops-ads-tl mk-tl" aria-label="Campaign timeline" style={{ margin: 0 }}>
          <div className="mk-row" style={{ marginBottom: 10 }}>
            <h2 className="mk-h">Timeline · {new Date(`${from}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })} to {new Date(`${to}T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' })}</h2>
            <span className="mk-key"><span><i className="run" />running</span><span><i />planned</span><span><i className="prop" />dates not fixed</span><a href="/ops/campaigns?view=calendar">The plan, row by row →</a></span>
          </div>
          <div className="scroll"><div className="grid">
            <div className="months">{t.months.map(m => <span key={m.start} style={{ left: `${m.left}%` }}>{m.name}</span>)}</div>
            {t.today != null && <i className="today" style={{ left: `${t.today}%` }} title="Today" />}
            {t.lanes.map(l => (
              <div key={l.name} className="lane" style={{ height: 24 + l.lines * 24 }}><b>{l.name}</b>
                {l.bars.map(b => <a key={b.row} className={`bar k-${kindKey(b.kind)}${b.proposed ? ' proposed' : ''}${isRunning(b) ? ' running' : ' planned'}${b.open ? ' open' : ''}`} style={{ left: `${b.left}%`, width: `${b.width}%`, top: 20 + b.line * 24 }}
                  href={`/ops/campaigns?view=calendar#r${b.row}`} title={`${b.campaign} · ${b.starts || 'running'} to ${b.ends || 'evergreen'}${b.feeds ? ` · leads on to ${b.feeds}` : ''}`}><span>{b.campaign}</span></a>)}
              </div>))}
          </div></div>
          <ul className="ops-ads-list">{t.lanes.flatMap(l => l.bars).sort((a, b) => (a.starts || '').localeCompare(b.starts || '')).map(b => (
            <li key={b.row} className={`ad-row k-${kindKey(b.kind)}`}><b>{b.campaign}</b><span>{b.starts ? shortDay(b.starts) : 'Running'} to {b.ends ? shortDay(b.ends) : 'evergreen'}{isRunning(b) ? ' · running' : ''}</span></li>))}
          </ul>
        </section>}
        {!sched && <p className="mk-alert">Couldn’t read the plan (the Ads Schedule tab) just now. Try again in a minute.</p>}

        {working.length > 0 && <section className="mk-lessons" aria-labelledby="mk-lessons">
          <div className="mk-row"><h2 className="mk-h" id="mk-lessons">What past ads tell us</h2><a href="/ops/campaigns?panel=works">Every lesson, picture and audience →</a></div>
          {totals?.spend_cents > 0 && <p className="mk-note">{history.period ? `${history.period}: ` : ''}{money(totals.spend_cents)} on sales ads, {totals.ret != null ? `${totals.ret.toFixed(2)}× back` : 'return not known'}. The aim is 1.5×. Patterns, not proof.</p>}
          <ul>{working.slice(0, 3).map(f => <li key={f.key}>{f.text}</li>)}</ul>
        </section>}

        <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-next">
          <h2 className="mk-h" id="mk-next">Coming up · what each one needs</h2>
          {next.length === 0 ? <p className="mk-note">No planned campaign starts after today. Add one in <a href="/ops/campaigns?view=calendar">the plan</a>.</p> : (
            <div className="mk-cards">{next.map(c => { const h = hintFor(c, working); return (
              <div key={c.row} className={`mk-card k-${kindKey(c.kind)}`}>
                <div className="when">{shortDay(c.starts)} · {c.kind === 'pwyc' ? 'Pay what you can' : c.kind === 'wisdom' ? 'Wisdom School' : c.kind === 'pass' ? 'Meditation Pass' : c.kind}</div>
                <h3>{c.campaign}</h3>
                <ul>{needsFor(c, windows).map(n => <li key={n.key} className={n.info ? 'info' : n.done ? 'done' : ''}>{n.text}</li>)}</ul>
                {h && <p className="hint"><b>Past ads say:</b> {h.text}</p>}
                <a className="btn btn-primary" href="/ops/campaigns?view=campaigns">Build it</a>
              </div>); })}
            </div>)}
          <p className="mk-note">Built campaigns can start themselves on their day: see Auto-start in <a href="/ops/campaigns?panel=rules&part=autostart">Rules &amp; automation</a>.</p>
        </section>

        <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-run">
          <div className="mk-row"><h2 className="mk-h" id="mk-run">Running now</h2><a href="/ops/campaigns?panel=live">Open Live in Meta to pause or change one →</a></div>
          {!live ? <p className="mk-note">Couldn’t read Meta just now.</p> : running.length === 0 ? <p className="mk-note">Nothing is running in Meta right now.</p> : (
            <div className="mk-scroll"><table className="mk-t">
              <thead><tr><th scope="col" style={{ width: '40%' }}>Campaign</th><th scope="col" style={{ width: '14%' }}>Spent, 7 days</th><th scope="col" style={{ width: '14%' }}>Results</th><th scope="col" style={{ width: '14%' }}>Return</th><th scope="col" style={{ width: '18%' }}>Needs</th></tr></thead>
              <tbody>{running.map(c => (
                <tr key={c.id}><th scope="row"><a href="/ops/campaigns?panel=live">{c.name}</a>{c.end && <span className="sub">to {shortDay(c.end)}</span>}</th>
                  <td className="num">{money(c.w.spend_cents)}</td><td className="num">{results(c.kind, c.w)}</td><td className="num">{ret(c.w.measure)}</td>
                  <td>{c.needs?.length ? <span className="mk-pill risk">{c.needs.length} thing{c.needs.length === 1 ? '' : 's'}</span> : <span className="mk-pill ok">Nothing</span>}</td></tr>))}
              </tbody></table></div>)}
        </section>

        {pausing && <section className="mk-judge" aria-label="How every campaign is judged">
          <div><span className="mk-eyebrow">Each morning</span><p>Judged on the last three whole days, once an ad set has spent {money(pausing.min_spend_cents)}. Done by {BY[by] || by}.</p></div>
          <div><b>{pausing.raise_at}× or more</b><p>Budget up {pausing.pct}%, at most every 48 hours, up to {money(pausing.ceiling_cents)} a day.</p></div>
          <div><b>under {pausing.pause_below}×</b><p>The ad set is paused ({money(pausing.no_sale_cents)} with no sale).</p></div>
          <div><b>In between</b><p>Left as it is.</p></div>
        </section>}
        <p className="mk-note">Also here: <a href="/ops/campaigns?view=calendar">The plan, row by row</a> · <a href="/ops/campaigns?view=campaigns">Build by hand</a> · <a href="/ops/campaigns?view=next">Ideas to try</a></p>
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
