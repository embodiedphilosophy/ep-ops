'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Onboarding from '../../teach/Onboarding';
import { upload } from '@vercel/blob/client';
import { COPY, DEFAULTS, fillCopy, copyFor, scopeLabel, spaceKeysOut } from '@/lib/teachcopy-defaults';

// A teacher's onboarding exactly as they will see it, step by step (tried as them: the preview saves and sends nothing), with:
// what we already hold for them and the checks to read before sending; the words on each step, for every program or only for
// this teacher's program (Dec 18 2026, Jake); this teacher's course page draft; a test to yourself; and the button that sends the invitation.
// Opened from People → Onboarding, a person's record, and Teacher Outreach (a conversation's "Review onboarding", fixed to that teacher).
const API = '/api/ops/onboarding';
const post = async body => {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({})) || {};
  if (!res?.ok) throw new Error(j.error || 'Couldn’t save that'); return j;
};
const day = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '';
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
  const [view, setView] = useState('editor'); // the editor (every step, with switches) or the preview, full width
  const [sel, setSel] = useState('welcome');   // the step open in the editor
  const [jump, setJump] = useState('');        // the step the preview opens on
  const [pv, setPv] = useState('flow');        // the preview: their onboarding, or the emails they'll get
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');

  const opened = useRef(''); // the teacher whose saved draft has been brought back into the editor
  useEffect(() => { if (!fixed) fetch(API).then(r => r.json()).then(j => setPeople(j.people || [])).catch(() => setPeople([])); }, [fixed]);
  const load = useCallback(async (e = email) => {
    if (!e) return; setErr(''); setD(null);
    const res = await fetch(`${API}?email=${encodeURIComponent(e)}${nameHint ? `&name=${encodeURIComponent(nameHint)}` : ''}`).catch(() => null), j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setErr(j.error || 'Couldn’t open this teacher’s onboarding'); return; }
    if (!j.name && nameHint) j.name = nameHint;
    if (!j.data.nameGuess && nameHint) j.data.nameGuess = nameHint; // as the Team tab will have it once Send adds them
    setD(j); setSaved({ copy: j.data.copy, by: j.data.copyBy || {} }); setCopy(c => c || j.data.copy); setBy(b => b || j.data.copyBy || {}); setNonce(n => n + 1);
    // Their onboarding saved part-way: its wording changes come back (still not live) and it opens on the step that was open
    const dr = j.draft;
    if (dr && opened.current !== e) {
      opened.current = e;
      setCopy(c => ({ ...(c || j.data.copy), ...(dr.copy || {}) }));
      setBy(b => { const out = { ...(b || j.data.copyBy || {}) }; for (const [sc, o] of Object.entries(dr.by || {})) out[sc] = { ...(out[sc] || {}), ...o }; return out; });
      if (dr.sel) setSel(dr.sel);
    }
    opened.current = e;
  }, [email, nameHint]);
  useEffect(() => { if (email) { load(email); if (!fixed) { const u = new URL(window.location.href); u.searchParams.set('email', email); window.history.replaceState(null, '', u); } } }, [email]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = e => { setMsg(''); setView('editor'); setSel('welcome'); setEmail(String(e).trim().toLowerCase()); };
  const sorted = useMemo(() => [...(people || [])].sort((a, b) => (a.next?.date || '9').localeCompare(b.next?.date || '9')), [people]);
  const offs = d?.data.offerings || [];
  // The program and the offering a step is about (the first offering, or the first whose course page is still to write): each can have its own words
  // For a talk inside a larger program (Dec 19 2026): Only Meditation Resolution 2027, then Only that talk
  const levelsOf = o => (o ? [{ key: o.scope, label: o.whole ? o.scopeName : `all ${o.scopeName || scopeLabel(o.scope)}` }, { key: o.oscope, label: o.oscopeName || o.title }] : []);
  const firstLevels = levelsOf(offs[0]);
  const onStep = useCallback((key, offering, pos = {}) => setAt({ key, offering, ...pos }), []);
  const warns = (d?.checks || []).filter(c => c[0] === 'warn').length;
  const reload = () => load();
  const skip = d?.data.skip || [];
  const name = d?.name || d?.data.nameGuess || '', first = String(name || 'they').split(' ')[0];

  // Leave a step out for this teacher, or put it back: saved at once, and the preview follows
  const [toggling, setToggling] = useState('');
  const toggle = async key => {
    const next = skip.includes(key) ? skip.filter(k => k !== key) : [...skip, key];
    setToggling(key); setErr('');
    try { const j = await post({ action: 'skip', email, name, skip: next, before: skip.join(' | ') }); setMsg(j.message); await load(); } catch (e) { setErr(e.message); }
    setToggling('');
  };
  // The same steps for everyone teaching in the larger program (Dec 19 2026: "apply to all invitations for Meditation Resolution 2027")
  const applyAll = async () => {
    const o = offs[0]; if (!o) return;
    if (!confirm(`Use ${first}’s steps for everyone teaching in ${o.whole}?\n\n${skip.length ? `Left out for each of them: ${skip.map(k => RAIL.find(r => r[0] === k)?.[1] || k).join(', ')}.` : 'Every step, for each of them.'} Each person’s other settings stay as they are.`)) return;
    setToggling('all'); setErr('');
    try { const j = await post({ action: 'skip', email, name, skip, program: o.series || o.key, programName: o.whole, before: skip.join(' | ') }); setMsg(j.message); await load(); } catch (e) { setErr(e.message); }
    setToggling('');
  };
  // Save onboarding (Dec 19 2026): keep this teacher's onboarding as it stands, to come back to. The step switches and each card's Save are
  // kept the moment they're made; this keeps the rest: wording typed but not put live (only what differs from the saved words) and the open step
  const diff = (a = {}, b = {}) => Object.fromEntries(Object.entries(a || {}).filter(([k, v]) => v !== (b || {})[k]));
  const unsaved = copy && saved ? { copy: diff(copy, saved.copy), by: Object.fromEntries(Object.entries(by || {}).map(([sc, o]) => [sc, diff(o, saved.by?.[sc])]).filter(([, o]) => Object.keys(o).length)) } : { copy: {}, by: {} };
  const changes = Object.keys(unsaved.copy).length + Object.values(unsaved.by).reduce((n, o) => n + Object.keys(o).length, 0);
  const [keeping, setKeeping] = useState(false);
  const keep = async () => {
    setKeeping(true); setErr('');
    try { const j = await post({ action: 'draft', email, name, draft: { ...unsaved, sel } }); setD(x => ({ ...x, draft: { ...unsaved, sel, at: j.at } }));
      setMsg(`${j.message}${changes ? ` ${changes} wording change${changes === 1 ? '' : 's'} kept, still not live.` : ''}`); }
    catch (e) { setErr(e.message); }
    setKeeping(false);
  };
  const status = d ? stepStatus(d.data, first) : () => ({});
  const sessions = offs.length > 0 && offs.every(o => o.mode === 'session');
  const steps = RAIL.map(([key, label]) => ({ key, label: key === 'course' && sessions ? 'Their session' : label, ...status(key) }));
  // The screens they click through, as the preview counts them: an offering still waiting on its course page has two, a session one (+ All set)
  const screens = offs.filter(waiting).reduce((n, o) => n + (o.mode === 'session' ? 1 : 2), 0);
  const shown = steps.filter(x => STEP_OF[x.key] && x.state === 'on').reduce((n, x) => n + (x.key === 'course' ? screens : 1), 0) + 1;
  const edit = key => { setSel(RAIL_OF[key] || key); setView('editor'); };
  const props = { d, email, reload, setMsg, setErr };
  const words = { copy, by, saved, setCopy, setBy, setSaved, setErr };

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
        : !d || !copy ? <p className="ops-empty">Opening their onboarding…</p> : (<>
        <div className="ob-head">
          <div className="ob-views" role="tablist" aria-label="View">
            <button type="button" role="tab" aria-selected={view === 'editor'} className={view === 'editor' ? 'on' : ''} onClick={() => setView('editor')}>Editor</button>
            <button type="button" role="tab" aria-selected={view === 'preview'} className={view === 'preview' ? 'on' : ''} onClick={() => setView('preview')}>Preview</button>
          </div>
          <span className="sub">{first} sees {shown} step{shown === 1 ? '' : 's'}{skip.length ? `, with ${skip.length} left out` : ''} · {warns ? `${warns} thing${warns === 1 ? '' : 's'} to fix before sending` : 'ready to send'}</span>
          <span className="ob-head-acts">
            <button type="button" className="chip" disabled={keeping} onClick={keep} title="Keep this teacher’s onboarding as it is and come back to it later. Nothing goes live or is sent.">{keeping ? 'Saving…' : 'Save onboarding'}</button>
            <button type="button" className="chip primary" onClick={() => edit('send')}>{d.sent ? 'Check and send again' : 'Check and send'}</button>
          </span>
          {(d.draft?.at || changes > 0) && <span className="sub ob-draft">{d.draft?.at ? `Saved ${new Date(d.draft.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Not saved yet'}{changes ? ` · ${changes} wording change${changes === 1 ? '' : 's'} not live` : ''}</span>}
        </div>
        {view === 'preview' ? (
          <section className="ob-preview" aria-label="Preview">
            <div className="ob-views ob-pv" role="tablist" aria-label="Preview">
              <button type="button" role="tab" aria-selected={pv === 'flow'} className={pv === 'flow' ? 'on' : ''} onClick={() => setPv('flow')}>Their onboarding</button>
              <button type="button" role="tab" aria-selected={pv === 'mails'} className={pv === 'mails' ? 'on' : ''} onClick={() => setPv('mails')}>Their emails</button>
            </div>
            {pv === 'mails' ? <MailPreview email={email} name={name} copy={copy} by={by} edit={k => edit(k)} /> : <>
            <div className="ob-bar">
              <span><b>As {d.name || d.data.email}</b> sees it · Step {at.n} of {at.of}: {at.label}<span className="sub"> · nothing here is saved or sent</span></span>
              <button type="button" className="chip" onClick={() => edit(at.key)}>Edit this step</button>
            </div>
            <div className="ob-frame"><Onboarding key={`${email}-${nonce}-${jump}`} data={{ ...d.data, copy, copyBy: by }} embedded startKey={jump} onStep={onStep} /></div></>}
          </section>
        ) : (
          <div className="ob-editor">
            <nav className="ob-rail" aria-label="The standard onboarding, step by step">
              <p className="cap">The standard process</p>
              <ol>{steps.map((x, i) => (
                <li key={x.key} className={`${sel === x.key ? 'cur ' : ''}${x.state}`}>
                  <button type="button" className="ob-step" onClick={() => setSel(x.key)} aria-current={sel === x.key ? 'step' : undefined}>
                    <span className="n">{x.key === 'send' ? '→' : i + 1}</span><span><b>{x.label}</b><span className="sub">{x.note}</span></span>
                  </button>
                  {x.can && <label className="ob-switch" title={x.state === 'off' ? 'Put this step back' : 'Leave this step out'}>
                    <input type="checkbox" checked={x.state !== 'off'} disabled={!!toggling} onChange={() => toggle(x.key)} aria-label={`${x.label}: ${x.state === 'off' ? 'left out' : 'included'}`} /><i aria-hidden="true" /></label>}
                </li>))}</ol>
              <p className="sub">Switch a step off to leave it out of {first}’s onboarding. It’s for {first} only; everyone else keeps the full process.</p>
              {offs[0]?.whole && <button type="button" className="chip ob-forall" disabled={!!toggling} onClick={applyAll} aria-label={`Use these steps for everyone in ${offs[0].whole}`}>
                {toggling === 'all' ? 'Saving…' : <><span>Use these steps for everyone in</span><b>{offs[0].whole}</b></>}</button>}
            </nav>
            <StepPanel step={steps.find(x => x.key === sel) || steps[0]} first={first} toggle={toggle} toggling={toggling} warns={warns} offs={offs} firstLevels={firstLevels} levelsOf={levelsOf}
              see={key => { if (key === 'mails') setPv('mails'); else { setPv('flow'); setJump(key); } setView('preview'); }} props={props} words={words}
              send={<><Checks checks={d.checks || []} warns={warns} filed={d.data.filed || {}} name={d.name} email={email} />
                <Confirm d={d} email={email} first={first} name={name} onDone={async m => { setMsg(m); await load(); }} setErr={setErr} />
                <Send d={d} copy={copyFor(copy, by, [offs[0]?.scope, offs[0]?.oscope])} email={email} warns={warns} setMsg={setMsg} setErr={setErr}
                  onSent={async m => { setMsg(m); post({ action: 'draft', email, name, draft: null }).catch(() => {}); await load(); if (!fixed) fetch(API).then(r => r.json()).then(j => setPeople(j.people || [])).catch(() => {}); }} /></>} />
          </div>)}
      </>)}
    </div>
  );
}

// The standard onboarding, in order, as the editor lists it. STEP_OF: the step in the teacher's own flow (invitation, later emails and
// sending aren't steps they click through). RAIL_OF: from a preview step to its place here.
const RAIL = [['invite', 'Invitation email'], ['welcome', 'Welcome'], ['agreement', 'Agreement'], ['profile', 'Bio & headshot'], ['course', 'Their course page'],
  ['space', 'Teaching space'], ['promote', 'Promotion'], ['dashboard', 'Dashboard tour'], ['emails', 'Emails to expect'], ['done', 'All set'], ['mails', 'Emails after onboarding'], ['send', 'Check and send']];
const STEP_OF = { welcome: 1, agreement: 1, profile: 1, course: 1, space: 1, promote: 1, dashboard: 1, emails: 1 };
const RAIL_OF = { preview: 'course', session: 'course', circle: 'space' };
// An offering still waiting on them: its session's title and description, or its course page
const waiting = o => o.mode === 'session' ? !o.sessionSent : !o.pageUrl && !['submitted', 'published'].includes(String(o.page?.status || '').toLowerCase());

// Where each step stands for this teacher: on, left out (off), not needed for them (na), or always there (fixed). can: it has a switch.
function stepStatus(data, first) {
  const skip = data.skip || [], offs = data.offerings || [];
  return key => {
    if (key === 'invite') return { state: 'fixed', note: 'Goes when you press Send' };
    if (key === 'send') return { state: 'fixed', note: 'Checks, a test to you, then send' };
    if (key === 'done') return { state: 'fixed', note: 'Always last: it marks them onboarded' };
    if (key === 'mails') return { state: 'fixed', note: 'Reminders and the welcome email' };
    if (key === 'agreement' && data.agreement?.kind === 'talk') {
      if (data.agreement.status === 'signed') return { state: 'na', note: 'Not needed: they’ve confirmed their talk’s terms' };
      if (!skip.includes('agreement')) return { state: 'on', can: true, note: data.agreement.ready ? 'Their talk’s terms, to confirm' : 'Their talk’s terms: not complete yet' };
    }
    if (key === 'agreement' && data.agreement?.status !== 'needed') return { state: 'na', note: data.agreement?.status === 'signed' ? 'Not needed: already signed' : 'Not needed for them' };
    if (key === 'course') {
      if (!offs.length) return { state: 'na', note: 'Not on a session yet' };
      const all = offs.every(o => o.mode === 'session');
      if (!skip.includes('course') && !offs.some(waiting)) return { state: 'na', can: true, note: all ? 'They’ve sent their session' : 'Their page is sent, or already exists' };
      if (all && !skip.includes('course')) return { state: 'on', can: true, note: 'Their title and description' };
    }
    if (key === 'space' && !skip.includes('space')) {
      if (!offs.length) return { state: 'na', note: 'Not on a session yet' };
      const z = offs.some(o => o.zoom !== false), c = offs.some(o => o.circle);
      if (!z && !c) return { state: 'na', can: true, note: 'Off: no Zoom link or Circle space' };
      return { state: 'on', can: true, note: z && c ? 'Zoom link and Circle space' : z ? 'Zoom link' : 'Circle space' };
    }
    if (key === 'promote' && !skip.includes('promote')) {
      if (!offs.length) return { state: 'na', note: 'Not on a session yet' };
      if (!offs.some(o => o.promoOn)) return { state: 'na', can: true, note: 'Nothing offered for their program' };
      const n = offs.reduce((k, o) => k + (o.promo || []).length, 0), w = offs.filter(o => o.promoOn).reduce((k, o) => k + (o.promoWords || []).length, 0);
      return { state: 'on', can: true, note: `${n} picture${n === 1 ? '' : 's'}, ${w} version${w === 1 ? '' : 's'} of wording` };
    }
    if (key === 'welcome' && !skip.includes(key)) return { state: 'on', can: true, note: data.returning ? 'Included · returning teacher' : 'Included · new teacher' };
    return skip.includes(key) ? { state: 'off', can: true, note: `Left out for ${first}` } : { state: 'on', can: true, note: 'Included' };
  };
}

// The step chosen in the editor: whether it's on, what's particular to this teacher, and its words
function StepPanel({ step, first, toggle, toggling, offs, firstLevels, levelsOf, see, props, words, send }) {
  const { d } = props, k = step.key;
  const pending = offs.filter(o => o.mode !== 'session' && waiting(o));
  const course = pending[0] || offs.find(o => o.mode !== 'session');
  const keysOf = (...steps) => COPY.filter(c => steps.includes(c[1]));
  const gets = mailsFor(d.data);
  const left = [!gets.slides && 'the slides request (nothing asks them for slides)', !gets.agree && 'the signed-agreement email (no agreement to sign here)', !gets.welcome && 'the welcome email (they’ve already finished)'].filter(Boolean);
  const head = (
    <div className="ob-panel-head">
      <div><h3>{step.label}</h3><span className="sub">{step.note}</span></div>
      <span className="ob-acts">
        {STEP_OF[k] && step.state === 'on' && <button type="button" className="chip" onClick={() => see(k)}>See it in the preview</button>}
        {k === 'done' && <button type="button" className="chip" onClick={() => see(k)}>See it in the preview</button>}
        {step.can && <button type="button" className={`chip${step.state === 'off' ? ' primary' : ''}`} disabled={!!toggling} onClick={() => toggle(k)}>{toggling === k ? 'Saving…' : step.state === 'off' ? 'Put this step back' : `Leave this out for ${first}`}</button>}
      </span>
    </div>);
  if (step.state === 'off') return <section className="ob-panel">{head}<p className="ob-off">{first} won’t see this step.{OFF_NOTE[k] ? ` ${OFF_NOTE[k]}` : ''} Everyone else keeps it.</p></section>;
  // Teaching space: only the words this teacher will see (no Circle section without a Circle space, no readings or slides card when they owe neither)
  const spaceWords = () => {
    const out = spaceKeysOut(offs), owe = offs.flatMap(o => o.deliverables || []).map(x => x.kind);
    const why = [offs.some(o => o.circle) ? '' : 'the Circle section (no Circle space for them)', owe.includes('readings') || !offs.some(o => o.circle) ? '' : 'the readings card (they don’t owe readings)',
      owe.includes('slides') || !offs.some(o => o.circle) ? '' : 'the slides card (they don’t owe slides)', offs.some(o => o.zoom !== false) ? '' : 'the Zoom words (their Zoom link is off)'].filter(Boolean);
    return <>{ws(keysOf('space', 'circle').filter(c => !out.has(c[0])))}{why.length > 0 && <p className="sub">Not shown, because {first} won’t see it: {why.join('; ')}.</p>}</>;
  };
  const ws = (keys, levels = firstLevels, title = 'The words on this step') => <section className="ob-card"><h3>{title}</h3><WordSet keys={keys} levels={levels} {...words} bare /></section>;
  const body = {
    invite: <>{ws(keysOf('invite'), firstLevels, 'The invitation email')}<p className="sub">The email as it will go, with their name, is under Check and send.</p></>,
    welcome: <><Returning {...props} first={first} /><SignedUp {...props} first={first} />{[...new Set(offs.map(o => o.group || o.key))].map(g => offs.filter(o => (o.group || o.key) === g)).map(os => <ItemForm key={os[0].key} os={os} {...props} first={first} />)}
      {!offs.length && <p className="sub">Not on any upcoming session. Add them to one in <a href="/ops/programs">Programming</a>, and their offering appears here.</p>}{ws(keysOf('welcome'))}</>,
    agreement: d.data.agreement?.kind === 'talk'
      ? <>{(d.data.agreement.talks || []).map(t => <TalkTerms key={t.key} t={t} raw={d.data.agreement.raw} {...props} />)}
        {ws(keysOf('agreement').filter(c => c[0].startsWith('talk_')))}</>
      : <><ThisTeacher stepKey="agreement" {...props} />
        {d.data.agreement?.status === 'needed' && (d.data.agreement.terms || []).map(t => <TalkTerms key={t.key} t={t} raw={d.data.agreement.raw} {...props} />)}
        {ws(keysOf('agreement').filter(c => !c[0].startsWith('talk_')))}</>,
    profile: <><ProfileFill {...props} />{ws(keysOf('profile'))}</>,
    course: <>{offs.map(o => <OfferingSetup key={o.key} o={o} parts={['page']} {...props} />)}
      {pending.length > 0 && <PrefillPick offs={pending} {...props} />}
      {course && ws(keysOf('course', 'preview'), levelsOf(course), 'The words on the course page steps')}</>,
    space: <>{offs.map(o => <OfferingSetup key={o.key} o={o} parts={['space']} {...props} />)}<ThisTeacher stepKey="space" {...props} />{step.state === 'on' && spaceWords()}</>,
    promote: <>{offs.map(o => <PromoSets key={o.key} o={o} {...props} />)}<ThisTeacher stepKey="promote" {...props} />
      {!offs.length && <p className="sub">Not on any upcoming session yet.</p>}{step.state === 'on' && ws(keysOf('promote'))}</>,
    dashboard: ws(keysOf('dashboard')),
    emails: ws(keysOf('emails')),
    done: ws(keysOf('done')),
    mails: <section className="ob-card"><h3>Every email they’ll get after onboarding</h3>
      <p><button type="button" className="chip" onClick={() => see('mails')}>See them as they’ll arrive</button></p>
      <p className="sub">Only the emails this teacher will get. The session details, links and buttons are added under your words.{left.length ? ` Not sent to them, so not shown: ${left.join('; ')}.` : ''}</p>
      {COPY.some(c => c[1] === 'mail' && gets[MAIL_OF(c[0])]) ? <WordSet keys={COPY.filter(c => c[1] === 'mail' && gets[MAIL_OF(c[0])])} levels={firstLevels} {...words} bare /> : <p className="sub">No emails after onboarding for this teacher.</p>}</section>,
    send,
  }[k];
  return <section className="ob-panel">{head}{body}</section>;
}
const OFF_NOTE = {
  agreement: 'They can finish onboarding without signing the General Teaching Agreement.',
  profile: 'They aren’t asked for a bio or headshot, and no bio task is made for them.',
  course: 'They don’t write a course page or promo blurbs: no task asks for them.',
  space: 'They aren’t shown their Zoom link or given Circle access in onboarding. Their reminder emails still carry the Zoom link.',
  promote: 'They aren’t offered pictures or wording to promote with. Nothing changes for anyone else teaching in the program.',
};

// Their course page draft, for one of the offerings still waiting on a page
function PrefillPick({ offs, ...props }) {
  const [which, setWhich] = useState(offs[0].key);
  const o = offs.find(x => x.key === which) || offs[0];
  return <Prefill key={o.key} o={o} offs={offs} which={o.key} setWhich={setWhich} {...props} />;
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
  // Who it goes from (Dec 19 2026): EP Admin, or the team mailbox or Jacob's or Floss's own Gmail, so the teacher's reply comes back to that inbox
  // and onto their conversation in Teacher Outreach. Starts on whoever the conversation is already with.
  const senders = d.senders || [], [from, setFrom] = useState(d.conversation?.from || (senders.find(x => x.team)?.email ?? ''));
  // From the team mailbox: the name it appears to be from (Embodied Philosophy, or the person sending it); the address stays the team's
  const names = d.teamNames || ['Embodied Philosophy'], [fromName, setFromName] = useState(names[0]);
  const isTeam = !!senders.find(x => x.email === from)?.team;
  const fromLabel = from ? (isTeam ? `${fromName} <${from}>` : senders.find(x => x.email === from)?.label || from) : 'EP Admin';
  useEffect(() => setName(d.name || ''), [d.name]);
  const first = name.split(' ')[0] || 'there';
  const offerings = d.data.offerings;
  const send = async () => {
    if (!confirm(`Send the onboarding invitation to ${name} (${email}), from ${fromLabel}?\n\nThey get an email with a link that opens this onboarding, good for 7 days.${d.onTeam ? '' : ' They are added to the Team tab as a teacher so they can sign in.'}${warns ? `\n\n${warns} check${warns === 1 ? ' is' : 's are'} marked to fix first.` : ''}`)) return;
    setBusy('send'); setErr('');
    try { const j = await post({ action: 'send', email, name, from, fromName: isTeam ? fromName : '' }); await onSent(j.message); } catch (e) { setErr(e.message); }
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
      {senders.length > 0 && <><label className="cap" htmlFor="ob-from">Send from</label>
        <select id="ob-from" value={from} onChange={e => setFrom(e.target.value)}>{senders.map(x => <option key={x.email} value={x.email}>{x.label}</option>)}</select>
        {isTeam && names.length > 1 && <><label className="cap" htmlFor="ob-fromname">Name they see</label>
          <select id="ob-fromname" value={fromName} onChange={e => setFromName(e.target.value)}>{names.map(n => <option key={n} value={n}>{n}</option>)}</select>
          <p className="sub">Their inbox shows “{fromName}”, from {from}. Replies still come to the team mailbox.</p></>}
        <p className="sub">{from && !senders.find(x => x.email === from)?.team ? `It goes from ${fromLabel.replace(/\s*\(.*$/, '')}’s own Gmail, so it’s in their Sent folder.` : 'It goes from the team mailbox.'} When {name.split(' ')[0] || 'they'} replies, the reply comes back there and Ops puts it on their conversation in Teacher Outreach.</p></>}
      {!senders.length && <p className="sub">It goes from EP Admin. A reply goes to team@{d.conversation ? ', and onto their conversation in Teacher Outreach' : ''}.</p>}
      <div className="ob-mail"><b>{fillCopy(copy, 'invite_subject', { first })}</b><p>Welcome, {first}</p>{fillCopy(copy, 'invite_body', { first }).split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>)}<span className="ob-btn">Start onboarding</span><p className="sub">The link works for 7 days.</p></div>
      <span className="ob-acts">
        <button className="chip" disabled={!!busy} onClick={test}>{busy === 'test' ? 'Sending…' : 'Send me a test'}</button>
        <button className="chip primary" disabled={!!busy || !name.trim()} onClick={send}>{busy === 'send' ? 'Sending…' : d.sent ? 'Send it again' : 'Send onboarding invitation'}</button>
      </span>
      <p className="sub">The test comes to you with these words; its button opens this preview, and {first} gets nothing.</p>
    </section>
  );
}

// "They've already confirmed" (Dec 19 2026): for a teacher who said yes by email or in person, recorded on their conversation in Teacher Outreach.
// Their reminders don't wait on it, or on onboarding: they go to everyone named on a session. Shown here so nobody has to wonder.
function Confirm({ d, email, first, name, onDone, setErr }) {
  const [busy, setBusy] = useState(false);
  const sessions = (d.data.offerings || []).flatMap(o => o.sessions || []).filter(x => x.date).sort((a, b) => a.date.localeCompare(b.date));
  const go = async () => {
    setBusy(true); setErr('');
    try { const j = await post({ action: 'confirm', email, name }); await onDone(j.message); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <section className="ob-card ob-confirm">
      <h3>Confirmed, and their reminders</h3>
      <p className="sub">{d.confirmed ? `${first} has said yes (it’s on their conversation in Teacher Outreach).` : `If ${first} has already said yes by email or in person, record it here: Teacher Outreach then shows them as confirmed, whether or not they finish onboarding.`}</p>
      {!d.confirmed && <p><button type="button" className="chip primary" disabled={busy || !sessions.length || !name} onClick={go}>{busy ? 'Saving…' : `${first} has already confirmed`}</button></p>}
      {sessions.length ? <><p className="sub">Their reminders go a week before, the day before and the day of each session, at 8am ET, with the Zoom link. They don’t wait for onboarding.</p>
        <ul className="ob-chk">{sessions.slice(0, 6).map(x => <li key={x.id} className="ok"><i aria-hidden="true">✓</i><span>{x.title} · {day(x.date + 'T12:00:00Z')}{x.zoom_link ? '' : ' · no Zoom link yet'}</span></li>)}</ul></>
        : <p className="sub">They aren’t on any upcoming session, so no reminders go yet.</p>}
    </section>);
}

// Preview › Their emails: every email they'll get, as it will arrive, in the words being edited (saved or not)
function MailPreview({ email, name, copy, by, edit }) {
  const [mails, setMails] = useState(null), [i, setI] = useState(0), [err, setErr] = useState('');
  useEffect(() => {
    let live = true; setErr('');
    post({ action: 'mails', email, name, copy, by }).then(j => { if (live) setMails(j.mails || []); }).catch(e => { if (live) setErr(e.message); });
    return () => { live = false; };
  }, [email, name, copy, by]);
  if (err) return <p className="hint err" role="alert">{err}</p>;
  if (!mails) return <p className="ops-empty">Putting their emails together…</p>;
  const m = mails[Math.min(i, mails.length - 1)];
  return (
    <section className="ob-mailview" aria-label="Their emails">
      <ol className="ob-maillist">{mails.map((x, n) => (
        <li key={x.key} className={`${n === i ? 'cur ' : ''}${x.sends ? '' : 'na'}`}>
          <button type="button" onClick={() => setI(n)} aria-current={n === i ? 'true' : undefined}><b>{x.label}</b><span className="sub">{x.sends ? x.when : `Not sent to them: ${x.why}`}</span></button>
        </li>))}</ol>
      <div className="ob-mailbox">
        <div className="ob-bar"><span><b>{m.subject}</b><span className="sub"> · {m.sends ? m.when : `not sent to them: ${m.why}`}</span></span>
          <button type="button" className="chip" onClick={() => edit(m.key === 'invite' ? 'invite' : 'mails')}>Edit the words</button></div>
        <iframe title={`Email: ${m.label}`} className="ob-mailframe" sandbox="" srcDoc={`<!doctype html><meta charset="utf-8"><body style="margin:0">${m.html}</body>`} />
      </div>
    </section>);
}

// What is particular to this teacher on the agreement and Circle steps
function ThisTeacher({ stepKey }) {
  if (stepKey === 'agreement') return (
    <section className="ob-card"><h3>For this teacher</h3>
      <p className="sub">They haven’t signed an agreement yet, so they read and sign the General Teaching Agreement here, before their bio. It lists their current offerings, each with the fee and session length you set below; where no fee is set, it reads “as agreed with EP in writing”. Jacob countersigns automatically and the signed copy is archived with their invitations, with a line for each fee so Payroll pays it.</p>
      <p className="sub">Teachers who signed an agreement with their invitation skip this step, and so do staff and contractors on the Team tab. To change the wording, add a row named “General Teaching Agreement” in <a href="/ops/settings?view=templates&s=contracts">Settings → Contracts</a>.</p>
    </section>);
  if (stepKey === 'promote') return (
    <section className="ob-card"><h3>For this teacher</h3>
      <p className="sub">Promotion is optional for them: the pictures and the wording above, to share with their own audience if they like. Not every teacher promotes, so leave this step out for anyone it doesn’t suit. The pictures and wording are saved for the whole program; leaving the step out is just for this teacher.</p>
    </section>);
  return <section className="ob-card"><h3>For this teacher</h3><p className="sub">Teaching space shows where they teach: their Zoom link (or that it’s on its way), and, where it’s on, their Circle space, which onboarding gives them access to. Circle is on by default for its tracks (Sādhana School, SSWW, seasonal) and can be switched on for any offering whose Circle space is set up. Check and send says whether each one has a Circle space to give them.</p></section>;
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
const MAIL_OF = k => /^remind_/.test(k) ? 'remind' : k.replace(/_(subject|body)$/, '').replace(/_mail$/, '');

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
// New or returning (Dec 19 2026, Jake: you can't always tell from what we hold): Welcome says "Welcome back" to a returning teacher
function Returning({ d, email, reload, setMsg, setErr, first }) {
  const data = d.data, [busy, setBusy] = useState('');
  const set = async value => {
    setBusy(value || 'auto'); setErr('');
    try { const j = await post({ action: 'returning', email, name: d.name || data.nameGuess || '', value }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const guess = data.onFile ? 'returning (we hold a bio for them)' : 'new (we hold no bio for them)';
  return (
    <section className="ob-card">
      <h3>New or returning?</h3>
      <div className="ob-views ob-mode" role="radiogroup" aria-label={`Is ${first} new or returning?`}>
        <button type="button" role="radio" aria-checked={!data.returning} className={!data.returning ? 'on' : ''} disabled={!!busy} onClick={() => set('new')}>{busy === 'new' ? 'Saving…' : 'New teacher'}</button>
        <button type="button" role="radio" aria-checked={!!data.returning} className={data.returning ? 'on' : ''} disabled={!!busy} onClick={() => set('returning')}>{busy === 'returning' ? 'Saving…' : 'Returning teacher'}</button>
      </div>
      <p className="sub">{data.returningSet ? <>Set by the team. <button type="button" className="ob-linkbtn" disabled={!!busy} onClick={() => set('')}>Work it out from what we hold instead</button> (that would say {guess}).</> : `Worked out from what we hold: ${guess}. Choose if that’s wrong.`} A returning teacher is welcomed back; a new one gets the first-time welcome. Their bio step works from whatever we hold either way.</p>
    </section>);
}

// Terms for a talk (Dec 19 2026): the fee, how long it is and whether there's a Q&A. A teacher giving a talk inside a program confirms these in
// onboarding instead of the full agreement; confirming files them on Faculty Invitations with the fee, for Payroll.
function TalkTerms({ t, raw, email, d, reload, setMsg, setErr }) {
  const start = () => ({ ...t.terms, qa: !!t.terms.qa });
  const [f, setF] = useState(start), [busy, setBusy] = useState('');
  const set = patch => setF(x => ({ ...x, ...patch }));
  const dirty = JSON.stringify(f) !== JSON.stringify(start());
  const name = d.data.onFile?.name || d.data.nameGuess || '', first = name.split(' ')[0] || 'They';
  const off = t.kind === 'offering';
  const save = async all => {
    if (all && !confirm(`Use these terms for everyone teaching in ${t.whole}?\n\nEach of them gets the same fee, length and Q&A. You can still change anyone’s afterwards.`)) return;
    setBusy(all ? 'all' : 'one'); setErr('');
    try { const j = await post({ action: 'terms', email, name, offering: t.key, terms: f, all, before: raw }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  return (
    <section className="ob-card ob-terms">
      <h3>{off ? 'Fee and session length' : `Terms for ${first}’s talk`}<span className="sub"> · {t.title}{t.whole ? `, ${t.whole}` : ''}</span></h3>
      <p className="sub">{off ? 'Written into their agreement next to this offering. ' : 'Instead of the full teaching agreement, they confirm these by typing their name. '}{t.from === 'invitation' ? 'The fee comes from their invitation; ' : ''}{off ? 'Signing files the fee on Faculty Invitations, so Payroll pays it.' : 'Confirming files them on Faculty Invitations with the fee, so Payroll pays it.'}</p>
      <div className="ob-terms-grid">
        <label>Fee ($)<input inputMode="decimal" value={f.fee} onChange={e => set({ fee: e.target.value })} placeholder="e.g. 300" /></label>
        <label>Paid<select value={f.unit} onChange={e => set({ unit: e.target.value })}><option value="flat">{off ? 'for the whole offering' : 'for the talk'}</option><option value="session">per session</option></select></label>
        <label>{off ? 'Each session (minutes)' : 'Length (minutes)'}<input inputMode="numeric" value={f.minutes} onChange={e => set({ minutes: e.target.value })} placeholder="e.g. 60" /></label>
      </div>
      <div className="ob-terms-qa" role="radiogroup" aria-label="Q&A">
        <span>Q&amp;A</span>
        <label><input type="radio" name={`qa-${t.key}`} checked={!f.qa} onChange={() => set({ qa: false, qa_minutes: '' })} /> No Q&amp;A</label>
        <label><input type="radio" name={`qa-${t.key}`} checked={f.qa} onChange={() => set({ qa: true })} /> Yes, about</label>
        <input aria-label="Q&A minutes" className="ob-terms-min" inputMode="numeric" disabled={!f.qa} value={f.qa_minutes} onChange={e => set({ qa_minutes: e.target.value })} placeholder="15" /> <span className="sub">minutes, within the length</span>
      </div>
      <label className="ob-terms-note">Anything else they should know (optional)<textarea rows={2} value={f.note} onChange={e => set({ note: e.target.value })} placeholder="e.g. Please send your slides two days before" /></label>
      <span className="ob-acts">
        <button type="button" className="chip primary" disabled={!!busy || !dirty} onClick={() => save(false)}>{busy === 'one' ? 'Saving…' : 'Save'}</button>
        {t.whole && <button type="button" className="chip" disabled={!!busy} onClick={() => save(true)}>{busy === 'all' ? 'Saving…' : `Use for everyone in ${t.whole}`}</button>}
        {dirty && <button type="button" className="chip" onClick={() => setF(start())}>Undo</button>}
      </span>
    </section>);
}

// Promo images for teachers to share (Dec 19 2026): groups, each with a heading, a description and its pictures, chosen from what's found for the
// program (Social Media › Media › Promo, and Ad creative marked for its campaign). Saved for the offering, so they hold for its whole program.
function PromoSets({ o, email, reload, setMsg, setErr }) {
  const found = o.promoFound || [], by = new Map(found.map(x => [x.id, x]));
  const start = () => (o.promoSets || (found.some(x => x.source === 'Media library') ? [{ title: '', text: '', ids: found.filter(x => x.source === 'Media library').map(x => x.id) }] : [])).map(g => ({ ...g, ids: [...g.ids] }));
  const startWords = () => (o.promoWords || []).map(w => ({ ...w }));
  const [sets, setSets] = useState(start), [on, setOn] = useState(o.promoOn !== false), [adding, setAdding] = useState(-1), [busy, setBusy] = useState(false);
  const [words, setWords] = useState(startWords);
  const dirty = JSON.stringify(sets) !== JSON.stringify(start()) || on !== (o.promoOn !== false) || JSON.stringify(words) !== JSON.stringify(startWords());
  const putW = (i, patch) => setWords(x => x.map((w, k) => k === i ? { ...w, ...patch } : w));
  const put = (i, patch) => setSets(x => x.map((g, k) => k === i ? { ...g, ...patch } : g));
  const move = (i, d) => setSets(x => { const y = [...x], j = i + d; if (j < 0 || j >= y.length) return x; [y[i], y[j]] = [y[j], y[i]]; return y; });
  const save = async () => {
    setBusy(true); setErr('');
    try { const j = await post({ action: 'promo', email, offering: o.key, sets, words, on, before: o.page?.onb_promo_sets || '' }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const name = o.whole || o.programName || o.title, sources = [...new Set(found.map(x => x.source))];
  return (
    <section className="ob-card ob-promoset">
      <h3>Pictures and wording to promote with{o.whole ? <span className="sub"> · {o.whole}</span> : null}</h3>
      <label className="ob-check"><input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} /> Offer these to everyone teaching in {name}</label>
      {on && <h4 className="ob-sub">Pictures</h4>}
      {!found.length ? on && <p className="sub">Nothing found for {name} yet. Put pictures in <a href="/ops/publish?view=library" target="_blank" rel="noreferrer">Social Media › Media › Promo</a> with the program “{name}”, or mark Ad creative pictures for its campaign, and they’re here to choose.</p> : on && <>
        <p className="sub">{found.length} pictures to choose from ({sources.join(' and ')}). Arrange them in groups, each with a heading and a description: what they’re for, where they fit. Teachers see the groups in this order.</p>
        {sets.map((g, i) => (
          <div key={i} className="ob-pgroup">
            <div className="ob-pgroup-head">
              <input aria-label={`Group ${i + 1}: heading`} placeholder="Heading, e.g. Countdown posts for Instagram" value={g.title} onChange={e => put(i, { title: e.target.value })} />
              <span className="ob-acts">
                <button type="button" className="chip" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move this group up">↑</button>
                <button type="button" className="chip" disabled={i === sets.length - 1} onClick={() => move(i, 1)} aria-label="Move this group down">↓</button>
                <button type="button" className="chip" onClick={() => setSets(x => x.filter((_, k) => k !== i))}>Remove group</button>
              </span>
            </div>
            <textarea rows={2} aria-label={`Group ${i + 1}: description`} placeholder="A sentence on what these are for, e.g. one a day from five days before" value={g.text} onChange={e => put(i, { text: e.target.value })} />
            <ul className="ob-pthumbs">{g.ids.map(id => by.get(id)).filter(Boolean).map(x => (
              <li key={x.id}><img src={x.url} alt={x.name} title={x.name} loading="lazy" /><button type="button" aria-label={`Remove ${x.name}`} onClick={() => put(i, { ids: g.ids.filter(y => y !== x.id) })}>×</button></li>))}</ul>
            {!g.ids.some(id => by.has(id)) && <p className="sub">No pictures in this group yet.</p>}
            <button type="button" className="chip" onClick={() => setAdding(adding === i ? -1 : i)}>{adding === i ? 'Done adding' : 'Add pictures'}</button>
            {adding === i && sources.map(src => (
              <div key={src} className="ob-pfrom"><span className="cap">{src === 'Media library' ? 'Promo (Social Media › Media)' : 'Ad creative'}</span>
                <ul className="ob-pthumbs">{found.filter(x => x.source === src && !g.ids.includes(x.id)).map(x => (
                  <li key={x.id}><button type="button" className="ob-padd" onClick={() => put(i, { ids: [...g.ids, x.id] })} title={`Add ${x.name}`}><img src={x.url} alt={x.name} loading="lazy" /><span>+ Add</span></button></li>))}</ul>
              </div>))}
          </div>))}
        <p><button type="button" className="chip" onClick={() => { setSets(x => [...x, { title: '', text: '', ids: [] }]); setAdding(sets.length); }}>+ Add a group</button></p>
      </>}
      {on && <>
        <h4 className="ob-sub">Wording</h4>
        <p className="sub">{o.promoWordsSaved ? 'Versions they can copy as they are, or make their own.' : `Proposed from ${name}’s name, dates and page. Change them, add your own or remove any, then save.`}</p>
        {words.map((w, i) => (
          <div key={i} className="ob-pgroup">
            <div className="ob-pgroup-head">
              <input aria-label={`Version ${i + 1}: what it’s for`} placeholder="What it’s for, e.g. Instagram caption" value={w.label} onChange={e => putW(i, { label: e.target.value })} />
              <span className="ob-acts"><button type="button" className="chip" onClick={() => setWords(x => x.filter((_, k) => k !== i))}>Remove</button></span>
            </div>
            <textarea rows={4} aria-label={`Version ${i + 1}: the words`} value={w.text} onChange={e => putW(i, { text: e.target.value })} />
          </div>))}
        <p><button type="button" className="chip" onClick={() => setWords(x => [...x, { label: '', text: '' }])}>+ Add a version</button></p>
      </>}
      <span className="ob-acts"><button type="button" className="chip primary" disabled={busy || !dirty} onClick={save}>{busy ? 'Saving…' : `Save for all of ${name}`}</button>
        {dirty && <button type="button" className="chip" onClick={() => { setSets(start()); setWords(startWords()); setOn(o.promoOn !== false); setAdding(-1); }}>Undo</button>}</span>
    </section>);
}

// One offering's settings, saved for the offering (or, for a talk inside a larger program, for the whole program: everyone teaching in it)
// The Zoom link for an offering's sessions, added or changed right here (Dec 19 2026, Jake: "a place to add or update the zoom link"). It saves
// through the program page's own Zoom save (app/api/ops/zoom, action "set"): every coming session of the program that had the old link (or
// none) gets the new one, so the teacher's onboarding, their reminder emails and the program page all carry it. Sessions with links of their
// own (one meeting each) are changed on the program page instead.
function ZoomField({ o, reload, setMsg, setErr }) {
  const sessions = (o.sessions || []).filter(x => x.sched_id), links = [...new Set(sessions.map(x => x.zoom_link).filter(Boolean))];
  const cur = links.length === 1 ? links[0] : '';
  const [val, setVal] = useState(cur), [open, setOpen] = useState(!cur), [busy, setBusy] = useState(false);
  if (!sessions.length) return null;
  if (links.length > 1) return <span className="sub">Each session has its own Zoom link. Change them on the <a href="/ops/programs">program page</a> under Links.</span>;
  const save = async () => {
    const url = val.trim();
    if (!/^https:\/\/\S+$/.test(url)) return setErr('Paste the full Zoom link, starting https://');
    setBusy(true); setErr('');
    const res = await fetch('/api/ops/zoom', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set', id: sessions[0].sched_id, link: url, before: cur }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t save the Zoom link. Try again shortly.');
    setMsg(`Zoom link: ${j.message || 'Saved.'} It goes in their onboarding and reminder emails.`); setOpen(false); await reload();
  };
  return open
    ? <div className="ob-zoom"><input type="text" inputMode="url" value={val} placeholder="Paste the Zoom link" aria-label="Zoom link" onChange={e => setVal(e.target.value)} />
        <button type="button" className="chip primary" disabled={busy || !val.trim() || val.trim() === cur} onClick={save}>{busy ? 'Saving…' : 'Save link'}</button>
        {cur && <button type="button" className="chip" disabled={busy} onClick={() => { setVal(cur); setOpen(false); }}>Cancel</button>}
        <span className="sub">{o.whole ? `Saved on every coming session of ${o.whole} that uses this link.` : 'Saved on its sessions.'}</span></div>
    : <div className="ob-zoom"><a href={cur} target="_blank" rel="noreferrer">{cur}</a><button type="button" className="chip" onClick={() => setOpen(true)}>Change</button></div>;
}

// The program name, what they owe and their teaching space can be saved just for this teacher (Dec 19 2026, Jake: "I don't want to save for all
// of open sessions or all of practicum, I just want to save for this"), or for everyone teaching in the program; the course page part is the program's.
function OfferingSetup({ o, email, d, reload, setMsg, setErr, parts = ['program', 'page', 'space', 'owe'] }) {
  const show = x => parts.includes(x), canJust = !show('page');
  const name = d?.data.onFile?.name || d?.data.nameGuess || '', first = name.split(' ')[0] || 'them';
  const [busyJust, setBusyJust] = useState('');
  const saveJust = async reset => {
    setBusyJust(reset ? 'reset' : 'just'); setErr('');
    const mine = reset ? {} : { ...(show('program') ? { program: f.program } : {}), ...(show('owe') ? { drop: f.drop } : {}), ...(show('space') ? { zoom: f.zoom, circle: f.circle } : {}) };
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'offering', email, name, offering: o.key, ...(reset ? { reset: true } : { just: true, ...mine }), offerRaw: d?.data.offerRaw || '' }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusyJust('');
    if (!res?.ok) return setErr(j.error || 'Couldn’t save that.');
    setMsg(j.message); await reload();
  };
  const from = { program: o.programName || '', page_url: o.pageUrl || '', circle: !!o.circle, zoom: o.zoom !== false, drop: o.dropped || [], mode: o.mode || 'course', titles: (o.titleOptions || []).join('\n') };
  const [f, setF] = useState(from), [busy, setBusy] = useState(false), [own, setOwn] = useState(!!o.pageUrl);
  const all = o.allDeliverables || [], keep = t => !f.drop.includes(t);
  const dirty = JSON.stringify({ ...f, page_url: own ? f.page_url : '' }) !== JSON.stringify(from);
  const holds = o.whole || o.title, session = f.mode === 'session';
  const save = async () => {
    setBusy(true); setErr('');
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'offering', email, offering: o.key, ...f, page_url: own ? f.page_url : '',
      before: { onb_program: from.program, onb_page_url: from.page_url, onb_drop: from.drop.join(' | ') } }) }).catch(() => null);
    const j = await res?.json().catch(() => ({})) || {};
    setBusy(false);
    if (!res?.ok) return setErr(j.error || 'Couldn’t save that.');
    setMsg(j.message); await reload();
  };
  const now = o.sessionNow;
  return (
    <section className="ob-card ob-setup">
      <h3>{o.whole ? <>{o.whole}<span className="sub"> · {o.talk || o.title}</span></> : o.title}</h3>
      {show('program') && <label className="ob-f"><span className="cap">Program, as they see it</span>
        <input value={f.program} placeholder={o.whole || o.scopeName || scopeLabel(o.scope)} onChange={e => setF({ ...f, program: e.target.value })} />
        <span className="sub">Blank shows “{o.whole || o.scopeName || scopeLabel(o.scope)}”.</span></label>}
      {show('page') && <div className="ob-f"><span className="cap">What they write</span>
        <div className="ob-views ob-mode" role="radiogroup" aria-label="What they write">
          <button type="button" role="radio" aria-checked={!session} className={!session ? 'on' : ''} onClick={() => setF({ ...f, mode: 'course' })}>Their course</button>
          <button type="button" role="radio" aria-checked={session} className={session ? 'on' : ''} onClick={() => setF({ ...f, mode: 'session' })}>Their session</button>
        </div>
        {session ? <>
          <span className="sub">They give just the title and description of the session they teach{o.whole ? ` within ${o.whole}` : ''}, starting from what’s there now. What they send, with a new bio or headshot, goes on the {o.whole || 'program'} landing page{now?.page ? <> (<a href={`https://www.embodiedphilosophy.com/lp/${now.page}`} target="_blank" rel="noreferrer">/lp/{now.page}</a>)</> : ''} and in the schedule.</span>
          {now && <div className="ob-now"><span className="cap">Now</span><b>{now.title || 'No title yet'}</b>{now.text ? <p>{now.text}</p> : <p className="sub">No description yet.</p>}</div>}
          <label className="ob-f"><span className="cap">Title options, for a teacher with no title yet</span>
            <textarea rows={4} value={f.titles} placeholder={'One per line'} onChange={e => setF({ ...f, titles: e.target.value })} />
            <span className="sub">{now?.title && !/^(tbd|tba)\b/i.test(now.title) ? `This teacher has a title already, so they edit it. These are offered to anyone teaching in ${holds} who has none yet.` : 'They choose one of these, or propose their own.'}</span></label>
          <label className="ob-check"><input type="checkbox" checked={own} onChange={e => setOwn(e.target.checked)} /> The program’s landing page</label>
          {own && <input value={f.page_url} placeholder="https://www.embodiedphilosophy.com/lp/…" onChange={e => setF({ ...f, page_url: e.target.value })} />}
        </> : <>
          <label className="ob-check"><input type="radio" name={`pg-${o.key}`} checked={!own} onChange={() => setOwn(false)} /> They write it in onboarding</label>
          <label className="ob-check"><input type="radio" name={`pg-${o.key}`} checked={own} onChange={() => setOwn(true)} /> It has a page already</label>
          {own && <input value={f.page_url} placeholder="https://www.embodiedphilosophy.com/lp/…" onChange={e => setF({ ...f, page_url: e.target.value })} />}
          {own && <span className="sub">Their two course page steps are skipped, and they’re shown this link instead.</span>}</>}</div>}
      {show('space') && <div className="ob-f"><span className="cap">Teaching space</span>
        <label className="ob-check"><input type="checkbox" checked={f.zoom} onChange={e => setF({ ...f, zoom: e.target.checked })} /> Their Zoom link <span className="sub">{(o.sessions || []).some(x => x.zoom_link) ? '(shown in onboarding)' : '(no link yet: they’re told it’s coming)'}</span></label>
        <ZoomField o={o} reload={reload} setMsg={setMsg} setErr={setErr} />
        <label className="ob-check"><input type="checkbox" checked={f.circle} onChange={e => setF({ ...f, circle: e.target.checked })} /> A Circle space <span className="sub">{o.circleTrack ? '(onboarding gives them access)' : '(not usual for this track: set up its Circle space first)'}</span></label>
        <span className="sub">Untick both and the Teaching space step isn’t shown. Their reminder emails carry the Zoom link either way.</span>
</div>}
      {show('owe') && <div className="ob-f"><span className="cap">What they owe us</span>
        {all.length ? all.map(t => <label key={t.task} className="ob-check"><input type="checkbox" checked={keep(t.task)} onChange={e => setF({ ...f, drop: e.target.checked ? f.drop.filter(x => x !== t.task) : [...f.drop, t.task] })} /> {t.task}</label>)
          : <span className="sub">Nothing, for this track.</span>}
        <span className="sub">Untick what you don’t need: it leaves their onboarding and dashboard, and no task, reminder or slides request asks for it.{own && !session ? ' With a page already, the title and email blurbs aren’t asked for either.' : ''}</span></div>}
      {canJust ? <>
        <span className="ob-acts"><button type="button" className="chip primary" disabled={!!busyJust || busy || !dirty} onClick={() => saveJust(false)}>{busyJust === 'just' ? 'Saving…' : `Save just for ${first}`}</button>
          <button type="button" className="chip" disabled={!!busyJust || busy || !dirty} onClick={save}>{busy ? 'Saving…' : 'Save for everyone teaching in it'}</button>
          {dirty && <button type="button" className="chip" onClick={() => setF(from)}>Undo</button>}</span>
        <p className="sub">{o.ownSet ? <>Set just for {first}; everyone else in {holds} keeps its own settings. <button type="button" className="ob-linkbtn" disabled={!!busyJust} onClick={() => saveJust(true)}>{busyJust === 'reset' ? 'Saving…' : `Use the program’s settings for ${first} again`}</button></> : `${first === 'them' ? 'They follow' : `${first} follows`} the settings for ${holds} until you save something just for ${first === 'them' ? 'them' : first}.`}</p>
      </> : <>
        <span className="ob-acts"><button type="button" className="chip primary" disabled={busy || !dirty || (own && !f.page_url.trim())} onClick={save}>{busy ? 'Saving…' : o.whole ? `Save for all of ${o.whole}` : 'Save for this offering'}</button>
          {dirty && <button type="button" className="chip" onClick={() => { setF(from); setOwn(!!o.pageUrl); }}>Undo</button>}</span>
        <p className="sub">Saved for {holds}, so it holds for everyone teaching in it.</p>
      </>}
    </section>);
}

// What they're signed up for (Dec 19 2026, Jake: "itemize what Mary is signed up for as a tickable set of choices"): tick what this onboarding
// is about. Unticked ones are left out of their onboarding only; they still teach them and get their reminders.
function SignedUp({ email, d, first, reload, setMsg, setErr }) {
  const list = d.data.allOfferings || [];
  const [busy, setBusy] = useState(''), [want, setWant] = useState({});   // want: ticks shown at once, while saving
  if (!list.length) return null;
  // One item per request: offerings sharing a group (one workshop in two sessions) are ticked, filled in and saved together
  const items = [...new Set(list.map(x => x.group || x.key))].map(g => list.filter(x => (x.group || x.key) === g));
  const isOn = x => want[x.key] ?? x.on;
  const name = d.data.onFile?.name || d.data.nameGuess || '';
  const tick = async (keys, on) => {
    setBusy(keys[0]); setErr(''); setWant(w => ({ ...w, ...Object.fromEntries(keys.map(k => [k, on])) }));
    const ons = list.filter(x => keys.includes(x.key) ? on : isOn(x)).map(x => x.key);
    try { const j = await post({ action: 'pick', email, name, on: ons, offerRaw: d.data.offerRaw || '' }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setWant({}); setBusy('');
  };
  const regroup = async (keys, mode) => {
    setBusy(keys[0]); setErr('');
    try { const j = await post({ action: 'group', email, name, keys, mode, offerRaw: d.data.offerRaw || '' }); setMsg(j.message); await reload(); } catch (e) { setErr(e.message); }
    setBusy('');
  };
  const day = v => new Date(`${v}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const when = x => x.end && x.end !== x.start ? `${day(x.start)} to ${day(x.end)}` : day(x.start);
  const singles = items.filter(it => it.length === 1).map(it => it[0]);
  return (
    <section className="ob-card"><h3>What {first} is signed up for</h3>
      <p className="sub">Tick what this onboarding is about. Each one ticked opens below, filled in from what we have, for you to change. {first} still gets reminders for everything, ticked or not.</p>
      {items.map(it => {
        const x = it[0], keys = it.map(y => y.key), on = it.some(isOn), saving = busy === keys[0];
        return (
          <div key={keys.join()} className="ob-f">
            <label className="ob-check"><input type="checkbox" checked={on} disabled={!!busy} onChange={e => tick(keys, e.target.checked)} />
              <span><b>{x.title}</b><span className="sub">{it.length > 1 ? ` · one request in ${it.length} parts` : `${x.whole ? ` · ${x.whole}` : ''} · ${when(x)}${x.sessions > 1 ? ` · ${x.sessions} sessions` : ''}`}{saving ? ' · saving…' : ''}</span></span></label>
            {it.length > 1 && <span className="sub">{it.map(y => `${y.whole || y.title} · ${when(y)}`).join('; ')}. <button type="button" className="ob-linkbtn" disabled={!!busy} onClick={() => regroup(keys, 'apart')}>Treat these separately</button></span>}
            {it.length === 1 && singles.length > 1 && <span className="sub">
              <select aria-label={`Put ${x.title} together with`} value="" disabled={!!busy} onChange={e => e.target.value && regroup([x.key, e.target.value], 'join')}>
                <option value="">Part of the same request as…</option>
                {singles.filter(y => y.key !== x.key).map(y => <option key={y.key} value={y.key}>{y.title}{y.whole ? ` (${y.whole})` : ''} · {when(y)}</option>)}
              </select></span>}
          </div>);
      })}
    </section>);
}

// One thing they're signed up for, as one request (Dec 19 2026): the title and description they read (their teaching assignment, filled in from
// the course page, the session as it stands or the schedule), the program as they see it, what they owe and documents to read. Just for them.
// os: the offerings of one request (one workshop in two sessions), filled in from the first and saved alike on each
function ItemForm({ os, email, d, first, reload, setMsg, setErr }) {
  const o = os[0], a = o.assignment || {}, many = os.length > 1;
  const start = () => ({
    title: a.summary || o.page?.title || o.sessionNow?.title || o.talk || o.title,
    description: a.description || o.page?.summary || o.sessionNow?.text || o.summary || '',
    program: o.programName || '', drop: [...(o.dropped || [])], docs: (a.docs || []).map(x => ({ ...x })),
  });
  const [f, setF] = useState(start), [busy, setBusy] = useState(''), fileRef = useRef(null);
  const dirty = JSON.stringify(f) !== JSON.stringify(start());
  const all = [...new Map(os.flatMap(x => x.allDeliverables || []).map(t => [t.task, t])).values()];
  const add = async e => {
    const files = [...(e.target.files || [])]; e.target.value = '';
    if (!files.length) return;
    setBusy('upload'); setErr('');
    try {
      const got = [];
      for (const file of files) {
        const blob = await upload(`assignments/${o.key.replace(/[^a-z0-9-]+/gi, '-')}/${file.name}`, file, { access: 'public', handleUploadUrl: '/api/teach/upload' });
        got.push({ name: file.name.replace(/\.[a-z0-9]+$/i, ''), url: blob.url });
      }
      setF(x => ({ ...x, docs: [...x.docs, ...got] }));
    } catch (err) { setErr(`Upload didn’t work: ${err.message}`); }
    setBusy('');
  };
  const save = async () => {
    setBusy('save'); setErr('');
    try { const j = await post({ action: 'item', email, name: d.data.onFile?.name || d.data.nameGuess || '', offering: o.key, offerings: os.map(x => x.key), ...f, offerRaw: d.data.offerRaw || '' }); setMsg(j.message); await reload(); } catch (err) { setErr(err.message); }
    setBusy('');
  };
  return (
    <section className="ob-card ob-setup">
      <h3>{o.talk || o.title}<span className="sub"> · {many ? os.map(x => x.whole || x.title).join(' + ') : o.whole || o.scopeName || scopeLabel(o.scope)}</span></h3>
      {many && <p className="sub">One request in {os.length} parts: {os.map(x => `${x.whole || x.title} (${(x.sessions || []).map(y => y.date).join(', ')})`).join('; ')}. {first} sees it as one item with every session.</p>}
      <label className="ob-f"><span className="cap">Program, as {first} sees it</span>
        <input value={f.program} placeholder={many ? os.map(x => x.whole || x.title).join(' + ') : o.whole || o.scopeName || scopeLabel(o.scope)} onChange={e => setF({ ...f, program: e.target.value })} /></label>
      <label className="ob-f"><span className="cap">Title</span>
        <input value={f.title} maxLength={300} onChange={e => setF({ ...f, title: e.target.value })} /></label>
      <label className="ob-f"><span className="cap">Description</span>
        <textarea rows={5} value={f.description} maxLength={4000} placeholder="What it is, who will be there, what to prepare…" onChange={e => setF({ ...f, description: e.target.value })} /></label>
      <div className="ob-f"><span className="cap">Documents to read</span>
        {f.docs.map((x, i) => (
          <div key={x.url} className="ob-zoom">
            <input aria-label="Document name" value={x.name} onChange={e => setF({ ...f, docs: f.docs.map((y, j) => j === i ? { ...y, name: e.target.value } : y) })} />
            <a className="chip" href={x.url} target="_blank" rel="noreferrer">Open</a>
            <button type="button" className="chip" onClick={() => setF({ ...f, docs: f.docs.filter((_, j) => j !== i) })}>Remove</button>
          </div>))}
        <input ref={fileRef} type="file" multiple hidden accept=".pdf,.doc,.docx,.pptx,.txt,.jpg,.jpeg,.png,.mp3,.m4a" onChange={add} />
        <span className="ob-acts"><button type="button" className="chip" disabled={!!busy} onClick={() => fileRef.current?.click()}>{busy === 'upload' ? 'Uploading…' : 'Upload documents'}</button></span></div>
      {all.length > 0 && <div className="ob-f"><span className="cap">What {first} owes us</span>
        {all.map(t => <label key={t.task} className="ob-check"><input type="checkbox" checked={!f.drop.includes(t.task)} onChange={e => setF({ ...f, drop: e.target.checked ? f.drop.filter(x => x !== t.task) : [...f.drop, t.task] })} /> {t.task}</label>)}</div>}
      <span className="ob-acts"><button type="button" className="chip primary" disabled={!!busy || !dirty} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
        {dirty && <button type="button" className="chip" onClick={() => setF(start())}>Undo</button>}</span>
      <p className="sub">Just for {first}: everyone else teaching in {os.map(x => x.whole || x.title).join(' or ')} is unchanged.</p>
    </section>);
}
