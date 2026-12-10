'use client';
import { useEffect, useState } from 'react';
import BuildPage from './BuildPage';
import ConnectPage from './ConnectPage';

// Programs → a program → Landing page (lib/ops/landing.js): every word, picture, price and link on the program's landing page,
// section by section in the order the page shows them, laid out for the page's own design (content.layout: the season layout
// of The Many Faces of Kālī, or Meditation Resolution's symposium). Opens filled in with what the page shows now; Save
// writes it to the "Site Landing Pages" tab and the website shows it on the next visit. A program without a page can start
// one (a draft, seen only through its preview link, until it is published). The session list on the page is this program's
// own Sessions (titles, teachers, descriptions), so it isn't repeated here.
const SEASON = {
  sections: {
  hero: ['The top of the page', [['eyebrow', 'Small line above the title'], ['title', 'Title'], ['subtitle', 'Opening sentence', 3], ['schedule', 'When (in bold)'],
    ['note', 'Small note under it'], ['cta_label', 'Main button (with the price)'], ['cta2_label', 'Second button'], ['cta2_href', 'Second button goes to', 0, '#sessions or a link'],
    ['image', 'Picture (link)', 0, 'https://…'], ['image_alt', 'Picture description (for screen readers)']]],
  intro: ['About the season', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['body', 'Text (a blank line starts a new paragraph)', 8]]],
  sessions: ['The sessions', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['intro', 'Introduction', 3]]],
  teachers: ['The teachers', [['eyebrow', 'Small line'], ['heading', 'Heading']]],
  included: ['What’s included', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['items', 'What’s included (one per line)', 4, '', 'lines'], ['body', 'Who it’s for', 5],
    ['image', 'Picture (link)', 0, 'https://…'], ['image_alt', 'Picture description']]],
  join: ['Joining and prices', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['note', 'Note under the prices', 2]]],
  faq: ['Questions', [['heading', 'Heading']]],
  closing: ['The end of the page', [['mantra', 'Mantra or line above'], ['heading', 'Heading'], ['text', 'Text', 2], ['cta_label', 'Button'], ['credits', 'Picture credits', 2]]],
  meta: ['Search and sharing', [['title', 'Page title (browser tab and Google)'], ['description', 'Description (Google and link previews)', 3], ['image', 'Picture for link previews (link)', 0, 'https://…']]],
},
  // The lists: section → [key, label, fields, an empty item]
  lists: {
  intro: ['gallery', 'Pictures under the text', [['src', 'Picture (link)', 0, 'https://…'], ['alt', 'Description']], { src: '', alt: '' }],
  teachers: ['list', 'Teachers', [['name', 'Name'], ['role', 'Role or title'], ['bio', 'Bio', 4]], { name: '', role: '', bio: '' }],
  join: ['plans', 'Ways to join', [['name', 'Name'], ['price', 'Price'], ['badge', 'Badge (e.g. Best value; highlights it)'], ['features', 'What it includes (one per line)', 4, '', 'lines'],
    ['cta_label', 'Button'], ['cta_url', 'Button goes to (blank: the main checkout)', 0, 'https://…']], { name: '', price: '', badge: '', features: [], cta_label: 'Join', cta_url: '' }],
  faq: ['items', 'Questions and answers', [['q', 'Question'], ['a', 'Answer', 3]], { q: '', a: '' }],
},
  order: ['hero', 'intro', 'sessions', 'teachers', 'included', 'join', 'faq', 'closing', 'meta'],
  checkoutIn: 'hero',
  note: 'The session list on the page is this program’s Sessions above: their titles, teachers and descriptions. Change them there.',
};
// Meditation Resolution's layout (ep-website app/lp/meditation-resolution): days that each pair a meditation and a lecture,
// the sūtras, pay-what-you-can tiers and where to go next. In text, *words* are italic and [words](link) is a link.
const SYMPOSIUM = {
  sections: {
    hero: ['The top of the page', [['label', 'Small label (gold)'], ['title', 'Title'], ['subtitle', 'Subtitle'], ['lede', 'Opening paragraph', 4],
      ['facts', 'Facts in boxes (one per line)', 3, '', 'lines'], ['cta_label', 'Main button'], ['cta2_label', 'Second button'], ['cta2_href', 'Second button goes to', 0, '#days or a link'],
      ['image', 'Picture (link)', 0, '/mr27/… or https://…'], ['image_alt', 'Picture description']]],
    intro: ['Why this year (the orange panel)', [['heading', 'Heading'], ['body', 'Text (a blank line starts a new paragraph)', 8], ['image', 'Picture (link)'], ['image_alt', 'Picture description']]],
    days: ['The days', [['label', 'Small label'], ['heading', 'Heading']]],
    limbs: ['The idea (the paper panel)', [['heading', 'Heading'], ['body', 'Text', 8], ['image', 'Picture (link)'], ['image_alt', 'Picture description']]],
    teachers: ['The teachers', [['label', 'Small label'], ['heading', 'Heading'], ['intro', 'Introduction', 3], ['image', 'Corner picture (link)']]],
    source: ['The source texts', [['label', 'Small label'], ['heading', 'Heading'], ['note', 'Note under them'], ['image', 'Picture (link)'], ['image_alt', 'Picture description']]],
    quote: ['The quotation', [['text', 'Quotation', 3], ['cite', 'Where it’s from']]],
    join: ['Pay what you can', [['label', 'Small label'], ['heading', 'Heading'], ['intro', 'Introduction', 3], ['cta_label', 'Button'], ['note', 'Note under the button', 2]]],
    next: ['After it ends', [['label', 'Small label'], ['heading', 'Heading']]],
    faq: ['Questions', [['heading', 'Heading']]],
    closing: ['The end of the page', [['sanskrit', 'Sanskrit line'], ['heading', 'Heading'], ['cta_label', 'Button']]],
    meta: ['Search and sharing', [['title', 'Page title (browser tab and Google)'], ['description', 'Description (Google and link previews)', 3], ['image', 'Picture for link previews (link)', 0, 'https://…']]],
  },
  lists: {
    // Each day's meditation and lecture titles, descriptions, teachers and times come from the program's sessions (the list above)
    days: ['list', 'Days', [['n', 'Number'], ['date', 'Date', 0, 'Fri Jan 1'], ['limb', 'Theme (in italics)'],
      ['sutra', 'Meditation: Sanskrit line'], ['ref', 'Meditation: reference'], ['tradition', 'Lecture: tradition'],
      ['image', 'Picture (link)'], ['color', 'Panel colour', 0, '#E790BB'], ['text', 'Text colour', 0, '', 'select', [['dark', 'Dark text'], ['light', 'Light text']]]],
      { n: '', date: '', limb: '', med_title: '', sutra: '', ref: '', med_text: '', tradition: '', lecture_title: '', lecture_text: '', lecture_time: '', image: '', color: '', text: 'dark' }],
    limbs: ['captions', 'Words under the picture', [['term', 'Word'], ['meaning', 'Meaning']], { term: '', meaning: '' }],
    teachers: ['list', 'Teachers', [['name', 'Name'], ['role', 'Role or title'], ['bio', 'Bio', 3], ['photo', 'Photo (link; blank uses the Teachers tab)', 0, 'https://…']], { name: '', role: '', bio: '', photo: '' }],
    source: ['list', 'Sūtras', [['ref', 'Reference', 0, '3.1'], ['sanskrit', 'Sanskrit'], ['english', 'Translation', 2]], { ref: '', sanskrit: '', english: '' }],
    join: ['tiers', 'Suggested amounts', [['name', 'Name'], ['price', 'Amount'], ['text', 'What it covers', 2], ['suggested', 'Show as the suggested amount', 0, '', 'bool']], { name: '', price: '', text: '', suggested: false }],
    next: ['list', 'Where to go next', [['title', 'Title'], ['text', 'Text', 2], ['href', 'Link', 0, '/meditation-pass']], { title: '', text: '', href: '' }],
    faq: ['items', 'Questions and answers', [['q', 'Question'], ['a', 'Answer', 3]], { q: '', a: '' }],
  },
  order: ['hero', 'intro', 'days', 'limbs', 'teachers', 'source', 'quote', 'join', 'next', 'faq', 'closing', 'meta'],
  checkoutIn: 'join',
  note: 'Each meditation’s and lecture’s title, description, teacher and time come from the program’s sessions: edit them there. In any text here, *words* are shown in italics and [words](link) becomes a link.',
};
// The Living Room Lectures page (ep-website app/living-room-lectures): one page for every lecture. Only its own words are here;
// the lectures it lists (titles, dates, teachers, descriptions, replays) are each lecture's own, edited in its card.
const LRL = {
  sections: {
    hero: ['The top of the page', [['eyebrow', 'Small line above the title'], ['title', 'Title'], ['lede', 'Opening sentence', 3], ['next_label', 'Before the next lecture’s name'],
      ['hint', 'Note under the sign-up', 2], ['signed_up', 'After signing up', 2], ['signed_up_zoom', 'After signing up (when Zoom sends each person a link)', 2]]],
    upcoming: ['The coming lectures', [['eyebrow', 'Small line'], ['heading', 'Heading']]],
    past: ['The replays', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text', 2], ['empty', 'When there are no replays yet', 2]]],
    meta: ['Search and sharing', [['title', 'Page title (browser tab and Google)'], ['description', 'Description (Google and link previews)', 3]]],
  },
  lists: {},
  order: ['hero', 'upcoming', 'past', 'meta'],
  note: 'This is the one page for every Living Room Lecture. Each lecture on it (title, date, teacher, description, replay) is that lecture’s own: edit it in its card. Saving here changes the page on its next visit.',
};
// The Wisdom School page (ep-website app/wisdom-school): one page for the school's lectures and workshops. Only its own words are
// here; the sessions, annual themes, pathways, faculty and plan cards come from their own tabs, and prices stay live.
const SCHOOL = {
  sections: {
    hero: ['The top of the page', [['eyebrow', 'Small line above the title'], ['title', 'Title'], ['lede', 'Opening sentence', 3], ['cta_label', 'Main button'], ['cta2_label', 'Second button (to the Meditation Pass)']]],
    rhythm: ['The live rhythm', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text', 2],
      ['mm_title', 'Meditations: name'], ['mm_cadence', 'Meditations: how often'], ['mm_empty', 'Meditations: when none are posted'], ['mm_cta', 'Meditations: link'],
      ['lecture_title', 'Lectures: name'], ['lecture_cadence', 'Lectures: how often'], ['lecture_empty', 'Lectures: when none are posted'],
      ['workshop_title', 'Workshops: name'], ['workshop_cadence', 'Workshops: how often'], ['workshop_empty', 'Workshops: when none are posted']]],
    pathways: ['Learning pathways', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text', 4], ['catalog_label', 'Catalog button'], ['ce_lead', 'CE note: bold start'], ['ce_text', 'CE note: the rest'], ['ce_link', 'CE note: link']]],
    tiers: ['Two ways to join', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text', 2], ['ws_items', 'Wisdom School includes (one per line)', 4, '', 'lines'], ['plus_items', 'Wisdom School Plus includes (one per line)', 5, '', 'lines'], ['note', 'Note under them']]],
    faculty: ['Faculty', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['core_label', 'Core faculty heading'], ['guest_label', 'Guest faculty heading'], ['more_link', 'Link to all teachers']]],
    pricing: ['Plans and pricing', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['note', 'Note above the plans'], ['note_link', 'Its link (to the Meditation Pass)']]],
    pass: ['Meditation Pass', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text', 3], ['cta_label', 'Main button'], ['cta2_label', 'Second button']]],
    deeper: ['Sādhana School', [['eyebrow', 'Small line'], ['heading', 'Heading'], ['text', 'Text (the next season’s start date is added after it)', 3], ['cta_label', 'Button']]],
    meta: ['Search and sharing', [['title', 'Page title (browser tab and Google)'], ['description', 'Description (Google and link previews)', 3]]],
  },
  lists: {},
  order: ['hero', 'rhythm', 'pathways', 'tiers', 'faculty', 'pricing', 'pass', 'deeper', 'meta'],
  note: 'This is the Wisdom School page, shared by its lectures and workshops. The sessions, annual themes, pathways, faculty and plan cards on it come from their own places: edit a lecture in its card. Prices stay up to date by themselves: write {wisdomYear}, {wisdomMonthly}, {wisdomPlusYear}, {wisdomPlusMonthly}, {meditationMonthly}, {meditationYearly} or {dropin} for a price, and {hours} for the library’s hours.',
};
const SCHEMAS = { season: SEASON, symposium: SYMPOSIUM, lrl: LRL, school: SCHOOL };
const asText = (v, kind) => kind === 'lines' ? (Array.isArray(v) ? v.join('\n') : String(v || '')) : String(v ?? '');
const fromText = (t, kind) => kind === 'lines' ? String(t).split('\n') : t;

function Field({ label, value, onChange, rows = 0, ph = '', kind, opts, disabled }) {
  if (kind === 'bool') return <label className="lp-f lp-check"><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} disabled={disabled} /> {label}</label>;
  if (kind === 'select') return <label className="lp-f">{label}<select value={value || opts[0][0]} onChange={e => onChange(e.target.value)} disabled={disabled}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const v = asText(value, kind), set = e => onChange(fromText(e.target.value, kind));
  return (
    <label className={`lp-f${rows ? ' wide' : ''}`}>{label}
      {rows ? <textarea rows={rows} value={v} placeholder={ph} onChange={set} disabled={disabled} /> : <input value={v} placeholder={ph} onChange={set} disabled={disabled} />}
      {/^(https?:\/\/\S+|\/\S+)\.(jpe?g|png|webp|gif)(\?|$)/i.test(v) && <img className="lp-thumb" src={/^\//.test(v) ? `https://www.embodiedphilosophy.com${v}` : v} alt="" />}
    </label>);
}

export default function LandingEditor({ series, slug: hint = '' }) {
  const [data, setData] = useState(null), [c, setC] = useState(null), [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const [loaded, setLoaded] = useState('');
  const [building, setBuilding] = useState(false), [linking, setLinking] = useState(false), [view, setView] = useState('doc'), [peek, setPeek] = useState(false);
  const load = async () => {
    setErr('');
    const res = await fetch(`/api/ops/landing?series=${encodeURIComponent(series)}${hint ? `&slug=${encodeURIComponent(hint)}` : ''}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setErr(j?.error || 'Couldn’t load the landing page.');
    setData(j);
    if (j.page?.content) { setC(j.page.content); setSlug(j.page.slug); setLoaded(JSON.stringify(j.page.content)); }
  };
  useEffect(() => { load(); }, [series]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err && !data) return <p className="hint">{err}</p>;
  if (!data) return <p className="hint">Loading…</p>;
  const page = data.page;
  if (page?.unreadable) return <p className="hint">This program has a landing page (<a href={page.url} target="_blank" rel="noopener">{page.url}</a>), but the website didn’t say what’s on it just now. Try again in a minute.</p>;
  const relinked = async (u, m) => { setLinking(false); await load(); setMsg(m); };
  if (page?.linked) return (
    <div className="lp-start">
      <p>This program’s landing page was made outside Ops: <a className="ol-link" href={page.url} target="_blank" rel="noopener">{page.url.replace(/^https?:\/\/(www\.)?/, '')} <span aria-hidden="true">↗</span></a>. Change it where it was made; here you can change the link or take it off.</p>
      {msg && <p className="hint" role="status">{msg}</p>}
      <ConnectPage series={series} current={page.url} onDone={relinked} />
    </div>);
  if (!c) return (
    <div className="lp-start">
      <p>This program has no landing page yet. Build one: choose what kind of page it is, the pricing and the pictures, and it’s drafted from the program for you to read, change, preview and publish. If the page was already made somewhere else, connect it by its link instead.</p>
      {msg && <p className="hint" role="status">{msg}</p>}
      <div className="lp-connect-do">
        <button type="button" className="chip primary" onClick={() => setBuilding(true)}>Build a landing page</button>
        <button type="button" className="chip" aria-expanded={linking} onClick={() => setLinking(o => !o)}>Connect an existing page</button>
      </div>
      {linking && <ConnectPage series={series} onDone={relinked} onCancel={() => setLinking(false)} />}
      {building && <BuildPage owner={series} claim={hint} onClose={() => setBuilding(false)} onDone={async j => { setBuilding(false); await load(); setMsg(j.message); }} />}
    </div>);

  const dirty = JSON.stringify(c) !== loaded;
  const schema = SCHEMAS[c.layout] || SEASON;
  const set = (sec, k) => v => setC(x => ({ ...x, [sec]: { ...(x[sec] || {}), [k]: v } }));
  const setItem = (sec, key, i, k) => v => setC(x => { const list = [...(x[sec]?.[key] || [])]; list[i] = { ...list[i], [k]: v }; return { ...x, [sec]: { ...x[sec], [key]: list } }; });
  const move = (sec, key, i, d) => setC(x => { const list = [...(x[sec]?.[key] || [])]; const j = i + d; if (j < 0 || j >= list.length) return x; [list[i], list[j]] = [list[j], list[i]]; return { ...x, [sec]: { ...x[sec], [key]: list } }; });
  const drop = (sec, key, i) => setC(x => ({ ...x, [sec]: { ...x[sec], [key]: (x[sec]?.[key] || []).filter((_, n) => n !== i) } }));
  const add = (sec, key, blank) => setC(x => ({ ...x, [sec]: { ...(x[sec] || {}), [key]: [...(x[sec]?.[key] || []), { ...blank }] } }));
  const post = async body => {
    const res = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ series, slug, ...(hint ? { claim: hint } : {}), ...body }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    return res?.ok ? j : { error: j?.error || 'Couldn’t reach the dashboard. Try again.' };
  };
  const save = async () => {
    setBusy(true); setMsg(''); setErr('');
    const j = await post({ action: 'save', content: c, before: page?.saved ? page.before : '' });
    setBusy(false);
    if (j.error) return setErr(j.error);
    await load(); setMsg(j.message);
  };
  const status = async action => {
    if (action === 'publish' && !confirm(`Publish ${page.url}? Anyone with the address can see it.`)) return;
    setBusy(true); setMsg(''); setErr('');
    const j = await post({ action });
    setBusy(false);
    if (j.error) return setErr(j.error);
    await load(); setMsg(j.message);
  };
  const live = page?.status === 'live';

  return (
    <div className={`lp-ed${view === 'doc' ? ' lp-doc' : ''}`}>
      <div className="lp-top">
        <nav className="ops-filters lp-view" aria-label="How to edit">
          <button type="button" aria-current={view === 'doc' ? 'page' : undefined} onClick={() => setView('doc')}>As a document</button>
          <button type="button" aria-current={view === 'form' ? 'page' : undefined} onClick={() => setView('form')}>As a form</button>
        </nav>
        {(page?.preview || page?.url) && <button type="button" className="chip small" aria-expanded={peek} onClick={() => setPeek(x => !x)}>{peek ? 'Hide the preview' : 'Preview'}</button>}
        <span className={`ops-status ${live ? 'ok' : 'soon'}`}>{live ? 'Live' : page?.saved ? 'Draft' : 'Not saved yet'}</span>
        <span className="sub">{page?.url ? page.url.replace(/^https?:\/\/(www\.)?/, '') : `embodiedphilosophy.com/lp/${slug}`}</span>
        {page?.url && live && <a href={page.url} target="_blank" rel="noopener">View the page →</a>}
        {page?.preview && !live && <a href={page.preview} target="_blank" rel="noopener">Preview the draft →</a>}
        {page?.saved && !page.folder && <button type="button" className="chip small" disabled={busy || dirty} onClick={() => status(live ? 'unpublish' : 'publish')}
          title={dirty ? 'Save first' : undefined}>{live ? 'Back to draft' : 'Publish'}</button>}
        {page?.updated_by && <span className="hint">Last saved by {page.updated_by}</span>}
      </div>
      {peek && <div className="lp-peek"><p className="hint">{dirty ? 'Showing the page as last saved: save to see your latest changes.' : live ? 'The live page.' : 'The draft, as only you can see it.'} <a href={live ? page.url : page.preview} target="_blank" rel="noopener">Open in a new tab ↗</a></p>
        <iframe key={page.before?.length} src={live ? page.url : page.preview} title="Preview of the landing page" /></div>}
      <p className="hint">{schema.note}</p>
      {schema.order.map(sec => {
        const [title, fields] = schema.sections[sec], list = schema.lists[sec];
        return (
          <fieldset key={sec} className="lp-sec">
            <legend>{title}</legend>
            <div className="lp-grid">
              {fields.map(([k, label, rows, ph, kind, opts]) => <Field key={k} label={label} rows={rows} ph={ph} kind={kind} opts={opts} value={c[sec]?.[k]} onChange={set(sec, k)} disabled={busy} />)}
              {sec === schema.checkoutIn && <Field label="Checkout (where the buttons go)" ph="https://…" value={c.checkout?.url} onChange={v => setC(x => ({ ...x, checkout: { ...(x.checkout || {}), url: v } }))} disabled={busy} />}
            </div>
            {list && (() => {
              const [key, lbl, lf, blank] = list, items = c[sec]?.[key] || [];
              return (
                <div className="lp-list" aria-label={lbl}>
                  <h4>{lbl}</h4>
                  {items.map((it, i) => (
                    <div key={i} className="lp-item">
                      <div className="lp-grid">{lf.map(([k, label, rows, ph, kind, opts]) => <Field key={k} label={label} rows={rows} ph={ph} kind={kind} opts={opts} value={it[k]} onChange={setItem(sec, key, i, k)} disabled={busy} />)}</div>
                      <div className="lp-item-bar">
                        <button type="button" className="chip small" onClick={() => move(sec, key, i, -1)} disabled={busy || i === 0} aria-label={`Move ${lbl} ${i + 1} up`}>↑</button>
                        <button type="button" className="chip small" onClick={() => move(sec, key, i, 1)} disabled={busy || i === items.length - 1} aria-label={`Move ${lbl} ${i + 1} down`}>↓</button>
                        <button type="button" className="chip small" onClick={() => drop(sec, key, i)} disabled={busy} aria-label={`Remove ${lbl} ${i + 1}`}>Remove</button>
                      </div>
                    </div>))}
                  <button type="button" className="chip small" onClick={() => add(sec, key, blank)} disabled={busy}>+ Add</button>
                </div>);
            })()}
          </fieldset>);
      })}
      <div className="bar pg-sticky">
        <button type="button" className="chip primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : dirty ? (page?.saved || page?.folder ? 'Save the landing page' : 'Save as a draft') : 'No changes'}</button>
        {dirty && loaded && <button type="button" className="chip" disabled={busy} onClick={() => setC(JSON.parse(loaded))}>Undo</button>}
        {(err || msg) && <span className="hint" role="status">{err || msg}</span>}
      </div>
    </div>);
}
