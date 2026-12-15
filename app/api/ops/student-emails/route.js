import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { isStaff, canEditEvents } from '@/lib/ops/nav';
import { ConflictError } from '@/lib/ops/store';
import { refreshSite } from '@/lib/ops/refresh';
import { sequenceUrl } from '@/lib/kit';
import { rowOf, setupStudentEmails, saveWelcome, turnOnWelcome, welcomeMail, studentEmailIssues, kitLive } from '@/lib/ops/studentemails';

// A program's student emails, set up in Program Design (lib/ops/studentemails.js).
// GET ?series=slug → its welcome email (wording, on or not, preview) and the problems; GET (no series) → every program still to come
// whose student emails aren't all set (the top of Program Design).
// POST { action: 'setup' | 'save' | 'on' | 'preview', series, … } (those who edit programs)
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const view = row => row && ({ series: row.series, program: row.program, tag: row.enrolled_tag, tag_made: !!row.tag_id, subject: row.welcome_subject, preview: row.welcome_preview,
  body: row.welcome_body, state: row.welcome_state || 'draft', welcomed: Number(row.welcomed) || 0, on_at: row.welcome_on_at || '', problems: row.problems || [], last_run: row.last_run || '',
  sequence_url: row.sequence_id ? sequenceUrl(row.sequence_id) : '' });

export async function GET(req) {
  const user = await currentUser();
  if (!isStaff(user) && !canEditEvents(user)) return fail('Please sign in again', 401);
  const series = new URL(req.url).searchParams.get('series');
  try {
    if (!series) return NextResponse.json({ issues: await studentEmailIssues() });
    // a fresh read: someone who just saved or turned it on must see that after a reload (one read, only when the section is opened)
    const row = await rowOf(series, { fresh: true });
    return NextResponse.json({ row: view(row), html: row ? welcomeMail(row, { preview: true }).content : '', canEdit: canEditEvents(user), kitLive: kitLive() });
  } catch (e) { console.error('Student emails read failed', e.message); return fail('Couldn’t read the student emails just now.', 502); }
}

export async function POST(req) {
  const user = await currentUser();
  if (!canEditEvents(user)) return fail('Only Jacob, Irene and Floss can change programs', 403);
  const b = await req.json().catch(() => ({})), who = user.name || user.email, series = String(b.series || '').trim();
  if (!series) return fail('Which program?');
  try {
    if (b.action === 'setup') {
      const r = await setupStudentEmails(series, who);
      if (r.error) return fail(r.error, 404);
      refreshSite();
      return NextResponse.json({ ok: true, row: view(r.row), message: r.message || 'Everything is already set up.' });
    }
    if (b.action === 'save') {
      const r = await saveWelcome(series, b, who);
      return NextResponse.json({ ok: true, row: view(r.row), html: welcomeMail(r.row, { preview: true }).content, message: r.warning || (r.row.welcome_state === 'on' ? 'Saved. Kit has the new wording.' : 'Saved.') });
    }
    if (b.action === 'preview') {
      const row = await rowOf(series);
      if (!row) return fail('Set up this program’s student emails first.');
      return NextResponse.json({ html: welcomeMail({ ...row, welcome_subject: b.subject, welcome_preview: b.preview, welcome_body: b.body }, { preview: true }).content });
    }
    if (b.action === 'on') {
      const r = await turnOnWelcome(series, who);
      return NextResponse.json({ ok: true, row: view(r.row), message: 'The welcome email is on. Every student tagged from now on gets it within 15 minutes.' });
    }
    return fail('Unknown request');
  } catch (e) {
    if (e instanceof ConflictError || e?.name === 'ConflictError') return fail('Someone changed this a moment ago. Reload and try again.', 409);
    console.error('Student emails action failed', b.action, e.message);
    return fail(/^Sheets|^Google/.test(e.message) ? 'Could not save to the sheet. Try again shortly.' : e.message, 400);
  }
}
