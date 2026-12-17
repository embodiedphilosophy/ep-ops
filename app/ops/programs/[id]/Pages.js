import { pageSections, buyFlow } from '@/lib/ops/pagesstep';
import { foundationOf, GENRES, RUNS, TYPES } from '@/lib/ops/foundation';

const word = (list, k) => (list.find(x => x[0] === k) || [])[1] || '';

// Step 6 · Pages, checkout and after-purchase (board PDPages): the Course Library card, the long landing page, and what happens on a purchase.
// Words are edited in the landing page and Course Library forms below; this shows how they come together.
export default function Pages({ title, entry, mods, page, tag, previewUrl, pageUrl, base }) {
  const f = foundationOf(entry || {}), c = page?.content || null, n = mods.length || f.modules || 0;
  const sections = pageSections(c, n);
  const price = [word(TYPES, f.ptype), f.price_note].filter(Boolean).join(' · ');
  const meta = [f.school, n ? `${n} module${n === 1 ? '' : 's'}` : '', word(RUNS, f.runs).toLowerCase()].filter(Boolean).join(' · ');
  const flow = buyFlow({ entry, price: f.price_note || word(TYPES, f.ptype), tag, welcome: 'Set up in Delivery & after' });
  const hero = c?.hero || {}, learn = f.learn.length ? f.learn : (c?.included?.items || []).map(x => (typeof x === 'string' ? x : x?.text || x?.title || '')).filter(Boolean);
  const cover = entry?.cover_override || entry?.cover_url || '';
  return (
    <>
      <div className="pp-row">
        <section className="pf-panel pp-card"><div className="pp-hd"><h2>Course Library card</h2><span>/courses</span></div>
          <div className="pp-lib"><div className="pp-cover" style={cover ? { backgroundImage: `url(${cover})` } : undefined} />
            <div><span className="pp-meta">{meta || word(GENRES, f.genre) || 'Not filled in yet'}</span><b>{f.title || title}</b>
              {f.short && <span className="pp-sm">{f.short}</span>}{price && <span className="pp-price">{price}</span>}</div></div>
          <span className="pp-note">Filled from Step 1.{f.ptype === 'pwyc' ? ' Change the price line there.' : ''}</span></section>
        <section className="pf-panel pp-lp"><div className="pp-hd"><h2>Long landing page</h2><span>{pageUrl ? `${pageUrl.replace(/^https?:\/\/(www\.)?[^/]+/, '')} · used by ads and emails` : 'No page yet'}</span></div>
          <div className="pp-lp-body">
            <div className="pp-secs"><b>Sections</b>{sections.map(s => <span key={s.label} className={`pp-sec${s.done ? ' done' : ''}`}>{s.done ? '✓' : '○'} {s.label}</span>)}</div>
            <div className="pp-prev">
              <div className="pp-hero"><span>{(hero.eyebrow || f.school || '').toUpperCase()}</span><b>{hero.title || f.title || title}</b>{(hero.subtitle || f.short) && <span>{hero.subtitle || f.short}</span>}
                {hero.cta_label && <span className="pp-cta">{hero.cta_label}</span>}</div>
              <div className="pp-prev-b">{learn.length > 0 && <><b>What you’ll learn</b>{learn.slice(0, 3).map(l => <span key={l}>· {l}</span>)}</>}
                {mods.length > 0 && <><b className="pp-gap">The {mods.length === 1 ? 'module' : `${mods.length} modules`}</b>{mods.slice(0, 2).map(m => <span key={m.id}>{m.n} {m.title || `Module ${m.n}`}</span>)}{mods.length > 2 && <span className="pp-mute">3–{mods.length} …</span>}</>}
                {!learn.length && !mods.length && <span className="pp-mute">The page fills in as the earlier steps do.</span>}</div></div></div>
          <div className="pp-chips"><span className={`pp-chip${c?.meta?.image ? ' done' : ''}`}>Page title and share image for links</span>
            <span className="pp-chip">Meta Pixel and tracking on</span>{previewUrl ? <a className="pp-chip" href={previewUrl} target="_blank" rel="noreferrer">Mobile check ↗</a> : <span className="pp-chip">Mobile check</span>}</div></section>
      </div>
      <section className="pf-panel pp-buy"><h2>What happens when someone buys</h2>
        <div className="pp-flow">{flow.map(x => (<div key={x.title} className="pp-step"><div className={`pp-node${x.done ? ' done' : ''}${x.soon ? ' soon' : ''}`}><b>{x.title}</b><span>{x.text}</span></div><i /></div>))}</div>
        <span className="pp-note">Free programs swap checkout for a sign-up form and add a short sequence leading to a paid offer. Retreats swap it for deposit and payment-plan options.</span></section>
      <p className="pp-edit">The words, pictures and links are edited below. <a href={`${base}?step=2`}>Curriculum</a> holds the modules.</p>
    </>);
}
