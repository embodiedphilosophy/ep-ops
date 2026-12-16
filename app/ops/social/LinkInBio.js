'use client';
import { useEffect, useState } from 'react';
import { api } from '../content/SocialEngine';
import { BIO_ADDRESS, MAX_BUTTONS, DEFAULT_BUTTONS } from '@/lib/ops/linkinbio';

const where = url => { try { const u = new URL(url); return (u.hostname.replace(/^www\./, '') + u.pathname).replace(/\/$/, ''); } catch { return url; } };
const okLink = v => /^https:\/\/\S+$/.test(String(v || '').trim());

// The link in bio page as people see it, beside the buttons above its grid (editors and approvers change them).
// Each post's own destination is set in its pop-up ("Where it leads").
export default function LinkInBio({ buttons: loaded, canChange, setMsg }) {
  const [buttons, setButtons] = useState(loaded || DEFAULT_BUTTONS);
  const [draft, setDraft] = useState(null), [saving, setSaving] = useState(false), [err, setErr] = useState('');
  const [posts, setPosts] = useState(null);
  useEffect(() => { if (loaded) setButtons(loaded); }, [loaded]);
  useEffect(() => { fetch('/api/links').then(r => r.json()).then(j => setPosts(j.posts || [])).catch(() => setPosts([])); }, []);
  const change = (i, k, v) => setDraft(d => d.map((b, j) => (j === i ? { ...b, [k]: v } : b)));
  const move = (i, by) => setDraft(d => { const n = [...d], j = i + by; if (j < 0 || j >= n.length) return d; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const save = async reset => {
    const list = (draft || []).filter(b => b.label.trim() || b.url.trim());
    if (!reset && list.some(b => !b.label.trim() || !okLink(b.url))) { setErr('Each button needs a name and a full link starting with https://'); return; }
    setSaving(true); setErr('');
    const j = await api({ view: 'plan', linkButtons: reset ? { reset: true } : { list } });
    setSaving(false);
    if (j.ok) { setButtons(j.buttons); setDraft(null); setMsg(reset ? 'The starting buttons are back.' : 'The link in bio buttons are saved.'); } else setErr(j.error);
  };
  return (
    <section className="lb" aria-label="Link in bio">
      <div className="fl-typehead"><div className="fl-typetitle"><h2>Link in bio</h2>
        <span className="sub">Our own page for the Instagram bio: <a href={`https://${BIO_ADDRESS}`} target="_blank" rel="noreferrer">{BIO_ADDRESS}</a>. The feed’s pictures appear again, and each opens the link its post points to.</span></div>
        {canChange && !draft && <button type="button" className="soc-btn small" onClick={() => { setDraft(buttons.map(b => ({ ...b }))); setErr(''); }}>Change the buttons</button>}</div>
      <div className="lb-body">
        <div className="lb-phone">
          <div className="lb-head"><img src="/brand/ep-mark-black.png" alt="" /><b>Embodied Philosophy</b></div>
          <ul className="lb-buttons">{(draft || buttons).filter(b => b.label).map((b, i) => <li key={i}>{b.label}</li>)}</ul>
          <ul className="lb-grid">{posts === null ? <li className="none">Loading the posts…</li> : !posts.length ? <li className="none">Posts appear here once they have gone out.</li>
            : posts.slice(0, 12).map(p => <li key={p.id}><a href={p.href} target="_blank" rel="noreferrer" title={`Opens ${where(p.href)}`}><img src={p.img} alt={p.alt} loading="lazy" /></a></li>)}</ul>
        </div>
        <div className="lb-side">
          {draft ? (<>
            <h3>Buttons above the grid</h3>
            <ol className="lb-edit">{draft.map((b, i) => (
              <li key={i}>
                <input value={b.label} maxLength={60} placeholder="Button name" aria-label={`Button ${i + 1} name`} onChange={e => change(i, 'label', e.target.value)} />
                <input value={b.url} type="url" inputMode="url" placeholder="https://…" aria-label={`Button ${i + 1} link`} onChange={e => change(i, 'url', e.target.value.trim())} />
                <span className="lb-act">
                  <button type="button" className="soc-btn small quiet" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}>↑</button>
                  <button type="button" className="soc-btn small quiet" aria-label="Move down" disabled={i === draft.length - 1} onClick={() => move(i, 1)}>↓</button>
                  <button type="button" className="soc-btn small quiet" aria-label="Remove this button" onClick={() => setDraft(d => d.filter((_, j) => j !== i))}>Remove</button></span>
              </li>))}</ol>
            {draft.length < MAX_BUTTONS && <button type="button" className="pm-linkbtn" onClick={() => setDraft(d => [...d, { label: '', url: '' }])}>+ Add a button</button>}
            {err && <p className="lb-err" role="alert">{err}</p>}
            <div className="fl-typeact"><button type="button" className="soc-btn small primary" disabled={saving} onClick={() => save(false)}>{saving ? 'Saving…' : 'Save the buttons'}</button>
              <button type="button" className="soc-btn small" onClick={() => setDraft(null)}>Cancel</button>
              <button type="button" className="pm-linkbtn" disabled={saving} onClick={() => save(true)}>Back to the starting buttons</button></div>
          </>) : (<>
            <h3>How it works</h3>
            <ul className="lb-how">
              <li><b>The buttons</b> sit at the top: our main pages, always there.</li>
              <li><b>The grid</b> shows each post once it has gone out, newest first.</li>
              <li><b>Each picture</b> opens the link set in its pop-up, under “Where it leads”. A course post with no link opens its course’s registration page; any other opens the post on Instagram.</li>
              <li>Put <b>{BIO_ADDRESS}</b> in the Instagram bio once, and it keeps itself up to date.</li>
            </ul>
          </>)}
        </div>
      </div>
    </section>
  );
}
