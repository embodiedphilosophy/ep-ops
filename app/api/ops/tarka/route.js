import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canTarka } from '@/lib/ops/nav';
import * as T from '@/lib/ops/tarka';
import { fetchWebBody } from '@/lib/ops/tarkaimport';
import { createDraft, copyHtml, connected, checkConnection } from '@/lib/ops/substack';
import { findPastMatches, pastMatches, decidePast } from '@/lib/ops/tarkamatch';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const deny = () => NextResponse.json({ error: 'Tarka is for directors and the Tarka team.' }, { status: 403 });

// GET ?view=archive|discover (with the filters), ?view=queue|substack|republished, ?id= (one piece with its body), ?view=counts
export async function GET(req) {
  const user = await currentUser();
  if (!canTarka(user)) return deny();
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  try {
    if (sp.id) {
      const d = await T.getPiece(sp.id, { body: true });
      if (!d) return NextResponse.json({ error: 'Not found' }, { status: 404 });
      const s = await T.getSettings();
      return NextResponse.json({ piece: { ...d, late: T.waitingTooLong(d), checklist: T.checklist(d), reuse_ok: T.reuseOk(d) }, email: d.source === 'web' ? T.permissionEmail(d, { from: user.name, audience: s.audience }) : null });
    }
    if (sp.view === 'archive') return NextResponse.json(await T.archiveView({ ...sp, status: sp.status, category: sp.category }));
    if (sp.view === 'discover') return NextResponse.json(await T.discoverView(sp));
    if (sp.view === 'queue') return NextResponse.json({ rows: await T.pipeline('queued'), connected: connected() });
    if (sp.view === 'substack') return NextResponse.json({ rows: await T.pipeline('insubstack'), sync: (await T.getSettings()).lastSync });
    if (sp.view === 'republished') return NextResponse.json({ rows: await T.pipeline('republished') });
    if (sp.view === 'counts') return NextResponse.json(await T.counts());
    if (sp.view === 'past') return NextResponse.json(await pastMatches());
    return NextResponse.json({ error: 'Unknown view' }, { status: 400 });
  } catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}

// POST { action, id, ... }
//   queue { editor, planned_date } · unqueue · notforreuse { reason } · restore · issue { issue }
//   shortlist · dismiss { reason, note } · ask { contact } · reply { reply: granted|declined|followed-up, note, proof } · add { url, title, author, publication, … }
//   prep { prep, body_html?, editor?, planned_date?, before } · push · copied · pasted { link } · back
//   past-find (look for archive articles already on Substack) · past-decide { postId, pieceId, yes }
//   setup { vision, sources, audience } (directors) · check (directors: is the Substack sign-in good?)
export async function POST(req) {
  const user = await currentUser();
  if (!canTarka(user)) return deny();
  const b = await req.json().catch(() => ({}));
  const who = user.name || user.email;
  try {
    switch (b.action) {
      case 'queue': {
        let d = await T.queue(b.id, who, b);
        let note = '';
        // an outside essay's text is fetched now, so the editor can prepare it
        if (d.source === 'web' && !(await T.getPiece(d.id, { body: true })).body_html) {
          try { await T.setBody(d.id, await fetchWebBody(d.url)); } catch (e) { note = e.message; }
        }
        return NextResponse.json({ piece: d, note });
      }
      case 'unqueue': return NextResponse.json({ piece: await T.unqueue(b.id, who) });
      case 'notforreuse': return NextResponse.json({ piece: await T.notForReuse(b.id, who, b.reason) });
      case 'restore': return NextResponse.json({ piece: await T.restore(b.id, who) });
      case 'issue': return NextResponse.json({ piece: await T.setTarkaIssue(b.id, who, b.issue) });
      case 'shortlist': return NextResponse.json({ piece: await T.shortlist(b.id, who) });
      case 'dismiss': return NextResponse.json({ piece: await T.dismiss(b.id, who, b.reason, b.note) });
      case 'ask': return NextResponse.json({ piece: await T.askPermission(b.id, who, b) });
      case 'reply': return NextResponse.json({ piece: await T.logReply(b.id, who, b) });
      case 'add': return NextResponse.json(await T.addWeb(b, who));
      case 'prep': return NextResponse.json({ piece: await T.savePrep(b.id, who, b) });
      case 'refetch': {
        const d = await T.getPiece(b.id);
        if (!d || d.source !== 'web' || d.status !== 'queued') throw new Error('Only a queued outside piece can be fetched again.');
        await T.setBody(d.id, await fetchWebBody(d.url));
        return NextResponse.json({ piece: await T.getPiece(d.id, { body: true }) });
      }
      case 'push': {
        const d = await T.getPiece(b.id, { body: true });
        if (!d || d.status !== 'queued') throw new Error('Only a queued piece can be sent to Substack.');
        const open = T.checklist(d).filter(c => !c.done);
        if (open.length) throw new Error(`Finish the checklist first: ${open.map(c => c.label.toLowerCase()).join(', ')}.`);
        const s = await T.getSettings();
        try {
          const draft = await createDraft(d.prep, d.body_html, { audience: s.audience });
          const piece = await T.markPushed(d.id, who, draft);
          return NextResponse.json({ piece, draft, note: draft.image_failures.length ? `${draft.image_failures.length} picture${draft.image_failures.length === 1 ? '' : 's'} couldn’t be uploaded: add ${draft.image_failures.length === 1 ? 'it' : 'them'} in Substack.` : '' });
        } catch (e) {
          await T.markPushFailed(d.id, who, e.message);
          return NextResponse.json({ error: e.message, failed: true }, { status: 502 });
        }
      }
      case 'copy': {
        const d = await T.getPiece(b.id, { body: true });
        if (!d || !['queued', 'insubstack'].includes(d.status)) throw new Error('Only a queued piece can be copied.');
        await T.markCopied(d.id, who);
        return NextResponse.json({ html: copyHtml(d.prep, d.body_html), title: d.prep.title, subtitle: d.prep.subtitle || '' });
      }
      case 'pasted': return NextResponse.json({ piece: await T.markInSubstack(b.id, who, b.link) });
      case 'back': return NextResponse.json({ piece: await T.backToQueue(b.id, who) });
      case 'past-find': {
        try { const r = await findPastMatches(); return NextResponse.json({ posts: r.posts, candidates: r.candidates }); }
        catch (e) { return NextResponse.json({ error: `Couldn’t read Tarka’s posts on Substack: ${e.message}` }, { status: 502 }); }
      }
      case 'past-decide': return NextResponse.json(await decidePast(b.postId, b.pieceId, !!b.yes, who));
      case 'setup':
        if (!user.director) return NextResponse.json({ error: 'Only directors change the Tarka setup.' }, { status: 403 });
        return NextResponse.json({ settings: await T.saveSetup(b, who) });
      case 'check': {
        const r = await checkConnection();
        await T.setSetting('connection', r);
        return NextResponse.json(r);
      }
      default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (e) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
