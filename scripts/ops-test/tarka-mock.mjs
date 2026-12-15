// Tarka › Republishing test stand-ins on :4558 (env.sh points the app here; nothing real is ever reached):
//   the old site's archive in the old theme's shape (cards in <main> linking to www.embodiedphilosophy.com, no <article>; article pages with
//   sidebar widgets and related posts inside the body, #Tags, JSON-LD, footnotes, an embed,
//   a lazy image, a "-2" repost, a podcast post, an article in two categories, one without an image),
//   Tarka's Substack (/api/v1/drafts, /api/v1/image, /api/v1/archive with four posts from before Ops; the sign-in cookie must be the mock one),
//   two outside essays, and the research model for Discover's scan (TARKA_SCAN_BASE), which "finds" them.
// Test hooks: POST /__publish?id=<draft id> publishes a draft; GET /__drafts lists what was made; GET /__log the log lines.
import http from 'node:http';
import fs from 'node:fs';

const LOG = new URL('./out/tarka-mock.log', import.meta.url).pathname;
fs.mkdirSync(new URL('./out', import.meta.url).pathname, { recursive: true });
fs.writeFileSync(LOG, '');
const log = (...a) => fs.appendFileSync(LOG, `${new Date().toISOString()} ${a.join(' ')}\n`);
const B = 'http://localhost:4558';
const SID = 'mock-substack-sid-not-real';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a2b0a5f40000000049454e44ae426082', 'hex');

const para = n => Array.from({ length: n }, (_, i) => `<p>Sentence ${i + 1} of the essay, on attention, recognition and the life of practice, written plainly so the count of words is real.</p>`).join('\n');
const A = [
  { slug: 'the-heart-of-recognition', title: 'The Heart of Recognition', author: 'Jacob Kyle', aslug: 'jacob-kyle', date: '2019-03-12', cats: ['yoga-philosophy'], tags: ['Pratyabhijñā', 'Kṣemarāja'], img: true, fn: 2 },
  { slug: 'tantra-and-the-body', title: 'Tantra &amp; the Body', author: 'Tova Olsson', aslug: 'tova-olsson', date: '2020-06-01', cats: ['yoga-philosophy', 'dharma-studies'], tags: ['Tantra'], img: true },
  { slug: 'on-prasiddhi', title: 'On Prasiddhi', author: 'Jacob Kyle', aslug: 'jacob-kyle', date: '2018-01-20', cats: ['yoga-philosophy'], tags: ['Epistemology'], img: true },
  { slug: 'on-prasiddhi-2', title: 'On Prasiddhi', author: 'Jacob Kyle', aslug: 'jacob-kyle', date: '2021-01-20', cats: ['yoga-philosophy'], tags: ['Epistemology'], img: true },
  { slug: 'nyaya-and-doubt', title: 'Nyāya and the Shape of Doubt', author: 'A. Scholar', aslug: 'a-scholar', date: '2017-09-09', cats: ['yoga-philosophy'], tags: ['Nyāya'], img: true, page: 2 },
  { slug: 'the-middle-way-reconsidered', title: 'The Middle Way, Reconsidered', author: 'B. Writer', aslug: 'b-writer', date: '2022-04-04', cats: ['dharma-studies'], tags: ['Madhyamaka'], img: true, embed: true },
  { slug: 'breath-and-attention', title: 'Breath and Attention', author: 'C. Teacher', aslug: 'c-teacher', date: '2016-02-02', cats: ['mindbody-studies'], tags: ['Prāṇāyāma'], img: false },
  { slug: 'chitheads-episode-42', title: 'CHITHEADS Episode 42: On Rasa', author: 'Jacob Kyle', aslug: 'jacob-kyle', date: '2023-05-05', cats: ['chitheads-podcast'], tags: ['Podcast'], img: true },
];
const CAT = { 'yoga-philosophy': 'Yoga Philosophy', 'dharma-studies': 'Dharma Studies', 'mindbody-studies': 'MindBody Studies', 'chitheads-podcast': 'CHITHEADS Podcast' };

function articlePage(a) {
  const ld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'Article', '@id': `${B}/${a.slug}/#article`, headline: a.title.replace('&amp;', '&'), datePublished: `${a.date}T10:00:00+00:00`, dateModified: `${a.date}T12:00:00+00:00`, author: { '@id': `${B}/#/person/${a.aslug}` }, articleSection: a.cats.map(c => CAT[c]), keywords: a.tags, ...(a.img ? { image: { '@id': `${B}/${a.slug}/#primaryimage` } } : {}) },
    { '@type': 'Person', '@id': `${B}/#/person/${a.aslug}`, name: a.author },
    ...(a.img ? [{ '@type': 'ImageObject', '@id': `${B}/${a.slug}/#primaryimage`, url: `${B}/app/uploads/2019/03/${a.slug}.png` }] : []),
  ] };
  const fns = a.fn ? `<p>A claim that needs a source.<sup><a href="#fn1" id="r1">[1]</a></sup> And another.<sup><a href="#fn2">2</a></sup></p><ol class="footnotes"><li id="fn1">The first source.</li><li id="fn2">The second source.</li></ol>` : '';
  return `<!doctype html><html><head><title>${a.title} | Embodied Philosophy</title>
<meta property="og:title" content="${a.title} | Embodied Philosophy"><meta property="og:description" content="The first lines of ${a.title}.">
<script type="application/ld+json">${JSON.stringify(ld)}</script><style>.x{color:red}</style></head>
<body class="post-template-default single category-${a.cats[0]}"><header><nav><a href="${B}/about/">About</a><a href="${B}/category/yoga-philosophy/">Yoga Philosophy</a></nav></header>
<div class="post-1 post type-post status-publish hentry ${a.cats.map(c => 'category-' + c).join(' ')}"><h1 class="entry-title">${a.title}</h1>
<div class="entry-meta">By <a href="${B}/author/${a.aslug}/">${a.author}</a></div>
<div class="entry-content post-content"><div class="row"><div class="col-12 col-md-8"><div class="elementor-widget"><p style="color:#333" class="lead">The opening of <em>${a.title}</em>, with a <a href="/the-heart-of-recognition/">link</a>.</p></div>
${a.img ? `<figure class="wp-block-image"><img src="data:image/gif;base64,R0lGOD" data-lazy-src="/app/uploads/2019/03/${a.slug}.png" alt="A picture" class="lazy" width="800"><figcaption>A caption</figcaption></figure>` : ''}
${para(a.slug.startsWith('chitheads') ? 4 : 30)}
<blockquote class="wp-block-quote"><p>A quoted verse.</p></blockquote>
${a.embed ? '<iframe src="https://www.youtube.com/embed/abc123" width="560"></iframe>' : ''}
${fns}
<div class="sharedaddy sd-sharing-enabled"><h3>Share this:</h3><ul><li><a href="https://twitter.com/share">Twitter</a></li></ul></div>
<script>window.track=1</script><p></p>
</div><div class="col-12 col-md-4"><div class="widget-1 widget-first plume-custom-post-sidebar-widget"><p>Sidebar promo: join Wisdom School</p></div></div></div>
<div class="related-posts-by-tag"><p>Related: another post</p></div></div><div class="post-tags">${a.tags.map(t => `<a class="post-single-tag" href="https://www.embodiedphilosophy.com/tag/${t.toLowerCase()}/">#${t}</a>`).join(' ')}</div></div>
<aside class="widget"><a href="${B}/some-sidebar-post/">Sidebar</a></aside></body></html>`;
}
function listing(cat, page) {
  const here = A.filter(a => a.cats.includes(cat) && (a.page || 1) === page);
  if (!here.length && page > 1) return null;
  const next = A.some(a => a.cats.includes(cat) && (a.page || 1) === page + 1);
  return `<!doctype html><html><body><header><a href="https://www.embodiedphilosophy.com/">Home</a><a href="/chitheads/">CHITHEADS</a><a href="/articles">Articles</a></header><main class="site-main"><div class="featured-post-grid">${here.map(a => `<div class="card"><div class="post-image"><a href="https://www.embodiedphilosophy.com/${a.slug}/"><img src="/app/uploads/x.png"></a></div><a class="post-link" href="https://www.embodiedphilosophy.com/${a.slug}/">${a.title}</a> <a href="https://www.embodiedphilosophy.com/author/${a.aslug}/">${a.author}</a></div>`).join('')}</div>${next ? `<a href="https://www.embodiedphilosophy.com/category/${cat}/page/${page + 1}/">Next</a>` : ''}</main><footer><a href="https://www.embodiedphilosophy.com/privacy-policy/">Privacy</a><a href="https://www.embodiedphilosophy.com/some-footer-page/">Footer</a></footer></body></html>`;
}
const essay = (title, by) => `<!doctype html><html><head><title>${title}</title></head><body><header>Site</header><article><h1>${title}</h1><p class="byline">${by}</p>${para(40)}<div class="subscribe">Subscribe!</div></article></body></html>`;

const drafts = new Map(); let nextId = 9001; let images = 0;
// Posts Tarka published before Ops: one with an archive article's exact title (written with "&"), one with a longer title, one that only
// looks like an archive title (the test turns it down), and one with nothing to match
const old = (id, title, subtitle, date) => ({ id, title, subtitle, slug: `old-${id}`, canonical_url: `${B}/p/old-${id}`, post_date: date });
const published = [old(503, 'Nyāya and the Shape of Doubt', 'A different essay', '2025-06-01T12:00:00Z'), old(502, 'Notes from the editor', '', '2025-05-01T12:00:00Z'),
  old(501, 'Breath and Attention: A Practice Note', '', '2025-04-01T12:00:00Z'), old(500, 'Tantra & the Body', 'From the archive', '2025-03-01T12:00:00Z')];
const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const readBody = req => new Promise(r => { let x = ''; req.on('data', c => (x += c)); req.on('end', () => r(x)); });
const signedIn = req => (req.headers.cookie || '').includes(`substack.sid=${SID}`);

http.createServer(async (req, res) => {
  const u = new URL(req.url, B), p = u.pathname;
  // ---- the archive
  let m;
  if ((m = /^\/category\/([a-z-]+)\/(?:page\/(\d+)\/)?$/.exec(p))) { const h = listing(m[1], +(m[2] || 1)); log('ARCHIVE listing', p); return h ? send(res, 200, h, 'text/html') : send(res, 404, 'not found', 'text/html'); }
  if (/\.xml$/.test(p)) return send(res, 404, 'no sitemap', 'text/plain');
  if (p.startsWith('/app/uploads/')) return send(res, 200, PNG, 'image/png');
  const art = A.find(a => p === `/${a.slug}/`);
  if (art) { log('ARCHIVE article', art.slug); return send(res, 200, articlePage(art), 'text/html'); }
  if (p === '/essays/silence-and-speech') return send(res, 200, essay('Silence and Speech in the Spanda Tradition', 'Mira Okafor'), 'text/html');
  if (p === '/essays/the-open-commons') return send(res, 200, essay('An Open Commons of Practice', 'Dev Raman'), 'text/html');
  // ---- the research model for Discover's scan (TARKA_SCAN_BASE): two real search results and an answer naming three essays, one of them
  // an address no search returned (it must be dropped)
  if (p === '/anthropic/v1/messages' && req.method === 'POST') {
    const b = JSON.parse(await readBody(req) || '{}'), user = String(b.messages?.[0]?.content || '');
    log('ANTHROPIC TARKA SCAN', 'vision=' + (/editorial vision/.test(user) ? 'yes' : 'no'), 'dismissed=' + (/Recently dismissed/.test(user) ? 'yes' : 'no'), 'search=' + ((b.tools || []).some(t => t.type === 'web_search_20250305') ? 'yes' : 'no'));
    const found = [{ type: 'web_search_result', url: `${B}/essays/silence-and-speech`, title: 'Silence and speech', page_age: '' }, { type: 'web_search_result', url: `${B}/essays/the-open-commons`, title: 'The open commons', page_age: '' }];
    const items = [
      { url: `${B}/essays/silence-and-speech`, title: 'Silence and Speech in the Spanda Tradition', author: 'Mira Okafor', publication: 'The Contemplative Review', date: '2026-09-02', summary: 'Reads the Spandakārikā on the first stirring of speech. Argues vibration is a theory of attention.', licence: '', contact: 'https://example.org/mira', topics: ['Kashmir Śaivism', 'Language'], fit_score: 91, fit_reason: 'Close reading of a primary text in a tradition Tarka covers.' },
      { url: `${B}/essays/the-open-commons`, title: 'An Open Commons of Practice', author: 'Dev Raman', publication: 'Open Dharma Notes', date: '2026-08-14', summary: 'On teaching meditation without ownership. Proposes a commons model for lineages.', licence: 'CC BY 4.0', contact: '', topics: ['Pedagogy'], fit_score: 74, fit_reason: 'Practice and institutions; lighter than usual.' },
      { url: 'https://made-up.example.com/never-searched', title: 'Not a real result', author: 'Nobody', publication: 'Nowhere', date: '', summary: 'x', licence: '', contact: '', topics: [], fit_score: 99, fit_reason: 'invented' },
    ];
    return send(res, 200, { id: 'msg_mock_tk', type: 'message', role: 'assistant', stop_reason: 'end_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'spanda essay' } }, { type: 'web_search_tool_result', tool_use_id: 's1', content: found }, { type: 'text', text: JSON.stringify(items) }] });
  }
  // ---- Substack
  if (p === '/api/v1/drafts' && req.method === 'GET') { if (!signedIn(req)) { log('SUBSTACK refused (sign-in)'); return send(res, 401, { error: 'Not authorized' }); } if (u.searchParams.get('filter') !== 'draft') return send(res, 400, { errors: [{ location: 'query', param: 'filter', msg: 'Invalid value' }] }); return send(res, 200, { posts: [...drafts.values()].slice(0, 1), hasMore: false, nextCursor: null }); }
  if (p === '/api/v1/drafts' && req.method === 'POST') {
    if (!signedIn(req)) { log('SUBSTACK refused (sign-in)'); return send(res, 403, { error: 'Not authorized' }); }
    const b = JSON.parse(await readBody(req) || '{}');
    const doc = JSON.parse(b.draft_body || '{}');
    const id = nextId++;
    drafts.set(String(id), { id, ...b, doc });
    const kinds = [...new Set(JSON.stringify(doc).match(/"type":"[a-z_A-Z0-9]+"/g) || [])].map(s => s.slice(8, -1)).join(',');
    log('SUBSTACK DRAFT', id, `title=${b.draft_title}`, `audience=${b.audience}`, `cover=${b.cover_image ? 'yes' : 'no'}`, `nodes=${kinds}`, `archiveImages=${/app\/uploads/.test(b.draft_body) ? 'yes' : 'no'}`);
    return send(res, 200, { id });
  }
  if (p === '/api/v1/image' && req.method === 'POST') {
    if (!signedIn(req)) return send(res, 403, { error: 'Not authorized' });
    const b = JSON.parse(await readBody(req) || '{}');
    log('SUBSTACK IMAGE', /^data:image\/png;base64,/.test(b.image || '') ? 'png' : 'other');
    return send(res, 200, { url: `https://substackcdn.example/image/${++images}.png` });
  }
  // Substack's archive now: no offset, limit at most 25, cursor paging, { posts, nextCursor }
  if (p === '/api/v1/archive') {
    const lim = +(u.searchParams.get('limit') || 12), errors = [];
    if (u.searchParams.has('offset')) errors.push({ location: 'query', param: 'offset', msg: 'Invalid value' });
    if (lim > 25) errors.push({ location: 'query', param: 'limit', msg: 'Invalid value' });
    if (errors.length) return send(res, 400, { errors });
    const off = +(u.searchParams.get('cursor') || 0), page = published.slice(off, off + lim);
    return send(res, 200, { posts: page, nextCursor: off + lim < published.length ? String(off + lim) : null });
  }
  if (p === '/__publish' && req.method === 'POST') {
    const d = drafts.get(u.searchParams.get('id') || '');
    const title = u.searchParams.get('title');
    if (!d && !title) return send(res, 404, { error: 'no such draft' });
    const id = d ? d.id : nextId++;
    published.unshift({ id, title: d ? d.draft_title : title, slug: `post-${id}`, canonical_url: `${B}/p/post-${id}`, post_date: new Date().toISOString() });
    log('SUBSTACK PUBLISHED', id);
    return send(res, 200, { ok: true, id });
  }
  if (p === '/__drafts') return send(res, 200, [...drafts.values()]);
  if (p === '/__log') return send(res, 200, fs.readFileSync(LOG, 'utf8'), 'text/plain');
  log('TARKA MOCK 404', req.method, p);
  send(res, 404, 'not found', 'text/plain');
}).listen(4558, () => log('tarka mock on :4558'));
