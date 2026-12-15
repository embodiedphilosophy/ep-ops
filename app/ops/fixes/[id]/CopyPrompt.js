'use client';
import { useState } from 'react';

// The prompt for Claude: one button to copy it, and the words themselves underneath, to read or adjust first
export default function CopyPrompt({ text }) {
  const [msg, setMsg] = useState('');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMsg('Copied. Now paste it into Claude.'); }
    catch { const t = document.getElementById('fx-prompt'); if (t) { t.focus(); t.select(); } setMsg('Select the words below and copy them.'); }
  };
  return (
    <div className="fx-prompt">
      <p><button className="chip primary" onClick={copy}>Copy the prompt for Claude</button> {msg && <span className="hint" role="status">{msg}</span>}</p>
      <details><summary>See the prompt</summary><textarea id="fx-prompt" readOnly rows={16} defaultValue={text} /></details>
    </div>);
}
