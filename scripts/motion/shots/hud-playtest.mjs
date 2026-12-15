/** Battle HUD playtest polish shots: objectives-complete (zero bounce + clean fade-dismiss) & last-move-wiggle. */
import { findCards, padRect, pickTwoCards, playSetCards, waitDirectFight } from '../shot-kit.mjs';

let objThird = null;
let moveThird = null;

export default {
  'objectives-complete': {
    id: 'objectives-complete',
    about: 'ChallengeStrip progressive objective completes on 1-2 (4-match streak): zero bounce, brief check hold, clean fade & collapse',
    path: '/dev/adventure?save=before:1-2&level=1-2&weapons=snowball&seed=42&intro=false',
    ready: (p, h) => h.until('run-challenge'),
    prepare: async (p, h) => {
      await waitDirectFight(h, 420);
      for (let i = 0; i < 3; i++) {
        const cards = await findCards(p, true);
        if (!cards) throw new Error(`No Set found during prepare step ${i} for objectives-complete`);
        await playSetCards(h, cards, 100, 700);
      }
      const finalCards = await findCards(p, true);
      if (!finalCards) throw new Error('No 4th Set found for objectives-complete');
      objThird = await pickTwoCards(h, finalCards, 140);
    },
    trigger: (p, h) => (objThird ? h.tap(objThird) : undefined),
    clip: p => padRect(p, '[data-testid="run-challenge"]', [8, 12, 8, 12]),
    frames: 72,
    preroll: 4,
    ambient: 0,
    mute: ['ALL-AT-ONCE'],
  },
  'last-move-wiggle': {
    id: 'last-move-wiggle',
    about: 'MovesLeftBadge dropping 2 -> 1 on 1-2: crimson LAST! badge + continuous GPU urgency icon wiggle',
    path: '/dev/adventure?save=before:1-2&level=1-2&weapons=&seed=42&intro=false',
    ready: (p, h) => h.until('run-moves-left'),
    prepare: async (p, h) => {
      await waitDirectFight(h, 420);
      for (let step = 0; step < 12; step++) {
        const left = await p.evaluate(() => window.__trioevoRun?.movesLeft ?? 0);
        if (left <= 2) break;
        const cards = await findCards(p, true);
        if (!cards) throw new Error(`No Set found at movesLeft=${left} for last-move-wiggle`);
        await playSetCards(h, cards, 80, 620);
      }
      const cards = await findCards(p, true);
      if (!cards) throw new Error('No Set found at movesLeft=2 for last-move-wiggle');
      moveThird = await pickTwoCards(h, cards, 120);
    },
    trigger: (p, h) => (moveThird ? h.tap(moveThird) : undefined),
    clip: p => padRect(p, '[data-testid="run-moves-left"]', [22, 10, 12, 10]),
    frames: 90,
    preroll: 3,
    ambient: 0,
    mute: ['DEAD-STRETCH'],
  },
};
