'use client';
import { useState } from 'react';

const nice = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
const monthOf = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });

// The form on the reply page. role: lecture | mm_core | mm_guest
export default function Reply({ token, role, themes, dates, priorityEnd, priorityText, mine }) {
  const was = mine ? String(mine.dates || '').split(',').map(s => s.trim()).filter(Boolean) : [];
  const [topic, setTopic] = useState(mine?.own_title ? '__own' : mine?.topic || ''), [own, setOwn] = useState(mine?.own_title || ''), [ownNote, setOwnNote] = useState(mine?.own_note || '');
  const [picked, setPicked] = useState(new Set(was)), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState('');
  const toggle = d => setPicked(s => { const n = new Set(s); n.has(d) ? n.delete(d) : n.add(d); return n; });
  const post = async body => {
    setBusy(true); setErr('');
    const r = await fetch('/api/offer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, ...body }) }).catch(() => null);
    const j = await r?.json().catch(() => ({})); setBusy(false);
    if (!r?.ok) return setErr(j?.error || 'Something went wrong. Please try again.');
    setDone(body.decline ? 'no' : 'yes');
  };
  if (done === 'no') return <p>Thank you for letting us know. We hope to teach together another time.</p>;
  if (done === 'yes') return <p className="facts">Thank you. We have your answer, and we’ll be in touch to confirm{role === 'mm_core' ? ' the rota' : ' a date'}. You can come back to this page to change it.</p>;
  const send = e => {
    e.preventDefault();
    post({ topic: topic === '__own' ? '' : topic, own_title: topic === '__own' ? own : '', own_note: topic === '__own' ? ownNote : '', dates: [...picked], note });
  };
  const byMonth = dates.reduce((m, d) => { const k = monthOf(d); (m[k] = m[k] || []).push(d); return m; }, {});
  return (
    <form className="of" onSubmit={send}>
      {role === 'lecture' && (
        <fieldset>
          <legend>1. Your topic</legend>
          <p className="muted">Choose one of the year’s themes, or propose your own.</p>
          <div className="of-grid two">
            {themes.map(t => (
              <label key={t.title} className={`of-opt${topic === t.title ? ' on' : ''}`}><input type="radio" name="topic" checked={topic === t.title} onChange={() => setTopic(t.title)} />
                <span>{t.title}{t.question && <i>{t.question}</i>}</span></label>))}
          </div>
          <label className={`of-opt${topic === '__own' ? ' on' : ''}`}><input type="radio" name="topic" checked={topic === '__own'} onChange={() => setTopic('__own')} /><span>Propose my own topic</span></label>
          {topic === '__own' && <div className="of-own">
            <label htmlFor="of-own-t">Working title</label><input id="of-own-t" type="text" value={own} onChange={e => setOwn(e.target.value)} required />
            <label htmlFor="of-own-n">A sentence or two about how it speaks to attention</label><textarea id="of-own-n" rows={3} value={ownNote} onChange={e => setOwnNote(e.target.value)} />
          </div>}
        </fieldset>)}
      <fieldset>
        <legend>{role === 'lecture' ? '2. Dates you could teach' : role === 'mm_core' ? 'I’m away on' : 'Dates I could lead'}</legend>
        <p className="muted">{role === 'lecture' ? <>Tick every date that works.{priorityText ? <> We’re especially keen to fill {priorityText}, so if one of those suits you, please tick it.</> : null}</>
          : role === 'mm_core' ? 'Tick any Monday you can’t make. The fourth Monday of each month goes to a guest teacher, so it isn’t listed.' : 'Tick every Monday you could lead.'}</p>
        {dates.length === 0 && <p className="err">There are no dates left to offer. Please reply to the email instead.</p>}
        {Object.entries(byMonth).map(([m, ds]) => (
          <div key={m} className="of-month"><b>{m}</b>
            <div className="of-grid">{ds.map(d => (
              <label key={d} className={`of-date${picked.has(d) ? ' on' : ''}${role === 'lecture' && d <= priorityEnd ? ' keen' : ''}`}>
                <input type="checkbox" checked={picked.has(d)} onChange={() => toggle(d)} />{nice(d)}</label>))}
            </div></div>))}
        {role === 'lecture' && <p className="muted">Shaded dates are the ones we most want to fill. Dates already given to someone aren’t shown.</p>}
      </fieldset>
      <label htmlFor="of-note" className="of-lab">{role === 'lecture' ? '3. Anything we should know' : 'Anything we should know'}</label>
      <textarea id="of-note" rows={3} value={note} onChange={e => setNote(e.target.value)} placeholder="Optional: questions about recording, time zones or anything else" />
      <div className="of-foot">
        <button className="btn" type="submit" aria-disabled={busy}>{busy ? 'Sending…' : role === 'mm_core' && picked.size === 0 ? 'I can make every Monday' : 'Send my choices'}</button>
        <button className="btn quiet" type="button" onClick={() => { if (window.confirm('Let us know you can’t this year?')) post({ decline: true }); }}>Not this year, thank you</button>
      </div>
      {err && <p className="err" role="alert">{err}</p>}
    </form>);
}
