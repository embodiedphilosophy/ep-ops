import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, canAds, canEditEmail } from '@/lib/ops/nav';
import { launchResults } from '@/lib/ops/adslaunchresults';
import { settingOn, setSetting, EMAIL_TAGS } from '@/lib/ops/opssettings';
import { scrub } from '@/lib/ops/adscustomers';
import { refreshSite } from '@/lib/ops/refresh';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });

// Launch results (read only). Staff who can open Launches see the emails' recipients, opens and clicks; money (revenue, ad spend, return) only for directors and the Ads role.
// GET ?launch=L001[&from=YYYY-MM-DD&to=YYYY-MM-DD][&fresh=1]   → the whole view as JSON (what the page shows, and what another program can read: grand.cents, spend_cents, after_cost_cents, return_all)
// GET ?setting=email_tags                                      → { on, canEdit } for Settings
// POST { action: 'set_email_tags', on: true|false }            → Settings › "Tag email links so launch results can follow them" (people who edit email; logged like any change)
// Every answer is JSON, whatever goes wrong, and no reason carries an address, key or name.
export async function GET(req) {
  try {
    const user = await currentUser();
    if (!isStaff(user)) return bad('Please sign in again', 401);
    const q = new URL(req.url).searchParams;
    if (q.get('setting') === 'email_tags') return NextResponse.json({ on: await settingOn(EMAIL_TAGS), canEdit: canEditEmail(user) });
    const id = String(q.get('launch') || '').trim();
    if (!id) return bad('Say which launch (launch=L001)');
    const r = await launchResults({ id, from: q.get('from') || '', to: q.get('to') || '', money: canAds(user), fresh: q.get('fresh') === '1' && canAds(user) });
    if (r.error) return bad(r.error, r.status || 400);
    return NextResponse.json(r);
  } catch (e) { console.error('Launch results failed', scrub(e)); return bad(`Couldn’t read the launch results just now (${scrub(e) || 'no reason given'}). Try again in a moment.`, 502); }
}

export async function POST(req) {
  try {
    const user = await currentUser();
    if (!isStaff(user)) return bad('Please sign in again', 401);
    const b = await req.json().catch(() => ({}));
    if (b.action !== 'set_email_tags' || typeof b.on !== 'boolean') return bad('Unknown request');
    if (!canEditEmail(user)) return bad('Only people who edit email can change this', 403);
    await setSetting(EMAIL_TAGS, b.on, user.name || user.email || 'dashboard');
    refreshSite();   // cached sheet reads expire, so the switch (and anything else read from the sheet) shows the new state at once
    return NextResponse.json({ ok: true, on: b.on });
  } catch (e) { console.error('Launch results setting failed', scrub(e)); return bad(`Couldn’t save that just now (${scrub(e) || 'no reason given'}).`, 502); }
}
