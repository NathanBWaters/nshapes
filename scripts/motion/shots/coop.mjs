/** Co-Op battle ally attack particles: zero board distraction, stage-only volleys from ally avatar to enemy. */
import { findCards, slotOf } from '../shot-kit.mjs';

const settleCoopFight = async (page, h) => {
  await h.until('game-board');
  await h.until('coop-ally-avatar');
  await h.until('adventure-run-enemy');
  await h.advance(500);
  // Make one real local Set first so lastLeadRects is populated (reproduces mid-fight state!)
  const cards = await findCards(page, true);
  if (cards) {
    await h.tap(slotOf(cards[0]));
    await h.advance(90);
    await h.tap(slotOf(cards[1]));
    await h.advance(90);
    await h.tap(slotOf(cards[2]));
    await h.advance(1100);
  }
};

export default {
  'coop-ally-hit': {
    id: 'coop-ally-hit',
    about: 'Co-Op 2P: Sly Fox ally lands a weapon-boosted match (+42 dmg); particles fly from ally avatar at top into foe with zero board distraction',
    path: '/dev/summit?view=coop-fight&seed=4242',
    ready: (page, h) => h.until('dev-coop-fight-preview'),
    prepare: settleCoopFight,
    trigger: page =>
      page.evaluate(() => {
        window.__nshapesCoopTrigger?.({
          amount: 42,
          allyPlayerId: 'ally-fox',
          allyName: 'Fox',
          vfxSource: 'weapon:prismatic-ray',
        });
      }),
    frames: 48,
  },

  'coop-ally-rainbow': {
    id: 'coop-ally-rainbow',
    about: 'Co-Op 2P: Sly Fox ally lands a Rainbow match (+65 dmg); prism-rainbow particles arc from ally avatar to foe with zero MegaFlash, shake, or board explosions',
    path: '/dev/summit?view=coop-fight&seed=4242',
    ready: (page, h) => h.until('dev-coop-fight-preview'),
    prepare: settleCoopFight,
    trigger: page =>
      page.evaluate(() => {
        window.__nshapesCoopTrigger?.({
          amount: 65,
          isRainbow: true,
          isBig: true,
          allyPlayerId: 'ally-fox',
          allyName: 'Fox',
        });
      }),
    frames: 48,
  },

  'coop-squad-volley': {
    id: 'coop-squad-volley',
    about: 'Co-Op 3P squad: Fox (Blast Powder) then Penguin (Snowball Rainbow) fire corresponding particle streams from each ally avatar at top into foe',
    path: '/dev/summit?view=coop-fight-3p&seed=4242',
    ready: (page, h) => h.until('dev-coop-fight-preview'),
    prepare: settleCoopFight,
    trigger: page =>
      page.evaluate(() => {
        window.__nshapesCoopTrigger?.({
          amount: 34,
          allyPlayerId: 'ally-fox',
          allyName: 'Fox',
          vfxSource: 'weapon:blast-powder',
        });
      }),
    actions: [
      {
        at: 10,
        do: page =>
          page.evaluate(() => {
            window.__nshapesCoopTrigger?.({
              amount: 55,
              isRainbow: true,
              allyPlayerId: 'ally-penguin',
              allyName: 'Penguin',
              vfxSource: 'weapon:snowball',
            });
          }),
      },
    ],
    frames: 56,
  },
};
