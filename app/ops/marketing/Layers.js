'use client';
import { useEffect, useState } from 'react';

// Marketing Calendar: what the month shows. Each box hides or shows one kind of item; the page itself is unchanged (CSS hides by the
// wrapper's data-hide, marketing.css), so nothing is fetched again. Remembered in this browser only.
const LAYERS = [['start', 'Course & event starts'], ['sched', 'Emails scheduled or sent'], ['draft', 'Emails not scheduled'], ['ads', 'Ads']];
const KEY = 'ops-mk-hide';

export default function Layers({ showAds = true }) {
  const [hide, setHide] = useState('');
  // What this browser hid last time, read after the first paint so the server's page and the browser's agree
  useEffect(() => { let v = ''; try { v = window.localStorage.getItem(KEY) || ''; } catch { /* private window */ } setHide(v); document.querySelector('.mk')?.setAttribute('data-hide', v); }, []);
  const set = (k, on) => {
    const next = new Set(hide.split(' ').filter(Boolean)); if (on) next.delete(k); else next.add(k);
    const v = [...next].join(' '); setHide(v);
    try { window.localStorage.setItem(KEY, v); } catch { /* private window: not remembered */ }
    document.querySelector('.mk')?.setAttribute('data-hide', v);
  };
  return (
    <fieldset className="mk-layers" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="sr">Show on the calendar</legend>
      <span aria-hidden="true">Show</span>
      {LAYERS.filter(([k]) => showAds || k !== 'ads').map(([k, label]) => (
        <label key={k}><input type="checkbox" checked={!hide.split(' ').includes(k)} onChange={e => set(k, e.target.checked)} />{label}</label>
      ))}
    </fieldset>
  );
}
