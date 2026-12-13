'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import FacultyPicker from './FacultyPicker';

// Programs › Sahṛdaya Upāya: the coming weekend workshops as one outline. Each weekend shows its Saturday Open Session and
// Sunday Practicum side by side, with the title, description and faculty of each day editable right there. Saving uses the
// program editor's own save (the same checks, Change Log and reminder emails), so the website and, when Circle is switched on
// for the dashboard, the Circle events follow within a minute.
const long = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const year = d => d.slice(0, 4);
const prevDay = d => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
const dow = d => new Date(`${d}T12:00:00Z`).getUTCDay();
const weekendOf = d => (dow(d) === 0 ? prevDay(d) : d); // a Sunday belongs to the Saturday before it
const pick = s => ({ module: s.values['Module Title'] || '', summary: s.values.Summary || '', teachers: s.values['Teachers & Hosts'] || '' });

// A Saturday Open Session sells on its own: show its one-off price and the library page that carries the checkout
function OneOff({ values }) {
  const page = values['Registration URL'] || '', price = values['Price Label'] || '';
  if (!/^https?:\/\//.test(page)) return <p className="wk-sale none">No one-off ticket yet: put the workshop's library page in its Registration URL.</p>;
  return <p className="wk-sale">One-off ticket{/^\$/.test(price) ? ` ${price}` : ''} · <a href={page} target="_blank" rel="noreferrer">Library page ↗</a></p>;
}

export default function Weekends({ series, today, faculty = [] }) {
  const router = useRouter();
  const [data, setData] = useState(null); // { [series]: GET answer }
  const [edit, setEdit] = useState({});   // { [id]: { module, summary, teachers } }
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({});     // { [weekend]: text }
  const [err, setErr] = useState('');

  const load = async () => {
    const out = {};
    for (const s of series) {
      const res = await fetch(`/api/ops/program?series=${encodeURIComponent(s)}`).catch(() => null);
      const j = await res?.json().catch(() => null);
      if (res?.ok && j) out[s] = j; else setErr(j?.error || 'Couldn’t load the weekend workshops. Try reloading.');
    }
    setData(out);
    setEdit(Object.fromEntries(Object.values(out).flatMap(j => j.sessions.map(x => [x.id, pick(x)]))));
  };
  useEffect(() => { load(); }, [series.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <section className="pg-card wk"><h2>Weekend workshops</h2><p className="hint">{err || 'Loading the coming weekends…'}</p></section>;

  // Every coming session of the weekend series, grouped by weekend (Saturday first)
  const sessions = Object.entries(data).flatMap(([s, j]) => j.sessions.map(x => ({ ...x, series: s, programName: j.shared?.['Program Name'] || j.name })))
    .filter(x => x.date >= today).sort((a, b) => a.date.localeCompare(b.date));
  const weekends = [];
  for (const x of sessions) {
    const k = weekendOf(x.date);
    (weekends.find(w => w.key === k) || (weekends.push({ key: k, days: [] }), weekends.at(-1))).days.push(x);
  }
  const changed = x => Object.keys(edit[x.id] || {}).some(k => String(edit[x.id][k]).trim() !== String(pick(x)[k]).trim());
  const set = (id, k, v) => setEdit(e => ({ ...e, [id]: { ...e[id], [k]: v } }));

  const save = async w => {
    setBusy(w.key); setMsg(m => ({ ...m, [w.key]: '' }));
    const todo = w.days.filter(changed);
    const lines = [];
    for (const s of [...new Set(todo.map(x => x.series))]) {
      const mine = todo.filter(x => x.series === s);
      const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'modules', series: s, name: mine[0].programName, modules: mine.map(x => ({ id: x.id, ...edit[x.id] })), before: Object.fromEntries(mine.map(x => [x.id, pick(x)])) }) }).catch(() => null);
      const j = await res?.json().catch(() => ({}));
      lines.push(res?.ok ? j.message : (Object.values(j?.errors || {})[0] || j?.error || 'Couldn’t save. Try again.'));
    }
    setBusy(''); setMsg(m => ({ ...m, [w.key]: [...new Set(lines)].join(' ') }));
    await load(); router.refresh();
  };
  const addWeekend = async () => {
    if (!confirm('Add one more weekend after the last one (a Saturday Open Session and a Sunday Practicum, at the same rhythm)? You can move the dates afterwards on each program’s page.')) return;
    setBusy('add'); setErr('');
    for (const s of series) {
      const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'add-session', series: s }) }).catch(() => null);
      if (!res?.ok) { const j = await res?.json().catch(() => ({})); setErr(j?.error || 'Couldn’t add the weekend.'); }
    }
    setBusy(''); await load(); router.refresh();
  };

  return (
    <section className="pg-card wk" aria-label="Weekend workshops">
      <div className="pg-card-head"><h2>Weekend workshops</h2><span className="sub">{weekends.length} coming · type straight into any box, then save that weekend</span></div>
      {weekends.length === 0 ? <p className="ops-empty">No weekend workshops on the calendar yet.</p> : (
        <ol className="wk-list">{weekends.map(w => {
          const dirty = w.days.some(changed);
          return (
            <li key={w.key} className={dirty ? 'changed' : ''}>
              <p className="wk-when">Weekend of {long(w.days[0].date)}{w.days.length > 1 ? ` – ${long(w.days.at(-1).date)}` : ''} {year(w.key) !== today.slice(0, 4) ? year(w.key) : ''}</p>
              <div className="wk-days">{w.days.map(x => (
                <div key={x.id} className="wk-day">
                  <p className="wk-kind">{dow(x.date) === 6 ? 'Saturday' : dow(x.date) === 0 ? 'Sunday' : long(x.date)} · {x.programName}<a href={`/ops/programs/${encodeURIComponent(x.id)}`}>Open</a></p>
                  <input aria-label={`${long(x.date)} title`} placeholder="Title of this session" value={edit[x.id]?.module ?? ''} maxLength={120} disabled={!!busy} onChange={e => set(x.id, 'module', e.target.value)} />
                  <textarea aria-label={`${long(x.date)} description`} placeholder="Two or three sentences for the website and Circle" rows={2} value={edit[x.id]?.summary ?? ''} disabled={!!busy} onChange={e => set(x.id, 'summary', e.target.value)} />
                  <FacultyPicker label={`${long(x.date)} faculty`} value={edit[x.id]?.teachers ?? ''} names={faculty} disabled={!!busy} onChange={v => set(x.id, 'teachers', v)} />
                  {dow(x.date) === 6 && <OneOff values={x.values} />}
                </div>))}
              </div>
              <div className="bar">
                <button type="button" className="chip primary" disabled={!!busy || !dirty} onClick={() => save(w)}>{busy === w.key ? 'Saving…' : dirty ? 'Save this weekend' : 'No changes'}</button>
                {dirty && <button type="button" className="chip" disabled={!!busy} onClick={() => setEdit(e => ({ ...e, ...Object.fromEntries(w.days.map(x => [x.id, pick(x)])) }))}>Undo</button>}
                {msg[w.key] && <span className="hint">{msg[w.key]}</span>}
              </div>
            </li>);
        })}</ol>)}
      <div className="bar"><button type="button" className="chip" disabled={!!busy} onClick={addWeekend}>{busy === 'add' ? 'Adding…' : '+ Add a weekend'}</button>{err && <span className="hint">{err}</span>}</div>
    </section>);
}
