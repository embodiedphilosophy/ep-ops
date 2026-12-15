'use client';
import { useEffect, useState } from 'react';

// Ads › Customer value › Course funnels. See lib/ops/adsfunnels.js. Only groups of five or more buyers have numbers; nothing here is a person.
const API = '/api/ops/ads-customers?section=funnels';
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const num = n => (n || 0).toLocaleString('en-US');
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const day = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function Funnel({ f }) {
  const head = <div className="ls-pills"><b>{f.course} → {f.offer}</b>{!f.suppressed && !f.empty && <span className={`ads-pill ${f.reliability === 'enough' ? 'good' : 'calm'}`}>{f.reliability_text}</span>}<span className="sub">since {day(f.from)}</span></div>;
  if (f.empty || f.suppressed) return <li className="cv-g cv-small" data-funnel={f.key}>{head}<span className="sub">{f.text}</span></li>;
  return (
    <li className="cv-g" data-funnel={f.key} data-reliability={f.reliability}>
      {head}
      <dl className="cv-nums">
        <div><dt>Bought the course</dt><dd>{plural(f.buyers, 'person', 'people')} <span className="sub">({usd(f.course_avg_cents)} each)</span></dd></div>
        <div data-took><dt>Took the offer</dt><dd>{f.rate}% <span className="sub">({plural(f.took, 'person', 'people')}{f.took ? `, ${num(f.at_new)} at the new-student price` : ''})</span></dd></div>
        <div><dt>Offer revenue</dt><dd>{usd(f.offer_cents)}</dd></div>
        <div data-value><dt>Value per buyer</dt><dd>{usd(f.value_avg_cents)} <span className="sub">(course and offer)</span></dd></div>
      </dl>
      {f.campaigns.length > 1 || (f.campaigns[0] && f.campaigns[0].key) ? (
        <ul className="cv-caveats" aria-label="By the campaign that sold the course">
          {f.campaigns.map(c => <li key={c.key || '-'} data-campaign={c.key}><b>{c.label}:</b> {c.suppressed ? <span className="sub">{c.text}</span> : <>{plural(c.buyers, 'buyer', 'buyers')}, {c.rate}% took the offer, {usd(c.value_avg_cents)} per buyer</>}</li>)}
        </ul>) : null}
    </li>);
}

export default function Funnels() {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { fetch(API).then(async r => { const j = await r.json().catch(() => null); if (!j) setErr(`The server answered with a problem instead of the numbers (${r.status}). Reload the page in a moment.`); else if (r.ok) setD(j); else setErr(j.error || 'Couldn’t read the course funnels just now.'); }).catch(() => setErr('Couldn’t read the course funnels just now. Check your connection and reload the page.')); }, []);
  if (err) return <p className="hint err" role="alert">{err}</p>;
  if (!d) return <p className="ops-empty">Opening the course funnels…</p>;
  if (!d.exists) return <p className="ops-empty ls-empty" data-state="no-funnels">No sales have been read yet, so there is nothing to show here. Press “Read the sales now” on the Groups view first.</p>;
  return (
    <div className="cv-funnels" data-section-body="funnels">
      <p className="sub">Each pay-what-you-can course and the offer on its thank-you page. A buyer “took the offer” when the same person bought it within 14 days of the course (the new-student price lasts 72 hours). Each funnel is split by the campaign tag on the course purchase, so an ad’s value per buyer includes the offer it led to. A group of fewer than {d.thresholds.min_group} buyers shows no numbers.</p>
      {d.read && !d.read.kit.done_at && !d.read.circle.done_at && <p className="ads-mode" role="status" data-state="first-read">Kit and Circle are read for these once a day. Until the first read is finished, the numbers below are not complete.</p>}
      {d.read?.circle.unavailable && <p className="ads-mode warn" role="status" data-state="circle-unavailable">Circle’s purchases couldn’t be listed with the current Circle key, so offers bought on Circle can’t be counted yet.{d.read.circle.note ? ` ${d.read.circle.note}` : ''}</p>}
      {d.read?.site?.note && <p className="ads-mode warn" role="status" data-state="site-checkouts">{d.read.site.note}</p>}
      <ul className="cv-list">{d.funnels.map(f => <Funnel key={f.key} f={f} />)}</ul>
    </div>);
}
