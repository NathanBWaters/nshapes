/** Real whole-screen fights: board, HUD, weapons, flip reveals, and finishers. */
import { findCards, intoFight, mapPath, openPreview, pickTwoCards, playSetCards, thirdCard, waitDirectFight } from '../shot-kit.mjs';

const dismissTips = async h => {
  while (await h.present('tip-ok')) { await h.tap('tip-ok'); await h.advance(200); }
};

let gearedThird = null, koThird = null, flipThird = null;

export default {
  'fight-set': thirdCard('fight-set', 'A real Set in a real fight (1-5): the third tap, the throw, the hit, the bar, the new cards', true),
  'fight-flip-reveal': {
    id: 'fight-flip-reveal', about: 'World 1-4 Sunny Gecko: valid match triggers Blast Powder & flips a face-down card back up with celebratory reveal + da-da-da chime',
    path: '/dev/adventure?save=before:1-5&level=1-4&weapons=blast-powder&seed=4242&intro=false',
    ready: (p, h) => h.until('run-foe-hp'),
    prepare: async (p, h) => {
      await waitDirectFight(h, 1200);
      await dismissTips(h);
      for (let round = 0; round < 3; round++) {
        const cards = await findCards(p, 'faceup');
        if (!cards) throw new Error(`No face-up Set on round ${round + 1} of 1-4`);
        await playSetCards(h, cards, 140, 1000);
        await dismissTips(h);
      }
      for (let step = 0; step < 16 && !(await p.evaluate(() => Boolean(window.__trioevoRun?.board?.some(c => c.isFaceDown)))); step++) {
        await h.advance(200);
      }
      await dismissTips(h);
      await h.advance(600);
      if ((await p.evaluate(() => (window.__trioevoRun?.board ?? []).filter(c => c.isFaceDown).length)) < 1) {
        throw new Error('Expected Sunny Gecko to flip at least 1 card face-down on 1-4');
      }
      const revealSet = await findCards(p, 'faceup');
      if (!revealSet) throw new Error('No face-up Set to trigger flip-back-up on 1-4');
      flipThird = await pickTwoCards(h, revealSet, 200);
    },
    trigger: (p, h) => h.tap(flipThird), maxFrames: 120,
  },
  'fight-ignition': {
    id: 'fight-ignition', about: 'A geared Set landing on 2-4 (maxed loadout): live score equation tally, GearBelt trigger badges, and hit payoff',
    path: mapPath('maxed'), ready: (p, h) => h.until('map-node-2-4'),
    prepare: async (p, h) => {
      await intoFight(p, h, '2-4');
      const cards = (await findCards(p, 'rainbow')) ?? (await findCards(p, true));
      if (!cards) throw new Error('No Set to play on 2-4');
      gearedThird = await pickTwoCards(h, cards, 260);
    },
    trigger: (p, h) => h.tap(gearedThird), maxFrames: 240,
  },
  'fight-ko': {
    id: 'fight-ko', about: 'Lethal Set tap on 1-1: cards fly in, Clair-Obscur slow-mo defeat engages, releases seamlessly into Victory Card & giant stamping stars',
    path: mapPath('maxed'), ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => {
      await intoFight(p, h, '1-1');
      for (let round = 0; round < 6 && (await p.evaluate(() => window.__trioevoRun?.foeHp ?? 0)) > 6; round++) {
        const cards = await findCards(p, true);
        if (!cards) throw new Error('No Set available while chipping 1-1 foe');
        await playSetCards(h, cards, 160, 900);
      }
      const lethal = await findCards(p, true);
      if (!lethal) throw new Error('No lethal Set found on 1-1');
      koThird = await pickTwoCards(h, lethal, 200);
    },
    trigger: (p, h) => h.tap(koThird), frames: 240,
  },
  'fight-miss': thirdCard('fight-miss', 'A wrong third card in a real fight (1-5): what a mistake looks like', false),
  'fight-open': {
    id: 'fight-open', about: "A fight opens (1-5): from the preview's Fight button to a board that can be played",
    path: mapPath('before:1-5'), ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => { await openPreview(h); await h.advance(480); },
    trigger: (p, h) => h.tap('preview-play'), maxFrames: 360, quietFrames: 40,
  },
};
