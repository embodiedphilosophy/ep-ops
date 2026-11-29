'use client';
import { Fragment, useEffect, useState } from 'react';

const usd = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`);
const num = n => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const x2 = v => (v == null ? '—' : `$${v.toFixed(2)}`);
const dayText = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'No date');
const timeText = iso => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET' : 'not read');
const OTHER_WORDS = { no_tag: 'no tag at all', tag_other: 'a tag for something else', mine_unknown: 'this launch’s tag, but not saying email or ads', ad_other: 'an ad tag for a different campaign', email_other: 'an email tag for a different campaign' };
const STATE = { sent: 'Sent', scheduled: 'Scheduled', planned: 'Not scheduled yet' };

// Results for one launch (read only). Emails first, then ads, then the rest, then the whole, set against the ad cost. Directors and the Ads role see money; other staff see the emails' opens and clicks.
export function LaunchResults({ id }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [open, setOpen] = useState({});
  useEffect(() => { fetch(`/api/ops/launch-results?launch=${encodeURIComponent(id)}`).then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the results')))).catch(() => setErr('Couldn’t read the results')); }, [id]);
  if (err) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Reading the results…</p>;
  const { emails, window: w } = d;
  const head = <p className="sub lr-when">{dayText(w.from)} to {dayText(w.to)}{d.so_far ? ' · so far: the launch is still running' : ''}</p>;
  if (!d.money) return (<div className="lr">{head}
    <p className="ops-empty">Revenue and ad costs are shown to directors and the Ads role. You can see how each email did with its readers.</p>
    <EmailTable d={d} money={false} />
    {d.kit?.error && <p className="hint">{d.kit.error}</p>}</div>);
  const g = d.grand, ret = d.return_all, tgt = d.target_return;
  const noSpend = !d.spend_cents;
  return (
    <div className="lr">
      {head}
      <p className="sub lr-fresh">Sales read {timeText(d.fresh.sales_read_at)} · Meta’s numbers as of {timeText(d.fresh.meta_as_of)} · Kit read {timeText(d.fresh.kit_read_at)}</p>
      {d.notes.map(n => <p key={n} className="em-banner bad" role="status">{n}</p>)}
      {!d.sales.ok && <p className="em-banner bad" role="status">{d.sales.reason || 'The sales couldn’t be read just now.'} Revenue below is $0 because of that, not because nothing sold.</p>}
      <div className="lr-strip" role="group" aria-label="The launch in four numbers">
        <div className="lr-tile"><span className="cap">Launch revenue</span><b>{usd(g.cents)}</b><span className="sub">{g.purchases} purchase{g.purchases === 1 ? '' : 's'}, after refunds</span></div>
        <div className="lr-tile"><span className="cap">Ad spend</span><b>{usd(d.spend_cents)}</b><span className="sub">{noSpend ? 'No ad spend found' : 'from Meta'}</span></div>
        <div className="lr-tile"><span className="cap">Revenue after ad costs</span><b className={d.after_cost_cents < 0 ? 'lr-neg' : ''}>{usd(d.after_cost_cents)}</b><span className="sub">revenue minus ad spend</span></div>
        <div className="lr-tile"><span className="cap">Back for every $1 of ads</span><b>{ret == null ? '—' : x2(ret)}</b><span className="sub">{ret == null ? 'needs ad spend' : ret >= tgt ? `above the ${x2(tgt)} line` : `below the ${x2(tgt)} line`} · ads’ own tagged sales alone: {d.return_ads_only == null ? '—' : x2(d.return_ads_only)}</span></div>
      </div>
      <h3 className="ops-sub">Emails</h3>
      <EmailTable d={d} money />
      <h3 className="ops-sub">Ads</h3>
      <div className="lr-scroll"><table className="ops-table lr-table"><caption className="lr-cap">Ad campaigns for this launch. “Meta’s numbers” are what Meta says it caused; “real sales” are purchases that arrived with the campaign’s own tag.</caption>
        <thead><tr><th scope="col">Campaign</th><th scope="col">Spend</th><th scope="col">Shown</th><th scope="col">Clicks</th><th scope="col">Meta’s purchases</th><th scope="col">Meta’s revenue</th><th scope="col">Real sales</th><th scope="col">Real revenue</th><th scope="col">Back per $1 (Meta / real)</th></tr></thead>
        <tbody>
          {!d.ads.rows.length && <tr><td colSpan={9}>No ad campaigns were found for this launch.</td></tr>}
          {d.ads.rows.map(r => <Fragment key={r.key}>
            <tr><th scope="row">{r.adsets.length ? <button className="lr-more" aria-expanded={!!open[r.key]} onClick={() => setOpen(o => ({ ...o, [r.key]: !o[r.key] }))}>{open[r.key] ? '▾' : '▸'} {r.name}</button> : r.name}</th>
              <td>{usd(r.meta.spend_cents)}</td><td>{num(r.meta.impressions)}</td><td>{num(r.meta.clicks)}</td><td>{num(r.meta.purchases)}</td><td>{usd(r.meta.revenue_cents)}</td>
              <td>{r.real ? num(r.real.purchases) : '—'}</td><td>{r.real ? usd(r.real.cents) : '—'}</td><td>{x2(r.return_meta)} / {x2(r.return_real)}</td></tr>
            {!r.real && <tr className="lr-why"><td colSpan={9}>Real sales for this campaign are not shown: it {r.real_why}.</td></tr>}
            {open[r.key] && r.adsets.map(a => <tr key={a.name} className="lr-set"><th scope="row">{a.name}</th><td>{usd(a.spend_cents)}</td><td>{num(a.impressions)}</td><td>{num(a.clicks)}</td><td>{num(a.purchases)}</td><td>{usd(a.revenue_cents)}</td><td colSpan={2}>Meta’s numbers only</td><td>{x2(a.return_meta)}</td></tr>)}
          </Fragment>)}
          {d.ads.general.purchases > 0 && <tr><th scope="row">Ads for this launch (campaigns that share a tag)</th><td colSpan={5}>Their sales can’t be told apart, so they are counted here once</td><td>{num(d.ads.general.purchases)}</td><td>{usd(d.ads.general.cents)}</td><td>—</td></tr>}
        </tbody>
        <tfoot><tr><th scope="row">Total ads</th><td>{usd(d.ads.total.spend_cents)}</td><td>{num(d.ads.total.impressions)}</td><td>{num(d.ads.total.clicks)}</td><td>{num(d.ads.total.purchases)}</td><td>{usd(d.ads.total.revenue_cents)}</td><td>{num(d.ads.total.real.purchases)}</td><td>{usd(d.ads.total.real.cents)}</td><td>{x2(d.ads.total.spend_cents ? d.ads.total.revenue_cents / d.ads.total.spend_cents : null)} / {x2(d.return_ads_only)}</td></tr></tfoot></table></div>
      <h3 className="ops-sub">All together</h3>
      <div className="lr-scroll"><table className="ops-table lr-table"><caption className="lr-cap">Every sale in the dates above is in exactly one line.</caption>
        <thead><tr><th scope="col">Where it came from</th><th scope="col">Purchases</th><th scope="col">Revenue</th></tr></thead>
        <tbody>
          <tr><th scope="row">Emails</th><td>{num(d.emails.total.purchases)}</td><td>{usd(d.emails.total.cents)}</td></tr>
          <tr><th scope="row">Ads (tagged real sales)</th><td>{num(d.ads.total.real.purchases)}</td><td>{usd(d.ads.total.real.cents)}</td></tr>
          <tr><th scope="row">Other and untracked during the launch dates</th><td>{num(d.other.purchases)}</td><td>{usd(d.other.cents)}</td></tr>
          {Object.entries(d.other.parts).map(([k, v]) => <tr key={k} className="lr-set"><th scope="row">of which: {OTHER_WORDS[k] || k}</th><td>{num(v.purchases)}</td><td>{usd(v.cents)}</td></tr>)}
        </tbody>
        <tfoot><tr><th scope="row">Total launch revenue</th><td>{num(g.purchases)}</td><td>{usd(g.cents)}</td></tr>
          <tr><th scope="row">Total ad cost</th><td /><td>{usd(d.spend_cents)}</td></tr>
          <tr><th scope="row">After ad costs</th><td /><td>{usd(d.after_cost_cents)}</td></tr>
          <tr><th scope="row">Back for every $1 of ads</th><td /><td>{x2(ret)}</td></tr></tfoot></table></div>
      <h3 className="ops-sub">Day by day</h3>
      <Chart days={d.chart} />
      <h3 className="ops-sub">How to read this</h3>
      <ul className="lr-notes">
        <li>{d.coverage.sales ? `${d.coverage.followed} of ${d.coverage.sales} sales in these dates carry a tag we can follow to an email or an ad; ${d.coverage.untagged} carry no tag at all.` : 'No sales were found in these dates.'} Purchases with no tag are in “Other”, never dropped.</li>
        <li>This is the tag on the purchase (the last tag), not proof of what caused it. Someone may see an email and buy after seeing an ad, or the other way round.</li>
        <li>Today the sheet’s Source and Campaign come from what Kit knows about the buyer, not from the click that led to this purchase. Emails made in Ops after “Tag email links” is switched on (Settings) carry one tag per email; older emails can’t be told apart, so their sales sit in “Other” or “Emails, not tied to one email”.</li>
        <li>{usd(d.refunds.refunded_cents)} was refunded on these sales; every figure here is after refunds. Meta’s revenue is Meta’s own count and can differ from real sales.</li>
        <li>Only Stripe and PayPal rows in the sheet are counted. Sales made only inside Circle or Kit that never reach the sheet are not here. Days follow the sheet’s own dates; Meta’s days follow the ad account’s clock.</li>
        {d.stats_unknown > 0 && <li>Kit hasn’t given numbers for {d.stats_unknown} email{d.stats_unknown === 1 ? '' : 's'} (not sent yet, or Kit didn’t answer), so those show a dash.</li>}
      </ul>
    </div>);
}

function EmailTable({ d, money }) {
  const e = d.emails, cols = money ? 9 : 6;
  return (
    <div className="lr-scroll"><table className="ops-table lr-table"><caption className="lr-cap">The launch’s emails{money ? ', and the purchases that arrived tagged with each one' : ''}.</caption>
      <thead><tr><th scope="col">Email</th><th scope="col">Sent</th><th scope="col">Sent to</th><th scope="col">Opened</th><th scope="col">Clicked</th>{money && <><th scope="col">Purchases</th><th scope="col">Revenue</th><th scope="col">Per 1,000 sent</th></>}<th scope="col">Status</th></tr></thead>
      <tbody>
        {!e.rows.length && <tr><td colSpan={cols}>This launch has no emails yet.</td></tr>}
        {e.rows.map(r => <tr key={r.id}><th scope="row">{r.name}</th><td>{dayText(r.day)}</td><td>{num(r.recipients)}</td><td>{num(r.opens)}</td><td>{num(r.clicks)}</td>{money && <><td>{num(r.purchases)}</td><td>{usd(r.cents)}</td><td>{usd(r.per_1000_cents)}</td></>}<td>{STATE[r.state] || r.state}</td></tr>)}
        {money && e.general.purchases > 0 && <tr><th scope="row">Email, not tied to one email</th><td colSpan={4}>Tagged as this launch’s email, but not which one</td><td>{num(e.general.purchases)}</td><td>{usd(e.general.cents)}</td><td>—</td><td /></tr>}
      </tbody>
      <tfoot><tr><th scope="row">Total emails</th><td /><td>{num(e.total.recipients)}</td><td>{num(e.total.opens)}</td><td>{num(e.total.clicks)}</td>{money && <><td>{num(e.total.purchases)}</td><td>{usd(e.total.cents)}</td><td>{e.total.recipients ? usd(Math.round(e.total.cents / e.total.recipients * 1000)) : '—'}</td></>}<td /></tr></tfoot></table></div>);
}

// Revenue by where it came from, day by day, with the ad spend as a line. The table under it says the same in numbers.
function Chart({ days }) {
  const W = 640, H = 220, L = 52, B = 26, T = 10, n = days.length || 1, bw = Math.max(4, (W - L - 8) / n - 6);
  const top = Math.max(1, ...days.map(x => Math.max(x.email_cents + x.ads_cents + x.other_cents, x.spend_cents))), y = c => T + (H - T - B) * (1 - c / top), x = i => L + 4 + i * ((W - L - 8) / n);
  const line = days.map((q, i) => `${i ? 'L' : 'M'}${(x(i) + bw / 2).toFixed(1)},${y(q.spend_cents).toFixed(1)}`).join(' ');
  return (
    <div className="lr-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Revenue each day from emails, ads and other sales, with the ad spend as a line. The table below has the same numbers." preserveAspectRatio="xMidYMid meet">
        <line x1={L} x2={W} y1={y(0)} y2={y(0)} className="lr-axis" /><text x={L - 6} y={y(top) + 4} textAnchor="end" className="lr-tick">{usd(top)}</text><text x={L - 6} y={y(0)} textAnchor="end" className="lr-tick">$0</text>
        {days.map((q, i) => { let acc = 0; return <g key={q.day}>{[['email_cents', 'lr-e'], ['ads_cents', 'lr-a'], ['other_cents', 'lr-o']].map(([k, c]) => { const h = (q[k] / top) * (H - T - B), r = <rect key={k} x={x(i)} y={y(0) - acc - h} width={bw} height={Math.max(0, h)} className={c} />; acc += h; return r; })}
          {(i % Math.ceil(n / 8) === 0) && <text x={x(i) + bw / 2} y={H - 8} textAnchor="middle" className="lr-tick">{dayText(q.day)}</text>}</g>; })}
        <path d={line} className="lr-spend" fill="none" />
      </svg>
      <p className="lr-legend"><span className="lr-k lr-e" />Emails <span className="lr-k lr-a" />Ads <span className="lr-k lr-o" />Other <span className="lr-k lr-s" />Ad spend (line)</p>
      <details><summary className="lr-sum">The same numbers as a table</summary>
        <div className="lr-scroll"><table className="ops-table lr-table"><thead><tr><th scope="col">Day</th><th scope="col">Emails</th><th scope="col">Ads</th><th scope="col">Other</th><th scope="col">Ad spend</th></tr></thead>
          <tbody>{days.map(q => <tr key={q.day}><th scope="row">{dayText(q.day)}</th><td>{usd(q.email_cents)}</td><td>{usd(q.ads_cents)}</td><td>{usd(q.other_cents)}</td><td>{usd(q.spend_cents)}</td></tr>)}</tbody></table></div></details>
    </div>);
}
