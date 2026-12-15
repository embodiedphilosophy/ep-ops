// Errors & Fixes ↔ the feedback sheet, end to end against a local stand-in for Google Sheets (two spreadsheets: the calendar sheet with
// the Fixes Log, and the feedback sheet with the form tab and Elena's list) and for Motion. Nothing real is contacted.
// node --import ./scripts/ce-test/register.mjs scripts/ops-test/fixes-sheet-world.mjs
import http from 'node:http';
import crypto from 'node:crypto';

const FORM_HEAD = ['Timestamp', "What's the problem, bug or suggestion?", 'Where in the platform or website did this happen?', 'Screenshot or screen recording (link)', 'Your name and/or email'];
const LIST_HEAD = ['resolved? @Jacob', 'Report', 'date seen', 'type', 'criticality', 'detail', 'location', 'url'];
const books = {
  cal: { 'Change Log': [['when', 'who', 'tab', 'id', 'field', 'from', 'to']], Team: [['name', 'email', 'type', 'roles', 'active'], ['Jacob Kyle', 'j@example.com', 'director', 'Director', 'TRUE']] },
  fb: {
    'Form for everyone': [FORM_HEAD],
    'List - Elena': [LIST_HEAD,
      ['FALSE', 'Floss', 'Nov 20', 'refinement', 'high', 'On upcoming events, can only see one meditation Monday, not all.', 'WEBSITE ', 'https://www.embodiedphilosophy.com/events'],
      ['TRUE', '', 'Nov 10', 'refinement', 'low', 'counter set to days', 'Home'],
      ['FALSE', '', 'Nov 10', 'bug', 'high', 'some events seem to not appear in (my) calendar', 'Calendar/Today'],
      ['FALSE', '', 'Nov 10', 'refinement', 'high', 'sensitive information on the members page', 'Members space'],
      ['FALSE']],
  },
};
const col = s => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
const parse = r => { const m = r.match(/^'?(.*?)'?!([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/); return { tab: m[1].replace(/''/g, "'"), c: col(m[2]), r: +m[3] - 1 }; };
const put = (sheet, tab, r, c, v) => { const g = books[sheet][tab]; while (g.length <= r) g.push([]); const row = g[r]; while (row.length <= c) row.push(''); row[c] = v; };
const writes = [];
const server = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  const rawB = Buffer.concat(chunks).toString(); let body = {}; try { body = rawB ? JSON.parse(rawB) : {}; } catch { /* the token form */ }
  const u = new URL(req.url, 'http://x');
  const json = (o, s = 200) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/token') return json({ access_token: 'gt', expires_in: 3600 });
  if (u.pathname.startsWith('/motion')) return json({ message: 'no motion in tests' }, 503);
  const m = u.pathname.match(/^\/sheets\/v4\/spreadsheets\/([^/:]+)(.*)$/); if (!m) return json({ error: 'unexpected ' + u.pathname }, 500);
  const [, id, rest] = m, book = books[id];
  if (!book) return json({ error: { message: 'The caller does not have permission' } }, 403);
  if (rest === '' && req.method === 'GET') return json({ sheets: Object.keys(book).map((title, i) => ({ properties: { title, sheetId: i, gridProperties: { rowCount: 1000, columnCount: 26 } } })) });
  if (rest === ':batchUpdate') { for (const q of body.requests || []) if (q.addSheet) { const t = q.addSheet.properties.title; if (book[t]) return json({ error: { message: 'already exists' } }, 400); book[t] = []; } return json({}); }
  if (rest === '/values:batchUpdate') { for (const d of body.data) { const p = parse(d.range); let v = d.values[0][0]; put(id, p.tab, p.r, p.c, v); writes.push(`${id} ${body.valueInputOption} ${d.range}=${v}`); } return json({}); }
  const vr = rest.match(/^\/values\/(.+?)(:append)?$/); const range = vr && decodeURIComponent(vr[1]);
  if (vr && vr[2]) { const p = parse(range.includes('!') ? range : `${range}!A1`); for (const line of body.values) book[p.tab].push(line.map(String)); writes.push(`${id} APPEND ${p.tab}`); return json({}); }
  if (vr && req.method === 'PUT') { const p = parse(range); body.values.forEach((line, i) => line.forEach((v, j) => { if (v !== null) put(id, p.tab, p.r + i, p.c + j, String(v)); })); writes.push(`${id} PUT ${range}`); return json({}); }
  if (vr && req.method === 'GET') { const p = parse(range); if (!book[p.tab]) return json({ error: { message: 'Unable to parse range' } }, 400); return json({ values: book[p.tab].slice(p.r) }); }
  json({ error: 'unexpected ' + req.method + ' ' + u.pathname }, 500);
});
await new Promise(r => server.listen(0, r));
const B = `http://127.0.0.1:${server.address().port}`;
const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
for (const k of ['DATABASE_URL', 'POSTGRES_URL', 'MOTION_API_KEY', 'REVALIDATE_SECRET']) delete process.env[k];
Object.assign(process.env, { SHEETS_BASE: `${B}/sheets`, GOOGLE_TOKEN_URL: `${B}/token`, CALENDAR_SHEET_ID: 'cal', FEEDBACK_SHEET_ID: 'fb', MOTION_BASE: `${B}/motion`,
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'robot@example.com', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }), SITE_URL: B });
const errs = []; console.error = (...a) => errs.push(a.join(' '));
const S = await import('../../lib/ops/fixsheet.js');
const F = await import('../../lib/ops/fixes.js');
let bad = 0; const t = (n, ok, x = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : '  ' + JSON.stringify(x).slice(0, 700)}`); if (!ok) bad++; };
const head = tab => books.fb[tab][0], at = (tab, r, name) => books.fb[tab][r - 1]?.[head(tab).indexOf(name)] ?? '';
const log = () => books.cal['Fixes Log'] || [];
const fixes = async () => F.loadFixes({ fresh: true });

put('fb', 'List - Elena', 4, 9, 'Needs Jake'); put('fb', 'List - Elena', 4, 10, 'A Circle setting: needs his yes.');
const dry = await S.syncFeedback({ today: '2026-12-15', dry: true });
t('a preview counts and writes nothing', dry.imported === 4 && dry.closed === 0 && writes.length === 0, { dry, writes });

const one = await S.syncFeedback({ today: '2026-12-15' });
let all = await fixes();
t('four rows came in (the empty one skipped)', one.imported === 4 && all.length === 4, { one, all: all.map(f => f.title) });
t('both tabs got the Ops columns; the form tab its Resolved box', SYNC(head('List - Elena')) && SYNC(head('Form for everyone')) && head('Form for everyone').includes('Resolved'), [head('List - Elena'), head('Form for everyone')]);
function SYNC(h) { return ['Ops ID', 'Status', 'What was done', 'Done on'].every(c => h.includes(c)); }
const ev = all.find(f => /meditation Monday/.test(f.title)), done = all.find(f => /counter/.test(f.title)), cal = all.find(f => /calendar/.test(f.title));
t('the website one: from Floss, the website, its source', ev.reported_by === 'Floss' && ev.system === 'website' && ev.source === 'List - Elena!2' && ev.status === 'New', ev);
const nj = all.find(f => /sensitive/.test(f.title));
t('a status written in the sheet is kept, with its words as the notes', nj.status === 'Needs Jake' && /needs his yes/.test(nj.notes) && at('List - Elena', 5, 'Status') === 'Needs Jake', nj);
t('a row already ticked comes in as Fixed', done.status === 'Fixed' && done.fixed_by === 'Feedback sheet', done);
t('each row now carries its Ops ID and status', at('List - Elena', 2, 'Ops ID') === ev.id && at('List - Elena', 2, 'Status') === 'New' && at('List - Elena', 3, 'Status') === 'Fixed', books.fb['List - Elena']);
t('the task store was tried for the open ones (no store in tests), and the rows were saved anyway', errs.filter(e => /Fix task not made/.test(e)).length === 2 /* not for Needs Jake */, errs);
t('the changes are on the Change Log, marked as the feedback sheet', books.cal['Change Log'].some(l => l[1] === 'Feedback sheet' && /Feedback: List - Elena/.test(l[2])));

const n = writes.length, again = await S.syncFeedback({ today: '2026-12-15' });
t('a second run changes nothing', again.imported === 0 && again.closed === 0 && again.mirrored === 0 && writes.length === n, { again, w: writes.slice(n) });

// Ops → sheet: fixed in Ops, the row says so and its box is ticked (typed, so it is a real checkbox)
const jake = { name: 'Jacob Kyle' };
const r = await F.changeFix(ev.id, 'fixed', { notes: 'The events page now lists every Meditation Monday.' }, jake, true, {});
t('marked fixed in Ops', r.fix?.status === 'Fixed', r);
t('the sheet row follows: status, what was done, the day, ticked', at('List - Elena', 2, 'Status') === 'Fixed' && /every Meditation Monday/.test(at('List - Elena', 2, 'What was done'))
  && /^\d{4}-\d{2}-\d{2}$/.test(at('List - Elena', 2, 'Done on')) && at('List - Elena', 2, 'resolved? @Jacob') === 'TRUE', books.fb['List - Elena'][1]);
t('the tick was written typed, the words raw', writes.some(w => /USER_ENTERED 'List - Elena'!A2=TRUE/.test(w)) && writes.some(w => /RAW 'List - Elena'!.*=The events page/.test(w)), writes.slice(-6));

// sheet → Ops: ticked in the sheet closes it in Ops
put('fb', 'List - Elena', 3, 0, 'TRUE');
const three = await S.syncFeedback({ today: '2026-12-15' });
all = await fixes();
t('ticking resolved in the sheet closes it in Ops', three.closed === 1 && all.find(f => f.id === cal.id).status === 'Fixed' && /Ticked resolved/.test(all.find(f => f.id === cal.id).notes), { three, f: all.find(f => f.id === cal.id) });

// sheet → Ops: a Needs Jake row ticked, with the outcome written in the sheet, closes with that outcome and stays ticked
const njRow = books.fb['List - Elena'].findIndex(r => r.includes(nj.id)) + 1, eh = head('List - Elena');
put('fb', 'List - Elena', njRow - 1, 0, 'TRUE'); put('fb', 'List - Elena', njRow - 1, eh.indexOf('Status'), 'Not needed');
put('fb', 'List - Elena', njRow - 1, eh.indexOf('What was done'), 'Members can no longer open the directory.');
const njSync = await S.syncFeedback({ today: '2026-12-15' });
all = await fixes();
const njNow = all.find(f => f.id === nj.id);
t('a ticked Needs Jake row closes in Ops, keeping the status and words written in the sheet', njSync.closed === 1 && njNow.status === 'Not needed' && /no longer open the directory/.test(njNow.notes), { njSync, njNow });
t('…and the sheet keeps the tick and the words', at('List - Elena', njRow, 'resolved? @Jacob') === 'TRUE' && at('List - Elena', njRow, 'Status') === 'Not needed' && /no longer open/.test(at('List - Elena', njRow, 'What was done')), books.fb['List - Elena'][njRow - 1]);

// a reopened fix unticks its row
await F.changeFix(cal.id, 'reopen', {}, jake, true, {});
t('reopened in Ops: the box is unticked and the status says New', at('List - Elena', 4, 'resolved? @Jacob') === 'FALSE' && at('List - Elena', 4, 'Status') === 'New', books.fb['List - Elena'][3]);

// a report made in Ops lands on the form tab at once
const rep = await F.reportFix({ title: 'Checkout button does nothing', description: 'On the Winter Term page.', system: 'website', urgency: 'blocked' }, { name: 'Floss Harry' }, '2026-12-15');
const fr = books.fb['Form for everyone'], last = fr[fr.length - 1], fh = head('Form for everyone');
t('a report from Ops is a row on the form tab, with its Ops ID', /Checkout button does nothing/.test(last[1]) && last[4] === 'Floss Harry (in Ops)' && last[fh.indexOf('Ops ID')] === rep.fix.id, last);
all = await fixes();
t('…and the fix remembers its row', all.find(f => f.id === rep.fix.id).source === `Form for everyone!${fr.length}`, all.find(f => f.id === rep.fix.id));
const four = await S.syncFeedback({ today: '2026-12-15' });
t('the next sync doesn’t bring it in twice', four.imported === 0 && four.added === 0 && (await fixes()).length === 5, four);

// the sheet not shared with the robot yet
process.env.FEEDBACK_SHEET_ID = 'nope';
const no = await S.syncFeedback({ today: '2026-12-15' });
t('not shared yet: says so in plain words', no.connected === false && /Share it \(Editor\)/.test(no.message), no);
t('…and a report in Ops still saves', (await F.reportFix({ title: 'x', description: 'y' }, { name: 'Floss Harry' }, '2026-12-15')).fix.id.startsWith('FX-'));
server.close();
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
