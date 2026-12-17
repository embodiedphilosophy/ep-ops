'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

// Fill in from the faculty plan: shows exactly what would be added, saves nothing until Confirm. Only adds; never replaces what is already written.
export default function FillFromPlan({ series, proposal, curriculum, updated }) {
  const router = useRouter();
  const [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setMsg('');
    const changes = {};
    if (proposal.add.length) changes.curriculum = [...curriculum, ...proposal.add.map((c, i) => ({ id: `p${Date.now().toString(36)}${i}`, label: '', modules: [], ...c }))];
    if (proposal.summary) changes.summary = proposal.summary;
    if (proposal.themes.length) changes.themes = proposal.themes;
    const res = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'foundation', series, changes, before: updated }) }).catch(() => null);
    const j = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setMsg(j?.error || 'Couldn’t save. Try again.');
    router.refresh();
  };
  return (
    <section className="pf-panel cu-fill" aria-label="Fill in from the faculty plan">
      <h2>Fill in from the faculty plan</h2>
      <p className="pf-sub">{proposal.plan}</p>
      {proposal.empty ? <p className="pk-none">Everything the plan can tell this program is already here.</p> : <>
        <p>This would add the following. It only adds: nothing you have already written is changed, and nothing is made on the schedule. Teacher Outreach and the invitations are not touched.</p>
        <ul className="cu-fill-list">{proposal.lines.map(l => <li key={l}>{l}</li>)}</ul>
        {(proposal.add.some(c => c.title) || proposal.themes.length > 0) && <ol className="cu-themes">{(proposal.add.some(c => c.title) ? proposal.add.map(c => ({ title: c.title, question: c.description })) : proposal.themes).map(t => <li key={t.title}><b>{t.title}</b>{t.question && <span> · {t.question}</span>}</li>)}</ol>}
        <div className="cu-fill-acts"><button type="button" className="pk-send" disabled={busy} onClick={go}>{busy ? 'Adding…' : 'Confirm and add'}</button>{msg && <span className="pk-msg" role="alert">{msg}</span>}</div></>}
    </section>);
}
