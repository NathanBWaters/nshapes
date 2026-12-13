/** Enemy & boss motion shots, species-class acting, and Wave 1 sprite-atlas continuity gates. */
import { clickTestId, findCards, padRect, pickTwoCards, scrollToId, waitDirectFight } from '../shot-kit.mjs';

const pressReact = (page, r) => clickTestId(page, `studio-enemy-react-${r}`);
const pressMood = (page, m) => clickTestId(page, `studio-mood-${m}`);

const findEnemyCardTestId = async (page, enemyName) => {
  const id = await page.evaluate(name => {
    for (const card of document.querySelectorAll('[data-testid^="studio-enemy-card-"]')) {
      if ((card.textContent || '').includes(name)) return card.getAttribute('data-testid');
    }
    return null;
  }, enemyName);
  if (!id) throw new Error(`Could not find studio enemy card for "${enemyName}" on current group`);
  return id;
};

const enemyStudioShot = (
  id, about,
  { group = 1, enemyName, mood = 'menacing', hp = 0, reaction = null, frames = 72, advanceBeforeMs = 1200, settleMs = 320, loop, facing = 'left', actions, ambient, mute, silhouette = false, spriteGate } = {},
) => {
  let cardId = 'studio-enemy-card-0';
  return {
    id, about, path: '/dev/fighters',
    ready: (page, h) => h.until('studio-tab-enemies'),
    prepare: async (page, h) => {
      await h.go('studio-tab-enemies');
      if (group > 1) {
        await page.getByText(`Group ${group}`, { exact: true }).first().click();
        await h.advance(32);
      }
      if (facing === 'front') await h.go('studio-facing-toggle');
      if (silhouette) await h.go('studio-silhouette-toggle');
      if (mood !== 'menacing') await h.go(`studio-mood-${mood}`);
      if (hp !== 0) await h.go(`studio-hp-${hp}`);
      cardId = enemyName ? await findEnemyCardTestId(page, enemyName) : 'studio-enemy-card-0';
      await scrollToId(page, cardId);
      if (advanceBeforeMs > 0) await h.advance(advanceBeforeMs);
    },
    settleMs,
    trigger: page => (reaction ? pressReact(page, reaction) : Promise.resolve()),
    clip: () => cardId,
    frames,
    ...(loop ? { loop } : {}),
    ...(actions ? { actions } : {}),
    ...(ambient !== undefined ? { ambient } : {}),
    ...(mute ? { mute } : {}),
    ...(spriteGate !== undefined ? { spriteGate } : {}),
  };
};

const fightEnemyHitRecoilShot = (id, level, about, extra = {}) => {
  let third = null;
  return {
    id, about,
    path: `/dev/adventure?save=maxed&level=${level}&weapons=&fighter=Orange%20Tabby&seed=4242&intro=false`,
    ready: (page, h) => h.until('run-foe-hp'),
    prepare: async (page, h) => {
      await waitDirectFight(h, 2800);
      const cards = await findCards(page, true);
      if (!cards) throw new Error(`No Set available for ${id} (${level}) hit-recoil shot`);
      third = await pickTwoCards(h, cards, 220);
    },
    trigger: (page, h) => h.tap(third),
    clip: page => padRect(page, '[data-testid="adventure-run-enemy"]', [40, 24, 24, 20]),
    frames: 84,
    ambient: 0,
    mute: ['ALL-AT-ONCE'],
    spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [1, 2, 3, 4, 5, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26], stabilizeStageShake: true },
    ...extra,
  };
};

const STUDIO_ROWS = [
  ['foe-cornered-seam', 'Cornered foe tremor + sweat-drop continuous loop (verifies integer-harmonic zero wrap seam)', { group: 1, enemyName: 'Junk Rat', mood: 'cornered', hp: 3, frames: 84, loop: { frames: 66 }, advanceBeforeMs: 960 }],
  ['foe-rage-spin', '5x poke rage_spin reaction (verifies smooth spring settle instead of 0ms -360 -> 0 snap)', { group: 1, enemyName: 'Junk Rat', reaction: 'rage_spin', frames: 78 }],
  ['foe-winged-flap', 'Winged foe (Swift Bee) continuous brisk rhythmic wingbeats & aerial poise', { group: 3, enemyName: 'Swift Bee', reaction: 'attack' }],
  ['foe-pincer-snap', 'Pincer foe (Wet Crab) snapping pincer strike choreography', { group: 4, enemyName: 'Wet Crab', reaction: 'attack' }],
  ['foe-blink-3step', 'Idle foe 3-step eyelid blink window (open -> half-lid droop -> shut -> half-lid -> open)', { group: 1, enemyName: 'Junk Rat', mood: 'idle', advanceBeforeMs: 3520, frames: 36 }],
  ['boss-dragon-34', 'Tier-4 Boss Ancient Dragon in 3/4 left storybook craft performing heavy boss attack telegraph & slam', { group: 5, enemyName: 'Ancient Dragon', reaction: 'attack', frames: 84 }],
  ['boss-hydra-snap', 'Tier-4 Boss The Hydra in 3/4 left storybook craft with out-of-phase multi-head strike snap', { group: 5, enemyName: 'The Hydra', reaction: 'attack', frames: 84 }],
  ['boss-kraken-stomp', "Tier-4 Boss Kraken's Grasp heavy stomp entrance & mass-scaled boss inertia", { group: 5, enemyName: "Kraken's Grasp", reaction: 'entrance', frames: 84 }],
  ['boss-reaper-34', 'Tier-4 Boss The Reaper 3/4 left scythe slash attack & spectral float', { group: 5, enemyName: 'The Reaper', reaction: 'attack', frames: 84 }],
  ['boss-worldeater-34', 'Tier-4 Boss World Eater 3/4 left cosmic void-beast pain inertia recoil', { group: 5, enemyName: 'World Eater', reaction: 'pain', frames: 78 }],
  ['boss-chapter-ironshell', 'Chapter Boss Iron Shell 3/4 left fortress tortoise attack & heavy stomp', { group: 4, enemyName: 'Iron Shell', reaction: 'attack', frames: 78 }],
  ['boss-chapter-hyena', 'Chapter Boss Hyena Boss 3/4 left prowling bandana leader taunt & lunge', { group: 2, enemyName: 'Hyena Boss', reaction: 'attack', frames: 78 }],
  ['boss-chapter-mammoth', 'Chapter Boss Dusty Mammoth 3/4 left sweeping ivory tusks stomp', { group: 2, enemyName: 'Dusty Mammoth', reaction: 'entrance', frames: 78 }],
  ['boss-chapter-sentinel', 'Chapter Boss Stone Sentinel 3/4 left glowing rune golem heavy punch', { group: 5, enemyName: 'Stone Sentinel', reaction: 'attack', frames: 78 }],
  ['enemy-sprite-idle-loop', 'Ancient Dragon Wave 1 32-frame 16fps seamless video-loop idle (2000ms cycle + wrap) in /dev/fighters Enemies tab', { group: 5, enemyName: 'Ancient Dragon', mood: 'idle', frames: 68, advanceBeforeMs: 400, ambient: 0, mute: ['DEAD-STRETCH'], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [] } }],
  ['enemy-tx-boss-attack', 'Iron Shell full boss attack in /dev/fighters: windup coil (f0..f11) -> 192ms strikeStartMs Sakurai snap -> recovery -> living idle', { group: 4, enemyName: 'Iron Shell', reaction: 'attack', frames: 84, advanceBeforeMs: 600, ambient: 0, mute: ['DEAD-STRETCH'], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [11, 12, 13, 14, 15, 16, 17] } }],
  ['enemy-tx-sleepy-wake', 'Dozy Bunny sleepy curl & wake in /dev/fighters: living idle -> sleepy Phase A+B curl (f8) -> wake back to living idle (f36) with zero teleport', { group: 1, enemyName: 'Dozy Bunny', frames: 64, advanceBeforeMs: 600, ambient: 0, actions: [{ at: 8, do: p => pressMood(p, 'sleepy') }, { at: 36, do: p => pressMood(p, 'menacing') }], mute: ['DEAD-STRETCH'], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [] } }],
  ['enemy-tx-taunt-mood', 'Hyena Boss ambient mood tempo continuity (idle -> menacing f8 -> enraged f16 -> idle f26) + taunt (f34) in /dev/fighters', { group: 2, enemyName: 'Hyena Boss', mood: 'idle', frames: 72, advanceBeforeMs: 600, ambient: 0, actions: [{ at: 8, do: p => pressMood(p, 'menacing') }, { at: 16, do: p => pressMood(p, 'enraged') }, { at: 26, do: p => pressMood(p, 'idle') }, { at: 34, do: p => pressReact(p, 'taunt') }], mute: ['DEAD-STRETCH'], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [] } }],
];

export default {
  ...Object.fromEntries(STUDIO_ROWS.map(([id, about, cfg]) => [id, enemyStudioShot(id, about, cfg)])),
  'enemy-tx-hit-recoil': fightEnemyHitRecoilShot('enemy-tx-hit-recoil', '1-3', 'Clover Frog real 1-3 battle Set hit: thrown cards impact -> 0ms pain snap + hitstop -> smooth recovery -> living idle'),
};
