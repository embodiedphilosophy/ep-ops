'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Onboarding from '../../teach/Onboarding';
import { COPY, DEFAULTS, STEPS, fillCopy, copyFor, scopeLabel } from '@/lib/teachcopy-defaults';

// A teacher's onboarding exactly as they will see it, step by step (tried as them: the preview saves and sends nothing), with:
// what we already hold for them and the checks to read before sending; the words on each step, for every program or only for
// this teacher's program (Dec 18 2026, Jake); this teacher's course page draft; a test to yourself; and the button that sends the invitation.
// Opened from People → Onboarding, a person's record, and Teacher Outreach (a conversation's "See their onboarding", fixed to that teacher).
const API = '/api/ops/onboarding';
const post = async body => {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({})) || {};
  if (!res?.ok) throw new Error(j.error || 'Couldn’t save that'); return j;
};
const day = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
const stepName = k => STEPS.find(s => s[0] === k)?.[1] || k;
const PREFILL = [['title', 'Public title', 1], ['subtitle', 'One-line subtitle', 1], ['summary', 'Description (2–3 sentences)', 4], ['explore', 'What we’ll explore (one per line)', 4], ['audience', 'Who it’s for', 3]];
const MARK = { ok: '✓', warn: '!', info: '•' };

export default function OnboardingStudio({ initial = '', fixed = false, nameHint = '' }) {
  const [people, setPeople] = useState(null);
  const [email, setEmail] = useState(initial);
  const [typed, setTyped] = useState('');
  const [d, setD] = useState(null);
  const [copy, setCopy] = useState(null);     // the general words as edited here, shown live in the preview
  const [by, setBy] = useState(null);         // each program's own words, as edited here
  const [saved, setSaved] = useState(null);   // { copy, by } as saved
  const [at, setAt] = useState({ key: 'welcome', offering: '', n: 1, of: 1, label: 'Welcome' });
  const [nonce, setNonce] = useState(0);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');

  useEffect(() => { if (!fixed) fetch(API).then(r => r.json()).then(j => setPeople(j.people || [])).catch(() => setPeople([])); }, [fixed]);
  const load = useCallback(async (e = email) => {
    if (!e) return; setErr(''); setD(null);
    const res = await fetch(`${API}?email=${encodeURIComponent(e)}${nameHint ? `&name=${encodeURIComponent(nameHint)}` : ''}`).catch(() => null), j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setErr(j.error || 'Couldn’t open this teacher’s onboarding'); return; }
    if (!j.name && nameHint) j.name = nameHint;
    if (!j.data.nameGuess && nameHint) j.data.nameGuess = nameHint; // as the Team tab will have it once Send adds them
    setD(j); setSaved({ copy: j.data.copy, by: j.data.copyBy || {} }); setCopy(c => c || j.data.copy); setBy(b => b || j.data.copyBy || {}); setNonce(n => n + 1);
  }, [email, nameHint]);
  useEffect(() => { if (email) { load(email); if (!fixed) { const u = new URL(window.location.href); u.searchParams.set('email', email); window.history.replaceState(null, '', u); } } }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = e => { setMsg(''); setEmail(String(e).trim().toLowerCase()); };
  const sorted = useMemo(() => [...(people || [])].sort((a, b) => (a.next?.date || '9').localeCompare(b.next?.date || '9')), [people]);
  const offs = d?.data.offerings || [];
  // The program the current step is about (its offering's, or their first offering's), whose own words this teacher sees
  // The program and the offering the current step is about (its offering, or their first): each can have its own words
  const levelsOf = o => (o ? [{ key: o.scope, label: `all ${scopeLabel(o.scope)}` }, { key: o.oscope, label: o.title }] : []);
  const levels = levelsOf(offs.find(o => o.key === at.offering) || offs[0]), firstLevels = levelsOf(offs[0]);
  const onStep = useCallback((key, offering, pos = {}) => setAt({ key, offering, ...pos }), []);
  const warns = (d?.checks || []).filter(c => c[0] === 'warn').length;

  return (
    <div className="ob-studio">
      {!fixed && <div className="ob-pick">
        <label htmlFor="ob-who" className="cap">Teacher</label>
        <select id="ob-who" value={sorted.some(p => p.email === email) ? email : ''} onChange={e => e.target.value && pick(e.target.value)}>
          <option value="">{people ? 'Choose a teacher…' : 'Reading the schedule…'}</option>
          {sorted.map(p => <option key={p.email} value={p.email}>{p.name || p.email}{p.next ? ` · next ${day(p.next.date + 'T12:00:00Z')}` : ' · not on a session'} · {p.sent ? `invited ${day(p.sent)}` : p.status || 'not invited'}</option>)}
        </select>
        <form className="ob-other" onSubmit={e => { e.preventDefault(); if (typed.trim()) pick(typed); }}>
          <input aria-label="Someone else’s email" type="email" placeholder="Or someone else’s email" value={typed} onChange={e => setTyped(e.target.value)} />
          <button className="chip">Open</button>
        </form>
      </div>}
      {err && <p className="hint err" role="alert">{err}</p>}
      {msg && <p className="hint" role="status">{msg}</p>}
      {!email ? <p className="ops-empty">Choose a teacher to see their onboarding exactly as they will. Their sessions, deliverables and course page come from Programming; the words come from here, for every program or for one.</p>
        : !d || !copy ? <p className="ops-empty">Opening their onboarding…</p> : (
        <div className="ob-grid">
          <section className="ob-preview" aria-label="Preview">
            <div className="ob-bar"><span><b>As {d.name || d.data.email}</b> sees it · Step {at.n} of {at.of}: {at.label}</span><span className="sub">A preview: nothing here is saved or sent. Click any step, or use its own buttons.</span></div>
            <div className="ob-frame"><Onboarding key={`${email}-${nonce}`} data={{ ...d.data, copy, copyBy: by }} embedded onStep={onStep} /></div>
          </section>
          <aside className="ob-edit" aria-label="Edit">
            <Checks checks={d.checks || []} warns={warns} filed={d.data.filed || {}} name={d.name} email={email} />
            <ProfileFill key={`${email}-${nonce}`} d={d} email={email} reload={() => load()} setMsg={setMsg} setErr={setErr} />
            {offs.map(o => <OfferingSetup key={`${o.key}-${nonce}`} o={o} email={email} reload={() => load()} setMsg={setMsg} setErr={setErr} />)}
            <Send d={d} copy={copyFor(copy, by, [offs[0]?.scope, offs[0]?.oscope])} email={email} warns={warns} setMsg={setMsg} setErr={setErr}
              onSent={async m => { setMsg(m); await load(); if (!fixed) fetch(API).then(r => r.json()).then(j => setPeople(j.people || [])).catch(() => {}); }} />
            <ThisTeacher d={d} stepKey={at.key} offering={at.offering} email={email} reload={() => load()} setMsg={setMsg} setErr={setErr} />
            <Words stepKey={at.key} levels={levels} firstLevels={firstLevels} gets={mailsFor(d.data)} copy={copy} by={by} saved={saved} setCopy={setCopy} setBy={setBy} setSaved={setSaved} setErr={setErr} />
          </aside>
        </div>)}
    </div>
  );
}

// What we hold for them, and everything checked before the invitation goes: ✓ works, ! fix first, • good to know
function Checks({ checks, warns, filed, name, email }) {
  return (
    <section className="ob-card ob-checks" aria-label="Before you send">
      <h3>Before you send</h3>
      <div className="ob-filed">
        <span className={filed.bio ? 'on' : ''}>{filed.bio ? '✓ Bio on file' : 'No bio on file'}</span>
        <span className={filed.photo ? 'on' : ''}>{filed.photo ? '✓ Headshot on file' : 'No headshot on file'}</span>
        <a href={`/ops/staff/${encodeURIComponent(email)}?tab=profile`}>Open {String(name || 'their').split(' ')[0]}’s profile</a>
      </div>
      <p className="sub">{warns ? `${warns} thing${warns === 1 ? '' : 's'} to fix before sending.` : 'Nothing to fix: this onboarding will work as shown.'}</p>
      <ul className="ob-chk">{checks.map(([state, text, href], i) => <li key={i} className={state}><i aria-hidden="true">{MARK[state]}</i><span>{text}{href && <> <a href={href}>Fix it</a></>}</span></li>)}</ul>
    </section>);
}

// The invitation: what it says (editable under "The invitation email") and the buttons
function Send({ d, copy, email, warns, onSent, setMsg, setErr }) {
  const [name, setName] = useState(d.name || ''); const [busy, setBusy] = useState('');
  useEffect(() => setName(d.name || ''), [d.name]);
  const first = name.split(' ')[0] || 'there';
  const offerings = d.data.offerings;
  const send = async () => {
    if (!confirm(`Send the onboarding invitation to ${name} (${email})?\n\nThey get an email with a link that opens this onboarding, good for 7 days.${d.onTeam ? '' : ' They are added to the Team tab as a teacher so they can sign in.'}${warns ? `\n\n${warns} check${warns === 1 ? ' is' : 's are'} marked to fix first.` : ''}`)) return;
    setBusy('send'); setErr('');
    try { const j = await post({ action: 'send', email, name }); await onSent(j.message); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const test = async () => {
    setBusy('test'); setErr(''); setMsg('');
    try { setMsg((await post({ action: 'test', email, name })).message); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  return (
    <section className="ob-card ob-send">
      <h3>Send the onboarding invitation</h3>
      <p className="sub">{d.sent ? `Last sent ${day(d.sent)}.` : 'Not sent from here yet.'} {offerings.length ? `On ${offerings.length} offering${offerings.length === 1 ? '' : 's'}.` : 'Not on any session yet: they’ll see only the profile step until they’re added in Programming.'}</p>
      <label className="cap" htmlFor="ob-name">Their name</label>
      <input id="ob-name" value={name} onChange={e => setName(e.target.value)} />
      <div className="ob-mail"><b>{fillCopy(copy, 'invite_subject', { first })}</b><p>Welcome, {first}</p>{fillCopy(copy, 'invite_body', { first }).split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}<span className="ob-btn">Start onboarding</span><p className="sub">The link works for 7 days.</p></div>
      <span className="ob-acts">
        <button className="chip" disabled={!!busy} onClick={test}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
        <button className="chip primary" disabled={!!busy || !name.trim()} onClick={send}>{busy === 'send' ? 'Sending…' : d.sent ? 'Send it again' : 'Send onboarding invitation'}</button>
      </span>
      <p className="sub">The test comes to you with these words; its button opens this preview, and {first} gets nothing.</p>
    </section>
  );
}

// What is particular to this teacher on the current step, and where it is changed
function ThisTeacher({ d, stepKey, offering, email, reload, setMsg, setErr }) {
  const offs = d.data.offerings;
  const [which, setWhich] = useState(offering || offs[0]?.key || '');
  useEffect(() => { if (offering) setWhich(offering); else if (!offs.some(o => o.key === which)) setWhich(offs[0]?.key || ''); }, [offs, offering]); // eslint-disable-line react-hooks/exhaustive-deps
  const o = offs.find(x => x.key === which);
  const f = d.data.filed || {};
  if (stepKey === 'welcome') return (
    <section className="ob-card"><h3>For this teacher</h3>
      {!offs.length ? <p className="sub">Not on any upcoming session. Add them to one in <a href="/ops/programs">Programming</a> or with an <a href="/ops/teachers?view=invitations">invitation</a>.</p>
        : offs.map(x => <div key={x.key}><b>{x.title}</b> <span className="sub">· {scopeLabel(x.scope)}</span><ul className="ob-list">{x.deliverables.map(t => <li key={t.task}>{t.task}</li>)}{!x.deliverables.length && <li>No deliverables for this track</li>}</ul></div>)}
      <p className="sub">Sessions and dates: <a href="/ops/programs">Programming</a>. What teachers owe, by track: <a href="/ops/settings?view=templates&s=templates">Settings → Task templates</a> (rows assigned to Teacher).</p>
    </section>);
  if (stepKey === 'profile') return (
    <section className="ob-card"><h3>For this teacher</h3>
      <p className="sub">{d.data.onFile ? `We have a bio on file${f.bio === 'website' ? ' (from the website’s Teachers page)' : ''}, so they’re shown it and asked to confirm or update it.` : 'No bio on file, so they’re asked to write one.'} {f.photo ? 'Their headshot is already in place; they can keep it or upload a new one.' : 'No headshot on file, so they’re asked for one.'}</p>
      <p><a href={`/ops/staff/${encodeURIComponent(email)}?tab=profile`}>Open their profile</a> to write or fix their bio and headshot before they start.</p>
    </section>);
  if ((stepKey === 'course' || stepKey === 'preview') && o) return <Prefill key={o.key} o={o} offs={offs} which={which} setWhich={setWhich} email={email} reload={reload} setMsg={setMsg} setErr={setErr} />;
  if (stepKey === 'agreement') return (
    <section className="ob-card"><h3>For this teacher</h3>
      <p className="sub">They haven’t signed an agreement yet, so they read and sign the General Teaching Agreement here, before their bio. It lists their current offerings; the fee reads “as agreed with EP in writing for each offering”. Jacob countersigns automatically and the signed copy is archived with their invitations.</p>
      <p className="sub">Teachers who signed an agreement with their invitation skip this step, and so do staff and contractors on the Team tab. To change the wording, add a row named “General Teaching Agreement” in <a href="/ops/settings?view=templates&s=contracts">Settings → Contracts</a>.</p>
    </section>);
  if (stepKey === 'circle') return <section className="ob-card"><h3>For this teacher</h3><p className="sub">This step gives them access to their course in Circle. It shows only for Circle tracks (Sādhana School, SSWW, seasonal). “Before you send” says whether each of their courses has a Circle space to give them.</p></section>;
  return null;
}

// Fill in their course page draft before they start; they can change it
function Prefill({ o, offs, which, setWhich, email, reload, setMsg, setErr }) {
  const sent = ['submitted', 'published'].includes(String(o.page?.status || '').toLowerCase());
  const from = Object.fromEntries(PREFILL.map(([k]) => [k, o.page?.[k] || '']));
  const [f, setF] = useState(from); const [busy, setBusy] = useState(false);
  const dirty = PREFILL.some(([k]) => (f[k] || '') !== (from[k] || ''));
  const save = async () => {
    setBusy(true); setErr('');
    try { const j = await post({ action: 'prefill', email, offering: o.key, fields: f, before: from }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <section className="ob-card"><h3>Their course page draft</h3>
      {offs.length > 1 && <select aria-label="Which offering" value={which} onChange={e => setWhich(e.target.value)}>{offs.map(x => <option key={x.key} value={x.key}>{x.title}</option>)}</select>}
      {sent ? <p className="sub">They’ve already sent this course page. Change it in <a href="/ops/teachers?view=review">Teacher Outreach → Bios to review</a>.</p> : <>
        <p className="sub">Fill in what you know; they’ll find it in place and can change it. The preview shows it once saved.</p>
        {PREFILL.map(([k, l, rows]) => <label key={k} className="ob-f"><span className="cap">{l}</span>{rows > 1 ? <textarea rows={rows} value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /> : <input value={f[k]} placeholder={k === 'title' ? o.title : ''} onChange={e => setF({ ...f, [k]: e.target.value })} />}</label>)}
        <button className="chip primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save their draft'}</button>
      </>}
    </section>
  );
}

// The words on this step: for every program, only for this teacher's program, or only for this offering (Dec 18 2026). Typing changes the
// preview at once; Save keeps it. levels: [{ key, label }] for the program and the offering, widest first.
// The emails this teacher will actually get (Dec 18 2026): no slides request when no offering asks them for slides, no signed-agreement email
// when they have no agreement to sign here, no welcome email once they've finished onboarding
const mailsFor = data => {
  const offs = data.offerings || [];
  return {
    welcome: !data.onboarded,
    remind: offs.length > 0,
    slides: offs.some(o => (o.deliverables || []).some(x => x.kind === 'slides')),
    agree: data.agreement?.status === 'needed',
  };
};
const MAIL_OF = k => k.replace(/_(subject|body)$/, '').replace(/_mail$/, '');

function Words({ stepKey, levels, firstLevels, gets = {}, copy, by, saved, setCopy, setBy, setSaved, setErr }) {
  const keys = COPY.filter(c => c[1] === stepKey);
  const invite = COPY.filter(c => c[1] === 'invite'), mail = COPY.filter(c => c[1] === 'mail' && gets[MAIL_OF(c[0])]);
  const left = [!gets.slides && 'the slides request (nothing asks them for slides)', !gets.agree && 'the signed-agreement email (no agreement to sign here)', !gets.welcome && 'the welcome email (they’ve already finished)'].filter(Boolean);
  const common = { copy, by, saved, setCopy, setBy, setSaved, setErr };
  return (<>
    <WordSet title={`Words on “${stepName(stepKey)}”`} keys={keys} levels={levels} {...common} />
    <details className="ob-card"><summary><b>The invitation email’s words</b></summary><WordSet keys={invite} levels={firstLevels} {...common} bare /></details>
    <details className="ob-card ob-mails"><summary><b>Every email they’ll get after onboarding</b></summary>
      <p className="sub">Only the emails this teacher will get. The session details, links and buttons are added under your words.{left.length ? ` Not sent to them, so not shown: ${left.join('; ')}.` : ''}</p>
      {mail.length ? <WordSet keys={mail} levels={firstLevels} {...common} bare /> : <p className="sub">No emails after onboarding for this teacher.</p>}</details>
  </>);
}

function WordSet({ title, keys, levels = [], copy, by, saved, setCopy, setBy, setSaved, setErr, bare = false }) {
  const ls = levels.filter(l => l.key);
  const own = (b, sc, k) => !!sc && b?.[sc]?.[k] !== undefined;
  // Opens on the narrowest level that already has its own words here
  const start = () => { for (let i = ls.length - 1; i >= 0; i--) if (keys.some(([k]) => own(by, ls[i].key, k))) return i + 1; return 0; };
  const [lv, setLv] = useState(start);
  useEffect(() => setLv(start()), [ls.map(l => l.key).join(), keys.map(k => k[0]).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState('');
  const sc = lv ? ls[lv - 1]?.key || '' : '', label = lv ? ls[lv - 1]?.label || '' : '';
  // The words at a level: its own, else the next level out, down to the general wording
  const at = (b, c, k, upto) => { for (let i = upto; i >= 1; i--) { const x = ls[i - 1]?.key; if (own(b, x, k)) return b[x][k]; } return c[k]; };
  const value = k => at(by, copy, k, lv), savedVal = k => at(saved.by, saved.copy, k, lv);
  // A narrower level's own words, which this teacher sees instead of these
  const shadow = k => { for (let i = ls.length; i > lv; i--) if (own(saved.by, ls[i - 1].key, k)) return ls[i - 1].label; return ''; };
  const change = (k, v) => sc ? setBy(b => ({ ...b, [sc]: { ...(b[sc] || {}), [k]: v } })) : setCopy(c => ({ ...c, [k]: v }));
  const keepSaved = (k, text, s2) => setSaved(s => s2
    ? { ...s, by: { ...s.by, [s2]: text ? { ...(s.by[s2] || {}), [k]: text } : Object.fromEntries(Object.entries(s.by[s2] || {}).filter(([x]) => x !== k)) } }
    : { ...s, copy: { ...s.copy, [k]: text } });
  const save = async k => {
    setBusy(k); setErr('');
    try {
      const j = await post({ action: 'copy', key: k, text: value(k), scope: sc });
      keepSaved(k, j.text, sc);
      if (sc) setBy(b => ({ ...b, [sc]: { ...(b[sc] || {}), [k]: j.text } })); else setCopy(c => ({ ...c, [k]: j.text }));
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  // Drop this level's own wording, so it follows the next level out again
  const useWider = async k => {
    setBusy(k); setErr('');
    try {
      await post({ action: 'copy', key: k, text: '', scope: sc }); keepSaved(k, '', sc);
      setBy(b => ({ ...b, [sc]: Object.fromEntries(Object.entries(b[sc] || {}).filter(([x]) => x !== k)) }));
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const undo = k => sc ? setBy(b => { const sv = saved.by[sc]?.[k]; const next = { ...(b[sc] || {}) }; if (sv === undefined) delete next[k]; else next[k] = sv; return { ...b, [sc]: next }; })
    : setCopy(c => ({ ...c, [k]: saved.copy[k] }));
  const field = ([k, , lab, , hint]) => {
    const dirty = value(k) !== savedVal(k), mine = own(saved.by, sc, k), custom = !sc && saved.copy[k] !== DEFAULTS[k], sh = shadow(k);
    return (
      <div key={k} className="ob-f">
        <span className="cap">{lab}{mine && <em className="ob-own"> · {label}’s own</em>}</span>
        <textarea rows={Math.min(6, Math.max(1, Math.ceil(String(value(k)).length / 42)))} value={value(k)} onChange={e => change(k, e.target.value)} />
        {hint && <span className="sub">{hint}</span>}
        {sh && <span className="sub">This teacher sees {sh}’s own wording here; a change at this level won’t show in their preview.</span>}
        <span className="ob-acts">
          {dirty && <button className="chip primary" disabled={busy === k} onClick={() => save(k)}>{busy === k ? 'Saving…' : sc ? `Save for ${label}` : 'Save for every program'}</button>}
          {dirty && <button className="chip" onClick={() => undo(k)}>Undo</button>}
          {!dirty && mine && <button className="chip" disabled={busy === k} onClick={() => useWider(k)}>Use the {lv > 1 ? `${ls[lv - 2].label} wording` : 'general wording'}</button>}
          {!dirty && custom && <button className="chip" onClick={() => setCopy(c => ({ ...c, [k]: DEFAULTS[k] }))}>Back to the original wording</button>}
        </span>
      </div>);
  };
  const body = (<>
    {ls.length > 0 && keys.length > 0 && (
      <div className="ob-scope" role="radiogroup" aria-label="Who these words are for">
        {[{ label: 'Every program' }, ...ls.map(l => ({ label: `Only ${l.label}` }))].map((x, i) => (
          <button key={i} type="button" role="radio" aria-checked={lv === i} className={lv === i ? 'on' : ''} onClick={() => setLv(i)}>{x.label}</button>))}
      </div>)}
    <p className="sub">{sc ? `Changes here are for ${label} only; everywhere else keeps its own wording.` : 'The same for every program, unless a program or an offering has its own.'} Typing changes the preview; Save puts it live. {'{first}'} is their first name.</p>
    {keys.length ? keys.map(field) : <p className="sub">Nothing to edit on this step.</p>}
  </>);
  return bare ? body : <section className="ob-card"><h3>{title}</h3>{body}</section>;
}

// Their bio and headshot, filled in before they start (Dec 18 2026): what's on their profile, or nothing yet, with anything we already hold
// about them elsewhere (another profile, the website's Teachers page, a landing page) offered to use. Saved to their profile, so the preview
// and the teacher show it as "We have you on file"; the teacher can still change it.
const wc = t => (String(t || '').trim().match(/\S+/g) || []).length;
function ProfileFill({ d, email, reload, setMsg, setErr }) {
  const on = d.data.onFile || {}, filed = d.data.filed || {}, found = d.found || [];
  const from = { name: on.name || d.name || '', role: on.role || '', bio: on.bio || '', photo_url: on.photo_url || filed.photo_url || '' };
  const [f, setF] = useState(from), [busy, setBusy] = useState(false);
  const dirty = Object.keys(from).some(k => (f[k] || '') !== (from[k] || ''));
  const missing = !filed.bio || !filed.photo;
  const use = x => setF(v => ({ ...v, bio: x.bio || v.bio, role: x.role || v.role, photo_url: x.photo || v.photo_url }));
  const save = async (confirm = false) => {
    setBusy(true); setErr('');
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'profile', email, ...f, before: from, confirm }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (j.needConfirm && window.confirm(`${j.error}\n\nSave it to the website now?`)) return save(true);
    if (!res?.ok) return setErr(j.error || 'Couldn’t save their profile.');
    setMsg(j.message); await reload();
  };
  return (
    <details className="ob-card ob-fill" open={missing || found.length > 0}>
      <summary><b>Their bio and headshot</b>{!missing && <span className="sub"> · on file</span>}</summary>
      {found.length > 0 && (
        <div className="ob-found"><p className="sub">We already have something for {String(f.name || 'them').split(' ')[0]}:</p>
          {found.map((x, i) => (
            <div key={i} className="ob-found-x">
              {x.photo ? <img src={x.photo} alt="" /> : <span />}
              <div><b>{x.source}</b>{x.role && <span className="sub"> · {x.role}</span>}{x.bio && <p className="sub">{x.bio}</p>}
                <button type="button" className="chip" onClick={() => use(x)}>Use this{x.photo && x.bio ? ' bio and photo' : x.photo ? ' photo' : ' bio'}</button></div>
            </div>))}
        </div>)}
      <label className="ob-f"><span className="cap">Name as it should appear</span><input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label className="ob-f"><span className="cap">Role or title</span><input value={f.role} placeholder="e.g. Professor of Indian Religion and Philosophy" onChange={e => setF({ ...f, role: e.target.value })} /></label>
      <label className="ob-f"><span className="cap">Bio · {wc(f.bio)} words (60–100 works best)</span><textarea rows={5} value={f.bio} onChange={e => setF({ ...f, bio: e.target.value })} /></label>
      <label className="ob-f"><span className="cap">Headshot (web address)</span><input value={f.photo_url} placeholder="https://…" onChange={e => setF({ ...f, photo_url: e.target.value })} /></label>
      {f.photo_url && /^https?:\/\//.test(f.photo_url) && <img className="ob-photo" src={f.photo_url} alt={`${f.name} headshot`} />}
      <span className="ob-acts"><button type="button" className="chip primary" disabled={busy || !dirty || !f.name.trim()} onClick={() => save()}>{busy ? 'Saving…' : 'Save to their profile'}</button>
        {dirty && <button type="button" className="chip" onClick={() => setF(from)}>Undo</button>}</span>
      <p className="sub">They’ll see this in onboarding as “We have you on file”, and can confirm or change it. To upload a photo file or crop it, <a href={`/ops/staff/${encodeURIComponent(email)}?tab=profile`}>open their full profile</a>.</p>
    </details>);
}

// How one offering's onboarding works for this teacher (Dec 18 2026): the program name they see, whether they write a course page or the
// offering already has one (a link), whether there's a Circle step (off: they teach on Zoom), and what they owe: untick to take it out.
// Saved on the offering's Course Pages row, so it holds for every teacher of the offering; what's taken out makes no task and no request.
function OfferingSetup({ o, email, reload, setMsg, setErr }) {
  const from = { program: o.programName || '', page_url: o.pageUrl || '', circle: o.circle, drop: o.dropped || [] };
  const [f, setF] = useState(from), [busy, setBusy] = useState(false), [own, setOwn] = useState(!!o.pageUrl);
  const all = o.allDeliverables || [], keep = t => !f.drop.includes(t);
  const dirty = JSON.stringify({ ...f, page_url: own ? f.page_url : '' }) !== JSON.stringify(from);
  const save = async () => {
    setBusy(true); setErr('');
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'offering', email, offering: o.key, ...f, page_url: own ? f.page_url : '',
      before: { onb_program: from.program, onb_page_url: from.page_url, onb_circle: o.circleTrack && !from.circle ? 'off' : '', onb_drop: from.drop.join(' | ') } }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t save that.');
    setMsg(j.message); await reload();
  };
  return (
    <details className="ob-card ob-setup" open>
      <summary><b>{o.title}</b><span className="sub"> · how it works for them</span></summary>
      <label className="ob-f"><span className="cap">Program, as they see it</span>
        <input value={f.program} placeholder={scopeLabel(o.scope)} onChange={e => setF({ ...f, program: e.target.value })} />
        <span className="sub">Blank shows “{scopeLabel(o.scope)}”, from its track.</span></label>
      <div className="ob-f"><span className="cap">Course page</span>
        <label className="ob-check"><input type="radio" name={`pg-${o.key}`} checked={!own} onChange={() => setOwn(false)} /> They write it in onboarding</label>
        <label className="ob-check"><input type="radio" name={`pg-${o.key}`} checked={own} onChange={() => setOwn(true)} /> It has a page already</label>
        {own && <input value={f.page_url} placeholder="https://www.embodiedphilosophy.com/lp/…" onChange={e => setF({ ...f, page_url: e.target.value })} />}
        {own && <span className="sub">Their two course page steps are skipped, and they’re shown this link instead.</span>}</div>
      {o.circleTrack && <label className="ob-check"><input type="checkbox" checked={f.circle} onChange={e => setF({ ...f, circle: e.target.checked })} /> They teach in Circle <span className="sub">(untick: no Circle step, they just join on Zoom)</span></label>}
      <div className="ob-f"><span className="cap">What they owe us</span>
        {all.length ? all.map(t => <label key={t.task} className="ob-check"><input type="checkbox" checked={keep(t.task)} onChange={e => setF({ ...f, drop: e.target.checked ? f.drop.filter(x => x !== t.task) : [...f.drop, t.task] })} /> {t.task}</label>)
          : <span className="sub">Nothing, for this track.</span>}
        <span className="sub">Untick what you don’t need: it leaves their onboarding and dashboard, and no task, reminder or slides request asks for it.{own ? ' With a page already, the title and email blurbs aren’t asked for either.' : ''}</span></div>
      <span className="ob-acts"><button type="button" className="chip primary" disabled={busy || !dirty || (own && !f.page_url.trim())} onClick={save}>{busy ? 'Saving…' : 'Save for this offering'}</button>
        {dirty && <button type="button" className="chip" onClick={() => { setF(from); setOwn(!!o.pageUrl); }}>Undo</button>}</span>
      <p className="sub">Saved for {o.title}, so it holds for everyone teaching it.</p>
    </details>);
}
