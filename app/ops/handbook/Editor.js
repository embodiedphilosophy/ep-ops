'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Md from './Md';

// Edit one Handbook page: the words on the left, how they will look on the right
export default function Editor({ page, isNew }) {
  const router = useRouter();
  const [f, setF] = useState({ slug: page.slug || '', title: page.title || '', order: page.order ?? 50, audience: page.audience || 'all', body_md: page.body_md || '' });
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const set = k => e => setF(x => ({ ...x, [k]: e.target.value }));
  const save = async e => {
    e.preventDefault(); setBusy(true); setMsg('');
    const r = await fetch('/api/ops/handbook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, before: isNew ? null : { body_md: page.body_md, title: page.title, updated_at: page.updated_at } }) });
    const j = await r.json().catch(() => ({})); setBusy(false);
    if (!r.ok) return setMsg(j.error || 'That didn’t work. Try again shortly.');
    router.push(`/ops/handbook/${j.slug}`); router.refresh();
  };
  return (
    <form className="ops-form hb-edit" onSubmit={save}>
      <div className="row">
        <label>Title<input value={f.title} onChange={set('title')} required /></label>
        <label>Place in the list<input type="number" value={f.order} onChange={set('order')} /></label>
        <label>Readers<select value={f.audience} onChange={set('audience')}><option value="all">Everyone on the team</option><option value="staff">Staff</option><option value="directors">Directors and the interim lead</option></select></label>
      </div>
      <div className="hb-split">
        <label>The page <small>(headings with #, lists with -, **bold**, [links](/ops/ads), tables with |)</small><textarea rows={24} value={f.body_md} onChange={set('body_md')} spellCheck /></label>
        <div><span className="hb-lab">How it will look</span><div className="hb-preview"><Md md={f.body_md} /></div></div>
      </div>
      <div className="bar"><button className="chip primary" disabled={busy}>{busy ? 'Saving…' : 'Save page'}</button>
        <a className="chip" href={isNew ? '/ops/handbook' : `/ops/handbook/${page.slug}`}>Cancel</a>{msg && <span className="hint" role="alert">{msg}</span>}</div>
    </form>);
}
