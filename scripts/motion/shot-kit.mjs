/** Shared shot builders & page navigation helpers for scripts/motion/shots/*.mjs. */

export const slotOf = index => `card-slot-${Math.floor(index / 3)}-${index % 3}`;
export const clickTestId = (page, id) => page.evaluate(sel => document.querySelector(sel)?.click(), `[data-testid="${id}"]`);
export const scrollToId = (page, id) =>
  page.evaluate(sel => document.querySelector(sel)?.scrollIntoView({ block: 'center', behavior: 'instant' }), `[data-testid="${id}"]`);

export const padRect = async (page, selector, pad = 16) => {
  const box = await page.locator(selector).first().boundingBox();
  if (!box) return null;
  const vp = page.viewportSize();
  const [padL, padT, padR, padB] = Array.isArray(pad) ? pad : [pad, pad, pad, pad];
  const x = Math.max(0, box.x - padL);
  const y = Math.max(0, box.y - padT);
  const right = vp ? Math.min(vp.width, box.x + box.width + padR) : box.x + box.width + padR;
  const bottom = vp ? Math.min(vp.height, box.y + box.height + padB) : box.y + box.height + padB;
  return { x, y, width: Math.max(1, right - x), height: Math.max(1, bottom - y) };
};

export const pickTwoCards = async (h, cards, gapMs = 220) => {
  await h.tap(slotOf(cards[0]));
  await h.advance(gapMs);
  await h.tap(slotOf(cards[1]));
  await h.advance(gapMs);
  return slotOf(cards[2]);
};

export const holdCenterDown = async (page, testId) => {
  const box = await page.locator(`[data-testid="${testId}"]`).first().boundingBox();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
};
