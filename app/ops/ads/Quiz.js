'use client';
import { useEffect, useState } from 'react';

// Ads › Quiz. The numbers come from /api/ops/ads-quiz (lib/ops/reportdata.js quizPicture); this file only lays them out. Counts always sit beside percentages, a small group is called early, and a cell
// of a two-way table with fewer than 5 people says "fewer than 5" instead of a number.
const PERIODS = [['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year'], ['all', 'All time']];
const num = n => (n || 0).toLocaleString('en-US');
const share = (a, b) => b > 0 ? Math.round((a / b) * 100) : 0;
const weekName = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const monthName = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

// "up 12% from 70 in the 90 days before": always the earlier count, and a flag when either side is too small to read a trend into
const change = (now, prev, p, min) => {
  if (!p.hasPrev) return '';
  if (!prev) return now ? `none in ${p.prevLabel}` : '';
  const d = share(now - prev, prev), word = d === 0 ? `no change from ${num(prev)}` : `${d > 0 ? 'up' : 'down'} ${Math.abs(d)}% from ${num(prev)}`;
  return `${word} in ${p.prevLabel}${Math.min(now, prev) < min ? ' (early)' : ''}`;
};
function Cell({ c }) {
  if (c.count === null) return <td className="qz-hid" title="Fewer than 5 people, so the number is not shown">fewer than 5</td>;
  return <td className="num" style={{ background: `color-mix(in srgb, var(--pine) ${Math.min(32, Math.round(c.pct * 0.45))}%, transparent)` }}>{Math.round(c.pct)}% <span className="sub">({c.count})</span></td>;
}
function Cross({ t, rowHead, label }) {
  if (!t.rows.length || !t.cols.length) return <p className="sub">Nothing to compare yet.</p>;
  return (
    <div className="ads-scroll" tabIndex={0} role="region" aria-label={`${label}, scrolls sideways on a small screen`}>
      <table className="ads-table qz-cross"><thead><tr><th scope="col">{rowHead}</th>{t.cols.map(c => <th scope="col" key={c.key}>{c.answer}</th>)}</tr></thead>
        <tbody>{t.rows.map(r => (
          <tr key={r.key}><th scope="row">{r.name} <span className="sub">({num(r.base)})</span></th>{r.cells.map(c => <Cell key={c.key} c={c} />)}</tr>))}</tbody></table>
    </div>);
}
function Rows({ rows, total, prevTotal, p }) {
  return (
    <div className="qz-rows">{rows.map(a => (
      <div key={a.key} className="qz-row"><span className="n">{a.label || a.answer}</span>
        <span className="ads-bar" aria-hidden="true"><span style={{ width: `${Math.max(2, share(a.now, total))}%` }} /></span>
        <span className="v">{num(a.now)} · {share(a.now, total)}%</span>
        {p.hasPrev && <span className="sub">{a.prev ? `was ${share(a.prev, prevTotal)}% (${num(a.prev)}) in ${p.prevLabel}` : a.now ? `none in ${p.prevLabel}` : ''}</span>}
      </div>))}</div>);
}
function Early({ n, min }) { return n < min ? <span className="ads-pill calm" title={`Fewer than ${min} people, so don’t read a trend into this`}>Early: fewer than {min} people</span> : null; }

function Question({ q, p, open, min }) {
  const top = q.answers[0];
  return (
    <details className="qz-q" open={open}>
      <summary><span className="t">{q.label}</span><span className="sub">{q.total.now ? `${num(q.total.now)} ${q.total.now === 1 ? 'person' : 'people'}${top ? ` · most common: “${top.answer}”` : ''}` : 'No answers in this period'}</span></summary>
      <div className="qz-body">
        {q.total.now > 0 ? (<>
          <p className="sub">{num(q.total.now)} {q.total.now === 1 ? 'person' : 'people'} answered{q.multi ? '. They could choose more than one, so the counts add up to more than that' : ''}. <Early n={q.total.now} min={min} /></p>
          <Rows rows={q.answers.filter(a => a.now > 0 || a.prev > 0)} total={q.total.now} prevTotal={q.total.prev} p={p} />
          <details className="qz-cross-d"><summary>How each result answered</summary>
            <p className="sub">Each row is the people who got that result (their number in brackets); each cell is the share of them who gave that answer, with the count beside it. A cell with fewer than 5 people is hidden.</p>
            <Cross t={q.cross} rowHead="Their result" label={`${q.label}, by result`} />
          </details>
        </>) : <p className="ops-empty">Nobody answered this in {p.thisLabel}.</p>}
      </div>
    </details>);
}

function Weeks({ weeks }) {
  const max = Math.max(1, ...weeks.map(w => w.count)), W = 360, H = 170, base = 140, bw = 22, step = 30;
  const total = weeks.reduce((n, w) => n + w.count, 0);
  return (
    <div>
      <svg className="qz-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`People who finished the quiz each week, the last 12 weeks: ${weeks.map(w => `week of ${weekName(w.start)}, ${w.count}`).join('; ')}.`}>
        <line x1="0" x2={W} y1={base} y2={base} className="axis" />
        {weeks.map((w, i) => { const h = Math.round((w.count / max) * 110), x = i * step + 4; return (
          <g key={w.start}><rect x={x} y={base - h} width={bw} height={Math.max(h, w.count ? 2 : 0)} rx="3" className={w.current ? 'bar now' : 'bar'} />
            <text x={x + bw / 2} y={base - h - 4} textAnchor="middle" className="val">{w.count}</text>
            {i % 2 === 0 && <text x={x + bw / 2} y={base + 14} textAnchor="middle" className="lab">{weekName(w.start)}</text>}</g>); })}
      </svg>
      <p className="sub">The last 12 weeks, Monday to Sunday (New York days); the paler bar is this week so far. {num(total)} {total === 1 ? 'person' : 'people'} in all.</p>
      <details className="qz-cross-d"><summary>See the numbers</summary>
        <div className="ads-scroll"><table className="ads-table qz-narrow"><thead><tr><th scope="col">Week starting</th><th scope="col">People who finished</th></tr></thead>
          <tbody>{weeks.map(w => <tr key={w.start}><th scope="row">{weekName(w.start)}{w.current ? ' (so far)' : ''}</th><td className="num">{num(w.count)}</td></tr>)}</tbody></table></div>
      </details>
    </div>);
}

function Tally({ title, t, p }) {
  if (!t) return null;
  return (
    <div className="qz-tally"><h3>{title}</h3>
      {t.rows.every(r => r.now === 0) ? <p className="sub">Nobody in this period.</p> : <Rows rows={t.rows} total={p.people.now} prevTotal={p.people.prev} p={p} />}
      {t.other && <p className="sub">And {num(t.other.people)} {t.other.people === 1 ? 'person' : 'people'} from {t.other.kinds} other{t.other.kinds === 1 ? '' : 's'}, each smaller than the ones above.</p>}
    </div>);
}

export default function Quiz({ f }) {
  const [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => {
    setD(null); setErr('');
    fetch(`/api/ops/ads-quiz?f=${f}`).then(r => r.json().then(j => setD(j))).catch(() => setErr('Couldn’t read the quiz answers just now. Try again in a moment.'));
  }, [f]);
  const chips = (
    <nav className="qz-chips" aria-label="Quiz period">{PERIODS.map(([k, l]) => <a key={k} href={`/ops/ads?view=quiz&f=${k}`} aria-current={k === f ? 'page' : undefined}>{l}</a>)}</nav>);
  if (err) return <div className="ads qz"><section className="ads-panel">{chips}<p className="hint err" role="alert">{err}</p></section></div>;
  if (!d) return <div className="ads qz"><section className="ads-panel">{chips}<p className="ops-empty">Reading the quiz answers…</p></section></div>;
  if (d.connected === false) return <div className="ads qz"><section className="ads-panel" aria-label="The quiz"><h2>The quiz</h2><p className="ads-mode" role="status"><b>The Practice Report isn’t connected yet.</b> {d.todo} Everything else in Ads still works.</p></section></div>;
  if (d.error || d.ok === false) return <div className="ads qz"><section className="ads-panel" aria-label="The quiz">{chips}<p className="hint err" role="alert">{d.error || 'The quiz answers couldn’t be read just now.'}</p>{d.todo && <p className="sub">{d.todo}</p>}</section></div>;
  const min = d.thresholds.MIN_QUIZ, now = d.people.now, prev = d.people.prev;
  const started = d.funnel?.find(x => x.key === 'Quiz Started'), email = d.funnel?.find(x => x.key === 'Email Submitted');
  const top = d.rasas[0], srcs = d.from.source?.rows || [], src = srcs[0], srcTied = src ? srcs.filter(x => x.now === src.now).length : 0, topTied = top ? d.rasas.filter(x => x.now === top.now).length : 0;
  const cards = [
    ['People who finished the quiz', num(now), [change(now, prev, d, min), now < min ? 'Early: fewer than ' + min + ' people' : ''].filter(Boolean).join(' · ') || d.thisLabel],
    ['Started and went on to give their email', started ? `${num(started.now)} → ${num(email?.now)}` : 'Not available', started ? (started.now ? `${share(email?.now, started.now)}% of those who started${d.hasPrev && started.prev ? ` · was ${share(email?.prev, started.prev)}% (${num(email?.prev)} of ${num(started.prev)}) ${d.prevLabel.replace(/^the /, 'in the ')}` : ''}` : 'Nobody started in this period') : 'The quiz’s visit records could not be read'],
    ['Most common result', top && top.now ? (topTied > 1 ? `${topTied} results level` : top.name) : 'None yet', top && top.now ? `${topTied > 1 ? 'each ' : ''}${share(top.now, now)}% (${num(top.now)} of ${num(now)})${topTied === 1 && d.hasPrev && prev ? ` · was ${share(top.prev, prev)}% (${num(top.prev)} of ${num(prev)})` : ''}` : ''],
    ['Most common source', src && src.now ? (srcTied > 1 ? `${srcTied} sources level` : src.key === '' ? 'No source tag' : src.label) : 'None yet', src && src.now ? `${srcTied > 1 ? 'each ' : ''}${share(src.now, now)}% (${num(src.now)} of ${num(now)})${src.key === '' && srcTied === 1 ? ' · where they came from is not recorded' : ''}` : ''],
  ];
  return (
    <div className="ads qz">
      <section className="ads-panel" aria-label="The quiz, at a glance">
        <div className="ph"><div><h2>Who takes the quiz</h2><p className="sub">{d.period}{d.prevPeriod ? `, compared with ${d.prevPeriod}` : ''}. Counts only: nobody’s own answers are shown, only how many people gave each.</p></div></div>
        {chips}
        {d.problems.length > 0 && <p className="ads-mode warn" role="status">{d.timedOut ? 'Some of this took too long to read. ' : 'Some of this couldn’t be read just now: '}{d.problems.join(', ')}. The rest is below; reload in a moment to try again.</p>}
        {now === 0 ? <p className="ops-empty">{d.f === 'all' ? 'Nobody has finished the quiz yet.' : `Nobody finished the quiz in ${d.thisLabel}.`} {d.f !== 'all' && 'Try a longer period.'}</p> : (
          <ul className="qz-cards" aria-label="At a glance">{cards.map(([l, v, s]) => <li key={l}><span className="l">{l}</span><span className="v">{v}</span><span className="d">{s}</span></li>)}</ul>)}
      </section>

      <section className="ads-panel" aria-label="What stands out">
        <div className="ph"><div><h2>What stands out</h2><p className="sub">Short statements made by the page from the numbers below. They only restate counts; they don’t say why.</p></div></div>
        {d.statements.length > 0 ? <ul className="qz-says">{d.statements.map((s, i) => <li key={i}>{s}</li>)}</ul> : <p className="ops-empty" role="status">{d.statementsNote || 'Not enough people yet to say much.'}</p>}
      </section>

      {now > 0 && <>
        <section className="ads-panel" aria-label="The results">
          <div className="ph"><div><h2>The results</h2><p className="sub">Each person’s result is one of eight, with a second one close behind. {num(now)} {now === 1 ? 'person' : 'people'} in {d.thisLabel}. <Early n={now} min={min} /></p></div></div>
          <Rows rows={d.rasas.filter(r => r.now > 0 || r.prev > 0).map(r => ({ key: r.key, label: r.name, now: r.now, prev: r.prev }))} total={now} prevTotal={prev} p={d} />
          {d.second && (<>
            <h3>The second result</h3>
            <p className="sub">{num(d.second.people.now)} {d.second.people.now === 1 ? 'person has' : 'people have'} one.</p>
            <Rows rows={d.second.second.filter(r => r.now > 0).map(r => ({ key: r.key, label: r.name, now: r.now, prev: r.prev }))} total={d.second.people.now || 1} prevTotal={d.second.people.prev} p={d} />
            <h3>The most common pairs</h3>
            {d.second.pairs.length ? <ol className="qz-pairs">{d.second.pairs.map(x => <li key={x.first + x.second}><span>{x.firstName} <span className="sub">then</span> {x.secondName}</span><b>{num(x.count)} · {share(x.count, now)}%</b></li>)}</ol> : <p className="sub">No pair has 5 or more people yet.</p>}
            {d.second.hiddenPairs > 0 && <p className="sub">{d.second.hiddenPairs} other pair{d.second.hiddenPairs === 1 ? ' has' : 's have'} fewer than 5 people each, so {d.second.hiddenPairs === 1 ? 'it is' : 'they are'} not listed.</p>}
          </>)}
        </section>

        <section className="ads-panel" aria-label="Every question">
          <div className="ph"><div><h2>Every question</h2><p className="sub">What people answered, and under each question how each result answered it. Open a question to see it.</p></div></div>
          {d.questions.map((q, i) => <Question key={q.key} q={q} p={d} open={i < 2} min={min} />)}
          {d.columns.missing.length > 0 && <p className="sub qz-more">The quiz asks {d.columns.missing.length} more question{d.columns.missing.length === 1 ? '' : 's'} ({d.columns.missing.map(m => m.toLowerCase()).join('; ')}) that this page can’t read yet. A director can switch {d.columns.missing.length === 1 ? 'it' : 'them'} on once: it is the optional step under “Practice Report: one-time setup” in the handoff notes.</p>}
          {d.questions.length === 0 && <p className="ops-empty">No question could be read.</p>}
        </section>

        <section className="ads-panel" aria-label="Over time">
          <div className="ph"><div><h2>Over time</h2><p className="sub">How many people finish the quiz each week, and the mix of results month by month.</p></div></div>
          {d.weeks ? <Weeks weeks={d.weeks} /> : <p className="ops-empty">The weekly counts couldn’t be read just now.</p>}
          {d.months && (<>
            <h3>Results by month</h3>
            <p className="sub">Each cell is the share of that month’s people, with the count beside it; a cell with fewer than 5 people is hidden.</p>
            <div className="ads-scroll" tabIndex={0} role="region" aria-label="Results by month, scrolls sideways on a small screen">
              <table className="ads-table qz-cross"><thead><tr><th scope="col">Month</th><th scope="col">People</th>{d.months[0].cells.map(c => <th scope="col" key={c.key}>{c.name}</th>)}</tr></thead>
                <tbody>{d.months.map(m => <tr key={m.month}><th scope="row">{monthName(m.month)}</th><td className="num">{num(m.total)}</td>{m.cells.map(c => <Cell key={c.key} c={c} />)}</tr>)}</tbody></table>
            </div>
          </>)}
        </section>

        <section className="ads-panel" aria-label="Where they come from">
          <div className="ph"><div><h2>Where they come from</h2><p className="sub">The tags on the link they arrived from (people who didn’t come through a tagged link show as “No tag”), their country, and the device they started the quiz on.</p></div></div>
          <div className="qz-grid">
            <Tally title="Source" t={d.from.source} p={d} />
            <Tally title="Medium" t={d.from.medium} p={d} />
            <Tally title="Campaign" t={d.from.campaign} p={d} />
            <Tally title="Referring site" t={d.from.ref} p={d} />
            <Tally title="Country" t={d.from.country} p={d} />
            {d.device && <div className="qz-tally"><h3>Device</h3><p className="sub">People who started the quiz (from its visit records).</p><Rows rows={d.device.filter(x => x.now > 0 || x.prev > 0)} total={d.device.reduce((n, x) => n + x.now, 0) || 1} prevTotal={d.device.reduce((n, x) => n + x.prev, 0)} p={d} /></div>}
          </div>
          {d.from.mix && d.from.mix.rows.length > 0 && (<>
            <h3>Which results come from which sources</h3>
            <p className="sub">The five biggest sources. Each cell is the share of that source’s people who got the result, with the count beside it; a cell with fewer than 5 people is hidden.</p>
            <Cross t={d.from.mix} rowHead="Source" label="Results by source" />
          </>)}
          {d.funnel && (<>
            <h3>Along the way</h3>
            <p className="sub">Visitors (counted once each) who reached each step, from the quiz’s visit records. Not everyone who starts has the records switched on, so these can differ a little from the finished count above.</p>
            <Rows rows={d.funnel} total={d.funnel[0]?.now || 1} prevTotal={d.funnel[0]?.prev || 0} p={d} />
          </>)}
        </section>
      </>}
    </div>);
}
