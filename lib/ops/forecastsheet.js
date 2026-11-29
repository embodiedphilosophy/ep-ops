// The "Forecast (Ops)" tab on the Revenue & Metrics sheet: the same month summary as Business › Forecast, as plain rows (item | value | detail), so chat agents that read Google Sheets
// can see it. OFF by default: FORECAST_SHEET_WRITE=live is the only thing that writes. Without it the job works the rows out and says what it WOULD write, and touches nothing.
// Writes go through store.js like every other sheet write: columns by header name, a formula column is never written, the Change Log records each change, and cached reads are refreshed.
import { readPlain, updatePlainMany, addPlainRows, createTab } from './store';
import { refreshSite } from './refresh';
import { forecastFor } from './forecast';

export const TAB = 'Forecast (Ops)';
const HEAD = ['item', 'value', 'detail'];
export const sheetWriteLive = () => process.env.FORECAST_SHEET_WRITE === 'live';
const n = v => (v == null ? '' : String(v));

// The rows for one forecast: totals only, never a person
export function rowsOf(f) {
  const r = [['month', f.month, 'The month this summary is for'], ['generated_at', f.generated_at, 'When Ops worked it out'], ['status', f.status.label, f.status.reason], ['headline', f.headline, ''],
    ['days_left', n(f.days_left), 'Days left in the month after today'],
    ['sales_so_far_gross', n(f.revenue.gross_so_far), 'Dollars'], ['revenue_so_far_net', n(f.revenue.net_so_far), 'Sales minus refunds, dollars'],
    ['expected_low', n(f.revenue.projections.low.net), f.revenue.projections.low.how], ['expected_base', n(f.revenue.projections.base.net), f.revenue.projections.base.how], ['expected_high', n(f.revenue.projections.high.net), f.revenue.projections.high.how],
    ['needed_running_costs', n(f.break_even.operating), 'Net revenue needed to cover running costs'], ['needed_everything', n(f.break_even.full), 'Net revenue needed to cover everything, loan, tax and owner payments too'],
    ['gap_base_running_costs', n(f.gap.base.operating), 'Needed minus expected; plus means short'], ['gap_base_everything', n(f.gap.base.full), 'Needed minus expected; plus means short'],
    ['needed_per_day_everything', n(f.break_even.per_day_full), 'Net revenue per remaining day to cover everything'], ['ad_spend_remaining_planned', n(f.ads.remaining_planned), 'Dollars'],
    ['ad_return_needed', n(f.ads.return_needed), f.ads.return_note], ['costs_running_forecast', n(f.costs.operating_forecast), 'Dollars'], ['costs_everything_forecast', n(f.costs.full_forecast), 'Dollars']];
  if (f.floor) {   // the revenue floor: totals only
    const F = f.floor;
    r.push(['floor_status', F.label, F.headline], ['floor_needed', n(F.needed.used), `Revenue the month needs (${F.basis === 'bare' ? 'bare minimum' : 'target'})`], ['floor_mrr', n(F.mrr.amount), F.mrr.note], ['floor_launches', n(F.launch.total), 'Launch revenue: email sales so far plus what is still expected'],
      ['floor_ads_must_bring', n(F.ads_must_bring), 'What still has to come from ad performance'], ['floor_ads_brought', n(F.brought_so_far), `Ad revenue so far (${F.source})`], ['floor_spend_needed', n(F.spend_needed?.amount), F.spend_needed?.message || '']);
  }
  for (const l of f.costs.lines) if (l.counted) r.push([`cost_${l.key}`, n(l.forecast), `${l.label}: plan ${n(l.plan)}, so far ${n(l.actual)}; ${l.source}`]);
  for (const s of f.freshness) r.push([`source_${s.name.split(' (')[0].toLowerCase().replace(/[^a-z]+/g, '_')}`, s.as_of || '', `${s.kind}${s.stale ? ', old' : ''}: ${s.note}`]);
  return r.map(([item, value, detail]) => ({ item, value: String(value), detail: String(detail).slice(0, 400) }));
}

export async function writeForecastTab({ who = 'forecast job', month, dry = false } = {}) {
  const f = await forecastFor(month || undefined);
  if (!f.ok) return { wrote: false, live: sheetWriteLive(), error: f.error };
  const rows = rowsOf(f);
  if (dry || !sheetWriteLive()) return { wrote: false, live: false, dry_run: true, would_write: rows.length, tab: TAB, month: f.month, rows };
  let tab = null;
  try { tab = await readPlain(TAB, { sheet: 'metrics' }); } catch { /* the tab isn't there yet */ }
  if (!tab) await createTab(TAB, HEAD, rows, { who, sheet: 'metrics' });
  else {
    const have = new Map(tab.rows.map(x => [x.values.item, x.row]));
    const updates = rows.filter(x => have.has(x.item)).map(x => ({ row: have.get(x.item), changes: { value: x.value, detail: x.detail } }));
    const fresh = rows.filter(x => !have.has(x.item));
    await updatePlainMany(TAB, updates, { who, sheet: 'metrics' });
    if (fresh.length) await addPlainRows(TAB, fresh, { who, sheet: 'metrics', label: `${fresh.length} new forecast rows` });
  }
  refreshSite();
  return { wrote: true, live: true, rows: rows.length, tab: TAB, month: f.month };
}
