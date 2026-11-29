import Shell, { opsUser } from '../Shell';
import { forecastFor, MONTH } from '@/lib/ops/forecast';
import { todayET } from '@/lib/events';
import { addMonths, monthName } from '@/lib/ops/forecastmath';
import Widen from '../ads/Widen';
import ImportPayments from './ImportPayments';
import FloorBasis from './FloorBasis';
import './forecast.css';

const usd = n => (n == null ? '—' : `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`);
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }) : 'unknown');
const KIND = { live: 'Live', daily: 'Daily', manual: 'By hand', plan: 'Plan', history: 'Past years' };
const BAND = { on_track: 'good', watch: 'warn', short: 'bad', unknown: 'calm' };

// The bars: money on one axis. Revenue (so far and three projections) above, each cost line below; two lines mark the revenue the month needs.
function Chart({ f }) {
  const rev = f.revenue, p = rev.projections;
  const rows = [['So far', rev.net_so_far, 'rev'], ['Low', p.low.net, 'rev'], ['Expected', p.base.net, 'rev'], ...(p.high.net == null ? [] : [['Plan', p.high.net, 'rev']]),
    ...f.costs.lines.filter(l => l.counted && l.forecast > 0).map(l => [l.label, l.forecast, 'cost'])];
  const max = Math.max(1, f.break_even.full, ...rows.map(r => r[1])), W = 720, L = 190, R = 16, rh = 28, H = rows.length * rh + 40, x = v => L + ((W - L - R) * v) / max;
  return (
    <figure className="fc-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Revenue so far and projected, and each cost, for ${monthName(f.month)}. Revenue needed to cover running costs ${usd(f.break_even.operating)}; to cover everything ${usd(f.break_even.full)}.`}>
        {rows.map(([name, v, kind], i) => (
          <g key={name}>
            <text x={L - 8} y={20 + i * rh + 12} textAnchor="end" className="fc-lab">{name}</text>
            <rect x={L} y={20 + i * rh} width={Math.max(2, x(v) - L)} height={18} rx="3" className={kind === 'rev' ? 'fc-rev' : 'fc-cost'}><title>{`${name}: ${usd(v)}`}</title></rect>
            <text x={Math.min(x(v) + 6, W - 60)} y={20 + i * rh + 13} className="fc-val">{usd(v)}</text>
          </g>))}
        <line x1={x(f.break_even.operating)} x2={x(f.break_even.operating)} y1={8} y2={H - 14} className="fc-line fc-op"><title>{`Needed to cover running costs: ${usd(f.break_even.operating)}`}</title></line>
        <line x1={x(f.break_even.full)} x2={x(f.break_even.full)} y1={8} y2={H - 14} className="fc-line fc-full"><title>{`Needed to cover everything: ${usd(f.break_even.full)}`}</title></line>
      </svg>
      <figcaption className="fc-legend"><span className="fc-sw fc-rev" /> Revenue <span className="fc-sw fc-cost" /> Costs <span className="fc-sw fc-op" /> Needed to cover running costs <span className="fc-sw fc-full" /> Needed to cover everything</figcaption>
    </figure>);
}


// The floor: what the month needs, what subscriptions and launches cover, and what is left for the ads. Information only: it never changes a rule.
const SRC = { real_sales: 'real sales', meta: 'Meta’s number', mixed: 'real sales where a campaign could be matched, Meta’s number for the rest', none: 'no ad sales yet' };
function Floor({ fl }) {
  if (!fl) return <section className="bz-panel" id="floor" aria-label="The floor"><h2 className="ops-sub">The floor</h2><p className="fc-sub">The floor is worked out for the month that is running now, so there is none to show for this month.</p></section>;
  const sp = fl.spend_needed, p = fl.pace;
  return (
    <section className={`bz-panel fc-floor ${fl.status}`} id="floor" aria-label="The floor">
      <div className="fc-floor-head"><h2 className="ops-sub">The floor</h2><span className={`fc-chip fc-st-${fl.status}`}>{fl.label}</span></div>
      <p className="fc-head">{fl.headline}</p>
      <div className="fc-scroll"><table className="fc-table"><thead><tr><th>The month’s floor</th><th className="n">Amount</th><th>What it is</th></tr></thead><tbody>
        <tr><th scope="row">Needed ({fl.basis === 'bare' ? 'bare minimum' : 'target'})</th><td className="n">{usd(fl.needed.used)}</td><td>Revenue after refunds the month must bring in. Bare minimum {usd(fl.needed.bare)} (running costs); target {usd(fl.needed.target)} (everything, loan, tax and owner draw too).</td></tr>
        <tr><th scope="row">Covered by subscriptions (MRR)</th><td className="n">{usd(fl.mrr.amount)}</td><td>{fl.mrr.note}</td></tr>
        <tr><th scope="row">Covered by launches</th><td className="n">{usd(fl.launch.total)}</td><td>{fl.launch.lines.length ? `${usd(fl.launch.actual_so_far)} of email sales already in, plus ${usd(fl.launch.expected)} still expected (a launch whose ads haven’t begun counts at half its plan). Ad sales of a launch are counted under the ads.` : 'No launch is planned for this month in the Budget.'}</td></tr>
        <tr className="fc-total"><th scope="row">The ads must bring</th><td className="n">{fl.ads_must_bring == null ? '—' : usd(fl.ads_must_bring)}</td><td>{fl.ads_must_bring == null ? 'Can’t be worked out yet.' : `To cover the month, about ${usd(fl.ads_must_bring)} still has to come from ad performance.`}</td></tr>
        <tr><th scope="row">Brought so far</th><td className="n">{fl.brought_so_far == null ? '—' : usd(fl.brought_so_far)}</td><td>Ad revenue this month so far, from {SRC[fl.source] || 'Meta’s number'}. One campaign never uses both.</td></tr>
        {p && <tr><th scope="row">Pace</th><td className="n">{usd(p.projected_by_month_end)}</td><td>{p.verdict} The ads brought about {usd(p.daily_rate)} a day over the last 7 days{p.daily_needed != null ? `; about ${usd(p.daily_needed)} a day is needed for the ${p.days_left} day${p.days_left === 1 ? '' : 's'} left` : ''}.</td></tr>}
        {sp && <tr><th scope="row">Spend needed at today’s return</th><td className="n">{sp.closes === false ? '—' : usd(sp.amount)}</td><td>{sp.message}{sp.return_used != null ? ` Return used: ${sp.return_used}× (${fl.return_source || 'last 7 days'}).` : ''}</td></tr>}
      </tbody></table></div>
      <FloorBasis basis={fl.basis} />
      <ul className="fc-caveats">{fl.caveats.map(c => <li key={c}>{c}</li>)}{(fl.notes || []).map(c => <li key={c}>{c}</li>)}</ul>
    </section>);
}

// Business › Forecast (directors): does this month cover its costs? Read only; totals only.
export default async function ForecastView({ searchParams }) {
  const user = await opsUser(u => !!u?.director);
  const sp = await searchParams, now = todayET().slice(0, 7), next = addMonths(now, 1), month = MONTH.test(sp?.m || '') && [now, next].includes(sp.m) ? sp.m : now;
  let f = null; try { f = await forecastFor(month, { fresh: sp?.fresh === '1' }); } catch { /* shown below */ }
  const shell = body => <Shell user={user} current="business" eyebrow="Business · directors" title="Forecast" desc="Does the month cover its costs? What is coming in against what is going out, and what that means for the ads. Projections, not promises.">{body}</Shell>;
  const switcher = <nav className="fc-switch" aria-label="Month">{[[now, 'This month'], [next, 'Next month']].map(([m, l]) => <a key={m} href={`/ops/business?view=forecast${m === now ? '' : `&m=${m}`}`} className={m === month ? 'on' : ''} aria-current={m === month ? 'page' : undefined}>{l}</a>)}</nav>;
  if (!f?.ok) return shell(<>{switcher}<p className="ops-empty" role="alert">{f?.error || 'The forecast couldn’t be worked out just now. Try again in a few minutes.'}</p></>);
  const p = f.revenue.projections, B = f.break_even;
  return shell(<>
    {switcher}
    <section className={`fc-band ${BAND[f.status.band]}`} aria-label="Where the month stands">
      <h2><span className="fc-dot" aria-hidden="true" /> {f.status.label}</h2>
      <p className="fc-head">{f.headline}</p>
      <p className="fc-sub">{f.status.reason}</p>
      {f.days_left > 0 && B.per_day_full != null && <p className="fc-sub">{f.days_left} day{f.days_left === 1 ? '' : 's'} left: about {usd(B.per_day_operating)} a day covers the running costs, {usd(B.per_day_full)} a day covers everything.</p>}
    </section>
    <Floor fl={f.floor} />
    {f.warnings.length > 0 && <section className="fc-warn" aria-label="Things to know"><ul>{f.warnings.map(w => <li key={w}>{w}</li>)}</ul></section>}
    <section className="bz-panel" aria-label="Money in and out"><h2 className="ops-sub">{monthName(f.month)} in one picture</h2><Chart f={f} />
      <p className="fc-sub">Revenue here is sales minus refunds, so refunds are not counted again as a cost. Projections, not promises.</p></section>
    <section className="bz-panel" aria-label="Revenue"><h2 className="ops-sub">What is coming in</h2>
      <div className="fc-scroll"><table className="fc-table"><thead><tr><th>Revenue</th><th className="n">Amount</th><th>How it is worked out</th></tr></thead><tbody>
        <tr><th scope="row">Sales so far</th><td className="n">{usd(f.revenue.gross_so_far)}</td><td>Gross; {usd(f.revenue.refunds_so_far)} refunded, so {usd(f.revenue.net_so_far)} net.</td></tr>
        <tr><th scope="row">Low projection</th><td className="n">{usd(p.low.net)}</td><td>{p.low.how}</td></tr>
        <tr><th scope="row">Expected (base)</th><td className="n">{usd(p.base.net)}</td><td>{p.base.how} {f.revenue.seasonal ? f.revenue.seasonal.note : ''}</td></tr>
        <tr><th scope="row">The plan (high)</th><td className="n">{usd(p.high.net)}</td><td>{p.high.how}</td></tr>
        <tr><th scope="row">Needed: running costs</th><td className="n">{usd(B.operating)}</td><td>Gap to expected: {usd(f.gap.base.operating)} {f.gap.base.operating > 0 ? 'short' : 'ahead'}.</td></tr>
        <tr><th scope="row">Needed: everything</th><td className="n">{usd(B.full)}</td><td>Gap to expected: {usd(f.gap.base.full)} {f.gap.base.full > 0 ? 'short' : 'ahead'}. Low: {usd(f.gap.low.full)}; plan: {usd(f.gap.high?.full ?? null)}.</td></tr>
      </tbody></table></div>
      {f.revenue.launches.length > 0 && <p className="fc-sub">Planned launches: {f.revenue.launches.map(l => `${l.line} (plan ${usd(l.plan)}, ${l.started ? 'already running, so already in the sales' : `counted at ${usd(l.counted)}`})`).join('; ')}.</p>}
    </section>
    <section className="bz-panel" aria-label="Costs"><h2 className="ops-sub">What is going out</h2>
      <div className="fc-scroll"><table className="fc-table"><thead><tr><th>Cost</th><th className="n">Plan</th><th className="n">So far</th><th className="n">Forecast</th><th>Where it comes from</th></tr></thead><tbody>
        {f.costs.lines.map(l => <tr key={l.key} className={l.counted ? '' : 'fc-muted'}><th scope="row">{l.label}{l.group === 'below' && <span className="fc-chip"> below the line</span>}</th><td className="n">{usd(l.plan)}</td><td className="n">{usd(l.actual)}</td><td className="n">{usd(l.forecast)}</td>
          <td><span className="fc-chip">{KIND[l.freshness] || l.freshness}</span> {l.source}. {l.note}</td></tr>)}
        <tr className="fc-total"><th scope="row">Running costs</th><td /><td /><td className="n">{usd(f.costs.operating_forecast)}</td><td>Pay, teachers, software, rent, ads and card fees.</td></tr>
        <tr className="fc-total"><th scope="row">Everything</th><td /><td /><td className="n">{usd(f.costs.full_forecast)}</td><td>Adds loan, tax and owner payments.</td></tr>
      </tbody></table></div>
      <p className="fc-sub">Ads: {usd(f.ads.spent_so_far)} spent so far; {usd(f.ads.remaining_planned)} still planned{f.ads.monthly_ceiling ? ` (ceiling ${usd(f.ads.monthly_ceiling)})` : ''}. {f.ads.return_note}</p>
    </section>
    <section className="bz-panel" aria-label="Teachers and contractors"><h2 className="ops-sub">Teachers and contractors: what is paid, and when</h2>
      {f.contractors?.split?.length ? <><p className="fc-sub">{f.contractors.message}{f.contractors.used ? ' The forecast uses the per-session average as a floor for teacher fees, so a low plan doesn’t hide the real cost; hourly contractors are expected on the Payroll & Staff line and are not counted twice.' : ''}</p>
        <div className="fc-scroll"><table className="fc-table"><thead><tr><th>Paid in</th><th className="n">Total</th><th className="n">Per-session</th><th className="n">Hourly</th><th className="n">Payments</th></tr></thead><tbody>
          {f.contractors.split.map(m => <tr key={m.month}><th scope="row">{m.month}</th><td className="n">{usd(m.total)}</td><td className="n">{usd(m.fixed)}</td><td className="n">{usd(m.hourly)}</td><td className="n">{m.payments}</td></tr>)}</tbody></table></div></>
        : <p className="fc-sub">No payments report has been imported yet, so the plan and the payroll sums are all the forecast has for teacher fees.</p>}
      <p className="fc-sub"><b>Cash and accrual.</b> {f.cash_view.contractors.note} This month’s teaching costs {usd(f.cash_view.contractors.accrual_this_months_work)} (accrual); about {usd(f.cash_view.contractors.expected_from_last_months_work)} of last month’s work is paid out this month{f.cash_view.contractors.paid_so_far_this_month != null ? `, and ${usd(f.cash_view.contractors.paid_so_far_this_month)} has already been paid (${usd(f.cash_view.contractors.pending_this_month)} still processing)` : ''}.</p>
    </section>
    <ImportPayments />
    <section className="bz-panel" aria-label="Still to come"><h2 className="ops-sub">Still to come this month</h2>
      {f.still_to_come.length ? <ul className="fc-list">{f.still_to_come.map((s, i) => <li key={i}><span>{s.text}</span><b>{usd(s.amount)}</b></li>)}</ul> : <p className="ops-empty">Nothing else is expected.</p>}
      <h3 className="fc-h3">Regular software and subscriptions</h3>
      {f.recurring_tech.length ? <ul className="fc-list">{f.recurring_tech.map(v => <li key={v.vendor}><span>{v.vendor} <span className="fc-chip">{v.charged_this_month ? `charged ${day(v.charged_on)}` : 'not seen yet this month'}</span></span><b>{usd(v.usual_amount)}</b></li>)}</ul>
        : <p className="ops-empty">No vendor has shown up in at least two of the last three months yet.</p>}
    </section>
    <Widen />
    <section className="bz-panel" aria-label="Where the numbers come from"><h2 className="ops-sub">Where the numbers come from</h2>
      <ul className="fc-list">{f.freshness.map(s => <li key={s.name}><span><b>{s.name}</b> <span className={`fc-chip ${s.stale ? 'old' : ''}`}>{KIND[s.kind]}{s.as_of ? `, as of ${day(s.as_of)}` : ''}</span><br />{s.note}</span></li>)}</ul>
      <ul className="fc-caveats">{f.caveats.map(c => <li key={c}>{c}</li>)}</ul>
    </section>
  </>);
}
