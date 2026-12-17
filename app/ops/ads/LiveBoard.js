'use client';
import { useEffect, useState } from 'react';
import { parseDollars } from '@/lib/ops/adsaccountmath';
import NewAdSet from './NewAdSet';

// Ad Campaigns › Live in Meta: running campaigns, each with its ad sets, the numbers for the chosen stretch, what the morning rules say, and the hands-on buttons (each asks first; only recorded unless
// live changes are on). Reads /api/ops/ads-live (lib/ops/adslive.js), which reads the look the safety net saves every hour, and the safety net's board for the "needs you" strip.
const money = c => (c == null ? '—' : '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 }));
const day = d => (d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '');
const at = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
const results = (kind, w) => (kind === 'lead' ? `${w.leads} ${w.leads === 1 ? 'lead' : 'leads'}` : kind === 'purchase' ? `${w.purchases} ${w.purchases === 1 ? 'sale' : 'sales'}` : '—');
const ret = m => (!m ? '—' : m.type === 'roas' ? `${m.value.toFixed(2)}×` : m.value == null ? 'No leads' : `${money(m.value)} a lead`);
const retTone = (m, rules) => (!m || m.type !== 'roas' ? '' : m.value < rules.pause_below ? 'bad' : m.value >= rules.raise_at ? 'good' : '');
const RULE_TONE = { pause: 'bad', raise: 'good', ceiling: 'good', hold: 'calm', early: 'calm', not_judged: 'calm' };
const who = d => (d.rules_by === 'ops' ? (d.live && d.make_mode !== 'AUTO' ? 'Ops applies them each morning' : 'Ops is chosen to apply them, but is only writing down for now')
  : d.rules_by === 'nobody' ? 'Nobody applies them automatically: you press the buttons'
  : d.make_mode === 'AUTO' ? 'Make’s Ad Agent applies them each morning' : 'Make is chosen, but its Ad Agent isn’t on AUTO, so nobody applies them automatically');
const post = body => fetch('/api/ops/ads-live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, confirm: true }) }).then(r => r.json().then(j => ({ ok: r.ok, ...j }))).catch(() => ({ ok: false, error: 'That didn’t work. Nothing was changed. Try again in a moment.' }));

export default function LiveBoard() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [days, setDays] = useState('7'), [all, setAll] = useState(false), [q, setQ] = useState(''), [typed, setTyped] = useState('');
  const [safe, setSafe] = useState(null), [working, setWorking] = useState(false), [open, setOpen] = useState({}), [budgetFor, setBudgetFor] = useState(''), [amount, setAmount] = useState(''), [adding, setAdding] = useState('');
  const load = (o = {}) => {
    const p = new URLSearchParams({ days: o.days ?? days, ...((o.all ?? all) ? { all: '1' } : {}), ...((o.q ?? q) ? { q: o.q ?? q } : {}) });
    return fetch(`/api/ops/ads-live?${p}`).then(r => r.json().then(j => (r.ok ? (setD(j), setErr('')) : setErr(j.error || 'Couldn’t read the ads just now.')))).catch(() => setErr('Couldn’t read the ads just now.'));
  };
  useEffect(() => { load(); fetch('/api/ops/ads-safety').then(r => (r.ok ? r.json() : null)).then(setSafe).catch(() => setSafe(null)); }, []);

  const act = async (body, question) => {
    if (!confirm(question + (d?.live ? '' : '\n\nLive changes are off: this will only be recorded, and Meta will not change.'))) return;
    setErr(''); setMsg(''); setWorking(true);
    const r = await post(body);
    if (!r.ok) setErr(r.error || 'That didn’t work. Nothing was changed.'); else { setMsg(r.message || 'Done.'); setBudgetFor(''); setAmount(''); await load(); }
    setWorking(false);
  };
  const adset = (s, what, cents) => {
    const to = what === 'raise' ? Math.round(s.daily_cents * 1.2) : what === 'lower' ? Math.round(s.daily_cents * 0.8) : cents;
    const q = what === 'pause' ? `Pause the ad set “${s.name}”?\n\nMeta stops spending on it. The rest of its campaign keeps running.`
      : what === 'resume' ? `Start the ad set “${s.name}” again?` : `Change the daily budget of “${s.name}” from ${money(s.daily_cents)} to ${money(to)} a day?`;
    return act({ action: 'adset', id: s.id, what, dollars: what === 'set' ? String(cents / 100) : undefined, seen: s.seen }, q);
  };
  // The campaign's own daily budget (when the campaign holds it, not its ad sets): −20%, +20% and an exact amount
  const holds = c => c.act?.budget?.mode === 'campaign' && !c.made_in_ops && !['ARCHIVED', 'DELETED'].includes(c.status) && c.status_word !== 'Ended';
  const campaign = (c, what, cents) => {
    const now = c.act?.budget?.units?.[0]?.cents || 0, to = what === 'raise' ? Math.round(now * 1.2) : what === 'lower' ? Math.round(now * 0.8) : cents;
    return act({ action: 'campaign', id: c.id, what, dollars: what === 'set' ? String(cents / 100) : undefined, seen: c.act.seen },
      what === 'pause' ? `Pause the whole campaign “${c.name}”?\n\nMeta stops spending on all of its ad sets.` : what === 'resume' ? `Start the campaign “${c.name}” again?`
        : `Change the daily budget of “${c.name}” from ${money(now)} to ${money(to)} a day?\n\nIt is one budget shared by all its ad sets.`);
  };
  const reverse = a => act({ action: 'reverse', action_id: a.id }, 'Reverse this change?\n\nThe earlier value is put back in Meta. If it has been changed again since, nothing is done.');

  const wrong = (safe?.board || []).filter(b => b.status === 'red' || b.status === 'amber');
  const camps = d?.campaigns || [], rules = d?.rules;
  return (
    <div className="ads ads-livepage">
      {wrong.length > 0 && (
        <section className="ads-panel live-needs" aria-label="Needs you">
          <div className="ph"><h2>Needs you</h2><a className="sub" href="/ops/campaigns?panel=rules&part=safety">The safety net’s details</a></div>
          <ul className="ov-list">{wrong.map(b => <li key={b.id}><span className={`ads-pill ${b.status === 'red' ? 'bad' : 'warn'}`}>{b.status === 'red' ? 'Now' : 'Soon'}</span><span><b>{b.title}.</b> {b.headline}</span></li>)}</ul>
        </section>)}

      <section className="ads-panel" aria-label="Running now">
        <div className="ph live-head">
          <div><h2>{d ? `${d.counts.running} campaign${d.counts.running === 1 ? '' : 's'} running, ${d.counts.adsets_running} ad set${d.counts.adsets_running === 1 ? '' : 's'}` : 'Running now'}</h2>
            {d?.numbers_at && <p className="sub">Numbers as of {at(d.numbers_at)}{d.stale ? ' (Meta was slow at the last check, so these are the last good ones)' : ''}. Return is Meta’s count.</p>}</div>
          <div className="ads-seg" role="group" aria-label="Stretch of time">{Object.entries(d?.windows || { today: 'Today so far', 3: 'Last 3 days', 7: 'Last 7 days', 30: 'Last 30 days' }).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={days === k} onClick={() => { setDays(k); load({ days: k }); }}>{l}</button>))}</div>
        </div>

        {rules && <p className="live-rules sub">Morning rules: pause an ad set under {rules.pause_below}× after {money(rules.min_spend_cents)} spent ({money(rules.no_sale_cents)} with no sale); raise it {rules.pct}% at {rules.raise_at}× or more with {rules.min_purchases}+ sales, up to {money(rules.ceiling_cents)} a day. {who(d)}. <a href="/ops/campaigns?panel=rules&part=rules">Change who applies them</a></p>}

        {d?.totals && camps.length > 0 && (
          <ul className="ads-kpis" aria-label="Totals for this stretch">
            <li><span className="l">Spent</span><span className="v">{money(d.totals.spend_cents)}</span></li>
            <li><span className="l">Sales (Meta)</span><span className="v">{d.totals.purchases}</span></li>
            <li><span className="l">Brought in (Meta)</span><span className="v">{money(d.totals.revenue_cents)}</span></li>
            <li><span className="l">Return on sales campaigns</span><span className="v">{d.totals.roas == null ? '—' : `${d.totals.roas.toFixed(2)}×`}</span></li>
            {d.totals.leads > 0 && <li><span className="l">Leads</span><span className="v">{d.totals.leads}</span></li>}
          </ul>)}

        <form className="live-find" role="search" onSubmit={e => { e.preventDefault(); setQ(typed); load({ q: typed }); }}>
          <label className="sr-only" htmlFor="live-q">Find a campaign</label>
          <input id="live-q" type="search" value={typed} onChange={e => setTyped(e.target.value)} placeholder="Find any campaign, old ones too" autoComplete="off" />
          <button type="submit" className="soc-btn small">Find</button>
          {q && <button type="button" className="soc-btn small" onClick={() => { setTyped(''); setQ(''); load({ q: '' }); }}>Clear</button>}
          <label className="live-all"><input type="checkbox" checked={all} onChange={e => { setAll(e.target.checked); load({ all: e.target.checked }); }} /> Show paused and ended (this year)</label>
        </form>

        {msg && <p className="hint" role="status">{msg}</p>}{err && <p className="hint err" role="alert">{err}</p>}
        {!d && !err && <p className="ops-empty">Reading the ads…</p>}
        {d?.status?.state === 'not_connected' && <p className="ads-mode warn" role="status"><b>Meta isn’t connected yet.</b> {d.status.message}</p>}
        {d && d.status?.state !== 'not_connected' && !camps.length && <p className="ops-empty">{q ? `No campaign called “${q}”.` : 'Nothing is running, and nothing spent in the last 30 days.'}</p>}

        {camps.map(c => {
          const isOpen = open[c.id] ?? c.running;
          return (
            <article key={c.id} className={`live-camp${c.running ? '' : ' quiet'}`} data-id={c.id}>
              <header>
                <button type="button" className="live-toggle" aria-expanded={isOpen} onClick={() => setOpen(o => ({ ...o, [c.id]: !isOpen }))}>
                  <b>{c.name}</b><span className={`ads-pill ${c.status_tone}`}>{c.status_word}</span>
                  {c.made_in_ops && <span className="ads-pill good">Made in Ops</span>}
                  {c.needs.map(n => <span key={n} className="ads-pill warn">{n}</span>)}
                </button>
                <span className="live-nums"><span>{money(c.w.spend_cents)} spent</span><span>{results(c.kind, c.w)}</span><span className={retTone(c.w.measure, rules)}>{ret(c.w.measure)}</span></span>
                <span className="live-acts">
                  {!c.made_in_ops && c.act?.pause && <button type="button" className="soc-btn small" disabled={working} onClick={() => campaign(c, 'pause')}>Pause campaign</button>}
                  {!c.made_in_ops && c.act?.resume && <button type="button" className="soc-btn small" disabled={working} onClick={() => campaign(c, 'resume')}>Resume campaign</button>}
                  {!c.made_in_ops && !['ARCHIVED', 'DELETED'].includes(c.status) && c.status_word !== 'Ended' && <button type="button" className="soc-btn small" disabled={working} aria-expanded={adding === c.id} onClick={() => { setAdding(adding === c.id ? '' : c.id); setOpen(o => ({ ...o, [c.id]: true })); }}>Add an ad set</button>}
                  {c.made_in_ops && <a className="soc-btn small" href={`/ops/ads/${c.ops_id}`}>Open</a>}
                  <a className="acct-open" href={c.manager_url} target="_blank" rel="noopener noreferrer">Ads Manager</a>
                </span>
              </header>
              <p className="sub live-meta">{c.start ? `From ${day(c.start)}` : ''}{c.end ? ` to ${day(c.end)}` : c.no_end ? ' · no end date' : ''}{c.budget ? ` · ${money(c.budget.cents)} ${c.budget.kind === 'daily' ? 'a day' : 'in all'}${c.budget.on_ad_sets ? ' across its ad sets' : ''}` : ''}
                {holds(c) && <span className="live-budget" role="group" aria-label={`Daily budget of ${c.name}`}>
                  <button type="button" className="soc-btn small" disabled={working} onClick={() => campaign(c, 'lower')} aria-label={`Campaign ${c.name}: daily budget down 20%`}>−20%</button>
                  <button type="button" className="soc-btn small" disabled={working} onClick={() => campaign(c, 'raise')} aria-label={`Campaign ${c.name}: daily budget up 20%`}>+20%</button>
                  <button type="button" className="soc-btn small" disabled={working} aria-expanded={budgetFor === c.id} onClick={() => { setBudgetFor(budgetFor === c.id ? '' : c.id); setAmount(''); }}>Set daily budget</button>
                </span>}
                {c.budget?.on_ad_sets && !c.made_in_ops && <span> · change it on each ad set below</span>}</p>
              {holds(c) && budgetFor === c.id && (
                <form className="acct-amount" onSubmit={e => { e.preventDefault(); const cents = parseDollars(amount); if (cents == null) setErr('Enter the new daily budget in dollars, like 40 or 40.50.'); else campaign(c, 'set', cents); }}>
                  <label>New daily budget for the whole campaign, in dollars <input type="text" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="40" autoComplete="off" /></label>
                  <button type="submit" className="soc-btn small" disabled={working}>Review</button>
                </form>)}
              {adding === c.id && <NewAdSet campaign={c} onCancel={() => setAdding('')} onDone={async m => { setAdding(''); setErr(''); setMsg(m); await load(); }} />}
              {isOpen && (c.adsets.length ? (
                <div className="ads-scroll"><table className="acct-table live-sets" aria-label={`Ad sets of ${c.name}`}>
                  <thead><tr><th>Ad set</th><th>Status</th><th className="num">Daily budget</th><th className="num">Spent</th><th className="num">Results</th><th className="num">Return</th><th>Morning rules say</th><th><span className="sr-only">Change</span></th></tr></thead>
                  <tbody>{c.adsets.map(s => (
                    <tr key={s.id} data-id={s.id}>
                      <td className="c-name">{s.name}{s.end ? <div className="sub">Ends {day(s.end)}</div> : null}</td>
                      <td><span className={`ads-pill ${s.status_tone}`}>{s.status_word}</span></td>
                      <td className="num">{s.daily_cents ? money(s.daily_cents) : s.lifetime_cents ? `${money(s.lifetime_cents)} in all` : 'On the campaign'}</td>
                      <td className="num">{s.w ? money(s.w.spend_cents) : '—'}</td><td className="num">{s.w ? results(c.kind, s.w) : '—'}</td>
                      <td className={`num ${s.w ? retTone(s.w.measure, rules) : ''}`}>{s.w ? ret(s.w.measure) : '—'}</td>
                      <td className="live-rule">{!d.adsets_numbers ? <span className="sub">After the next hourly check</span> : s.rule ? <><span className={`ads-pill ${RULE_TONE[s.rule.verdict]}`}>{{ pause: 'Pause', raise: 'Raise', ceiling: 'At ceiling', hold: 'Keep', early: 'Too early', not_judged: 'Not judged' }[s.rule.verdict]}</span> <span className="sub">{s.rule.text.replace(/^[^:]+:\s*/, '')}</span></> : <span className="sub">—</span>}</td>
                      <td className="live-acts">{!c.made_in_ops && (<>
                        {s.can.pause && <button type="button" className="soc-btn small" disabled={working} onClick={() => adset(s, 'pause')}>Pause</button>}
                        {s.can.resume && <button type="button" className="soc-btn small" disabled={working} onClick={() => adset(s, 'resume')}>Resume</button>}
                        {s.can.budget && <><button type="button" className="soc-btn small" disabled={working} onClick={() => adset(s, 'lower')} aria-label={`Lower ${s.name} 20%`}>−20%</button>
                          <button type="button" className="soc-btn small" disabled={working} onClick={() => adset(s, 'raise')} aria-label={`Raise ${s.name} 20%`}>+20%</button>
                          <button type="button" className="soc-btn small" disabled={working} aria-expanded={budgetFor === s.id} onClick={() => { setBudgetFor(budgetFor === s.id ? '' : s.id); setAmount(''); }}>Set</button></>}
                        {budgetFor === s.id && (
                          <form className="acct-amount" onSubmit={e => { e.preventDefault(); const cents = parseDollars(amount); if (cents == null) setErr('Enter the new daily budget in dollars, like 40 or 40.50.'); else adset(s, 'set', cents); }}>
                            <label>New daily budget, in dollars <input type="text" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} placeholder="40" autoComplete="off" /></label>
                            <button type="submit" className="soc-btn small" disabled={working}>Review</button>
                          </form>)}</>)}</td>
                    </tr>))}</tbody>
                </table></div>) : <p className="ops-empty">{d.adsets_numbers ? 'No ad set ran or spent in this stretch.' : 'Ad set numbers arrive with the next hourly check.'}</p>)}
            </article>);
        })}
        {d?.hidden > 0 && !all && !q && <p className="sub">{d.hidden} paused or ended campaign{d.hidden === 1 ? ' is' : 's are'} left out. Tick “Show paused and ended” to see them, or find one by name.</p>}
        {d && !d.live && <p className="ads-mode warn" role="status"><b>Live changes are off.</b> The buttons ask and record what you pressed, but Meta is not changed.</p>}
      </section>

      {(d?.changes || []).length > 0 && (
        <section className="ads-panel" aria-label="Recent changes">
          <div className="ph"><h2>Recent changes</h2><span className="sub">The last two weeks, by a person or by the rules</span></div>
          <ul className="ads-acts">{d.changes.map(a => (
            <li key={a.id}><div className="t"><div className="meta">{a.dry_run && !a.failed && <span className="ads-pill dry">Recorded only</span>}{a.failed && <span className="ads-pill warn">Didn’t go through</span>}{a.reversed && <span className="ads-pill calm">Reversed</span>}</div><span>{a.detail}</span><span className="sub">{a.by} · {at(a.at)}</span></div>
              {a.can_reverse && <button type="button" className="soc-btn small" disabled={working} onClick={() => reverse(a)} aria-label={`Reverse: ${a.detail}`}>Reverse</button>}</li>))}</ul>
        </section>)}
    </div>);
}
