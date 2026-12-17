// Step 6 · Pages, checkout and after-purchase: what the program's two pages hold and what happens when someone buys. Pure helpers
// over what the program page already reads (the landing page's content, the Course Library entry, the sessions, the enrolled tag).
const has = v => (Array.isArray(v) ? v.some(x => (typeof x === 'string' ? x.trim() : x && Object.values(x).some(y => String(y ?? '').trim()))) : !!String(v ?? '').trim());

// The long landing page's sections in the board's order, each done when the page has words for it
export function pageSections(c, n) {
  const x = c || {};
  return [
    ['Hero · title, promise, button', has(x.hero?.title) && has(x.hero?.cta_label)],
    ['Who it’s for', has(x.intro?.body) || has(x.intro?.heading)],
    ['What you’ll learn', has(x.included?.items) || has(x.included?.body)],
    [`The ${n || ''} modules`.replace('The  ', 'The '), has(x.sessions?.heading) || has(x.sessions?.intro) || n > 0],
    ['Teachers', has(x.teachers?.list)],
    ['Free Module 1 preview', has(x.preview?.video) || has(x.preview?.url)],
    ['Price and pay what you can', has(x.join?.plans?.[0]?.price) || has(x.join?.plans?.[0]?.cta_url)],
    ['Testimonials', has(x.quote?.text) || has(x.quote?.items)],
    ['FAQ', has(x.faq?.items)],
    ['Final button', has(x.closing?.cta_label)],
  ].map(([label, done]) => ({ label, done: !!done }));
}

// The seven steps from "Checkout" to "Receipt and refund policy". `soon` ones are the board's planned additions, not built yet.
export function buyFlow({ entry, price, tag, welcome }) {
  const home = entry?.circle_course_id || entry?.circle_space_id;
  return [
    { title: 'Checkout', text: price || 'Set the price in Program Details', done: !!entry?.checkout_url },
    { title: 'Order bump', text: 'Add another program to the order', soon: true },
    { title: 'Thank-you page', text: 'Upsell offer · then a link into Circle', soon: true },
    { title: 'Circle access', text: home ? 'Added to the course; Module 1 open' : 'Not built in Circle yet', done: !!home },
    { title: 'Kit tag', text: tag ? `${tag} · enrolled` : 'No enrolled tag yet', done: !!tag },
    { title: 'Welcome emails', text: welcome, done: /sent|set up|ready/i.test(welcome) },
    { title: 'Receipt and refund policy', text: 'Shown at checkout and in email', soon: true },
  ];
}
