'use client';
import { useId, useState } from 'react';

// Who teaches, as name chips: × takes a name off, the box adds one (pick from the list or type a new name, then Enter).
// value / onChange carry the sheet's comma-separated "Teachers & Hosts" text, so nothing about how it is saved changes.
const split = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

export default function FacultyPicker({ value, onChange, names = [], placeholder = 'Add a teacher', disabled = false, label = 'Faculty' }) {
  const list = useId();
  const [draft, setDraft] = useState('');
  const chosen = split(value);
  const add = raw => {
    const n = String(raw || '').trim();
    setDraft('');
    if (!n || chosen.some(c => c.toLowerCase() === n.toLowerCase())) return;
    onChange([...chosen, n].join(', '));
  };
  const remove = n => onChange(chosen.filter(c => c !== n).join(', '));
  return (
    <div className="fp" role="group" aria-label={label}>
      {chosen.map(n => (
        <span key={n} className="fp-chip">{n}
          {!disabled && <button type="button" onClick={() => remove(n)} aria-label={`Take ${n} off`}>×</button>}
        </span>))}
      {!disabled && <input list={list} value={draft} placeholder={chosen.length ? '+ Add' : placeholder} aria-label={`${label}: add a teacher`}
        onChange={e => { const v = e.target.value; if (names.includes(v)) add(v); else setDraft(v); }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(draft); } else if (e.key === 'Backspace' && !draft && chosen.length) remove(chosen.at(-1)); }}
        onBlur={() => draft && add(draft)} />}
      <datalist id={list}>{names.filter(n => !chosen.includes(n)).map(n => <option key={n} value={n} />)}</datalist>
    </div>);
}
