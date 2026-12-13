/** Board-only shots (clipped to game-board). */
import { intoFight, mapPath, slotOf, thirdCard } from '../shot-kit.mjs';

export default {
  'board-set': thirdCard('board-set', 'The same Set as fight-set, board only: the cards leaving and the new ones arriving', true, { clip: 'game-board' }),
  'board-deal': thirdCard('board-deal', 'A Set on a quiet board (1-2), board only: the three slots empty and the next cards are dealt in', true, { clip: 'game-board', frames: 72 }, '1-2'),
  'board-miss': thirdCard('board-miss', 'The same mistake as fight-miss, board only', false, { clip: 'game-board' }),
  'fight-pick': {
    id: 'fight-pick', about: 'Picking one card and putting it back (1-5): the answer to a tap',
    path: mapPath('before:1-5'), ready: (p, h) => h.until('map-play-next'),
    prepare: (p, h) => intoFight(p, h),
    trigger: (p, h) => h.tap(slotOf(4)),
    actions: [{ at: 30, do: (p, h) => h.tap(slotOf(4)) }],
    clip: 'game-board', frames: 60,
  },
};
