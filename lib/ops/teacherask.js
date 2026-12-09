// "Send to the teacher to edit" (Jake, 9 Dec 2026): staff draft a session's title and description in Programs, then one
// button emails the session's teachers a sign-in link straight to that session on their faculty dashboard
// (/ops/programs/E###), where they can change the title and description of the sessions they teach. What they save goes
// to the sheet like any other edit, so the dashboard, the website's events, the landing pages that read Ops and the Circle
// event all follow. Each request is kept on the "Teacher Edit Requests" tab, so Programs can say "sent to Mary on 9 Dec"
// and, once she saves, "Mary edited it on 10 Dec".
import { readPlain, addPlain, updatePlain, createTab } from './store';
import { loadCalendar } from '../calendar';
import { emailsOf } from '../events';
import { emailBook, namesOf } from './teacheremails';
import { sign } from './auth';
import { sendEmail, layout, button, esc } from './email';

export const ASK_TAB = 'Teacher Edit Requests';
const HEAD = ['session', 'title', 'names', 'emails', 'sent_at', 'sent_by', 'edited_at', 'edited_by'];
const lower = s => String(s || '').trim().toLowerCase();
const longDay = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

// light: the cached read (showing when a request was sent); a fresh read only when marking one edited. Until the first request
// makes the tab, it isn't asked for again for ten minutes, so opening Programs doesn't spend Google's reads on a missing tab.
const missing = globalThis.__epAskTabMissing ||= { until: 0 };
const rows = async ({ light = false } = {}) => {
  if (Date.now() < missing.until) return [];
  const t = await readPlain(ASK_TAB, light ? { light: true } : {}).catch(e => { if (/\b400\b|Unable to parse range/.test(e.message)) missing.until = Date.now() + 600e3; return null; });
  return t?.rows || [];
};

// ids → { E047: { names, sent_at, sent_by, edited_at, edited_by } } (the latest request for each session)
export async function requestsFor(ids) {
  const want = new Set(ids.map(x => String(x).toUpperCase())), out = {};
  for (const r of await rows({ light: true })) {
    const id = String(r.values.session || '').toUpperCase();
    if (want.has(id) && String(r.values.sent_at || '') >= String(out[id]?.sent_at || '')) out[id] = { ...r.values };
  }
  return out;
}

// Who to ask for one session: its teachers (not the course host), by name through the email book; when no teacher's
// address is known, the session's reminder emails
export async function askeesOf(ev, find) {
  const names = namesOf(ev.teachers);
  const people = names.map(n => ({ name: n, email: find(n) })).filter(p => p.email);
  if (people.length) return people;
  return emailsOf(ev).map(e => ({ name: names[0] || '', email: lower(e) }));
}

// Send the request for one session. → { sent: [names], why? }
export async function askTeacher(id, { note = '', base, user }) {
  if (!process.env.RESEND_API_KEY) return { sent: [], why: 'Email isn’t set up here, so nothing was sent.' };
  const ev = (await loadCalendar({ fresh: true })).find(e => e.sched_id === id);
  if (!ev) return { sent: [], why: `${id} isn’t on the calendar.` };
  const people = await askeesOf(ev, await emailBook());
  if (!people.length) return { sent: [], why: 'No teacher with an email address is named on this session yet. Add the teacher (with their email) first.' };
  const who = user.name || user.email, from = String(user.name || 'The Embodied Philosophy team').split(' ')[0];
  const title = ev.title || ev.event || 'your session', when = ev.date ? longDay(ev.date) : '';
  const sent = [];
  for (const p of people) {
    const first = String(p.name || '').trim().split(' ')[0] || 'there';
    const link = `${base}/api/ops/verify?token=${encodeURIComponent(sign({ email: p.email, purpose: 'login', next: `/ops/programs/${id}#modules` }, 14 * 24 * 3600))}`;
    const html = layout(`Hi ${first}`, `
      <p>We’ve drafted the title and description for your session${when ? ` on ${esc(when)}` : ''}. Here’s what we have so far:</p>
      <div style="border-left:3px solid #E5DCCB;padding:4px 0 4px 14px;margin:14px 0">
        <p style="margin:0 0 6px"><b>${esc(title)}</b></p>
        <p style="margin:0;white-space:pre-wrap">${esc(ev.summary || 'No description yet: we’d love you to write it.')}</p>
      </div>
      ${note ? `<p>${esc(note).replace(/\n/g, '<br>')}</p>` : ''}
      <p>If you’d like to change anything, the button below opens it on your faculty dashboard. Whatever you save there goes straight onto the website and the session’s Circle event. If it reads well as it is, there’s nothing you need to do.</p>
      ${button(link, 'Review and edit')}
      <p>With thanks,<br>${esc(from)}</p>
      <p style="color:#6E6658;font-size:13px">The button signs you in for the next 14 days. After that, sign in at ${esc(base)}/ops/login with this email address.</p>`);
    try { await sendEmail({ to: p.email, subject: `Your session description: ${title}`, html }); sent.push(p); }
    catch (e) { console.error('Teacher edit request failed', id, e.message); }
  }
  if (!sent.length) return { sent: [], why: 'The email couldn’t be sent just now. Try again shortly.' };
  const record = { session: id, title, names: sent.map(p => p.name || p.email).join(', '), emails: sent.map(p => p.email).join(', '), sent_at: new Date().toISOString(), sent_by: who, edited_at: '', edited_by: '' };
  try {
    if (!(await readPlain(ASK_TAB).catch(() => null))) await createTab(ASK_TAB, HEAD, [], { who });
    missing.until = 0;
    await addPlain(ASK_TAB, record, { who });
  } catch (e) { console.error('Recording the edit request failed', e.message); }
  return { sent: sent.map(p => p.name || p.email), record };
}

// A teacher saved: the open requests for those sessions are marked edited (best effort, never fails the save)
export async function markEdited(ids, user) {
  try {
    const want = new Set(ids.map(x => String(x).toUpperCase()));
    for (const r of await rows()) {
      if (!want.has(String(r.values.session || '').toUpperCase()) || r.values.edited_at) continue;
      await updatePlain(ASK_TAB, r.row, { edited_at: new Date().toISOString(), edited_by: user.name || user.email }, { who: user.name || user.email });
    }
  } catch (e) { console.error('Marking the edit request failed', e.message); }
}
