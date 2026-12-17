import crypto from 'crypto';

// Google service account (private access to the calendar sheet).
// Vercel: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';
const cache = new Map(); // scope → { token, exp }
const b64u = s => Buffer.from(s).toString('base64url');

export const googleConfigured = () => !!(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && process.env.GOOGLE_PRIVATE_KEY);

// The service account's private key, however it was pasted into Vercel: the bare key, the key with its
// surrounding quotes or a trailing comma, the `"private_key": "…"` line, or the whole downloaded JSON file.
export function privateKey(raw = process.env.GOOGLE_PRIVATE_KEY || '') {
  let k = String(raw).trim();
  if (k.startsWith('{')) { try { k = JSON.parse(k).private_key || k; } catch { /* not JSON after all */ } }
  k = k.replace(/^"?private_key"?\s*:\s*/, '').replace(/,\s*$/, '').trim();
  if (/^"[\s\S]*"$/.test(k)) { try { k = JSON.parse(k); } catch { k = k.slice(1, -1); } }
  k = k.replace(/\\n/g, '\n').replace(/\r/g, '');
  const label = /BEGIN RSA PRIVATE KEY/.test(k) ? 'RSA PRIVATE KEY' : 'PRIVATE KEY';
  const body = k.replace(/-----(BEGIN|END)[A-Z ]*-----/g, '').replace(/[^A-Za-z0-9+/=]/g, '');
  if (!body) throw new Error('GOOGLE_PRIVATE_KEY is empty');
  return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
}

// `sub`: act as that Workspace user (domain-wide delegation), e.g. to save files into their Drive; left out, the service account acts as itself
async function token(scope = SHEETS_SCOPE, sub = '') {
  const ck = sub ? `${scope} ${sub}` : scope;
  const cached = cache.get(ck);
  if (cached && Date.now() < cached.exp) return cached.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64u(JSON.stringify({
    iss: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL, scope, ...(sub ? { sub } : {}),
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600,
  }));
  const key = privateKey();
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${claim}`).sign(key).toString('base64url');
  const res = await fetch(process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, next: { revalidate: 3000 },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }),
  });
  if (!res.ok) throw new Error(`Google auth failed: ${res.status} ${await res.text()}`);
  const j = await res.json();
  cache.set(ck, { token: j.access_token, exp: Date.now() + (j.expires_in - 60) * 1000 });
  return j.access_token;
}

// Every cached sheet read carries this tag, so a dashboard save can expire them all at once (lib/ops/refresh.js)
export const delegatedToken = (scope, sub) => token(scope, sub);
export const SHEET_TAG = 'sheet';

// render: FORMATTED_VALUE (what people see) or FORMULA (shows "=…" for formula cells)
// tags: the cache tags (default: the shared sheet tag that every save expires). Google allows ~60 reads a minute: a read refused for that
// (429) is tried again, a little later, instead of failing the page.
// Display reads (not fresh) are kept fast when Google is busy (Dec 2026: Social took 28 seconds while two refused reads waited 2+4+8 s each):
//  - the same read already on its way is shared, not sent again;
//  - refused for being over the limit, a display read shows the last good copy this server has, straight away, instead of waiting;
//  - a tab that doesn't exist yet (400 "Unable to parse range") is remembered for a minute, so it isn't asked for on every page load
//    (failed reads are never cached, so each one used up the limit). Saves always read fresh and skip all three.
const lastGood = new Map(), missing = new Map(), inFlight = new Map();
const MISSING_MS = 60_000;
// An optional lasting copy of display reads, shared by every server (ep-ops keeps one in its database: lib/ops/sheetcopy.js, set up in
// instrumentation.js). The copy above lives in one server's memory, and Vercel keeps starting fresh servers, so on a busy minute a page
// often had no copy and sat through 2 + 4 + 8 seconds of waiting (Dec 2026: Programs took 17 seconds). With a lasting copy a refused read
// shows it straight away. Apps that don't set one (the website) behave as before.
// Kept on globalThis, not in this module: Next bundles pages, routes and instrumentation.js separately, each with its own copy of this
// file, so a module variable set at start-up (instrumentation.js) was never seen by the pages (Dec 17 2026: one busy minute on Google took
// every Ops page down, the Team read included, with the copy sitting unused in the database).
const READ_BACKUP = Symbol.for('ep.sheets.readBackup');
const backupOf = () => globalThis[READ_BACKUP] || null;
const saved = new Map(); // url → when this server last saved it (at most once every 5 minutes)
export const setReadBackup = b => { globalThis[READ_BACKUP] = b; };
function keep(url, values) {
  const backup = backupOf();
  if (!backup || Date.now() - (saved.get(url) || 0) < 300_000) return;
  saved.set(url, Date.now());
  try { Promise.resolve(backup.save(url, values)).catch(() => {}); } catch {}
}
async function fromBackup(url) {
  const backup = backupOf();
  if (!backup) return null;
  try { return (await backup.load(url)) || null; } catch { return null; }
}
export async function readRange(sheetId, range, { fresh = false, render = 'FORMATTED_VALUE', tags = [SHEET_TAG] } = {}) {
  const url = `${process.env.SHEETS_BASE || 'https://sheets.googleapis.com'}/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}?valueRenderOption=${render}`;
  if (fresh) return readOnce(url, range, { fresh, tags });
  const gone = missing.get(url);
  if (gone && gone.until > Date.now()) throw new Error(gone.message);
  if (inFlight.has(url)) return inFlight.get(url);
  const p = readOnce(url, range, { fresh, tags, fallback: lastGood.get(url) })
    .then(v => { lastGood.set(url, v); missing.delete(url); keep(url, v); return v; })
    .catch(e => { if (/: 400 /.test(e.message) && /parse range/i.test(e.message)) missing.set(url, { until: Date.now() + MISSING_MS, message: e.message }); throw e; })
    .finally(() => inFlight.delete(url));
  inFlight.set(url, p);
  return p;
}
async function readOnce(url, range, { fresh, tags, fallback }) {
  let res;
  // Google allows about 60 reads a minute. Over it (429), wait and try again: 2, 4 then 8 seconds (9 Dec 2026: a busy morning
  // left Programs saying "Couldn't load the program" after only 4.5 seconds of waiting). A display read with a good copy uses that instead.
  for (let i = 0; i < 4; i++) {
    res = await fetch(url, { headers: { Authorization: `Bearer ${await token()}` }, ...(fresh || i ? { cache: 'no-store' } : { next: { revalidate: 300, tags } }) });
    if (res.status !== 429 || i === 3) break;
    if (fallback) return fallback;
    if (!fresh && i === 0) { const b = await fromBackup(url); if (b) return b; }
    await new Promise(r => setTimeout(r, 2000 * 2 ** i));
  }
  if (!res.ok) throw new Error(`Sheets read failed (${range}): ${res.status} ${googleMessage(await res.text())}`.trim());
  return (await res.json()).values || [];
}

export async function writeRange(sheetId, range, values) {
  const url = `${process.env.SHEETS_BASE || 'https://sheets.googleapis.com'}/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;
  const res = await fetch(url, { method: 'PUT', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values }), cache: 'no-store' });
  if (!res.ok) throw new Error(`Sheets write failed (${range}): ${res.status}`);
}

// Write several single cells in one request: [{ range: "'Tab'!C12", value }]
// typed: write as if a person typed it (so "2026-10-21" becomes a real date); otherwise exactly as given
export async function writeCells(sheetId, cells, { typed = false } = {}) {
  const url = `${process.env.SHEETS_BASE || 'https://sheets.googleapis.com'}/v4/spreadsheets/${sheetId}/values:batchUpdate`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ valueInputOption: typed ? 'USER_ENTERED' : 'RAW', data: cells.map(c => ({ range: c.range, values: c.values || [[c.value]] })) }) });   // c.values: a whole block (a row), else one cell
  if (!res.ok) throw new Error(`Sheets write failed: ${res.status}`);
}

// Copy one tab (by its numeric sheet id) from another spreadsheet into this one, then name it
export async function copyTab(fromSheetId, tabId, toSheetId, title) {
  const base = process.env.SHEETS_BASE || 'https://sheets.googleapis.com';
  const auth = { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' };
  const res = await fetch(`${base}/v4/spreadsheets/${fromSheetId}/sheets/${tabId}:copyTo`, { method: 'POST', headers: auth, cache: 'no-store', body: JSON.stringify({ destinationSpreadsheetId: toSheetId }) });
  if (!res.ok) throw new Error(`Couldn’t copy the tab: ${res.status}`);
  const { sheetId } = await res.json();
  const ren = await fetch(`${base}/v4/spreadsheets/${toSheetId}:batchUpdate`, { method: 'POST', headers: auth, cache: 'no-store',
    body: JSON.stringify({ requests: [{ updateSheetProperties: { properties: { sheetId, title }, fields: 'title' } }] }) });
  if (!ren.ok) throw new Error(`Copied, but couldn’t rename it to "${title}": ${ren.status}`);
}

// The human message inside a Google error body (never the whole body)
export function googleMessage(text) {
  try { return String(JSON.parse(text)?.error?.message || '').slice(0, 240); } catch { return String(text || '').slice(0, 160); }
}

// Add a tab (no-op if Google says it already exists)
export async function addTab(sheetId, title) {
  const url = `${process.env.SHEETS_BASE || 'https://sheets.googleapis.com'}/v4/spreadsheets/${sheetId}:batchUpdate`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }) });
  if (!res.ok) { const t = await res.text(); if (!/already exists/i.test(t)) throw new Error(`Could not add the "${title}" tab: ${res.status} ${googleMessage(t)}`); }
}

// Make sure a tab has at least `rows` rows (a new row past the end of the grid can't be written otherwise)
export async function ensureRows(sheetId, title, rows) {
  const base = process.env.SHEETS_BASE || 'https://sheets.googleapis.com';
  const auth = { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' };
  const meta = await fetch(`${base}/v4/spreadsheets/${sheetId}?fields=sheets.properties`, { headers: auth, cache: 'no-store' });
  if (!meta.ok) throw new Error(`Sheets read failed (tab sizes): ${meta.status}`);
  const tab = ((await meta.json()).sheets || []).map(s => s.properties).find(p => p.title === title);
  if (!tab) throw new Error(`No "${title}" tab`);
  const have = tab.gridProperties?.rowCount || 0;
  if (have >= rows) return;
  const res = await fetch(`${base}/v4/spreadsheets/${sheetId}:batchUpdate`, { method: 'POST', headers: auth, cache: 'no-store',
    body: JSON.stringify({ requests: [{ appendDimension: { sheetId: tab.sheetId, dimension: 'ROWS', length: Math.max(rows - have, 50) } }] }) });
  if (!res.ok) throw new Error(`Couldn’t add rows to "${title}": ${res.status}`);
}

// Make sure a tab is at least `cols` columns wide (writing past the grid's last column fails with a 400)
export async function ensureCols(sheetId, title, cols) {
  const base = process.env.SHEETS_BASE || 'https://sheets.googleapis.com';
  const auth = { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' };
  const meta = await fetch(`${base}/v4/spreadsheets/${sheetId}?fields=sheets.properties`, { headers: auth, cache: 'no-store' });
  if (!meta.ok) throw new Error(`Sheets read failed (tab sizes): ${meta.status}`);
  const tab = ((await meta.json()).sheets || []).map(s => s.properties).find(p => p.title === title);
  if (!tab) throw new Error(`No "${title}" tab`);
  const have = tab.gridProperties?.columnCount || 0;
  if (have >= cols) return;
  const res = await fetch(`${base}/v4/spreadsheets/${sheetId}:batchUpdate`, { method: 'POST', headers: auth, cache: 'no-store',
    body: JSON.stringify({ requests: [{ appendDimension: { sheetId: tab.sheetId, dimension: 'COLUMNS', length: cols - have } }] }) });
  if (!res.ok) throw new Error(`Couldn’t add columns to "${title}": ${res.status}`);
}

// Rows → objects, using the first row as headers (lower-cased, spaces → _)
export function toObjects(values) {
  const [head, ...rows] = values;
  if (!head) return [];
  const keys = head.map(h => String(h).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''));
  return rows.map((r, i) => Object.fromEntries([...keys.map((k, j) => [k, String(r[j] ?? '').trim()]), ['_row', i + 2]]));
}

// Add rows under the last row of a tab
// typed: as if a person typed it (dates become dates, "12.50" a number), the way Make adds ledger rows; otherwise exactly as given
export async function appendRows(sheetId, range, values, { typed = false } = {}) {
  const url = `${process.env.SHEETS_BASE || 'https://sheets.googleapis.com'}/v4/spreadsheets/${sheetId}/values/${encodeURIComponent(range)}:append?valueInputOption=${typed ? 'USER_ENTERED' : 'RAW'}&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ values }), cache: 'no-store' });
  if (!res.ok) throw new Error(`Sheets append failed (${range}): ${res.status}`);
}

// Column letter for a 0-based index (0 → A, 26 → AA)
export const colLetter = i => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };

// Events on a Google Calendar shared with the service account ("See all event details").
// Recurring events are expanded; results are cached for 5 minutes.
export async function calendarEvents(calendarId, timeMin, timeMax) {
  const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', timeMin, timeMax, maxResults: '250' });
  const url = `${process.env.CALENDAR_API_BASE || 'https://www.googleapis.com'}/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${q}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${await token('https://www.googleapis.com/auth/calendar.readonly')}` }, next: { revalidate: 300 } });
  if (!res.ok) {
    let why = ''; try { why = (await res.json()).error?.message || ''; } catch {}
    throw new Error(`Calendar read failed: ${res.status} ${why}`.trim());
  }
  return (await res.json()).items || [];
}
