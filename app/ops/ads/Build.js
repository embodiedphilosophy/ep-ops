'use client';
import { useEffect, useState } from 'react';
import NewAdSet from './NewAdSet';

// Ads › Build: make something new by hand (lib/ops/adsbuild.js). New campaign (paused and empty), New ad set (any campaign made outside Ops), New ad (a picture, the words, the link,
// and which ad sets it goes into). The launch drafts stay below (Campaigns.js). Everything asks first and is only recorded while live changes are off.
const money = c => '$' + ((c || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: (c || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const post = body => fetch('/api/ops/ads-build', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, confirm: true }) })
  .then(x => x.json().then(j => ({ ok: x.ok, ...j }))).catch(() => ({ ok: false, error: 'That didn’t work, and nothing was made. Try again in a moment.' }));
const DOORS = [['campaign', 'New campaign', 'A name, what it is for and its budget. It is made paused and empty.'], ['adset', 'New ad set', 'Who sees it, where, and its budget, in any campaign.'], ['ad', 'New ad', 'A picture, the words and the link, into one or more ad sets.']];

export default function Build() {
  const [d, setD] = useState(null), [err, setErr] = useState(''), [msg, setMsg] = useState(''), [door, setDoor] = useState(''), [camp, setCamp] = useState('');
  const load = () => fetch('/api/ops/ads-build').then(r => r.json().then(j => (r.ok ? setD(j) : setErr(j.error || 'Couldn’t read the campaigns.')))).catch(() => setErr('Couldn’t read the campaigns.'));
  useEffect(() => { load(); }, []);
  const done = async (m, next) => { setErr(''); setMsg(m); setDoor(next?.door || ''); if (next?.campaign) setCamp(next.campaign); await load(); };
  const open = k => { setMsg(''); setErr(''); setDoor(door === k ? '' : k); };
  const c = d?.campaigns.find(x => x.id === camp);
  return (
    <section className="ads-panel ads-build" aria-label="Make something new">
      <div className="ph"><h2>Make something new</h2><span className="sub">In the Meta account, by hand. A launch can still fill in a whole campaign for you (below).</span></div>
      <div className="build-doors">{DOORS.map(([k, l, t]) => (
        <button key={k} type="button" className={`build-door${door === k ? ' on' : ''}`} aria-expanded={door === k} onClick={() => open(k)}><b>{l}</b><span>{t}</span></button>))}</div>
      {msg && <p className="hint" role="status">{msg}</p>}
      {err && <p className="hint err" role="alert">{err}</p>}
      {door && !d && <p className="ops-empty">Reading the campaigns…</p>}
      {door === 'campaign' && d && <NewCampaign d={d} onDone={done} onCancel={() => setDoor('')} />}
      {(door === 'adset' || door === 'ad') && d && (
        <div className="build-pick"><label className="new-row">Campaign <select value={camp} onChange={e => setCamp(e.target.value)}>
          <option value="">Pick a campaign…</option>
          {d.campaigns.map(x => <option key={x.id} value={x.id}>{x.name} ({x.status_word}{x.adsets.length ? `, ${x.adsets.length} ad set${x.adsets.length === 1 ? '' : 's'}` : ', no ad sets yet'})</option>)}</select></label>
          {!d.campaigns.length && <p className="sub">No campaign made outside Ops can take something new. Start with New campaign.</p>}
          <p className="sub">Campaigns built from a launch are changed on their own page instead.</p></div>)}
      {door === 'adset' && c && <NewAdSet key={c.id} campaign={c} onCancel={() => setDoor('')} onDone={m => done(m, c.adsets.length ? null : { door: 'ad', campaign: c.id })} />}
      {door === 'ad' && c && (c.adsets.length ? <NewAd key={c.id} d={d} c={c} onDone={done} onCancel={() => setDoor('')} />
        : <p className="hint">“{c.name}” has no ad sets yet. <button type="button" className="soc-btn small" onClick={() => setDoor('adset')}>Add its first ad set</button></p>)}
    </section>);
}

function NewCampaign({ d, onDone, onCancel }) {
  const [f, setF] = useState({ name: '', goal: 'sales', budget_on: 'adsets', dollars: '', end_date: '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }));
  const submit = async e => {
    e.preventDefault(); setErr('');
    if (f.name.trim().length < 3) return setErr('Give the campaign a name (at least 3 letters).');
    const spend = f.budget_on === 'campaign' ? `It shares ${money(Math.round(Number(f.dollars) * 100))} a day across its ad sets.` : 'Each ad set gets its own budget.';
    if (!confirm(`Make a new campaign, “${f.name.trim()}”, for ${f.goal}?\n\n${spend}\n${f.end_date ? `It ends on ${f.end_date}.` : 'It has no end date.'}\nIt is made paused and empty: its ad sets and ads come next.${d.live ? '' : '\n\nLive changes are off: this will only be recorded, and nothing is made in Meta.'}`)) return;
    setBusy(true); const r = await post({ action: 'campaign', ...f }); setBusy(false);
    if (!r.ok) setErr(r.error); else onDone(r.message, r.campaign_id ? { door: 'adset', campaign: r.campaign_id } : null);
  };
  return (
    <form className="live-new" aria-label="New campaign" onSubmit={submit}>
      <h3>New campaign</h3>
      <label className="new-row">Name <input type="text" value={f.name} maxLength={120} onChange={set('name')} placeholder="Kali: winter enrollment" /></label>
      <fieldset><legend>What it is for</legend><div className="new-countries">{Object.entries(d.goals).map(([k, l]) => <label key={k}><input type="radio" name="nc-goal" value={k} checked={f.goal === k} onChange={set('goal')} /> {l}</label>)}</div></fieldset>
      <fieldset><legend>Where the budget sits</legend><div className="new-countries">
        <label><input type="radio" name="nc-budget" value="adsets" checked={f.budget_on === 'adsets'} onChange={set('budget_on')} /> On each ad set (Ops’ rules can raise the winners)</label>
        <label><input type="radio" name="nc-budget" value="campaign" checked={f.budget_on === 'campaign'} onChange={set('budget_on')} /> One budget the campaign shares (Meta moves it between ad sets)</label></div>
        {f.budget_on === 'campaign' && <label className="new-row">Daily budget, in dollars <input type="text" inputMode="decimal" value={f.dollars} onChange={set('dollars')} autoComplete="off" /> <span className="sub">up to {money(d.campaign_ceiling_cents)}</span></label>}</fieldset>
      <label className="new-row">Ends on (optional) <input type="date" value={f.end_date} onChange={set('end_date')} /></label>
      {err && <p className="hint err" role="alert">{err}</p>}
      <div className="new-acts"><button type="submit" className="soc-btn" disabled={busy}>{busy ? 'Making…' : 'Review and make'}</button><button type="button" className="soc-btn small" onClick={onCancel} disabled={busy}>Cancel</button></div>
    </form>);
}

// A picture from the person's computer, made smaller in the browser first (the longer side at most 2400), so it travels fast and fits in one request
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('Use a JPEG, PNG or WebP picture.');
  if (file.size > 30e6) throw new Error('That picture is over 30 MB. Use a smaller one.');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(bmp, 0, 0, w, h);
  return { url: cv.toDataURL('image/jpeg', 0.9), w: bmp.width, h: bmp.height };
}
const RATIOS = [['9:16', 'Stories and reels'], ['4:5', 'Feed'], ['1:1', 'Square'], ['1.91:1', 'Landscape']];
const POS = { attention: 'center', centre: 'center', top: 'top', bottom: 'bottom', left: 'left', right: 'right' };

function NewAd({ d, c, onDone, onCancel }) {
  const [f, setF] = useState({ name: '', headline: '', text: '', description: '', link: '', cta: 'LEARN_MORE', focus: 'attention' }), [sets, setSets] = useState(c.adsets.length === 1 ? [c.adsets[0].id] : []);
  const [pic, setPic] = useState(null), [kind, setKind] = useState('upload'), [lib, setLib] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = k => e => setF(v => ({ ...v, [k]: e.target.value }));
  useEffect(() => { if (kind === 'library' && !lib) fetch('/api/ops/ads-build?pictures=1').then(r => r.json()).then(j => setLib(j.pictures || [])).catch(() => setLib([])); }, [kind, lib]);
  const choose = async e => { const file = e.target.files?.[0]; if (!file) return; setErr(''); try { const s = await shrink(file); if (Math.min(s.w, s.h) < 600) setErr(`That picture is ${s.w} × ${s.h}; it needs to be at least 600 on its shorter side.`); setPic({ kind: 'upload', ...s, name: file.name }); } catch (x) { setErr(x.message); } };
  const n = (s, lim) => <span className={`count${s.length > lim ? ' over' : ''}`}>{s.length}/{lim}</span>;
  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!sets.length) return setErr('Pick at least one ad set for the ad to go into.');
    if (!pic) return setErr('Add a picture: upload one, or pick one from the Image Library.');
    if (!f.headline.trim() || !f.text.trim()) return setErr('Write the headline and the main text.');
    if (!/^https:\/\/\S+$/.test(f.link.trim())) return setErr('The link has to be a full web address, starting https://');
    const where = sets.map(id => `“${c.adsets.find(s => s.id === id).name}”`).join(', ');
    if (!confirm(`Add a new ad to “${c.name}”?\n\nInto: ${where}\nHeadline: ${f.headline.trim()}\nLink: ${f.link.trim()} (with the tracking tags added)\nButton: ${d.ctas[f.cta]}\n\nIt runs whenever its ad set runs, after Meta’s review.${d.live ? '' : '\n\nLive changes are off: this will only be recorded, and nothing is made in Meta.'}`)) return;
    setBusy(true);
    const picture = pic.kind === 'upload' ? { kind: 'upload', base64: pic.url } : { kind: 'library', drive_id: pic.drive_id };
    const r = await post({ action: 'ad', campaign: c.id, adsets: sets, picture, ...f });
    setBusy(false);
    if (!r.ok) setErr(r.error); else onDone(r.message + (r.warn?.length ? ` Note: ${r.warn.join('; ')}.` : ''));
  };
  const preview = pic?.kind === 'upload' ? pic.url : pic?.kind === 'library' ? `https://lh3.googleusercontent.com/d/${pic.drive_id}=w600` : '';
  return (
    <form className="live-new" aria-label={`New ad in ${c.name}`} onSubmit={submit}>
      <h3>New ad in “{c.name}”</h3>
      <fieldset><legend>Which ad sets it goes into</legend><div className="new-countries">{c.adsets.map(s => (
        <label key={s.id}><input type="checkbox" checked={sets.includes(s.id)} onChange={e => setSets(v => (e.target.checked ? [...v, s.id] : v.filter(x => x !== s.id)))} /> {s.name} <span className="sub">({s.status_word})</span></label>))}</div></fieldset>
      <fieldset><legend>The picture</legend>
        <div className="ads-seg" role="radiogroup" aria-label="Where the picture comes from">{[['upload', 'Upload one'], ['library', 'From the Image Library']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={kind === k} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>)}</div>
        {kind === 'upload' && <label className="new-row">Picture <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choose} /></label>}
        {kind === 'library' && (!lib ? <p className="sub">Reading the Image Library…</p> : !lib.length ? <p className="sub">The Image Library has no pictures to offer here. Upload one instead.</p>
          : <ul className="build-lib">{lib.map(p => (<li key={p.id}><button type="button" aria-pressed={pic?.drive_id === p.drive_id} onClick={() => setPic({ kind: 'library', drive_id: p.drive_id, name: p.name })} title={p.name}>
              <img src={`https://lh3.googleusercontent.com/d/${p.drive_id}=w200`} alt={p.name} loading="lazy" /></button></li>))}</ul>)}
        {pic && (<><p className="sub">Ops cuts it to Meta’s four sizes. {pic.kind === 'upload' ? `${pic.name}, ${pic.w} × ${pic.h}.` : pic.name}</p>
          <div className="build-crops" aria-label="How it will be cut">{RATIOS.map(([r, l]) => <figure key={r}><div className={`crop r${r.replace(/[:.]/g, '')}`}><img src={preview} alt="" style={{ objectPosition: POS[f.focus] }} /></div><figcaption>{l} {r}</figcaption></figure>)}</div>
          <label className="new-row">Keep in view <select value={f.focus} onChange={set('focus')}>{d.focus.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label></>)}
      </fieldset>
      <fieldset><legend>The words</legend>
        <label className="new-row wide">Headline {n(f.headline, d.limits.headline)}<input type="text" value={f.headline} maxLength={d.limits.headline_max} onChange={set('headline')} /></label>
        <label className="new-row wide">Main text {n(f.text, d.limits.text)}<textarea rows={5} value={f.text} maxLength={d.limits.text_max} onChange={set('text')} /></label>
        <label className="new-row wide">Description (optional) {n(f.description, d.limits.description)}<input type="text" value={f.description} maxLength={d.limits.description_max} onChange={set('description')} /></label>
        <p className="sub">The numbers are how much Meta shows before it cuts the words short.</p></fieldset>
      <fieldset><legend>Where it goes</legend>
        <label className="new-row wide">Link <input type="url" value={f.link} onChange={set('link')} placeholder="https://embodiedphilosophy.com/lp/…" /></label>
        <p className="sub">Ops adds the tracking tags (source meta, the campaign, the ad), so sales can be traced back to this ad.</p>
        <label className="new-row">Button <select value={f.cta} onChange={set('cta')}>{Object.entries(d.ctas).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <label className="new-row wide">Name (optional) <input type="text" value={f.name} maxLength={90} onChange={set('name')} placeholder="Named after the headline" /></label></fieldset>
      <p className="sub">Video ads: use Ads Manager for now.</p>
      {err && <p className="hint err" role="alert">{err}</p>}
      <div className="new-acts"><button type="submit" className="soc-btn" disabled={busy}>{busy ? 'Adding…' : 'Review and add'}</button><button type="button" className="soc-btn small" onClick={onCancel} disabled={busy}>Cancel</button></div>
    </form>);
}
