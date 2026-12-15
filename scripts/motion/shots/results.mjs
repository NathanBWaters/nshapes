/** End-of-fight shots: knockout, results payout, hero spotlight taps, UnlockReveal, and damage story. */
import { mapPath, openPreview } from '../shot-kit.mjs';

const resultsPath = (c, extra = '') => `/dev/results?case=${c}${extra}`;
const openRewards = async h => { await h.until('results-claim-rewards'); await h.advance(350); await h.tap('results-claim-rewards'); };

const revealCount = page => page.evaluate(() => {
  const m = /(\d+)\s+of\s+(\d+)/i.exec(document.querySelector('[data-testid="unlock-modal"]')?.innerText ?? '');
  return m ? [Number(m[1]), Number(m[2])] : [1, 1];
});

const toLastReveal = async (page, h) => {
  if (await h.present('results-claim-rewards')) await openRewards(h);
  for (let g = 0; g < 24; g++) {
    await h.until(async () => (await h.present('unlock-reveal')) || (await h.present('unlock-primary')) || (await h.present('rescue-confirm-btn')));
    await h.advance(900);
    if (await h.present('rescue-confirm-btn')) {
      await h.tap('rescue-confirm-btn');
      await h.until('rescue-keep-fighter');
      await h.advance(900);
      await h.tap('rescue-keep-fighter');
      continue;
    }
    const [at, of] = await revealCount(page);
    if (await h.present('unlock-reveal')) await h.tap('unlock-reveal');
    else if (at >= of) return;
    else await h.tap('unlock-primary');
  }
};

const autoplayFinish = async (page, h, waitResults = false) => {
  await openPreview(h, '1-1');
  await h.tap('preview-play');
  await h.until('run-foe-hp');
  await h.until(() => page.evaluate(() => !!window.__trioevoRun && window.__trioevoRun.status !== 'playing'), { chunk: 48, timeout: 240000 });
  if (waitResults) await h.until('results-actions');
};

const fromMount = (id, c, about, extra = {}) => ({
  id, about, path: resultsPath(c), ready: (p, h) => h.until('results-actions'), trigger: async () => {}, ambient: 0, frames: 180, ...extra,
});

const heroTapShot = (id, c, frames, about) => ({
  id, about, path: resultsPath(c), ready: (p, h) => h.until('results-hero-spotlight-btn'),
  prepare: (p, h) => h.advance(2200), trigger: (p, h) => h.tap('results-hero-spotlight-btn'), frames,
});

export default {
  'fight-win': {
    id: 'fight-win', about: 'The last hit to the results screen (1-1, played by the autoplayer): knockout, stars, coins',
    path: mapPath('maxed', '&autoplay=true'), ready: (p, h) => h.until('map-play-next'),
    prepare: (p, h) => autoplayFinish(p, h, false), trigger: async () => {}, ambient: 0, frames: 420,
  },
  'results-payout': {
    id: 'results-payout', about: 'The results of a won 1-1 (3 stars, coins) from the frame the screen mounts: card, stars, goal ticks, coin count',
    path: mapPath('maxed', '&autoplay=true'), ready: (p, h) => h.until('map-play-next'),
    prepare: (p, h) => autoplayFinish(p, h, true), trigger: async () => {}, ambient: 0, frames: 180,
  },
  'results-quick': fromMount('results-quick', 'perfect', 'results-payout in seconds (/dev/results, 1-1 ★★★ on a maxed save): same frames from the mount'),
  'results-two': fromMount('results-two', 'two', 'The results of a ★★ win (/dev/results): two stars land, the third goal is missed'),
  'results-hero-tap': heroTapShot('results-hero-tap', 'perfect', 64, 'Post-settle interactive tap on the Victory Spotlight Hero Medallion: Disney anticipation hop + golden halo burst + vocal cheer'),
  'results-clutch-5star': fromMount('results-clutch-5star', 'clutch5', 'Battle 2-3 Clutch Victory (1/3 Hearts critical Sly Fox) finishing 3->5 cumulative mastery stars: star row height/count & bone-attached battle-wear', { frames: 150 }),
  'results-clutch-hero-tap': heroTapShot('results-clutch-hero-tap', 'clutch5', 72, 'Post-settle tap on injured (1/3 Hearts) Sly Fox medallion during Victory celebration emote: bandages & sweat stay glued to head/torso bones'),
  'unlock-open': {
    id: 'unlock-open', about: 'A first ★★★ on 2-1: player taps See Rewards at the bottom of Results and UnlockReveal opens cleanly',
    path: resultsPath('fighter'), ready: (p, h) => h.until('results-claim-rewards'),
    prepare: (p, h) => h.advance(1600), trigger: (p, h) => h.tap('results-claim-rewards'), frames: 100,
  },
  'unlock-reveal': {
    id: 'unlock-reveal', about: 'The tap on Reveal: the silhouette becomes the reward (first ★★★ on 2-1)',
    path: resultsPath('fighter'), ready: (p, h) => h.until('results-claim-rewards'),
    prepare: async (p, h) => { await openRewards(h); await h.until('unlock-reveal'); await h.advance(600); },
    trigger: (p, h) => h.tap('unlock-reveal'), frames: 100,
  },
  'unlock-advance': {
    id: 'unlock-advance', about: 'The next unlock in a row: first reward revealed, tap the primary button, the next reward comes up (2-1)',
    path: resultsPath('fighter'), ready: (p, h) => h.until('results-claim-rewards'),
    prepare: async (p, h) => {
      await openRewards(h);
      await h.until('unlock-reveal'); await h.advance(700); await h.tap('unlock-reveal');
      await h.until('unlock-primary'); await h.advance(1200);
    },
    trigger: (p, h) => h.tap('unlock-primary'), frames: 90,
  },
  'unlock-return': {
    id: 'unlock-return', about: 'The last reveal closes and transitions straight onto the Adventure Map (first ★★★ on 2-5)',
    path: resultsPath('first'), ready: (p, h) => h.until('results-claim-rewards'),
    prepare: async (p, h) => { await toLastReveal(p, h); await h.advance(1200); },
    trigger: async (p, h) => h.tap((await h.present('unlock-later')) ? 'unlock-later' : 'unlock-primary'), frames: 150,
  },
  'unlock-slot-expand': {
    id: 'unlock-slot-expand', about: 'World 1 Boss (1-10) 3->4 Weapon Slot UnlockReveal expansion strip beat (/dev/results?level=1-10&stars=1&save=before)',
    path: '/dev/results?level=1-10&stars=1&save=before&seed=10', ready: (p, h) => h.until('results-claim-rewards'),
    prepare: async (p, h) => {
      await openRewards(h);
      for (let g = 0; g < 12; g++) {
        await h.until(async () => (await h.present('unlock-reveal')) || (await h.present('unlock-primary')));
        await h.advance(550);
        const isSlot = await p.evaluate(() => /weapon slot/i.test(document.querySelector('[data-testid="unlock-modal"]')?.innerText ?? ''));
        if (isSlot && (await h.present('unlock-reveal'))) return;
        await h.tap((await h.present('unlock-reveal')) ? 'unlock-reveal' : 'unlock-primary');
      }
    },
    trigger: (p, h) => h.tap('unlock-reveal'), frames: 100,
  },
  'results-story': {
    id: 'results-story', about: 'The 3-second Brotato cumulative weapon & passive damage story crescendo on a geared 2-4 win (/dev/results?case=geared)',
    path: resultsPath('geared'), ready: (p, h) => h.until('battle-damage-story'),
    prepare: async (p, h) => { await h.advance(6400); await h.reveal('battle-damage-story'); await h.advance(300); },
    trigger: async (p, h) => { if (await h.present('battle-damage-story-replay-btn')) await h.tap('battle-damage-story-replay-btn'); },
    frames: 195,
  },
};
