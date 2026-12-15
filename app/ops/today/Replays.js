import { replayWatch, LIMIT_HOURS } from '@/lib/ops/replays';
import ReplayFix from './ReplayFix';

const STEP = { '': 'Nothing came through from Zoom', recording: 'Recording received, not on Vimeo', vimeo: 'On Vimeo, not in Circle', circle: 'Circle step ran, no link came back' };
const day = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

// Replays post themselves (Zoom → trim + trailer → Vimeo → Circle, in Make). Today only says something when one didn't: a session whose
// replay isn't in Circle 24 hours after it ended, with the last step the automation reached and where to look. Nothing shows when all is well.
// canFix: may paste the Circle link of a replay fixed by hand (the email and media team).
export default async function Replays({ canFix = false }) {
  const w = await replayWatch().catch(() => null);
  if (!w?.late.length) return null;
  return (
    <section className="td-panel td-replays" id="replays" aria-label="Replays that didn’t post">
      <h2 className="late">{w.late.length === 1 ? 'A replay didn’t post' : `${w.late.length} replays didn’t post`} <span>{w.late.length}</span></h2>
      <p className="ops-meta">Replays go to Circle on their own. These haven’t arrived {LIMIT_HOURS} hours after the session ended. Each stays here until its replay is in Circle.</p>
      <ul className="td-replay-list">{w.late.map(e => (
        <li key={e.sched_id || e.id}>
          <b>{e.title}</b> <span className="ops-meta">{day(e.date)}{e.teachers ? ` · ${e.teachers}` : ''}</span>
          <span className="st red"><span className="dot red" aria-hidden="true" />{STEP[e.stage] || STEP['']}</span>
          <small>{e.why}</small>
          {canFix && <ReplayFix id={e.sched_id || e.id} title={e.title} />}
        </li>))}
      </ul>
    </section>);
}
