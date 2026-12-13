// One-off: loads the handover documents into the Handbook tab (EP-Programming-Calendar), one page per markdown file in a folder.
//   node --import ./scripts/ce-test/register.mjs scripts/seed-handbook.mjs <folder>            → dry run: lists the pages, writes nothing
//   node --import ./scripts/ce-test/register.mjs scripts/seed-handbook.mjs <folder> --write    → writes (pages whose address already exists are left alone)
// "00 Start Here.md" becomes the page "Start here", first in the list. The number at the front of the file name sets the place in the list
// (×10, so there is room between pages); the title is the file's first "# heading" (or its name); the page address comes from the title.
// An optional first block  ---  audience: directors  ---  limits who can read the page (all, staff or directors). Needs CALENDAR_SHEET_ID and
// the Google service account in the environment. Ask Jacob before running with --write.
import fs from 'node:fs';
import path from 'node:path';
import { slugify } from '../lib/ops/mdlite.js';
import { HB_TAB, HB_COLS } from '../lib/ops/handbookmath.js';

const dir = process.argv[2], write = process.argv.includes('--write');
if (!dir || dir.startsWith('--')) { console.error('Usage: seed-handbook.mjs <folder of .md files> [--write]'); process.exit(1); }
const files = fs.readdirSync(dir).filter(f => /\.md$/i.test(f)).sort();
if (!files.length) { console.error(`No .md files in ${dir}`); process.exit(1); }

const pages = files.map((f, i) => {
  let md = fs.readFileSync(path.join(dir, f), 'utf8').replace(/\r\n?/g, '\n'), audience = 'all';
  const fm = /^---\n([\s\S]*?)\n---\n?/.exec(md);
  if (fm) { audience = /^audience:\s*(all|staff|directors)\s*$/mi.exec(fm[1])?.[1].toLowerCase() || 'all'; md = md.slice(fm[0].length); }
  const base = f.replace(/\.md$/i, ''), num = /^(\d+)\s*[-_. ]\s*(.*)$/.exec(base);
  const h1 = /^#\s+(.+?)\s*#*\s*$/m.exec(md);
  const title = (h1 ? h1[1] : (num ? num[2] : base)).trim();
  if (h1) md = md.replace(h1[0], '').replace(/^\n+/, '');
  return { slug: slugify(num ? num[2] : title), title, order: String(num ? Number(num[1]) * 10 : (i + 1) * 10), body_md: md.trim() + '\n', audience, updated_by: 'handover seed', updated_at: new Date().toISOString() };
});
for (const p of pages) { console.log(`  ${p.order.padStart(3)}  ${p.slug.padEnd(34)} ${p.audience.padEnd(10)} ${String(p.body_md.length).padStart(6)} chars  ${p.title}`); if (p.body_md.length > 45000) { console.error('  ^ too long for one cell (45,000 characters): split it into two files'); process.exit(1); } }
if (new Set(pages.map(p => p.slug)).size !== pages.length) { console.error('Two files give the same page address: rename one.'); process.exit(1); }
if (!write) { console.log('\nDry run: nothing written. Add --write to write.'); process.exit(0); }

const { readPlain, addPlainRows, createTab } = await import('../lib/ops/store.js');
let have = null;
try { have = new Set((await readPlain(HB_TAB)).rows.map(r => r.values.slug)); } catch { await createTab(HB_TAB, HB_COLS); have = new Set(); }
const fresh = pages.filter(p => !have.has(p.slug));
for (const p of pages) if (have.has(p.slug)) console.log(`  ${p.slug} is already in the Handbook: left alone.`);
if (fresh.length) await addPlainRows(HB_TAB, fresh, { who: 'handover seed', label: `${fresh.length} handover pages` });
console.log(`Wrote ${fresh.length} pages to the ${HB_TAB} tab.`);
