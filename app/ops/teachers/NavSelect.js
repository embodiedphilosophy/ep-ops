'use client';
import { useRouter } from 'next/navigation';

// A dropdown that moves to an address (Dec 18 2026): the inbox's folder and program filters, and Sessions to fill's program. Each option is
// [value, label, href]; choosing one opens its href (the page reads the choice from the address, so it can be shared and Back works).
export default function NavSelect({ label, value, options, className = '' }) {
  const router = useRouter();
  return (
    <label className={`nav-select ${className}`}>
      {label && <span>{label}</span>}
      <select value={value} onChange={e => { const o = options.find(x => x[0] === e.target.value); if (o) router.push(o[2], { scroll: false }); }}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </label>);
}
