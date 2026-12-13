// Staff › a person › Change email. Everywhere else in Ops a person is their email address, so changing it means moving
// everything filed under the old address to the new one: the Team tab (sign-in and roles), the Teachers tab (bio and
// headshot), Faculty Invitations, the sessions' Teacher/Host Emails, Payroll (lines in open months, usual rates, the
// payroll admin), Gusto Matches, Onboarding Sends, and the time clock in the database.
//
// When the new address already belongs to someone (a duplicate made because the first address was wrong), the two
// records become one: the new address's own rows are kept, the old address's rows are retired (Team: taken off and
// cleared; Teachers: hidden; Payroll People: cleared, as Remove does), and a payroll line that would now repeat a line
// the new address already has is marked removed. Payroll lines in finalized or sent months are left exactly as they were.
//
// Everything goes through store.js (conflict check against the old address, Change Log). Gusto and Kit are not
// changed here: the page says so.
import { revalidateTag } from 'next/cache';
import { readPlain, updatePlain, readRows, updateRows } from './store';
import { teamRows } from './people';
import { teacherRows } from './teachers';
import { INVITES } from './faculty';
import { LINES, PEOPLE, MONTHS, SETTINGS, payrollChanged } from './payroll';
import { MATCHES } from './gusto';
import { moveHours } from './hours';
import { TEAM_TAG, loadCalendar } from '../calendar';
import { emailsOf } from '../events';

const lower = s => String(s || '').trim().toLowerCase();
const EMAIL = /^[^\s@,]+@[^\s@,]+\.[a-z]{2,}$/i;
const today = () => new Date().toISOString().slice(0, 10);
const rowsOf = async (title, light) => (await readPlain(title, { light }).catch(() => ({ rows: [] }))).rows.map(r => ({ row: r.row, ...r.values }));
// A comma list of addresses with one swapped (and not repeated)
const swapList = (list, from, to) => {
  const parts = String(list || '').split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
  if (!parts.some(p => lower(p) === from)) return null;
  const out = [];
  for (const p of parts.map(p => lower(p) === from ? to : p)) if (!out.some(o => lower(o) === lower(p))) out.push(p);
  return out.join(', ');
};

// Work out every change. light: cached reads, for the preview. Returns { merge, places: [{ key, label, count, note?, run }] }
async function plan(from, to, { light, who }) {
  const places = [];
  const add = (key, label, count, run, note = '') => { if (count) places.push({ key, label, count, run, note }); };
  const stamp = `${today()} by ${who || 'Ops'}`;

  // Team tab
  const team = await teamRows({ light });
  const tOld = team.filter(r => r.email === from), tNew = team.find(r => r.email === to);
  add('team', 'Team tab (sign-in and roles)', tOld.length, async () => {
    for (const r of tOld) {
      if (!tNew) { await updatePlain('Team', r.row, { email: to }, { before: { email: r.email }, who }); continue; }
      if (r.active && !tNew.active) await updatePlain('Team', tNew.row, { active: 'TRUE', type: r.type || tNew.type || '', roles: r.roles || tNew.roles || '' }, { who });
      await updatePlain('Team', r.row, { email: '', name: '', active: 'FALSE', notes: `Merged into ${to} on ${stamp} (was ${r.name || ''} <${from}>)` }, { before: { email: r.email }, who });
    }
  }, tNew ? `${tNew.name || to} is already on the team: their entry is kept and this one is folded into it` : '');

  // Teachers tab (bio and headshot)
  const prof = (await teacherRows({ fresh: !light }).catch(() => [])).map(r => ({ row: r.row, ...r.values }));
  const pOld = prof.filter(p => lower(p.email) === from), pNew = prof.find(p => lower(p.email) === to);
  add('teachers', 'Teachers tab (bio and headshot)', pOld.length, async () => {
    for (const p of pOld) {
      if (!pNew) await updatePlain('Teachers', p.row, { email: to }, { before: { email: p.email }, who });
      else await updatePlain('Teachers', p.row, { email: '', hidden: 'TRUE', review_note: `Merged into ${to} on ${stamp}` }, { before: { email: p.email }, who });
    }
  }, pNew && pOld.length ? 'The new address already has a profile: it is kept, and this one is hidden' : '');

  // Faculty Invitations
  const inv = (await rowsOf(INVITES, light)).filter(r => lower(r.email) === from);
  add('invites', 'Faculty invitations', inv.length, async () => {
    for (const r of inv) await updatePlain(INVITES, r.row, { email: to }, { before: { email: r.email }, who });
  }, 'An invitation link already emailed to the old address stops working');

  // Sessions: Teacher/Host Emails on Event Details
  const sessionCount = light
    ? new Set((await loadCalendar().catch(() => [])).filter(e => emailsOf(e).includes(from)).map(e => e.id || e.sched_id)).size
    : (await readRows('details')).filter(d => swapList(d.fields['Teacher/Host Emails'], from, to) != null).length;
  add('sessions', 'Sessions in Programs (reminder emails)', sessionCount, async () => {
    const fresh = (await readRows('details')).map(d => ({ id: d.id, was: d.fields['Teacher/Host Emails'], now: swapList(d.fields['Teacher/Host Emails'], from, to) })).filter(s => s.now != null);
    if (fresh.length) await updateRows('details', fresh.map(s => ({ id: s.id, changes: { 'Teacher/Host Emails': s.now }, before: { 'Teacher/Host Emails': s.was } })), { who });
  });

  // Payroll lines in months still open
  const closed = new Set((await rowsOf(MONTHS, light)).filter(m => ['finalized', 'sent'].includes(lower(m.status))).map(m => m.month));
  const lines = await rowsOf(LINES, light);
  const lOld = lines.filter(l => lower(l.email) === from), lOpen = lOld.filter(l => !closed.has(l.month));
  add('payroll', 'Payroll lines (open months)', lOpen.length, async () => {
    const keys = new Set(lines.filter(l => l.removed !== 'yes').map(l => l.key));
    for (const l of lOpen) {
      const key = String(l.key).split(from).join(to);
      if (key !== l.key && keys.has(key) && l.removed !== 'yes') await updatePlain(LINES, l.row, { removed: 'yes', note: `Same line as ${to}'s (merged ${stamp})` }, { before: { email: l.email }, who });
      else { await updatePlain(LINES, l.row, { email: to, key }, { before: { email: l.email }, who }); keys.add(key); }
    }
  }, lOld.length > lOpen.length ? `${lOld.length - lOpen.length} in finalized months stay as they were` : '');

  // Payroll People (usual rates)
  const ppl = await rowsOf(PEOPLE, light);
  const uOld = ppl.filter(p => lower(p.email) === from), uNew = ppl.find(p => lower(p.email) === to);
  add('rates', 'Usual pay rates', uOld.length, async () => {
    for (const p of uOld) {
      if (!uNew) await updatePlain(PEOPLE, p.row, { email: to }, { before: { email: p.email }, who });
      else await updatePlain(PEOPLE, p.row, { email: '', name: '', kind: '', rate: '', monthly: '', session_rate: '', sessions: '', recurring: '', only_month: '', pay_via: '', note: `merged into ${to} ${today()} (${from})` }, { before: { email: p.email }, who });
    }
  }, uNew && uOld.length ? 'The new address already has usual rates: those are kept' : '');

  // The payroll admin
  const admin = (await rowsOf(SETTINGS, light)).find(r => r.key === 'admin_email' && lower(r.value) === from);
  add('admin', 'Payroll admin address', admin ? 1 : 0, async () => updatePlain(SETTINGS, admin.row, { value: to }, { before: { value: admin.value }, who }));

  // Gusto Matches (who is who in Gusto)
  const gm = await rowsOf(MATCHES, light);
  const gOld = gm.filter(r => lower(r.email) === from), gNew = gm.find(r => lower(r.email) === to);
  add('gusto', 'Gusto match', gOld.length, async () => {
    for (const r of gOld) await updatePlain(MATCHES, r.row, gNew ? { email: '', name: '', contractor_uuid: '' } : { email: to }, { before: { email: r.email }, who });
  });

  // Onboarding Sends (when their onboarding email went)
  const os = (await rowsOf('Onboarding Sends', light)).filter(r => lower(r.email) === from);
  add('onboarding', 'Onboarding emails sent', os.length, async () => {
    for (const r of os) await updatePlain('Onboarding Sends', r.row, { email: to }, { before: { email: r.email }, who });
  });

  // Time clock (database)
  const h = await moveHours(from, to, { count: true }).catch(() => ({ shifts: 0, requests: 0 }));
  add('hours', 'Hours on the time clock', h.shifts + h.requests, async () => moveHours(from, to));

  return { merge: !!(tNew || pNew || uNew), mergeName: tNew?.name || pNew?.name || uNew?.name || '', places };
}

const check = (from, to) => {
  const f = lower(from), t = lower(to);
  if (!EMAIL.test(t)) throw new Error('A valid new email address, please');
  if (f === t) throw new Error('That’s the address they already have');
  return [f, t];
};

// What would move, for the confirm step (nothing is written)
export async function previewEmailChange(from, to) {
  const [f, t] = check(from, to);
  const p = await plan(f, t, { light: true });
  return { from: f, to: t, merge: p.merge, mergeName: p.mergeName, places: p.places.map(({ run, ...x }) => x) };
}

// Do it. Each place is moved in turn; if one fails, the ones before it stay moved and the message says which.
export async function changeEmail(from, to, actor) {
  const [f, t] = check(from, to), who = actor.name || actor.email;
  const p = await plan(f, t, { light: false, who });
  if (!p.places.length) throw new Error(`Nothing in Ops is filed under ${f}`);
  const done = [];
  for (const x of p.places) {
    try { await x.run(); done.push(x.label); }
    catch (e) {
      console.error('Email change failed at', x.key, e.message);
      throw new Error(`Moved so far: ${done.join(', ') || 'nothing'}. It stopped at “${x.label}”: ${e.message}. Try again: what already moved won’t move twice.`);
    }
  }
  try { revalidateTag(TEAM_TAG, { expire: 0 }); } catch { /* outside a request */ }
  payrollChanged();
  try { (await import('./refresh')).refreshSite(); } catch (e) { console.error('Refresh after the email change failed', e.message); }
  return { from: f, to: t, merge: p.merge, done };
}
