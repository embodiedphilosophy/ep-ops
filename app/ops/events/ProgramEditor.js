'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { CADENCES, PARENTS, sessionDates, seriesSlug } from '@/lib/ops/programs';
import { WINDOWS, defaultLaunch, workStarts, weeksToLaunch } from '@/lib/ops/plan';
import { useHourEmails, HourEmail, HourBar } from '../programs/SessionsTable';
import FacultyPicker from '../programs/FacultyPicker';
import AskTeacher from '../programs/AskTeacher';
import { describe, partStarts } from '@/lib/ops/programtemplates';

const post = async body => {
  const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await res?.json().catch(() => ({}));
  return res?.ok ? j : { error: j?.error || 'Couldn’t save. Try again.', errors: j?.errors };
};
const short = d => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';

// Programming → "+ Add program": a course, certificate or season of several sessions in one go.
// Every session becomes its own row on the Schedule (so reminders, tasks, Circle and the website work as
// they do today), tied together by one series name.
// initial: an idea from Ads › Audience insights opens the form already filled in with its title, school and track ({ name, parent, track }); a person still checks it and saves it as usual
export function AddProgram({ tracks, kinds = [], past = [], templates = [], initial = null, label = 'Add a program', secondary = false, focusFrom = false, inline = false }) {
  const router = useRouter();
  const [open, setOpen] = useState(!!initial || inline);
  const [f, setF] = useState({ template: '', name: initial?.name || '', parent: initial?.parent || '', track: tracks.includes(initial?.track) ? initial.track : '', start: '', count: 8, every: 'weekly', time: '', teachers: '', emails: '', course_host: '', website: true, series: '', copyFrom: '', launch_date: '', window: '', kind: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mode0, setMode] = useState('');
  const tpl = templates.find(x => x.id === f.template);
  const delTpl = async () => { if (!window.confirm(`Delete the template “${tpl.name}”? Programs already made from it stay as they are.`)) return; const j = await post({ action: 'template-delete', id: tpl.id }); if (j.error) return setErr(j.error); setOpen(false); router.refresh(); };
  const set = k => e => setF(s => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  if (!open) return <button className={secondary ? 'ph-btn' : label === 'Add a program' ? 'chip primary' : 'ph-btn primary'} onClick={() => setOpen(true)}>{label}</button>;
  // Who's teaching? Courses, workshops and guest lectures wait on one teacher's yes; fixed formats are set up now and filled later
  const suggested = !tpl && ['EVENT', 'SSWW'].includes(String(f.track).toUpperCase()) ? 'invite' : 'later', mode = tpl && mode0 === 'invite' ? 'later' : mode0 || suggested;
  const n = Math.max(0, Math.min(60, Number(f.count) || 0));
  const dates = f.start && n ? sessionDates(f.start, n, f.every) : [];
  const launch = f.launch_date || (f.start ? defaultLaunch(f.start) : ''), win = Number(f.window) || 3;
  const slug = seriesSlug(f.series || (f.name && f.start ? `${f.name}-${f.start.slice(0, 7)}` : ''));
  const save = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    if (mode === 'hand' && !f.teachers.trim()) { setBusy(false); return setErr('Add the teacher’s name, so reminders and onboarding know who they are'); }
    if (mode === 'invite') {
      const j = await post({ action: 'pencil', name: f.name, parent: f.parent, track: f.track, start: f.start, count: n, every: f.every, time: f.time });
      setBusy(false);
      if (j.error) return setErr(j.error);
      setOpen(false); router.push(`/ops/teachers?view=invitations&for=${encodeURIComponent('pencil:' + j.id)}`); router.refresh(); return;
    }
    const j = await post({ action: 'create', ...f, template: f.template || '', launch_date: launch, window: f.window ? Number(f.window) : '', ...(mode === 'later' ? { teachers: '', emails: '' } : {}), count: n, series: slug });
    setBusy(false);
    if (j.error) return setErr(j.error);
    setOpen(false); router.push(`/ops/programs/${encodeURIComponent(j.key)}${inline ? '?step=2' : '?tab=sessions'}`); router.refresh();
  };
  return (
    <form className="ops-edit ops-add ops-program-add" onSubmit={save}>
      <p className="ops-edit-title">New program</p>
      <p className="hint">A course, certificate or season with several sessions. You’ll name each module next.</p>
      {(past.length > 0 || templates.length > 0) && <div className="row"><label htmlFor="pg-from">Start from</label>
        <select id="pg-from" autoFocus={focusFrom} value={f.template ? `tpl:${f.template}` : f.copyFrom} onChange={e => {
          const v = e.target.value, t = v.startsWith('tpl:') ? templates.find(x => x.id === v.slice(4)) : null, p = t ? null : past.find(x => x.series === v);
          setF(s => ({ ...s, copyFrom: p ? v : '', template: t ? t.id : '', ...(p ? { name: s.name || p.name, track: s.track || p.track, count: p.count } : {}),
            ...(t ? { track: t.track || s.track, parent: t.parent || s.parent, count: t.count, every: t.every, time: t.time || s.time } : {}) })); }}>
          <option value="">A blank program</option>
          {templates.length > 0 && <optgroup label="Templates">{templates.map(t => <option key={t.id} value={`tpl:${t.id}`}>{t.name}</option>)}</optgroup>}
          {past.length > 0 && <optgroup label="Earlier programs">{past.map(p => <option key={p.series} value={p.series}>{p.label}</option>)}</optgroup>}
        </select>
        {tpl ? <span className="hint">{tpl.note ? `${tpl.note} ` : ''}{describe(tpl)}. Fills in the sessions, module titles and Program Details; you give it a title and dates. <button type="button" className="pg-tpl-del" onClick={delTpl}>Delete this template</button></span>
          : <span className="hint">Copies its module titles and descriptions (and teachers, emails, host and time where you leave them blank). Give it new dates below.</span>}</div>}
      <div className="row"><label htmlFor="pg-name">Title</label><input id="pg-name" value={f.name} onChange={set('name')} placeholder="e.g. Christian Mysticism: A Learning Pathway" required maxLength={100} /></div>
      <div className="row"><label htmlFor="pg-parent">Part of</label><input id="pg-parent" list="pg-parents" value={f.parent} onChange={set('parent')} placeholder="e.g. Wisdom School (or leave blank)" maxLength={60} />
        <span className="hint">The school or program it falls under.</span></div>
      <datalist id="pg-parents">{PARENTS.map(x => <option key={x} value={x} />)}</datalist>
      <div className="row"><label htmlFor="pg-track">Track</label>
        <select id="pg-track" value={f.track} onChange={set('track')} required><option value="">Choose…</option>{tracks.map(t => <option key={t}>{t}</option>)}</select>
        <span className="hint">Sets the task templates and track defaults each session uses.</span></div>
      {kinds.length > 0 && (
        <div className="row"><label htmlFor="pg-kind">Workflow</label>
          <select id="pg-kind" value={f.kind} onChange={set('kind')}><option value="">The track’s own</option>{kinds.map(k => <option key={k.key} value={k.key}>{k.name}</option>)}</select>
          <span className="hint">Its tasks come from this kind’s workflow (Tasks &amp; Workflows), all made as soon as it’s saved.</span></div>
      )}
      <div className="row"><label htmlFor="pg-start">First session</label><input id="pg-start" type="date" value={f.start} onChange={set('start')} required /></div>
      {tpl?.parts ? <div className="row"><label>Parts</label><div className="pg-tpl-parts">{f.start ? partStarts(tpl, f.start).map(p => <span key={p.name}><b>{p.name}</b> · {short(p.start)} · {p.count} session{p.count === 1 ? '' : 's'}</span>) : <span>Pick the first date and each part’s dates appear here.</span>}</div></div> : <>
      <div className="row"><label htmlFor="pg-count">Sessions</label>
        <div className="inline">
          <input id="pg-count" type="number" min={1} max={60} value={f.count} onChange={set('count')} required style={{ width: 80 }} />
          <select aria-label="How often" value={f.every} onChange={set('every')}>{CADENCES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </div>
        {dates.length > 0 && <span className="hint">{short(dates[0])} to {short(dates.at(-1))}{dates.length > 1 ? ` · ${dates.length} sessions` : ''}. You can add, move or cancel single sessions later.</span>}
      </div>
      <div className="row"><label htmlFor="pg-time">Time</label><input id="pg-time" value={f.time} onChange={set('time')} placeholder="e.g. 9am ET (blank: track default)" /></div>
      </>}
      <div className="row"><label htmlFor="pg-launch">Launch date</label><input id="pg-launch" type="date" value={launch} max={f.start || undefined} onChange={set('launch_date')} />
        <span className="hint">The day enrolment opens and promotion starts. Every task is counted back from it.</span></div>
      <div className="row"><label id="pg-window-l">Planning window</label>
        <div className="pd-seg" role="group" aria-labelledby="pg-window-l">{WINDOWS.map(w => <button key={w} type="button" className={Number(f.window) === w ? 'on' : undefined} aria-pressed={Number(f.window) === w} onClick={() => setF(s => ({ ...s, window: s.window === String(w) ? '' : String(w) }))}>{w} month{w === 1 ? '' : 's'}</button>)}</div>
        <span className="hint">{launch ? `Work starts ${short(workStarts(launch, win))} · ${weeksToLaunch(launch, win)} weeks to launch. ` : ''}Picks which task templates the plan uses.</span></div>
      <fieldset className="pg-who"><legend>Who’s teaching?</legend>
        {[['invite', 'Not decided yet: invite someone first', 'For programs that depend on who teaches. The dates are held as Pencilled and nothing public is built. Their yes sets the program up.'],
          ['hand', 'Already agreed, outside Ops', 'You’ve spoken already. Add them now; Ops treats them as invited and lists what onboarding, agreement or materials are still missing. Nothing is sent until someone presses send.'],
          ['later', 'Set it up now, teachers later', 'For fixed formats. The sessions are made now and each one shows as “Needs a teacher”.']].filter(([k]) => !(tpl && k === 'invite')).map(([k, title, text]) => (
          <label key={k} className={`check pg-who-opt${mode === k ? ' on' : ''}`}><input type="radio" name="pg-who" checked={mode === k} onChange={() => setMode(k)} />
            <span><b>{title}</b>{k === suggested && <em className="pg-sugg"> suggested for this kind</em>}<span className="hint">{text}</span></span></label>))}
      </fieldset>
      {mode === 'hand' && <><div className="row"><label htmlFor="pg-teachers">Teachers</label><input id="pg-teachers" value={f.teachers} onChange={set('teachers')} placeholder="Names, comma-separated (or leave for later)" /></div>
      <div className="row"><label htmlFor="pg-emails">New teacher’s email</label><input id="pg-emails" value={f.emails} onChange={set('emails')} placeholder="Only needed for a teacher new to EP" /></div> </>}
      {mode !== 'invite' && <details className="pg-more"><summary>More options</summary>
      <div className="row"><label htmlFor="pg-host">Course host</label><input id="pg-host" value={f.course_host} onChange={set('course_host')} /></div>
      <div className="row"><label htmlFor="pg-web">Website</label><label className="check"><input id="pg-web" type="checkbox" checked={f.website} onChange={set('website')} /> Show on the website’s events list</label></div>
      <div className="row"><label htmlFor="pg-series">Series name</label><input id="pg-series" value={f.series} onChange={set('series')} placeholder={slug || 'made from the name and month'} />
        <span className="hint">Ties the sessions together (and to the program’s Circle space and course page). Usually leave it.</span></div>
      </details>}
      <div className="bar">
        <button className="chip primary" disabled={busy || !n}>{busy ? 'Saving…' : mode === 'invite' ? 'Pencil it in and write the invitation' : tpl?.parts ? `Make it with its ${tpl.parts.length} parts` : `Add ${n || ''} session${n === 1 ? '' : 's'}`}</button>
        {inline ? <a className="chip" href="/ops/programs">Cancel</a> : <button type="button" className="chip" onClick={() => setOpen(false)}>Cancel</button>}
        {err && <span className="hint">{err}</span>}
      </div>
    </form>
  );
}

const SHARED_FIELDS = [
  ['Parent Program', 'Part of', 'The school or program it falls under: Wisdom School, Sādhana School, Sahṛdaya Upāya, Meditation Mondays, Living Room Lectures or Special Events. To rename the program, click its title at the top.'],
  ['Host Label', 'Website label', 'What the website lists these sessions under. It follows “Part of” unless you type something else here.'],
  ['Teachers & Hosts', 'Teachers', 'For every session. Change one session’s teacher on that session above.'],
  ['Course Host', 'Course host', 'For every session. Change one session’s host on that session above.'],
  ['Time', 'Time', 'e.g. 9am ET. Blank uses the track default.'],
  ['Registration URL', 'Registration link', ''],
  ['Price Label', 'Price label', ''],
  ['Enrolled Tag', 'Kit tag for enrolled students', ''],
];

// Event drawer for a program: its modules (title + description per session, which the website shows),
// the settings every session shares, and adding a session.
// shown (optional): { [event ID]: { teachers, host } } as each session ends up, so a row left blank says who it falls back to
// ids: edit just these sessions (Programs › Meditation Pass, a month at a time): the sessions list only, nothing shared, no readings
export function ProgramEditor({ series = '', ids = null, reminders = false, shown = {}, faculty = [] }) {
  const scope = ids?.length ? `ids=${encodeURIComponent(ids.join(','))}` : `series=${encodeURIComponent(series)}`, month = !!ids?.length;
  const router = useRouter();
  const [data, setData] = useState(null);
  const [mods, setMods] = useState({});
  const [shared, setShared] = useState({});
  const [msg, setMsg] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [where, setWhere] = useState(''); // which part of the page the last message belongs to
  const say = (w, m) => { setWhere(w); setMsg(m); };
  const [order, setOrder] = useState([]); // Topics & readings: for session 1, 2, … the week it carries
  // Staff: each session's one-hour reminder email, shown on its row (this editor is the program's one list of sessions)
  const hour = useHourEmails((data?.sessions || []).map(s => String(s.id).toUpperCase()), reminders && !!data);

  const load = async (again = 1) => {
    setBusy(true);
    const res = await fetch(`/api/ops/program?${scope}`).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    // A busy minute at Google (or a blip): try once more by itself after a few seconds, then offer the button
    if (!res?.ok && again && (!res || res.status >= 500)) { setMsg('One moment, trying again…'); await new Promise(r => setTimeout(r, 5000)); return load(0); }
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t load the program. Try again in a few seconds.');
    setData(j);
    setMods(Object.fromEntries(j.sessions.map(s => [s.id, { module: s.values['Module Title'], summary: s.values.Summary, teachers: s.values['Teachers & Hosts'], host: s.values['Course Host'] ?? '' }])));
    setShared({ ...j.shared, 'Program Name': j.shared['Program Name'] || j.name });
    setOrder((j.readings?.weeks || []).map(w => w.n));
  };
  useEffect(() => { load(); }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <div className="ops-program"><h2 className="pg-sec">Sessions</h2><p className="hint">{busy && !msg ? 'Loading…' : msg}</p>
    {!busy && msg && <button type="button" className="chip" onClick={() => { setMsg(''); load(); }}>Try again</button>}</div>;
  const orig = id => { const s = data.sessions.find(x => x.id === id); return { module: s.values['Module Title'], summary: s.values.Summary, teachers: s.values['Teachers & Hosts'], host: s.values['Course Host'] ?? '' }; };
  const teacher = !!data.teacher, mine = id => !teacher || (data.mine || []).includes(id);
  const changedMods = Object.keys(mods).filter(id => mine(id) && ['module', 'summary', ...(teacher ? [] : ['teachers', 'host'])].some(k => String(mods[id][k] ?? '') !== String(orig(id)[k] ?? '')));
  const sharedOrig = { ...data.shared, 'Program Name': data.shared['Program Name'] || data.name };
  const changedShared = [...SHARED_FIELDS.map(([k]) => k), 'Website'].filter(k => String(shared[k] ?? '') !== String(sharedOrig[k] ?? ''));
  const setMod = (id, k) => e => setMods(m => ({ ...m, [id]: { ...m[id], [k]: e.target.value } }));

  const saveMods = async () => {
    setBusy(true); setMsg(''); setErrors({});
    const j = await post({ action: 'modules', ...(month ? { ids } : { series }), name: shared['Program Name'], modules: changedMods.map(id => ({ id, ...mods[id], ...(teacher ? { host: undefined } : {}) })),
      before: Object.fromEntries(changedMods.map(id => [id, orig(id)])) });
    setBusy(false);
    if (j.error) { setErrors(j.errors || {}); return say('modules', j.error); }
    const moved = !teacher && weeks.length && changedMods.some(id => String(mods[id].teachers ?? '') !== String(orig(id).teachers ?? ''));
    say('modules', `${j.message}${moved ? ' If the topics move with the teachers, swap them under Topics & readings.' : ''}`); await load(); router.refresh();
  };
  const saveShared = async () => {
    setBusy(true); setMsg(''); setErrors({});
    const j = await post({ action: 'shared', series, changes: Object.fromEntries(changedShared.map(k => [k, shared[k]])), before: Object.fromEntries(changedShared.map(k => [k, sharedOrig[k]])) });
    setBusy(false);
    if (j.error) { setErrors(j.errors || {}); return say('settings', j.error); }
    say('settings', j.message); await load(); router.refresh();
  };
  // Topics & readings: put a week's topic and readings on another session; the week that was there swaps into its place
  const weeks = data.readings?.weeks || [];
  const weekOf = n => weeks.find(w => w.n === n);
  const orderChanged = order.some((n, i) => n !== weeks[i]?.n);
  const pickWeek = (i, n) => setOrder(o => { const x = o.slice(), j = x.indexOf(n); [x[i], x[j]] = [x[j], x[i]]; return x; });
  const saveReadings = async () => {
    setBusy(true); setMsg('');
    const j = await post({ action: 'readings', series, order, before: weeks.map(w => w.title) });
    setBusy(false);
    say('readings', j.error || j.message);
    if (!j.error) { await load(); router.refresh(); }
  };
  const addSession = async () => {
    if (!confirm('Add one more session after the last one, at the same rhythm? You can move it afterwards.')) return;
    setBusy(true); setMsg('');
    const j = await post({ action: 'add-session', series });
    setBusy(false);
    say('modules', j.error || j.message);
    if (!j.error) { await load(); router.refresh(); }
  };

  const note = w => msg && where === w ? <span className="hint" role="status">{msg}</span> : null;
  const sid = id => String(id).toUpperCase();
  return (
    <div className="ops-program pg-flat">
      {/* One page, no tabs: every session's title, description and faculty, then what every session shares, then the topics order */}
      <section id="modules" aria-label="Sessions">
        <h2 className="pg-sec">Sessions <span className="sub">{data.sessions.filter(s => !s.umbrella).length} · type straight into any box, then save</span></h2>
        <p className="hint">{teacher ? 'Write the title and description of the sessions you teach. They show on the website’s events list within a minute of saving.'
          : `Each title and description goes on the website (as “${shared['Program Name'] || 'Title'}${String(shared['Program Name'] || '').includes(':') ? ' —' : ':'} title”) and, for sessions taught in Circle, on the Circle event.`}</p>
        <ol className="ops-modules">
          {data.sessions.filter(s => !s.umbrella).map((s, i) => (
            <li key={s.id} className={`${errors[s.id] ? 'bad' : ''}${changedMods.includes(s.id) ? ' changed' : ''}`}>
              <div className="when"><b>{i + 1}</b><span>{short(s.date)}</span></div>
              <div className="fields">
                <input aria-label={`Session ${i + 1} module title`} placeholder={mine(s.id) ? 'Title of this session' : 'Taught by another teacher'} value={mods[s.id]?.module ?? ''} onChange={setMod(s.id, 'module')} disabled={busy || !mine(s.id)} maxLength={120} />
                <textarea aria-label={`Session ${i + 1} description`} placeholder="Two or three sentences for the website" rows={2} value={mods[s.id]?.summary ?? ''} onChange={setMod(s.id, 'summary')} disabled={busy || !mine(s.id)} />
                {teacher ? <small className="hint">{s.values['Teachers & Hosts'] || 'Teacher to be named'}</small> : (
                  <div className="pg-who">
                    <FacultyPicker label={`Session ${i + 1} faculty`} names={faculty} value={mods[s.id]?.teachers ?? ''} disabled={busy}
                      placeholder={shown[sid(s.id)]?.teachers ? `${shown[sid(s.id)].teachers} (the program’s)` : 'Add a teacher'}
                      onChange={v => setMods(m => ({ ...m, [s.id]: { ...m[s.id], teachers: v } }))} />
                    <input aria-label={`Session ${i + 1} course host`} placeholder={shown[sid(s.id)]?.host ? `Course host: ${shown[sid(s.id)].host} (the program’s)` : 'Course host (if different)'} value={mods[s.id]?.host ?? ''} onChange={setMod(s.id, 'host')} disabled={busy} className="small" />
                  </div>)}
                {!teacher && <AskTeacher key={`${s.id}-${data.asks?.[s.id]?.sent_at || ''}-${data.asks?.[s.id]?.edited_at || ''}`} id={s.id} ask={data.asks?.[s.id] || null}
                  dirty={changedMods.includes(s.id)} hasTeacher={!!String(orig(s.id).teachers || shown[sid(s.id)]?.teachers || '').trim()} />}
                {!teacher && s.values['Zoom Link'] && <small className="hint pg-zlink">Zoom: <a href={s.values['Zoom Link']} target="_blank" rel="noopener">{s.values['Zoom Link'].replace(/^https:\/\//, '')}</a></small>}
                {reminders && <small className="hint pg-hour">One-hour email: <HourEmail h={hour} id={sid(s.id)} /></small>}
                {errors[s.id] && <span className="hint">{errors[s.id]}</span>}
              </div>
            </li>
          ))}
        </ol>
        <HourBar h={hour} />
        <div className="bar pg-sticky">
          <button type="button" className="chip primary" disabled={busy || !changedMods.length} onClick={saveMods}>{busy ? 'Saving…' : changedMods.length ? `Save ${changedMods.length} session${changedMods.length === 1 ? '' : 's'}` : 'No changes'}</button>
          {changedMods.length > 0 && <button type="button" className="chip" disabled={busy} onClick={() => setMods(m => ({ ...m, ...Object.fromEntries(changedMods.map(id => [id, orig(id)])) }))}>Undo</button>}
          {!teacher && !month && <button type="button" className="chip" disabled={busy} onClick={addSession}>+ Add a session</button>}
          {note('modules')}
        </div>
      </section>

      {!teacher && !month && (
        <section id="settings" aria-label="For every session">
          <h2 className="pg-sec">For every session</h2>
          <p className="hint">Saved to every session of the program. Blank where sessions differ. A name or host typed on one session above wins for that session.</p>
          <div className="ops-edit">
            {SHARED_FIELDS.map(([k, label, help]) => (
              <div key={k} className={`row${errors[k] ? ' bad' : ''}${changedShared.includes(k) ? ' changed' : ''}`}>
                <label htmlFor={`ps-${k}`}>{label}</label>
                {k === 'Teachers & Hosts'
                  ? <FacultyPicker label="Faculty for every session" names={faculty} value={shared[k] ?? ''} disabled={busy} onChange={v => setShared(x => ({ ...x, [k]: v }))} />
                  : <input id={`ps-${k}`} list={k === 'Parent Program' ? 'ps-parents' : undefined} value={shared[k] ?? ''} disabled={busy} onChange={e => setShared(v => ({ ...v, [k]: e.target.value }))} />}
                {(errors[k] || help) && <span className="hint">{errors[k] || help}</span>}
              </div>
            ))}
            <datalist id="ps-parents">{PARENTS.map(x => <option key={x} value={x} />)}</datalist>
            <div className="row"><label htmlFor="ps-web">Website</label>
              <select id="ps-web" value={String(shared.Website || '').toUpperCase()} disabled={busy} onChange={e => setShared(v => ({ ...v, Website: e.target.value }))}>
                <option value="">Mixed / track default</option><option value="TRUE">Show every session</option><option value="FALSE">Hide every session</option>
              </select></div>
          </div>
          <div className="bar">
            <button type="button" className="chip primary" disabled={busy || !changedShared.length} onClick={saveShared}>
              {busy ? 'Saving…' : changedShared.length ? `Save for every session (${changedShared.length})` : 'No changes'}</button>
            {note('settings')}
          </div>
        </section>)}

      {!teacher && weeks.length > 0 && (
        <section id="readings" aria-label="Topics and readings">
          <h2 className="pg-sec">Topics &amp; readings</h2>
          <p className="hint">Which week’s topic and readings the Sādhana School page shows on each date (from the Season Readings tab, season {data.readings.season}). When two teachers swap dates, swap their topics here too.</p>
          <ol className="ops-modules">
            {data.sessions.map((s, i) => (
              <li key={s.id} className={order[i] !== weeks[i]?.n ? 'changed' : ''}>
                <div className="when"><b>{i + 1}</b><span>{short(s.date)}</span></div>
                <div className="fields">
                  {i < order.length ? <select aria-label={`Session ${i + 1} topic and readings`} value={order[i]} disabled={busy} onChange={e => pickWeek(i, Number(e.target.value))}>
                    {weeks.map(w => <option key={w.n} value={w.n}>{w.title || `Week ${w.n}`}{w.focus ? ` · ${w.focus}` : ''}</option>)}
                  </select> : <span className="hint">No readings week for this session</span>}
                  <small className="hint">{s.values['Teachers & Hosts'] || 'Teacher to be named'}{i < order.length && order[i] !== weeks[i]?.n ? ` · was “${weekOf(weeks[i].n)?.title}”` : ''}</small>
                </div>
              </li>
            ))}
          </ol>
          <div className="bar">
            <button type="button" className="chip primary" disabled={busy || !orderChanged} onClick={saveReadings}>{busy ? 'Saving…' : orderChanged ? 'Save the new order' : 'No changes'}</button>
            {orderChanged && <button type="button" className="chip" disabled={busy} onClick={() => setOrder(weeks.map(w => w.n))}>Undo</button>}
            {note('readings')}
          </div>
        </section>)}
    </div>
  );
}

// The drawer's heading for a program: its title, which staff can click to rename. Saves to every session
// (and renames their website titles), the same as the old "Program name" field did.
export function ProgramTitle({ series, title, saved = '', parent = '', editable = false, as: H = 'h2' }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState(title);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => { setV(title); }, [title]);
  const eyebrow = parent ? <p className="ops-parent">{parent}</p> : null;
  if (!editable) return <>{eyebrow}<H className={H === 'h1' ? 'ops-name' : undefined}>{title}</H></>;
  if (!editing) return (<>{eyebrow}
    <H className={`ops-title-edit${H === 'h1' ? ' ops-name' : ''}`}><button type="button" onClick={() => { setMsg(''); setEditing(true); }} title="Rename this program">{title}<span aria-hidden="true">✎</span><span className="sr">Rename</span></button></H>
    {msg && <p className="hint">{msg}</p>}
  </>);
  const save = async e => {
    e.preventDefault();
    const name = v.trim();
    if (!name || name === title) { setEditing(false); return; }
    setBusy(true); setMsg('');
    const j = await post({ action: 'shared', series, changes: { 'Program Name': name }, ...(saved ? { before: { 'Program Name': saved } } : {}) });
    setBusy(false);
    if (j.error) return setMsg(j.errors?.['Program Name'] || j.error);
    setEditing(false); setMsg('Renamed. The website’s events list updates within a minute.'); router.refresh();
  };
  return (<>{eyebrow}
    <form className="ops-title-form" onSubmit={save}>
      <input aria-label="Program title" value={v} onChange={e => setV(e.target.value)} maxLength={100} autoFocus disabled={busy}
        onKeyDown={e => { if (e.key === 'Escape') { setV(title); setEditing(false); } }} />
      <div className="bar">
        <button className="chip primary" disabled={busy || !v.trim()}>{busy ? 'Saving…' : 'Save title'}</button>
        <button type="button" className="chip" disabled={busy} onClick={() => { setV(title); setEditing(false); setMsg(''); }}>Cancel</button>
        {msg && <span className="hint">{msg}</span>}
      </div>
      <p className="hint">Renames every session, and their titles on the website.</p>
    </form>
  </>);
}
