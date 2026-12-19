import Shell, { opsUser } from '../Shell';
import { canAds } from '@/lib/ops/nav';
import { buildSheet, PLACEMENTS, SLOTS, CTA_WORDS } from '@/lib/ops/adsbuildsheet';
import '../ads/ads.css';
import './marketing.css';

export const dynamic = 'force-dynamic';

// Ad Campaigns › Build a campaign › Template (was its own "Build dashboard" menu entry until Dec 19 2026): every element a campaign needs, in EP's standard structure, filled from a real campaign in Meta
// (Meditation Resolution unless another is picked; ?c=template shows the empty template). Read only: building happens in "Build by hand".
const money = c => (c == null ? '—' : `$${(c / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`);
const day = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—');
const n = (have, want) => <span className={`mk-pill${have >= want ? ' ok' : ' risk'}`}>{have} of {want}</span>;
const Empty = ({ children }) => <span className="mk-slot-empty">{children}</span>;

function Slots({ items, want, label, hint, render = x => x }) {
  const rows = Array.from({ length: Math.max(want, items.length) }, (_, i) => items[i]);
  return (
    <ol className="mk-slots">{rows.map((x, i) => <li key={i}><span className="k">{label} {i + 1}</span>{x ? <span className="v">{render(x)}</span> : <Empty>{hint}</Empty>}</li>)}</ol>);
}

export default async function BuildView({ searchParams }) {
  const user = await opsUser(canAds);
  const sp = (await searchParams) || {};
  const r = await buildSheet(sp.c === 'template' ? 'template' : String(sp.c || '')).catch(e => ({ ok: false, error: String(e.message || e), choices: [] }));
  const s = r.sheet, f = s?.filled || { groups: 0, ads: 0, images: 0, bodies: 0, titles: 0, descriptions: 0, links: 0, ctas: 0 };
  const groups = s?.groups || [], ads = s?.ads || [], w = s?.words || { bodies: [], titles: [], descriptions: [], links: [], ctas: [] };
  const adRows = Array.from({ length: Math.max(SLOTS.ads, ads.length) }, (_, i) => ads[i]);

  return (
    <Shell user={user} current="campaigns" eyebrow="Ad Campaigns" title="Build dashboard"
      desc="Everything a campaign needs, in the shape EP builds them: 5 targeting groups, 5 ads each with a picture in 4 placements, and the same words on every ad. Filled from a real campaign in Meta; empty boxes are what a new one still needs.">
      <div className="mk">
        <form className="mk-row" action="/ops/campaigns" method="get">
          <input type="hidden" name="view" value="build" />
          <label className="mk-pick">Show <select name="c" defaultValue={r.pick || 'template'}>
            <option value="template">The empty template</option>
            {(r.choices || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          <button className="btn btn-ghost" type="submit">Show it</button>
          <span className="mk-links">{s?.campaign && <a className="btn btn-ghost" href={s.campaign.url} target="_blank" rel="noopener">Open in Meta ↗</a>}
            <a className="btn btn-primary" href="/ops/campaigns?view=campaigns">Build a new one</a></span>
        </form>
        {!r.ok && <p className="mk-alert">Couldn’t read Meta just now ({r.error}), so only the empty template shows.</p>}
        {user.director && s?.firstAdId && <p className="mk-note">For directors: <a href={`/api/ops/ads-build-sheet?ad=${s.firstAdId}`} target="_blank" rel="noopener">what Meta sends for the first ad</a> (its pictures, words and placement settings, as raw data).</p>}
        {r.partial && <p className="mk-alert">Meta answered only part of this campaign; some boxes may be empty when they aren’t.</p>}

        <section className="mk-tiles compact" aria-label="What’s filled in">
          {[['Targeting groups', f.groups, SLOTS.groups], ['Ads', f.ads, SLOTS.ads], ['Pictures', f.images, SLOTS.ads * PLACEMENTS.length], ['Primary texts', f.bodies, SLOTS.bodies], ['Headlines', f.titles, SLOTS.titles], ['Buttons (CTAs)', f.ctas, SLOTS.ctas]]
            .map(([l, have, want]) => <div key={l} className="mk-tile"><b className={`n${have < want ? ' risk' : ''}`}>{have}</b><span><b>{l}</b><small>of {want} in the template</small></span></div>)}
        </section>

        <section className="mk-build" aria-labelledby="b-camp">
          <h2 className="mk-h3" id="b-camp">1 · The campaign</h2>
          <dl className="mk-dl">
            <div><dt>Name</dt><dd>{s?.campaign?.name || <Empty>Program · what it’s for (e.g. “MR27 · Meditation Resolution”)</Empty>}</dd></div>
            <div><dt>Goal</dt><dd>{s?.campaign?.goal || <Empty>Sales, Leads or Visits</Empty>}</dd></div>
            <div><dt>Budget</dt><dd>{s?.campaign ? (s.campaign.daily_cents ? `${money(s.campaign.daily_cents)} a day (shared)` : s.campaign.lifetime_cents ? `${money(s.campaign.lifetime_cents)} in all` : 'On each targeting group') : <Empty>On each targeting group, so the morning rules can raise winners</Empty>}</dd></div>
            <div><dt>Dates</dt><dd>{s?.campaign ? `${day(s.campaign.starts)} to ${s.campaign.ends ? day(s.campaign.ends) : 'no end date'}` : <Empty>Start and end, from the plan</Empty>}</dd></div>
            <div><dt>Landing page</dt><dd>{w.links.length ? w.links.map(l => <a key={l} href={l} target="_blank" rel="noopener">{l}</a>) : <Empty>The page people land on (with the ad’s name in the link, added on build)</Empty>}</dd></div>
          </dl>
        </section>

        <section className="mk-build" aria-labelledby="b-who">
          <div className="mk-row"><h2 className="mk-h3" id="b-who">2 · Who sees it: targeting groups</h2>{n(f.groups, SLOTS.groups)}</div>
          <div className="mk-groups">{Array.from({ length: Math.max(SLOTS.groups, groups.length) }, (_, i) => groups[i]).map((g, i) => g ? (
            <div key={g.id} className="mk-group"><b>{g.name}</b>
              <span>Budget: {g.budget_cents ? `${money(g.budget_cents)}${g.lifetime ? ' in all' : ' a day'}` : 'from the campaign'}</span>
              <span>Places: {g.places} · ages {g.ages}{g.advantage ? ' · Advantage+ audience' : ''}</span>
              {g.audiences.length > 0 && <span>Audiences: {g.audiences.join(', ')}</span>}
              {g.interests.length > 0 && <span>Interests: {g.interests.join(', ')}</span>}
              {g.excluded.length > 0 && <span>Left out: {g.excluded.join(', ')}</span>}
            </div>) : <div key={`e${i}`} className="mk-group empty"><b>Targeting group {i + 1}</b><Empty>An audience (warm list, lookalike or interests), places, ages, members left out</Empty></div>)}</div>
        </section>

        <section className="mk-build" aria-labelledby="b-pics">
          <div className="mk-row"><h2 className="mk-h3" id="b-pics">3 · The ads: one picture in four placements each</h2>{n(f.images, SLOTS.ads * PLACEMENTS.length)}</div>
          {s?.shownGroup && <p className="mk-note">The same ads run in every targeting group; these are the ones in “{s.shownGroup}”.{f.notInMeta ? ` Where Ops couldn’t read a placement from Meta, it shows the copy kept in Ops (marked “Ops copy”).` : ''}</p>}
          <div className="mk-scroll"><table className="mk-pics">
            <thead><tr><th scope="col">Ad</th>{PLACEMENTS.map(p => <th key={p.ratio} scope="col">{p.name}<span className="sub">{p.ratio} · {p.size}</span></th>)}</tr></thead>
            <tbody>{adRows.map((a, i) => (
              <tr key={i}><th scope="row">{a ? a.name || `Ad ${i + 1}` : `Ad ${i + 1}`}{a?.video && <span className="sub">video</span>}</th>
                {PLACEMENTS.map(p => <td key={p.ratio}><span className="mk-frame" style={{ aspectRatio: p.ratio.replace(':', ' / ') }}>
                  {a?.images[p.ratio] ? <img src={a.images[p.ratio]} alt={`${a.name || `Ad ${i + 1}`}, ${p.name}`} loading="lazy" /> : <Empty>{p.ratio}</Empty>}
                  {a?.notInMeta?.[p.ratio] && <span className="mk-notmeta" title="Ops couldn’t read this placement from Meta, so this is the copy kept in Ops">Ops copy</span>}</span></td>)}
              </tr>))}</tbody></table></div>
        </section>

        <section className="mk-build mk-words" aria-label="The words">
          <div><div className="mk-row"><h2 className="mk-h3">4 · Primary text</h2>{n(f.bodies, SLOTS.bodies)}</div>
            <p className="mk-note">Above the picture. Meta shows about 125 characters before “See more”.{s && !s.sharedWords ? ' These ads don’t all carry the same words; every version is listed.' : ''}</p>
            <Slots items={w.bodies} want={SLOTS.bodies} label="Text" hint="A different way in: a question, a line from the teaching, the offer" render={x => <span className="mk-copy">{x}</span>} /></div>
          <div><div className="mk-row"><h2 className="mk-h3">5 · Headlines</h2>{n(f.titles, SLOTS.titles)}</div>
            <p className="mk-note">Under the picture, in bold. Keep to about 40 characters.</p>
            <Slots items={w.titles} want={SLOTS.titles} label="Headline" hint="Short: what it is and the price" /></div>
          <div><div className="mk-row"><h2 className="mk-h3">6 · Description</h2>{n(f.descriptions, SLOTS.descriptions)}</div>
            <p className="mk-note">Small text under the headline (often hidden on phones).</p>
            <Slots items={w.descriptions} want={SLOTS.descriptions} label="Description" hint="Dates, or what’s included" /></div>
          <div><div className="mk-row"><h2 className="mk-h3">7 · Buttons (CTAs)</h2>{n(f.ctas, SLOTS.ctas)}</div>
            <p className="mk-note">Meta tries each and shows the one that works.</p>
            <Slots items={w.ctas} want={SLOTS.ctas} label="Button" hint="Learn more, Sign up, Get offer, Subscribe, Shop now" render={x => CTA_WORDS[x] || x} /></div>
        </section>
        <p className="mk-note">Nothing here changes Meta. To make a new campaign in this shape, use <a href="/ops/campaigns?view=campaigns">Build a new one</a>; a launch can fill one in for you.</p>
      </div>
    </Shell>);
}
