'use client';
import { useCallback, useEffect, useState } from 'react';
import { colourOf } from '@/lib/ops/emailprograms';
import AdsStrip from '../marketing/AdsStrip';

// Marketing › Marketing Calendar (Dec 17 2026; the one calendar: it replaced Email Promotions' Email calendar). Every email by the day it goes
// out, program sessions, launch dates and ads, in the old Email calendar's compact chips coloured by programme, so a busy day still fits.
// Each layer can be hidden. A planned email can be dragged to another day (a scheduled one asks first, and Kit then sends on the new day).
// children: the count cards, shown between the ads strip and the controls. Data: GET /api/ops/email/plan?what=calendar.
const iso = d => d.toISOString().slice(0, 10);
const at = s => new Date(s + 'T12:00:00Z');
const add = (s, n) => { const d = at(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const mondayOf = s => add(s, -((at(s).getUTCDay() + 6) % 7));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
const long = s => at(s).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const post = async body => { const res = await fetch('/api/ops/email/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await res.json().catch(() => ({})); if (!res.ok) throw new Error(j.error || 'Couldn’t save that'); return j; };
const DOWS = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const LAYERS = [['emails', 'Emails'], ['sessions', 'Program sessions'], ['launches', 'Launch dates'], ['ads', 'Ads']];
const KEY = 'ops-mkcal-hide';

function range(view, cursor) {
  if (view === 'week') { const m = mondayOf(cursor); return [m, add(m, 6)]; }
  const first = cursor.slice(0, 8) + '01', last = iso(new Date(Date.UTC(+cursor.slice(0, 4), +cursor.slice(5, 7), 0, 12)));
  return view === 'list' ? [first, last] : [mondayOf(first), add(mondayOf(last), 6)];
}
// An email's look: sent, scheduled, or still to schedule (dashed)
const emailClass = i => (i.status === 'Sent' ? 'sent' : i.status === 'Scheduled' ? 'sched' : 'draft');
const mark = i => (i.status === 'Sent' ? '✓' : i.status === 'Scheduled' ? '●' : '○');
const paint = key => { const [bg, fg] = colourOf(key); return { background: bg, color: fg }; };

export default function MonthCalendar({ start, children }) {
  const [view, setView] = useState('month'); const [cursor, setCursor] = useState(start || today());
  const [d, setD] = useState(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState(''); const [hide, setHide] = useState('');
  const [from, to] = range(view, cursor), month = cursor.slice(0, 7);
  const load = useCallback(async (fresh = false) => {
    const res = await fetch(`/api/ops/email/plan?what=calendar&from=${from}&to=${to}&month=${month}${fresh ? '&fresh=1' : ''}`).catch(() => null), j = await res?.json().catch(() => ({})) || {};
    if (!res?.ok) { setErr(j.error || 'Couldn’t read the calendar'); return; } setErr(''); setD(j);
  }, [from, to, month]);
  useEffect(() => { setD(null); load(); }, [load]);
  // What this browser hid last time (read after the first paint so the server's page and the browser's agree)
  useEffect(() => { try { setHide(window.localStorage.getItem(KEY) || ''); } catch { /* private window */ } }, []);
  // On a phone the month is too narrow to read: open on the list (Month is still a press away)
  useEffect(() => { if (window.matchMedia?.('(max-width: 700px)').matches) setView('list'); }, []);
  const toggle = (k, on) => {
    const next = new Set(hide.split(' ').filter(Boolean)); if (on) next.delete(k); else next.add(k);
    const v = [...next].join(' '); setHide(v); try { window.localStorage.setItem(KEY, v); } catch { /* not remembered */ }
  };
  const shown = k => !hide.split(' ').includes(k);
  const step = n => setCursor(c => view === 'week' ? add(c, 7 * n) : iso(new Date(Date.UTC(+c.slice(0, 4), +c.slice(5, 7) - 1 + n, 1, 12))));
  const canEdit = d?.canEdit, ads = d?.ads;

  const move = async (item, date) => {
    if (!item.id || item.date === date) return;
    const sched = item.status === 'Scheduled';
    if (sched && !confirm(`“${item.title}” is already scheduled in Kit for ${item.date}.\n\nMove it to ${long(date)}? Kit will send it on the new day instead. Nothing is sent now.`)) return;
    setErr(''); setMsg('');
    try { await post({ action: 'reschedule', id: item.id, date, confirm: sched }); setMsg(sched ? 'Rescheduled in Kit.' : `Moved to ${long(date)}.`); await load(true); } catch (e) { setErr(e.message); }
  };
  const open = async item => {
    if (item.kind === 'plan') { window.location.href = `/ops/emails?view=compose-email&id=${item.id}`; return; }
    if (!canEdit || !confirm(`Take “${item.title}” into the Ops plan?\n\nThen you can edit it here and drag it to another day. Kit is not changed.`)) return;
    try { const j = await post({ action: 'adopt', kit_id: item.kit_id }); window.location.href = `/ops/emails?view=compose-email&id=${j.id}`; } catch (e) { setErr(e.message); }
  };
  const Email = ({ i }) => {
    const draggable = canEdit && i.kind === 'plan' && i.status !== 'Sent';
    return <button type="button" className={`mk-c ${emailClass(i)}${i.conflict ? ' warn' : ''}`} style={paint(i.program)} draggable={draggable} title={`Email: ${i.title} · ${i.status}${i.audience ? ' · ' + i.audience : ''}${draggable ? ' · drag to move' : ''}`}
      onDragStart={e => e.dataTransfer.setData('text/plain', JSON.stringify(i))} onClick={() => open(i)}><span className="s">{mark(i)}</span> {i.title}{i.conflict ? ' ⚠' : ''}</button>;
  };
  const itemsOn = date => {
    const out = [];
    if (shown('launches')) for (const l of (d?.launches || []).filter(l => l.date === date)) out.push(<a key={l.key} className="mk-c" style={paint('LAUNCH')} href={l.href} title={`Launch: ${l.title}`}><span className="s">▲</span> {l.title}</a>);
    if (shown('ads') && ads) for (const a of ads.starts.filter(a => a.date === date)) out.push(<a key={a.key} className={`mk-c ${a.built || a.date < today() ? 'ad' : 'adlate'}`} href={`/ops/campaigns?view=calendar#r${a.row}`} title={`Ad campaign starts: ${a.title}${a.built ? '' : ' (not built in Meta yet)'}`}><span className="s">◆</span> {a.title}{a.built ? '' : ' · not built'}</a>);
    if (shown('emails')) {
      const its = (d?.items || []).filter(i => i.date === date), auto = its.filter(i => i.kind === 'auto').length;
      for (const i of its.filter(i => i.kind !== 'auto')) out.push(<Email key={i.key} i={i} />);
      if (auto) out.push(<span key="auto" className="mk-c auto" title="Meditation Monday and session reminders Kit sends on its own">{auto} automatic</span>);
    }
    if (shown('sessions')) for (const e of (d?.events || []).filter(e => e.date === date)) out.push(<a key={e.id} className="mk-c session" style={{ borderLeftColor: colourOf(e.program)[0] }} href={`/ops/programs/${encodeURIComponent(e.id)}`} title={`Session: ${e.title}`}>{e.title}</a>);
    return out;
  };
  const Day = ({ date, out: dim }) => {
    const warn = (d?.warnings || []).filter(w => w.date === date);
    return (
      <div className={`day${dim ? ' out' : ''}${date === today() ? ' today' : ''}`} onDragOver={e => canEdit && e.preventDefault()} onDrop={e => { e.preventDefault(); try { move(JSON.parse(e.dataTransfer.getData('text/plain')), date); } catch { /* not an email */ } }} aria-label={long(date)}>
        <span className="dnum">{at(date).getUTCDate()}{date === today() ? ' · today' : ''}
          {warn.length > 0 && <span className="mk-warn" title={warn.map(w => w.text).join('\n')} aria-label={warn.map(w => w.text).join('. ')}> ⚠</span>}
          {canEdit && <a className="mk-plus" href={`/ops/emails?view=compose-email&date=${date}`} aria-label={`New email on ${long(date)}`}>+</a>}</span>
        {itemsOn(date)}
      </div>);
  };
  const days = []; for (let x = from; x <= to; x = add(x, 1)) days.push(x);
  const weeks = []; for (let k = 0; k < days.length; k += 7) weeks.push(days.slice(k, k + 7));
  const title = view === 'week' ? `${long(from)} – ${long(to)}` : at(cursor).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <div className="mk">
      {err && <p className="mk-alert" role="alert">{err}</p>}{msg && <p className="mk-note" role="status">{msg}</p>}
      {shown('ads') && ads && (<>
        {ads.live.length > 0 && <p className="mk-note"><b>Ads live now:</b> {ads.live.join(' · ')}</p>}
        {view === 'month' && <AdsStrip strip={ads.strip} />}
        {!ads.ok && <p className="mk-alert">Couldn’t read the ads plan (the Ads Schedule tab) just now.</p>}
      </>)}
      {children}
      <div className="mk-row mk-above">
        <nav className="mk-links" aria-label="Dates">
          <button type="button" className="btn btn-ghost" onClick={() => step(-1)} aria-label="Earlier">‹</button>
          <b className="mk-title">{title}</b>
          <button type="button" className="btn btn-ghost" onClick={() => step(1)} aria-label="Later">›</button>
          <button type="button" className="btn btn-ghost" onClick={() => setCursor(today())}>Today</button>
          <span className="mk-seg" role="group" aria-label="View">{['month', 'week', 'list'].map(v => <button type="button" key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</span>
        </nav>
        <fieldset className="mk-layers" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="sr">Show on the calendar</legend><span aria-hidden="true">Show</span>
          {LAYERS.filter(([k]) => k !== 'ads' || ads).map(([k, label]) => <label key={k}><input type="checkbox" checked={shown(k)} onChange={e => toggle(k, e.target.checked)} />{label}</label>)}
        </fieldset>
      </div>
      {d?.error && <p className="mk-alert" role="status">{d.error}</p>}
      {!d ? <p className="mk-note">Reading Kit and the plan…</p> : view === 'list' ? (
        <section className="mk-list" aria-label="List">
          {days.map(x => ({ x, its: itemsOn(x) })).filter(r => r.its.length).map(({ x, its }) => <div key={x} className="mk-lday"><span className="dnum">{long(x)}</span><div>{its}</div></div>)}
          {!days.some(x => itemsOn(x).length) && <p className="mk-note">Nothing this month with these layers on.</p>}
        </section>
      ) : (
        <section className={`mk-month${view === 'week' ? ' week' : ''}`} aria-label={title}>
          <div className="dows">{DOWS.map(x => <span key={x}>{x}</span>)}</div>
          {weeks.map(w => <div className="wk" key={w[0]}>{w.map(x => <Day key={x} date={x} out={view === 'month' && x.slice(0, 7) !== month} />)}</div>)}
        </section>)}
      {d && shown('emails') && (
        <section className="mk-strip" aria-label="No date yet">
          <div className="mk-row" style={{ marginBottom: 10 }}><h2 className="mk-h3">No date yet</h2><span className="mk-note">{canEdit ? 'Drag one onto a day to give it a date.' : 'Emails written but not given a day.'}</span></div>
          {!d.tray.length ? <p className="mk-note">Every draft has a date.</p> : <div className="mk-tray">{d.tray.map(i => <Email key={i.key} i={i} />)}</div>}
        </section>)}
      {d?.warnings.length > 0 && (
        <section aria-label="Worth a look"><h2 className="mk-h3">Worth a look</h2>
          <ul className="mk-warns">{d.warnings.map((w, k) => <li key={k}><span className="dnum">{long(w.date)}</span> {w.text}</li>)}</ul></section>)}
      <p className="mk-note">Colours are programmes. Emails: ● scheduled, ✓ sent, ○ not scheduled yet (outlined). ▲ is a launch date, ◆ an ad campaign’s first day, and a line with a coloured edge a program session. Each item opens where it’s worked on.</p>
    </div>);
}
