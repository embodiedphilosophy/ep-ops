// The email editor (17 Dec 2026): Kit's own HTML is edited the way it looks (KitHtmlEditor.js), the Event is filled in from
// the email's words when it has none (lib/ops/emailguess.js), and the send date/time sit in "When it goes out" under the copy.
// Makes one Ops-only email on the mock (no Kit), types into the design, saves, and checks the saved HTML kept Kit's {% %} tags
// and the rest of the email. Fresh run.sh.
const { chromium } = require('./pw.cjs');
const fs = require('fs'), path = require('path');
const U = 'http://localhost:3100';
const cookie = fs.readFileSync(path.join(__dirname, 'out/cookie.txt'), 'utf8').trim().replace(/^ep_ops=/, '');
let bad = 0; const ck = (n, c, x = '') => { if (!c) { bad++; console.log('FAIL', n, x); } else console.log('ok  ', n); };
const KIT = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>x</title></head><body><table role="presentation" width="100%"><tr><td>
<p style="font-size:12px;color:#9A5B3F">WISDOM SCHOOL MONTHLY LECTURE · FOR MEMBERS</p>
<h1 style="font-family:Georgia">Begin the year with us</h1>
<p>Hi {{ subscriber.first_name | default: "friend" }},</p>
</td></tr>
{% if subscriber.tags contains "Member" %}<tr><td><p>As a member you're already in.</p></td></tr>{% else %}<tr><td><p>Join for the whole month.</p></td></tr>{% endif %}
<tr><td><!--[if mso]><p>Outlook only</p><![endif]-->
<p><a href="https://embodiedphilosophy.com/lp/x?utm_source=kit" style="background:#1A1613;color:#fff">Register for your place →</a></p>
</td></tr></table></body></html>`;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1360, height: 1000 } });
  await ctx.addCookies([{ name: 'ep_ops', value: cookie, url: U }]);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  // An Ops-only email holding Kit HTML, with no event
  const meta = await (await ctx.request.get(U + '/api/ops/email/plan?what=meta')).json();
  const scattered = (meta.events || []).find(e => /^Wisdom School Monthly Lecture$/.test(e.title));
  const made = await ctx.request.post(U + '/api/ops/email/plan', { data: { action: 'create', subject: 'Members invitation', preview_text: '', planned_date: '2026-12-18', planned_time_et: '10:00', event_id: '', type: 'Promo', step: '', blocks: [{ type: 'html', html: KIT }], audience: { include: [], exclude: [] } } });
  const j = await made.json(); ck('made a practice email', made.ok() && j.id, JSON.stringify(j).slice(0, 200));
  await p.goto(`${U}/ops/emails?view=compose-email&id=${j.id}`); await p.waitForSelector('.em-kitedit iframe');
  // Event filled in from the words
  if (scattered) {
    ck('the Event is filled in from the email', await p.locator('label.em-f:has-text("Event") select').inputValue() === scattered.id, await p.locator('label.em-f:has-text("Event") select').inputValue());
    ck('it says it was filled in', await p.getByText('filled in from the email’s words').count() === 1);
  } else console.log('skip  event guess (no "The Scattered Mind" in the practice events)');
  // Layout: no raw HTML box, send time under the copy
  ck('no HTML code box until asked', await p.locator('.em-kitedit textarea').count() === 0);
  const boxes = await p.locator('.em-edit section.soc-panel').evaluateAll(s => s.map(x => x.getAttribute('aria-label')));
  ck('order: Details, The email, When it goes out, Who gets it', boxes.slice(0, 4).join('|') === 'Details|Email|When it goes out|Audience', boxes.join('|'));
  ck('Details no longer has the send date', await p.locator('section[aria-label="Details"] input[type=date]').count() === 0);
  // Type into the design
  const fr = p.frameLocator('.em-kitedit iframe');
  ck('the email is edited where the preview would be', await p.locator('.em-pre .em-kitedit iframe').count() === 1 && await p.locator('.em-pre > iframe').count() === 0);
  ck('the left column says where to edit', await p.getByText('Click into the email on the right and type').count() === 1);
  const w = await p.locator('.em-pre .em-kitedit iframe').evaluate(e => e.getBoundingClientRect().width);
  ck('the editing area is wide enough for the email', w >= 520, String(w));
  const h1 = fr.locator('h1'); await h1.evaluate(e => e.scrollIntoView({ block: 'center' }));
  await p.locator('.em-pre .em-kitedit iframe').evaluate(e => e.scrollIntoView({ block: 'start' }));
  const fb = await p.locator('.em-pre .em-kitedit iframe').boundingBox(), hb = await h1.boundingBox();
  await p.mouse.click(hb.x + hb.width - 4, hb.y + hb.height / 2); await p.keyboard.press('End'); await p.keyboard.type(' in January');
  await p.waitForTimeout(900);
  ck('the change shows as unsaved', await p.getByText('You have changes that aren’t saved.').count() === 1);
  // Bold a word through the toolbar
  const hb2 = await h1.boundingBox(); await p.mouse.dblclick(hb2.x + 20, hb2.y + hb2.height / 2); await p.getByRole('button', { name: 'Bold' }).click(); await p.waitForTimeout(500);
  // Raw view shows the edited HTML with Kit's tags in place
  await p.getByRole('button', { name: 'Show the HTML' }).click();
  const raw = await p.locator('.em-kitedit textarea').inputValue();
  ck('typed words are in the HTML', raw.includes('in January'), raw.slice(0, 300));
  ck('Kit’s {% if %} … {% else %} … {% endif %} kept', raw.includes('{% if subscriber.tags contains "Member" %}') && raw.includes('{% else %}') && raw.includes('{% endif %}'));
  ck('{% if %} still sits just before the members’ row', /\{% if subscriber\.tags contains "Member" %\}\s*<tr><td><p>As a member/.test(raw), raw.match(/\{% if[\s\S]{0,80}/)?.[0]);
  ck('{% endif %} still sits after the everyone-else row', /Join for the whole month\.<\/p><\/td><\/tr>\s*\{% endif %\}/.test(raw), raw.match(/[\s\S]{0,60}\{% endif/)?.[0]);
  ck('{{ first_name }} kept', raw.includes('{{ subscriber.first_name | default: "friend" }}'));
  ck('the Outlook-only part kept', raw.includes('<!--[if mso]>'));
  ck('the button link kept', raw.includes('https://embodiedphilosophy.com/lp/x?utm_source=kit'));
  ck('the editor’s own style isn’t saved', !raw.includes('data-ops-edit'));
  ck('still a whole document', /^<!DOCTYPE html>\s*<html/i.test(raw));
  await p.getByRole('button', { name: 'Back to editing the email' }).click();
  // Save and read back
  await p.getByRole('button', { name: 'Save', exact: true }).click(); await p.getByText('Saved in Ops.').waitFor({ timeout: 15000 });
  const back = await (await ctx.request.get(`${U}/api/ops/email/plan?id=${j.id}&fresh=1`)).json();
  const saved = (back.blocks || []).find(x => x.type === 'html')?.html || '';
  ck('saved: the new words', saved.includes('in January'));
  ck('saved: Kit’s tags', saved.includes('{% endif %}') && saved.includes('{{ subscriber.first_name'));
  if (scattered) ck('saved: the Event', back.plan?.event_id === scattered.id, back.plan?.event_id);
  // An untouched email isn't rewritten
  const made2 = await (await ctx.request.post(U + '/api/ops/email/plan', { data: { action: 'create', subject: 'Untouched', planned_date: '2026-12-19', planned_time_et: '10:00', event_id: 'E000', type: 'Promo', blocks: [{ type: 'html', html: KIT }], audience: { include: [], exclude: [] } } })).json();
  await p.goto(`${U}/ops/emails?view=compose-email&id=${made2.id}`); await p.waitForSelector('.em-kitedit iframe'); await p.waitForTimeout(1200);
  ck('opening an email changes nothing', await p.getByText('Everything is saved.').count() === 1);
  await p.screenshot({ path: path.join(__dirname, 'out/email-kithtml.png'), fullPage: true });
  // Phone
  await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(500);
  ck('phone: no sideways scroll', !(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)));
  ck('no page errors', errs.length === 0, errs.join(' | '));
  await b.close();
  console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0);
})();
