import { cloneElement } from 'react';

// Where each group lives (Dec 17 2026): Ideas to try is a view of Ad Campaigns; What works and Settings are its side panels
const HREF = { next: '/ops/campaigns?view=next', works: '/ops/campaigns?panel=works', settings: '/ops/campaigns?panel=rules' };

// Ad Campaigns › Ideas to try (Next steps), and its What works and Rules & automation side panels, each gather a few of the older Ads pages. The page for the part asked for (?part=) is shown as it
// always was, with a row of links to the group's other parts above it; only that one part loads, so the page stays quick.
// parts: [{ key, label, hint, load: () => import('./SomeView') }]; the first is the default.
export async function groupView(view, parts, props) {
  const sp = (await props.searchParams) || {}, want = Array.isArray(sp.part) ? sp.part[0] : sp.part;
  const part = parts.find(p => p.key === want) || parts[0];
  const el = await (await part.load()).default(props);
  const nav = (
    <nav className="ads-subnav" aria-label="In this tab" key="subnav">
      {parts.map(p => <a key={p.key} href={`${HREF[view] || HREF.next}${p === parts[0] ? '' : `&part=${p.key}`}`} aria-current={p === part ? 'page' : undefined}><b>{p.label}</b><span>{p.hint}</span></a>)}
    </nav>);
  return cloneElement(el, {}, nav, el.props.children);
}
