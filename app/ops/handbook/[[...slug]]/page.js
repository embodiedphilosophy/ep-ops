import { notFound } from 'next/navigation';
import Shell, { opsUser } from '../../Shell';
import { Suspense } from 'react';
import { isStaff, canEditHandbook, isDirectorOrGM } from '@/lib/ops/nav';
import Health from '../../today/Health';
import { loadPages } from '@/lib/ops/handbook';
import { searchPages } from '@/lib/ops/handbookmath';
import { plainText, outline } from '@/lib/ops/mdlite';
import { todayET } from '@/lib/events';
import Md from '../Md';
import Editor from '../Editor';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Handbook — Embodied Philosophy', robots: { index: false, follow: false } };

const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' }); };

// /ops/handbook (the first page), /ops/handbook/<slug> (a page; #heading opens at a heading), ?q= (search), ?edit=1 (the editors), and new
export default async function Handbook({ params, searchParams }) {
  const user = await opsUser(isStaff);
  const [{ slug: parts = [] }, sp] = await Promise.all([params, searchParams]);
  const slug = parts[0] || '', q = String(sp?.q || '').trim().slice(0, 80), canEdit = canEditHandbook(user);
  const pages = await loadPages(user);
  if (parts.length > 1) notFound();
  if (slug === 'new' && !canEdit) notFound();
  const lead = isDirectorOrGM(user);
  if (slug === 'health' && !lead) notFound();
  const page = slug && slug !== 'new' && slug !== 'health' ? pages.find(p => p.slug === slug) : !slug && !q ? pages[0] : null;
  if (slug && slug !== 'new' && slug !== 'health' && !page) notFound();
  const results = q ? searchPages(pages, q, p => plainText(p.body_md)) : null;
  const editing = canEdit && (slug === 'new' || (page && sp?.edit));

  const list = (
    <nav className="hb-list" aria-label="Handbook pages">
      <form action="/ops/handbook" className="hb-search" role="search"><input name="q" defaultValue={q} placeholder="Search the Handbook" aria-label="Search the Handbook" /></form>
      <ol>{pages.map(p => <li key={p.slug}><a href={`/ops/handbook/${p.slug}`} aria-current={page?.slug === p.slug && !q ? 'page' : undefined}>{p.title}</a></li>)}
        {lead && <li><a href="/ops/handbook/health" aria-current={slug === 'health' && !q ? 'page' : undefined}>Health this week</a></li>}</ol>
      <a href="/ops/handbook/log" className="hb-more">Leave log</a>
      {canEdit && <a href="/ops/handbook/new" className="hb-more">+ New page</a>}
    </nav>);

  let body;
  if (slug === 'health' && lead && !q) body = <div><h1 className="hb-title">Health this week</h1><p>The same checks as on Today. Amber and red lines say where to go and what to do.</p><Suspense fallback={<p className="ops-meta">Checking…</p>}><Health full /></Suspense></div>;
  else if (editing) body = <Editor page={page || { order: 50 }} isNew={!page} />;
  else if (results) body = (
    <div><h2 className="hb-h">{results.length ? `${results.length} ${results.length === 1 ? 'page mentions' : 'pages mention'} “${q}”` : `Nothing in the Handbook mentions “${q}”`}</h2>
      {results.map(r => <a key={r.page.slug} className="hb-hit" href={`/ops/handbook/${r.page.slug}`}><b>{r.page.title}</b><span>{r.snippet}</span></a>)}</div>);
  else if (page) {
    const heads = outline(page.body_md);
    body = (
      <article>
        <h1 className="hb-title">{page.title}</h1>
        {heads.length > 3 && <details className="hb-toc"><summary>On this page</summary><ul>{heads.map(h => <li key={h.id} className={h.level === 3 ? 'hb-l3' : h.level === 2 ? 'hb-l2' : undefined}><a href={`#${h.id}`}>{h.text}</a></li>)}</ul></details>}
        <Md md={page.body_md} />
        <p className="hb-meta">{page.updated_by ? `Last updated by ${page.updated_by}${page.updated_at ? ` on ${when(page.updated_at)}` : ''}.` : 'Not edited since it was added.'}
          {canEdit && <> <a href={`/ops/handbook/${page.slug}?edit=1`}>Edit this page</a></>}</p>
      </article>);
  } else body = (
    <div className="ops-empty"><h2 className="hb-h">The Handbook is empty</h2>
      <p>{canEdit ? 'Add the first page, or ask for the handover pages to be loaded.' : 'Nothing has been written yet. Ask the interim lead.'}</p>
      {canEdit && <a className="chip primary" href="/ops/handbook/new">Add a page</a>}</div>);

  return (
    <Shell user={user} current="handbook" title="Handbook" desc="How the team works, who decides what, and what to do when something breaks.">
      <div className="hb">{list}<div className="hb-body">{body}</div></div>
    </Shell>);
}
