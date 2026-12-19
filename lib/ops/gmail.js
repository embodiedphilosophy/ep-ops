// The team mailbox (team@) through the Gmail API: the invitation inbox sends its replies as the mailbox (so they are in Gmail's Sent folder) and
// picks up teachers' answers. It acts as the mailbox through the same Google service account the sheets use (domain-wide delegation), and asks for
// the least it needs: read, and send. It can't delete, archive or change anything in the mailbox. Switched on by TEAM_MAILBOX (the address);
// without it nothing here runs and the inbox falls back to the Resend sender and hand-logged replies. See docs/gmail-setup.md.
import { delegatedToken, googleConfigured } from '../google';

export const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send';
const base = () => `${process.env.GMAIL_API_BASE || 'https://gmail.googleapis.com'}/gmail/v1/users/me`;
export const mailbox = () => String(process.env.TEAM_MAILBOX || '').trim().toLowerCase();
export const gmailConfigured = () => !!mailbox() && googleConfigured();
const auth = async () => ({ Authorization: `Bearer ${await delegatedToken(SCOPE, mailbox())}` });
const b64u = s => Buffer.from(s).toString('base64url');
const from64 = s => Buffer.from(String(s || ''), 'base64url').toString('utf8');
const hdr = (m, n) => (m.payload?.headers || []).find(h => h.name.toLowerCase() === n)?.value || '';
const encodeWord = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);

// Check the connection: the mailbox's own address, nothing else is read
export async function gmailCheck() {
  const r = await fetch(`${base()}/profile`, { headers: await auth(), cache: 'no-store' });
  if (!r.ok) throw new Error(`Gmail said ${r.status}. ${r.status === 401 || r.status === 403 ? 'The delegation for the Gmail scopes isn’t set up yet (see docs/gmail-setup.md).' : ''}`.trim());
  return (await r.json()).emailAddress;
}

// Send as the team mailbox. threadId + inReplyTo keep the reply in the teacher's Gmail conversation. → { id, threadId, ref }
// name: who it appears to be from (Dec 19 2026: "Embodied Philosophy" by default, or the person sending it, e.g. Jacob Kyle); the address stays the team's
export const sendAsTeam = m => sendAs({ ...m, from: mailbox(), name: m.name || 'Embodied Philosophy' });
// Faculty planning sends the first invitation from a person's own @embodiedphilosophy.com Gmail (so it lands in their Sent folder and the
// teacher's reply comes back to them), through the same delegation. Only an EP address, and only when the mailbox is set up.
// Who a faculty invitation can go out as: Jacob (more teachers answer him) or Floss, whoever is signed in. FACULTY_SENDERS overrides the list
// ("Jacob Kyle <jacob@embodiedphilosophy.com>, Floss Harry <floss@embodiedphilosophy.com>"); only EP addresses count.
const DEFAULT_SENDERS = 'Jacob Kyle <jacob@embodiedphilosophy.com>, Floss Harry <floss@embodiedphilosophy.com>';
export function facultySenders() {
  if (!gmailConfigured()) return [];
  return String(process.env.FACULTY_SENDERS || DEFAULT_SENDERS).split(',').map(x => x.trim()).filter(Boolean)
    .map(x => { const m = x.match(/^(.*?)\s*<([^>]+)>$/); return m ? { name: m[1].trim(), email: m[2].trim().toLowerCase() } : { name: x, email: x.toLowerCase() }; })
    .filter(x => /@embodiedphilosophy\.com$/i.test(x.email));
}
// html: also send a formatted version (the onboarding invitation's button and layout), with text as its plain alternative
export async function sendAs({ from, name = '', to, subject, text, html = '', threadId = '', inReplyTo = '' }) {
  const sender = String(from || '').trim().toLowerCase(), h = { Authorization: `Bearer ${await delegatedToken(SCOPE, sender)}` };
  const ref = `<ep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@embodiedphilosophy.com>`;
  const b64 = x => Buffer.from(String(x)).toString('base64').replace(/(.{76})/g, '$1\r\n');
  const part = (type, body) => [`Content-Type: ${type}; charset=UTF-8`, 'Content-Transfer-Encoding: base64', '', b64(body)];
  const edge = `ep-${Math.random().toString(36).slice(2, 12)}`;
  const content = html ? [`Content-Type: multipart/alternative; boundary="${edge}"`, '', `--${edge}`, ...part('text/plain', text), `--${edge}`, ...part('text/html', html), `--${edge}--`]
    : part('text/plain', text);
  const lines = [`From: ${encodeWord(name || 'Embodied Philosophy')} <${sender}>`, `To: ${to}`, `Subject: ${encodeWord(subject)}`, `Message-ID: ${ref}`, ...(inReplyTo ? [`In-Reply-To: ${inReplyTo}`, `References: ${inReplyTo}`] : []),
    'MIME-Version: 1.0', ...content];
  const r = await fetch(`${base()}/messages/send`, { method: 'POST', cache: 'no-store', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw: b64u(lines.join('\r\n')), ...(threadId ? { threadId } : {}) }) });
  if (!r.ok) throw new Error(`Gmail send failed: ${r.status}`);
  const j = await r.json(); return { id: j.id, threadId: j.threadId, ref };
}

// The plain text of a message (the reply, without the quoted history that follows "On … wrote:")
function textOf(part) {
  if (!part) return '';
  if (part.mimeType === 'text/plain' && part.body?.data) return from64(part.body.data);
  for (const p of part.parts || []) { const t = textOf(p); if (t) return t; }
  if (part.mimeType === 'text/html' && part.body?.data) return from64(part.body.data).replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
  return '';
}
export const freshText = t => String(t || '').replace(/\r/g, '').split(/\n(?:On .{5,120}wrote:|-{2,}\s*Original Message|From: .+\nSent: )/)[0].split('\n').filter(l => !/^>/.test(l)).join('\n').trim();

// Who a Teacher Outreach conversation can start from: the team mailbox, or Jacob or Floss from their own Gmail (facultySenders). Their replies
// come back to whoever it went from; for a person's mailbox Ops reads only that conversation's Gmail thread (threadMessages), never the rest.
export function inviteSenders() {
  if (!gmailConfigured()) return [];
  return [{ email: mailbox(), name: 'Embodied Philosophy', label: `The team (${mailbox()})`, team: true },
    ...facultySenders().filter(s => s.email !== mailbox()).map(s => ({ ...s, label: `${s.name} (${s.email})` }))];
}

// The messages of one Gmail thread in someone's mailbox (a conversation Ops started from it) → the same shape as recentInbound, without the
// mailbox's own messages. Only that thread is asked for: the person's other mail is never read.
export async function threadMessages(owner, threadId) {
  const who = String(owner || '').trim().toLowerCase();
  if (!who || !threadId || !gmailConfigured()) return [];
  const r = await fetch(`${base()}/threads/${encodeURIComponent(threadId)}?format=full`, { headers: { Authorization: `Bearer ${await delegatedToken(SCOPE, who)}` }, cache: 'no-store' });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`Gmail read failed: ${r.status}`);
  return ((await r.json()).messages || []).map(m => {
    const fromH = hdr(m, 'from'), em = (fromH.match(/<([^>]+)>/) || [, fromH])[1].trim().toLowerCase();
    return { id: m.id, threadId: m.threadId, from: em, name: fromH.replace(/<.*$/, '').replace(/"/g, '').trim(), subject: hdr(m, 'subject'), ref: hdr(m, 'message-id'),
      at: new Date(Number(m.internalDate) || Date.now()).toISOString(), text: freshText(textOf(m.payload)) };
  }).filter(m => m.from !== who);
}

// Recent mail in the mailbox's inbox → [{ id, threadId, from, name, subject, ref, at, text }] (newest first). days: how far back to look.
export async function recentInbound({ days = 21, max = 60 } = {}) {
  const h = await auth();
  const ls = await fetch(`${base()}/messages?q=${encodeURIComponent(`in:inbox newer_than:${days}d`)}&maxResults=${max}`, { headers: h, cache: 'no-store' });
  if (!ls.ok) throw new Error(`Gmail read failed: ${ls.status}`);
  const ids = ((await ls.json()).messages || []).map(m => m.id), out = [];
  for (const id of ids) {
    const r = await fetch(`${base()}/messages/${id}?format=full`, { headers: h, cache: 'no-store' });
    if (!r.ok) continue;
    const m = await r.json(), fromH = hdr(m, 'from'), em = (fromH.match(/<([^>]+)>/) || [, fromH])[1].trim().toLowerCase();
    out.push({ id: m.id, threadId: m.threadId, from: em, name: fromH.replace(/<.*$/, '').replace(/"/g, '').trim(), subject: hdr(m, 'subject'), ref: hdr(m, 'message-id'),
      at: new Date(Number(m.internalDate) || Date.now()).toISOString(), text: freshText(textOf(m.payload)) });
  }
  return out.filter(m => m.from !== mailbox());
}
