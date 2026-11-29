import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { accountView } from '@/lib/ops/adsaccount';
import { adoptionView } from '@/lib/ops/adsadoptview';
import { setMode, adoptAllActive, saveRule, saveTag } from '@/lib/ops/adsadopt';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const who = u => u.name || u.email;

// Ads › Autonomy › "Campaigns under Ops' rules": every campaign in the real Meta account and whether Ops' rules look after it (lib/ops/adsadopt.js). Directors and the Ads role can read; only directors change.
// GET  (?refresh=1 asks Meta again, at most once a minute per person)  → the rows, the summary and where each step acts. Served from the account view's five-minute memory plus what is saved: it asks Meta for nothing new.
// POST → directors only: setMode { id, mode: none | recommend | on, confirm } (On needs confirm: true), adoptAll { confirm: true }, saveRule { id, values }, saveTag { id, tag }
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason, can_edit: !!user.director });
    return NextResponse.json({ ...(await adoptionView({ refresh: new URL(req.url).searchParams.get('refresh') === '1', who: user.email })), can_edit: !!user.director });
  } catch (e) { console.error('Adoption read failed', String(e.message || e).slice(0, 200)); return bad('Couldn’t read the campaigns just now', 502); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  if (!user.director) return bad('Only directors can change which campaigns Ops looks after', 403);
  const b = await req.json().catch(() => ({})), me = who(user);
  try {
    if (b.action === 'setMode' || b.action === 'adoptAll') {
      const acct = await accountView({ who: user.email });
      if (!(acct.rows || []).length) return bad('Ops can’t see your Meta campaigns right now, so nothing was changed. Try again in a moment.', 502);
      if (b.action === 'adoptAll') return NextResponse.json({ ok: true, ...(await adoptAllActive({ campaigns: acct.rows, who: me, confirm: b.confirm === true, log: logSettingChange })) });
      const campaign = acct.rows.find(r => r.id === String(b.id || ''));
      return NextResponse.json({ ok: true, ...(await setMode({ campaign, mode: String(b.mode || ''), who: me, confirm: b.confirm === true, log: logSettingChange })) });
    }
    if (b.action === 'saveRule') return NextResponse.json({ ok: true, ...(await saveRule({ id: String(b.id || ''), values: b.values, who: me, log: logSettingChange })) });
    if (b.action === 'saveTag') return NextResponse.json({ ok: true, ...(await saveTag({ id: String(b.id || ''), tag: b.tag, who: me, log: logSettingChange })) });
    return bad('Unknown request');
  } catch (e) {
    console.error('Adoption write failed', String(e.message || e).slice(0, 200));
    if (e.user) return bad(e.message);
    const probe = await dbProbe();
    return bad(probe.ok ? 'Couldn’t do that. Try again in a moment.' : `Couldn’t do that: the dashboard’s database can’t be used right now (${probe.reason}).`, 502);
  }
}
