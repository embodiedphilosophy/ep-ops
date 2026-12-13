'use client';
import { useEffect, useState } from 'react';

// Quiz › Quiz revenue: what everyone who took the quiz has paid since, by how they first arrived, and what the ads that send people to it cost
// (lib/ops/quizreturn.js, via /api/ops/quiz-return). Loads after the page so the rest of the Quiz page never waits for the revenue sheet. Totals only.
const usd = c => `$${((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
const x = v => (v == null ? '–' : `${v.toFixed(2)}×`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const range = (from, to) => { const f = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }); return `${f(from)} to ${f(to)}`; };
const ROUTES = [['ads', 'Meta ads'], ['email', 'Kit emails'], ['site', 'EP website'], ['other', 'Other']];
const ROUTE = Object.fromEntries(ROUTES);

export default function QuizReturn({ days }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    let live = true;
    setD(null);
    fetch(`/api/ops/quiz-return?days=${days}`).then(r => r.json()).catch(() => ({ ok: false, note: 'The quiz revenue couldn’t be loaded just now. Reload the page in a moment.' })).then(j => { if (live) setD(j); });
    return () => { live = false; };
  }, [days]);

  const head = <>
    <h2 className="ops-sub">Quiz revenue</h2>
    <p className="qa-lede">Everything the people who took the quiz have paid since, from the email they gave it: the quiz’s own offers, the Kit emails that follow it, and anything they bought later. Each person counts under the way they first arrived. Totals only.</p>
  </>;
  if (!d) return <section aria-busy="true">{head}<p className="qa-note" role="status">Matching quiz takers to sales…</p></section>;
  if (!d.ok) return <section>{head}<p className="qa-note" role="status">{d.todo || d.note}</p></section>;

  const A = d.all, ads = d.routes.ads, good = d.ads_roas != null && d.ads_roas >= 1.5, even = d.ads_roas != null && d.ads_roas >= 1;
  const shown = ROUTES.filter(([k]) => d.routes[k].people > 0);
  return (
    <section>
      {head}
      <div className="qa-kpis">
        <div><span>Brought in</span><b>{usd(A.cents)}</b><small>{plural(A.sales, 'sale', 'sales')} from {plural(A.buyers, 'person', 'people')} · {range(d.from, d.to)}</small></div>
        <div><span>Quiz takers</span><b>{A.people}</b><small>{A.people ? `${Math.round((A.buyers / A.people) * 100)}% have bought` : 'none in this period'}</small></div>
        <div><span>Free trials</span><b>{d.trials_ok ? A.trial_now : '–'}</b><small>{d.trials_ok ? `in their free week now · ${A.trial_paid} went on to pay, ${A.trial_dropped} cancelled` : 'not connected yet (see below)'}</small></div>
        <div><span>Ad spend</span><b>{usd(d.spend_cents)}</b><small>{ads.people ? `${usd(Math.round(d.spend_cents / ads.people))} a quiz taker from the ads` : 'no quiz takers from the ads yet'}</small></div>
        <div className={good ? 'qr-good' : even ? '' : 'qr-low'}><span>Return on ads</span><b>{x(d.ads_roas)}</b><small>{d.ads_roas == null ? 'nothing spent in this period' : `${usd(ads.cents)} from ad quiz takers for every $1 spent${good ? ' (at or above the $1.50 aim)' : ''}`}</small></div>
      </div>

      <div className="qa-scroll"><table className="qa-table">
        <thead><tr><th>How they first arrived</th><th className="n">Quiz takers</th><th className="n">Bought</th><th className="n">Brought in</th><th className="n">Already customers</th><th className="n">In free week</th><th className="n">Trials that paid</th></tr></thead>
        <tbody>
          {shown.map(([k, label]) => { const R = d.routes[k]; return (
            <tr key={k}><td>{label}</td><td className="n">{R.people}</td><td className="n">{R.buyers || ''}</td><td className="n">{R.cents ? usd(R.cents) : ''}</td>
              <td className="n">{R.already_buyers ? `${R.already_buyers} (${usd(R.already_cents)})` : ''}</td><td className="n">{d.trials_ok ? R.trial_now || '' : '–'}</td><td className="n">{d.trials_ok ? R.trial_paid || '' : '–'}</td></tr>); })}
          <tr className="qr-total"><td>All quiz takers</td><td className="n">{A.people}</td><td className="n">{A.buyers}</td><td className="n">{usd(A.cents)}</td><td className="n">{A.already_buyers ? `${A.already_buyers} (${usd(A.already_cents)})` : ''}</td><td className="n">{d.trials_ok ? A.trial_now : '–'}</td><td className="n">{d.trials_ok ? A.trial_paid : '–'}</td></tr>
        </tbody>
      </table></div>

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
          <h3>Ad campaigns counted</h3>
          {d.campaigns.length === 0 ? <p className="ops-empty">No tagged campaign yet.</p> : d.campaigns.map(c => (
            <div className="qa-li qa-li3" key={c.tag}><span>{c.name}<small className="qr-tag">{c.tag}</small></span><span className="qa-n" /><span className="qa-n">{usd(c.spend_cents)}</span></div>))}
        </section>
      </div>

      {d.links.length > 0 && <div className="qa-scroll"><table className="qa-table">
        <thead><tr><th>Route</th><th>Source</th><th>Campaign</th><th>Ad or email</th><th className="n">Quiz takers</th><th className="n">Bought</th><th className="n">Brought in</th></tr></thead>
        <tbody>{d.links.map(a => (
          <tr key={`${a.route}|${a.source}|${a.campaign}|${a.content}`}><td>{ROUTE[a.route]}</td><td>{a.source || <span className="qr-soft">none</span>}</td><td>{a.campaign || <span className="qr-soft">no tag</span>}</td><td>{a.content || ''}</td>
            <td className="n">{a.people}</td><td className="n">{a.buyers || ''}</td><td className="n">{a.cents ? usd(a.cents) : ''}</td></tr>))}</tbody>
      </table></div>}

      <ul className="qr-notes">{d.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>
    </section>);
}
