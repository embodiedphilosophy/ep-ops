'use client';
import { useEffect, useState } from 'react';

// Programs → a program → Landing page (lib/ops/landing.js): every word, picture, price and link on the program's season-style
// landing page, section by section in the order the page shows them. Opens filled in with what the page shows now; Save
// writes it to the "Site Landing Pages" tab and the website shows it on the next visit. A program without a page can start
// one (a draft, seen only through its preview link, until it is published). The session list on the page is this program's
// own Sessions (titles, teachers, descriptions), so it isn't repeated here.
const S = {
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
};
// The lists: section → [key, label, fields, an empty item]
const LISTS = {
  intro: ['gallery', 'Pictures under the text', [['src', 'Picture (link)', 0, 'https://…'], ['alt', 'Description']], { src: '', alt: '' }],
  teachers: ['list', 'Teachers', [['name', 'Name'], ['role', 'Role or title'], ['bio', 'Bio', 4]], { name: '', role: '', bio: '' }],
  join: ['plans', 'Ways to join', [['name', 'Name'], ['price', 'Price'], ['badge', 'Badge (e.g. Best value; highlights it)'], ['features', 'What it includes (one per line)', 4, '', 'lines'],
    ['cta_label', 'Button'], ['cta_url', 'Button goes to (blank: the main checkout)', 0, 'https://…']], { name: '', price: '', badge: '', features: [], cta_label: 'Join', cta_url: '' }],
  faq: ['items', 'Questions and answers', [['q', 'Question'], ['a', 'Answer', 3]], { q: '', a: '' }],
};
const ORDER = ['hero', 'intro', 'sessions', 'teachers', 'included', 'join', 'faq', 'closing', 'meta'];
const asText = (v, kind) => kind === 'lines' ? (Array.isArray(v) ? v.join('\n') : String(v || '')) : String(v ?? '');
const fromText = (t, kind) => kind === 'lines' ? String(t).split('\n') : t;

function Field({ label, value, onChange, rows = 0, ph = '', kind, disabled }) {
  const v = asText(value, kind), set = e => onChange(fromText(e.target.value, kind));
  return (
    <label className={`lp-f${rows ? ' wide' : ''}`}>{label}
      {rows ? <textarea rows={rows} value={v} placeholder={ph} onChange={set} disabled={disabled} /> : <input value={v} placeholder={ph} onChange={set} disabled={disabled} />}
      {/^https?:\/\/\S+\.(jpe?g|png|webp|gif)(\?|$)/i.test(v) && <img className="lp-thumb" src={v} alt="" />}
    </label>);
}

export default function LandingEditor({ series }) {
  const [data, setData] = useState(null), [c, setC] = useState(null), [slug, setSlug] = useState('');
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const [loaded, setLoaded] = useState('');
  const load = async () => {
    setErr('');
    const res = await fetch(`/api/ops/landing?series=${encodeURIComponent(series)}`).catch(() => null);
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
  if (!c) return (
    <div className="lp-start">
      <p>This program has no landing page yet. Start one with the same layout as The Many Faces of Kālī: it begins filled in with the program’s name, dates and teachers, as a draft only you can see until you publish it.</p>
      <label className="lp-f">Its address: embodiedphilosophy.com/lp/<input value={slug || data.start?.slug || ''} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} /></label>
      <button type="button" className="chip primary" onClick={() => { setC(data.start.content); setSlug(slug || data.start.slug); setLoaded(''); }}>Start a landing page</button>
    </div>);

  const dirty = JSON.stringify(c) !== loaded;
  const set = (sec, k) => v => setC(x => ({ ...x, [sec]: { ...(x[sec] || {}), [k]: v } }));
  const setItem = (sec, key, i, k) => v => setC(x => { const list = [...(x[sec]?.[key] || [])]; list[i] = { ...list[i], [k]: v }; return { ...x, [sec]: { ...x[sec], [key]: list } }; });
  const move = (sec, key, i, d) => setC(x => { const list = [...(x[sec]?.[key] || [])]; const j = i + d; if (j < 0 || j >= list.length) return x; [list[i], list[j]] = [list[j], list[i]]; return { ...x, [sec]: { ...x[sec], [key]: list } }; });
  const drop = (sec, key, i) => setC(x => ({ ...x, [sec]: { ...x[sec], [key]: (x[sec]?.[key] || []).filter((_, n) => n !== i) } }));
  const add = (sec, key, blank) => setC(x => ({ ...x, [sec]: { ...(x[sec] || {}), [key]: [...(x[sec]?.[key] || []), { ...blank }] } }));
  const post = async body => {
    const res = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ series, slug, ...body }) }).catch(() => null);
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
    <div className="lp-ed">
      <div className="lp-top">
        <span className={`ops-status ${live ? 'ok' : 'soon'}`}>{live ? 'Live' : page?.saved ? 'Draft' : 'Not saved yet'}</span>
        <span className="sub">embodiedphilosophy.com/lp/{slug}</span>
        {page?.url && live && <a href={page.url} target="_blank" rel="noopener">View the page →</a>}
        {page?.preview && !live && <a href={page.preview} target="_blank" rel="noopener">Preview the draft →</a>}
        {page?.saved && !page.folder && <button type="button" className="chip small" disabled={busy || dirty} onClick={() => status(live ? 'unpublish' : 'publish')}
          title={dirty ? 'Save first' : undefined}>{live ? 'Back to draft' : 'Publish'}</button>}
        {page?.updated_by && <span className="hint">Last saved by {page.updated_by}</span>}
      </div>
      <p className="hint">The session list on the page is this program’s Sessions above: their titles, teachers and descriptions. Change them there.</p>
      {ORDER.map(sec => {
        const [title, fields] = S[sec], list = LISTS[sec];
        return (
          <fieldset key={sec} className="lp-sec">
            <legend>{title}</legend>
            <div className="lp-grid">
              {fields.map(([k, label, rows, ph, kind]) => <Field key={k} label={label} rows={rows} ph={ph} kind={kind} value={c[sec]?.[k]} onChange={set(sec, k)} disabled={busy} />)}
              {sec === 'hero' && <Field label="Checkout (where the buttons go)" ph="https://…" value={c.checkout?.url} onChange={v => setC(x => ({ ...x, checkout: { ...(x.checkout || {}), url: v } }))} disabled={busy} />}
            </div>
            {list && (() => {
              const [key, lbl, lf, blank] = list, items = c[sec]?.[key] || [];
              return (
                <div className="lp-list" aria-label={lbl}>
                  <h4>{lbl}</h4>
                  {items.map((it, i) => (
                    <div key={i} className="lp-item">
                      <div className="lp-grid">{lf.map(([k, label, rows, ph, kind]) => <Field key={k} label={label} rows={rows} ph={ph} kind={kind} value={it[k]} onChange={setItem(sec, key, i, k)} disabled={busy} />)}</div>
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
