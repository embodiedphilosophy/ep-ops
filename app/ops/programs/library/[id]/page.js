import { notFound } from 'next/navigation';
import { canEditSite } from '@/lib/ops/nav';
import { getOffering, listOfferings } from '@/lib/ops/offerings';
import { readTopicOrder } from '@/lib/ops/catalog';
import { circleChanges, onboardingChanges, FIELD_NAMES, inNewNames } from '@/lib/ops/library';
import { linkChoices } from '@/lib/ops/libraryprefill';
import Shell, { opsUser } from '../../../Shell';
import Form from './Form';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Course Library — Embodied Philosophy', robots: { index: false, follow: false } };

export default async function Prepare({ params }) {
  const user = await opsUser(canEditSite);
  const o = await getOffering((await params).id);
  if (!o) notFound();
  const choices = await linkChoices().catch(() => []);
  // the member Library's topics, offered while typing one (the saved order, then any topic an entry already uses)
  const topics = [...new Set([...(await readTopicOrder().catch(() => [])), ...(await listOfferings().catch(() => [])).map(x => x.library_topic).filter(Boolean)])];
  return (
    <Shell user={user} current="library" eyebrow={o.library === 'only' ? 'Member Library item' : 'Prepare listing'} title={o.title || 'Untitled'}
      head={<nav className="ops-crumb" aria-label="Breadcrumb"><a href="/ops/course-library">Course Library</a><span aria-hidden="true">/</span><span>{o.status === 'published' ? 'Published' : 'New from Circle'}</span></nav>}>
      <Form initial={(({ legacy, ...x }) => x)(inNewNames(o))} choices={choices} topics={topics}
        changed={{ circle: circleChanges(o).map(f => FIELD_NAMES[f] || f), onboarding: onboardingChanges(o).map(f => FIELD_NAMES[f] || f) }}
        kalighat={process.env.KALIGHAT_COVER_URL || ''} />
    </Shell>
  );
}
