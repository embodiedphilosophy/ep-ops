'use client';
import { useEffect, useRef, useState } from 'react';

// Cover stills for a Reel (Dec 16 2026): the screen plays the clip from our own address (/api/ops/social/video, so the frames can be
// read) and draws frames at even steps through it, full size for the cover (1080 × 1920) with a small score so the default is a clear,
// well-lit frame rather than a blink or a black fade. Nothing is saved until the post is: the chosen still goes to the Library then.
const W = 1080, H = 1920, PER = 6;

const once = (el, ev, ms = 15000) => new Promise((ok, no) => {
  const tm = setTimeout(() => { cleanup(); no(new Error('The video took too long to load')); }, ms);
  const done = () => { cleanup(); ok(); }, fail = () => { cleanup(); no(new Error('The video couldn’t be read')); };
  const cleanup = () => { clearTimeout(tm); el.removeEventListener(ev, done); el.removeEventListener('error', fail); };
  el.addEventListener(ev, done); el.addEventListener('error', fail);
});

// How good a cover a frame makes: contrast and detail, held down when it is very dark or very bright
function score(ctx) {
  const d = ctx.getImageData(0, 0, 36, 64).data;
  let sum = 0, sq = 0, edge = 0, prev = 0; const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; sum += y; sq += y * y; edge += Math.abs(y - prev); prev = y; }
  const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return sd + edge / n - (mean < 45 ? 40 : 0) - (mean > 225 ? 30 : 0);
}

async function grab(src, round) {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = src;
  await once(v, 'loadedmetadata');
  const d = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 30;
  const big = document.createElement('canvas'), small = document.createElement('canvas');
  big.width = W; big.height = H; small.width = 36; small.height = 64;
  const bc = big.getContext('2d'), sc = small.getContext('2d', { willReadFrequently: true });
  const out = [];
  for (let i = 0; i < PER; i++) {
    // Round 0: 10%, 25%… 85% of the way through; each later round falls between the earlier ones
    const f = 0.1 + i * 0.15 + [0, 0.075, 0.035, 0.11][round % 4];
    const t = Math.min(d - 0.2, Math.max(0.2, d * f));
    v.currentTime = t;
    await once(v, 'seeked');
    // Fill the 9:16 frame, cutting the sides (or top and bottom) of a video that isn't vertical
    const vw = v.videoWidth, vh = v.videoHeight, s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
    bc.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
    sc.drawImage(big, 0, 0, 36, 64);
    out.push({ t: Math.round(t * 10) / 10, url: big.toDataURL('image/jpeg', 0.86), score: score(sc) });
  }
  v.removeAttribute('src'); v.load();
  return out;
}

// → { stills: [{ t, url, score }], busy, error, more() } for the Drive video id; a new id starts again
export function useStills(videoId) {
  const [stills, setStills] = useState([]), [busy, setBusy] = useState(false), [error, setError] = useState(''), round = useRef(0), want = useRef('');
  const run = async () => {
    if (!videoId) return;
    const id = videoId; setBusy(true); setError('');
    try {
      const got = await grab(`/api/ops/social/video?id=${encodeURIComponent(id)}`, round.current);
      if (want.current !== id) return;
      round.current += 1;
      setStills(s => [...s, ...got.filter(g => !s.some(x => Math.abs(x.t - g.t) < 0.5))]);
    } catch (e) { if (want.current === id) setError(`${e.message}. You can still choose a painting below.`); }
    finally { if (want.current === id) setBusy(false); }
  };
  useEffect(() => { want.current = videoId || ''; round.current = 0; setStills([]); setError(''); if (videoId) run(); }, [videoId]);
  return { stills, busy, error, more: run };
}

// The still most likely to make a good cover
export const bestStill = list => list.reduce((a, b) => (!a || b.score > a.score ? b : a), null);
