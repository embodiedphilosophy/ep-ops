'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Rules & automation › Morning rules (lib/ops/adsrulesby.js, /api/ops/ads-rules-by). One choice, what it really means today, the campaigns covered with "leave alone", and the stop switch.
const at = iso => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET' : '');
const EXPLAIN = {
  make: 'Make’s Ad Agent pauses and raises, as it does today. Ops works out what it would do for every running campaign and writes it down beside Make, so you can compare.',
  ops: 'Ops pauses and raises, for every running sales and lead campaign except the ones you leave alone. Every change has a Reverse button and is in the daily digest.',
  nobody: 'Nothing changes by itself. Each morning Ad Campaigns › Live in Meta shows what the rules say for every ad set, and you press the buttons.',
};
const MODE = { on: ['Ops applies the rules', 'good'], recommend: ['Written down only', 'calm'], none: ['Left alone', 'calm'] };

export default function RulesSettings() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const load = () => fetch('/api/ops/ads-rules-by').then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the setting.')))).catch(() => setErr('Couldn’t read the setting.'));
  useEffect(() => { load(); }, []);
  const send = async (body, done) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      const r = await fetch('/api/ops/ads-rules-by', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setErr(j.error || 'That didn’t save. Nothing was changed.'); else { setD(v => ({ ...v, ...j.view })); setMsg(done); }
    } catch { setErr('That didn’t save. Nothing was changed.'); }
    setBusy(false);
  };
  const choose = by => {
    if (by === d.by && d.set) return;
    if (by === 'ops' && !confirm('Let Ops pause and raise budgets in Meta each morning?\n\nIt covers every running sales and lead campaign except the ones you leave alone. It only acts while Make’s Ad Agent is not on AUTO and live changes are on; until then it writes down what it would do. Every change can be reversed.')) return;
    send({ action: 'by', by, confirm: by === 'ops' }, `Saved: ${d.choices.find(c => c.id === by).word} ${by === 'nobody' ? '' : 'applies '}the morning rules.`);
  };
  if (err && !d) return <section className="ads-panel"><p className="hint err" role="alert">{err}</p></section>;
  if (!d) return <section className="ads-panel"><p className="ops-empty">Reading the setting…</p></section>;
  if (d.db === false) return <section className="ads-panel"><p className="ads-mode warn" role="status"><b>The Ads database can’t be reached.</b> {d.dbReason}</p></section>;
  const edit = d.can_edit && !busy, judged = d.campaigns.filter(c => c.judged), notJudged = d.campaigns.filter(c => !c.judged);
  return (
    <div className="ads ads-rules">
      <section className="ads-panel" aria-label="Who applies the morning rules">
        <div className="ph"><h2>Who applies the morning rules?</h2>{d.at && <span className="sub">Set by {d.by_who} · {at(d.at)}</span>}</div>
        <p className="sub">Each morning: pause an ad set under 1.2× after $40 spent ($75 with no sale); raise it 20% at 1.5× or more with 3+ sales, at most every 48 hours, up to $60 a day. Judged on the three whole days before.</p>
        <div className="rules-choices" role="radiogroup" aria-label="Who applies the morning rules">
          {d.choices.map(c => (
            <label key={c.id} className={`rules-choice${d.set && d.by === c.id ? ' on' : ''}`}>
              <input type="radio" name="rules-by" value={c.id} checked={d.set && d.by === c.id} disabled={!edit} onChange={() => choose(c.id)} />
              <span><b>{c.word}</b><span className="sub">{EXPLAIN[c.id]}</span></span>
            </label>))}
        </div>
        <p className={`ads-mode ${d.by === 'ops' && d.locks.open && !d.kill.on ? 'good' : d.by === 'ops' ? 'warn' : ''}`} role="status"><b>What happens tomorrow morning.</b> {d.effect}</p>
        {d.by === 'ops' && !d.locks.open && (
          <ol className="rules-todo" aria-label="To finish handing over">
            {d.locks.make_mode === 'AUTO' && <li>On the revenue sheet’s <b>Ad Agent</b> tab, set <b>Mode</b> to <b>RECOMMEND ONLY</b>, and switch off Make’s three “Ad Agent” scenarios, so the two never change the same ad set.</li>}
            {!d.locks.make_readable && <li>Ops can’t read the Mode on the revenue sheet’s Ad Agent tab. Check it has a value.</li>}
            {!d.locks.gate && <li>Switch on live changes: set <b>META_ADS_LIVE</b> to <b>live</b> in Vercel (ep-ops).</li>}
            {!d.locks.cron && <li>The back-office jobs are paused on this project (OPS_LIVE).</li>}
            {!d.locks.token && <li>Meta isn’t connected (META_ADS_TOKEN).</li>}
          </ol>)}
        {!d.can_edit && <p className="sub">Only directors can change this.</p>}
        {msg && <p className="hint" role="status">{msg}</p>}{err && <p className="hint err" role="alert">{err}</p>}
      </section>

      <section className="ads-panel" aria-label="Campaigns the rules cover">
        <div className="ph"><h2>Campaigns the rules cover</h2><span className="sub">Every running sales and lead campaign, unless you leave it alone</span></div>
        {!judged.length ? <p className="ops-empty">No sales or lead campaign is running.</p> : (
          <ul className="rules-camps">{judged.map(c => (
            <li key={c.id}><span className="n">{c.name}</span><span className={`ads-pill ${MODE[c.mode][1]}`}>{MODE[c.mode][0]}</span>
              <label className="rules-alone"><input type="checkbox" checked={c.alone} disabled={!edit} onChange={e => send({ action: 'alone', id: c.id, alone: e.target.checked }, e.target.checked ? `“${c.name}” is left alone.` : `“${c.name}” is covered again.`)} /> Leave alone</label></li>))}</ul>)}
        {notJudged.length > 0 && <p className="sub">Not judged (no sales or leads to judge them on): {notJudged.map(c => c.name).join(', ')}.</p>}
        {d.ops.length > 0 && <p className="sub">Built in Ops, with their own rules on their page: {d.ops.map(c => c.name).join(', ')}.</p>}
      </section>

      {d.conversions && <SignupValues c={d.conversions} edit={edit} send={send} />}

      <section className="ads-panel" aria-label="Stop every automatic change">
        <div className="ph"><h2>Stop every automatic change</h2><span className={`ads-pill ${d.kill.on ? 'warn' : 'calm'}`}>{d.kill.on ? 'Stopped' : 'Not stopped'}</span></div>
        <p className="sub">While this is on, Ops only writes down what it would do, whatever is chosen above. It also switches itself on if too many changes are wanted in one hour.</p>
        {d.can_edit && <div><button type="button" className="soc-btn small" disabled={busy} onClick={() => send({ action: 'kill', on: !d.kill.on }, d.kill.on ? 'Automatic changes can happen again.' : 'Every automatic change is stopped.')}>{d.kill.on ? 'Let automatic changes happen again' : 'Stop every automatic change'}</button></div>}
      </section>
    </div>);
}

// What a sign-up is worth (lib/ops/adsconversions.js). Amounts are typed in dollars and saved in cents.
function SignupValues({ c, edit, send }) {
  const dollars = v => ((v || 0) / 100).toFixed(2).replace(/\.00$/, '');
  const [vals, setVals] = useState(() => Object.fromEntries(c.kinds.map(k => [k.field, dollars(c[k.field])])));
  const changed = c.kinds.some(k => Math.round(Number(vals[k.field]) * 100) !== c[k.field]);
  const save = () => send({ action: 'values', values: Object.fromEntries(c.kinds.map(k => [k.field, Math.round(Number(vals[k.field]) * 100)])) }, 'Saved: the morning rules use these values from tomorrow.');
  return (
    <section className="ads-panel" aria-label="What a sign-up is worth">
      <div className="ph"><h2>What a sign-up is worth</h2>{c.at && <span className="sub">Set by {c.by_who} · {at(c.at)}</span>}</div>
      <p className="sub">Many people sign up first and buy later, through the emails. So an ad set that brings sign-ups but no sale yet is not turned off: each sign-up counts at the value below when the rules decide whether to turn it off. Raising a budget still needs real sales.</p>
      <div className="signup-values">
        {c.kinds.map(k => (
          <label key={k.field} className="signup-value"><span>{k.what}</span>
            <span className="signup-amt">$<input type="number" min="0" max="500" step="0.5" inputMode="decimal" value={vals[k.field]} disabled={!edit}
              onChange={e => setVals(v => ({ ...v, [k.field]: e.target.value }))} /></span>
          </label>))}
      </div>
      {edit && <div><button type="button" className="soc-btn small" disabled={!changed} onClick={save}>Save values</button></div>}
    </section>);
}
