'use client';
import { useEffect, useRef, useState } from 'react';

// Programming › Enrollments (client side). Reads /api/ops/enrollments, then again every minute and whenever the tab comes back into
// view, so a checkout shows here within a minute or two without anyone pressing anything.
const EVERY_MS = 60 * 1000;
const n = v => Number(v || 0).toLocaleString('en-US');
const dayLabel = ymd => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const clock = iso => iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
function ago(iso) {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}
const startsIn = d => d < 0 ? 'under way' : d === 0 ? 'starts today' : d === 1 ? 'starts tomorrow' : `starts in ${d} days`;

// 30 days of new enrollments as small bars (today on the right)
function Spark({ days, label }) {
  const max = Math.max(1, ...days), w = 4, gap = 2, h = 32;
  return (
    <svg className="en-spark" width={days.length * (w + gap)} height={h} viewBox={`0 0 ${days.length * (w + gap)} ${h}`} role="img" aria-label={label}>
      {days.map((v, i) => { const bh = v ? Math.max(3, Math.round((v / max) * h)) : 1; return <rect key={i} x={i * (w + gap)} y={h - bh} width={w} height={bh} rx="1" className={v ? 'on' : 'off'}><title>{`${v} new`}</title></rect>; })}
    </svg>
  );
}

const Gain = ({ week, today }) => (
  <span className="en-gain">{week ? <b>+{n(week)}</b> : '0'} this week{today ? <> · <b>+{n(today)}</b> today</> : null}</span>
);

export default function Enrollments() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const timer = useRef(null);

  async function load(fresh = false) {
    setBusy(true);
    try {
      const r = await fetch(`/api/ops/enrollments${fresh ? '?fresh=1' : ''}`, { cache: 'no-store' });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.error) setError(j.error || 'Couldn’t count enrollments just now.');
      else { setData(j); setError(''); }
    } catch { setError('Couldn’t reach Ops just now. It will try again in a minute.'); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    load();
    timer.current = setInterval(() => { if (document.visibilityState === 'visible') load(); }, EVERY_MS);
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer.current); document.removeEventListener('visibilitychange', back); };
  }, []);

  if (!data) return error ? <p className="ops-note" role="alert">{error}</p> : <p className="ops-empty">Counting enrollments in Kit…</p>;
  if (!data.ok) return <p className="ops-note" role="alert">{data.note}</p>;

  return (
    <div className="en">
      <p className="en-live">
        <span className="en-dot" aria-hidden="true" />Live from Kit · updated {clock(data.as_of)}
        <button className="chip" onClick={() => load(true)} disabled={busy}>{busy ? 'Counting…' : 'Refresh'}</button>
      </p>
      {(error || data.note) && <p className="ops-note" role="status">{error || data.note}</p>}

      <section className="en-sec" aria-labelledby="en-launch">
        <h2 id="en-launch">In launch</h2>
        <div className="en-programs">
          {data.programs.map((p, i) => (
            <article key={p.key} className={`en-prog${i === 0 ? ' lead' : ''}`}>
              <header>
                <p className="en-when">{dayLabel(p.starts)} · {startsIn(p.days_to_start)}</p>
                <h3>{p.name}</h3>
                <p className="en-sub">{p.sub}</p>
              </header>
              <div className="en-big">
                <span className="v">{n(p.count)}</span>
                <span className="l">enrolled</span>
              </div>
              <Gain week={p.week} today={p.today} />
              <Spark days={p.spark} label={`${p.name}: new enrollments each day for the last 30 days, ${p.month} in all`} />
              {p.parts.length > 1 && (
                <ul className="en-parts">
                  {p.parts.map(x => <li key={x.label}><span>{x.label}</span><span className="num">{n(x.count)}{x.week ? <small> +{n(x.week)}</small> : null}</span></li>)}
                </ul>
              )}
              {p.page && <a className="en-link" href={`https://www.embodiedphilosophy.com${p.page}`} target="_blank" rel="noreferrer">Open the page ↗</a>}
            </article>
          ))}
        </div>
      </section>

      <div className="en-lower">
        <section className="en-sec" aria-labelledby="en-members">
          <h2 id="en-members">Membership levels</h2>
          <p className="ops-more">{n(data.total.count)} people are on at least one paid level{data.total.week ? `, ${n(data.total.week)} of them new this week` : ''}. Each person is counted once, on their highest level.</p>
          <div className="en-table-wrap">
            <table className="en-table">
              <thead><tr><th scope="col">Level</th><th scope="col" className="num">Enrolled</th><th scope="col" className="num">New · 7 days</th><th scope="col" className="num wide">New · 30 days</th><th scope="col" className="wide">Last 30 days</th><th scope="col" className="num">Cancelled</th></tr></thead>
              <tbody>
                {data.memberships.map(m => (
                  <tr key={m.key} className={m.quiet ? 'quiet' : ''}>
                    <th scope="row"><span className="nm">{m.name}</span><span className="en-sub">{m.sub}{m.trial ? ` · ${n(m.trial)} on a free trial` : ''}</span></th>
                    <td className="num big">{n(m.count)}</td>
                    <td className="num">{m.week ? <b>+{n(m.week)}</b> : '–'}</td>
                    <td className="num wide">{m.month ? `+${n(m.month)}` : '–'}</td>
                    <td className="wide"><Spark days={m.spark} label={`${m.name}: new each day for the last 30 days`} /></td>
                    <td className="num soft">{m.left == null ? '' : n(m.left)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="en-foot">“Cancelled” counts everyone who has left that level since the move to Circle in October. Sādhana School one-season students are those without the year.</p>
        </section>

        <aside className="en-sec en-recent" aria-labelledby="en-recent">
          <h2 id="en-recent">Just enrolled</h2>
          {data.recent.length ? (
            <ul>{data.recent.map((r, i) => <li key={i}><span className="who">{r.first}</span><span className="what">{r.what}</span><span className="at">{ago(r.at)}</span></li>)}</ul>
          ) : <p className="ops-empty">No new enrollments in the last two weeks.</p>}
        </aside>
      </div>
    </div>
  );
}
