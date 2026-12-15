// Errors & Fixes ↔ the team's feedback sheet ("EP Circle & Website Improvements (Responses)": the Google Form and Elena's review list).
// The rules (which row is which fix, what the sheet should say) are plain functions in fixmath.js; this file reads and writes, always
// through store.js, so every change lands on the Change Log. Runs hourly (/api/ops/fixes/sync), on "Sync with the sheet", and after each
// change in Ops (best effort: a sheet that can't be reached never stops a save in Ops).
import { readPlain, addPlain, addPlainRows, updatePlainMany, ensureColumns, createTab } from './store';
import { createTask, completeTask } from './taskstore';
import { loadTeam } from '../calendar';
import { getAway } from './away';
import { FX_TAB, FX_COLS, FEEDBACK_TABS, FEEDBACK_FORM, SYNC_COLS, rowToReport, sheetLine, formRowFor, headerFor, headKey, cell, isTicked,
  fixerFor, dueFor, taskFor, isOpenFix, isClosedFix, toFix, STATUSES } from './fixmath';

const ORIGIN = () => process.env.OPS_ORIGIN || 'https://ops.embodiedphilosophy.com';
const WHO = 'Feedback sheet';
const plain = e => /permission|403|404|not found|caller does not have/i.test(e?.message || '')
  ? 'Ops can’t open the feedback sheet yet. Share it (Editor) with the dashboard’s robot address, the same one the programming calendar is shared with.'
  : `Couldn’t read the feedback sheet: ${String(e?.message || e).slice(0, 160)}`;

// The Fixes Log, fresh, with its sheet row numbers (made with the source column if it isn't there yet)
async function fixesLog(dry = false) {
  const t = await readPlain(FX_TAB).catch(() => null);
  if (!t) { if (!dry) await createTab(FX_TAB, FX_COLS, [], { who: WHO }); return []; }
  if (!t.head.includes('source') && !dry) await ensureColumns(FX_TAB, ['source']);
  return t.rows.map(r => ({ ...toFix(r.values), row: r.row })).filter(f => f.id);
}

// The full two-way pass. today: YYYY-MM-DD. → { ok, connected, imported, closed, mirrored, added, message }
export async function syncFeedback({ today, dry = false } = {}) {
  const out = { ok: true, connected: true, imported: 0, closed: 0, mirrored: 0, added: 0, message: '' };
  // 1. read both tabs (and make sure each has the columns Ops writes)
  const tabs = [];
  for (const def of FEEDBACK_TABS) {
    let t;
    try { t = await readPlain(def.tab, { sheet: 'feedback' }); }
    catch (e) { if (/parse range/i.test(e.message)) continue; return { ...out, ok: false, connected: false, message: plain(e) }; }
    const need = [...SYNC_COLS, def.resolved].filter(n => !t.head.some(h => headKey(h) === headKey(n)));
    if (need.length && !dry) { await ensureColumns(def.tab, need, { sheet: 'feedback' }); t = await readPlain(def.tab, { sheet: 'feedback' }); }
    tabs.push({ def, t });
  }
  let fixes = await fixesLog(dry);
  const bySource = new Map(fixes.filter(f => f.source).map(f => [f.source, f])), byId = new Map(fixes.map(f => [f.id, f]));
  const [away, team] = await Promise.all([getAway(today), loadTeam().catch(() => [])]);
  const fixer = fixerFor(away, team);

  // 2. sheet → Ops: new rows become fixes; a row ticked resolved closes its fix
  const newFixes = [], closeFixes = [], writes = new Map(), ticks = new Map(); // tab → [{ row, changes }]: text columns, and resolved boxes (typed)
  const queue = (m, tab, row, changes) => { if (!m.has(tab)) m.set(tab, []); m.get(tab).push({ row, changes }); };
  for (const { def, t } of tabs) {
    for (const r of t.rows) {
      const src = `${def.tab}!${r.row}`, opsId = cell(r.values, 'Ops ID');
      let fix = byId.get(opsId) || bySource.get(src);
      const ticked = isTicked(cell(r.values, def.resolved));
      if (!fix) {
        const rep = rowToReport(def, r.values, r.row);
        if (!rep) continue;
        const done = cell(r.values, 'What was done'), said = STATUSES.find(x => x.toLowerCase() === cell(r.values, 'Status').toLowerCase());
        // a status already written in the sheet is kept (e.g. Needs Jake, or Not needed with its box ticked); a ticked box alone means Fixed
        const status = ticked ? (said && isClosedFix({ status: said }) ? said : 'Fixed') : (said && !isClosedFix({ status: said }) ? said : 'New');
        const closed = isClosedFix({ status }), at = isoDay(cell(r.values, 'Done on'));
        fix = { ...rep, id: `FX-${Date.now().toString(36)}${newFixes.length.toString(36)}`, status, fixer, task_id: '', notes: done,
          link: '', fixed_by: closed ? WHO : '', fixed_at: closed ? (at || new Date().toISOString()) : '' };
        newFixes.push(fix);
      } else if (ticked && !isClosedFix(fix)) {
        // A ticked box closes any fix that isn't closed yet, Needs Jake included (it is neither open nor closed, so it used to be
        // skipped and the mirror below then unticked the box). Whoever ticked it may also have written the outcome: a closed
        // Status (Fixed / Not needed) and a "What was done" in the sheet win over what Ops had.
        const said = STATUSES.find(x => x.toLowerCase() === cell(r.values, 'Status').toLowerCase());
        const done = cell(r.values, 'What was done'), at = isoDay(cell(r.values, 'Done on'));
        fix = { ...fix, status: said && isClosedFix({ status: said }) ? said : 'Fixed', fixed_by: WHO, fixed_at: at || new Date().toISOString(),
          notes: (done && done !== fix.notes ? done : fix.notes) || 'Ticked resolved in the feedback sheet.' };
        closeFixes.push(fix);
      }
      // 3. Ops → sheet: the row mirrors the fix
      const want = sheetLine(fix), changes = {};
      for (const k of SYNC_COLS) if (!sameCell(want[k], cell(r.values, k))) changes[headerFor(t.head, k)] = want[k];
      if (Object.keys(changes).length) queue(writes, def.tab, r.row, changes);
      if (want.resolved !== ticked) queue(ticks, def.tab, r.row, { [headerFor(t.head, def.resolved)]: want.resolved ? 'TRUE' : 'FALSE' });
    }
  }
  // Fixes reported in Ops get a row on the form tab, so the sheet is the whole log
  const form = tabs.find(x => x.def.tab === FEEDBACK_FORM);
  const fromOps = form ? fixes.filter(f => !f.source) : [];

  out.imported = newFixes.length; out.closed = closeFixes.length; out.added = fromOps.length;
  out.mirrored = new Set([...writes, ...ticks].flatMap(([tab, w]) => w.map(x => `${tab}!${x.row}`))).size;
  if (dry) return { ...out, message: 'Preview: nothing written.' };

  // write: new fixes (and a task for each open one), closed fixes (and their tasks), the mirror columns, the new form rows
  for (const f of newFixes) if (isOpenFix(f)) {
    try { const tk = await createTask({ ...taskFor(f, ORIGIN()), due: dueFor(f.urgency, today), labels: [f.fixer], createdBy: 'Errors & Fixes (feedback sheet)' }); if (tk?.id) f.task_id = tk.id; }
    catch (e) { console.error(`Fix task not made for ${f.id}`, e.message); }
  }
  if (newFixes.length) await addPlainRows(FX_TAB, newFixes, { who: WHO, label: `${newFixes.length} from the feedback sheet` });
  if (closeFixes.length) {
    await updatePlainMany(FX_TAB, closeFixes.map(f => ({ row: f.row, changes: { status: f.status, fixed_by: f.fixed_by, fixed_at: f.fixed_at, notes: f.notes } })), { who: WHO });
    for (const f of closeFixes) if (f.task_id) { try { await completeTask(f.task_id); } catch (e) { console.error('Fix task not updated', e.message); } }
  }
  for (const [tab, list] of writes) await updatePlainMany(tab, list, { who: WHO, sheet: 'feedback' });
  for (const [tab, list] of ticks) await updatePlainMany(tab, list, { who: WHO, sheet: 'feedback', typed: true });
  if (fromOps.length) {
    const first = await addPlainRows(FEEDBACK_FORM, fromOps.map(f => ({ ...onHead(form.t.head, formRowFor(f)), ...lineFor(form.t.head, f) })), { who: WHO, sheet: 'feedback', label: `${fromOps.length} reported in Ops` });
    await tickRows(form.t.head, fromOps.map((f, i) => ({ row: first + i, fix: f })));
    await updatePlainMany(FX_TAB, fromOps.map((f, i) => ({ row: f.row, changes: { source: `${FEEDBACK_FORM}!${first + i}` } })), { who: WHO });
  }
  return out;
}
const isoDay = v => { const d = new Date(String(v || '').trim()); return v && !isNaN(d) ? d.toISOString() : ''; };
// A form row keyed by the tab's own headers (the question may be typed with a straight or a curly apostrophe)
const onHead = (head, o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [headerFor(head, k), v]));
// The text columns Ops keeps on a row; the resolved box is written apart, typed, so TRUE is a ticked box and not the word
const lineFor = (head, f) => { const l = sheetLine(f), o = {}; for (const k of SYNC_COLS) o[headerFor(head, k)] = l[k]; return o; };
const tickRows = (head, list) => {
  const col = headerFor(head, FEEDBACK_TABS[0].resolved), on = list.filter(x => sheetLine(x.fix).resolved);
  return on.length ? updatePlainMany(FEEDBACK_FORM, on.map(x => ({ row: x.row, changes: { [col]: 'TRUE' } })), { who: WHO, sheet: 'feedback', typed: true }) : 0;
};
// A date Ops wrote ("2026-12-15") reads back as the sheet shows it ("12/15/2026"): the same day is the same value
const sameCell = (a, b) => { const x = String(a ?? '').trim(), y = String(b ?? '').trim(); if (x === y) return true;
  if (/^\d{4}-\d{2}-\d{2}$/.test(x) && y) { const d = new Date(y); return !isNaN(d) && d.toISOString().slice(0, 10) === x; } return false; };

// After a change in Ops: bring that one fix's row up to date (or add it, for a fix reported in Ops). Never throws.
export async function mirrorFix(fix) {
  try {
    const f = toFix(fix);
    if (!f.source) {
      const t = await readPlain(FEEDBACK_FORM, { sheet: 'feedback' });
      const row = await addPlain(FEEDBACK_FORM, { ...onHead(t.head, formRowFor(f)), ...lineFor(t.head, f) }, { who: WHO, sheet: 'feedback' });
      await tickRows(t.head, [{ row, fix: f }]);
      const log = await readPlain(FX_TAB), r = log.rows.find(x => x.values.id === f.id);
      if (r) { if (!log.head.includes('source')) await ensureColumns(FX_TAB, ['source']); await updatePlainMany(FX_TAB, [{ row: r.row, changes: { source: `${FEEDBACK_FORM}!${row}` } }], { who: WHO }); }
      return true;
    }
    const [tab, rowS] = [f.source.slice(0, f.source.lastIndexOf('!')), f.source.slice(f.source.lastIndexOf('!') + 1)];
    const def = FEEDBACK_TABS.find(d => d.tab === tab), row = Number(rowS);
    if (!def || !row) return false;
    const t = await readPlain(tab, { sheet: 'feedback' }), cur = t.rows.find(x => x.row === row);
    if (!cur) return false;
    const l = sheetLine(f), changes = {};
    for (const k of SYNC_COLS) if (!sameCell(l[k], cell(cur.values, k))) changes[headerFor(t.head, k)] = l[k];
    if (Object.keys(changes).length) await updatePlainMany(tab, [{ row, changes }], { who: WHO, sheet: 'feedback' });
    if (l.resolved !== isTicked(cell(cur.values, def.resolved)))
      await updatePlainMany(tab, [{ row, changes: { [headerFor(t.head, def.resolved)]: l.resolved ? 'TRUE' : 'FALSE' } }], { who: WHO, sheet: 'feedback', typed: true });
    return true;
  } catch (e) { console.error('Feedback sheet not updated', e.message); return false; }
}
