import { NextResponse } from 'next/server';
import { pipelineGate } from '@/lib/ops/pipelineauth';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

// The YouTube pipeline's Claude calls (picking the five talks each Monday, choosing the 15–20 minute stretch, writing the title and
// description) go through here, on ep-ops's own Anthropic key, so there is one key to look after instead of a second copy in GitHub.
// POST { system, user, max_tokens } with the pipeline's bearer secret → Anthropic's Messages API reply, unchanged.
const MODEL = 'claude-sonnet-5-5';
export async function POST(req) {
  const no = pipelineGate(req); if (no) return no;
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: 'ANTHROPIC_API_KEY is not set on ep-ops' }, { status: 503 });
  const b = await req.json().catch(() => ({}));
  if (!b.system || !b.user) return NextResponse.json({ error: 'system and user are needed' }, { status: 400 });
  const base = (process.env.ANTHROPIC_BASE || 'https://api.anthropic.com').replace(/\/$/, '');
  const r = await fetch(`${base}/v1/messages`, {
    method: 'POST', cache: 'no-store',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: Math.min(Number(b.max_tokens) || 4000, 16000), system: String(b.system), messages: [{ role: 'user', content: String(b.user) }] }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) return NextResponse.json({ error: j?.error?.message || `Claude answered ${r.status}` }, { status: 502 });
  return NextResponse.json(j);
}
