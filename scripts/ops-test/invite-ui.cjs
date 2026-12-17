// Shared by the browser tests: invite a teacher the way staff do now, in two steps. With the "Write to a teacher" pop-up already open
// (#iv-name showing): fill it and send the informal first email, open the conversation, then send the formal invitation from it.
// Returns the formal invitation's link and the form's hint ("Not emailed …" here, where Resend isn't set up).
// fill(p): called on the open formal-invitation form, to set kind, fee, terms, preview… before it is sent.
const BASE = 'http://localhost:3100';

async function writeAndOffer(p, { name, email, offering, fill = async () => {} }) {
  await p.fill('#iv-name', name);
  await p.fill('#iv-email', email);
  if (offering) await p.selectOption('#iv-off', await p.locator('#iv-off option', { hasText: offering }).first().getAttribute('value'));
  await p.locator('button', { hasText: 'Send the first email' }).click();
  await p.waitForSelector('text=Open the conversation', { timeout: 30000 });
  const thread = await p.locator('a', { hasText: 'Open the conversation' }).getAttribute('href');
  // on a fresh mock the invitations tab is new, and a missing tab is remembered for up to a minute: look again until the conversation is there
  for (let k = 0; k < 17; k++) {
    await p.goto(`${BASE}${thread}&offer=1`, { waitUntil: 'networkidle' });
    if (await p.locator('#iv-fee').count()) break;
    await p.waitForTimeout(5000);
  }
  await fill(p);
  await p.locator('button', { hasText: 'Send the formal invitation' }).click();
  await p.waitForSelector('text=Formal invitation sent', { timeout: 30000 });
  return { thread, link: await p.locator('.ops-edit input[readonly]').inputValue(), hint: await p.locator('.ops-edit .hint').first().innerText() };
}

module.exports = { writeAndOffer };
