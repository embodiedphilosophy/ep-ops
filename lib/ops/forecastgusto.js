// Gusto's "Contractor payments" report, reduced to per-month TOTALS in memory. The file has names and parts of bank numbers: this module reads only the date, the wage type, the amount and the status
// (and, to count how many different people were paid, the payee column, which is only counted and then dropped). Nothing but the totals ever leaves this function: no name, no payment method, no bank digits.
// Pure: lib/ops/forecastimport.js saves the totals; tests feed it synthetic files.

export const MAX_BYTES = 2_000_000;
const SPEC = { date: ['date', 'payment date', 'pay date', 'check date', 'paid date'], wage: ['wage type', 'type', 'wage'], amount: ['total amount', 'usd amount', 'amount usd', 'amount', 'total', 'total usd'], status: ['payment status', 'status'],
  payee: ['payee', 'contractor', 'contractor name', 'name', 'recipient', 'business name', 'payee name'] };
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// A small CSV reader: quotes, doubled quotes, commas and newlines inside quotes
export function csvRows(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text ?? '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => String(x).trim() !== ''));
}
const amountOf = v => { const s = String(v ?? '').trim(); const n = Number(s.replace(/[^0-9.]/g, '')); return Number.isFinite(n) && s ? (/^\(.*\)$/.test(s) || /^-/.test(s) ? -n : n) : null; };
const dayOf = v => {
  const t = String(v ?? '').trim(); let x, y, m, d;
  if ((x = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) [y, m, d] = [+x[1], +x[2], +x[3]];
  else if ((x = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) [y, m, d] = [+x[3] < 100 ? 2000 + +x[3] : +x[3], +x[1], +x[2]];
  else { const z = new Date(`${t} 12:00:00 UTC`); if (Number.isNaN(+z)) return ''; [y, m, d] = [z.getUTCFullYear(), z.getUTCMonth() + 1, z.getUTCDate()]; }
  const c = new Date(Date.UTC(y, m - 1, d));
  return y < 2000 || y > 2100 || c.getUTCMonth() !== m - 1 ? '' : `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
};

// → { ok, months: [{ month, total, fixed, hourly, payments, payees, pending, last_payment }], skipped: { cancelled, unreadable }, error }
// Canceled and failed payments are left out; Processing ones count (and are also summed as pending). Wage type "hourly" is hourly, anything else is fixed (per-session and teaching fees).
export function summarise(text) {
  if (String(text ?? '').length > MAX_BYTES) return { ok: false, error: 'That file is too large for a payments report. Is it the Contractor payments report from Gusto?' };
  const rows = csvRows(text);
  let head = -1, at = {};
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const a = {}; rows[i].forEach((c, j) => { const k = Object.keys(SPEC).find(key => a[key] === undefined && SPEC[key].includes(norm(c))); if (k) a[k] = j; });
    if (a.date !== undefined && a.amount !== undefined && Object.keys(a).length > Object.keys(at).length) { head = i; at = a; }
  }
  if (head < 0) return { ok: false, error: 'That doesn’t look like Gusto’s Contractor payments report: I couldn’t find the Date and Amount columns.' };
  const by = new Map(), skipped = { cancelled: 0, unreadable: 0 };
  for (const r of rows.slice(head + 1)) {
    const day = dayOf(r[at.date]), amt = amountOf(r[at.amount]), status = at.status === undefined ? '' : norm(r[at.status]);
    if (!day || amt == null) { skipped.unreadable++; continue; }
    if (/cancel|fail/.test(status)) { skipped.cancelled++; continue; }
    const m = day.slice(0, 7), e = by.get(m) || { month: m, total: 0, fixed: 0, hourly: 0, payments: 0, pending: 0, last_payment: '', _payees: new Set() };
    const hourly = at.wage !== undefined && /hour/.test(norm(r[at.wage]));
    e.total += amt; e[hourly ? 'hourly' : 'fixed'] += amt; e.payments++; if (/process|pending/.test(status)) e.pending += amt;
    if (day > e.last_payment) e.last_payment = day;
    if (at.payee !== undefined && String(r[at.payee] ?? '').trim()) e._payees.add(norm(r[at.payee]));   // counted, never kept
    by.set(m, e);
  }
  if (!by.size) return { ok: false, error: 'I found the columns but no payments I could read. Nothing was saved.' };
  const r2 = n => Math.round(n * 100) / 100;
  return { ok: true, skipped, months: [...by.values()].sort((a, b) => a.month.localeCompare(b.month)).map(({ _payees, ...e }) => ({ ...e, total: r2(e.total), fixed: r2(e.fixed), hourly: r2(e.hourly), pending: r2(e.pending), payees: _payees.size })) };
}
