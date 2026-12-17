'use client';
import { useEffect, useState } from 'react';

// Ad Campaigns › Live in Meta, "Add an ad set" under one campaign (lib/ops/adsnewset.js). Who (the library, Meta interests, or a saved audience), where and what ages, which ad set's ads to copy,
// a daily budget and a name. Asks before anything is made; only recorded while live changes are off.
const money = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const people = n => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : String(n || ''));
const KINDS = [['library', 'From your library'], ['interests', 'Search interests'], ['saved', 'Saved audiences']];

export default function NewAdSet({ campaign, onDone, onCancel }) {
  const [o, setO] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [kind, setKind] = useState('library'), [libId, setLibId] = useState(''), [savedId, setSavedId] = useState(''), [picked, setPicked] = useState([]);
  const [q, setQ] = useState(''), [found, setFound] = useState(null), [finding, setFinding] = useState(false);
  const [countries, setCountries] = useState([]), [ageMin, setAgeMin] = useState('25'), [ageMax, setAgeMax] = useState('65');
  const [source, setSource] = useState(''), [amount, setAmount] = useState(''), [name, setName] = useState(''), [start, setStart] = useState(true);
  useEffect(() => {
    fetch(`/api/ops/ads-live?new_for=${encodeURIComponent(campaign.id)}`).then(r => r.json().then(j => {
      if (!r.ok) return setErr(j.error || 'Couldn’t read the campaign from Meta just now.');
      setO(j); setSource(j.source || (j.blank ? 'none' : '')); setCountries(j.place.countries); setAgeMin(String(j.place.age_min)); setAgeMax(String(j.place.age_max));
      if (j.budget.start_cents) setAmount(String(j.budget.start_cents / 100));
      if (!j.library.length) setKind('interests');
    })).catch(() => setErr('Couldn’t read the campaign from Meta just now.'));
  }, [campaign.id]);
  const find = async e => {
    e.preventDefault(); if (q.trim().length < 2) return; setFinding(true); setErr('');
    const r = await fetch(`/api/ops/ads-live?interests=${encodeURIComponent(q.trim())}`).then(x => x.json().then(j => ({ ok: x.ok, ...j }))).catch(() => ({ ok: false, error: 'Meta didn’t answer. Try again.' }));
    setFinding(false); if (!r.ok) setErr(r.error); else setFound(r.interests);
  };
  const toggle = i => setPicked(p => (p.some(x => x.id === i.id) ? p.filter(x => x.id !== i.id) : p.length >= (o?.max_interests || 10) ? p : [...p, { id: i.id, name: i.name }]));

  if (err && !o) return <div className="live-new" role="group" aria-label={`Add an ad set to ${campaign.name}`}><p className="hint err" role="alert">{err}</p><button type="button" className="soc-btn small" onClick={onCancel}>Close</button></div>;
  if (!o) return <div className="live-new"><p className="ops-empty">Reading the campaign’s ad sets…</p></div>;
  const lib = o.library.find(a => a.id === libId), sv = o.saved.find(a => a.id === savedId);
  const audience = kind === 'library' ? (libId ? { kind, id: libId } : null) : kind === 'saved' ? (savedId ? { kind, id: savedId } : null) : picked.length ? { kind, items: picked } : null;
  const whoName = kind === 'library' ? lib?.name : kind === 'saved' ? sv?.name : picked.length ? `Interests · ${picked.map(i => i.name).join(', ')}` : '';
  const blank = source === 'none', src = blank ? { id: 'none', name: '', ads: 0 } : o.sources.find(s => s.id === source), copyable = o.sources.filter(s => s.ads > 0), canMake = copyable.length > 0 || o.blank;
  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!audience) return setErr('Pick who the ad set is for.');
    if (!countries.length) return setErr('Pick at least one country.');
    if (!src) return setErr('Pick an ad set to copy the ads from.');
    const willStart = start && !blank;
    const spend = o.budget.on_campaign ? 'It shares the campaign’s budget.' : `${money(Math.round(Number(amount) * 100))} a day.`;
    const q2 = `Add a new ad set to “${o.campaign.name}”?\n\nWho: ${whoName}, ages ${ageMin}–${ageMax}, in ${countries.map(c => o.countries[c]).join(', ')}.\n${blank ? 'Ads: none yet (add them with Build › New ad).' : `Ads: ${src.ads} copied from “${src.name}”.`}\nBudget: ${spend}\n${willStart ? 'It starts as soon as it is made (Meta reviews new ads first).' : 'It stays paused until you press Resume.'}`
      + (o.live ? '' : '\n\nLive changes are off: this will only be recorded, and nothing is made in Meta.');
    if (!confirm(q2)) return;
    setBusy(true);
    const r = await fetch('/api/ops/ads-live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add_adset', confirm: true, campaign: campaign.id, source, audience, countries, age_min: Number(ageMin), age_max: Number(ageMax), dollars: amount, name, start: start && !blank, seen: o.seen }) })
      .then(x => x.json().then(j => ({ ok: x.ok, ...j }))).catch(() => ({ ok: false, error: 'That didn’t work. Nothing was made. Try again in a moment.' }));
    setBusy(false);
    if (!r.ok) setErr(r.error || 'That didn’t work. Nothing was made.'); else onDone(r.message);
  };
  return (
    <form className="live-new" aria-label={`Add an ad set to ${campaign.name}`} onSubmit={submit}>
      <h3>Add an ad set to “{o.campaign.name}”</h3>
      <fieldset><legend>Who it’s for</legend>
        <div className="ads-seg" role="radiogroup" aria-label="Where the people come from">{KINDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        {kind === 'library' && (o.library.length ? <ul className="new-pick">{o.library.map(a => (
          <li key={a.id}><label><input type="radio" name="new-lib" checked={libId === a.id} onChange={() => setLibId(a.id)} /> <span><b>{a.name}</b> <span className={`ads-pill ${a.standing === 'Proven' ? 'good' : 'calm'}`}>{a.standing}</span>{a.best ? <span className="sub"> {a.best}</span> : null}{a.detail ? <span className="sub d">{a.detail}</span> : null}</span></label></li>))}</ul>
          : <p className="sub">The audience library has nothing to offer yet. Search Meta’s interests instead.</p>)}
        {kind === 'interests' && (<>
          <div className="live-find"><label className="sr-only" htmlFor="new-q">Search Meta’s interests</label>
            <input id="new-q" type="search" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') find(e); }} placeholder="Meditation, Tantra, Ram Dass…" autoComplete="off" />
            <button type="button" className="soc-btn small" disabled={finding} onClick={find}>{finding ? 'Searching…' : 'Search'}</button></div>
          {picked.length > 0 && <p className="new-chips" aria-label="Picked interests">{picked.map(i => <button key={i.id} type="button" className="ads-pill calm" onClick={() => toggle(i)} aria-label={`Remove ${i.name}`}>{i.name} ×</button>)}</p>}
          {found && (found.length ? <ul className="new-pick">{found.map(i => (
            <li key={i.id}><label><input type="checkbox" checked={picked.some(x => x.id === i.id)} onChange={() => toggle(i)} /> <span><b>{i.name}</b>{i.size ? <span className="sub"> about {people(i.size)} people</span> : null}</span></label></li>))}</ul>
            : <p className="sub">Meta has no interest called that. Try another word.</p>)}
          <p className="sub">People with any of the picked interests. New ones are added to the audience library as “Not tested”.</p></>)}
        {kind === 'saved' && (o.saved.length ? <ul className="new-pick">{o.saved.map(a => (
          <li key={a.id}><label><input type="radio" name="new-saved" checked={savedId === a.id} onChange={() => setSavedId(a.id)} /> <span><b>{a.name}</b>{a.size ? <span className="sub"> about {people(a.size)} people</span> : null}</span></label></li>))}</ul>
          : <p className="sub">There are no saved audiences in the Meta account.</p>)}
      </fieldset>
      <fieldset><legend>Where and what ages</legend>
        <div className="new-countries">{Object.entries(o.countries).map(([c, l]) => <label key={c}><input type="checkbox" checked={countries.includes(c)} onChange={e => setCountries(v => (e.target.checked ? [...v, c] : v.filter(x => x !== c)))} /> {l}</label>)}</div>
        <div className="new-ages"><label>From age <input type="number" min="18" max="65" value={ageMin} onChange={e => setAgeMin(e.target.value)} /></label><label>to <input type="number" min="18" max="65" value={ageMax} onChange={e => setAgeMax(e.target.value)} /></label></div>
      </fieldset>
      <fieldset><legend>The ads and the money</legend>
        {canMake ? <label className="new-row">Its ads <select value={source} onChange={e => setSource(e.target.value)}>
            {copyable.map(s => <option key={s.id} value={s.id}>Copy from {s.name} ({s.ads} ad{s.ads === 1 ? '' : 's'}{s.status === 'ACTIVE' ? '' : ', paused'})</option>)}
            {o.blank && <option value="none">None yet: I’ll add them with New ad</option>}</select></label>
          : <p className="hint err">None of this campaign’s ad sets has ads to copy, and Ops can’t set one up from scratch for this kind of campaign. Make one in Ads Manager first.</p>}
        <p className="sub">{blank ? 'It is set up from the campaign’s goal, with Meta choosing where it shows, and stays paused until its ads are added.' : 'The new ad set is set up like that one (the same goal and conversion) and runs the same pictures and words.'}</p>
        {o.budget.on_campaign ? <p className="sub">This campaign holds the budget, so the new ad set shares it.</p>
          : <label className="new-row">Daily budget, in dollars <input type="text" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} autoComplete="off" /> <span className="sub">up to {money(o.budget.ceiling_cents)}</span></label>}
        <label className="new-row">Name <input type="text" value={name} maxLength={120} onChange={e => setName(e.target.value)} placeholder={whoName ? `${whoName.slice(0, 60)} · added today` : 'Named after who it’s for'} /></label>
        <label className="new-start"><input type="checkbox" checked={start && !blank} disabled={blank} onChange={e => setStart(e.target.checked)} /> Start it as soon as it is made{blank ? ' (once it has ads)' : ''}</label>
      </fieldset>
      {err && <p className="hint err" role="alert">{err}</p>}
      {!o.live && <p className="sub">Live changes are off: this will be recorded only.</p>}
      <div className="new-acts"><button type="submit" className="soc-btn" disabled={busy || !canMake}>{busy ? 'Adding…' : 'Review and add'}</button><button type="button" className="soc-btn small" onClick={onCancel} disabled={busy}>Cancel</button></div>
    </form>);
}
