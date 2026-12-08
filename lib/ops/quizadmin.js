// Quiz (its own Ops place, Dec 2026): the Practice Report quiz's own dashboard, read from the quiz site (report.embodiedphilosophy.com/api/admin/insights).
// The quiz site works the numbers out (practice-report repo, lib/insights.ts, the same code as its /admin page), so a change to the quiz's screens needs no change here.
// What comes back is anonymous counts only: per screen, source, device and answer. No names, emails, report ids or visitor ids. Nothing is written anywhere.
// Settings (Vercel, ep-ops): QUIZ_ADMIN_KEY = the quiz site's ADMIN_KEY (the /admin password). QUIZ_REPORT_URL is optional, for tests (default the live quiz site).
const base = () => (process.env.QUIZ_REPORT_URL || 'https://report.embodiedphilosophy.com').trim().replace(/\/+$/, '');
const key = () => (process.env.QUIZ_ADMIN_KEY || '').trim();
export const QUIZ_DAYS = [7, 30, 90, 365];
const clip = v => (typeof v === 'string' && v ? v.slice(0, 120) : undefined);

// The filter from an Ops address: ?days=7|30|90|365 (default 30) and, after a click in "Where they come from", ?source= &campaign= &content= &device=
export function quizFilter(sp = {}) {
  const one = k => clip(Array.isArray(sp[k]) ? sp[k][0] : sp[k]);
  const d = Number(one('days'));
  return { days: QUIZ_DAYS.includes(d) ? d : 30, source: one('source'), campaign: one('campaign'), content: one('content'), device: one('device') };
}

// → { connected:false, todo } | { connected:true, ok:false, error } | { connected:true, ok:true, data }
export async function loadQuiz(f) {
  if (!key()) return { connected: false, todo: 'Add QUIZ_ADMIN_KEY in Vercel (ep-ops, Production): the same password as the quiz’s /admin page (the quiz site’s ADMIN_KEY). Then redeploy.' };
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]));
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const res = await fetch(`${base()}/api/admin/insights?${qs}`, { headers: { 'x-ep-key': key() }, cache: 'no-store', signal: ctl.signal });
    if (res.status === 404) return { connected: true, ok: false, error: 'The quiz site didn’t accept the password. Check that QUIZ_ADMIN_KEY in Ops matches ADMIN_KEY on the quiz site.' };
    if (!res.ok) return { connected: true, ok: false, error: 'The quiz site couldn’t give its numbers just now. Try again in a moment.' };
    const data = await res.json();
    if (!Array.isArray(data?.funnel)) return { connected: true, ok: false, error: 'The quiz site answered, but not with its dashboard. It may need the latest version deployed.' };
    return { connected: true, ok: true, data };
  } catch (e) {
    return { connected: true, ok: false, error: e?.name === 'AbortError' ? 'The quiz site took too long to answer. Try again in a moment.' : 'The quiz site couldn’t be reached just now. Try again in a moment.' };
  } finally { clearTimeout(t); }
}
