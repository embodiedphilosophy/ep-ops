import { scheduledJobs, SYSTEMS } from '@/lib/ops/jobs';
import { metaAdsStatus } from '@/lib/ops/meta-ads';
import { twilioStatus } from '@/lib/ops/twilio';
import { makeMoves, MODE_LABEL } from '@/lib/ops/makemoves';

// Settings › Connections and jobs › Systems and jobs. Connection health (is each system answering?) is a later piece; until then this lists
// what the dashboard talks to and the jobs that run on their own. Everything here is read from files; nothing is checked or run.
// The Meta ads row says only what can be known without calling Meta: which settings are in place (by name, never the value) and the mode.
function MetaAds({ what }) {
  const m = metaAdsStatus();
  const note = { not_connected: 'Add the access key and the ad account in Vercel to connect.', dry_run: 'Connected, not yet checked with Meta. Every change is only written down as a dry run.', live: 'Changes you confirm in Ads are sent to Meta.' }[m.mode];
  return (
    <>
      <p>{what}</p>
      <p><b>{m.label}.</b> {note}</p>
      <ul aria-label="Meta ads settings">{m.settings.map(x => <li key={x.name}>{x.what} (<code>{x.name}</code>): {x.set ? (x.name === 'META_ADS_LIVE' ? 'live' : 'set') : 'not set'}</li>)}</ul>
    </>
  );
}

// The alerts row: which Twilio settings are in place (by name, never the value) and what that means for how alerts reach people.
function Alerts({ what }) {
  const t = twilioStatus();
  return (
    <>
      <p>{what}</p>
      <p><b>{t.label}.</b> {t.note}</p>
      <ul aria-label="Alert settings">{t.settings.map(x => <li key={x.name}>{x.what} (<code>{x.name}</code>): {x.set ? 'set' : 'not set'}</li>)}</ul>
    </>
  );
}

const when = at => new Date(at).toLocaleString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' UTC';
function LastRun({ last }) {
  if (!last) return <span className="ops-empty">Not run yet</span>;
  if (last.error) return <span>{when(last.at)}: didn’t finish ({last.error})</span>;
  return <span>{when(last.at)}: {last.note || <>{last.dry ? 'would have done' : 'did'} {last.done} of {last.waiting} waiting{last.failed ? `, ${last.failed} failed` : ''}{last.left ? `, ${last.left} left for next time` : ''}</>}{last.note && last.dry ? ' (dry run)' : ''}</span>;
}

export default async function Connections() {
  const jobs = scheduledJobs(), { moves, recordings } = await makeMoves();
  return (
    <div className="ops-conn">
      <section className="bz-panel" aria-label="Connections">
        <h2 className="ops-sub">What the dashboard talks to</h2>
        <div className="ops-table-wrap"><table className="ops-table">
          <thead><tr><th>System</th><th>What the dashboard does with it</th></tr></thead>
          <tbody>{SYSTEMS.map(([n, w]) => <tr key={n}><td><b>{n}</b></td><td>{n === 'Meta ads' ? <MetaAds what={w} /> : n === 'Alerts by text and WhatsApp' ? <Alerts what={w} /> : w}</td></tr>)}</tbody>
        </table></div>
        <p className="ops-empty">Whether each one is answering right now isn’t shown yet.</p>
      </section>
      <section className="bz-panel" aria-label="Moved off Make">
        <h2 className="ops-sub">Moved off Make <span>{moves.length}</span></h2>
        <div className="ops-table-wrap"><table className="ops-table">
          <thead><tr><th>Job</th><th>Where it runs now</th><th>Status</th><th>Last run</th></tr></thead>
          <tbody>{moves.map(m => <tr key={m.name}><td><b>{m.name}</b><br />{m.what}<br /><small>Was in Make: {m.make}.</small></td><td>{m.where}</td><td><b>{MODE_LABEL[m.mode]}</b>{m.mode !== 'live' && <><br /><small>{m.switchOn}</small></>}</td><td>{m.mode === 'website' ? <span className="ops-empty">Not shown here yet</span> : m.key === 'social_images' ? <span className="ops-empty">Runs when a picture is saved</span> : <LastRun last={m.last} />}</td></tr>)}</tbody>
        </table></div>
        <p className="ops-empty">Each job is a dry run until it’s switched on, so it can be checked here first.</p>
        {recordings.length > 0 && <>
          <h3 className="ops-sub">Recordings on their way to Circle <span>{recordings.length}</span></h3>
          <div className="ops-table-wrap"><table className="ops-table">
            <thead><tr><th>Session</th><th>Where it’s got to</th></tr></thead>
            <tbody>{recordings.map(r => <tr key={r.key}><td><b>{r.label || r.key}</b><br /><small>{r.posted_at ? `Posted ${when(r.posted_at)}` : `Waiting since ${when(r.created)}`}</small></td><td>{r.result?.link ? <a href={r.result.link}>{r.result.error ? 'Posted, with a problem' : 'Posted'}: {(r.result.done || []).join(', ')}</a> : r.last_check}{r.result?.error && <><br /><small>{r.result.error}</small></>}{r.alerted && !r.posted_at && <><br /><small>Jacob has been sent a note in Motion.</small></>}</td></tr>)}</tbody>
          </table></div>
        </>}
      </section>
      <section className="bz-panel" aria-label="Scheduled jobs">
        <h2 className="ops-sub">Jobs that run on their own <span>{jobs.length}</span></h2>
        <div className="ops-table-wrap"><table className="ops-table">
          <thead><tr><th>Job</th><th>When</th><th>What it does</th></tr></thead>
          <tbody>{jobs.map(j => <tr key={j.path}><td><b>{j.name}</b></td><td>{j.when}</td><td>{j.what}</td></tr>)}</tbody>
        </table></div>
        <p className="ops-empty">Times are UTC. Nothing is run from this page.</p>
      </section>
    </div>
  );
}
