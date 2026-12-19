// Teachers › Invitations inbox: the conversation with each invited teacher, built from the Faculty Invitations rows (the first message is the
// invitation itself, and their yes or no is a line in the thread) plus the messages the team has added (replies, private notes, drafts, who owns it,
// archive). Pure: the page passes the data in, so the rules can be tested on their own.
const lower = s => String(s || '').trim().toLowerCase();
const day = iso => String(iso || '').slice(0, 10);
const daysBetween = (a, b) => Math.max(0, Math.round((Date.parse(day(b) + 'T12:00:00Z') - Date.parse(day(a) + 'T12:00:00Z')) / 864e5));
const dayName = iso => new Date(day(iso) + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const codeOf = title => { const t = String(title || ''); const w = t.split(/[\s·:—–-]+/).filter(x => /^[A-Za-zĀ-ž]/.test(x)); return (w.length > 1 ? w.slice(0, 2).map(x => x[0]).join('') : (w[0] || '?').slice(0, 3)).toUpperCase(); };
// The stage strip (design canvas "Teacher Inbox portal"): the cards are `STAGES`, the quiet links under them are `MORE`. `behind` (said yes, and a
// step of their onboarding is past due) is set by the page, which is the one that reads the onboarding steps.
export const FOLDERS = [['inbox', 'Everyone'], ['needs', 'Needs our reply'], ['waiting', 'Waiting on them'], ['confirmed', 'Said yes'], ['behind', 'Onboarding behind'], ['declined', 'Declined'], ['drafts', 'Drafts'], ['held', 'Held back'], ['sent', 'Sent'], ['archived', 'Archived']];
export const STRIP = ['needs', 'waiting', 'confirmed', 'behind', 'drafts', 'inbox'], MORE = ['declined', 'held', 'sent', 'archived'];

// messages: [{ id, thread, at, dir: out|in|note|draft|state, author, body }] → threads, newest activity first
export function buildThreads(invites, messages = [], { today } = {}) {
  const by = new Map(); for (const m of messages) by.set(m.thread, [...(by.get(m.thread) || []), m]);
  const out = [];
  for (const inv of invites) {
    if (inv.status === 'cancelled' || inv.source === 'onboarding') continue;
    const id = `inv:${inv.id}`, mine = (by.get(id) || []).sort((a, b) => String(a.at).localeCompare(b.at));
    // A draft made from a program's choices (Program Design › Teachers), not sent yet: ready to edit and send, or held back for later
    if (['draft', 'held'].includes(inv.status)) {
      const held = inv.status === 'held';
      out.push({ id, inv, name: inv.name, email: inv.email, subject: inv.offering_title || inv.offering, code: codeOf(inv.offering_title), msgs: [], last: null,
        preview: held ? `Held back: choice ${inv.pick}, asked only if the one before says no` : `Draft invitation · choice ${inv.pick || 1}`, at: inv.created_at, assigned: String(inv.created_by || '').split(' ')[0] || 'Unassigned',
        archived: false, draft: '', hint: held ? 'Held back' : 'Draft to send', steps: [{ label: 'Draft', when: '', done: false, next: true }],
        folder: { behind: false, needs: false, waiting: false, confirmed: false, declined: false, drafts: !held, held, sent: false, archived: false } });
      continue;
    }
    // Two steps (Write to a teacher): the conversation opens with the informal first email (sent from the team mailbox, so it is the first
    // message we keep) and the formal invitation joins it when it goes (offered_at). Sent straight away (Faculty planning): the invitation opens it.
    const twoStep = inv.status === 'asked' || !!inv.subject || !!inv.offered_at, offered = !twoStep || !!inv.offered_at;
    // Agreed outside Ops (lib/ops/faculty.js agreedElsewhere): no invitation went from here, so none is shown; their yes is the team's record
    const elsewhere = inv.source === 'agreed elsewhere';
    const msgs = [];
    const firstOut = twoStep ? mine.find(m => m.dir === 'out') : null;
    if (!twoStep && !elsewhere) msgs.push({ id: 'first', at: inv.created_at, dir: 'out', kind: 'invitation', author: inv.created_by, body: inv.message || '' });
    // (agreed outside Ops: no first email went from here, so there's none to show; Dec 19 2026, it showed as an empty card)
    else if (!firstOut && !(elsewhere && !inv.message)) msgs.push({ id: 'first', at: inv.created_at, dir: 'out', kind: 'ask', subject: inv.subject, author: inv.created_by, body: inv.message || '' });
    if (inv.offered_at) msgs.push({ id: 'offer', at: inv.offered_at, dir: 'out', kind: 'invitation', author: inv.offered_by || inv.created_by, body: inv.offer_note || '' });
    if (inv.responded_at && !['sent', 'asked'].includes(inv.status)) msgs.push({ id: 'resp', at: inv.responded_at, dir: 'in', kind: 'response', author: inv.name, body: elsewhere && inv.status === 'accepted' ? 'Yes: agreed outside Ops, by email or in person (recorded by the team)' : inv.status === 'declined' ? (offered ? 'Not this time (from the invitation link)' : 'Not this time (recorded by the team)') : 'Yes, I’d love to (from the invitation link)' });
    if (inv.status === 'expired') msgs.push({ id: 'resp', at: `${inv.reply_by || String(inv.created_at).slice(0, 10)}T23:59:00Z`, dir: 'in', kind: 'response', author: inv.name, body: `No answer by the reply-by date (${inv.reply_by}). The next choice is lined up.` });
    for (const m of mine) if (['out', 'in', 'note'].includes(m.dir)) msgs.push(m === firstOut ? { ...m, kind: 'ask', subject: inv.subject } : { ...m, kind: m.dir === 'note' ? 'note' : 'reply' });
    msgs.sort((a, b) => String(a.at).localeCompare(b.at));
    const states = mine.filter(m => m.dir === 'state'), last = k => [...states].reverse().find(s => String(s.body).startsWith(k + ':'))?.body.slice(k.length + 1);
    const archived = last('archive') === 'on', assigned = last('assign') || String(inv.created_by || '').split(' ')[0] || 'Unassigned';
    const talk = msgs.filter(m => m.kind !== 'note'), tail = talk[talk.length - 1] || { dir: 'note', at: inv.created_at, body: '' };
    const draft = [...mine].reverse().find(m => m.dir === 'draft');
    const agreed = ['accepted', 'signed'].includes(inv.status), declined = ['declined', 'expired'].includes(inv.status);
    const needs = !archived && !agreed && !declined && tail.dir === 'in', waiting = !archived && ['sent', 'asked'].includes(inv.status) && tail.dir === 'out';
    const quiet = daysBetween(tail.at, today || day(new Date().toISOString()));
    const hint = needs ? `Waiting on us ${quiet} day${quiet === 1 ? '' : 's'}` : waiting && quiet >= 4 ? 'Nudge due' : waiting ? `Sent ${dayName(tail.at)}` : agreed ? 'Said yes' : inv.status === 'expired' ? 'No answer in time' : declined ? 'Declined' : '';
    // first email, their reply, the formal invitation, their yes, and the last step: their signature, or (sent without an agreement) nothing
    // to sign, done once they say yes; before the formal invitation it isn't known yet which
    const steps = elsewhere && !twoStep ? [{ label: 'Agreed outside Ops', when: dayName(day(inv.responded_at || inv.created_at)), done: true }] : [['First email', day(inv.created_at), true], ['Replied', '', msgs.some(m => m.dir === 'in')], ['Invitation', offered ? day(inv.offered_at || inv.created_at) : '', offered],
      ['Said yes', inv.responded_at && agreed ? day(inv.responded_at) : '', agreed],
      !offered ? ['Agreement', '', false] : inv.template ? ['Agreement signed', '', inv.status === 'signed'] : ['No agreement needed', '', agreed]].map(([label, when, done]) => ({ label, when: when && dayName(when), done }));
    const next = steps.find(s => !s.done); if (next) next.next = true;
    out.push({ id, inv, name: inv.name, email: inv.email, subject: inv.offering_title || inv.offering, code: codeOf(inv.offering_title), msgs, last: tail,
      preview: String(tail.body || '').replace(/\s+/g, ' ').slice(0, 90), at: tail.at, assigned, archived, draft: draft?.body || '', hint, steps,
      folder: { behind: false, needs, waiting, confirmed: agreed && !archived, declined: declined && !archived, drafts: !!draft && !archived, sent: msgs.some(m => m.dir === 'out' && m.kind === 'reply') && !archived, archived } });
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
export function folderCounts(threads) {
  const live = threads.filter(t => !t.folder.archived);
  return { inbox: live.length, needs: threads.filter(t => t.folder.needs).length, waiting: threads.filter(t => t.folder.waiting).length, confirmed: threads.filter(t => t.folder.confirmed).length,
    declined: threads.filter(t => t.folder.declined).length, behind: threads.filter(t => t.folder.behind && !t.folder.archived).length, drafts: threads.filter(t => t.folder.drafts).length, held: threads.filter(t => t.folder.held).length, sent: threads.filter(t => t.folder.sent).length, archived: threads.filter(t => t.folder.archived).length };
}
export const inFolder = (threads, f) => threads.filter(t => (f === 'inbox' ? !t.folder.archived : t.folder[f]));
