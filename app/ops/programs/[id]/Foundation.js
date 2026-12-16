'use client';
import { useState } from 'react';
import { TYPES, RUNS, GENRES, PLANNERS, SCHOOLS, HOMES, SHORT_MAX, treeOf } from '@/lib/ops/foundation';

const Seg = ({ list, value, onPick, label }) => (
  <div className="pf-seg" role="group" aria-label={label}>
    {list.map(x => { const [k, t] = Array.isArray(x) ? x : [x, x]; return <button key={k} type="button" className={value === k ? 'on' : undefined} aria-pressed={value === k} onClick={() => onPick(value === k ? '' : k)}>{t}</button>; })}
  </div>);

// Step 1 · Foundation: one form, the tree growing beside it. Every change saves as it is made, on the program's Course Library entry.
export default function Foundation({ series, start, startUpdated, editable }) {
  const [f, setF] = useState(start), [upd, setUpd] = useState(startUpdated), [msg, setMsg] = useState('');
  const put = async patch => {
    setF(v => ({ ...v, ...patch })); setMsg('');
    if (!editable) return;
    const changes = { ...patch }; if ('home' in changes && !changes.home) changes.home = 'none';
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'foundation', series, changes, before: upd }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    setUpd(j.updated_at); setMsg('Saved');
  };
  const text = (k, extra = {}) => ({ value: f[k] ?? '', disabled: !editable, onChange: e => setF(v => ({ ...v, [k]: e.target.value })), onBlur: e => put({ [k]: e.target.value }), ...extra });
  const t = treeOf(f), learn = f.learn.length ? f.learn : [''];
  const setLearn = (i, v) => { const a = [...learn]; a[i] = v; setF(x => ({ ...x, learn: a })); };
  return (
    <div className="pf">
      <section className="pf-panel pf-form">
        <div><label className="pf-lbl" htmlFor="pf-title">Title</label><input id="pf-title" className="pf-in pf-title" {...text('title')} /></div>
        <div><label className="pf-lbl" htmlFor="pf-short">Short description <span>· cards, social, meta description · {f.short.length} of {SHORT_MAX}</span></label><input id="pf-short" className="pf-in" maxLength={SHORT_MAX} {...text('short')} /></div>
        <div><label className="pf-lbl" htmlFor="pf-sum">Longer summary <span>· landing page and Circle</span></label><textarea id="pf-sum" className="pf-in pf-area" {...text('summary')} /></div>
        <div><span className="pf-lbl">What students will learn <span>· optional</span></span>
          <div className="pf-learn">{learn.map((l, i) => (
            <div key={i} className="pf-in pf-line"><span aria-hidden="true">⋮⋮</span>
              <input aria-label={`What students will learn, line ${i + 1}`} value={l} disabled={!editable} onChange={e => setLearn(i, e.target.value)} onBlur={() => put({ learn: learn.filter(x => x.trim()) })} /></div>))}
            {editable && <button type="button" className="pf-add" onClick={() => setF(x => ({ ...x, learn: [...learn, ''] }))}>+ Add another</button>}</div></div>
        <div className="pf-two">
          <div><span className="pf-lbl">Type of program</span><Seg list={TYPES} value={f.ptype} onPick={v => editable && put({ ptype: v })} label="Type of program" />
            {f.ptype && f.ptype !== 'free' && <input className="pf-note" aria-label="Price" placeholder="Suggested, minimum and regular price" {...text('price_note')} />}</div>
          <div><span className="pf-lbl">How it runs</span><Seg list={RUNS} value={f.runs} onPick={v => editable && put({ runs: v })} label="How it runs" /></div>
        </div>
        <div><span className="pf-lbl">Genre</span><Seg list={GENRES} value={f.genre} onPick={v => editable && put({ genre: v })} label="Genre" />
          <span className="pf-help">Retreat, single workshop and practice challenge (like the 30-day sādhanās) are added so every EP format has a starting tree.</span></div>
        <div><span className="pf-lbl">Who plans it</span><Seg list={PLANNERS} value={f.planned_by} onPick={v => editable && put({ planned_by: v })} label="Who plans it" />
          <span className="pf-help">Shown as “Planned by” on Program Design’s front page. In house: our team plans it. Hybrid: we plan it with the teacher. Teacher: the teacher plans it.</span></div>
        <div className="pf-two">
          <div className="pf-narrow"><span className="pf-lbl">Number of modules</span>
            <div className="pf-in pf-step"><button type="button" aria-label="One fewer module" disabled={!editable} onClick={() => put({ modules: Math.max(1, (f.modules || 2) - 1) })}>−</button><b>{f.modules || '–'}</b><button type="button" aria-label="One more module" disabled={!editable} onClick={() => put({ modules: Math.min(60, (f.modules || 0) + 1) })}>+</button></div></div>
          <div><span className="pf-lbl">School</span><Seg list={SCHOOLS} value={f.school} onPick={v => editable && put({ school: v })} label="School" /></div>
          <div><span className="pf-lbl">Lives in Circle as</span><Seg list={HOMES} value={f.home || ''} onPick={v => editable && put({ home: v })} label="Lives in Circle as" /></div>
        </div>
        <div className="pf-two">
          <div><label className="pf-lbl" htmlFor="pf-aud">Who it’s for {!f.audience && <i className="pf-miss">EASY TO FORGET</i>}</label><input id="pf-aud" className="pf-in" {...text('audience')} /></div>
          <div><label className="pf-lbl" htmlFor="pf-goal">Goal {!f.goal && <i className="pf-miss">EASY TO FORGET</i>}</label><input id="pf-goal" className="pf-in" {...text('goal')} />
            <span className="pf-help">Used later by the ads rules and the after-program report</span></div>
        </div>
        <div className="pf-saved" role="status" aria-live="polite">{msg}</div>
      </section>
      <aside className="pf-side">
        <section className="pf-panel"><h2>The tree, as you type</h2><span className="pf-sub">{t.sub || 'Choose a genre, a type and how it runs'}</span>
          <div className="pf-tree"><div className="pf-root">{t.title}</div>{t.lines.map(l => <div key={l} className="pf-leaf"><span /><b>{l}</b></div>)}</div></section>
        <section className="pf-panel pf-genres"><h2>Other genres grow different branches</h2>
          <div><b>Podcast series</b><br />Episodes → guest, record date, release date · show notes · YouTube and audio feeds</div>
          <div><b>Lecture series</b><br />Dated lectures → teacher, Zoom link, recording, replay window · reminders</div>
          <div><b>Complex curriculum</b><br />Terms → modules → sessions · practicum hours · assessments · mentorship pairing · certificate</div>
          <div><b>Retreat</b><br />Venue · rooms and prices · deposit and payment plan · day-by-day schedule · travel notes</div>
          <div><b>Free program</b><br />Checkout is replaced by a sign-up form and a nurture sequence to a paid offer</div></section>
      </aside>
    </div>);
}
