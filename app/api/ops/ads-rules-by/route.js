import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canAds } from '@/lib/ops/nav';
import { logSettingChange } from '@/lib/ops/store';
import { dbProbe } from '@/lib/ops/adsdb';
import { lockState } from '@/lib/ops/adsrules';
import { rulesView, setRulesBy, setLeftAlone } from '@/lib/ops/adsrulesby';
import { setKill } from '@/lib/ops/adsautonomy';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const bad = (error, status = 400) => NextResponse.json({ error }, { status });
const who = u => u.name || u.email;

// Ads › Settings › Morning rules (lib/ops/adsrulesby.js). Directors and the Ads role can read it; only directors can change it. Everyone else gets 403.
// GET  → who applies the morning rules, what that really means with the locks as they are, every running campaign the rules can judge (with "leave alone"), the stop switch
// POST → directors only: { action: 'by', by: make | ops | nobody, confirm } (ops needs confirm: true), { action: 'alone', id, alone }, { action: 'kill', on }
export async function GET() {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  try {
    const probe = await dbProbe();
    if (!probe.ok) return NextResponse.json({ db: false, dbReason: probe.reason, can_edit: !!user.director });
    return NextResponse.json({ ...(await rulesView({ locks: await lockState() })), can_edit: !!user.director });
  } catch (e) { console.error('ads-rules-by', String(e.message || e).slice(0, 120)); return bad('Couldn’t read the morning rules setting just now.', 502); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!canAds(user)) return bad('Ads is for directors and the Ads role', 403);
  if (!user.director) return bad('Only directors can change who applies the morning rules', 403);
  const b = await req.json().catch(() => ({}));
  try {
    let r;
    if (b.action === 'by') r = await setRulesBy({ by: String(b.by || ''), who: who(user), confirm: b.confirm === true, log: logSettingChange });
    else if (b.action === 'alone') r = await setLeftAlone({ id: String(b.id || ''), alone: b.alone === true, who: who(user), log: logSettingChange });
    else if (b.action === 'kill') r = await setKill({ on: b.on === true, who: who(user), log: logSettingChange });
    else return bad('Unknown request');
    return NextResponse.json({ ok: true, ...r, view: await rulesView({ locks: await lockState({ fresh: true }) }) });
  } catch (e) {
    if (e.user) return bad(e.message);
    console.error('ads-rules-by POST', String(e.message || e).slice(0, 120)); return bad('Couldn’t save that just now. Nothing was changed.', 502);
  }
}
