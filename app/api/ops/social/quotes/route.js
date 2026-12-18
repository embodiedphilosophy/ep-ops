import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSocial } from '@/lib/ops/nav';
import { readPlain, addPlainRows, ensureColumns } from '@/lib/ops/store';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
const SHEET = { sheet: 'social' };
const clean = (x, n) => String(x ?? '').replace(/\r/g, '').replace(/[ \t]+\n/g, '\n').trim().slice(0, n);

// POST { quotes: [{ quote, author, work, themes }], set_name, verified }  → new Quote Library rows, in the order given.
// "Add in bulk" sends these. IDs run Q-B001, Q-B002… (the post builder's quote picker reads quotes whose id starts with Q, grouped by
// their work; a quote with no work of its own takes the set's name, so a set shows there as one group, in order).
// Quotes are copied exactly as typed. They're only marked verified when the person ticked that they checked them against the source.
export async function POST(req) {
  const user = await currentUser();
  if (!canEditSocial(user)) return NextResponse.json({ error: 'Only the social team can add quotes' }, { status: 403 });
  const b = await req.json().catch(() => ({})), who = user.name || user.email;
  const set_name = clean(b.set_name, 80), verified = b.verified === true ? 'TRUE' : 'FALSE';
  const list = (Array.isArray(b.quotes) ? b.quotes : []).map(q => ({ quote: clean(q?.quote, 2000), author: clean(q?.author, 120), work: clean(q?.work, 200), themes: clean(q?.themes, 200) }))
    .filter(q => q.quote).slice(0, 300);
  if (!list.length) return NextResponse.json({ error: 'No quotes to add' }, { status: 400 });
  const missing = list.findIndex(q => !q.author);
  if (missing >= 0) return NextResponse.json({ error: `Quote ${missing + 1} needs an author (or fill in the author for all of them)` }, { status: 400 });
  try {
    await ensureColumns('Quote Library', ['set_name'], SHEET);
    const tab = await readPlain('Quote Library', SHEET);
    let n = Math.max(0, ...tab.rows.map(r => Number(String(r.values.quote_id).match(/^Q-B(\d+)$/)?.[1]) || 0));
    const have = new Set(tab.rows.map(r => String(r.values.quote || '').trim()));
    const fresh = list.filter(q => !have.has(q.quote)), skipped = list.length - fresh.length;
    const rows = fresh.map(q => ({ quote_id: `Q-B${String(++n).padStart(3, '0')}`, quote: q.quote, author: q.author, work: q.work || set_name, themes: q.themes, set_name, verified, added_by: who }));
    if (rows.length) await addPlainRows('Quote Library', rows, { who, ...SHEET, label: `${rows.length} quote${rows.length === 1 ? '' : 's'} added in bulk${set_name ? ` (${set_name})` : ''}` });
    refreshSite();
    return NextResponse.json({ ok: true, added: rows.length, skipped, ids: rows.map(r => r.quote_id) });
  } catch (e) {
    console.error('Bulk quotes failed', e.message);
    return NextResponse.json({ error: `Couldn’t add the quotes (${e.message})` }, { status: 502 });
  }
}
