'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// The buttons and forms of Teachers › Faculty planning. Every change goes through /api/ops/planning; the page then refreshes.
async function call(body) {
  const r = await fetch('/api/ops/planning', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const j = await r?.json().catch(() => ({}));
  return r?.ok ? j : { error: j?.error || 'That didn’t work. Try again shortly.' };
}
function useAction() {
  const router = useRouter(), [busy, setBusy] = useState(''), [msg, setMsg] = useState('');
  const go = async (key, body, { ask, done } = {}) => {
    if (ask && !window.confirm(ask)) return null;
    setBusy(key); setMsg('');
    const j = await call(body); setBusy('');
    if (j.error) { setMsg(j.error); return null; }
    if (done) setMsg(typeof done === 'function' ? done(j) : done);
    router.refresh(); return j;
  };
  return { busy, msg, go, setMsg };
}
const Msg = ({ msg }) => (msg ? <p className="fp-msg" role="status">{msg}</p> : null);

export function SeedButton() {
  const { busy, msg, go } = useAction();
  return <><button className="sf-btn primary" disabled={!!busy} onClick={() => go('seed', { action: 'seed' })}>{busy ? 'Loading…' : 'Load this plan'}</button><Msg msg={msg} /></>;
}

const FIELDS = [['theme_title', 'Heading'], ['theme_text', 'The year, in a few sentences'], ['needs', 'What needs filling (one line each)'], ['how', 'How we invite (one line each)'],
  ['order_note', 'Order of invitations'], ['guest_note', 'If no guest takes a fourth Monday'], ['themes', 'The themes (one a line: Title | Question)'], ['priority_text', 'The months we most want filled (in the invitation)'],
  ['lecture_fee', 'Lecture fee ($)'], ['mm_fee', 'Meditation fee ($)'], ['nudge_days', 'Nudge after (days)'], ['cutoff_days', 'Cut-off after (days)']];
export function OverviewEditor({ plan }) {
  const [open, setOpen] = useState(false), [v, setV] = useState(() => Object.fromEntries(FIELDS.map(([k]) => [k, plan[k] || '']))), { busy, msg, go } = useAction();
  if (!open) return <p className="fp-edit-line"><button type="button" className="fp-link" onClick={() => setOpen(true)}>Edit the overview</button></p>;
  const changed = Object.fromEntries(FIELDS.map(([k]) => k).filter(k => v[k] !== (plan[k] || '')).map(k => [k, v[k]]));
  return (
    <form className="fp-form" onSubmit={async e => { e.preventDefault(); if (await go('plan', { action: 'plan', plan: plan.id, changes: changed }, { done: 'Saved.' })) setOpen(false); }}>
      {FIELDS.map(([k, label]) => {
        const long = ['theme_text', 'needs', 'how', 'order_note', 'themes', 'guest_note'].includes(k);
        return <label key={k}>{label}{long ? <textarea rows={k === 'themes' ? 8 : 3} value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} />
          : <input type="text" value={v[k]} onChange={e => setV({ ...v, [k]: e.target.value })} />}</label>;
      })}
      <div className="fp-row"><button className="sf-btn primary" disabled={!!busy || !Object.keys(changed).length}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="sf-btn" onClick={() => setOpen(false)}>Cancel</button></div>
      <Msg msg={msg} />
    </form>);
}

// Place someone: a lecture (with their topic) or a guest Monday; with `others`, the guest sit can move to another Monday that month;
// with `core` (no guest offered), a core teacher takes it
export function PlaceButton({ plan, session, candidate = '', topic = '', name, date, others = [], core = [] }) {
  const [where, setWhere] = useState(session), [who, setWho] = useState(candidate || core[0]?.id || ''), { busy, msg, go } = useAction();
  const label = name ? `Place ${name.split(' ')[0]}` : 'Give to a core teacher';
  return (
    <div className="fp-place">
      {core.length > 0 && <select aria-label="Core teacher" value={who} onChange={e => setWho(e.target.value)}>{core.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
      {others.length > 0 && <select aria-label="Which Monday" value={where} onChange={e => setWhere(e.target.value)}><option value={session}>{date}</option>{others.map(o => <option key={o.session} value={o.session}>{o.label}</option>)}</select>}
      <button className="sf-btn primary" disabled={!!busy || !who} onClick={() => go('place', { action: 'place', plan, session: where, candidate: who, topic },
        { ask: name ? `Place ${name} on ${where === session ? date : others.find(o => o.session === where)?.label}${topic ? ` with “${topic}”` : ''}? Their Ops invitation for that date goes out now.` : 'Give this Monday to that core teacher? They go straight onto the session.' })}>{busy ? 'Placing…' : label}</button>
      <Msg msg={msg} />
    </div>);
}
export function Unplace({ plan, id, name }) {
  const { busy, msg, go } = useAction();
  return <><button className="fp-link" disabled={!!busy} onClick={() => go('unplace', { action: 'unplace', plan, id }, { ask: `Take ${name} off this date? An open Ops invitation is cancelled.` })}>Take off</button><Msg msg={msg} /></>;
}
export function StartGroup({ plan, role, group, label, due }) {
  const { busy, msg, go } = useAction();
  return <div className="fp-start"><button className={`sf-btn${due ? ' primary' : ''}`} disabled={!!busy} onClick={() => go('group', { action: 'group', plan, role, group },
    { ask: `Draft invitations for ${label}? Only as many people as there are dates still without an offer.`, done: j => `Drafts ready for ${j.names.join(', ')}.` })}>{due ? `Invite ${label} now` : `Start ${label} early`}</button><Msg msg={msg} /></div>;
}

export function RotaApprove({ plan, rows, core, waiting }) {
  const N = Object.fromEntries(core.map(c => [c.id, c.name]));
  const [picks, setPicks] = useState(() => Object.fromEntries(rows.map(r => [r.session, r.pick]))), { busy, msg, go } = useAction();
  const todo = rows.filter(r => !r.placed && picks[r.session]);
  const count = core.map(c => [c.name, rows.filter(r => (r.placed ? r.placed === c.name : picks[r.session] === c.id)).length]);
  return (
    <div>
      {waiting.length > 0 && <p className="fp-note">Still waiting to hear from {waiting.join(', ')}. The rota below treats them as free; approve once everyone has answered.</p>}
      <div className="fp-scroll"><table className="fp-table">
        <thead><tr><th scope="col" style={{ width: '16%' }}>Monday</th>{core.map(c => <th key={c.id} scope="col" style={{ width: `${Math.floor(44 / core.length)}%` }}>{c.name}</th>)}<th scope="col" style={{ width: '40%' }}>Leads</th></tr></thead>
        <tbody>{rows.map(r => (
          <tr key={r.session}><th scope="row">{r.date}</th>
            {core.map(c => <td key={c.id}><span className={`fp-state ${r.away.includes(c.id) ? 'risk' : 'ok'}`}>{r.away.includes(c.id) ? 'Away' : 'Free'}</span></td>)}
            <td>{r.placed ? <b>{r.placed}</b> : <select aria-label={`Who leads ${r.date}`} value={picks[r.session] || ''} onChange={e => setPicks({ ...picks, [r.session]: e.target.value })}>
              <option value="">No one yet</option>{core.map(c => <option key={c.id} value={c.id}>{c.name}{r.away.includes(c.id) ? ' (away)' : ''}</option>)}</select>}</td></tr>))}</tbody>
      </table></div>
      <p className="fp-desc">{count.map(([n, k]) => `${n} ${k}`).join(' · ')}</p>
      <button className="sf-btn primary" disabled={!!busy || !todo.length} onClick={() => go('rota', { action: 'rota', plan, picks }, { ask: `Approve the rota? ${todo.length} Monday${todo.length === 1 ? '' : 's'} get their teacher now.`, done: j => `${j.n} Monday${j.n === 1 ? '' : 's'} filled.` })}>{busy ? 'Approving…' : `Approve the rota (${todo.length})`}</button>
      {Object.keys(N).length === 0 && <p className="fp-note">No core teachers on the plan.</p>}
      <Msg msg={msg} />
    </div>);
}

export function PersonEditor({ id, person }) {
  const [open, setOpen] = useState(!person.email), [v, setV] = useState(person), { busy, msg, go } = useAction();
  if (!open) return <p className="fp-edit-line"><span>{person.email || 'No email yet'}</span> <button type="button" className="fp-link" onClick={() => setOpen(true)}>Edit email and notes</button></p>;
  const changed = Object.fromEntries(Object.keys(v).filter(k => v[k] !== person[k]).map(k => [k, v[k]]));
  return (
    <form className="fp-form" onSubmit={async e => { e.preventDefault(); if (await go('person', { action: 'person', id, changes: changed }, { done: 'Saved.' })) setOpen(false); }}>
      <label>Email<input type="email" value={v.email || ''} onChange={e => setV({ ...v, email: e.target.value })} placeholder="Their email address" /></label>
      <label>Research note (what the opening line can draw on)<textarea rows={2} value={v.research || ''} onChange={e => setV({ ...v, research: e.target.value })} /></label>
      <label>Opening line Ops drafts for the email<textarea rows={2} value={v.opening || ''} onChange={e => setV({ ...v, opening: e.target.value })} /></label>
      <label>Team note<textarea rows={2} value={v.note || ''} onChange={e => setV({ ...v, note: e.target.value })} /></label>
      <div className="fp-row"><button className="sf-btn primary" disabled={!!busy || !Object.keys(changed).length}>{busy ? 'Saving…' : 'Save'}</button>{person.email && <button type="button" className="sf-btn" onClick={() => setOpen(false)}>Cancel</button>}</div>
      <Msg msg={msg} />
    </form>);
}
export function StatusButtons({ id, status, sent }) {
  const { busy, msg, go } = useAction(), set = (s, ask) => go(s || 'back', { action: 'status', ids: [id], status: s }, { ask });
  return (
    <div className="fp-row fp-status">
      {!sent && status !== 'ready' && status !== 'declined' && <button className="sf-btn" disabled={!!busy} onClick={() => set('ready')}>Invite now</button>}
      {!sent && status !== 'skipped' && <button className="fp-link" disabled={!!busy} onClick={() => set('skipped', 'Set them aside? They won’t be invited unless you bring them back.')}>Set aside</button>}
      {status === 'skipped' && <button className="fp-link" disabled={!!busy} onClick={() => set('')}>Bring back</button>}
      {sent && status !== 'declined' && <button className="fp-link" disabled={!!busy} onClick={() => set('declined', 'Record that they can’t this year? Nothing is sent to them.')}>They can’t this year</button>}
      <Msg msg={msg} />
    </div>);
}

// The whole email, every word editable: the greeting, the personal opening (shaded: Ops drafted it, and it must be changed before sending)
// and the rest. Sent as Jacob or Floss from their own Gmail when that's set up (the sign-off follows the choice); otherwise copied and sent
// by hand, then marked as sent. The buttons always answer: if something is missing, pressing one says what.
const swapName = (t, from, to) => (from && to && from !== to ? t.split('\n').map(l => (l.trim() === from ? to : l)).join('\n') : t);
export function Composer({ id, name, draft, drafted = '', senders = [], as = '', hasEmail, nudge = false, status }) {
  const [subject, setSubject] = useState(draft.subject), [greeting, setGreeting] = useState(draft.greeting), [opening, setOpening] = useState(draft.opening), [rest, setRest] = useState(draft.rest);
  const [from, setFrom] = useState(as || senders[0]?.email || '');
  const { busy, msg, go, setMsg } = useAction();
  const fresh = !nudge && drafted && opening.trim() === drafted.trim(), emptyOpening = !nudge && !opening.trim() && drafted;
  const firstName = name.split(' ')[0], who = senders.find(s => s.email === from);
  const why = !hasEmail ? `Add ${firstName}’s email address in the Email box above and press Save first.` : fresh ? 'Change the shaded opening into your own words first.' : emptyOpening ? 'Write the personal opening first.' : '';
  const text = [greeting, opening, rest].map(s => s.trim()).filter(Boolean).join('\n\n');
  const pick = e => { const to = senders.find(s => s.email === e.target.value); setRest(r => swapName(r, who?.name, to?.name)); setFrom(e.target.value); };
  const send = manual => (why ? setMsg(why) : go(manual ? 'manual' : 'send', { action: 'send', id, subject, greeting, opening, rest, nudge, manual, as: from },
    { ask: manual ? 'Mark this as sent? Do this once you’ve sent it from your own email.' : `Send this ${nudge ? 'nudge' : 'invitation'} to ${name} from ${from}?`, done: j => `Done: ${j.via}.` }));
  const copy = async () => { try { await navigator.clipboard.writeText(`Subject: ${subject}\n\n${text}`); setMsg('Copied, with their reply link. Send it from your Gmail, then press “I sent it myself”.'); } catch { setMsg('Select the text and copy it by hand.'); } };
  return (
    <section className="fp-compose" aria-label={nudge ? 'Nudge' : 'Invitation'}>
      <div className="fp-person-head"><h3>{nudge ? 'The nudge' : 'The invitation'}</h3><span className="fp-muted">Every word is editable for this one email</span></div>
      {senders.length > 0 && (nudge || senders.length === 1
        ? <p className="fp-muted">From {who ? `${who.name} (${who.email})` : from}{nudge ? ', in the same thread as the invitation' : ''}</p>
        : <label>Send as<select value={from} onChange={pick}>{senders.map(s => <option key={s.email} value={s.email}>{s.name} ({s.email})</option>)}</select></label>)}
      <label>Subject<input type="text" value={subject} onChange={e => setSubject(e.target.value)} /></label>
      <div className="fp-email">
        {!nudge && <input aria-label="Greeting" type="text" value={greeting} onChange={e => setGreeting(e.target.value)} />}
        {!nudge && (drafted || opening) !== '' && <div className={`fp-mine${fresh ? ' todo' : ''}`}>
          <label htmlFor={`op-${id}`}>{fresh ? 'Personalise this: drafted by Ops' : 'Your opening'}</label>
          <textarea id={`op-${id}`} rows={3} value={opening} onChange={e => setOpening(e.target.value)} />
        </div>}
        <textarea aria-label="The rest of the email" rows={nudge ? 8 : 16} value={rest} onChange={e => setRest(e.target.value)} />
      </div>
      {why && <p className="fp-note">{why}</p>}
      <div className="fp-row">
        {senders.length > 0 && <button className={`sf-btn primary${why ? ' fp-wait' : ''}`} disabled={!!busy} onClick={() => send(false)}>{busy === 'send' ? 'Sending…' : `Send from ${who ? who.name.split(' ')[0] + '’s' : 'my'} Gmail`}</button>}
        <button className="sf-btn" type="button" onClick={copy}>Copy the email</button>
        <button className={`sf-btn${why ? ' fp-wait' : ''}`} disabled={!!busy} onClick={() => send(true)}>I sent it myself</button>
      </div>
      {!senders.length && <p className="fp-muted">Sending from Gmail isn’t switched on here, so copy the email into your own Gmail, send it, then press “I sent it myself”.</p>}
      {status === 'cutoff' && nudge && <p className="fp-muted">Their cut-off has passed. You can still nudge, or move on to the next group.</p>}
      <Msg msg={msg} />
    </section>);
}

export function AddPerson({ plan }) {
  const [open, setOpen] = useState(false), [v, setV] = useState({ role: 'lecture', group: 'g3', name: '', email: '', approach: '', why: '' }), { busy, msg, go } = useAction();
  const groups = { lecture: [['returning', 'Returning faculty'], ['g1', 'Group 1'], ['g2', 'Group 2'], ['g3', 'Group 3'], ['bench', 'Bench']], mm_core: [['core', 'Core teachers'], ['alternate', 'Alternates']], mm_guest: [['guest', 'Returning guests'], ['wave1', 'Wave 1'], ['wave2', 'Wave 2'], ['wave3', 'Wave 3']] };
  if (!open) return <p><button className="sf-btn" onClick={() => setOpen(true)}>Add someone</button></p>;
  return (
    <form className="fp-form fp-card" onSubmit={async e => { e.preventDefault(); if (await go('add', { action: 'add', plan, person: v }, { done: 'Added.' })) setOpen(false); }}>
      <label>For<select value={v.role} onChange={e => setV({ ...v, role: e.target.value, group: groups[e.target.value][0][0] })}><option value="lecture">Lectures</option><option value="mm_core">Meditation Mondays, core</option><option value="mm_guest">Meditation Mondays, guest</option></select></label>
      <label>Group<select value={v.group} onChange={e => setV({ ...v, group: e.target.value })}>{groups[v.role].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label>Name<input type="text" value={v.name} onChange={e => setV({ ...v, name: e.target.value })} required /></label>
      <label>Email<input type="email" value={v.email} onChange={e => setV({ ...v, email: e.target.value })} /></label>
      <label>Their approach<input type="text" value={v.approach} onChange={e => setV({ ...v, approach: e.target.value })} /></label>
      <label>Why them<input type="text" value={v.why} onChange={e => setV({ ...v, why: e.target.value })} /></label>
      <div className="fp-row"><button className="sf-btn primary" disabled={!!busy}>{busy ? 'Adding…' : 'Add'}</button><button type="button" className="sf-btn" onClick={() => setOpen(false)}>Cancel</button></div>
      <Msg msg={msg} />
    </form>);
}
