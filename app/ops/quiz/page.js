import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { loadQuiz, quizFilter, QUIZ_DAYS } from '@/lib/ops/quizadmin';
import QuizReturn from './QuizReturn';
import './quiz.css';

export const dynamic = 'force-dynamic';

// Quiz: the Practice Report quiz's own dashboard (what report.embodiedphilosophy.com/admin shows), as its own place. Directors and the Ads role, as Ads › Quiz was.
// Read only. The numbers come from the quiz site (lib/ops/quizadmin.js); this file only lays them out. Counts only, never anyone's own answers.
const pct = x => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : '–');
const rate = (a, b) => (b ? pct(a / b) : '–');
const secs = s => (s == null ? '–' : s < 90 ? `${Math.round(s)}s` : `${(s / 60).toFixed(1)}m`);
const FAMS = [['new', 'New'], ['read', 'Read a little'], ['studied', 'Studied'], ['teacher', 'With a teacher']];
const WHERE = { offers: 'Before the report', mid: 'Inside the report', end: 'End of the report', pay: 'Membership page', report: 'Report' };
const PLAN = { reset: 'Meditation Pass, monthly (free week)', annual: 'Meditation Pass, annual', wisdom: 'Wisdom School' };
const EVENT = { 'Pay Viewed': 'Opened the membership page', 'Checkout Started': 'Went to checkout', 'Offers Skipped': 'Skipped the offers', 'PDF Downloaded': 'Downloaded the PDF' };

function Bars({ title, sub, rows, base }) {
  return (
    <section className="qa-card">
      <h3>{title}{sub ? <span> · {sub}</span> : null}</h3>
      {rows.length === 0 ? <p className="ops-empty">No answers yet.</p> : rows.map(r => (
        <div className="qa-li" key={r.label}>
          <span>{r.label}</span>
          <span className="qa-meter" aria-hidden="true"><i style={{ width: `${base ? Math.min(100, (r.count / base) * 100) : 0}%` }} /></span>
          <span className="qa-n">{base ? pct(r.count / base) : r.count}<small>{r.count}</small></span>
        </div>))}
    </section>);
}

export default async function Page({ searchParams }) {
  const user = await opsUser(canAds);
  const f = quizFilter((await searchParams) || {});
  const link = patch => {
    const next = { ...f, ...patch };
    const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
    if (next.days === 30) qs.delete('days');
    const s = qs.toString();
    return `/ops/quiz${s ? `?${s}` : ''}`;
  };
  const filtered = !!(f.source || f.campaign || f.content || f.device);
  const got = await loadQuiz(f);
  const shell = children => (
    <Shell user={user} current="quiz" eyebrow={`Marketing · Practice Report · last ${f.days === 365 ? 'year' : `${f.days} days`}`} title="Practice Report"
      desc="Where people stop, where they come from, what they buy and who they are. Visitors are browser sessions; leads are people who gave their email. Counts only, never anyone’s own answers.">
      <nav className="ops-filters qa-bar" aria-label="Period">
        {QUIZ_DAYS.map(d => <a key={d} href={link({ days: d })} aria-current={f.days === d ? 'page' : undefined}>{d === 365 ? '1 year' : `${d} days`}</a>)}
        {filtered && <a className="qa-clear" href={link({ source: undefined, campaign: undefined, content: undefined, device: undefined })}>Showing only {[f.source, f.campaign, f.content, f.device].filter(Boolean).join(' · ')} ✕</a>}
      </nav>
      {children}
    </Shell>);

  if (!got.connected) return shell(<p className="qa-note" role="status"><b>The quiz isn’t connected yet.</b> {got.todo}</p>);
  if (!got.ok) return shell(<p className="qa-note" role="alert">{got.error}</p>);

  const d = got.data, F = d.funnel, A = d.audience;
  const visitors = F[0]?.sessions ?? 0, at = s => F.find(x => x.step === s)?.sessions ?? 0;
  // The three biggest drops between screens before the email: the first places to rewrite
  const preEmail = F.slice(1, F.findIndex(x => x.step === 'email') + 1);
  const hot = new Set(preEmail.filter(x => x.dropFromPrev > 0).sort((a, b) => b.dropFromPrev - a.dropFromPrev).slice(0, 3).map(x => x.step));
  const roleNames = [...new Set(d.rolesByFam.map(r => r.role))];
  // Two-way cells under 5 people are not shown in Ops (the same rule as the rest of Ops)
  const cell = (role, fam) => { const n = d.rolesByFam.filter(r => r.role === role && r.fam === fam).reduce((s, r) => s + r.count, 0); return n === 0 ? '' : n < 5 ? 'under 5' : n; };

  return shell(<>
    <div className="qa-kpis">
      <div><span>Visitors</span><b>{visitors}</b></div>
      <div><span>Started</span><b>{at('q0')}</b><small>{rate(at('q0'), visitors)} of visitors</small></div>
      <div><span>Reached email</span><b>{at('email')}</b><small>{rate(at('email'), at('q0'))} of starters</small></div>
      <div><span>Leads</span><b>{d.leads ?? at('about')}</b><small>{rate(d.leads ?? at('about'), at('email'))} of the email screen</small></div>
      <div><span>Saw an offer</span><b>{d.offerSeen ?? at('pay')}</b>{d.leads != null && <small>{rate(d.offerSeen, d.leads)} of leads</small>}</div>
      <div><span>Checkouts</span><b>{d.checkouts ?? d.offer.filter(o => o.name === 'Checkout Started').reduce((s, o) => s + o.sessions, 0)}</b>{d.offerSeen != null && <small>{rate(d.checkouts, d.offerSeen)} of those who saw an offer</small>}</div>
    </div>

    <QuizReturn days={f.days} />

    <h2 className="ops-sub">Where people stop</h2>
    <p className="qa-lede">Each screen in order. Highlighted rows are the three biggest drops before the email screen: the first places to rewrite. A long median time or many back taps usually means a question is confusing.</p>
    <div className="qa-scroll"><table className="qa-table">
      <thead><tr><th>Screen</th><th className="n">Reached</th><th>Of visitors</th><th className="n">Drop from previous</th><th className="n">Left here</th><th className="n">Median time</th><th className="n">Back taps</th></tr></thead>
      <tbody>{F.map(r => (
        <tr key={r.step} className={hot.has(r.step) ? 'qa-hot' : undefined}>
          <td className="qa-wrap">{r.label}{hot.has(r.step) && <span className="qa-flag">big drop</span>}</td>
          <td className="n">{r.sessions}</td>
          <td><span className="qa-meter" aria-hidden="true"><i style={{ width: `${Math.round(r.pctOfStart * 100)}%` }} /></span> {pct(r.pctOfStart)}</td>
          <td className="n">{r.step === 'landing' ? '' : pct(r.dropFromPrev)}</td>
          <td className="n">{r.stoppedHere || ''}</td>
          <td className="n">{secs(r.medianSec)}</td>
          <td className="n">{r.backs || ''}</td>
        </tr>))}</tbody>
    </table></div>

    <h2 className="ops-sub">Offers and checkouts</h2>
    <p className="qa-lede">What people did with the offers, and where it happened.</p>
    <div className="qa-scroll"><table className="qa-table">
      <thead><tr><th>What happened</th><th>Plan</th><th>Where</th><th className="n">Visitors</th></tr></thead>
      <tbody>{d.offer.length === 0 ? <tr><td colSpan={4} className="ops-empty">Nothing yet.</td></tr> : d.offer.map((o, i) => (
        <tr key={i}><td>{EVENT[o.name] || o.name}</td><td>{PLAN[o.plan] || o.plan || '–'}</td><td>{WHERE[o.where] || o.where || '–'}</td><td className="n">{o.sessions}</td></tr>))}</tbody>
    </table></div>

    <h2 className="ops-sub">Where they come from</h2>
    <p className="qa-lede">By the tags on the link: source, campaign and ad. Choose one to show only those visitors on this page. Meta clicks with no tags show as “meta”; other links show the site they came from.</p>
    <div className="qa-scroll"><table className="qa-table">
      <thead><tr><th>Source</th><th>Campaign</th><th>Ad</th><th className="n">Visitors</th><th className="n">Started</th><th className="n">Leads</th><th className="n">Lead rate</th><th className="n">Checkouts</th></tr></thead>
      <tbody>{d.sources.length === 0 ? <tr><td colSpan={8} className="ops-empty">No visits yet.</td></tr> : d.sources.map((s, i) => (
        <tr key={i}>
          <td><a href={link({ source: s.source })}>{s.source}</a></td>
          <td>{s.campaign ? <a href={link({ source: s.source, campaign: s.campaign })}>{s.campaign}</a> : ''}</td>
          <td>{s.content ? <a href={link({ source: s.source, campaign: s.campaign || undefined, content: s.content })}>{s.content}</a> : ''}</td>
          <td className="n">{s.sessions}</td><td className="n">{s.started}</td><td className="n">{s.leads}</td>
          <td className="n">{rate(s.leads, s.sessions)}</td><td className="n">{s.checkouts || ''}</td>
        </tr>))}</tbody>
    </table></div>

    <div className="qa-grid">
      <section className="qa-card">
        <h3>Device</h3>
        {d.devices.map(x => (
          <div className="qa-li qa-li3" key={x.device}>
            <a href={link({ device: x.device })}>{x.device}</a>
            <span className="qa-n">{x.sessions} visits</span>
            <span className="qa-n">{rate(x.leads, x.sessions)} leads</span>
          </div>))}
      </section>
      {d.completion.map(c => (
        <section className="qa-card" key={c.qid}>
          <h3>Who finishes<span> · by “{c.text}”</span></h3>
          {c.rows.length === 0 ? <p className="ops-empty">No answers yet.</p> : c.rows.map(r => (
            <div className="qa-li qa-li3" key={r.value}>
              <span>{r.value}</span><span className="qa-n">{r.answered}</span><span className="qa-n">{rate(r.leads, r.answered)} finish</span>
            </div>))}
        </section>))}
    </div>

    <h2 className="ops-sub">Who they are</h2>
    <p className="qa-lede">{A.total} people gave their email in this period (this part ignores the source and device filters). {A.aboutAnswered} answered “Who’s here?” ({rate(A.aboutAnswered, A.total)}); the role and “how they found us” shares are of those. Roles can add up to more than 100%.</p>
    <div className="qa-grid">
      <Bars title="Roles" sub="choose any" rows={A.roles} base={A.aboutAnswered} />
      <Bars title="How they found us" rows={A.heard} base={A.aboutAnswered} />
      <Bars title="Where their practice is" rows={A.stage} base={A.total} />
      <Bars title="Familiarity with Tantra" rows={A.fam} base={A.total} />
      <Bars title="What draws them" sub="up to two" rows={A.draw} base={A.total} />
      <Bars title="What they practice now" rows={A.practices} base={A.total} />
      <Bars title="What gets in the way" rows={A.edge} base={A.total} />
      <Bars title="Practice type" rows={A.archetype} base={A.total} />
      <Bars title="Secondary influence" rows={A.archetype2} base={A.total} />
      <Bars title="How they sit (statements picked)" rows={A.rasa} base={A.total} />
      <Bars title="How they relate to the sacred" rows={A.address} base={A.total} />
      <Bars title="Doorway" rows={A.door} base={A.total} />
      <Bars title="Country" rows={A.country} base={A.total} />
      <Bars title="Saṅkalpa chosen" rows={A.sankalpa} base={A.total} />
      <Bars title="Email choices" rows={[{ label: '7-day practice', count: d.consent.practice }, { label: 'Scaffolding E-zine', count: d.consent.zine }]} base={A.total} />
    </div>

    {roleNames.length > 0 && <>
      <h2 className="ops-sub">Roles by familiarity</h2>
      <p className="qa-lede">How well each group already knows the tradition. Teachers and clinicians who are new to it are the audience for CE courses and teacher formation. Groups under 5 people say “under 5”.</p>
      <div className="qa-scroll"><table className="qa-table">
        <thead><tr><th>Role</th>{FAMS.map(([k, l]) => <th key={k} className="n">{l}</th>)}</tr></thead>
        <tbody>{roleNames.map(role => <tr key={role}><td>{role}</td>{FAMS.map(([k]) => <td key={k} className="n">{cell(role, k)}</td>)}</tr>)}</tbody>
      </table></div>
    </>}
  </>);
}
