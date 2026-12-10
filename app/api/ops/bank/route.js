import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { bankStatus, linkToken, connect, disconnect, syncBank, toCheck, setCategory } from '@/lib/ops/bankfeed';
import { refreshSite } from '@/lib/ops/refresh';

// The bank feed (lib/ops/bankfeed.js), directors only.
// GET → { configured, items (no keys), last sync, cash, asOf, check: the feed's rows still to check }
// POST { action: 'link' } → { linkToken } for Plaid Link in the browser
//      { action: 'connect', publicToken, institution } → keeps the login (sealed), then syncs once
//      { action: 'disconnect', id } · { action: 'sync' } · { action: 'category', rows: [{ row, category }] }
export const dynamic = 'force-dynamic';
export const maxDuration = 120;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const plain = e => /isn’t set up/.test(e.message) ? e.message : /403/.test(e.message) ? 'The Revenue & Metrics sheet doesn’t let the dashboard write to it yet: share it with the dashboard’s Google account as an Editor.' : 'The bank feed couldn’t do that just now. Try again in a minute.';

async function director() {
  const user = await currentUser();
  return user?.director ? [user, null] : [null, bad(user ? 'Only directors see the bank feed' : 'Please sign in again', user ? 403 : 401)];
}

export async function GET() {
  const [user, denied] = await director(); if (!user) return denied;
  const status = await bankStatus();
  const check = status.items.length ? await toCheck().catch(() => []) : [];
  return NextResponse.json({ ...status, check });
}

export async function POST(req) {
  const [user, denied] = await director(); if (!user) return denied;
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === 'link') return NextResponse.json({ linkToken: await linkToken(user) });
    if (b.action === 'connect') {
      if (!b.publicToken) return bad('The bank didn’t finish connecting. Try again.');
      await connect({ publicToken: b.publicToken, institution: b.institution }, user);
      const r = await syncBank().catch(e => ({ error: plain(e) }));
      refreshSite();
      return NextResponse.json({ ok: true, message: r.error ? `Connected. The first sync didn’t finish (${r.error}); it tries again within the hour.` : `Connected. ${r.added} payment${r.added === 1 ? '' : 's'} added to Expenses; cash is up to date.` });
    }
    if (b.action === 'disconnect') { await disconnect(String(b.id || ''), user); return NextResponse.json({ ok: true, message: 'Disconnected. Nothing already in the sheet changes.' }); }
    if (b.action === 'sync') {
      const r = await syncBank();
      refreshSite();
      if (r.skipped) return bad(r.reason);
      return NextResponse.json({ ok: true, message: `${r.added ? `${r.added} new payment${r.added === 1 ? '' : 's'} added to Expenses` : 'No new payments'}; cash is up to date.${r.errors.length ? ` ${r.errors.join(' ')}` : ''}` });
    }
    // { action: 'category', rows: [{ row, category }] }: one payee's payments, or every payee at once ("File them as suggested")
    if (b.action === 'category') { const n = await setCategory({ rows: Array.isArray(b.rows) ? b.rows.slice(0, 3000) : [] }); refreshSite(); return NextResponse.json({ ok: true, message: `Filed ${n} payment${n === 1 ? '' : 's'}.` }); }
    return bad('Unknown action');
  } catch (e) { console.error('bank', e.code || '', String(e.message).slice(0, 120)); return bad(/^(Pick|That)/.test(e.message) ? e.message : plain(e), 502); }
}
