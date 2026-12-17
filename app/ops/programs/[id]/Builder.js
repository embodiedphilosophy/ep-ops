// Program Design, the builder's pieces (EP Ops 2 boards C, D and the step rail): the view tabs, the step rail, the tree and Connections.
// All of it is drawn from the readiness checks and records the program page already reads (lib/ops/programtree.js); nothing is saved here.
import { railNote } from '@/lib/ops/programtree';

export function ViewTabs({ base, view }) {
  const tabs = [['tree', 'Tree'], ['connections', 'Connections'], ['timeline', 'Timeline'], ['checklist', 'Checklist']];
  return (
    <div className="pd-seg" role="tablist" aria-label="View">
      {tabs.map(([k, l]) => <a key={k} role="tab" href={`${base}?view=${k}`} className={view === k ? 'on' : undefined} aria-selected={view === k}>{l}</a>)}
    </div>);
}

export function Legend() {
  return (
    <div className="pd-legend">
      <span>● <span className="g">Done</span></span><span className="o">● In progress or late</span><span className="n">● To do</span><span>→ where it goes in Ops</span>
    </div>);
}

// The rail down the left: Overview, then Steps 0 to 8. Done is Pine with a tick, the first step not done is Terra, the rest are grey.
export function Rail({ base, steps, nowN, current, onOverview, locked = false, noOverview = false }) {
  const items = [{ k: 'ov', href: `${base}?view=tree`, name: 'Overview', note: 'Tree and connections', cls: 'sel', mark: '★', cur: onOverview }]
    .concat(steps.map(s => ({ k: s.n, href: `${base}?step=${s.n}`, name: s.name, note: s.note ?? railNote(s), off: !!s.off, cls: s.state === 'done' ? 'done' : s.n === nowN ? 'now' : s.state === 'soon' ? 'soon' : 'todo',
      mark: s.state === 'done' ? '✓' : String(s.n), cur: current === s.n })));
  if (noOverview) items.shift();
  else if (locked) items[0].cls = 'todo'; // the Overview has nothing to show before the program exists
  return (
    <nav aria-label="Build this program" className="pd-rail">
      {items.map((it, i) => {
        const inner = (<>
          <span className="dot" aria-hidden="true">{it.mark}</span>
          <span className="lab"><b>{it.name}</b><span>{locked ? (it.cur ? 'You are here' : 'After you save') : it.note}</span></span>
          {i < items.length - 1 && <span className="line" aria-hidden="true" />}
        </>);
        // Before the program exists the steps can't be opened yet: same rail, same look, no links
        return locked || it.off ? <span key={it.k} className={`${it.cls} pd-locked`} aria-current={it.cur ? 'step' : undefined}>{inner}</span>
          : <a key={it.k} href={it.href} className={it.cls} aria-current={it.cur ? 'page' : undefined}>{inner}</a>;
      })}
    </nav>);
}

const STROKE = { done: ['#20302A', 2.2], now: ['#B98A3E', 2.2], late: ['#B98A3E', 2.2], todo: ['#D6CDBB', 1.5], soon: ['#D6CDBB', 1.5] };

export function Tree({ base, title, sub, steps }) {
  const n = steps.length, H = n * 96 + 12, cy = H / 2;
  return (
    <section className="pg-card pd-treecard">
      <div className="pd-tree" style={{ height: H }}>
        <svg width="420" height={H} aria-hidden="true">
          {steps.map((s, i) => { const y = 54 + 96 * i, [c, w] = STROKE[s.state === 'todo' && s.late ? 'late' : s.state];
            return <g key={s.n}><path d={`M150 ${cy} C 178 ${cy}, 178 ${y}, 204 ${y}`} fill="none" stroke={c} strokeWidth={w} /><line x1="384" y1={y} x2="404" y2={y} stroke={c} strokeWidth="1.5" /></g>; })}
        </svg>
        <div className="pd-root" style={{ top: cy - 60 }}><span className="k">PROGRAM</span><span className="serif t">{title}</span><span className="d">{sub}</span></div>
        {steps.map((s, i) => (
          <div key={s.n}>
            <a href={`${base}?step=${s.n}`} className={`pd-step ${s.state}${s.state === 'todo' && s.late ? ' late' : ''}`} style={{ top: 30 + 96 * i }}>
              <span className="nm"><span className="sub">Step {s.n}</span><br /><b>{s.name}</b></span>
              {s.state === 'done' ? <span className="pill ready">Done</span> : s.state === 'now' ? <span className="pill soon">Now</span>
                : <span className="mute">{s.state === 'soon' ? 'coming soon' : 'to do'}</span>}
            </a>
            <div className="pd-pieces" style={{ top: 8 + 96 * i }}>
              {s.state === 'soon' ? <span className="pd-later">Built in a later update. Until then, nothing for this step is lost: the pieces it will hold are made on other pages.</span>
                : s.pieces.map(p => (
                  <span key={p.label} className={`pd-piece ${p.state}`}><span className="dot" />{p.label}
                    {p.to && (p.to.href ? <a className={`go ${p.to.tone}`} href={p.to.href}>→ {p.to.label}</a> : <span className={`go ${p.to.tone}`}>→ {p.to.label}</span>)}</span>))}
            </div>
          </div>))}
      </div>
    </section>);
}

export const TreeNote = () => (
  <section className="pd-note">Every piece is made here once and sent on. The arrow says where it lands: a social post appears in Social Media waiting for approval, a task in Today, an email in Kit. Pieces with no arrow stay on this program. Click a step, in the tree or the rail, to work on it.</section>);

// Connections: the program in the middle, every place it writes to or reads from around it, outside tools dashed below.
// left / right: [{ name, href, line1, line2, tone }]; outside: [{ name, line }]
export function Connections({ title, left, right, outside }) {
  const W = 1080, CX = 540, rows = Math.max(left.length, right.length), H = Math.max(720, rows * 92 + 168);
  const midY = 300, outTop = 650, bw = 168, gap = 182, x0 = Math.round(CX - ((outside.length - 1) * gap) / 2 - bw / 2);
  const card = (c, x, y) => (
    <a key={c.name} href={c.href} className={`pg-card pd-conn ${c.tone}`} style={{ left: x, top: y }}>
      <b>{c.name}</b><br /><span className="l1">{c.line1}</span>{c.line2 && <> <span className="sub l2">· {c.line2}</span></>}
    </a>);
  return (
    <section className="pg-card pd-conncard">
      <div className="pd-graph" style={{ height: H, minWidth: W }}>
        <svg width={W} height={H} aria-hidden="true">
          {left.map((c, i) => { const y = 48 + 92 * i; return <path key={c.name} d={`M230 ${y} C 330 ${y}, 330 ${midY}, 400 ${midY}`} fill="none" stroke="#C9BFAD" strokeWidth="1.5" />; })}
          {right.map((c, i) => { const y = 48 + 92 * i; return <path key={c.name} d={`M850 ${y} C 750 ${y}, 750 ${midY}, 680 ${midY}`} fill="none" stroke="#C9BFAD" strokeWidth="1.5" />; })}
          {outside.map((o, i) => { const x = x0 + gap * i + bw / 2; return <path key={o.name} d={`M${CX} 370 C ${CX} 450, ${x} 590, ${x} ${outTop}`} fill="none" stroke="#D6CDBB" strokeWidth="1.5" strokeDasharray="4 4" />; })}
        </svg>
        {left.map((c, i) => card(c, 0, 20 + 92 * i))}
        {right.map((c, i) => card(c, 850, 20 + 92 * i))}
        {outside.map((o, i) => <div key={o.name} className="pd-out" style={{ left: x0 + gap * i, top: outTop, width: bw }}><b>{o.name}</b><br /><span className="sub">{o.line}</span></div>)}
        <div className="pd-hub"><span className="k">PROGRAM · ONE SOURCE OF TRUTH</span><span className="serif t">{title}</span><span className="d">Title, dates, teacher, words and pictures live here. Everything around it reads from it.</span></div>
        <span className="pd-cap" style={{ left: 250, top: -2 }}>Programming, Website, Today</span>
        <span className="pd-cap" style={{ right: 250, top: -2 }}>Marketing, Content, Support</span>
        <span className="pd-cap" style={{ left: 480, top: outTop - 26 }}>Outside Ops</span>
      </div>
    </section>);
}

export const ConnectionNotes = () => (
  <div className="pd-notes">
    <section className="pg-card"><b>The rule</b><br />A fact about this program is typed here once. Other places show it and link back. If someone changes the title in Campaigns or the teacher in Teacher Outreach, they are sent here to do it.</section>
    <section className="pg-card"><b>Course Library is linked, not absorbed</b><br />The program offers its title, description and price to its Library entry. The entry is still edited in Course Library, which also holds courses that never had a program.</section>
  </div>);
