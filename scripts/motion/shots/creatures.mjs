/** Creature studio reactions & real-fight cheer shots. */
import { clickTestId, scrollToId, thirdCard } from '../shot-kit.mjs';

const kind = tab => (tab === 'fighters' ? 'fighter' : 'enemy');
const cardOf = (tab, card) => `studio-${kind(tab)}-card-${card}`;
const press = (page, tab, reaction) => clickTestId(page, `studio-${kind(tab)}-react-${reaction}`);
const again = (at, tab, reaction) => ({ at, do: page => press(page, tab, reaction) });

const studioReaction = (id, about, { tab, reaction, card = 0, mood = 'idle', hp = 0, frames = 72, actions, effectsOff = false, streak } = {}) => ({
  id, about, path: '/dev/fighters', ready: (p, h) => h.until('studio-tab-fighters'),
  prepare: async (p, h) => {
    if (tab !== 'fighters') await h.go(`studio-tab-${tab}`);
    await h.go(`studio-mood-${mood}`);
    await h.go(`studio-hp-${hp}`);
    if (effectsOff) await h.go('studio-effects-off');
    if (streak !== undefined) await h.go(`studio-streak-${streak}`);
    await scrollToId(p, cardOf(tab, card));
    await h.advance(1200);
  },
  trigger: p => press(p, tab, reaction),
  clip: cardOf(tab, card),
  frames,
  ...(actions ? { actions } : {}),
});

export default {
  'foe-hit': studioReaction('foe-hit', 'A foe takes one Set hit (creature studio, first foe card)', { tab: 'enemies', reaction: 'pain' }),
  'foe-crit': studioReaction('foe-crit', 'A foe takes a critical hit: rainbow, surge, piñata (creature studio)', { tab: 'enemies', reaction: 'crit_pain', frames: 84 }),
  'foe-chain': studioReaction('foe-chain', 'Three hits 12 frames apart, like the beats of a short cascade (187 ms steps) (creature studio)', {
    tab: 'enemies', reaction: 'pain', frames: 96, actions: [again(12, 'enemies', 'pain'), again(24, 'enemies', 'pain')],
  }),
  'foe-hit-quiet': studioReaction('foe-hit-quiet', 'One Set hit with the Effects switch off: the face and stars, no movement (creature studio)', { tab: 'enemies', reaction: 'pain', effectsOff: true }),
  'fight-cheer': thirdCard('fight-cheer', 'A plain Set in a real fight (1-3): the fighter cheers it while the foe takes it', true, {}, '1-3'),
  'fighter-joy': studioReaction('fighter-joy', 'The fighter cheers a single Set (creature studio, first fighter card)', { tab: 'fighters', reaction: 'joy', streak: 1 }),
  'fighter-streak': studioReaction('fighter-streak', 'The fighter cheers a Set on a streak of 5 (creature studio)', { tab: 'fighters', reaction: 'joy', streak: 5 }),
  'fighter-ecstatic': studioReaction('fighter-ecstatic', 'The fighter cheers something that has already landed (a rainbow, a combo, a knockout): the hop at once', { tab: 'fighters', reaction: 'ecstatic', streak: 1 }),
  'fighter-joy-quiet': studioReaction('fighter-joy-quiet', 'A Set cheer with the Effects switch off: face and marks, no movement (creature studio)', { tab: 'fighters', reaction: 'joy', streak: 1, effectsOff: true }),
};
