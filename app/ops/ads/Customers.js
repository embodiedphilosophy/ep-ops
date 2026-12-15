'use client';
import { useEffect, useRef, useState } from 'react';
import Retention from './Retention';
import Funnels from './Funnels';

// Ads › Customer value. See lib/ops/adscustomers.js (how sales are read, what is and is not kept, and how a group is judged) and lib/ops/adsretention.js (the Repeat buying section). Only groups ever appear here: no customer, no address, no name.
const API = '/api/ops/ads-customers';
const usd = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const num = n => (n || 0).toLocaleString('en-US');
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;
const ago = iso => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 2 ? 'just now' : m < 90 ? `${m} minutes ago` : m < 48 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };
const notOurs = (status, again) => status === 504 || status === 524 || status === 408
  ? `The server took too long to answer (${status}). ${again} the sales are read in small steps and pick up where they stopped.`
  : `The server answered with a problem instead of the sales (${status}). ${again} the sales are read in small steps and pick up where they stopped.`;
const TABS = [['campaign', 'First campaign tag', 'By the campaign tag on a customer’s first purchase.'], ['medium', 'Source and medium', 'By the source and medium tags on a customer’s first purchase.'], ['product', 'First product', 'By what a customer bought first.'], ['channel', 'How they first bought', 'By how a customer made their first purchase (SamCart, Circle, a direct Stripe charge and so on), as your revenue sheet records it.']];

function Group({ g }) {
  if (g.suppressed) return <li className="cv-g cv-small" data-group={g.key}><b>{g.label}</b><span className="sub">fewer than 5 people</span></li>;
  const s = g.spend;
  return (
    <li className="cv-g" data-group={g.key} data-reliability={g.reliability}>
      <div className="ls-pills"><b>{g.label}</b><span className={`ads-pill ${g.reliability === 'enough' ? 'good' : 'calm'}`}>{g.reliability_text}</span><span className="sub">{plural(g.customers, 'customer', 'customers')}</span></div>
      <dl className="cv-nums">
        <div><dt>First purchase</dt><dd>{usd(g.first_avg_cents)} each</dd></div>
        {g.windows.map(w => <div key={w.days} data-window={w.days}><dt>After {w.days} days</dt><dd>{w.status === 'early' ? <span className="sub">too early</span> : <>{usd(w.avg_cents)} each <span className="sub">({plural(w.eligible, 'person', 'people')})</span></>}</dd></div>)}
        <div data-repeat><dt>Bought again</dt><dd>{g.repeat.status === 'early' ? <span className="sub">too early</span> : <>{g.repeat.rate}% <span className="sub">({plural(g.repeat.eligible, 'person', 'people')})</span></>}</dd></div>
        <div><dt>Value so far</dt><dd>{usd(g.total_cents)} <span className="sub">({usd(g.value_avg_cents)} each)</span></dd></div>
      </dl>
      {s && (s.matched
        ? <p className="cv-spend" data-spend><b>Ops campaign “{s.campaign}”:</b> {usd(s.spend_cents)} spent, {plural(s.customers, 'new customer', 'new customers')}{s.cost_per_customer_cents != null ? `, ${usd(s.cost_per_customer_cents)} per new customer` : s.partial ? ' (the cost per new customer appears once the first read of your sales is finished)' : ''}, {usd(s.value_per_customer_cents)} of value so far per customer.</p>
        : <p className="cv-spend sub" data-spend>{s.text}</p>)}
    </li>);
}

export default function Customers() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [wait, setWait] = useState(0), [tab, setTab] = useState('campaign'), [section, setSection] = useState('groups');
  const timer = useRef(null);
  const load = () => fetch(API).then(async r => { const j = await r.json().catch(() => null); if (!j) setErr(notOurs(r.status, 'Reload the page in a moment:')); else if (r.ok) setD(j); else setErr(j.error || 'Couldn’t read customer value just now.'); }).catch(() => setErr('Couldn’t read customer value just now. Check your connection and reload the page.'));
  useEffect(() => { load(); return () => clearInterval(timer.current); }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const cool = s => { setWait(s); clearInterval(timer.current); timer.current = setInterval(() => setWait(w => { if (w <= 1) { clearInterval(timer.current); return 0; } return w - 1; }), 1000); };
  const run = async () => {
    setBusy(true); setMsg(''); setErr('');
    try {
      const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'run' }) }), j = await res.json().catch(() => null);
      if (!j) setErr(notOurs(res.status, 'Press again:'));
      else if (res.status === 429) { setMsg(j.error); cool(j.wait || 60); }
      else if (!res.ok) setErr(j.error || 'Couldn’t read the sales just now.');
      else { if (j.view) setD(j.view); cool(60); setMsg(j.run?.note || 'Nothing new to read right now.'); }
    } catch { setErr('Couldn’t read the sales just now. Check your connection and press again.'); }
    setBusy(false);
  };
  const c = d?.coverage, sheet = d?.mode === 'ledger', ready = d && d.key.ok && (d.kit.connected || d.circle.connected || d.ledger?.connected);
  const head = (
    <div className="ph"><div><h2>What a customer is worth</h2><p className="sub">Customers are grouped by what brought them in: the campaign tag, the source and medium, the product and how they first bought. Only groups are shown, never a person.</p></div>
      <div className="acct-tools"><button type="button" className="soc-btn small ls-btn" onClick={run} disabled={busy || wait > 0 || !ready}>{busy ? 'Reading…' : wait > 0 ? `Read the sales now (${wait}s)` : 'Read the sales now'}</button></div></div>);
  let body;
  if (err && !d) body = <p className="hint err" role="alert">{err}</p>;
  else if (!d) body = <p className="ops-empty">Opening customer value…</p>;
  else if (d.db === false) body = <p className="ads-mode warn" role="status"><b>The dashboard’s database can’t be used right now.</b> This page keeps its sales ledger there, so it has nothing to show until it can.{d.dbReason ? ` Reason: ${d.dbReason}.` : ''}</p>;
  else if (!d.key.ok) body = <p className="ads-mode warn" role="status" data-state="not-set-up"><b>Not set up.</b> {d.key.note.replace(/^Not set up:\s*/, '').replace(/^./, ch => ch.toUpperCase())}</p>;
  else if (!d.kit.connected && !d.circle.connected && !d.ledger?.connected) body = <p className="ads-mode warn" role="status" data-state="not-connected"><b>Kit and Circle aren’t connected yet.</b> Once either is, the sales are read here a few at a time.</p>;
  else if (!d.exists) body = <p className="ops-empty ls-empty" data-state="empty">Nothing has been read yet. The sales are read automatically once a day. To start now, press “Read the sales now”.</p>;
  else {
    const tabs = TABS.filter(x => d.groups[x[0]]), t = tabs.find(x => x[0] === tab) || tabs[0], rows = d.groups[t[0]], hidden = d.more[t[0]];
    body = (
      <>
        <div className="ls-cover" role="status" aria-label="How much has been read">
          <p className="ls-progress"><b>Sales read from {day(c.from)} to today, {plural(c.customers, 'customer', 'customers')}</b>{c.last_read_at ? `, last read ${ago(c.last_read_at)}` : ''}.</p>
          {d.mode_text && <p className="sub" data-source>{d.mode_text}</p>}
          {c.importing && <p className="ls-ads-progress" data-importing>Reading your sales for the first time: {sheet ? `your revenue sheet, ${num(c.progress.ledger.rows)} rows so far` : [d.kit.connected && !d.kit.first_pass_done ? `Kit, ${num(c.progress.kit.rows)} purchases so far` : '', d.circle.connected && !d.circle.unavailable && !d.circle.first_pass_done ? `Circle, ${num(c.progress.circle.rows)} purchases so far` : ''].filter(Boolean).join('; ')}. The rest is read automatically every day; what follows is not complete until then.</p>}
        </div>
        <ul className="cv-caveats" aria-label="What to keep in mind">
          <li>To see what one launch’s emails and ads brought in, open <a className="lr-link" href="/ops/campaigns?view=launches">Launch results</a>.</li>
          <li>Each customer is counted once, under what brought them in on their <b>first purchase</b>. Nothing that happens after that changes the group.</li>
          <li>{sheet ? 'People who bought before campaign tags started have no campaign tag, and show under “Before tracking” where grouped by source.' : 'People who bought before campaign tags started show as “No campaign tag”.'}</li>
          {sheet ? <li>Stripe and PayPal sales are included, which covers SamCart, Circle and direct charges, from {day(c.from)}. Sales from before your revenue sheet began are only as complete as its own backfill.</li>
            : <li>Kit and Circle only. Stripe and PayPal sales that don’t come through Kit or Circle aren’t included yet.</li>}
          <li>Money is in US dollars{sheet ? ', what customers paid minus what was refunded, before processing fees' : ' and leaves out refunds'}. A group of fewer than {d.thresholds.min_group} people shows no numbers, and a figure that rests on fewer than {d.thresholds.min_group} people says “too early”.</li>
        </ul>
        {d.notes.map(n => <p key={n} className="ads-mode warn" role="status">{n}</p>)}
        <div className="cv-tabs" role="group" aria-label="What to look at">
          {[['groups', 'Groups'], ['retention', 'Repeat buying'], ['funnels', 'Course funnels']].map(([k, label]) => <button key={k} type="button" aria-pressed={section === k} className={`soc-btn small ls-btn${section === k ? ' on' : ''}`} onClick={() => setSection(k)} data-section={k}>{label}</button>)}
        </div>
        {section === 'retention' ? <Retention /> : section === 'funnels' ? <Funnels /> : <>
        <div className="cv-tabs" role="tablist" aria-label="Group customers by">
          {tabs.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={t[0] === k} className={`soc-btn small ls-btn${t[0] === k ? ' on' : ''}`} onClick={() => setTab(k)}>{label}</button>)}
        </div>
        <section className="ls-sec" aria-label={t[1]} data-dim={t[0]}>
          <h3>{t[1]} <span className="n">{rows.length + hidden}</span></h3>
          <p className="sub">{t[2]} “Enough to read” is {d.thresholds.enough} customers or more; between {d.thresholds.min_group} and {d.thresholds.enough - 1} is an “Early sign”.</p>
          {rows.length ? <ul className="cv-list">{rows.map(g => <Group key={g.key + g.label} g={g} />)}</ul> : <p className="ops-empty">No customers yet.</p>}
          {hidden > 0 && <p className="sub">and {plural(hidden, 'smaller group', 'smaller groups')}</p>}
        </section></>}
      </>);
  }
  return (
    <section className="ads-panel ls" aria-label="Customer value">
      {head}
      {msg && <p className="hint" role="status">{msg}</p>}{err && d && <p className="hint err" role="alert">{err}</p>}
      {body}
    </section>);
}
