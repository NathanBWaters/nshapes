/** Stage dioramas, bespoke weapon flourishes, ParryIntentBar, GearBelt, TraitChecks, and Hint HUD shots. */
import { findCards, openTrainingLab, padRect, pickTwoCards, slotOf, waitDirectFight } from '../shot-kit.mjs';

const biomeStageShot = (id, levelId, save, about) => {
  let third = null;
  return {
    id, about, path: `/dev/adventure?save=${save}&level=${levelId}&seed=42&intro=false`,
    ready: (p, h) => h.until('run-stage'),
    prepare: async (p, h) => {
      await waitDirectFight(h, 420);
      const cards = await findCards(p, true);
      if (cards) third = await pickTwoCards(h, cards, 180);
    },
    trigger: (p, h) => (third ? h.tap(third) : undefined),
    clip: p => padRect(p, '[data-testid="run-stage"]', 4),
    frames: 56, mute: ['ALL-AT-ONCE'],
  };
};

const weaponBurstShot = (id, weaponName, about) => {
  const sel = `[aria-label^="${weaponName} ("]`;
  return {
    id, about, path: '/dev/fighters', ready: (p, h) => h.until('studio-tab-weapons'),
    prepare: async (p, h) => { await h.go('studio-tab-weapons'); await h.until(sel); await h.reveal(sel); await h.advance(360); },
    trigger: p => p.evaluate(s => { const el = document.querySelector(s); (el?.closest('[data-testid="weapon-avatar-pressable"]') ?? el)?.click(); }, sel),
    clip: p => padRect(p, sel, 26),
    frames: 48, ambient: 0,
  };
};

const hintShot = (id, about, clip, frames) => ({
  id, about, path: '/dev/adventure?save=before:2-4&level=2-4&seed=42&intro=false',
  ready: (p, h) => h.until('run-hint'),
  prepare: async (p, h) => { await h.until(async () => !(await h.present('run-opening'))); await h.advance(420); },
  trigger: (p, h) => h.tap('run-hint'),
  clip, frames, ambient: 0,
});

const STAGE_ROWS = [
  ['stage-backdrop-meadow', '1-5', 'before:1-5', 'Sunny Meadow battle stage diorama behind fighter, foe & landing Set damage (1-5)'],
  ['stage-backdrop-woods', '2-4', 'maxed', 'Whispering Woods battle stage diorama behind fighter, foe & landing Set damage (2-4)'],
  ['stage-backdrop-canyon', '3-1', 'maxed', 'Ember Canyon battle stage diorama behind fighter, foe & landing Set damage (3-1)'],
  ['stage-backdrop-peaks', '4-1', 'maxed', 'Frozen Peaks battle stage diorama behind fighter, foe & landing Set damage (4-1)'],
  ['stage-backdrop-summit', '5-1', 'maxed', 'Starfall Summit battle stage diorama behind Kraken boss, fighter & damage (5-1)'],
];

const WEAPON_ROWS = [
  ['weapon-burst-explosive', 'Blast Powder', 'Explosive weapon flourish & bespoke spark burst (Blast Powder)'],
  ['weapon-burst-chrono', 'Chrono Shard', 'Chrono weapon flourish & bespoke clock-tick burst (Chrono Shard)'],
  ['weapon-burst-vitality', 'Life Vessel', 'Vitality weapon flourish & bespoke heal-leaf burst (Life Vessel)'],
  ['weapon-burst-laser', 'Prismatic Ray', 'Laser weapon flourish & bespoke glint sweep burst (Prismatic Ray)'],
  ['weapon-burst-tome', "Scholar's Tome", "Tome weapon flourish & bespoke rune-halo burst (Scholar's Tome)"],
  ['weapon-burst-coin', "Fortune's Favor", "Coin weapon flourish & bespoke sovereign-shine burst (Fortune's Favor)"],
  ['weapon-burst-connector', 'Link Stone', 'Connector weapon flourish & bespoke tether-arc burst (Link Stone)'],
  ['weapon-burst-arcane', 'Oracle Eye', 'Arcane weapon flourish & bespoke arcane-star burst (Oracle Eye)'],
];

let parryThird = null, traitSecond = null, traitThird = null;

export default {
  ...Object.fromEntries(STAGE_ROWS.map(([id, lvl, save, about]) => [id, biomeStageShot(id, lvl, save, about)])),
  ...Object.fromEntries(WEAPON_ROWS.map(([id, name, about]) => [id, weaponBurstShot(id, name, about)])),
  'parry-state-shift': {
    id: 'parry-state-shift', about: 'Bottom Counter Bar slide-in -> golden Perfect Counter window -> shatter explosion + collapse (Training Lab)',
    path: '/dev/adventure?save=maxed&seed=42&intro=false', ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => {
      await openTrainingLab(h);
      await h.go('training-lab-parry');
      await h.until('run-parry-bar');
      for (let i = 0; i < 64 && (await p.evaluate(() => window.__trioevoRun?.parry?.msLeft ?? 99999)) > 3720; i++) await h.advance(250);
      const cards = await findCards(p, true);
      if (!cards) throw new Error('No Set available in parry-state-shift');
      parryThird = await pickTwoCards(h, cards, 160);
    },
    trigger: () => {}, actions: [{ at: 26, do: (p, h) => (parryThird ? h.tap(parryThird) : undefined) }],
    clip: p => padRect(p, '[data-testid="parry-tray"]', [16, 92, 16, 14]),
    frames: 76, settleMs: 0, preroll: 2, ambient: 0, mute: ['ALL-AT-ONCE'],
  },
  'belt-evo-countdown': {
    id: 'belt-evo-countdown', about: 'GearBelt golden evolved weapon slot 60fps Reanimated drain bar across 768ms (Training Lab)',
    path: '/dev/adventure?save=maxed&weapons=blast-powder,flint-spark,mending-charm&intro=false', ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => {
      await openTrainingLab(h);
      await h.go('training-lab-trigger-evo');
      await h.advance(350);
      if (await h.present('evolution-cutin')) { await h.advance(350); await p.mouse.click(195, 300); await h.advance(300); }
      await h.until('belt-evo-active-blast-powder');
      await h.advance(2400);
    },
    trigger: () => {}, clip: p => padRect(p, '[data-testid="gear-belt"]', 8),
    frames: 48, settleMs: 0, preroll: 1, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'belt-evo-anticipation': {
    id: 'belt-evo-anticipation', about: 'GearBelt Almost-Ready anticipation pip pop (SCALE.pop) + opacity-only amber rim pulse (Training Lab)',
    path: '/dev/adventure?save=maxed&weapons=blast-powder,flint-spark,mending-charm&intro=false', ready: (p, h) => h.until('map-play-next'),
    prepare: async (p, h) => { await openTrainingLab(h); await h.until('training-lab-step-evo'); await h.go('training-lab-step-evo'); await h.advance(350); },
    trigger: (p, h) => h.tap('training-lab-step-evo'),
    clip: p => padRect(p, '[data-testid="gear-belt"]', 8),
    frames: 60, ambient: 0, mute: ['DEAD-STRETCH'],
  },
  'trait-checks-reveal': {
    id: 'trait-checks-reveal', about: 'TraitChecks staggered cell reveal on 1-1: rule -> hint cells -> pass cells',
    path: '/dev/adventure?save=fresh&level=1-1&seed=42&intro=false', ready: (p, h) => h.until('run-trait-checks'),
    prepare: async (p, h) => {
      await h.until(async () => !(await h.present('run-opening')));
      await h.advance(360);
      const cards = await findCards(p, true);
      if (!cards) throw new Error('No Set available on 1-1 for trait-checks-reveal');
      await h.tap(slotOf(cards[0]));
      await h.advance(200);
      [traitSecond, traitThird] = [slotOf(cards[1]), slotOf(cards[2])];
    },
    trigger: (p, h) => h.tap(traitSecond), actions: [{ at: 26, do: (p, h) => h.tap(traitThird) }],
    clip: p => padRect(p, '[data-testid="run-trait-checks"]', 8), frames: 60, ambient: 0,
  },
  'card-hint-hop': hintShot('card-hint-hop', 'CardMotion hint-hop anticipation crouch + EASE.enter/impact bounce on 2-4', 'game-board', 56),
  'hint-cooldown': hintShot('hint-cooldown', 'Hint button 8s cooldown lock: bright yellow ready -> darkened stone + top-right countdown badge (2-4)', p => padRect(p, '[data-testid="run-hint"]', [110, 22, 16, 22]), 36),
};
