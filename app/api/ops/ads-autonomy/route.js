import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { lockState } from '@/lib/ops/adsrules';
import { autonomyView, setStepState, setKill, saveLimits, setScope } from '@/lib/ops/adsautonomy';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const who = u => u.name || u.email;

// Ads › Autonomy: what Ops may change in Meta by itself, one step at a time. Directors and the Ads role can read it; only directors can change it. Everyone else gets 403.
// GET   (?fresh=1 reads Make's setting again instead of the five-minute copy; the page never asks for it) → the three locks, the kill switch, each step (state, scope, limits, today's counts, track record). Light: it only reads what is saved and one cached read of Make's setting.
// POST  → directors only: setState { step, state, confirm } (On needs confirm: true), kill { on }, saveLimits { step, values }, setScope { step, scope: ops_made | all_campaigns }
export async function GET(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason, can_edit: !!user.director });
    return NextResponse.json({ ...(await autonomyView({ locks: await lockState({ fresh: new URL(req.url).searchParams.get('fresh') === '1' }) })), can_edit: !!user.director });
  } catch (e) { console.error('Autonomy read failed', String(e.message || e).slice(0, 200)); return bad('Couldn’t read the autonomy page', 502); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  if (!user.director) return bad('Only directors can change what Ops does by itself', 403);
  const b = await req.json().catch(() => ({})), me = who(user);
  try {
    if (b.action === 'setState') { const r = await setStepState({ step: String(b.step || ''), state: String(b.state || ''), who: me, confirm: b.confirm === true, log: logSettingChange }); return NextResponse.json({ ok: true, ...r }); }
    if (b.action === 'kill') { const r = await setKill({ on: b.on === true, who: me, log: logSettingChange }); return NextResponse.json({ ok: true, ...r }); }
    if (b.action === 'setScope') { const r = await setScope({ step: String(b.step || ''), scope: String(b.scope || ''), who: me, log: logSettingChange }); return NextResponse.json({ ok: true, ...r }); }
    if (b.action === 'saveLimits') { const r = await saveLimits({ step: String(b.step || ''), values: b.values, who: me, log: logSettingChange }); return NextResponse.json({ ok: true, ...r }); }
    return bad('Unknown request');
  } catch (e) {
    console.error('Autonomy write failed', String(e.message || e).slice(0, 200));
    if (e.user) return bad(e.message);
    const probe = await dbProbe();
    return bad(probe.ok ? 'Couldn’t do that. Try again in a moment.' : `Couldn’t do that: the dashboard’s database can’t be used right now (${probe.reason}).`, 502);
  }
}
