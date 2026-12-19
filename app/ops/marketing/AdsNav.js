// Ad Campaigns' own menu (Dec 18 2026, Jake: keep the check short and put everything else somewhere easy to find). A second column to the
// left of every Ad Campaigns page, its entries from VIEWS.campaigns in lib/ops/nav.js (each view's `group` is its heading). On a phone it
// becomes a row that scrolls sideways above the page. No state: the open page is the one lit.
import './marketing.css';

const GROUPS = ['Running', 'Planning', 'Learning', 'Settings'];

export default function AdsNav({ views, current }) {
  const href = v => (v.href ? v.href : v.hidden ? `/ops/campaigns?view=${v.key}` : '/ops/campaigns');
  const link = v => <a key={v.key} href={href(v)} aria-current={v.key === current ? 'page' : undefined}>{v.label}</a>;
  const menu = views.filter(v => !v.toggleOf);   // a view that is a toggle on another page (the Template on Build a campaign) has no entry of its own
  const top = menu.filter(v => !v.group);
  return (
    <nav className="mk-side" aria-label="Ad Campaigns">
      {top.map(link)}
      {GROUPS.map(g => { const mine = menu.filter(v => v.group === g); return mine.length > 0 && (
        <div key={g} className="grp"><span className="h">{g}</span>{mine.map(link)}</div>); })}
    </nav>
  );
}
