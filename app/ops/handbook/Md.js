import { parse } from '@/lib/ops/mdlite';

// Draws markdown as ordinary elements (never raw HTML). Used by the page and by the editor's preview.
const Inline = ({ c }) => c.map((n, i) => n.t === 'text' ? n.v : n.t === 'b' ? <strong key={i}><Inline c={n.c} /></strong> : n.t === 'i' ? <em key={i}><Inline c={n.c} /></em>
  : n.t === 'code' ? <code key={i}>{n.v}</code> : <a key={i} href={n.href} {...(n.ext ? { target: '_blank', rel: 'noopener noreferrer' } : {})}><Inline c={n.c} /></a>);
const Blocks = ({ blocks }) => blocks.map((b, i) => {
  if (b.t === 'h') { const H = `h${Math.min(4, b.l + 1)}`; return <H key={i} id={b.id}><Inline c={b.c} /></H>; }   // the page title is the only h1
  if (b.t === 'p') return <p key={i}><Inline c={b.c} /></p>;
  if (b.t === 'code') return <pre key={i}><code>{b.v}</code></pre>;
  if (b.t === 'hr') return <hr key={i} />;
  if (b.t === 'quote') return <blockquote key={i}><Blocks blocks={b.blocks} /></blockquote>;
  if (b.t === 'list') { const L = b.ordered ? 'ol' : 'ul'; return <L key={i}>{b.items.map((it, j) => <li key={j}><Inline c={it.c} />{it.sub && <Blocks blocks={it.sub} />}</li>)}</L>; }
  if (b.t === 'table') return <div key={i} className="hb-table"><table><thead><tr>{b.head.map((c, j) => <th key={j}><Inline c={c} /></th>)}</tr></thead>
    <tbody>{b.rows.map((r, j) => <tr key={j}>{b.head.map((_, k) => <td key={k}><Inline c={r[k] || []} /></td>)}</tr>)}</tbody></table></div>;
  return null;
});
export default function Md({ md }) { return <div className="hb-md"><Blocks blocks={parse(md)} /></div>; }
