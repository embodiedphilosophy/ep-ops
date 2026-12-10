import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canPayroll } from '@/lib/ops/nav';
import { ConflictError } from '@/lib/ops/store';
import { MONTH, monthView } from '@/lib/ops/payroll';
import * as gusto from '@/lib/ops/gusto';
import { peopleToPay } from '@/lib/ops/gustomath';

// Payroll › Push to Gusto (lib/ops/gusto.js). Directors and the Payroll role; connecting / disconnecting Gusto is
// directors only. Only a finalized month goes to Gusto, so what Gusto pays is the month's final accounting.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
async function who() {
  const user = await currentUser();
  if (!user) return [null, fail('Please sign in again', 401)];
  if (!canPayroll(user)) return [null, fail('Payroll is only for Jacob and the people he gives access', 403)];
  return [user];
}

// GET ?month=YYYY-MM → { status (connected?), push (the month's last check or payment), people (who'd be paid, matched), contractors (names to pick from) }
export async function GET(req) {
  const [user, denied] = await who(); if (!user) return denied;
  const month = new URL(req.url).searchParams.get('month') || '';
  if (!MONTH.test(month)) return fail('Pick a month');
  const st = await gusto.status();
  // Until Ops can reach EP's real Gusto account (Gusto only grants its API to companies building for many customers),
  // the month goes to Gusto through Claude's Gusto connection: the page shows the list ready for it.
  if (!st.connected || st.env === 'demo') {
    try { const v = await monthView(month); return NextResponse.json({ status: st, push: null, people: [], contractors: [], locked: v.locked, ready: peopleToPay(v.lines) }); }
    catch (e) { return NextResponse.json({ status: st, error: e.message, push: null, people: [], contractors: [], ready: [] }); }
  }
  try {
    const v = await monthView(month);
    let push = await gusto.getPush(month);
    if (push?.state === 'sent' && push.status !== 'Funded') push = await gusto.refresh(month).catch(() => push);
    const [people, list] = await Promise.all([gusto.plan(month, v.lines), gusto.contractors()]);
    return NextResponse.json({ status: st, push, locked: v.locked, people,
      contractors: list.filter(c => c.active).map(c => ({ uuid: c.uuid, name: c.name, email: c.email })).sort((a, b) => a.name.localeCompare(b.name)) });
  } catch (e) { console.error('Gusto read failed', e.message); return NextResponse.json({ status: st, error: e.message, push: null, people: [], contractors: [] }); }
}

// POST { action: 'preview', month, check_date } | { action: 'pay', month, total } | { action: 'cancel' | 'clear', month }
//      { action: 'match', email, name, contractor_uuid } | { action: 'disconnect' } (director)
export async function POST(req) {
  const [user, denied] = await who(); if (!user) return denied;
  const b = await req.json().catch(() => ({})), by = user.name || user.email, month = String(b.month || '');
  try {
    if (b.action === 'disconnect') { if (!user.director) return fail('Only a director changes this', 403); await gusto.disconnect(); return NextResponse.json({ ok: true, message: 'Gusto is disconnected.' }); }
    if (b.action === 'match') { await gusto.saveMatch(b, by); return NextResponse.json({ ok: true }); }
    if (!MONTH.test(month)) return fail('Pick a month');
    const v = await monthView(month);
    if (b.action === 'preview') {
      if (!v.locked) return fail('Finalize the month’s accounting first: Gusto gets the final numbers.');
      const r = await gusto.preview(month, v.lines, b.check_date, by);
      return NextResponse.json({ ok: true, push: r, message: `Gusto checked ${r.people.length} payment${r.people.length === 1 ? '' : 's'}: nothing has been paid yet.` });
    }
    if (b.action === 'pay') {
      if (!v.locked) return fail('Finalize the month’s accounting first.');
      const r = await gusto.pay(month, v.lines, by, b.total);
      return NextResponse.json({ ok: true, push: r, message: `Sent to Gusto: ${r.people.length} payment${r.people.length === 1 ? '' : 's'}, paid on ${r.check_date}. You can cancel until Gusto takes the money${r.debit_date ? ` (${r.debit_date})` : ''}.` });
    }
    if (b.action === 'cancel') { await gusto.cancel(month, by); return NextResponse.json({ ok: true, message: 'Cancelled in Gusto. Nobody will be paid from it.' }); }
    if (b.action === 'clear') { await gusto.clearPreview(month); return NextResponse.json({ ok: true }); }
    return fail('Unknown action');
  } catch (e) {
    if (e instanceof ConflictError) return fail('Someone else changed this at the same time. Reload and try again.', 409);
    console.error('Gusto action failed', b.action, e.message);
    return fail(e.message, 502);
  }
}
