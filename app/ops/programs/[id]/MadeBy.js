'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

const ASK = { mood: 'Add images to the mood board', copy: 'Three short email blurbs' };
// Mood board and Copy: made in house, or asked of the teacher in their onboarding (the default). In house, that step leaves the teacher's
// onboarding and its reminders. Saved on the program's entry in Ops.
export default function MadeBy({ series, part, current = 'teacher', updated = '', editable }) {
  const router = useRouter();
  const [by, setBy] = useState(current), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const pick = async v => {
    if (v === by) return;
    setBusy(true); setMsg('');
    const r = await fetch('/api/ops/program', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'made-by', series, part, by: v, before: updated }) }).catch(() => null);
    const j = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setMsg(j?.error || 'Couldn’t save that.');
    setBy(v); setMsg('Saved'); router.refresh();
  };
  return (
    <section className="pf-panel mb" aria-label="Who makes this">
      <fieldset disabled={!editable || busy}><legend>Who makes the {part === 'mood' ? 'mood board' : 'copy'}?</legend>
        <label><input type="radio" name={`mb-${part}`} checked={by === 'house'} onChange={() => pick('house')} /> We do, in house</label>
        <label><input type="radio" name={`mb-${part}`} checked={by !== 'house'} onChange={() => pick('teacher')} /> The teacher, in their onboarding</label>
      </fieldset>
      <p className="pf-help">{by === 'house' ? `The teacher isn’t asked for this: “${ASK[part]}” is left out of their onboarding and its reminders.` : `The teacher is asked for this in their onboarding (“${ASK[part]}”), with reminders before it’s due.`}</p>
      <span className="pf-saved" role="status" aria-live="polite">{msg}</span>
    </section>);
}
