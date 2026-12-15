import { notFound } from 'next/navigation';
import Shell, { opsUser } from '../../Shell';
import { isStaff, isDirectorOrGM } from '@/lib/ops/nav';
import { loadFixes } from '@/lib/ops/fixes';
import { systemOf, urgencyOf, linksFor, promptFor, isOpenFix, mayDo, pill, sheetUrl } from '@/lib/ops/fixmath';
import { FEEDBACK } from '@/lib/ops/store';
import { handbookFor } from '@/lib/ops/helplinks';
import CopyPrompt from './CopyPrompt';
import FixActions from './FixActions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'A fix — Embodied Philosophy', robots: { index: false, follow: false } };

const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET'; };

// One report. Everyone sees what was reported and where it stands; the fixer (and directors) also get "Fix it with Claude": the prompt to copy,
// the place to paste it, and the links that go with this system (recent changes and Undo, error messages, fixes waiting to go live, the tool itself).
export default async function FixPage({ params, searchParams }) {
  const user = await opsUser(isStaff);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const fix = (await loadFixes({ fresh: true })).find(f => f.id === id);
  if (!fix) notFound();
  const lead = isDirectorOrGM(user), s = systemOf(fix.system), u = urgencyOf(fix.urgency), who = { lead, name: user.name };
  const origin = process.env.OPS_ORIGIN || 'https://ops.embodiedphilosophy.com';
  const can = { start: mayDo(fix, 'start', who), withdraw: mayDo(fix, 'withdraw', who), reopen: mayDo(fix, 'reopen', who) };

  return (
    <Shell user={user} current="fixes" eyebrow={`Errors & Fixes · ${fix.id}`} title={fix.title}>
      <p className="ops-meta"><a href="/ops/fixes">← Errors & Fixes</a></p>
      {sp?.sent === '1' && <p className="fx-sent" role="status">Sent. It’s on {fix.fixer.split(' ')[0]}’s task list now, and you can follow it here.</p>}
      <div className="fx-grid">
        <section className="fx-card">
          <p><span className={pill(fix.status)}>{fix.status}</span> {isOpenFix(fix) && <span className={fix.urgency === 'blocked' ? 'fx-pill wait' : 'fx-pill'}>{u.label}</span>}</p>
          <dl className="fx-dl">
            <dt>Where</dt><dd>{s.label}</dd>
            <dt>What’s happening</dt><dd className="fx-pre">{fix.description}</dd>
            {fix.needed && <><dt>What’s needed</dt><dd className="fx-pre">{fix.needed}</dd></>}
            {fix.page_url && <><dt>The page</dt><dd><a href={fix.page_url} target="_blank" rel="noopener noreferrer">{fix.page_url}</a></dd></>}
            {fix.screenshot && <><dt>Screenshot</dt><dd><a href={fix.screenshot} target="_blank" rel="noopener noreferrer">Open the screenshot</a></dd></>}
            <dt>Reported</dt><dd>{fix.reported_by} · {when(fix.reported_at)}</dd>
            {fix.source && <><dt>In the feedback sheet</dt><dd><a href={sheetUrl(FEEDBACK())} target="_blank" rel="noopener noreferrer">{fix.source.replace('!', ', row ')}</a></dd></>}
            <dt>Fixing it</dt><dd>{fix.fixer || '—'}</dd>
            {fix.notes && <><dt>Notes</dt><dd className="fx-pre">{fix.notes}</dd></>}
            {fix.link && <><dt>The fix</dt><dd><a href={fix.link} target="_blank" rel="noopener noreferrer">{fix.link}</a></dd></>}
            {fix.fixed_by && <><dt>{fix.status === 'Fixed' ? 'Fixed by' : 'Closed by'}</dt><dd>{fix.fixed_by} · {when(fix.fixed_at)}</dd></>}
          </dl>
          <FixActions id={fix.id} status={fix.status} notes={fix.notes} link={fix.link} can={can} lead={lead} />
        </section>

        {lead && (
          <section className="fx-card fx-claude">
            <h2 className="hb-h">Fix it with Claude</h2>
            {s.code ? (
              <ol className="fx-steps">
                <li><b>Is the whole site broken right now?</b> Put the last working version back first: open <a href={linksFor(s).find(l => l.key === 'deploys').href} target="_blank" rel="noopener noreferrer">Recent changes</a>, find the last one marked Ready from before it broke, and choose <i>Instant Rollback</i> from its ⋯ menu. Then carry on below to fix it properly.</li>
                <li>Copy the prompt, open Claude Code, choose <b>{s.repo}</b> and paste it.</li>
                <li>Claude explains the cause, makes the fix and gives you two links: a <b>preview</b> and a <b>pull request</b>.</li>
                <li>Open the preview. If it looks right, open the pull request and click <b>Merge</b>. It’s live within a couple of minutes.</li>
                <li>Paste Claude’s last line into the notes below and mark it fixed.</li>
              </ol>
            ) : (
              <ol className="fx-steps">
                <li>Open {s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer">{s.label.split(' (')[0]}</a> : 'the tool'} in Chrome, on the page where it’s going wrong.</li>
                <li>Copy the prompt, then click the Claude icon in Chrome’s toolbar (Claude in Chrome) and paste it, so Claude can see the page. No extension? Paste it into Claude instead and follow its steps.</li>
                <li>Claude tells you the cause first, and asks before saving, sending or deleting anything.</li>
                <li>Paste Claude’s last line into the notes below and mark it fixed.</li>
              </ol>
            )}
            <CopyPrompt text={promptFor(fix, origin)} />
            <div className="fx-links">
              {linksFor(s).map(l => <a key={l.key} className={`chip${l.main ? ' primary' : ''}`} href={l.href} target="_blank" rel="noopener noreferrer">{l.label}</a>)}
              <a className="chip" href={handbookFor(`fix-${s.key}`, s.help || fix.title)}>What the Handbook says</a>
            </div>
            <p className="hint">Not something Claude should touch? Checkouts, prices, payment links, ad budgets and emails to students wait for Jake: mark it “Needs Jake” and add a line saying why.</p>
          </section>)}
      </div>
    </Shell>);
}
