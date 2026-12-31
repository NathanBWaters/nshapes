import { expect, type Page } from '@playwright/test';

/**
 * Mobile Pixel-Geometry Text Visibility Audit
 *
 * Programmatically catches React Native / react-native-web text clipping & horizontal overflow
 * bugs (such as flexShrink: 0 / minWidth: auto pushing text off the right edge of mobile viewports)
 * across every critical screen and modal in the app.
 */
export async function assertAllTextVisible(page: Page, contextLabel: string): Promise<void> {
  const violations = await page.evaluate((label) => {
    const out: string[] = [];
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (document.documentElement.scrollWidth > vw + 2) {
      out.push(`[${label}] Document horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`);
    }

    const criticalSelector = [
      '[data-testid="lab-demo-coach"]',
      '[data-testid="lab-win-rewards"]',
      '[data-testid="lab-crew-story"]',
      '[role="tablist"]',
    ].join(', ');

    const isHidden = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur && cur !== document.body) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          return true;
        }
        if (cur.getAttribute('aria-hidden') === 'true') {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = (node.textContent ?? '').trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('svg')) continue;
      if (isHidden(parent)) continue;
      // The invite link is one long address, shortened with … on purpose: the button copies all of it.
      if (parent.closest('[data-testid="coop-invite-url"]')) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0.5 || rect.height <= 0.5) continue;

      // Skip nodes that belong to a horizontal ScrollView carousel, while checking the carousel itself fits
      let hScroller: Element | null = null;
      const clippingAncestors: { el: Element; rect: DOMRect }[] = [];
      let anc: Element | null = parent.parentElement;
      while (anc && anc !== document.body) {
        const cs = getComputedStyle(anc);
        if (
          (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
          anc.scrollWidth > anc.clientWidth + 2
        ) {
          hScroller = anc;
          break;
        }
        if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
          clippingAncestors.push({ el: anc, rect: anc.getBoundingClientRect() });
        }
        anc = anc.parentElement;
      }

      if (hScroller) {
        const sr = hScroller.getBoundingClientRect();
        if (sr.left < -2 || sr.right > vw + 2) {
          out.push(
            `[${label}] Horizontal scroller overflows viewport (${Math.round(sr.left)}..${Math.round(sr.right)} vs 0..${vw}) around "${text.slice(0, 40)}"`
          );
        }
        continue;
      }

      // Check 1: No rendered text extends past left/right edge of mobile viewport
      if (rect.left < -2 || rect.right > vw + 2) {
        out.push(
          `[${label}] Text clipped off viewport (${Math.round(rect.left)}..${Math.round(rect.right)} vs 0..${vw}): "${text.slice(0, 60)}"`
        );
        continue;
      }

      // Check 2: No text extends outside an overflow-clipping ancestor unless intentional ellipsis
      const parentStyle = getComputedStyle(parent);
      const allowsEllipsis = parentStyle.textOverflow === 'ellipsis' && !parent.closest(criticalSelector);
      if (!allowsEllipsis) {
        for (const ca of clippingAncestors) {
          if (ca.rect.width <= 1) continue;
          if (rect.left < ca.rect.left - 3 || rect.right > ca.rect.right + 3) {
            out.push(
              `[${label}] Text clipped by ancestor (${Math.round(rect.left)}..${Math.round(rect.right)} vs box ${Math.round(ca.rect.left)}..${Math.round(ca.rect.right)}): "${text.slice(0, 60)}"`
            );
            break;
          }
        }
      }

      // Check 3: Critical onboarding, companion bubbles, star breakdown, and modals must not silently truncate
      if (parent.closest(criticalSelector)) {
        // One pixel too many is enough for "…" to eat whole letters; plain text may overhang a little.
        if (parent.scrollWidth > parent.clientWidth + (parentStyle.textOverflow === 'ellipsis' ? 0 : 3)) {
          out.push(
            `[${label}] Critical UI text overflows/truncates its box (scrollWidth=${parent.scrollWidth} > clientWidth=${parent.clientWidth}): "${text.slice(0, 60)}"`
          );
        }
        if (rect.top >= 0 && rect.bottom <= vh && rect.height > 2000) {
          out.push(`[${label}] Implausible text box height ${rect.height} for "${text.slice(0, 40)}"`);
        }
      }
    }

    return out;
  }, contextLabel);

  expect(violations, `Layout/text clipping violations on ${contextLabel}`).toEqual([]);
}

/** A phone game does not scroll: everything on this screen fits, on the smallest phone too. */
export async function assertNothingScrolls(page: Page, contextLabel: string): Promise<void> {
  const tooTall = await page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter(el => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.clientHeight > 0 && el.scrollHeight > el.clientHeight + 2)
      .map(el => `${el.getAttribute('data-testid') ?? el.parentElement?.closest('[data-testid]')?.getAttribute('data-testid') ?? el.tagName}: ${el.scrollHeight} in ${el.clientHeight}`));
  expect(tooTall, `${contextLabel} scrolls`).toEqual([]);
}
