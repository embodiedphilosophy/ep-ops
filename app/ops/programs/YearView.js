import { yearTimeline } from '@/lib/ops/programyear';
import './year.css';

// "Dec 2026 – Nov 2027" in the corner, so the month names along the top can stay short
const years = t => { const f = t.months[0], l = t.months[t.months.length - 1], y = t.to.slice(0, 4); return `${f.name} ${t.from.slice(0, 4)} – ${l.name} ${y}`; };
const word = n => `${n} program${n === 1 ? '' : 's'}`;

// Programs › Year: the coming 12 months on one timeline, a lane per school, with how busy each week is along the top.
// Read only: each bar opens its program. The rules are in lib/ops/programyear.js.
export default function YearView({ rows, today, href }) {
  const t = yearTimeline(rows, today, { href });
  if (!t.lanes.length) return <p className="ops-empty pg-empty">Nothing on the calendar in the next 12 months.</p>;
  const LINE = 30;
  return (
    <section className="pg-year" aria-label="The year ahead">
      <p className="pg-year-key">
        <span><i className="k-bar" />A program, first session to last</span>
        <span><i className="k-dots" />A session that repeats</span>
        <span><i className="k-one" />A one-off</span>
        <span><i className="k-today" />Today</span>
      </p>
      <div className="pg-year-scroll">
        <div className="pg-year-grid">
          <div className="pg-year-row head">
            <div className="lab"><small>{years(t)}</small></div>
            <div className="plot">
              {t.months.map(m => <span key={m.start} className={`mon${m.year && m.start !== t.from ? ' newyear' : ''}`} style={{ left: `${m.left}%`, width: `${m.width}%` }}>{m.name}</span>)}
            </div>
          </div>
          <div className="pg-year-row busy">
            <div className="lab"><b>How busy</b><small>programs each week; darker means 4+</small></div>
            <div className="plot">
              {t.weeks.map(w => <i key={w.start} className={`wk${w.count >= 4 ? ' hi' : ''}`} style={{ left: `${w.left}%`, width: `${w.width}%`, height: `${Math.round((w.count / t.busiest) * 100)}%` }}
                title={`Week of ${w.start}: ${word(w.count)}${w.count ? ` (${w.names.join(', ')})` : ''}`} />)}
            </div>
          </div>
          <div className="pg-year-body">
            <div className="pg-year-bands" aria-hidden="true">
              {t.months.map((m, i) => i % 2 ? <i key={m.start} style={{ left: `${m.left}%`, width: `${m.width}%` }} /> : null)}
              {t.today != null && <b className="today" style={{ left: `${t.today}%` }} />}
            </div>
            {t.lanes.map(l => (
              <div key={l.key} className={`pg-year-row lane g-${l.key}`}>
                <div className="lab"><b>{l.name}</b></div>
                <div className="plot" style={{ height: l.lines * LINE + 10 }}>
                  {l.items.map(it => {
                    const top = 5 + it.line * LINE;
                    if (it.kind === 'dots') return (
                      <div key={it.key} className="dots" style={{ top }}>
                        <span className="name" style={{ left: `${it.labelLeft}%` }}>{it.name}<small>{it.dates.length} sessions</small></span>
                        {it.dots.map(d => <a key={d.date} className={`dot${d.date < today ? ' past' : ''}`} href={d.href || undefined} style={{ left: `${d.left}%` }} title={`${d.title} · ${d.date}`} />)}
                      </div>);
                    const label = <span className="name">{it.name}{!it.noDates && <small>{it.when}</small>}</span>;
                    const title = `${it.name} · ${it.when}${it.sessions > 1 ? ` · ${it.sessions} sessions` : ''}`;
                    return (
                      <a key={it.key} href={it.href || undefined} title={title} className={`it ${it.kind}${it.past ? ' past' : ''}${it.running ? ' on' : ''}`}>
                        <i className="mark" style={{ top, left: `${it.left}%`, width: it.kind === 'bar' ? `${it.width}%` : undefined }}>{it.inside && label}</i>
                        {!it.inside && <span className={`out ${it.side}`} style={{ top, left: `${it.labelLeft}%` }}>{label}</span>}
                      </a>);
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="pg-year-phone">The year view needs a wider screen. On a phone, use <a href="/ops/programs">By program</a>.</p>
    </section>
  );
}
