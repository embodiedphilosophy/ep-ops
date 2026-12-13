import { getHealth } from '@/lib/ops/health';
import { handbookFor } from '@/lib/ops/helplinks';
import RecheckButton from './RecheckButton';

const WORD = { ok: 'Fine', warn: 'Look soon', bad: 'Needs you', unknown: 'Couldn’t check' };
const at = iso => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/New_York' }).replace(/^24:/, '00:');

// "Health this week": seven plain checks with a colour, the sentence, and where to go. Amber and red lines also say what to do (the Handbook).
// Cached for ten minutes (lib/ops/health.js); "checked at" is when it was last really checked.
export default async function Health({ full = false }) {
  const h = await getHealth();
  return (
    <section className="td-panel td-health" id="health" aria-label="Health this week">
      <h2>Health this week <span className={`hl ${h.level}`}>{h.level === 'ok' ? 'All fine' : h.level === 'bad' ? 'Something needs you' : h.level === 'warn' ? 'Worth a look' : 'Not all could be checked'}</span></h2>
      <ul>{h.items.map(i => (
        <li key={i.key} className={i.level}>
          <span className="dot" role="img" aria-label={WORD[i.level]} />
          <span className="t"><b>{i.name}</b><small>{i.line}</small></span>
          {i.level !== 'ok' && <span className="acts"><a className="chip" href={i.fix}>{i.fixLabel}</a>{(i.level === 'warn' || i.level === 'bad') && <a className="chip" href={handbookFor(i.key, i.help)}>What to do</a>}</span>}
        </li>))}
      </ul>
      <p className="hb-meta">Checked at {at(h.at)} ET. <RecheckButton /></p>
    </section>);
}
