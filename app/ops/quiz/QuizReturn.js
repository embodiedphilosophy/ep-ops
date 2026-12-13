'use client';
import { useEffect, useState } from 'react';

// Quiz › Return on quiz ads: what the ads that send people to the quiz cost, against what those people have paid since (lib/ops/quizreturn.js, via /api/ops/quiz-return).
// Loads after the page so the rest of the Quiz page never waits for the revenue sheet. Totals only.
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const x = v => (v == null ? '–' : `${v.toFixed(2)}×`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const range = (from, to) => { const f = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); return `${f(from)} to ${f(to)}`; };

export default function QuizReturn({ days }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let live = true;
    setD(null);
    fetch(`/api/ops/quiz-return?days=${days}`).then(r => r.json()).catch(() => ({ ok: false, note: 'The return on quiz ads couldn’t be loaded just now. Reload the page in a moment.' })).then(j => { if (live) setD(j); });
    return () => { live = false; };
  }, [days]);

  const head = <>
    <h2 className="ops-sub">Return on quiz ads</h2>
    <p className="qa-lede">What the ads that send people to the quiz cost, against what the people they brought have paid since: every purchase in the revenue sheet from the email they gave the quiz, on or after the day they took it. Totals only.</p>
  </>;
  if (!d) return <section aria-busy="true">{head}<p className="qa-note" role="status">Matching quiz takers to sales…</p></section>;
  if (!d.ok) return <section>{head}<p className="qa-note" role="status">{d.todo || d.note}</p></section>;

  const good = d.roas != null && d.roas >= 1.5, even = d.roas != null && d.roas >= 1;
  return (
    <section>
      {head}
      <div className="qa-kpis">
        <div><span>Ad spend</span><b>{usd(d.spend_cents)}</b><small>{range(d.from, d.to)}</small></div>
        <div><span>Brought in</span><b>{usd(d.revenue_cents)}</b><small>{plural(d.sales, 'sale', 'sales')} from {plural(d.buyers, 'person', 'people')}</small></div>
        <div className={good ? 'qr-good' : even ? '' : 'qr-low'}><span>Return</span><b>{x(d.roas)}</b><small>{d.roas == null ? 'nothing spent in this period' : `back for every $1 spent${good ? ' (at or above the $1.50 aim)' : ''}`}</small></div>
        <div><span>From new customers</span><b>{usd(d.new_revenue_cents)}</b><small>{d.already_buyers ? `${x(d.new_roas)} return, leaving out ${plural(d.already_buyers, 'buyer', 'buyers')} who had bought from EP before (${usd(d.already_revenue_cents)})` : 'none of them had bought from EP before'}</small></div>
        <div><span>Ad leads</span><b>{d.leads}</b><small>{d.leads ? `${Math.round((d.buyers / d.leads) * 100)}% have bought · ${usd(d.leads ? Math.round(d.spend_cents / d.leads) : 0)} a lead` : 'no quiz takers from the ads yet'}</small></div>
      </div>

      <div className="qa-grid">
        <section className="qa-card">
          <h3>What they bought</h3>
          {d.products.length === 0 ? <p className="ops-empty">No purchases yet.</p> : d.products.map(p => (
            <div className="qa-li qa-li3" key={p.product}><span>{p.product}</span><span className="qa-n">{plural(p.count, 'sale', 'sales')}</span><span className="qa-n">{usd(p.cents)}</span></div>))}
        </section>
        <section className="qa-card">
          <h3>When they bought<span> · after taking the quiz</span></h3>
          {[['same', 'The same day'], ['week', 'Within a week'], ['later', 'Later']].map(([k, l]) => (
            <div className="qa-li qa-li3" key={k}><span>{l}</span><span className="qa-n">{plural(d.timing[k].count, 'sale', 'sales')}</span><span className="qa-n">{usd(d.timing[k].cents)}</span></div>))}
        </section>
        <section className="qa-card">
          <h3>Campaigns counted</h3>
          {d.campaigns.map(c => (
            <div className="qa-li qa-li3" key={c.tag}><span>{c.name}<small className="qr-tag">{c.tag}</small></span><span className="qa-n" /><span className="qa-n">{usd(c.spend_cents)}</span></div>))}
        </section>
      </div>

      {d.ads.length > 0 && <div className="qa-scroll"><table className="qa-table">
        <thead><tr><th>Campaign</th><th>Ad</th><th className="n">Ad leads</th><th className="n">Bought</th><th className="n">Brought in</th></tr></thead>
        <tbody>{d.ads.map(a => (
          <tr key={`${a.campaign}|${a.content}`}><td>{a.campaign}</td><td>{a.content || <span className="qr-soft">no ad tag</span>}</td><td className="n">{a.leads}</td><td className="n">{a.buyers || ''}</td><td className="n">{a.cents ? usd(a.cents) : ''}</td></tr>))}</tbody>
      </table></div>}

      <ul className="qr-notes">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>);
}
