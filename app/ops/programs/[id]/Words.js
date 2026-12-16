'use client';
import { useState } from 'react';
import { VOICES, STATUS, TABS } from '@/lib/ops/words';

// Step 5 · Words: the positioning, the voice, and the written pieces for each place. Staff write them; each change saves as it is made.
export default function Words({ series, start, startUpdated, editable }) {
  const [f, setF] = useState(start), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState(''), [tab, setTab] = useState(TABS[0][0]);
  const put = async patch => {
    setF(v => ({ ...v, ...patch })); setMsg('');
    if (!editable) return;
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'words', series, changes: patch, before: upd }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (res?.ok) { setUpd(j.updated_at || ''); setMsg('Saved'); } else setMsg(j?.error || 'Couldn’t save.');
  };
  const items = f.words[tab], [, , lab, hint] = TABS.find(t => t[0] === tab);
  const setItems = next => put({ words: { ...f.words, [tab]: next } });
  const edit = (id, patch) => setF(v => ({ ...v, words: { ...v.words, [tab]: v.words[tab].map(x => (x.id === id ? { ...x, ...patch } : x)) } }));
  const keep = () => put({ words: f.words });
  const cycle = it => setItems(items.map(x => (x.id === it.id ? { ...x, status: STATUS[(STATUS.indexOf(x.status) + 1) % STATUS.length] } : x)));
  return (
    <section className="pf-panel pw">
      <h2>Words</h2>
      <label className="pf-lbl" htmlFor="pw-pos">Positioning · one sentence everything else comes from</label>
      <input id="pw-pos" className="pf-in" value={f.positioning} disabled={!editable} maxLength={300} placeholder="What is this program, for whom, and why it matters now?"
        onChange={e => setF(v => ({ ...v, positioning: e.target.value }))} onBlur={e => put({ positioning: e.target.value })} />
      <div className="pw-two">
        <div><span className="pf-lbl">Voice</span>
          <div className="pf-seg" role="group" aria-label="Voice">{VOICES.map(([k, t]) => <button key={k} type="button" className={f.voice === k ? 'on' : undefined} aria-pressed={f.voice === k} disabled={!editable} onClick={() => put({ voice: f.voice === k ? '' : k })}>{t}</button>)}</div></div>
        <div><label className="pf-lbl" htmlFor="pw-avoid">Avoid</label>
          <input id="pw-avoid" className="pf-in" value={f.avoid} disabled={!editable} maxLength={300} placeholder="Words and phrases we don’t use"
            onChange={e => setF(v => ({ ...v, avoid: e.target.value }))} onBlur={e => put({ avoid: e.target.value })} /></div>
      </div>
      <div className="pw-tabs" role="tablist">{TABS.map(([k, t]) => { const n = f.words[k].length; return (
        <button key={k} type="button" role="tab" aria-selected={tab === k} className={`pw-tab${tab === k ? ' on' : ''}`} onClick={() => setTab(k)}>{t}{n ? ` · ${n}` : ''}</button>); })}</div>
      <div className="pw-items">
        {items.length === 0 && <p className="pw-none">Nothing written here yet.</p>}
        {items.map(it => (
          <div key={it.id} className="pw-item">
            <div className="pw-top">
              <input className="pw-label" aria-label={lab} value={it.label} disabled={!editable} placeholder={`${lab} · e.g. ${hint}`} onChange={e => edit(it.id, { label: e.target.value })} onBlur={keep} />
              <button type="button" className={`pw-chip s${STATUS.indexOf(it.status)}`} disabled={!editable} onClick={() => cycle(it)} title="Click to change">{it.status}</button>
              {editable && <button type="button" className="pw-x" aria-label="Remove this one" onClick={() => setItems(items.filter(x => x.id !== it.id))}>×</button>}
            </div>
            <textarea className="pw-text" aria-label="The words" rows={3} value={it.text} disabled={!editable} placeholder="Write it here" onChange={e => edit(it.id, { text: e.target.value })} onBlur={keep} />
          </div>))}
        {editable && <button type="button" className="pw-add" onClick={() => setItems([...items, { id: `${tab}${Date.now().toString(36)}`, label: '', text: '', status: 'Draft' }])}>+ Add one</button>}
      </div>
      <span className="pw-note">Approved words wait here. Nothing is posted or sent from this screen.</span>
      {msg && <span className="pw-msg" role="status">{msg}</span>}
    </section>);
}
