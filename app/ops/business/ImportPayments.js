'use client';
import { useState } from 'react';

// Director-only: import Gusto's Contractor payments report. The file is read in this browser and sent once; only per-month totals are kept (nothing about any person).
const usd = n => `$${Math.round(n).toLocaleString('en-US')}`;
export default function ImportPayments() {
  const [msg, setMsg] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [rows, setRows] = useState([]);
  const pick = async e => {
    const input = e.target, file = input.files?.[0];
    if (!file) return;
    setBusy(true); setErr(''); setMsg(''); setRows([]);
    try {
      const csv = await file.text(), r = await fetch('/api/ops/forecast-import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ csv }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'That didn’t save. Try again in a moment.');
      setRows(j.months); setMsg(`Saved ${j.months.length} month${j.months.length === 1 ? '' : 's'} of totals (${j.added} new, ${j.replaced} replaced). Reload the page to see the forecast use them.`);
    } catch (x) { setErr(x.message); } finally { setBusy(false); input.value = ''; }
  };
  return (
    <section className="bz-panel" aria-label="Import contractor payments">
      <h2 className="ops-sub">Import contractor payments</h2>
      <p className="fc-sub">Choose Gusto’s Contractor payments report (a CSV file). Ops keeps only each month’s totals: how much, per-session fees against hourly pay, and how many payments. No names, payment methods or bank numbers are kept. Importing a month again replaces it; cancelled and failed payments are left out.</p>
      <label className="fc-file"><span>{busy ? 'Reading the file…' : 'Choose the report'}</span><input type="file" accept=".csv,text/csv" onChange={pick} disabled={busy} aria-label="Gusto contractor payments report" /></label>
      {err && <p className="hint err" role="alert">{err}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
      {rows.length > 0 && <ul className="fc-list">{rows.map(m => <li key={m.month}><span>{m.month}: {m.payments} payments{m.pending ? `, ${usd(m.pending)} still processing` : ''}</span><b>{usd(m.total)}</b></li>)}</ul>}
    </section>);
}
