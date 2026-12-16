'use client';
import { useEffect, useRef, useState } from 'react';

// A section of the program page that stays folded until someone opens it. What is inside is only drawn (and only asks for
// its data) once it has been opened, so the page stays quick and the sheets aren't read for sections nobody looks at.
// open: an older ?tab= link points here, so it starts open and scrolls into view (scroll={false}: a step of the builder that is simply open).
export default function Fold({ id, title, sub = '', open = false, scroll = true, children }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(open);
  useEffect(() => { if (open && scroll) ref.current?.scrollIntoView({ block: 'start' }); }, [open, scroll]);
  return (
    <details id={id} ref={ref} className="pg-card pg-fold" open={open || undefined} onToggle={e => { if (e.currentTarget.open) setSeen(true); }}>
      <summary><h2>{title}</h2>{sub && <span className="sub">{sub}</span>}</summary>
      {seen && <div className="pg-fold-body">{children}</div>}
    </details>);
}
