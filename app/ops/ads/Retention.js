'use client';
import { useEffect, useState } from 'react';

// Ads › Customer value › Repeat buying. See lib/ops/adsretention.js. Only groups of five or more customers have numbers; nothing here is a person.
const API = '/api/ops/ads-customers?section=retention';
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const num = n => (n || 0).toLocaleString('en-US');
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const Cell = ({ c, label }) => <div data-window={c.days}><dt>{label}</dt><dd>{c.status === 'early' ? <span className="sub">{c.text}</span> : <>{c.rate}% <span className="sub">({plural(c.again, 'person', 'people')})</span></>}</dd></div>;

export default function Retention() {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { fetch(API).then(async r => { const j = await r.json().catch(() => null); if (!j) setErr(`The server answered with a problem instead of the numbers (${r.status}). Reload the page in a moment.`); else if (r.ok) setD(j); else setErr(j.error || 'Couldn’t read repeat buying just now.'); }).catch(() => setErr('Couldn’t read repeat buying just now. Check your connection and reload the page.')); }, []);
  if (err) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Opening repeat buying…</p>;
  if (!d.exists) return <p className="ops-empty ls-empty" data-state="no-retention">No customers have been read yet, so there is nothing to show here. Press “Read the sales now” on the Groups view first.</p>;
  return (
    <div className="cv-retention" data-section-body="retention">
      <p className="sub">Worked out from the same sales as the groups: {plural(d.customers, 'customer', 'customers')}, from {d.from}. “Bought again” means a purchase on a later day than the first one. A group of fewer than {d.thresholds.min_group} customers shows no numbers.</p>
      <section className="ls-sec" aria-label="What stands out" data-part="stands">
        <h3>What stands out</h3>
        {d.stands.list.length ? <ul className="cv-caveats">{d.stands.list.map(s => <li key={s}>{s}</li>)}</ul> : <p className="sub">{d.stands.note}</p>}
      </section>
      <section className="ls-sec" aria-label="Repeat purchase by first-purchase month" data-part="cohorts">
        <h3>Who bought again, by the month of their first purchase <span className="n">{d.cohorts.length + d.cohort_more}</span></h3>
        <p className="sub">For each month, the share of its first-time customers who bought again within 30, 90, 180 and 365 days, and the share of them who bought something in the last 90 days. A figure appears once the whole month is old enough.</p>
        <ul className="cv-list">
          {d.cohorts.map(c => c.suppressed
            ? <li key={c.month} className="cv-g cv-small" data-cohort={c.month}><b>{c.label}</b><span className="sub">{c.text}</span></li>
            : <li key={c.month} className="cv-g" data-cohort={c.month}>
              <div className="ls-pills"><b>{c.label}</b><span className="sub">{plural(c.customers, 'customer', 'customers')}</span></div>
              <dl className="cv-nums">{c.windows.map(w => <Cell key={w.days} c={w} label={`Within ${w.days} days`} />)}<div data-still><dt>Bought in the last 90 days</dt><dd>{c.still.status === 'early' ? <span className="sub">{c.still.text}</span> : <>{c.still.rate}% <span className="sub">({plural(c.still.again, 'person', 'people')})</span></>}</dd></div></dl>
            </li>)}
        </ul>
        {d.cohort_more > 0 && <p className="sub">and {plural(d.cohort_more, 'earlier month', 'earlier months')}</p>}
      </section>
      <section className="ls-sec" aria-label="What they buy next" data-part="next">
        <h3>What they buy next <span className="n">{d.next.length + d.next_more}</span></h3>
        <p className="sub">For each first product with at least {d.thresholds.min_group} customers, what those customers bought on their next day of buying, and the typical (median) number of days it took. Next purchases with fewer than {d.thresholds.min_group} customers are grouped as “Other”.</p>
        {d.next.length ? <ul className="cv-list">{d.next.map(f => (
          <li key={f.first} className="cv-g" data-first={f.first}>
            <div className="ls-pills"><b>First bought: {f.first}</b><span className="sub">{plural(f.customers, 'customer', 'customers')}</span></div>
            <dl className="cv-nums">{f.rows.map(r => <div key={r.name} data-next={r.kind}><dt>{r.name}</dt><dd>{r.few ? <span className="sub">{r.text}</span> : <>{num(r.customers)} <span className="sub">({r.share}%{r.median_gap_days != null ? `, typically ${num(r.median_gap_days)} days later` : ''})</span></>}</dd></div>)}</dl>
          </li>))}</ul> : <p className="ops-empty">No first product has {d.thresholds.min_group} customers yet.</p>}
        {d.next_more > 0 && <p className="sub">and {plural(d.next_more, 'smaller first product', 'smaller first products')}</p>}
      </section>
      <section className="ls-sec" aria-label="Value by number of purchase days" data-part="ladder">
        <h3>What a customer is worth by how often they buy</h3>
        <p className="sub">The average total spent so far by customers who bought on 1, 2, 3 or 4 or more different days (several purchases on one day count once).</p>
        <ul className="cv-list">{d.ladder.map(l => l.few
          ? <li key={l.days} className="cv-g cv-small" data-ladder={l.days}><b>{l.label} {l.days === 1 ? 'day' : 'days'}</b><span className="sub">{l.text}</span></li>
          : <li key={l.days} className="cv-g" data-ladder={l.days}><div className="ls-pills"><b>{l.label} {l.days === 1 ? 'day' : 'days'}</b><span className="sub">{plural(l.customers, 'customer', 'customers')}</span></div><p className="cv-spend">{usd(l.avg_cents)} on average</p></li>)}</ul>
      </section>
    </div>);
}
