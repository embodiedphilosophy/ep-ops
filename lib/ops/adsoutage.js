// The ad safety net when its database can't be used (Neon over its limit or paused, a changed password, no answer). The heartbeat, the thresholds, the alert log and
// every person's phone number live in that database, so none of them can be used. Rather than fail without a word, the hourly watch and the daily rules job call this:
//   1. it still READS Meta (read only, as always) and judges the checks that need nothing saved, with the built-in starting thresholds. The spending ceilings are kept in the
//      database, so the pacing check can't run; the email says so.
//   2. it sends ONE plain urgent email to each director (read from the Team tab, a Google Sheet, not the database) and to anyone in ADS_ALERT_FALLBACK_EMAIL (comma separated).
//      Text and WhatsApp are off: the numbers are in the database too. No phone number is read, kept, logged or put in the email.
// Nothing is remembered between runs (there is nowhere to remember it), so the number of emails is kept down by the clock alone: the hourly watch sends only when the New York
// time is 7, 13 or 19 o'clock and under half past (its run is at about :11), so at most three a day. A manual run, a preview or a test sends nothing unless asked (?outage=send).
import { collect, evaluate, firstError } from './adswatch.js';
import { DEFAULT_CONFIG } from './alerts.js';
import { hasToken, managerUrl } from './meta-ads.js';
import { sendEmail as realSendEmail, layout, button, esc } from './email.js';

export const OUTAGE_HOURS = [7, 13, 19], NY = 'America/New_York';
const SAFETY = '/ops/campaigns?panel=rules&part=safety';

// Is this one of the few moments an outage email may go out? (New York clock: 7, 13 or 19, in the first half hour)
export function inOutageSlot(now) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: NY, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(now)).map(p => [p.type, p.value]));
  return OUTAGE_HOURS.includes(Number(parts.hour)) && Number(parts.minute) < 30;
}

// Who is told, without the database: the directors on the Team tab and anyone named in ADS_ALERT_FALLBACK_EMAIL. Addresses only (never a phone number).
export function outageRecipients(team, env = process.env.ADS_ALERT_FALLBACK_EMAIL) {
  const fromTeam = (team || []).filter(m => m.director && m.email).map(m => m.email), extra = String(env || '').split(',');
  return [...new Set([...fromTeam, ...extra].map(e => String(e).trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))];
}

// Reads Meta with no saved settings and returns the serious findings (urgent ones) and how many smaller ones were left unsaid.
async function metaFindings(now) {
  if (!hasToken()) return { read: false, urgent: [], other: 0, why: 'Meta isn’t connected here, so nothing was read from it.' };
  try {
    const snap = await collect(now, { offline: true }), bad = firstError(snap);
    if (bad) return { read: false, urgent: [], other: 0, why: `Meta couldn’t be read either (${String(bad.error || 'no answer').replace(/https?:\/\/\S+/g, '(address)').slice(0, 120)}).` };
    const ev = evaluate(snap, DEFAULT_CONFIG, now), urgent = ev.alerts.filter(a => a.level === 'urgent');
    return { read: true, urgent: urgent.map(a => ({ title: a.title, short: a.short || '' })), other: ev.alerts.length - urgent.length, why: '' };
  } catch (e) { return { read: false, urgent: [], other: 0, why: 'Meta couldn’t be checked this time.' }; }
}

export function outageEmail({ reason, short, found, base }) {
  const url = (base || 'https://ops.embodiedphilosophy.com').replace(/\/$/, '') + SAFETY;
  const findings = found.urgent.length
    ? `<p><b>While the database is out, the checks of Meta that need no saved settings found ${found.urgent.length === 1 ? 'a serious problem' : `${found.urgent.length} serious problems`}:</b></p><ul>${found.urgent.map(a => `<li><b>${esc(a.title)}.</b> ${esc(a.short)}</li>`).join('')}</ul><p>What to do: open Meta Ads Manager (<a href="${esc(managerUrl())}">here</a>) and pause what should not be running.</p>`
    : found.read ? `<p>Meanwhile the checks of Meta that need no saved settings (ads running past their end time, a sudden jump in spending, tracking, payment trouble) found nothing serious${found.other ? ` (${found.other} smaller thing${found.other === 1 ? '' : 's'} to look at once the database is back)` : ''}.</p>` : `<p>${esc(found.why)}</p>`;
  const html = layout('The ad safety net can’t reach its database', `<p>The Ads safety net can’t reach its database (${esc(reason)}). Until it can, alerts by text and WhatsApp are off and ad-spend ceilings are not being checked. Check Neon (your database host).</p>${findings}<p style="color:#6b6354;font-size:13px">This note is sent at most three times a day while the problem lasts. It comes from the part of the safety net that needs no database.</p>${button(url, 'Open the Safety net page')}`);
  return { subject: `[URGENT] Ads safety net: can’t reach its database (${short || 'a problem'})${found.urgent.length ? `, and ${found.urgent.length} serious ad problem${found.urgent.length === 1 ? '' : 's'} found` : ''}`, html };
}

// reason, short: from dbProbe. send: this run may email (a real cron run or an explicit ?outage=send). due: it is one of the allowed moments (the caller decides: the hourly watch
// uses inOutageSlot, the daily job always). preview: say what would happen and send nothing.
export async function runOutage({ now = new Date(), reason, short, team = [], base, send = false, due = false, preview = false, sendEmail = realSendEmail, emailReady = () => !!process.env.RESEND_API_KEY } = {}) {
  const found = await metaFindings(now), to = outageRecipients(team), mail = outageEmail({ reason, short, found, base });
  const out = { db: false, reason, outage: { subject: mail.subject, to: to.length, serious: found.urgent.map(a => a.title), metaRead: found.read, skippedChecks: ['spending ceilings', 'real sales against Meta', 'text and WhatsApp'], sent: 0, due: !!due, will_send: !preview && send && due } };
  if (preview || !send || !due) { out.outage.note = preview ? 'A preview: nothing is sent.' : !send ? 'A run by hand sends no email (add &outage=send to send).' : 'Not one of the times an outage email goes out (about 7, 13 and 19 o’clock in New York).'; return out; }
  if (!hasToken()) { out.outage.note = 'Ads isn’t connected to Meta on this site (no ads access key), so there is nothing the safety net must watch and no email is sent.'; return out; }
  if (!emailReady()) { out.outage.note = 'Email isn’t set up (no mail key), so nobody could be told.'; return out; }
  if (!to.length) { out.outage.note = 'There is nobody to tell: no director was found on the Team tab and ADS_ALERT_FALLBACK_EMAIL is not set.'; return out; }
  for (const email of to) { try { await sendEmail({ to: email, subject: mail.subject, html: mail.html }); out.outage.sent++; } catch { out.outage.failed = (out.outage.failed || 0) + 1; } }
  return out;
}
