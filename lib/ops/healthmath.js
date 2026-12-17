// The weekly health check's grading rules (no imports, so plain node can test each one green and red). Every rule takes what was read and
// returns { level: 'ok' | 'warn' | 'bad' | 'unknown', line } in plain words. 'unknown' means the thing couldn't be looked at (not connected, didn't answer):
// it is shown grey, never as a pass.
const HOUR = 3600e3;
const dayWord = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
const etTime = iso => new Date(iso).toLocaleString('en-US', { timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ET';
const plural = (n, one, many) => `${n} ${n === 1 ? one : many || `${one}s`}`;
const ok = line => ({ level: 'ok', line }), warn = line => ({ level: 'warn', line }), bad = line => ({ level: 'bad', line }), unknown = line => ({ level: 'unknown', line });

// 1. Next Sunday's Weekly Scaffolding broadcast (scaffoldrun.js makes the issue and the Kit draft on Thursday; a person schedules it in Kit)
// issue: the issue row for that Sunday or null; kit: null (no draft yet) | { state: 'draft' | 'scheduled' | 'sent', send_at } | 'unreadable'
export function gradeScaffolding({ today, sunday, issue, kit }) {
  const days = daysBetween(today, sunday), when = dayWord(sunday);
  if (issue && /^sent$/i.test(issue.status || '')) return ok(`The ${when} issue has gone out.`);
  if (issue && /^skip$/i.test(issue.status || '')) return ok(`The ${when} issue is marked Skip.`);
  if (kit === 'unreadable') return unknown(`Kit didn’t answer, so the ${when} broadcast couldn’t be checked.`);
  if (kit && (kit.state === 'scheduled' || kit.state === 'sent')) return ok(kit.send_at ? `The ${when} broadcast is scheduled in Kit for ${etTime(kit.send_at)}.` : `The ${when} broadcast is scheduled in Kit.`);
  if (kit) return days <= 2 ? bad(`The ${when} broadcast is in Kit but not scheduled, and it goes out ${days <= 1 ? 'tomorrow' : 'in two days'}.`) : warn(`The ${when} broadcast is a draft in Kit. It still needs scheduling.`);
  if (days >= 4) return ok(`The ${when} issue isn’t due yet: Ops makes it on Thursday.`);
  return days === 3 ? warn(`The ${when} issue isn’t made yet. Ops makes it today.`) : bad(`The ${when} issue has no broadcast in Kit, and it goes out ${days <= 1 ? 'tomorrow' : 'in two days'}.`);
}

// 2. Teacher reminders of the past week (teacherreminder.js, sent by the daily job). failed: went wrong; missed: due, with nothing recorded. checked: false when there is no record to read.
export function gradeTeacherReminders({ checked, sent = 0, failed = 0, missed = 0 }) {
  if (!checked) return unknown('There is no reminder record to read here, so the past week couldn’t be checked.');
  const n = failed + missed;
  if (n) return bad(`${plural(n, 'teacher reminder')} from the past week didn’t go${failed ? ` (${failed} failed${missed ? `, ${missed} never sent` : ''})` : ''}.`);
  return ok(sent ? `All ${plural(sent, 'reminder')} due in the past week went.` : 'No teacher reminders were due in the past week.');
}

// 3. One-hour Kit emails for sessions in the next 7 days. sessions: [{ date, title, state, why }] (state as in reminders.js hourStatus)
export function gradeHourEmails({ today, sessions, kitError = '' }) {
  if (kitError && !sessions.length) return unknown('Kit didn’t answer, so the one-hour emails couldn’t be checked.');
  const need = sessions.filter(s => !['norule', 'past'].includes(s.state));
  const open = need.filter(s => ['missing', 'draft', 'blocked'].includes(s.state));
  if (!need.length) return ok(sessions.length ? `${plural(sessions.length, 'session')} in the next 7 days, none with a one-hour email.` : 'No sessions in the next 7 days.');
  if (!open.length) return ok(`The one-hour emails for the next 7 days are all scheduled (${need.length}).`);
  const soon = open.filter(s => daysBetween(today, s.date) <= 2), first = open[0];
  const what = `${plural(open.length, 'session')} in the next 7 days ${open.length === 1 ? 'has' : 'have'} no scheduled one-hour email`;
  const note = first.why ? ` (${String(first.why).replace(/\.$/, '')})` : '';
  return soon.length ? bad(`${what}, and ${soon.length === 1 ? 'one is' : `${soon.length} are`} within two days${note}.`) : warn(`${what}${note}.`);
}

// 4. Replays (replayWatch in replays.js): a session's replay should be in Circle within 24 hours
export function gradeReplays({ late = 0, coming = 0, error = '' }) {
  if (error) return unknown('The replays couldn’t be checked just now.');
  if (late) return bad(`${plural(late, 'replay')} ${late === 1 ? 'is' : 'are'} more than 24 hours late.`);
  return ok(coming ? `${plural(coming, 'replay')} on the way, none late.` : 'Every replay is up.');
}

// 5. The ad safety net (adswatch state): it should finish a read of Meta every hour
export function gradeAdsSafetyNet({ state, now = Date.now() }) {
  if (!state || (!state.last_ok_at && !state.last_run_at)) return unknown('The ad safety net hasn’t recorded a check yet (Meta may not be connected).');
  const ageH = state.last_ok_at ? (now - Date.parse(state.last_ok_at)) / HOUR : Infinity, h = Math.round(ageH * 10) / 10;
  if (ageH > 6) return bad(state.last_ok_at ? `The ad safety net hasn’t been able to check the account for ${h < 48 ? `${h} hours` : `${Math.round(h / 24)} days`}.` : 'The ad safety net has never completed a check.');
  if (ageH > 3 || state.last_error) return warn(state.last_error ? `The ad safety net’s last read of Meta failed: ${String(state.last_error).slice(0, 80)}.` : `The ad safety net last checked ${h} hours ago.`);
  return ok('The ad safety net checked the account within the last 3 hours.');
}

// 6. The Ad Agent (Make). Its Agent Log lists only what it changed, so a quiet day is normal; a long silence is not.
// rows: [{ day: 'YYYY-MM-DD', by: 'agent'|'person' }] or null when the log couldn't be read
export function gradeAdAgent({ rows, today }) {
  if (!rows) return unknown('Make’s Agent Log couldn’t be read, so it isn’t known whether the Ad Agent ran.');
  const mine = rows.filter(r => r.by !== 'person').sort((a, b) => b.day.localeCompare(a.day));
  if (!mine.length) return warn('Make’s Agent Log has no Ad Agent changes yet.');
  const last = mine[0].day, d = daysBetween(last, today), n = mine.filter(r => r.day === today).length;
  if (d === 0) return ok(`The Ad Agent made ${plural(n, 'change')} today.`);
  if (d <= 3) return ok(`The Ad Agent made no change today (last change ${dayWord(last)}); that is normal on a quiet day.`);
  if (d <= 10) return warn(`The Ad Agent’s last change was ${dayWord(last)}, ${d} days ago. Check it ran in Make.`);
  return bad(`The Ad Agent hasn’t changed anything since ${dayWord(last)} (${d} days). Check it is running in Make.`);
}

// 7. Unanswered support (Zendesk). state: 'off' (not connected) | 'down' (didn't answer in time) | 'ok'. oldest: the ISO time the longest-waiting student last wrote
export function gradeSupport({ state = 'ok', n = 0, oldest = '', now = Date.now() }) {
  if (state === 'off') return unknown('Zendesk isn’t connected here, so support couldn’t be checked.');
  if (state === 'down') return unknown('Zendesk didn’t answer in time, so support couldn’t be checked.');
  if (!n) return ok('Nobody is waiting for a reply.');
  const h = Math.round((now - Date.parse(oldest)) / HOUR);
  const wait = h < 48 ? `${Math.max(h, 1)} hours` : `${Math.round(h / 24)} days`, who = plural(n, 'student');
  return h > 48 ? bad(`${who} waiting for a reply; the longest has waited ${wait}.`) : h > 24 ? warn(`${who} waiting for a reply; the longest has waited ${wait}.`) : ok(`${who} waiting for a reply, the longest ${wait}.`);
}

// The checks in the order they are shown: where to fix it, and what to look up in the Handbook when it isn't green
export const CHECKS = [
  { key: 'scaffolding', name: 'Sunday’s Scaffolding email', fix: '/ops/scaffolding', fixLabel: 'Open Scaffolding', help: 'Scaffolding' },
  { key: 'reminders', name: 'Teacher reminders', fix: '/ops/teachers?view=reminders&problems=1', fixLabel: 'See what didn’t send', help: 'teacher reminders' },
  { key: 'hours', name: 'One-hour student emails', fix: '/ops/programs?view=reminders', fixLabel: 'Open student reminders', help: 'one-hour' },
  { key: 'replays', name: 'Replays', fix: '/ops#replays', fixLabel: 'See which ones', help: 'replay' },
  { key: 'safetynet', name: 'Ad safety net', fix: '/ops/campaigns?panel=rules&part=safety', fixLabel: 'Open the safety net', help: 'safety net' },
  { key: 'agent', name: 'Ad Agent', fix: '/ops/campaigns?view=live', fixLabel: 'Open Ad Campaigns › Live in Meta', help: 'Ad Agent' },
  { key: 'support', name: 'Student support', fix: '/ops/helpdesk?view=support&tab=reply', fixLabel: 'Open support', help: 'support' },
];
export const worst = items => items.some(i => i.level === 'bad') ? 'bad' : items.some(i => i.level === 'warn') ? 'warn' : items.every(i => i.level === 'unknown') ? 'unknown' : 'ok';
