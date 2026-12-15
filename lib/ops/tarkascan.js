// Discover's research scan: once a week (and on "Scan now") Claude searches the web for essays Tarka could republish with the author's
// permission, scores each against Tarka's written editorial vision, and the new ones land in Discover as New. Modelled on the "New
// opportunities" feed on desk.jacobkyle.com: scan, count, triage. What staff dismiss, and why, goes back into the next scan's brief.
// Same call pattern as Ads › research (ANTHROPIC_API_KEY; ANTHROPIC_BASE only in tests), with Anthropic's web search tool. Only essays
// whose address came back from a real search result are kept, so a made-up link can never reach the list.
import { getSettings, setSetting, addWeb, knownUrls, normUrl, dismissedSummary, strongestArchive } from './tarka';

const MODEL = 'claude-sonnet-5-5';
// TARKA_SCAN_BASE only in tests (the tarka mock answers as the research model)
const base = () => (process.env.TARKA_SCAN_BASE || process.env.ANTHROPIC_BASE || 'https://api.anthropic.com').replace(/\/+$/, '');
export const aiConfigured = () => !!(process.env.ANTHROPIC_API_KEY || '').trim();
export const MAX_SEARCHES = 12, MAX_CANDIDATES = 12;
export const MIN_GAP_MS = 10 * 60 * 1000;

const SYSTEM = `You find published essays that Tarka, a journal of contemplative philosophy, could republish on its Substack with the author's permission. Use the web search tool. Look first at the sources the editors watch, then search for the journal's themes. Only propose a single essay page (not a home page, issue, book, podcast, video, course or listing), written in English, by a named author, that is free to read on the open web. Skip anything in the "already known" list. For each essay, read its page before you propose it.
Answer with ONLY a JSON array (no prose before or after), at most ${MAX_CANDIDATES} items, best fit first. Each item:
{"url": the essay's own address exactly as found, "title", "author", "publication", "date": "YYYY-MM-DD" or "", "summary": two plain sentences on what the essay argues, "licence": the licence the page states (for example "CC BY 4.0") or "", "contact": the author's public site, Substack or email if the page gives one, else "", "topics": up to 3 short topic or tradition names, "fit_score": 0 to 100 against the editorial vision, "fit_reason": one line saying why it fits or doesn't}.
Score strictly: 80+ only for an essay the editors would clearly want. If you find nothing suitable, answer [].`;

function brief(s, known, dismissed, strongest, today) {
  return [
    `Today's date: ${today}.`,
    `Tarka's editorial vision (score against this):\n${s.vision}`,
    s.sources.length ? `Sources the editors watch (look here first):\n${s.sources.map(x => `- ${x}`).join('\n')}` : '',
    strongest.length ? `Examples of what Tarka has published or republished:\n${strongest.map(x => `- “${x.title}”${x.author ? ` by ${x.author}` : ''}`).join('\n')}` : '',
    dismissed.length ? `Recently dismissed by the editors, with their reason (avoid more like these):\n${dismissed.map(x => `- “${x.title}”${x.publication ? ` (${x.publication})` : ''}: ${x.reason}${x.note ? `, ${x.note}` : ''}`).join('\n')}` : '',
    known.length ? `Already known (do not propose):\n${known.slice(-150).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
}

async function ask(text, timeoutMs) {
  const messages = [{ role: 'user', content: text }], blocks = [], signal = AbortSignal.timeout(timeoutMs);
  for (let round = 0; round < 3; round++) {
    const res = await fetch(`${base()}/v1/messages`, {
      method: 'POST', signal, cache: 'no-store',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: MODEL, max_tokens: 6000, system: SYSTEM, messages, tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: MAX_SEARCHES }] }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || !Array.isArray(j.content)) throw new Error(`The research model answered ${res.status}.`);
    blocks.push(...j.content);
    if (j.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: j.content });
  }
  return blocks;
}
// The addresses real searches returned, and the JSON answer
export function readAnswer(blocks) {
  const seen = new Set();
  for (const b of blocks) if (b?.type === 'web_search_tool_result' && Array.isArray(b.content)) for (const r of b.content) if (r?.url) seen.add(normUrl(r.url));
  for (const b of blocks) if (b?.type === 'text' && Array.isArray(b.citations)) for (const c of b.citations) if (c?.url) seen.add(normUrl(c.url));
  const text = blocks.filter(b => b?.type === 'text').map(b => b.text).join('');
  const m = /\[[\s\S]*\]/.exec(text);
  let items = [];
  try { items = m ? JSON.parse(m[0]) : []; } catch { items = []; }
  return { seen, items: Array.isArray(items) ? items : [] };
}

// Run one scan. Returns { added, skipped, found, at }.
export async function scan({ who = 'Research scan', timeoutMs = 240000 } = {}) {
  const s = await getSettings();
  if (!aiConfigured()) throw new Error('The research scan needs ANTHROPIC_API_KEY on the ep-ops project.');
  if (!String(s.vision || '').trim()) throw new Error('Write Tarka’s editorial vision first (Tarka › Setup): the scan scores every essay against it.');
  if (s.scanning && Date.now() - Date.parse(s.scanning) < 5 * 60e3) throw new Error('A scan is already running. Give it a few minutes.');
  await setSetting('scanning', new Date().toISOString());
  try {
    const known = await knownUrls();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    const blocks = await ask(brief(s, [...known], await dismissedSummary(), await strongestArchive(), today), timeoutMs);
    const { seen, items } = readAnswer(blocks);
    let added = 0, skipped = 0;
    for (const c of items.slice(0, MAX_CANDIDATES)) {
      const u = normUrl(c?.url);
      if (!u || !seen.has(u) || known.has(u)) { skipped++; continue; }
      const r = await addWeb(c, who, { found: 'scan' });
      if (r.existed) skipped++; else { added++; known.add(u); }
    }
    const at = new Date().toISOString();
    await setSetting('lastScan', { at, added, skipped, found: items.length, by: who });
    return { added, skipped, found: items.length, at };
  } finally { await setSetting('scanning', ''); }
}
