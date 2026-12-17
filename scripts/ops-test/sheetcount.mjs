// A counter in front of the mock's Google Sheets (copy-first.sh): forwards everything to :4555 and counts sheet reads.
// The mock has no batch read, so values:batchGet is answered here the way Google does: one request, every range read from the mock,
// a 400 if any range is (one tab gone fails the whole batch, as on Google). GET /__count → { reads, batch, writes };  GET /__reset → zero.
import http from 'node:http';
let c = { reads: 0, batch: 0, writes: 0, missing: 0 };
const get = path => new Promise((ok, no) => http.get({ host: 'localhost', port: 4555, path }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => ok({ status: r.statusCode, body: b })); }).on('error', no));
http.createServer(async (req, res) => {
  if (req.url === '/__count') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(c)); }
  if (req.url === '/__reset') { if (process.env.COUNT_LOG) console.log('RESET'); c = { reads: 0, batch: 0, writes: 0, missing: 0 }; return res.end('{}'); }
  if (process.env.COUNT_LOG) console.log(req.method, decodeURIComponent(req.url).slice(0, 140));
  const m = req.url.match(/^(\/v4\/spreadsheets\/[^/]+)\/values:batchGet\?(.*)$/);
  if (m) {
    c.batch++;
    const q = new URLSearchParams(m[2]), render = q.get('valueRenderOption') || 'FORMATTED_VALUE', out = [];
    for (const r of q.getAll('ranges')) {
      const g = await get(`${m[1]}/values/${encodeURIComponent(r)}?valueRenderOption=${render}`);
      if (g.status !== 200) { res.statusCode = g.status; return res.end(g.body); }
      out.push({ range: r, values: JSON.parse(g.body).values || [] });
    }
    res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ valueRanges: out }));
  }
  if (/\/values\//.test(req.url) && req.method === 'GET') c.reads++;
  else if (/\/values/.test(req.url) && req.method !== 'GET') c.writes++;
  const up = http.request({ host: 'localhost', port: 4555, path: req.url, method: req.method, headers: req.headers }, r => {
    if (r.statusCode === 400 && req.method === 'GET' && /\/values\//.test(req.url)) c.missing++; // a tab the practice data doesn't have
    if (process.env.COUNT_LOG) console.log('  →', r.statusCode);
    res.writeHead(r.statusCode, r.headers); r.pipe(res); });
  up.on('error', e => { res.statusCode = 502; res.end(e.message); });
  req.pipe(up);
}).listen(4556);
