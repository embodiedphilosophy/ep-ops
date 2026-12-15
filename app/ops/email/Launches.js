'use client';
import { useCallback, useEffect, useState } from 'react';
import { Layout, useSide } from './EmailKit';
import Campaigns from '../social/Campaigns';
import { AdsChoice, AdsPanel, startValue, centsOf } from '../ads/AdsSwitch';
import { Pill } from '../ads/Campaigns';
import { LaunchResults } from './LaunchResults';
import { adDates, startingBudget } from '@/lib/ops/adsplan';

const API = '/api/ops/email/launches';
const post = async body => { const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'Couldn’t save that'); return j; };
const day = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'No date';
const add = (s, n) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const span = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const LANE_COLOUR = { email: '#A5432A', ads: '#7A4B73', social: '#3E6B5A', page: '#2E3F7F', task: '#B98A3E' };

// scope (on a program's Launch tab): { eventIds, name, base } narrows the list to that program's launches, starts a new one on it and keeps the links inside the program
export function Launches({ scope, bare }) {
  const [id, setId] = useState(null); const [wizard, setWizard] = useState(null); const [ready, setReady] = useState(false);
  useEffect(() => { setId(new URLSearchParams(window.location.search).get('id')); setReady(true); }, []);
  if (!ready) return null;
  return id ? <Board id={id} scope={scope} bare={bare} /> : <List wizard={wizard} setWizard={setWizard} scope={scope} bare={bare} />;
}

const linkTo = (scope, id) => scope?.base ? `${scope.base}&id=${id}` : `/ops/campaigns?view=launches&id=${id}`;
const mine = (scope, x) => !scope || (x.event_id && scope.eventIds.includes(String(x.event_id).toUpperCase()));

const STEP_NAMES = ['', 'name and playbook', 'key dates', 'audience', 'review'];
const when = iso => iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
// A saved draft belongs on a program's Launch tab when it was saved there or is for one of its sessions
const mineDraft = (scope, x) => !scope || x.program === scope.base || (x.event_id && scope.eventIds.includes(String(x.event_id).toUpperCase()));

function List({ wizard, setWizard, scope, bare }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [panel, setPanel] = useState(false); const side = useSide(panel);
  const load = useCallback(async () => { const res = await fetch(API).catch(() => null), j = await res?.json().catch(() => ({})) || {}; if (!res?.ok) { setErr(j.error || 'Couldn’t read the launches'); return; } setD(j); }, []);
  useEffect(() => { load(); }, [load]);
  // Ads (directors and the Ads role): a small status beside each launch that runs Meta ads
  const [ads, setAds] = useState({});
  useEffect(() => { if (d?.canAds) fetch('/api/ops/ads').then(r => r.json()).then(j => setAds(Object.fromEntries((j.campaigns || []).filter(c => c.launch_id).map(c => [c.launch_id, c])))).catch(() => {}); }, [d?.canAds]);
  return (
    <Layout embedded={!!scope} bare={bare} title={<><em>Launches</em></>} intro="Everything around one moment, together: its emails, social posts and countdowns, landing page and tasks, counted from key dates. Below: which upcoming events to promote." panel={panel} setPanel={setPanel} d={side}>
      {err && <p className="hint err" role="alert">{err}</p>}{msg && !wizard && <p className="hint" role="status">{msg}</p>}
      {!d ? <p className="ops-empty">Reading the launches…</p> : wizard ? <Wizard key={wizard.draft?.id || 'new'} d={d} scope={scope} start={wizard} close={() => setWizard(null)} done={id => { window.location.href = linkTo(scope, id); }}
        saved={name => { setWizard(null); setMsg(`Saved “${name}” for later. It’s under “Saved for later” whenever you want to carry on.`); load(); }} /> : <>
        {scope && <About />}
        {d.canEdit && (d.drafts || []).filter(x => mineDraft(scope, x)).length > 0 && <section className="soc-panel" aria-label="Saved for later">
          <div className="ph"><h2>Saved for later</h2><span className="sub">Launches someone started and hasn’t finished. Nothing in them has been made yet.</span></div>
          <ul className="em-list">{d.drafts.filter(x => mineDraft(scope, x)).map(x => <li key={x.id} className="em-row"><div className="b"><b>{x.name}</b><br />
            <span className="sub">Stopped at step {x.step} of 4 ({STEP_NAMES[x.step] || 'the start'}){x.updated_by ? ` · saved by ${x.updated_by}` : ''}{x.updated_at ? ` on ${when(x.updated_at)}` : ''}</span></div>
            <span className="soc-act"><button className="soc-btn small primary" onClick={() => { setMsg(''); setWizard({ draft: x }); }}>Continue</button>
              <button className="soc-btn small" onClick={async () => { if (!confirm(`Discard “${x.name}”? Its answers are thrown away; nothing else is touched.`)) return; try { await post({ action: 'discardDraft', draft_id: x.id }); setMsg(`Discarded “${x.name}”.`); load(); } catch (e) { setErr(e.message); } }}>Discard</button></span></li>)}</ul>
        </section>}
        <section className="soc-panel" aria-label="Launches">
          <div className="ph"><h2>Launches</h2>{d.canEdit && <button className="soc-btn small primary" onClick={() => setWizard(scope ? (scope.prefill || { event_id: scope.eventIds[0], name: scope.name }) : {})}>New launch</button>}</div>
          {!d.launches.filter(l => mine(scope, l)).length ? <p className="ops-empty">{scope ? 'No launch for this program yet. Press “New launch”: the details are filled in from this program, so you only check them.' : 'No launches yet. Start one from the suggestions below.'}</p> : <ul className="em-list">{d.launches.filter(l => mine(scope, l)).map(l => (
            <li key={l.id} className="em-row"><div className="b"><span className="mono meta">{l.first ? `${day(l.first)} – ${day(l.last)}` : 'No dates yet'} · {l.kind || 'Launch'}</span><br /><b>{l.name}</b>
              <span className="chips"><span className="gchip">{l.status}</span><span className="gchip">{l.emails ? `${l.scheduled} of ${l.emails} emails scheduled` : 'No emails'}</span>{ads[l.id] && <a href={`/ops/ads/${ads[l.id].id}`} aria-label="Meta ads for this launch"><span className="gchip">Ads · </span><Pill status={ads[l.id].status} /></a>}</span></div>
              <a className="soc-btn small" href={linkTo(scope, l.id)}>Open</a></li>))}</ul>}
        </section>
        {d.canEdit && d.suggestions.filter(s => mine(scope, s)).length > 0 && <section className="soc-panel" aria-label="Suggested launches">
          <div className="ph"><h2>Suggested</h2><span className="sub">Launches on the list that don’t exist here yet.</span></div>
          <ul className="em-list">{d.suggestions.filter(s => mine(scope, s)).map(s => <li key={s.name} className="em-row"><div className="b"><b>{s.name}</b><br /><span className="sub">{Object.entries(s.dates).map(([k, v]) => `${k} ${day(v)}`).join(' · ')}{s.note ? ` · ${s.note}` : ''}</span></div>
            <button className="soc-btn small" onClick={() => setWizard(s)}>Set up</button></li>)}</ul></section>}
        {/* What used to be Social → Coming up & campaigns: which events to promote, social countdowns, clip requests */}
        {!scope && <Campaigns embedded />}
      </>}
    </Layout>);
}

// What a launch is, for anyone who hasn't made one (the program's Launch tab). Keep it true to what "Create the launch" makes.
function About() {
  return (
    <section className="soc-panel" aria-label="What a launch is">
      <div className="ph"><h2>What is a launch?</h2></div>
      <p>A launch is the plan for <b>getting people to sign up</b> for this program. The other tabs are about running it: <b>Sessions</b> is what’s taught and when, <b>Faculty</b> is who teaches, <b>Circle</b> is where students take it. <b>Launch</b> is how people hear about it.</p>
      <p>A launch works back from the program’s key dates (when enrolment opens and closes, when it starts) and sets up:</p>
      <ul className="em-about">
        <li><b>Emails</b>: each promo email planned on the email calendar, and made as a draft in Kit for you to write. Find them in <a href="/ops/campaigns?view=emails">Launch emails</a>. Nothing is scheduled or sent.</li>
        <li><b>Social posts, landing page and tasks</b>: dated milestones on the launch’s timeline, so everyone can see what’s due when.</li>
        <li><b>Meta ads</b>, if you want them: a draft campaign with copy, pictures and audiences, waiting in <a href="/ops/campaigns?view=campaigns">Campaigns › Build ads</a> for someone to review. Nothing goes to Meta until someone presses Send.</li>
      </ul>
      <p className="sub">Pressing “New launch” fills in the name, dates, landing page and enrolment tag from this program. Check them, change anything that’s wrong, and review every step before anything is made.</p>
    </section>);
}

function Wizard({ d, scope, start: given, close, done, saved }) {
  // Continuing a saved draft: its answers, its review steps and the step it stopped at
  const draft = given.draft, start = draft ? (draft.data || {}) : given;
  const [step, setStep] = useState(draft ? Math.min(draft.data?.gen?.steps ? 4 : 3, Math.max(1, draft.step || 1)) : 1); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [draftId, setDraftId] = useState(draft?.id || ''); const [dirty, setDirty] = useState(false);
  const [f, setF] = useState(() => ({ name: start.name || '', kind: start.kind || '', event_id: start.event_id || '', playbook_id: start.playbook_id || d.playbooks[0]?.id || '', dates: start.dates || {}, landing_url: start.landing_url || '', tag_name: start.tag_name || '', audience: { include: [], exclude: [] }, make_drafts: true, ads: startValue({ test: startingBudget(start.playbook_id || d.playbooks[0]?.id, 'test'), advantage: startingBudget('', 'advantage') }, null), ...(draft ? start : {}), gen: undefined }));
  const [madeId, setMadeId] = useState('');
  const [gen, setGen] = useState(draft?.data?.gen?.steps ? draft.data.gen : { steps: [], missing: [] });
  const pb = d.playbooks.find(p => p.id === f.playbook_id);
  const set = (k, v) => { setDirty(true); setF(x => ({ ...x, [k]: v })); };
  // Save for later: only the answers are kept (Launch Drafts tab), nothing is made in Kit, on the calendar or in Meta
  const later = async () => {
    setBusy(true); setErr('');
    try { const { gen: _g, ...answers } = f; const j = await post({ action: 'saveDraft', draft_id: draftId, program: scope?.base || '', step, data: { ...answers, name: f.name.trim() || 'Untitled launch', gen: step === 4 ? gen : undefined } }); setDraftId(j.id); setDirty(false); saved(f.name.trim() || 'Untitled launch'); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  const leave = () => { if (dirty && !confirm('Leave without saving? Press “Save for later” to keep what you’ve filled in.')) return; close(); };
  const pickEvent = id => { const ev = d.events.find(e => e.id === id); setDirty(true); setF(x => ({ ...x, event_id: id, name: x.name || ev?.title || '', dates: ev && pb?.anchors.some(a => a[0] === 'event') ? { ...x.dates, event: ev.date } : x.dates })); };
  const preview = async () => { setErr(''); try { const j = await post({ action: 'preview', playbook_id: f.playbook_id, dates: f.dates }); setGen(j); setStep(4); } catch (e) { setErr(e.message); } };
  const edit = (i, k, v) => { setDirty(true); setGen(g => ({ ...g, steps: g.steps.map((s, j) => j === i ? { ...s, [k]: v } : s) })); };
  const create = async () => {
    const n = gen.steps.filter(s => s.type === 'email').length;
    if (!confirm(`Create “${f.name}”?\n\n${n} email${n === 1 ? '' : 's'} will be planned${f.make_drafts ? ` and made as drafts in Kit${f.tag_name ? `, and the tag “${f.tag_name}” made in Kit if it isn’t there` : ''}` : ''}. Nothing is scheduled or sent.`)) return;
    setBusy(true); setErr('');
    let j; try { const { ads, ...rest } = f; j = await post({ action: 'create', confirm: true, ...rest, gen: undefined, draft_id: draftId || undefined, steps: gen.steps }); } catch (e) { setErr(e.message); setBusy(false); return; }
    // Meta ads (directors and the Ads role): saying yes makes the draft campaign. The launch is already made; if the draft fails, say so and keep the link.
    if (d.canAds && f.ads.on) {
      try { const res = await fetch('/api/ops/ads', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'saveSwitch', launch_id: j.id, on: true, goal: f.ads.goal, structure: f.ads.structure, daily_cents: centsOf(f.ads) }) }); const a = await res.json().catch(() => ({})); if (!res.ok) throw new Error(a.error || 'Couldn’t make the draft'); }
      catch (e) { setErr(`The launch was made, but the ads draft wasn’t: ${e.message}. Open the launch to try again.`); setMadeId(j.id); setBusy(false); return; }
    }
    done(j.id);
  };
  const aud = f.audience.include;
  const addAud = v => { if (!v) return; const [type, id] = v.split(':'), name = (type === 'tag' ? d.kit.tags : d.kit.segments).find(x => String(x.id) === id)?.name || ''; if (!aud.some(x => x.type === type && String(x.id) === id)) set('audience', { ...f.audience, include: [...aud, { type, id: Number(id), name }] }); };
  return (
    <section className="soc-panel" aria-label="New launch">
      <div className="ph"><h2>{draft ? 'Carry on' : 'New launch'} · step {step} of 4</h2><span className="soc-act">{d.canEdit && <button className="soc-btn small" disabled={busy} onClick={later}>Save for later</button>}<button className="soc-btn small" onClick={leave}>Cancel</button></span></div>
      {err && <p className="hint err" role="alert">{err}</p>}
      {step === 1 && <><label className="em-f"><span className="cap">Event on the Master Schedule (optional)</span><select value={f.event_id} onChange={e => pickEvent(e.target.value)}><option value="">No event</option>{d.events.map(e => <option key={e.id} value={e.id}>{e.date} · {e.title} ({e.id})</option>)}</select></label>
        <label className="em-f"><span className="cap">Name</span><input value={f.name} onChange={e => set('name', e.target.value)} /></label>
        <label className="em-f"><span className="cap">Playbook</span><select value={f.playbook_id} onChange={e => set('playbook_id', e.target.value)}>{d.playbooks.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        {pb && <p className="sub">{pb.about} {pb.steps} steps.</p>}
        {start.filled?.length > 0 && <div className="em-banner em-filled" role="status"><b>Filled in from this program</b>
          <ul className="em-about">{start.filled.map(x => <li key={x}>{x}</li>)}</ul>
          {start.unfilled?.length > 0 && <p className="sub">Still to add: {start.unfilled.join(', ')}.</p>}
          You can go straight to the review, or step through and change anything.</div>}
        <div className="soc-act">{start.filled?.length > 0 && <button className="soc-btn" disabled={!f.name.trim() || !pb} onClick={preview}>Skip to review</button>}<button className="soc-btn primary" disabled={!f.name.trim()} onClick={() => setStep(2)}>Next: key dates</button></div></>}
      {step === 2 && <><p className="sub">The playbook counts from these dates.</p>{pb?.anchors.map(([k, label]) => <label key={k} className="em-f"><span className="cap">{label}</span><input type="date" value={f.dates[k] || ''} onChange={e => set('dates', { ...f.dates, [k]: e.target.value })} /></label>)}
        <label className="em-f"><span className="cap">Landing page link (optional)</span><input value={f.landing_url} onChange={e => set('landing_url', e.target.value)} placeholder="https://…" /></label>
        <div className="soc-act"><button className="soc-btn" onClick={() => setStep(1)}>Back</button><button className="soc-btn primary" onClick={() => setStep(3)}>Next: audience</button></div></>}
      {step === 3 && <><div className="em-f"><span className="cap">Who gets the emails</span><div>{aud.length ? aud.map(x => <button key={x.type + x.id} className="gchip" onClick={() => set('audience', { ...f.audience, include: aud.filter(y => y !== x) })}>{x.name} ×</button>) : <span className="sub">Everyone on the list</span>}
        <select aria-label="Add a group" value="" onChange={e => addAud(e.target.value)}><option value="">Add a group…</option>{d.kit.tags.map(t => <option key={'t' + t.id} value={`tag:${t.id}`}>Tag · {t.name}</option>)}{d.kit.segments.map(t => <option key={'s' + t.id} value={`segment:${t.id}`}>Segment · {t.name}</option>)}</select></div></div>
        <label className="em-f"><span className="cap">A tag for the people who enrol (optional, e.g. “Enrolled · Winter 2027”). It is made in Kit if it isn’t there.</span><input value={f.tag_name} onChange={e => set('tag_name', e.target.value)} /></label>
        <div className="soc-act"><button className="soc-btn" onClick={() => setStep(2)}>Back</button><button className="soc-btn primary" onClick={preview}>Next: review</button></div></>}
      {step === 4 && <><p className="sub">Check each step. Nothing exists yet.</p>
        {gen.missing.length > 0 && <p className="em-banner bad" role="status">Left out: steps counted from {gen.missing.join(', ')}, which has no date. Go back and add it.</p>}
        <ul className="em-list">{gen.steps.map((s, i) => <li key={i} className="em-row"><div className="b"><span className="gchip" style={{ background: LANE_COLOUR[s.type], color: '#fff' }}>{s.type}</span> <b>{s.step}</b>
          <div className="em-two"><input type="date" aria-label={`Date for ${s.step}`} value={s.date} onChange={e => edit(i, 'date', e.target.value)} />{s.type === 'email' && <input aria-label={`Subject for ${s.step}`} placeholder={`${s.step}: ${f.name}`} value={s.subject || ''} onChange={e => edit(i, 'subject', e.target.value)} />}</div></div></li>)}</ul>
        {d.canAds && <AdsChoice v={f.ads} set={p => set('ads', { ...f.ads, ...p })} dates={adDates(f.dates)} budgets={{ test: startingBudget(f.playbook_id, 'test'), advantage: startingBudget('', 'advantage') }} />}
        {madeId && <p><a href={linkTo(scope, madeId)}>Open the launch</a></p>}
        <label className="em-sw"><input type="checkbox" checked={f.make_drafts} onChange={e => set('make_drafts', e.target.checked)} /> Also make the emails as drafts in Kit{f.tag_name ? ' and the tag' : ''}</label>
        <div className="soc-act"><button className="soc-btn" onClick={() => setStep(3)}>Back</button><button className="soc-btn primary" disabled={busy || !gen.steps.length} onClick={create}>{busy ? 'Creating…' : 'Create the launch'}</button></div></>}
    </section>);
}

function Board({ id, scope, bare }) {
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [panel, setPanel] = useState(false); const side = useSide(panel);
  const load = useCallback(async () => { const res = await fetch(`${API}?id=${id}`).catch(() => null), j = await res?.json().catch(() => ({})) || {}; if (!res?.ok) { setErr(j.error || 'Couldn’t read this launch'); return; } setD(j); }, [id]);
  useEffect(() => { load(); }, [load]);
  if (!d) return <Layout embedded={!!scope} bare={bare} title="Launch" intro="" panel={false} setPanel={() => {}} d={null}>{err ? <p className="hint err" role="alert">{err}</p> : <p className="ops-empty">Opening…</p>}</Layout>;
  const L = d.launch;
  const set = async (changes, ok) => { setErr(''); setMsg(''); try { await post({ action: 'update', id, changes }); setMsg(ok); await load(); } catch (e) { setErr(e.message); } };
  const keep = async () => { const name = prompt('Name this playbook'); if (!name) return; try { await post({ action: 'savePlaybook', id, name }); setMsg('Saved as a playbook.'); } catch (e) { setErr(e.message); } };
  return (
    <Layout embedded={!!scope} bare={bare} lead={<><h2 className="soc-lead">{L.name}</h2><p className="soc-lead-sub">{`${L.kind || 'Launch'} · ${L.status}${d.event ? ` · ${d.event.title}` : ''}`}</p></>} title={<>{L.name}</>} intro={`${L.kind || 'Launch'} · ${L.status}${d.event ? ` · ${d.event.title}` : ''}`} panel={panel} setPanel={setPanel} d={side}>
      <p><a href={scope?.base || '/ops/campaigns?view=launches'}>← All launches</a>{d.event && <> · <a href={`/ops/campaigns?view=launches#${d.event.key ? `countdown-${d.event.key}` : 'coming-up'}`}>Social countdown and promotion for this event</a></>}</p>
      {err && <p className="hint err" role="alert">{err}</p>}{msg && <p className="hint" role="status">{msg}</p>}
      <section className="soc-panel" aria-label="Timeline">
        <div className="ph"><h2>Timeline</h2><span className="soc-act">{d.canEdit && ['Planning', 'Live', 'Done'].filter(s => s !== L.status).map(s => <button key={s} className="soc-btn small" onClick={() => set({ status: s }, `Marked ${s.toLowerCase()}.`)}>Mark {s.toLowerCase()}</button>)}
          {d.canEdit && <button className="soc-btn small" onClick={keep}>Save as a playbook</button>}</span></div>
        <Timeline d={d} />
      </section>
      {d.canAds && <section className="soc-panel" aria-label="Meta ads"><div className="ph"><h2>Meta ads</h2></div><AdsPanel launchId={id} /></section>}
      <section className="soc-panel" id="results" aria-label="Results"><div className="ph"><h2>Results</h2><span className="sub">What the emails and ads brought in</span></div><LaunchResults id={id} /></section>
      <section className="soc-panel" aria-label="Everything in this launch"><div className="ph"><h2>Everything in it</h2></div>
        {d.lanes.map(([k, label]) => { const its = d.items.filter(i => i.lane === k).sort((a, b) => (a.date || '9').localeCompare(b.date || '9')); return (
          <div key={k}><h3 className="ops-sub">{label} <span>{its.length || ''}</span></h3>{!its.length ? <p className="ops-empty">Nothing yet.</p> : <ul className="em-list">{its.map(i => <li key={i.key} className="em-row"><div className="b"><span className="mono meta">{day(i.date)} · {i.status}</span><br />{i.href ? <a href={i.href}>{i.title}</a> : i.title}</div>
            {k === 'ads' && d.canEdit && <div className="soc-act"><button className="soc-btn small" onClick={() => set({ ads: L.ads.filter(n => n !== i.title) }, 'Taken off this launch. The campaign itself is unchanged.')}>Unlink</button></div>}</li>)}</ul>}
            {k === 'ads' && d.canEdit && d.adOptions?.length > 0 && <LinkAd options={d.adOptions} onLink={n => set({ ads: [...L.ads, n] }, 'Linked. Its numbers count in Results below.')} />}</div>); })}
      </section>
    </Layout>);
}

// Link a campaign that is already on the Ad calendar (made before this launch was set up in Ops, say)
function LinkAd({ options, onLink }) {
  const [v, setV] = useState('');
  return <p className="soc-act"><select aria-label="A campaign on the Ad calendar" value={v} onChange={e => setV(e.target.value)}><option value="">Link a campaign from the Ad calendar…</option>{options.map(o => <option key={o} value={o}>{o}</option>)}</select>
    <button className="soc-btn small" disabled={!v} onClick={() => { onLink(v); setV(''); }}>Link</button></p>;
}

// The launch timeline (the Board's, and the program Overview's): one lane per kind of thing, dated items along the days
export function Timeline({ d }) {
  const from = add(d.from, -2), n = Math.max(14, span(from, add(d.to, 3))), days = Array.from({ length: n + 1 }, (_, i) => add(from, i));
  return (
    <div className="em-tl" role="group" aria-label="Launch timeline"><div className="em-tl-in" style={{ width: days.length * 34 + 110 }}>
          <div className="em-tl-head" style={{ marginLeft: 110 }}>{days.map((x, i) => <span key={x} style={{ width: 34 }} className={x === d.today ? 'now' : ''}>{i % 7 === 0 || x === d.today ? day(x).slice(4) : ''}</span>)}</div>
          {d.lanes.map(([k, label]) => { const ends = []; const placed = d.items.filter(i => i.lane === k && i.date).sort((x, y) => x.date.localeCompare(y.date)).map(i => { const left = span(from, i.date) * 34; let row = ends.findIndex(e => e + 4 <= left); if (row < 0) row = ends.length; ends[row] = left + 130; return { ...i, left, row }; });
            return <div key={k} className="em-tl-lane" style={{ minHeight: Math.max(46, ends.length * 24 + 16) }}><b className="em-tl-l">{label}</b><div className="em-tl-t" style={{ width: days.length * 34 }}>
              {placed.map(i => { const st = { left: i.left, top: 6 + i.row * 24, width: 130, background: LANE_COLOUR[k] }; return i.href ? <a key={i.key} href={i.href} className="em-tl-i" style={st} title={`${i.title} · ${day(i.date)} · ${i.status}`}>{i.title}</a>
                : <span key={i.key} className="em-tl-i" style={st} title={`${i.title} · ${day(i.date)} · ${i.status}`}>{i.title}</span>; })}</div></div>; })}
        </div></div>
  );
}

// The same timeline for one launch, read from the same API as the Board (a program's Overview)
export function LaunchTimeline({ id }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  useEffect(() => { fetch(`${API}?id=${encodeURIComponent(id)}`).then(r => r.json().then(j => r.ok ? setD(j) : setErr(j.error || 'Couldn’t read this launch'))).catch(() => setErr('Couldn’t read this launch')); }, [id]);
  return err ? <p className="hint err" role="alert">{err}</p> : d ? <div className="soc"><Timeline d={d} /></div> : <p className="ops-empty">Reading the launch…</p>;
}
