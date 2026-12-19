/** Starfall Summit (Spire) screens, map climb, drafts, campfire, shop, modals, and run payoff. */
const MMKV_RUN_KEY = 'trioevo-storage\\spire_v1_run';

async function seedSavedSpireRun(page, h, patch, startQuery = 'start=true&seed=4242') {
  const base = h.base.replace(/\/$/, '');
  await page.goto(`${base}/dev/spire?${startQuery}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await h.until('spire-back-menu');
  await h.tap('spire-back-menu');
  await h.until('spire-resume-run');
  await page.evaluate(({ key, data }) => {
    const raw = window.localStorage.getItem(key);
    if (!raw) throw new Error('Expected saved SpireRun in localStorage under ' + key);
    window.localStorage.setItem(key, JSON.stringify({ ...JSON.parse(raw), ...data }));
  }, { key: MMKV_RUN_KEY, data: patch });
  await page.goto(`${base}/dev/spire`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await h.until('spire-resume-run');
}

const REWARD_DRAFT_PATCH = {
  phase: 'reward', floor: 3, coins: 140,
  reward: {
    nodeKind: 'elite', foeName: 'Wild Boar', coinsEarned: 85, parryBonusCoins: 20, dpm: 1480, biggestHit: 240,
    parries: 3, perfectParries: 1,
    weaponOptions: [{ weaponId: 'snowball', level: 2 }, { weaponId: 'war-drum', level: 2 }, { weaponId: 'prismatic-ray', level: 2 }],
    weaponClaimed: false, weaponRerolled: false, evolutionOptions: [], evolutionClaimed: true, isActBoss: false,
  },
};

const VICTORY_PATCH = {
  phase: 'reward', act: 1, floor: 7, endless: false, hearts: 5, maxHearts: 6, coins: 245,
  weapons: ['blast-powder', 'mending-charm', 'snowball', 'war-drum'],
  weaponLevels: { 'blast-powder': 4, 'mending-charm': 3, snowball: 3, 'war-drum': 2 },
  equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'mending-charm': 'mending-charm:heart-bloom' },
  stats: {
    floorsCleared: 7, skirmishesWon: 4, elitesWon: 2, bossesWon: 1, totalDamage: 18420, biggestHit: 640, peakDpm: 2450,
    totalSets: 96, parries: 14, perfectParries: 6, evolutionsForged: 2, forgedRecipeIds: ['blast-powder:cluster-charge'], coinsSpent: 320, eventsResolved: 2,
  },
  reward: {
    nodeKind: 'boss', foeName: 'Ancient Dragon', coinsEarned: 150, parryBonusCoins: 30, dpm: 2450, biggestHit: 640,
    parries: 5, perfectParries: 2, weaponOptions: [], weaponClaimed: true, weaponRerolled: false, evolutionOptions: [], evolutionClaimed: true, isActBoss: true,
  },
};

const simpleSpire = (id, about, path, readyId, triggerId, frames, extra = {}) => ({
  id, about, path,
  ready: (p, h) => h.until(readyId),
  prepare: async (p, h) => {
    if (extra.reveal) await h.reveal(extra.reveal);
    await h.advance(extra.advanceMs ?? 450);
  },
  trigger: triggerId ? (p, h) => h.tap(triggerId) : async () => {},
  frames,
  ...(extra.actions ? { actions: extra.actions } : {}),
  ...(extra.ambient !== undefined ? { ambient: extra.ambient } : {}),
});

export default {
  'spire-setup-select': simpleSpire('spire-setup-select', 'SpireSetup: selecting Panda then Corgi shows tactile card hop, living avatars, and smooth starter-kit crossfade', '/dev/spire', 'spire-fighter-Panda', 'spire-fighter-Panda', 60, {
    actions: [{ at: 26, do: (p, h) => h.tap('spire-fighter-Corgi') }],
  }),
  'spire-setup-asc': simpleSpire('spire-setup-asc', 'SpireSetup: stepping Ascension up to A1 gives snappy stepper compression and value pop', '/dev/spire', 'spire-asc-up', 'spire-asc-up', 36, { reveal: 'spire-asc-up' }),
  'spire-map-bob': simpleSpire('spire-map-bob', 'SpireMap ambient loop: reachable nodes bob out of phase while living boss/encounter avatars breathe (0 frame loops)', '/dev/spire?start=true&seed=4242', 'spire-map', null, 75, { ambient: 0 }),
  'spire-map-climb': simpleSpire('spire-map-climb', 'SpireMap → EncounterPreview: tapping a reachable entrance node answers with a press and vertical ascent transition', '/dev/spire?start=true&seed=4242', 'spire-node-a1-r0-c0', 'spire-node-a1-r0-c0', 56, { reveal: 'spire-node-a1-r0-c0' }),
  'spire-reward-draft': {
    id: 'spire-reward-draft', about: 'SpireRewardScreen: staged Results → Weapon Draft crossfade → staggered draft cards → weapon claim pulse',
    path: '/dev/spire', ready: (p, h) => h.until('spire-setup'),
    prepare: async (p, h) => {
      await seedSavedSpireRun(p, h, REWARD_DRAFT_PATCH);
      await h.tap('spire-resume-run');
      await h.until('spire-reward-next-stage');
      await h.advance(500);
    },
    trigger: (p, h) => h.tap('spire-reward-next-stage'),
    actions: [{ at: 32, do: (p, h) => h.tap('spire-draft-pick-0') }], frames: 76,
  },
  'spire-campfire-rest': simpleSpire('spire-campfire-rest', 'SpireCampfire: resting triggers champion heal/relief acting, header heart bump, and smooth options → outcome crossfade', '/dev/spire?room=campfire&seed=4242', 'spire-campfire-rest', 'spire-campfire-rest', 72, { advanceMs: 500 }),
  'spire-shop-buy': simpleSpire('spire-shop-buy', 'SpireShop: buying a weapon pops the row & updates header coins/belt, then buying an upgrade pops again', '/dev/spire?room=shop&seed=4242', 'spire-shop-weapon-0', 'spire-shop-weapon-0', 68, {
    advanceMs: 500, actions: [{ at: 28, do: (p, h) => h.tap('spire-shop-upgrade-0') }],
  }),
  'spire-treasure-reveal': {
    id: 'spire-treasure-reveal', about: 'SpireTreasure: chest anticipation dip → pop-open → staggered relic reveal, then claiming coins',
    path: '/dev/spire?room=treasure&seed=4242', ready: async () => {}, trigger: async () => {}, settleMs: 0, preroll: 1,
    actions: [{ at: 48, do: (p, h) => h.tap('spire-treasure-coins') }], frames: 84,
  },
  'spire-build-modal': simpleSpire('spire-build-modal', 'SpireBuildModal: tactile sheet enter with staggered content lag, then real exit choreography on Close', '/dev/spire?start=true&seed=4242', 'spire-open-build', 'spire-open-build', 64, {
    actions: [{ at: 32, do: (p, h) => h.tap('[aria-label="Close"]') }],
  }),
  'spire-end-victory': {
    id: 'spire-end-victory', about: 'SpireEndScreen: Summit Boss climax transition into SUMMIT CONQUERED! hero arc, cheering fighter, rating count-up & staggered stats',
    path: '/dev/spire', ready: (p, h) => h.until('spire-setup'),
    prepare: async (p, h) => {
      await seedSavedSpireRun(p, h, VICTORY_PATCH, 'start=true&act=1&seed=4242');
      await h.tap('spire-resume-run');
      await h.until('spire-reward-continue');
      await h.advance(500);
    },
    trigger: (p, h) => h.tap('spire-reward-continue'), frames: 64,
  },
  'spire-highlight-reel': {
    id: 'spire-highlight-reel', about: 'SummitHighlightReelModal (3P Co-Op): diagonal whip-wipe through equal-badass Hero Spotlights (6/4/3 Weapons) and All-Star Crew Finale',
    path: '/dev/summit?view=victory-coop-reel&seed=4242', ready: (p, h) => h.until('summit-highlight-reel-modal'),
    prepare: async (p, h) => { await h.until('summit-reel-next'); await h.advance(350); },
    trigger: (p, h) => h.tap('summit-reel-next'),
    actions: [{ at: 28, do: (p, h) => h.tap('summit-reel-next') }, { at: 58, do: (p, h) => h.tap('summit-reel-next') }, { at: 86, do: (p, h) => h.tap('summit-reel-jump-finale') }],
    frames: 120,
  },
  'spire-group-photo': {
    id: 'spire-group-photo', about: 'SummitGroupPhotoModal (3P Co-Op): pose switch, Polaroid backdrop crossfade, shutter aperture flash, and clean modal close exit',
    path: '/dev/summit?view=victory-coop-photo&seed=4242', ready: (p, h) => h.until('summit-group-photo-modal'),
    prepare: async (p, h) => { await h.until('summit-photo-snap'); await h.advance(400); },
    trigger: (p, h) => h.tap('summit-photo-pose-zoomies_spin'),
    actions: [
      { at: 22, do: (p, h) => h.tap('summit-photo-backdrop-polaroid_keepsake') },
      { at: 44, do: (p, h) => h.tap('summit-photo-snap') },
      { at: 68, do: (p, h) => h.tap('summit-photo-close') },
    ],
    frames: 94,
  },
  'spire-preview-tabs': {
    id: 'spire-preview-tabs', about: 'SpireEncounterPreview: tactile folder tab crossfade (Brief → Enemy → Belt) and smooth parry detail disclosure',
    path: '/dev/spire?start=true&seed=4242', ready: (p, h) => h.until('spire-node-a1-r0-c0'),
    prepare: async (p, h) => {
      await h.reveal('spire-node-a1-r0-c0');
      await h.tap('spire-node-a1-r0-c0');
      await h.until('spire-preview-tab-enemy');
      await h.advance(450);
    },
    trigger: (p, h) => h.tap('spire-preview-tab-enemy'),
    actions: [{ at: 26, do: (p, h) => h.tap('spire-preview-tab-gear') }],
    frames: 56,
  },
  'spire-swap-forge': {
    id: 'spire-swap-forge', about: 'SpireSwapForgePanel: Swap Forge reroll crossfade and forge celebration transition',
    path: '/dev/summit?room=swap_forge&seed=4242', ready: (p, h) => h.until('spire-swap-forge'),
    prepare: async (p, h) => { await h.until('spire-swap-pick-0'); await h.advance(450); },
    trigger: (p, h) => h.tap('spire-swap-reroll'),
    actions: [{ at: 28, do: (p, h) => h.tap('spire-swap-pick-0') }],
    frames: 60,
  },
  'spire-blueprint-vault': {
    id: 'spire-blueprint-vault', about: 'SummitBlueprintVaultCard: saving a swapped Summit blueprint plays gold seal slam and smooth state swap',
    path: '/dev/summit?room=victory_blueprint&seed=4242', ready: (p, h) => h.until('spire-blueprint-vault'),
    prepare: async (p, h) => { await h.reveal('spire-blueprint-vault'); await h.advance(450); },
    trigger: (p, h) => h.tap('spire-blueprint-save-blast-powder'),
    frames: 48,
  },
};
