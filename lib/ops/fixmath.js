// Errors & Fixes, as plain functions (no imports, so scripts/ops-test/fixes.mjs can run them on their own): what a report is, which system it
// belongs to (and so where its code, its deploys and its Handbook page are), who fixes it, when it's due, and the words handed to Claude.
export const FX_TAB = 'Fixes Log';
export const FX_COLS = ['id', 'title', 'description', 'needed', 'system', 'urgency', 'page_url', 'screenshot', 'reported_by', 'reported_at', 'status',
  'fixer', 'task_id', 'notes', 'link', 'fixed_by', 'fixed_at'];

// Every system the team might see break. code: it is one of our own apps (a GitHub repo and a Vercel project), fixed with Claude Code.
// The rest are tools we use, fixed in the tool itself, with Claude in Chrome or by following Claude's steps.
const TEAM = 'embodied-philosophy', ORG = 'embodiedphilosophy';
export const SYSTEMS = [
  { key: 'website', label: 'The website (embodiedphilosophy.com)', code: true, repo: 'ep-website', project: 'ep-website', url: 'https://embodiedphilosophy.com', help: 'website is down' },
  { key: 'ops', label: 'Ops (this dashboard)', code: true, repo: 'ep-ops', project: 'ep-ops', url: 'https://ops.embodiedphilosophy.com/ops', help: 'Ops is down' },
  { key: 'support', label: 'Ether, the support chat on the website', code: true, repo: 'ep-support-agent', project: 'ep-support-agent', url: 'https://embodiedphilosophy.com', help: 'Ether' },
  { key: 'quiz', label: 'The Practice Report quiz', code: true, repo: 'practice-report', project: 'practice-report', url: 'https://report.embodiedphilosophy.com', help: 'quiz' },
  { key: 'circle', label: 'Circle (students’ courses and spaces)', url: 'https://ss.embodiedphilosophy.com', help: 'Circle' },
  { key: 'kit', label: 'Kit (emails, sequences, checkouts)', url: 'https://app.kit.com', help: 'email' },
  { key: 'make', label: 'Make (automations, replays, the Ad Agent)', url: 'https://www.make.com', help: 'Make scenario' },
  { key: 'zoom', label: 'Zoom (session links, recordings)', url: 'https://zoom.us/meeting', help: 'Zoom' },
  { key: 'ads', label: 'Meta ads (Facebook and Instagram)', url: 'https://business.facebook.com/adsmanager', help: 'ads' },
  { key: 'other', label: 'Something else, or I’m not sure', help: '' },
];
export const systemOf = key => SYSTEMS.find(s => s.key === key) || SYSTEMS[SYSTEMS.length - 1];

// The links on a fix: Claude, the deploys (and Instant Rollback), the errors, the pull requests, the tool itself
export function linksFor(sys) {
  const s = typeof sys === 'string' ? systemOf(sys) : sys, out = [];
  if (s.code) {
    out.push({ key: 'claude-code', label: 'Open Claude Code', href: 'https://claude.ai/code', main: true });
    out.push({ key: 'deploys', label: 'Recent changes (and Undo)', href: `https://vercel.com/${TEAM}/${s.project}/deployments` });
    out.push({ key: 'logs', label: 'Error messages', href: `https://vercel.com/${TEAM}/${s.project}/logs` });
    out.push({ key: 'prs', label: 'Fixes waiting to go live', href: `https://github.com/${ORG}/${s.repo}/pulls` });
  } else {
    out.push({ key: 'claude', label: 'Open Claude', href: 'https://claude.ai/new', main: true });
    if (s.url) out.push({ key: 'tool', label: `Open ${s.label.split(' (')[0]}`, href: s.url });
  }
  return out;
}

export const URGENCIES = [
  { key: 'blocked', label: 'Students can’t get in or pay', days: 0 },
  { key: 'today', label: 'Today', days: 0 },
  { key: 'week', label: 'This week', days: 3 },
  { key: 'later', label: 'When there’s time', days: 7 },
];
export const urgencyOf = key => URGENCIES.find(u => u.key === key) || URGENCIES[2];
export const STATUSES = ['New', 'Working on it', 'Fixed', 'Needs Jake', 'Not needed'];
export const isOpenFix = f => ['New', 'Working on it'].includes(f.status);
export const pill = s => ({ New: 'fx-pill new', 'Working on it': 'fx-pill busy', Fixed: 'fx-pill ok', 'Needs Jake': 'fx-pill wait', 'Not needed': 'fx-pill' }[s] || 'fx-pill');
export const isClosedFix = f => ['Fixed', 'Not needed'].includes(f.status);

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const addDays = (s, n) => new Date(Date.parse(`${s}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
export const dueFor = (urgency, today) => addDays(today, urgencyOf(urgency).days);
const http = s => /^https?:\/\/\S+$/i.test(String(s || '').trim()) ? String(s).trim().slice(0, 500) : '';

export const toFix = v => ({ id: v.id || '', title: String(v.title || ''), description: String(v.description || ''), needed: String(v.needed || ''),
  system: systemOf(v.system).key, urgency: urgencyOf(v.urgency).key, page_url: http(v.page_url), screenshot: http(v.screenshot),
  reported_by: String(v.reported_by || ''), reported_at: String(v.reported_at || ''), status: STATUSES.includes(v.status) ? v.status : 'New',
  fixer: String(v.fixer || ''), task_id: String(v.task_id || ''), notes: String(v.notes || ''), link: http(v.link), fixed_by: String(v.fixed_by || ''), fixed_at: String(v.fixed_at || '') });
// What a person typed in the report form, cleaned
export const cleanReport = f => ({ title: String(f.title || '').trim().slice(0, 160), description: String(f.description || '').trim().slice(0, 3000),
  needed: String(f.needed || '').trim().slice(0, 1500), system: systemOf(f.system).key, urgency: urgencyOf(f.urgency).key, page_url: http(f.page_url), screenshot: http(f.screenshot) });

// Who a new report goes to: whoever is covering while Jake is away, otherwise the first director on the Team tab.
// away: awayState(); team: loadTeam()
export function fixerFor(away, team = []) {
  if (away?.on && away.covering) return away.covering;
  return (team.find(m => m.director) || {}).name || 'Jacob Kyle';
}

// The fixer and the directors (lead) change a fix's status; the person who reported it may say it's no longer needed, or reopen it.
export function mayDo(fix, action, who) {
  if (who.lead) return true;
  const mine = !!who.name && fix.reported_by === who.name;
  return mine && (action === 'withdraw' || (action === 'reopen' && fix.status === 'Not needed'));
}
// action → the new status
export const ACTIONS = { start: 'Working on it', fixed: 'Fixed', jake: 'Needs Jake', withdraw: 'Not needed', reopen: 'New' };

// The task on the fixer's list
export const taskFor = (fix, origin) => ({
  name: `${fix.urgency === 'blocked' ? 'URGENT fix' : 'Fix'}: ${fix.title}`,
  description: `${fix.reported_by || 'Someone'} reported a problem with ${systemOf(fix.system).label}.\n\n${fix.description}${fix.needed ? `\n\nWhat's needed: ${fix.needed}` : ''}\n\nOpen the fix in Ops for Claude's prompt and the right links: ${origin}/ops/fixes/${fix.id}\n[fix:${fix.id}]`,
});

const day = d => DATE.test(String(d).slice(0, 10)) ? new Date(`${String(d).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';

// The words handed to Claude. For our own apps it asks Claude Code to find the cause, open a pull request and hand back a preview; for the
// tools, it asks Claude (or Claude in Chrome on the tool's own tab) to find the cause and walk the fixer through the change. Both carry the
// handbook's hard rules, so nobody has to remember them under pressure.
export function promptFor(fix, origin = 'https://ops.embodiedphilosophy.com') {
  const s = systemOf(fix.system), f = toFix(fix);
  const report = [
    `Reported by ${f.reported_by || 'a team member'}${day(f.reported_at) ? ` on ${day(f.reported_at)}` : ''}: ${f.title}`,
    `What's happening: ${f.description || '(no detail given)'}`,
    f.needed && `What's needed: ${f.needed}`,
    f.page_url && `Where it happens: ${f.page_url}`,
    f.screenshot && `Screenshot: ${f.screenshot}`,
    `The fix in Ops: ${origin}/ops/fixes/${f.id}`,
  ].filter(Boolean).join('\n');
  const rules = 'Never change checkouts, prices, paywalls, payment links, discounts, ad budgets or ad rules, and never send or schedule email to students. If the fix needs any of those, stop and tell me: it waits for Jake.';
  if (s.code) return `Something is broken in ${s.label} at Embodied Philosophy, and I need your help fixing it. I'm not a developer: explain things in plain English and do every GitHub step (branches, commits, the pull request) yourself.

${report}

Please:
1. Work in the GitHub repository ${ORG}/${s.repo}. Read its CLAUDE.md first and follow it.
2. Look at the latest Vercel deployments and error logs for the "${s.project}" project (Vercel team ${TEAM}) to see what changed and when it started.
3. Before changing anything, tell me the cause in two or three plain sentences.
4. If a recent deploy caused it and undoing it is the fastest safe fix, say so and tell me exactly which deployment to roll back to in Vercel (Instant Rollback).
5. Otherwise make the smallest fix that solves it, on a new branch, and open a pull request. Don't merge it. Give me the pull request link and the Vercel preview link so I can check the fix before I click Merge.
6. ${rules}
7. Finish with one line I can paste into the fix's notes in Ops, saying what was wrong and what you did.`;
  const where = s.url ? `${s.label} (${s.url})` : 'one of our tools (I\'m not sure which)';
  return `Something isn't working in ${where} at Embodied Philosophy, and I need your help fixing it. Explain in plain English and go one step at a time.

${report}

Please:
1. If you can see my browser (Claude in Chrome), look at the page I have open. If not, tell me exactly what to click and what to look for, and ask me for screenshots.
2. Find the cause first and tell me in two or three plain sentences before anything is changed.
3. Prefer the smallest fix: re-running a failed run, reconnecting an expired login, correcting one setting or one link. In Make, don't change a scenario's logic: re-run or reconnect only.
4. Ask me before you click anything that saves, sends, publishes or deletes.
5. ${rules}
6. If this is really a problem with our own website, Ops, the support chat or the quiz, say so: I'll hand it to Claude Code instead.
7. Finish with one line I can paste into the fix's notes in Ops, saying what was wrong and what was done.`;
}

// For Jake's return briefing: the fixes since the leave began
export function fixSummary(fixes) {
  const all = fixes.map(toFix);
  const open = all.filter(isOpenFix), jake = all.filter(f => f.status === 'Needs Jake'), fixed = all.filter(f => f.status === 'Fixed');
  const line = f => `- ${[day(f.reported_at), f.title].filter(Boolean).join(': ')} [${systemOf(f.system).label.split(' (')[0]}${f.notes ? `; ${f.notes.replace(/\s+/g, ' ')}` : ''}]`;
  const text = ['ERRORS & FIXES', `${all.length} reported, ${fixed.length} fixed, ${open.length} still open, ${jake.length} waiting for you.`,
    ...(open.length ? ['Still open:', ...open.map(line)] : []), ...(jake.length ? ['Waiting for you:', ...jake.map(line)] : [])].join('\n');
  return { total: all.length, open, jake, fixed, text };
}
