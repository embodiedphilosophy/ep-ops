// Contractor payment TOTALS, one row per month, on a dashboard-owned tab of EP-Programming-Calendar ("Contractor Payment Totals"). They come from a director importing Gusto's Contractor payments report
// (lib/ops/forecastgusto.js reads it in memory and keeps nothing but these totals). Importing a month again replaces its row, so it is safe to import the same file twice. Every write goes through store.js (Change Log).
import { readPlain, addPlain, updatePlain, createTab, ensureColumns } from './store';

export const TOTALS = 'Contractor Payment Totals';
const COLS = ['month', 'total', 'fixed', 'hourly', 'payments', 'payees', 'pending', 'last_payment', 'imported_by', 'imported_at'];
const num = v => { const n = Number(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };

// → { ok, byMonth: { '2026-10': { total, fixed, hourly, payments, payees, pending, last_payment } }, asOf }
export async function loadTotals({ light = true } = {}) {
  try {
    const rows = (await readPlain(TOTALS, { light })).rows.map(r => r.values).filter(r => /^\d{4}-\d{2}$/.test(r.month));
    if (!rows.length) return { ok: false, byMonth: {}, asOf: '' };
    return { ok: true, byMonth: Object.fromEntries(rows.map(r => [r.month, { total: num(r.total), fixed: num(r.fixed), hourly: num(r.hourly), payments: num(r.payments), payees: num(r.payees), pending: num(r.pending), last_payment: r.last_payment }])),
      asOf: rows.map(r => r.last_payment).filter(Boolean).sort().at(-1) || '' };
  } catch { return { ok: false, byMonth: {}, asOf: '' }; }
}

// months: the output of summarise(). Returns how many months were added and replaced.
export async function saveTotals(months, who) {
  let have = null;
  try { have = await readPlain(TOTALS, { light: false }); await ensureColumns(TOTALS, COLS); } catch { have = null; }
  const at = new Date().toISOString(), made = m => ({ month: m.month, total: String(m.total), fixed: String(m.fixed), hourly: String(m.hourly), payments: String(m.payments), payees: String(m.payees), pending: String(m.pending), last_payment: m.last_payment, imported_by: who, imported_at: at });
  if (!have) { await createTab(TOTALS, COLS, months.map(made), { who }); return { added: months.length, replaced: 0 }; }
  const rows = (await readPlain(TOTALS, { light: false })).rows;
  let added = 0, replaced = 0;
  for (const m of months) {
    const cur = rows.find(r => r.values.month === m.month);
    if (cur) { await updatePlain(TOTALS, cur.row, made(m), { who }); replaced++; } else { await addPlain(TOTALS, made(m), { who }); added++; }
  }
  return { added, replaced };
}
