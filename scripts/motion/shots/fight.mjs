/** Real fights, whole screen: the board, the HUD and the creatures together. */
import { findCards, intoFight, mapPath, openPreview, slotOf, thirdCard } from '../shot-kit.mjs';

const findRainbowOrSet = page =>
  page.evaluate(() => {
    const run = window.__nshapesRun;
    if (!run || !run.board) return null;
    const { board, attributes } = run;
    const isSet = (a, b, c) => attributes.every(k => new Set([a[k], b[k], c[k]]).size !== 2);
    const isRainbow = (a, b, c) => attributes.every(k => new Set([a[k], b[k], c[k]]).size === 3);
    let fallback = null;
    for (let i = 0; i < board.length; i++)
      for (let j = i + 1; j < board.length; j++)
        for (let k = j + 1; k < board.length; k++) {
          if (!board[i] || !board[j] || !board[k]) continue;
          if (!isSet(board[i], board[j], board[k])) continue;
          if (isRainbow(board[i], board[j], board[k])) return [i, j, k];
          if (!fallback) fallback = [i, j, k];
        }
    return fallback;
  });

const gearedSet = () => {
  let third = null;
  return {
    id: 'fight-ignition',
    about: 'A geared Set landing on 2-4 (maxed loadout): live score equation tally, GearBelt trigger badges, and hit payoff',
    path: mapPath('maxed'),
    ready: (page, h) => h.until('map-node-2-4'),
    prepare: async (page, h) => {
      await intoFight(page, h, '2-4');
      const cards = (await findRainbowOrSet(page)) ?? (await findCards(page, true));
      if (!cards) throw new Error('No Set to play on 2-4');
      await h.tap(slotOf(cards[0]));
      await h.advance(260);
      await h.tap(slotOf(cards[1]));
      await h.advance(260);
      third = slotOf(cards[2]);
    },
    trigger: (page, h) => h.tap(third),
    maxFrames: 240,
  };
};

const lethalFinisher = () => {
  let third = null;
  return {
    id: 'fight-ko',
    about: 'Lethal Set tap on 1-1: cards fly in, Clair-Obscur slow-mo defeat engages, releases seamlessly into Victory Card & giant stamping stars',
    path: mapPath('maxed'),
    ready: (page, h) => h.until('map-play-next'),
    prepare: async (page, h) => {
      await intoFight(page, h, '1-1');
      // Play Sets until the next Set will defeat Dozy Bunny (15 HP, 6 dmg per Set with Heavy Hitter → 2 prior Sets leave 3 HP)
      for (let round = 0; round < 6; round++) {
        const hp = await page.evaluate(() => window.__nshapesRun?.foeHp ?? 0);
        if (hp <= 6) break;
        const cards = await findCards(page, true);
        if (!cards) throw new Error('No Set available while chipping 1-1 foe');
        await h.tap(slotOf(cards[0]));
        await h.advance(160);
        await h.tap(slotOf(cards[1]));
        await h.advance(160);
        await h.tap(slotOf(cards[2]));
        await h.advance(900);
      }
      const lethalCards = await findCards(page, true);
      if (!lethalCards) throw new Error('No lethal Set found on 1-1');
      await h.tap(slotOf(lethalCards[0]));
      await h.advance(200);
      await h.tap(slotOf(lethalCards[1]));
      await h.advance(200);
      third = slotOf(lethalCards[2]);
    },
    trigger: (page, h) => h.tap(third),
    frames: 240,
  };
};

const findFaceUpSet = page =>
  page.evaluate(() => {
    const run = window.__nshapesRun;
    if (!run || !run.board) return null;
    const { board, attributes } = run;
    const isSet = (a, b, c) => attributes.every(k => new Set([a[k], b[k], c[k]]).size !== 2);
    for (let i = 0; i < board.length; i++)
      for (let j = i + 1; j < board.length; j++)
        for (let k = j + 1; k < board.length; k++) {
          const a = board[i], b = board[j], c = board[k];
          if (!a || !b || !c || a.isFaceDown || b.isFaceDown || c.isFaceDown) continue;
          if (isSet(a, b, c)) return [i, j, k];
        }
    return null;
  });

const sunnyGeckoFlipReveal = () => {
  let third = null;
  return {
    id: 'fight-flip-reveal',
    about: 'World 1-4 Sunny Gecko: valid match triggers Blast Powder & flips a face-down card back up with celebratory reveal + da-da-da chime',
    path: '/dev/adventure?save=before:1-5&level=1-4&weapons=blast-powder&seed=4242&intro=false',
    ready: (page, h) => h.until('run-foe-hp'),
    prepare: async (page, h) => {
      await h.until(async () => !(await h.present('run-opening')));
      await h.advance(1200);
      while (await h.present('tip-ok')) {
        await h.tap('tip-ok');
        await h.advance(200);
      }
      // Play 3 valid matches so Sunny Gecko hops onto a card and flips it face-down
      for (let round = 0; round < 3; round++) {
        const cards = await findFaceUpSet(page);
        if (!cards) throw new Error(`No face-up Set on round ${round + 1} of 1-4`);
        await h.tap(slotOf(cards[0]));
        await h.advance(140);
        await h.tap(slotOf(cards[1]));
        await h.advance(140);
        await h.tap(slotOf(cards[2]));
        await h.advance(1000);
        while (await h.present('tip-ok')) {
          await h.tap('tip-ok');
          await h.advance(200);
        }
      }
      // Wait for Sunny Gecko's tick to flip 1 card face-down
      for (let step = 0; step < 16; step++) {
        const hasHidden = await page.evaluate(() => Boolean(window.__nshapesRun?.board?.some(c => c.isFaceDown)));
        if (hasHidden) break;
        await h.advance(200);
      }
      while (await h.present('tip-ok')) {
        await h.tap('tip-ok');
        await h.advance(200);
      }
      await h.advance(600);
      const hiddenCount = await page.evaluate(() => (window.__nshapesRun?.board ?? []).filter(c => c.isFaceDown).length);
      if (hiddenCount < 1) throw new Error('Expected Sunny Gecko to flip at least 1 card face-down on 1-4');
      const revealSet = await findFaceUpSet(page);
      if (!revealSet) throw new Error('No face-up Set to trigger flip-back-up on 1-4');
      await h.tap(slotOf(revealSet[0]));
      await h.advance(200);
      await h.tap(slotOf(revealSet[1]));
      await h.advance(200);
      third = slotOf(revealSet[2]);
    },
    trigger: (page, h) => h.tap(third),
    maxFrames: 120,
  };
};

export default {
  'fight-set': thirdCard('fight-set', 'A real Set in a real fight (1-5): the third tap, the throw, the hit, the bar, the new cards', true),
  'fight-flip-reveal': sunnyGeckoFlipReveal(),
  'fight-ignition': gearedSet(),
  'fight-ko': lethalFinisher(),
  'fight-miss': thirdCard('fight-miss', 'A wrong third card in a real fight (1-5): what a mistake looks like', false),
  'fight-open': {
    id: 'fight-open',
    about: "A fight opens (1-5): from the preview's Fight button to a board that can be played",
    path: mapPath('before:1-5'),
    ready: (page, h) => h.until('map-play-next'),
    prepare: async (page, h) => {
      await openPreview(h);
      await h.advance(480);
    },
    trigger: (page, h) => h.tap('preview-play'),
    maxFrames: 360,
    quietFrames: 40,
  },
};
