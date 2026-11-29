'use client';
import { useEffect, useState } from 'react';

// Business › Finance › After ad costs: the scoreboard for the goal (lib/ops/adsafter.js, /api/ops/after-ad-costs). Read only. It loads after the page, so a slow or broken sheet never holds Finance back,
// and each part that can't be read says why in plain words while the rest still shows.
const dollars = c => `${c < 0 ? '−' : ''}$${Math.round(Math.abs(c) / 100).toLocaleString('en-US')}`;
const dollars2 = c => `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const thousands = c => { const d = c / 100, a = Math.abs(d); return `${d < 0 ? '−' : ''}$${a >= 1000 ? `${+(a / 1000).toFixed(a >= 10000 ? 0 : 1)}k` : Math.round(a)}`; };
const tick = c => `${c < 0 ? '−' : ''}$${Math.abs(c) >= 100000 ? `${+(Math.abs(c) / 100000).toFixed(1)}k` : Math.round(Math.abs(c) / 100)}`;
const short = label => label.replace(/^(\w+) (\d{4})$/, (_, m, y) => `${m} ’${y.slice(2)}`);
const niceStep = n => { const p = 10 ** Math.floor(Math.log10(n || 1)), f = n / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p; };   // 1, 2, 2.5, 5 or 10 times a power of ten
const when = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function Chart({ months, aim }) {
  const W = 760, H = 270, L = 56, R = 8, T = 16, B = 34, vals = months.map(m => m.after_cents).filter(v => v != null);
  const hi = Math.max(aim.high_cents, ...vals), lo = Math.min(0, ...vals), step = niceStep((hi - lo) / 4), top = Math.ceil(hi / step) * step, bottom = lo < 0 ? -Math.ceil(-lo / step) * step : 0;
  const y = v => T + (H - T - B) * (1 - (v - bottom) / (top - bottom)), colW = (W - L - R) / months.length, bw = Math.min(30, colW * 0.62);
  const ticks = Array.from({ length: Math.round((top - bottom) / step) + 1 }, (_, i) => bottom + i * step);
  const say = months.map(m => `${m.label}${m.now ? ' so far' : ''}, ${m.after_cents == null ? 'not available' : dollars(m.after_cents)}`).join('; ');
  return (
    <figure className="ops-trend">
      <div className="legend"><span className="sw k-rev" /> Left after Meta ad costs <span className="sw k-aim" /> The aim: {dollars(aim.low_cents)} to {dollars(aim.high_cents)} a month (a hope, not a forecast)</div>
      <div className="aac-scroll" tabIndex={0} role="group" aria-label="The chart. On a small screen, scroll sideways to see every month.">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`What was left after Meta ad costs each month. ${say}. The shaded band is the aim of ${dollars(aim.low_cents)} to ${dollars(aim.high_cents)} a month.`}>
          <rect x={L} width={W - L - R} y={y(aim.high_cents)} height={y(aim.low_cents) - y(aim.high_cents)} className="aac-band" />
          <text x={W - R - 4} y={y(aim.high_cents) + 13} className="ax" textAnchor="end">The aim</text>
          {ticks.map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className="grid" /><text x={L - 8} y={y(t) + 4} className="ax" textAnchor="end">{tick(t)}</text></g>)}
          {months.map((m, i) => {
            const x = L + colW * i + colW / 2, v = m.after_cents;
            return (
              <g key={m.month}>
                {v == null ? <text x={x} y={y(0) - 6} className="ax" textAnchor="middle">—</text>
                  : <><rect x={x - bw / 2} width={bw} y={Math.min(y(0), y(v))} height={Math.max(1, Math.abs(y(v) - y(0)))} className={`aac-bar${v < 0 ? ' neg' : ''}`} />
                    <text x={x} y={(v < 0 ? y(v) + 12 : y(v) - 4)} className="aac-val" textAnchor="middle">{thousands(v)}</text></>}
                <text x={x} y={H - 10} className={`ax${m.now ? ' now' : ''}`} textAnchor="middle">{short(m.label)}</text>
              </g>
            );
          })}
          <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="base" />
        </svg>
      </div>
      <p className="ops-empty">A dash means that month has no Meta ad spend in the sheet, so it is left out rather than counted as $0. The newest month is this month so far.</p>
    </figure>
  );
}

const Bars = ({ data }) => (
  <div>
    <h3 className="aac-h3">{data.label}</h3>
    {data.rows.length === 0 ? <p className="ops-empty">No sales in these months.</p> : (
      <ul className="ops-bullets">{data.rows.map(p => (
        <li key={p.name}><span className="n">{p.name}</span>
          <span className="bar" title={`${p.name}: ${dollars(p.net_cents)}`}><span className="fill" style={{ width: `${p.share ?? 0}%` }} /></span>
          <span className="v">{dollars(p.net_cents)}<span className="sub"> {p.share == null ? '' : `${p.share}%`}</span></span></li>))}
      </ul>)}
  </div>
);

export default function AfterAdCosts() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [tries, setTries] = useState(0);
  useEffect(() => {
    let off = false;
    setErr(''); setD(null);
    fetch('/api/ops/after-ad-costs').then(async r => { const j = await r.json().catch(() => ({})); if (off) return; if (r.ok) setD(j); else setErr(j.error || 'Couldn’t work out the after-ad-costs numbers just now. Try again in a moment.'); })
      .catch(() => { if (!off) setErr('Couldn’t reach the dashboard just now. Check your connection and try again.'); });
    return () => { off = true; };
  }, [tries]);

  const head = <h2 className="ops-sub">After ad costs</h2>;
  if (err) return <section className="bz-panel aac" id="after-ad-costs">{head}<p className="ops-note" role="alert">{err}</p><button type="button" className="btn btn-ghost" onClick={() => setTries(tries + 1)}>Try again</button></section>;
  if (!d) return <section className="bz-panel aac" id="after-ad-costs" aria-busy="true">{head}<p className="ops-empty">Reading the sales and the ad spend…</p></section>;

  const { strip, ytd, months, sources, value_90: v90 } = d, cur = months[months.length - 1], good = cur.back_per_dollar != null && cur.back_per_dollar >= strip.return_line;
  const none = sources.money.ok ? '' : 'Money in couldn’t be read, so nothing after ad costs can be worked out until it can.';
  const people = c => (c.status === 'ok' ? String(c.n) : c.status === 'few' ? 'fewer than 5' : c.status === 'before' ? 'not in the ledger' : '—');
  return (
    <section className="bz-panel aac" id="after-ad-costs">
      {head}
      <p className="ops-empty">What is left of the sales once Meta ad costs are taken off, for the last 12 months and this month so far. Data as of {when(d.as_of)}.</p>
      {[['money', 'The sales'], ['spend', 'The Meta ad spend']].map(([k, name]) => !sources[k].ok && <p key={k} className="ops-note" role="status"><b>{name} couldn’t be read.</b> {sources[k].reason}</p>)}
      {none && <p className="ops-note" role="status">{none}</p>}
      {!sources.customers.ok && <p className="ops-note" role="status"><b>The customer figures couldn’t be read.</b> {sources.customers.reason} The sales and ad spend below don’t depend on it.</p>}
      {sources.customers.ok && sources.customers.empty && <p className="ops-note" role="status">The customer ledger hasn’t been read yet, so new customers will show once Ads › Customer value has read the sales.</p>}

      <h3 className="aac-h3">How the goal is going</h3>
      <ul className="ops-kpis aac-kpis">
        <li><span className="l">This month so far</span><span className="v">{strip.this_month.after_cents == null ? '—' : dollars(strip.this_month.after_cents)}</span><span className="d">{strip.this_month.after_cents == null ? `${strip.this_month.label}: not enough in the sheet yet` : `${strip.this_month.label}, after Meta ad costs`}</span></li>
        <li><span className="l">Last month</span><span className="v">{strip.last_month.after_cents == null ? '—' : dollars(strip.last_month.after_cents)}</span><span className="d">{strip.last_month.label}, after Meta ad costs</span></li>
        <li><span className="l">Monthly average</span><span className="v">{strip.average.after_cents == null ? '—' : dollars(strip.average.after_cents)}</span><span className="d">{strip.average.months ? `Over the ${strip.average.months} earlier month${strip.average.months === 1 ? '' : 's'} with ad spend recorded` : 'No earlier month has ad spend recorded'}</span></li>
        <li><span className="l">Back for every $1 of ad spend</span><span className="v">{cur.back_per_dollar == null ? '—' : dollars2(cur.back_per_dollar * 100)}</span>
          {cur.back_per_dollar != null && <span className={`d status ${good ? 'good' : 'critical'}`}><b aria-hidden="true">{good ? '▲' : '▼'}</b> {good ? 'At or above' : 'Below'} {dollars2(strip.return_line * 100)}</span>}
          <span className="d">{cur.back_per_dollar == null ? 'Needs this month’s ad spend. ' : ''}This month so far, all sales, not only ad sales. The aim is at least {dollars2(strip.return_line * 100)}.</span></li>
      </ul>
      <p className="ops-empty">Jake’s aim is to be back at {dollars(strip.aim.low_cents)} to {dollars(strip.aim.high_cents)} a month after ad costs, with at least {dollars2(strip.return_line * 100)} back for every $1 spent. That is something EP is aiming for: not a promise, and not a forecast. Nothing on this page predicts it.</p>

      <Chart months={months} aim={strip.aim} />

      <details className="ops-tableview"><summary>Show the numbers month by month</summary>
        <div className="ops-table-wrap">
          <table className="ops-table aac-table">
            <thead><tr><th scope="col">Month</th><th scope="col" className="r">Sales</th><th scope="col" className="r">Refunds</th><th scope="col" className="r">Payment fees</th><th scope="col" className="r">Net sales</th><th scope="col" className="r">Meta ad spend</th><th scope="col" className="r">After ad costs</th>
              <th scope="col" className="r">Back per $1 (all sales)</th><th scope="col" className="r">New customers</th><th scope="col" className="r">Cost per new customer</th><th scope="col" className="r">Average new customer after 90 days</th></tr></thead>
            <tbody>{months.map(m => (
              <tr key={m.month}><th scope="row">{m.label}{m.now ? ' (so far)' : ''}</th>
                {m.money ? <><td className="r">{dollars(m.money.gross_cents)}</td><td className="r">{m.money.refunds_cents ? dollars(-m.money.refunds_cents) : '—'}</td><td className="r">{m.money.fees_cents ? dollars(-m.money.fees_cents) : '—'}</td><td className="r">{dollars(m.money.net_cents)}</td></>
                  : <td className="r" colSpan={4}>{sources.money.ok ? 'not in the sheet' : 'couldn’t be read'}</td>}
                <td className="r">{m.spend_cents == null ? 'not recorded' : dollars(m.spend_cents)}</td><td className="r">{m.after_cents == null ? '—' : dollars(m.after_cents)}</td><td className="r">{m.back_per_dollar == null ? '—' : dollars2(m.back_per_dollar * 100)}</td>
                <td className="r">{people(m.new_customers)}</td><td className="r">{m.cost_per_new.status === 'ok' ? dollars2(m.cost_per_new.cents) : '—'}</td>
                <td className="r">{m.value_90.status === 'ok' ? dollars(m.value_90.avg_cents) : m.value_90.status === 'early' ? 'too early' : '—'}</td></tr>))}</tbody>
            <tfoot><tr><th scope="row">This year so far</th><td className="r" colSpan={3}>{ytd.months} month{ytd.months === 1 ? '' : 's'} with ad spend</td><td className="r">{dollars(ytd.net_cents)}</td><td className="r">{dollars(ytd.spend_cents)}</td><td className="r">{dollars(ytd.after_cents)}</td><td className="r">{ytd.back_per_dollar == null ? '—' : dollars2(ytd.back_per_dollar * 100)}</td><td className="r" colSpan={3} /></tr></tfoot>
          </table>
        </div>
      </details>

      <h3 className="aac-h3">This year so far</h3>
      <ul className="ops-kpis aac-kpis">
        <li><span className="l">Net sales</span><span className="v">{dollars(ytd.net_cents)}</span><span className="d">Counting {ytd.months} month{ytd.months === 1 ? '' : 's'} with ad spend recorded</span></li>
        <li><span className="l">Meta ad spend</span><span className="v">{dollars(ytd.spend_cents)}</span><span className="d">The same months</span></li>
        <li><span className="l">After ad costs</span><span className="v">{dollars(ytd.after_cents)}</span><span className="d">{ytd.left_out ? `${ytd.left_out} month${ytd.left_out === 1 ? '' : 's'} this year left out: no ad spend recorded` : 'Every month this year is in'}</span></li>
        <li><span className="l">Back for every $1</span><span className="v">{ytd.back_per_dollar == null ? '—' : dollars2(ytd.back_per_dollar * 100)}</span><span className="d">All sales, not only ad sales</span></li>
      </ul>

      <h3 className="aac-h3">New customers</h3>
      <ul className="ops-kpis aac-kpis">
        <li><span className="l">New customers this month</span><span className="v">{cur.new_customers.status === 'ok' ? cur.new_customers.n : '—'}</span><span className="d">{cur.new_customers.status === 'ok' ? 'Their first paid purchase, so far this month' : cur.new_customers.status === 'few' ? 'Fewer than 5 so far, so no number is shown' : 'Not available'}</span></li>
        <li><span className="l">Ad spend per new customer</span><span className="v">{cur.cost_per_new.status === 'ok' ? dollars2(cur.cost_per_new.cents) : '—'}</span><span className="d">{cur.cost_per_new.status === 'ok' ? 'This month’s Meta ad spend divided by new customers (all new customers, not only ad ones)' : 'Needs 5 or more new customers and this month’s ad spend'}</span></li>
        <li><span className="l">A new customer after 90 days</span><span className="v">{v90.status === 'ok' ? dollars(v90.avg_cents) : '—'}</span><span className="d">{v90.status === 'ok' ? `Average paid in their first 90 days, from ${v90.customers} customers in months old enough` : v90.status === 'early' ? 'Too early: no month is old enough yet' : 'Not available'}</span></li>
      </ul>

      {d.products && <>
        <h3 className="aac-h3">By product</h3>
        <p className="ops-empty">Net sales by what was bought. A product with fewer than 5 sales in the time shown is grouped under “Other”.</p>
        <div className="aac-cols"><Bars data={d.products.last3} /><Bars data={d.products.ytd} /></div>
      </>}

      <h3 className="aac-h3">What to keep in mind</h3>
      <ul className="aac-notes">{d.notes.map(n => <li key={n}>{n}</li>)}</ul>
    </section>
  );
}
