'use client';
import { useEffect, useRef, useState } from 'react';

// Kit's own HTML, edited the way it looks (17 Dec 2026). An email adopted from Kit keeps Kit's HTML as one block; staff
// edit it here by clicking into the email and typing, with Bold, Italic and Link, instead of in the raw HTML (still one
// click away for anyone who needs it). Nothing is rewritten until someone actually types, so an untouched email reaches
// Kit byte for byte. Kit's {% … %} tags (e.g. members vs everyone else) are kept safe while editing: they are parked as
// HTML comments, which the browser never moves, and put back when the HTML is written out.
// The frame is sandboxed without scripts (allow-same-origin only, so the editor can read what was typed).

const park = html => html.replace(/\{%[\s\S]*?%\}/g, m => `<!--kit:${encodeURIComponent(m)}-->`);
const unpark = html => html.replace(/<!--kit:([^>]*?)-->/g, (_, m) => { try { return decodeURIComponent(m); } catch { return m; } });
const isWhole = html => /<html[\s>]/i.test(html);
const doctypeOf = html => (html.match(/^\s*(<!doctype[^>]*>)/i) || [])[1] || '';
const STYLE = '<style>html,body{margin:0}body{padding:8px;background:#EFE9DA}body:focus{outline:none}a{cursor:text}*::selection{background:#E6CBBE}</style>';

export default function KitHtmlEditor({ html, onChange, disabled }) {
  const frame = useRef(null), last = useRef(html), timer = useRef(null);
  const [src, setSrc] = useState(() => html);
  const [raw, setRaw] = useState(false);
  const [height, setHeight] = useState(420);

  // A new email (or Kit's version taken back) replaces what's in the frame; our own typing doesn't.
  useEffect(() => { if (html !== last.current) { last.current = html; setSrc(html); } }, [html]);

  const doc = () => frame.current?.contentDocument;
  const write = () => {
    const d = doc(); if (!d) return;
    const out = isWhole(src) ? `${doctypeOf(src) ? doctypeOf(src) + '\n' : ''}${d.documentElement.outerHTML}` : d.body.innerHTML;
    const clean = unpark(out.replace(/<style data-ops-edit="">[\s\S]*?<\/style>/, ''));
    last.current = clean; onChange(clean);
  };
  const ready = () => {
    const d = doc(); if (!d || d.__opsReady) return; d.__opsReady = true;
    d.designMode = disabled ? 'off' : 'on';
    d.addEventListener('input', () => { clearTimeout(timer.current); timer.current = setTimeout(write, 300); });
    const fit = () => setHeight(Math.min(2400, Math.max(240, (d.documentElement.scrollHeight || 400) + 4)));
    fit(); setTimeout(fit, 400);
  };
  // The frame can finish loading before React is listening for it, so check once it's on the page too
  useEffect(() => { const el = frame.current; if (!el) return undefined; const t = setInterval(() => { const d = el.contentDocument; if (d && d.readyState === 'complete' && d.body) { ready(); clearInterval(t); } }, 100); return () => clearInterval(t); }, [src, raw]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const d = doc(); if (d && d.readyState === 'complete') d.designMode = disabled ? 'off' : 'on'; }, [disabled]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const cmd = (name, value) => { const d = doc(); if (!d || disabled) return; frame.current.contentWindow.focus(); d.execCommand(name, false, value); write(); };
  const link = () => { const u = prompt('Link address (https://…)'); if (u) cmd('createLink', u); };

  // The frame's own copy, with Kit's {% %} tags parked and a small editing style added
  const parked = park(src);
  const withStyle = isWhole(parked)
    ? parked.replace(/<\/head>/i, `${STYLE.replace('<style>', '<style data-ops-edit="">')}</head>`)
    : `<!doctype html><meta charset="utf-8">${STYLE.replace('<style>', '<style data-ops-edit="">')}<body>${parked}</body>`;

  return (
    <div className="em-kitedit">
      {!raw && <>
        <div className="soc-act" role="toolbar" aria-label="Formatting">
          <button type="button" className="soc-btn small" disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={() => cmd('bold')} aria-label="Bold"><b>B</b></button>
          <button type="button" className="soc-btn small" disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={() => cmd('italic')} aria-label="Italic"><i>I</i></button>
          <button type="button" className="soc-btn small" disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={link}>Link</button>
          <button type="button" className="soc-btn small" disabled={disabled} onMouseDown={e => e.preventDefault()} onClick={() => cmd('unlink')}>Remove link</button>
        </div>
        <iframe ref={frame} key={src} title="Edit the email" sandbox="allow-same-origin" srcDoc={withStyle} onLoad={ready} style={{ width: '100%', height, border: '1px solid var(--line, #d9d2c3)', borderRadius: 6, background: '#EFE9DA' }} />
      </>}
      <p className="sub"><button type="button" className="em-linkbtn" onClick={() => setRaw(r => !r)}>{raw ? 'Back to editing the email' : 'Show the HTML'}</button>{raw ? ' · for anyone comfortable with code' : ''}</p>
      {raw && <textarea rows={12} value={html} disabled={disabled} aria-label="The email’s HTML" onChange={e => { last.current = e.target.value; setSrc(e.target.value); onChange(e.target.value); }} />}
    </div>);
}
