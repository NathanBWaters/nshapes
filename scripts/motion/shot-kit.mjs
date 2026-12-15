/** Shared shot builders & page navigation helpers for scripts/motion/shots/*.mjs. */

export const studio = (id, chip, about, extra = {}) => ({
  id,
  about,
  path: '/dev/fx',
  ready: (page, h) => h.until('fx-event-hit'),
  clip: 'fx-stage',
  trigger: (page, h) => h.tap(chip),
  ...extra,
});

export const tapScreenAt = at => ({ at, do: page => page.mouse.click(195, 300) });
export const mapPath = (save, extra = '') => `/dev/adventure?save=${save}&intro=false${extra}`;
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

export const openPreview = async (h, level) => {
  await h.until('map-play-next');
  if (level) {
    const nodeId = `map-node-${level}`;
    await h.go(nodeId);
    await h.advance(120);
    if (!(await h.present('preview-play'))) await h.go(nodeId);
  } else {
    await h.go('map-play-next');
  }
  await h.until('preview-play');
};

export const waitDirectFight = async (h, settleMs = 2800) => {
  await h.until('run-foe-hp');
  await h.until(async () => !(await h.present('run-opening')));
  if (settleMs > 0) await h.advance(settleMs);
};

export const intoFight = async (page, h, level) => {
  await openPreview(h, level);
  await h.advance(480);
  await h.tap('preview-play');
  await h.until('run-foe-hp');
  if (await h.present('tutorial-tooltip-next')) {
    await h.tap('tutorial-tooltip-next');
    await h.until(() => h.present('set-examples-cta'));
  }
  while (await h.present('set-examples-cta')) {
    await h.tap('set-examples-cta');
    await h.advance(320);
  }
  await h.until(async () => !(await h.present('set-examples-modal')));
  await h.until(async () => !(await h.present('run-opening')));
  await h.advance(2800);
};

/**
 * Find 3 card indices matching a Set rule:
 * - boolean: `true` = any Set, `false` = non-Set
 * - string: `'rainbow'` | `'orange'` | `'holo'` | `'faceup'` | `'any'` (playable cards only, with fallback)
 */
export const findCards = (page, mode = true) =>
  page.evaluate(spec => {
    const run = window.__trioevoRun;
    if (!run || !run.board) return null;
    const { board, attributes } = run;
    const isSet = (a, b, c) => attributes.every(k => new Set([a[k], b[k], c[k]]).size !== 2);
    const isBool = typeof spec === 'boolean';
    const playable = c => c && (isBool || (!c.isDud && !c.isFaceDown && !c.isLocked));
    const matches = (a, b, c) => {
      if (spec === 'orange') return a.color === 'red' && b.color === 'red' && c.color === 'red';
      if (spec === 'rainbow') return attributes.every(k => new Set([a[k], b[k], c[k]]).size === 3);
      if (spec === 'holo') return Boolean(a.holo || b.holo || c.holo);
      return true;
    };
    let fallback = null;
    for (let i = 0; i < board.length; i++) {
      for (let j = i + 1; j < board.length; j++) {
        for (let k = j + 1; k < board.length; k++) {
          const [a, b, c] = [board[i], board[j], board[k]];
          if (!a || !b || !c) continue;
          if (isBool) {
            if (isSet(a, b, c) === spec) return [i, j, k];
            continue;
          }
          if (!playable(a) || !playable(b) || !playable(c) || !isSet(a, b, c)) continue;
          if (matches(a, b, c)) return [i, j, k];
          if (!fallback && spec !== 'faceup') fallback = [i, j, k];
        }
      }
    }
    return fallback;
  }, mode);

export const pickTwoCards = async (h, cards, gapMs = 220) => {
  await h.tap(slotOf(cards[0]));
  await h.advance(gapMs);
  await h.tap(slotOf(cards[1]));
  await h.advance(gapMs);
  return slotOf(cards[2]);
};

export const playSetCards = async (h, cards, gapMs = 160, afterMs = 900) => {
  const third = await pickTwoCards(h, cards, gapMs);
  await h.tap(third);
  if (afterMs > 0) await h.advance(afterMs);
};

export const holdCenterDown = async (page, testId) => {
  const box = await page.locator(`[data-testid="${testId}"]`).first().boundingBox();
  if (!box) return;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
};

export const openCampTab = async (h, tabId, waitId, settleMs = 500) => {
  await h.advance(400);
  await h.go('map-dock-camp');
  if (tabId) await h.go(tabId);
  if (waitId) await h.until(waitId);
  if (settleMs > 0) await h.advance(settleMs);
};

export const openTrainingLab = async h => {
  await h.go('map-play-next');
  await h.go('preview-test-loadout');
  await h.until('training-lab-tools-toggle');
  if (!(await h.present('training-lab-parry'))) await h.go('training-lab-tools-toggle');
  await h.until('training-lab-parry');
};

export const thirdCard = (id, about, wantSet, extra = {}, level = '1-5') => {
  let third = null;
  return {
    id,
    about,
    path: mapPath(`before:${level}`),
    ready: (page, h) => h.until('map-play-next'),
    prepare: async (page, h) => {
      await intoFight(page, h);
      const cards = await findCards(page, wantSet);
      if (!cards) throw new Error(`No ${wantSet ? 'Set' : 'mistake'} to play on this board`);
      third = await pickTwoCards(h, cards, 260);
    },
    trigger: (page, h) => h.tap(third),
    maxFrames: 300,
    ...extra,
  };
};
