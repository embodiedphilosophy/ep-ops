import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { afterAdCosts } from '@/lib/ops/adsafter';
import { scrub } from '@/lib/ops/adscustomers';

export const dynamic = 'force-dynamic';

// Business › Finance › After ad costs (lib/ops/adsafter.js). Directors only, the same people as Finance (the Ads role does not see Finance, so it does not see this). READ ONLY: it writes nothing anywhere.
// GET → the last 12 months and this month so far: net sales, Meta ad spend, what is left after ad costs, what came back for every $1, new customers and their value, sales by product, and a plain note for each part
// that could not be read (`sources`), so one broken part never hides the others. Always JSON; nothing in it is a person (money, counts, product names), and a reason never carries an address, key or id.
export async function GET() {
  try {
    const user = await currentUser();
    if (!user?.director) return NextResponse.json({ error: 'This is for directors' }, { status: 403 });
    return NextResponse.json(await afterAdCosts());
  } catch (e) { console.error('After ad costs failed', scrub(e)); return NextResponse.json({ error: `Couldn’t work out the after-ad-costs numbers just now (${scrub(e) || 'no reason given'}). Try again in a moment.` }, { status: 502 }); }
}
