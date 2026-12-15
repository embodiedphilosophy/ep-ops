// The Composer popup (over Social › Calendar) keeps your edits when you close it: ✕, Escape and the arrows save an edited post first; a new post asks
// instead; closing the tab with unsaved changes warns. Mock only. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const { execSync } = require('child_process');
const O = __dirname + '/out';
const ck = e => execSync(`node ${__dirname}/cookie.mjs ${e}`, { env: { ...process.env, OPS_SECRET: require('fs').readFileSync(O + '/ops_secret', 'utf8').trim() } }).toString().trim();
const pic = r => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500"><rect width="400" height="500" fill="#8a6d4a"/></svg>' });
let fails = 0; const t = (n, ok, x = '') => { console.log(ok ? 'ok  ' : 'FAIL', n, x); if (!ok) fails++; };
const C = ck('jacob@embodiedphilosophy.com');
const plan = () => JSON.parse(execSync(`curl -s -H "Cookie: ep_ops=${C}" "http://localhost:3100/api/ops/social?view=plan"`).toString());
(async () => {
  const b = await chromium.launch(), errs = [], dialogs = [];
  const c = await b.newContext({ viewport: { width: 1440, height: 1500 } });
  await c.addCookies([{ name: 'ep_ops', value: C, domain: 'localhost', path: '/' }]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => { dialogs.push(d.type()); d.accept(); });
  await p.route('https://lh3.googleusercontent.com/**', pic); await p.route(/picsum/, pic);
  const editable = plan().rows.find(r => ['Proposed', 'Needs edit', 'Draft'].includes(r.values.status) && r.values.caption);
  t('the mock has an editable post', !!editable); if (!editable) process.exit(1);
  const open = async row => { await p.goto(`http://localhost:3100/ops/publish?view=compose&row=${row}`, { waitUntil: 'networkidle' }); await p.waitForSelector('[role=dialog] #c-caption'); };

  // 1. ✕ after an edit saves it
  await open(editable.row);
  await p.fill('#c-caption', editable.values.caption + ' LEAVE-TEST-1');
  await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForFunction(() => !location.search.includes('view=compose'), null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(800);
  t('✕ closes the popup, back on the calendar', (!/view=compose/.test(p.url()) && /\/ops\/publish/.test(p.url())), p.url());
  t('and the edit was saved on the way', /LEAVE-TEST-1/.test(plan().rows.find(r => r.row === editable.row).values.caption));
  t('with no “leave?” prompt', dialogs.length === 0, dialogs.join());

  // 2. Escape saves too
  await open(editable.row);
  await p.fill('#c-caption', editable.values.caption + ' LEAVE-TEST-2');
  await p.keyboard.press('Escape'); await p.waitForTimeout(2500);
  t('Escape saves the edit before closing', /LEAVE-TEST-2/.test(plan().rows.find(r => r.row === editable.row).values.caption) && !/view=compose/.test(p.url()), p.url());

  // 3. No edit: leaving is immediate and writes nothing
  await open(editable.row);
  const before = plan().rows.find(r => r.row === editable.row).values.updated_at;
  await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForFunction(() => !location.search.includes('view=compose'), null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(800);
  t('with nothing changed, leaving saves nothing', plan().rows.find(r => r.row === editable.row).values.updated_at === before && dialogs.length === 0);

  // 4. Pressing Save, then leaving: no prompt
  await open(editable.row);
  await p.fill('#c-caption', editable.values.caption + ' LEAVE-TEST-3');
  await p.locator('button', { hasText: /^Save 1 change$/ }).click(); await p.waitForTimeout(1500);
  await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForFunction(() => !location.search.includes('view=compose'), null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(800);
  t('Save then ✕: saved, no prompt', /LEAVE-TEST-3/.test(plan().rows.find(r => r.row === editable.row).values.caption) && dialogs.length === 0, dialogs.join());

  // 5. A new post isn't added on the way out: you're asked
  await p.goto('http://localhost:3100/ops/publish?view=compose&kind=post', { waitUntil: 'networkidle' }); await p.waitForSelector('[role=dialog] #c-caption');
  const n = plan().rows.length;
  await p.fill('#c-caption', 'An unsaved new post');
  await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForTimeout(2000);
  t('a new post asks before leaving and adds nothing', dialogs.includes('confirm') && plan().rows.length === n, dialogs.join());

  // 6. Reloading with unsaved changes warns
  dialogs.length = 0;
  await open(editable.row);
  await p.fill('#c-caption', 'unsaved ' + Date.now());
  await p.reload().catch(() => {}); await p.waitForTimeout(1000);
  t('closing or reloading with unsaved changes warns', dialogs.includes('beforeunload'), dialogs.join());

  // 7. Swapping the picture from the library saves, then leaves (the picture link is a formula with MOCK_PIC_FORMULA=1)
  if (process.env.MOCK_PIC_FORMULA) {
    dialogs.length = 0;
    await open(editable.row);
    const was = plan().rows.find(r => r.row === editable.row).values.image_id;
    await p.locator('button:text-is("Swap from the library")').click(); await p.waitForTimeout(900);
    const pick = p.locator('.ops-se-picker .grid li button'); const k = await pick.count();
    for (let i = 0; i < k; i++) { await pick.nth(i).click(); await p.waitForTimeout(300); if (await p.locator('text=New picture chosen').count()) break; await p.locator('button:text-is("Swap from the library")').click(); await p.waitForTimeout(600); }
    await p.locator('[role=dialog] button[aria-label=Close]').click(); await p.waitForFunction(() => !location.search.includes('view=compose'), null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(800);
    const now = plan().rows.find(r => r.row === editable.row).values.image_id;
    t('a picture swapped from the library is saved when leaving', (!/view=compose/.test(p.url()) && /\/ops\/publish/.test(p.url())) && now && now !== was, `${was} → ${now}`);
  }

  t('no page errors', !errs.length, errs.join(' | '));
  await b.close(); console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
