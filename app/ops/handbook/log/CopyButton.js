'use client';
import { useState } from 'react';

// "Copy as text": the whole briefing, ready to paste into an email or a chat
export default function CopyButton({ text }) {
  const [msg, setMsg] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Copied.'); }
    catch { const t = document.getElementById('ll-text'); if (t) { t.focus(); t.select(); } setMsg('Select the text below and copy it.'); }
  };
  return <span><button className="chip primary" onClick={copy}>Copy as text</button> {msg && <span className="hint" role="status">{msg}</span>}</span>;
}
