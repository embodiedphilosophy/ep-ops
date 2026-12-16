import { funnelOf, pushesOf, calendarOf, AFTER, goalLine } from '@/lib/ops/promotionstep';
import { foundationOf } from '@/lib/ops/foundation';

// Steps 7–8 · Promotion, delivery and after (board PDFunnel): the funnel, what going live pushes to, the launch calendar, and what's easy to forget afterwards.
// The launch, student emails and recordings are edited in the forms below, which stay as they were.
export default function Promotion({ entry, mods, plan, launch, tag, lp, teachers, tasks }) {
  const f = foundationOf(entry || {}), steps = launch?.steps || [];
  const funnel = funnelOf(f), cal = calendarOf({ plan, steps, start: plan?.start });
  const pushes = pushesOf({ n: mods.length || f.modules || 0, plan, entry, lp, tag, launch, steps, teachers, tasks, f });
  return (
    <div className="pm">
      <div className="pm-row">
        <section className="pf-panel pm-funnel"><div className="pm-hd"><h2>The funnel</h2><span>{goalLine(f)}</span></div>
          {funnel.map(l => <div key={l.label} className="pm-layer"><div style={{ width: `${l.w}%`, background: l.bg, color: l.fg }}>{l.label}</div></div>)}
          <span className="pm-note">Once live, each layer fills with real numbers from Ads, the website and Kit, so you can see where people drop off.</span></section>
        <section className="pf-panel pm-push"><h2>Go live pushes to</h2>
          {pushes.map(p => <div key={p.name} className="pm-line"><span><b>{p.name}</b><br /><span className="pm-sub">{p.text}</span></span><span className="pm-chip">{p.chip}</span></div>)}</section>
      </div>
      <section className="pf-panel pm-cal"><div className="pm-hd"><h2>Launch calendar</h2><span>Built backward from the window dates · every piece editable</span></div>
        {cal.cols.length > 0 ? <div className="pm-cols">{cal.cols.map(c => (
          <div key={c.name} className="pm-col"><div><b>{c.name}</b><br /><span className="pm-sub">{c.sub}</span></div>
            {c.items.slice(0, 4).map((x, i) => <span key={`${x}${i}`} className="pm-node">{x}</span>)}
            {c.items.length > 4 && <span className="pm-more">+ {c.items.length - 4} more</span>}</div>))}</div>
          : <p className="pm-note">This program has no dates yet.</p>}
        {cal.suggested && cal.cols.length > 0 && <span className="pm-note">Suggested from the Course playbook. Start a launch below to make these real.</span>}</section>
      <section className="pm-after"><b>After the program · easy to forget</b>{AFTER.map(a => <span key={a}>{a}</span>)}</section>
    </div>);
}
