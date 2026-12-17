import { kindKey } from '@/lib/ops/adscalendar';

// The strip's grid rows: the day numbers are row 1, then one row for each line of each lane
const stripRows = strip => { let row = 1; return strip.lanes.flatMap(l => Array.from({ length: l.lines }, (_, line) => ({ lane: l.name, line, row: ++row, bars: l.bars.filter(b => b.line === line) }))); };

// "Ads this month": one bar per campaign across the month (filled = running), from monthStrip() in lib/ops/marketing.js.
// Shared by the Marketing Calendar (a server page) and the Email calendar (in the browser), so it has no state of its own.
export default function AdsStrip({ strip, title = 'Ads this month' }) {
  if (!strip || !strip.lanes.length) return null;
  return (
    <section className="mk-strip" aria-label={title}>
      <div className="mk-row" style={{ marginBottom: 10 }}>
        <h2 className="mk-h3">{title}</h2>
        <span className="mk-key"><span><i className="run" />running</span><span><i />planned</span><span><i className="prop" />dates not fixed</span><a href="/ops/campaigns">All campaigns →</a></span>
      </div>
      <div className="grid" style={{ '--days': strip.days }}>
        {[1, 5, 10, 15, 20, 25, 30].filter(d => d <= strip.days).map(d => <span key={d} className="dn" style={{ gridRow: 1, gridColumn: d + 1 }}>{d}</span>)}
        {stripRows(strip).flatMap(({ lane, line, row, bars }) => [
          <span key={`${lane}-${line}`} className="ln" style={{ gridRow: row }}>{line === 0 ? lane : ''}</span>,
          ...bars.map(b => (
            <a key={b.row} className={`mk-bar k-${kindKey(b.kind)}${b.running ? ' run' : ''}${b.proposed ? ' prop' : ''}`} style={{ gridRow: row, gridColumn: `${b.a + 1} / ${b.b + 2}` }}
              href={`/ops/campaigns?view=calendar#r${b.row}`} title={`${b.campaign} · ${b.starts || 'running'} to ${b.ends || 'evergreen'}`}>
              {b.campaign}{b.more ? ' →' : ''}
            </a>)),
        ])}
      </div>
    </section>);
}
