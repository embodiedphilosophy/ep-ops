import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { todayET } from '@/lib/events';
import { emailList } from '@/lib/ops/emailkit';
import { kitStatsFor } from '@/lib/kit';
import { loadQuiz } from '@/lib/ops/quizadmin';
import { emailGroups, emailLesson, shortDay, pct } from '@/lib/ops/marketing';
import './marketing.css';

export const dynamic = 'force-dynamic';

const num = n => Number(n || 0).toLocaleString('en-US');
const money = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: c >= 100000 ? 0 : 2 })}`);
const ret = m => (!m ? '—' : m.type === 'roas' ? `${m.value.toFixed(2)}×` : m.value == null ? '—' : `${money(Math.round(m.value))} a lead`);
const results = (kind, w) => (kind === 'lead' ? `${w.leads} lead${w.leads === 1 ? '' : 's'}` : kind === 'purchase' ? `${w.purchases} sale${w.purchases === 1 ? '' : 's'}` : '—');

// Marketing › Performance: the last 30 days of emails (Kit's own totals), the Practice Report (the quiz site's numbers) and ads (Meta,
// from the hourly look the safety net saves), side by side, with one plain lesson when the numbers give one. Read only. Revenue by
// source stays in Business (directors).
export default async function ResultsView() {
  const user = await opsUser(canAds);
  const today = todayET();
  const [list, quiz, live] = await Promise.all([
    emailList().catch(() => null),
    loadQuiz({ days: 30 }).catch(() => null),
    import('@/lib/ops/adslive').then(m => m.liveView({ win: 30 })).catch(() => null),
  ]);
  const sent = list ? emailGroups(list.emails, today).sent : [];
  const { stats } = sent.length ? await kitStatsFor(sent.slice(0, 20).map(x => x.kit_id), { maxMs: 15000 }).catch(() => ({ stats: {} })) : { stats: {} };
  const rows = sent.map(x => ({ ...x, s: stats[x.kit_id] })).filter(x => x.s);
  const lesson = emailLesson(rows.map(x => ({ subject: x.subject, ...x.s })));
  const big = rows.filter(x => x.s.recipients >= 10000);
  const rate = (xs, k) => (xs.length ? xs.reduce((t, x) => t + x.s[k], 0) / Math.max(1, xs.reduce((t, x) => t + x.s.recipients, 0)) : null);
  const q = quiz?.ok ? quiz.data : null, F = q?.funnel || [], at = s => F.find(x => x.step === s)?.sessions ?? 0;
  const funnel = q ? [['Visitors', F[0]?.sessions ?? 0], ['Started the quiz', at('q0')], ['Left their email (leads)', q.leads ?? at('about')], ['Saw an offer', q.offerSeen ?? at('pay')], ['Started a checkout', q.checkouts ?? 0]] : [];
  const tot = live?.totals, camps = (live?.campaigns || []).filter(c => c.w.spend_cents > 0);

  return (
    <Shell user={user} current="ads" eyebrow="Marketing" title="Performance"
      desc="How emails, the Practice Report and ads did in the last 30 days, side by side. Nothing here changes anything.">
      <div className="mk">
        <section className="mk-tiles" aria-label="The last 30 days">
          <div className="mk-tile"><b className="n">{pct(rate(big, 'opens'))}</b><span><b>opened, whole-list emails</b><small>{big.length ? `${big.length} send${big.length === 1 ? '' : 's'} to 10,000 or more` : 'none in 30 days'}</small></span></div>
          <div className="mk-tile"><b className="n">{pct(rate(big, 'clicks'))}</b><span><b>clicked, whole-list emails</b><small>Kit’s own totals</small></span></div>
          <div className="mk-tile"><b className="n">{tot?.roas != null ? `${tot.roas.toFixed(2)}×` : '—'}</b><span><b>back on sales ads</b><small>{tot ? `${money(tot.spend_cents)} spent in all · aim 1.5×` : 'Meta not read'}</small></span></div>
          <div className="mk-tile"><b className="n">{q ? num(q.leads ?? at('about')) : '—'}</b><span><b>Practice Report leads</b><small>{q ? `from ${num(F[0]?.sessions ?? 0)} visitors` : 'quiz site not read'}</small></span></div>
        </section>

        {lesson && <section className="mk-lesson" aria-label="What the numbers say">
          <h3>What the numbers say</h3>
          <p>Emails to the whole list were opened by {pct(lesson.bigOpen, 0)} and clicked by {pct(lesson.bigClick)}. <b>{lesson.best.subject}</b> went to {num(lesson.best.recipients)} people and {pct(lesson.bestClick)} clicked. Smaller, targeted sends did far more per email.</p>
        </section>}

        <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-em">
          <div className="mk-row"><h2 className="mk-h" id="mk-em">Emails</h2><a href="/ops/emails?show=sent">Email Promotions →</a></div>
          {rows.length === 0 ? <p className="mk-note">{list ? 'No promotional email went out in the last 30 days, or Kit didn’t give its totals.' : 'Couldn’t read Kit just now.'}</p> : (
            <div className="mk-scroll"><table className="mk-t">
              <thead><tr><th scope="col" style={{ width: '12%' }}>Sent</th><th scope="col" style={{ width: '46%' }}>Email</th><th scope="col" style={{ width: '14%' }}>Recipients</th><th scope="col" style={{ width: '14%' }}>Opened</th><th scope="col" style={{ width: '14%' }}>Clicked</th></tr></thead>
              <tbody>{rows.map(x => (
                <tr key={x.kit_id}><td className="num">{shortDay(x.date)}</td><th scope="row">{x.subject}{x.event_title && <span className="sub">{x.event_title}</span>}</th>
                  <td className="num">{num(x.s.recipients)}</td><td className="num">{pct(x.s.opens / Math.max(1, x.s.recipients))}</td><td className="num">{pct(x.s.clicks / Math.max(1, x.s.recipients))}</td></tr>))}
              </tbody></table></div>)}
        </section>

        <div className="mk-two">
          <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-q">
            <div className="mk-row"><h2 className="mk-h" id="mk-q">Practice Report</h2><a href="/ops/quiz">Full results →</a></div>
            {!q ? <p className="mk-note">{quiz?.todo || quiz?.error || 'The quiz site couldn’t be read just now.'}</p> : (
              <div className="mk-scroll"><table className="mk-t" style={{ minWidth: 0 }}>
                <thead><tr><th scope="col" style={{ width: '60%' }}>Step</th><th scope="col" style={{ width: '20%' }}>People</th><th scope="col" style={{ width: '20%' }}>Of visitors</th></tr></thead>
                <tbody>{funnel.map(([label, n]) => <tr key={label}><th scope="row">{label}</th><td className="num">{num(n)}</td><td className="num">{pct(n / Math.max(1, funnel[0][1]), 0)}</td></tr>)}</tbody>
              </table></div>)}
          </section>
          <section className="mk" style={{ gap: 12 }} aria-labelledby="mk-ad">
            <div className="mk-row"><h2 className="mk-h" id="mk-ad">Ads, by campaign</h2><a href="/ops/campaigns?view=live">Live in Meta →</a></div>
            {!live ? <p className="mk-note">Couldn’t read Meta just now.</p> : camps.length === 0 ? <p className="mk-note">No ad spend in the last 30 days.</p> : (
              <div className="mk-scroll"><table className="mk-t" style={{ minWidth: 0 }}>
                <thead><tr><th scope="col" style={{ width: '46%' }}>Campaign</th><th scope="col" style={{ width: '18%' }}>Spent</th><th scope="col" style={{ width: '18%' }}>Results</th><th scope="col" style={{ width: '18%' }}>Return</th></tr></thead>
                <tbody>{camps.map(c => <tr key={c.id}><th scope="row">{c.name}</th><td className="num">{money(c.w.spend_cents)}</td><td className="num">{results(c.kind, c.w)}</td><td className="num">{ret(c.w.measure)}</td></tr>)}</tbody>
              </table></div>)}
          </section>
        </div>
        <p className="mk-note">What a customer is worth over time is in <a href="/ops/campaigns?panel=works&part=customers">What works › Customer value</a>. Revenue by source is in Business.</p>
      </div>
    </Shell>
  );
}
