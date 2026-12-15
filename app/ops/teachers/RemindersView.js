import { loadTeam } from '@/lib/calendar';
import { reminderRows, todayET } from '@/lib/events';
import { isStaff, canEditEvents } from '@/lib/ops/nav';
import { recipientsFor } from '@/lib/ops/teacherreminder';
import { emailBook } from '@/lib/ops/teacheremails';
import { remindersBetween, reminderLogAvailable, LOG_START } from '@/lib/ops/reminderlog';
import Shell, { opsUser } from '../Shell';
import '../social/social.css';
import '../email/email.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Teacher reminders — Embodied Philosophy', robots: { index: false, follow: false } };

// Teachers › Reminders (Dec 2026): sessions from today to three weeks ahead (the "Past week" tab shows the week gone), who its reminders go to, and for each of the three
// reminders (a week before, the day before, the day of) whether it went, failed, or when it is due. Reads the Master Schedule rows the daily
// job reads, the Team tab, and the reminder log (lib/ops/reminderlog.js) the daily job and "Send teachers the link" write to. Sends nothing.
const add = (d, n) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const at = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
const first = v => (Array.isArray(v) ? v[0] : v) || '';
const STAGES = [['week', 'A week before', -7], ['day', 'The day before', -1], ['today', 'The day of', 0]];

// One reminder's state for one address: sent / failed / due / today / missed / unknown (before records began, or no database)
function stateOf({ due, today, recs, logged }) {
  const ok = recs.find(r => r.ok), bad = recs.find(r => !r.ok);
  if (ok) return { cls: ok.error ? 'flag' : 'ok', text: `Sent ${at(ok.sent_at)}${ok.error ? ` · ${ok.error.toLowerCase()}` : ''}` };
  if (bad) return { cls: 'bad', text: `Didn’t send: ${bad.error || 'the email failed'}` };
  if (due > today) return { cls: '', text: `Due ${day(due)}` };
  if (!logged || due < LOG_START) return { cls: '', text: 'Before records began' };
  if (due === today) return { cls: '', text: 'Due today, 8:00 ET' };
  return { cls: 'bad', text: 'Not sent' };
}

export default async function RemindersView({ searchParams } = {}) {
  const user = await opsUser(isStaff), today = todayET(), sp = (await searchParams) || {};
  const from = add(today, -7), to = add(today, 21), onlyProblems = first(sp.problems) === '1', past = first(sp.when) === 'past';
  const [cal, team, log, find] = await Promise.all([
    reminderRows().catch(() => null), loadTeam().catch(() => []), reminderLogAvailable() ? remindersBetween(from, to).catch(() => null) : null, emailBook().catch(() => null)]);
  const byEmail = Object.fromEntries(team.filter(t => t.email).map(t => [t.email.trim(), t]));
  const logged = Array.isArray(log), recs = log || [];
  const sessions = (cal || []).filter(ev => ev.date >= from && ev.date <= to && !/cancel/i.test(String(ev.status || '')))
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
    .map(ev => {
      const id = ev.id || ev.sched_id, people = [...recipientsFor(ev, byEmail, find)];
      const mine = recs.filter(r => r.event_id === id && r.session_date === ev.date);
      const rows = people.map(([email, p]) => ({
        email, name: p.name, role: p.role,
        stages: STAGES.map(([k, label, off]) => ({ k, label, ...stateOf({ due: add(ev.date, off), today, recs: mine.filter(r => r.stage === k && r.email === email), logged }) })),
        byHand: mine.filter(r => r.stage === 'link' && r.email === email && r.ok),
      }));
      const problem = !people.length || rows.some(r => r.stages.some(s => s.cls === 'bad'));
      return { ev, id, rows, problem };
    });
  const upcoming = sessions.filter(s => s.ev.date >= today), gone = sessions.filter(s => s.ev.date < today).reverse();
  const inTab = past ? gone : upcoming;
  const shown = onlyProblems ? inTab.filter(s => s.problem) : inTab;
  // shown in Teachers (from People) and in Programs › Delivery checks: its own links stay where it is shown
  const at0 = first(sp.view) === 'teacher-reminders' ? '/ops/programs?view=teacher-reminders' : '/ops/teachers?view=reminders';
  const link = (when, problems) => `${at0}${when ? `&when=${when}` : ''}${problems ? '&problems=1' : ''}`;
  const tiles = [
    [upcoming.length, 'Sessions coming up', 'next three weeks'],
    [upcoming.filter(s => !s.rows.length).length, 'With no teacher email', 'nobody gets a reminder'],
    [recs.filter(r => r.ok && r.stage !== 'link').length, 'Reminders sent', 'past week and coming up'],
    [sessions.filter(s => s.rows.some(r => r.stages.some(x => x.cls === 'bad'))).length, 'Didn’t send', 'failed or missed, past week too'],
  ];
  const editor = canEditEvents(user);
  return (
    <Shell user={user} current="teachers" eyebrow={first(sp.view) === "teacher-reminders" ? "Programs · Delivery checks" : "Teachers · People"} title="Teacher reminders"
      desc="Each session’s three reminder emails to its teachers (a week before, the day before, the day of) and whether each one went. They go only to the addresses in the session’s Teacher/Host Emails, from the daily job at 8:00 ET.">
      <div className="soc">
        <div className="ops-tiles" role="list">
          {tiles.map(([n, l, i]) => <div className="ops-tile" role="listitem" key={l}><span className="n">{n}</span><span className="l">{l}</span><span className="l">{i}</span></div>)}
        </div>
        {!cal && <p className="ops-err" role="alert">Couldn’t read the Master Schedule. Try again shortly.</p>}
        {!logged && <p className="ops-note">The reminder record isn’t available right now (the database didn’t answer), so this page can show what is due but not what was sent.</p>}
        <nav className="ops-filters" aria-label="Which sessions">
          <a href={link('', onlyProblems)} aria-current={!past ? 'page' : undefined}>Coming up · {upcoming.length}</a>
          <a href={link('past', onlyProblems)} aria-current={past ? 'page' : undefined}>Past week · {gone.length}</a>
        </nav>
        <p><a className="soc-btn small" href={link(past ? 'past' : '', !onlyProblems)}>{onlyProblems ? 'Show every session' : 'Only sessions with a problem'}</a></p>
        {!shown.length && <p className="ops-empty">{onlyProblems ? 'No problems here: every session has someone to remind, and nothing failed.' : past ? 'No sessions in the past week.' : 'No sessions in the next three weeks.'}</p>}
        {shown.map(({ ev, id, rows }) => (
          <section key={id + ev.date} className="soc-panel" aria-label={ev.title}>
            <div className="ph"><h2><span className="mono meta">{day(ev.date)}{ev.time ? ` · ${ev.time}` : ''}</span> {ev.title}</h2>
              <a className="soc-btn small" href={`/ops/programs/${encodeURIComponent(id)}`}>{editor ? 'Open the session' : 'View'}</a></div>
            {!rows.length ? <p className="ops-empty"><span className="gchip bad">No teacher email</span> Nobody gets reminders for this session. Add the teacher’s email under “Reminder emails” on the session.</p> : (
              <ul className="em-list">{rows.map(r => (
                <li key={r.email} className="em-row"><div className="b"><b>{r.name || r.email}</b>{r.name ? <span className="sub"> · {r.email}</span> : null}<span className="sub"> · {r.role}</span>
                  <span className="chips">{r.stages.map(s => <span key={s.k} className={`gchip ${s.cls}`} title={s.label}>{s.label}: {s.text}</span>)}
                    {r.byHand.map((h, i) => <span key={i} className="gchip ok">Link sent by hand {at(h.sent_at)}</span>)}</span></div></li>))}</ul>)}
          </section>))}
      </div>
    </Shell>);
}
