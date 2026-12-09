'use client';
import { useEffect, useState } from 'react';
import { TYPES } from '@/lib/ops/lptypes';

// "Build a landing page" (lib/ops/lpbuild.js): what kind of page, its address, the pricing, the pictures and any notes; Create
// drafts it from the program and saves it as a draft, which then opens to read, edit, preview and publish.
const blankTier = (name, price, text, suggested = false) => ({ name, price, text, suggested });
const PRICES = [['fixed', 'A set price'], ['plan', 'A price with a payment plan'], ['pwyc', 'Pay what you can'], ['free', 'Free']];

async function call(body) {
  const res = await fetch('/api/ops/landing', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return res?.ok ? j : { error: j?.error || 'Couldn’t reach the dashboard. Try again.' };
}
const asDataUrl = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(f); });

export default function BuildPage({ owner, claim = '', onClose, onDone }) {
  const [slug, setSlug] = useState(''), [type, setType] = useState('');
  const [price, setPrice] = useState({ kind: '', amount: '', plan_count: '3', plan_amount: '', checkout: '',
    tiers: [blankTier('Supporting', '$108', 'Covers your place and helps fund someone else’s.'), blankTier('Your place', '$54', 'Covers your own place.', true), blankTier('Whatever you can', 'Any', 'Including nothing.')] });
  const [pics, setPics] = useState([]), [describe, setDescribe] = useState(''), [notes, setNotes] = useState('');
  const [lib, setLib] = useState(null), [q, setQ] = useState('');
  const [busy, setBusy] = useState(''), [err, setErr] = useState('');
  useEffect(() => { fetch(`/api/ops/landing?series=${encodeURIComponent(owner)}`).then(r => r.json()).then(j => setSlug(s => s || j.start?.slug || '')).catch(() => {}); }, [owner]);
  const setP = k => e => setPrice(p => ({ ...p, [k]: e.target.value }));
  const setTier = (i, k) => e => setPrice(p => ({ ...p, tiers: p.tiers.map((t, n) => n === i ? { ...t, [k]: k === 'suggested' ? e.target.checked : e.target.value } : k === 'suggested' && e.target.checked ? { ...t, suggested: false } : t) }));
  const findLib = async () => { setLib('loading'); const j = await (await fetch(`/api/ops/landing?images=${encodeURIComponent(q)}`).catch(() => null))?.json().catch(() => ({})); setLib(j?.images || []); };
  const upload = async files => {
    setBusy('Adding pictures…'); setErr('');
    for (const f of [...files].slice(0, 8)) {
      if (!/^image\/(jpeg|png|webp)$/.test(f.type)) { setErr('Pictures as JPEG, PNG or WebP, please.'); continue; }
      const j = await call({ action: 'upload', slug, data: await asDataUrl(f) });
      if (j.error) setErr(j.error); else setPics(p => [...p, { url: j.url, name: f.name }]);
    }
    setBusy('');
  };
  const pick = im => setPics(p => p.some(x => x.url === im.url) ? p.filter(x => x.url !== im.url) : [...p, { url: im.url, name: im.name }]);
  const T = TYPES.find(t => t.key === type);
  const missing = !T ? 'Choose what kind of page it is.' : !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? 'Give it an address: lowercase letters, numbers and dashes.'
    : !price.kind ? 'Choose how it’s priced.' : (price.kind === 'fixed' || price.kind === 'plan') && !price.amount.replace(/[^0-9.]/g, '') ? 'Add the price.' : '';
  const create = async () => {
    setBusy('Drafting the page from the program… this takes about a minute.'); setErr('');
    const j = await call({ action: 'build', series: owner, slug, ...(claim ? { claim } : {}), type, notes,
      pricing: price,
      pictures: { urls: pics.map(p => p.url), describe } });
    setBusy('');
    if (j.error) return setErr(j.error);
    onDone(j);
  };

  return (
    <div className="pg-zoom-overlay" onClick={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <form className="pg-zoom-mail bp" role="dialog" aria-modal="true" aria-label="Build a landing page" onSubmit={e => { e.preventDefault(); if (!missing && !busy) create(); }}>
        <h2>Build a landing page</h2>
        <p className="hint">It’s drafted from what Programs knows about this program: its sessions, teachers, dates and times. You read it through and change anything before it goes live.</p>

        <fieldset className="bp-sec"><legend>What kind of page?</legend>
          <div className="bp-types">
            {TYPES.map(t => (
              <label key={t.key} className={`bp-type${type === t.key ? ' on' : ''}${t.soon ? ' soon' : ''}`}>
                <input type="radio" name="bp-type" value={t.key} checked={type === t.key} disabled={!!t.soon || !!busy} onChange={() => setType(t.key)} />
                <b>{t.label}</b><span>{t.sub}</span>{t.soon && <em>Coming next</em>}
              </label>))}
          </div>
        </fieldset>

        <fieldset className="bp-sec"><legend>Its address</legend>
          <label className="bp-addr">embodiedphilosophy.com/lp/<input value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} disabled={!!busy} aria-label="Page address" /></label>
        </fieldset>

        <fieldset className="bp-sec"><legend>Pricing</legend>
          <div className="bp-prices">{PRICES.map(([k, l]) => <label key={k} className={`chip small${price.kind === k ? ' on' : ''}`}><input type="radio" name="bp-price" checked={price.kind === k} onChange={() => setPrice(p => ({ ...p, kind: k }))} disabled={!!busy} />{l}</label>)}</div>
          {(price.kind === 'fixed' || price.kind === 'plan') && <label className="lp-f">Price<input value={price.amount} onChange={setP('amount')} placeholder="$497" disabled={!!busy} /></label>}
          {price.kind === 'plan' && <div className="bp-row"><label className="lp-f">Number of payments<input value={price.plan_count} onChange={setP('plan_count')} disabled={!!busy} /></label>
            <label className="lp-f">Each payment<input value={price.plan_amount} onChange={setP('plan_amount')} placeholder="$175" disabled={!!busy} /></label></div>}
          {price.kind === 'pwyc' && <div className="bp-tiers" aria-label="Suggested amounts">
            {price.tiers.map((t, i) => (
              <div key={i} className="bp-row">
                <input value={t.name} onChange={setTier(i, 'name')} aria-label={`Amount ${i + 1}: name`} placeholder="Name" disabled={!!busy} />
                <input value={t.price} onChange={setTier(i, 'price')} aria-label={`Amount ${i + 1}: amount`} placeholder="$27" className="bp-amt" disabled={!!busy} />
                <input value={t.text} onChange={setTier(i, 'text')} aria-label={`Amount ${i + 1}: what it covers`} placeholder="What it covers" disabled={!!busy} />
                <label className="bp-sugg"><input type="checkbox" checked={!!t.suggested} onChange={setTier(i, 'suggested')} disabled={!!busy} /> Suggested</label>
              </div>))}
            <button type="button" className="chip small" onClick={() => setPrice(p => ({ ...p, tiers: [...p.tiers, blankTier('', '', '')] }))} disabled={!!busy}>+ Add an amount</button>
          </div>}
          {price.kind && price.kind !== 'free' && <label className="lp-f">Checkout link (if you have it; you can add it later)<input value={price.checkout} onChange={setP('checkout')} placeholder="https://…" disabled={!!busy} /></label>}
        </fieldset>

        <fieldset className="bp-sec"><legend>Pictures</legend>
          {pics.length > 0 && <ul className="bp-pics">{pics.map(p => <li key={p.url}><img src={p.url} alt="" /><button type="button" onClick={() => setPics(x => x.filter(y => y.url !== p.url))} aria-label={`Take ${p.name} off`}>×</button></li>)}</ul>}
          <p className="hint">The first picture leads the page; the rest go further down.</p>
          <div className="bp-row">
            <label className="chip small bp-upload">Upload pictures<input type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e => upload(e.target.files)} disabled={!!busy || !slug} /></label>
            <input className="bp-q" value={q} onChange={e => setQ(e.target.value)} placeholder="Search the Image Library (e.g. Kālī, mountains)" aria-label="Search the Image Library" disabled={!!busy}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); findLib(); } }} />
            <button type="button" className="chip small" onClick={findLib} disabled={!!busy}>Search</button>
          </div>
          {lib === 'loading' ? <p className="hint">Looking…</p> : Array.isArray(lib) && (lib.length ? <ul className="bp-lib">{lib.map(im => (
            <li key={im.url}><button type="button" className={pics.some(p => p.url === im.url) ? 'on' : ''} onClick={() => pick(im)} title={im.name}><img src={im.url} alt={im.name} loading="lazy" /></button></li>))}</ul>
            : <p className="hint">Nothing in the Image Library matches that.</p>)}
          <label className="lp-f">Or describe what’s wanted<textarea rows={2} value={describe} onChange={e => setDescribe(e.target.value)} placeholder="e.g. Kalighat paintings of the goddess; warm ochre and red" disabled={!!busy} /></label>
        </fieldset>

        <fieldset className="bp-sec"><legend>Anything the copy should say or stress</legend>
          <textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Who it’s for, what makes it different, anything the program doesn’t say yet" aria-label="Notes for the copy" disabled={!!busy} />
        </fieldset>

        {(err || busy || missing) && <p className={`pg-zoom-msg${err ? ' err' : ''}`} role="status">{err || busy || missing}</p>}
        <div className="pg-zoom-row pg-zoom-end">
          <button type="button" onClick={onClose} disabled={!!busy}>Cancel</button>
          <button type="submit" className="go" disabled={!!missing || !!busy}>{busy ? 'Working…' : 'Create landing page'}</button>
        </div>
      </form>
    </div>);
}
