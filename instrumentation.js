// Runs once when each server starts (Next.js). Gives the sheet reader its lasting copy in the database (lib/ops/sheetcopy.js), so a
// read Google refuses on a busy minute shows the last good copy instead of making the page wait. Copies are saved after the response
// (next/server `after`), so keeping them never slows a page.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const [{ setReadBackup }, { saveCopy, loadCopy, sheetCopyAvailable }, { after }] = await Promise.all([import('./lib/google'), import('./lib/ops/sheetcopy'), import('next/server')]);
  if (!sheetCopyAvailable()) return;
  setReadBackup({ load: loadCopy, save: (k, v) => { try { after(() => saveCopy(k, v)); } catch { return saveCopy(k, v); } } });
}
