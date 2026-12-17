'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { TABS } from '@/lib/ops/words';
import { copyFillChanges } from '@/lib/ops/copyfill';

// Copy: fill in from the words already in use (the year's theme, the landing page's questions, the Email Plan's subject lines).
// Shows exactly what would be added and saves nothing until Confirm. Only adds; never replaces what is already written.
export default function CopyFill({ series, proposal, words, updated }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setMsg('');
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'words', series, changes: copyFillChanges(words, proposal), before: updated }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    router.refresh();
  };
  const tabs = TABS.filter(([k]) => proposal.add[k].length);
  return (
    <section className="pf-panel cu-fill" aria-label="Fill in from what we already use">
      <h2>Fill in from what we already use</h2>
      {proposal.sources.length > 0 && <p className="pf-sub">From {proposal.sources.length > 1 ? `${proposal.sources.slice(0, -1).join(', ')} and ${proposal.sources.at(-1)}` : proposal.sources[0]}.</p>}
      {proposal.empty ? <p className="pk-none">Everything those can tell this program’s copy is already here.</p> : <>
        <p>This would add the following. It only adds: nothing you have already written is changed, and nothing is posted, sent or changed on the website or in Kit.</p>
        <ul className="cu-fill-list">{proposal.lines.map(l => <li key={l}>{l}</li>)}</ul>
        {tabs.map(([k, name]) => (
          <details key={k} className="cf-more"><summary>{name} ({proposal.add[k].length})</summary>
            <ol className="cu-themes">{proposal.add[k].map(x => <li key={x.label + x.text}><b>{x.label}</b><span> · {x.text}</span></li>)}</ol>
          </details>))}
        <div className="cu-fill-acts"><button type="button" className="pk-send" disabled={busy} onClick={go}>{busy ? 'Adding…' : 'Confirm and add'}</button>{msg && <span className="pk-msg" role="alert">{msg}</span>}</div></>}
    </section>);
}
