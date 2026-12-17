// Runs once when each server starts (Next.js). Gives the sheet reader its lasting copy in the database (lib/ops/sheetcopy.js), so a
// read Google refuses on a busy minute shows the last good copy instead of making the page wait. Copies are saved after the response
// (next/server `after`), so keeping them never slows a page.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ setReadBackup }, copy, { after }] = await Promise.all([import('./lib/google'), import('./lib/ops/sheetcopy'), import('next/server')]);
  if (!copy.sheetCopyAvailable()) return;
  // SHEET_COPY_FIRST=1 (Dec 17 2026): pages read the copy first and Google only when it's out of date; /api/ops/sheet-copy keeps it current
  const first = process.env.SHEET_COPY_FIRST === '1';
  setReadBackup({
    first, load: copy.loadCopy, loadCurrent: copy.loadCurrent, loadState: copy.loadState, markStale: copy.markStale, list: copy.copiesInUse, drop: copy.dropCopy,
    // Copy-first saves are awaited where they're made (the next page reads them); the fallback-only copy is kept after the response
    save: (k, v, readAt) => { if (first) return copy.saveCopy(k, v, readAt); try { after(() => copy.saveCopy(k, v)); } catch { return copy.saveCopy(k, v); } },
  });
}
