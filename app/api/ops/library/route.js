import { NextResponse } from 'next/server';
import { currentUser } from '@/lib/ops/auth';
import { canEditSite } from '@/lib/ops/nav';
import * as A from '@/lib/ops/libraryactions';
import { ensureEntry } from '@/lib/ops/programentry';
import { pushEntry, publishEntry } from '@/lib/ops/entrycircle';
import { publishEverywhere } from '@/lib/ops/publishall';
import { canEditEvents } from '@/lib/ops/nav';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// POST { action, id?, ... } from the Course Library desk (Jacob, Irene, Floss and directors).
//   entry_for { series, title, track, teachers, start }   a program's Course Library entry (made if it has none)
//   save { id, changes }        edit the listing details
//   skip / unskip { id }
//   link { id, onboarding_id }  link to a teacher onboarding submission ("" unlinks)
//   publish / update / unpublish { id }
//   publish_all / update_all { id }   the website card, the member Library and Circle in one go (each step reported)
//   seen { id }                 clear "Changed in Circle"
//   map { circle_id, title, access, requires, unlock_note }   the access map
//   add_url { url }             fallback when Circle lists no courses
//   library_add { title, library_topic, … }   an item only in the member Library
//   library_topics { topics }   the order of the Library's topics (get_topics reads it)
//   resort_look                 a suggested category, kind and topics for every entry (nothing changes)
//   resort_apply { rows }       save the checked suggestions; live cards are rewritten on the website
//   library_move { apply }      the old Library sheets onto the catalog (apply: false shows the plan)
//   push_circle { id }          build the entry's course or space in Circle (hidden), or keep its names in step
//   publish_circle { id }       its live sessions, lessons and spaces visible to members
export async function POST(req) {
  const user = await currentUser();
  if (!canEditSite(user)) return NextResponse.json({ error: 'Only Jacob, Irene, Floss and directors can change the Course Library' }, { status: 403 });
  const b = await req.json().catch(() => ({}));
  const who = user.name || user.email;
  try {
    switch (b.action) {
      case 'entry_for': return NextResponse.json(await ensureEntry(b, who));
      case 'save': return NextResponse.json(await A.save(b.id, b.changes, who));
      case 'skip': return NextResponse.json(await A.skip(b.id, who));
      case 'unskip': return NextResponse.json(await A.skip(b.id, who, true));
      case 'link': return NextResponse.json(await A.link(b.id, b.onboarding_id, who));
      case 'publish': return NextResponse.json(await A.publish(b.id, who));
      case 'update': return NextResponse.json(await A.publish(b.id, who, { update: true }));
      case 'publish_all': case 'update_all': return NextResponse.json(await publishEverywhere(b.id, who, { update: b.action === 'update_all', circle: canEditEvents(user) }));
      case 'unpublish': return NextResponse.json(await A.unpublish(b.id, who));
      case 'seen': return NextResponse.json(await A.markSeen(b.id, who));
      case 'map': return NextResponse.json(await A.setMap(b));
      case 'add_url': return NextResponse.json(await A.addByUrl(b.url, who));
      case 'library_add': return NextResponse.json(await A.addLibraryItem(b, who));
      case 'get_topics': return NextResponse.json(await A.getTopics());
      case 'library_topics': return NextResponse.json(await A.saveTopics(b.topics));
      case 'push_circle': case 'publish_circle':
        if (!canEditEvents(user)) return NextResponse.json({ error: 'Only Jacob, Irene and Floss can change Circle from here' }, { status: 403 });
        return NextResponse.json(b.action === 'push_circle' ? await pushEntry(b.id, who) : await publishEntry(b.id, who));
      case 'resort_look': return NextResponse.json(await A.resortPlan());
      case 'resort_apply': return NextResponse.json(await A.resortApply(b.rows, who));
      case 'library_move': return NextResponse.json(await A.moveOldLibrary({ apply: !!b.apply }, who));
      default: return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    }
  } catch (e) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
