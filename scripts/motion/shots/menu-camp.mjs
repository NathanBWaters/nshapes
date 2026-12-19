/** MainMenu, AdventureMap, Camp, BountyBoard, StoryEnding, and UI chrome motion shots. */
import { holdCenterDown, mapPath, openCampTab } from '../shot-kit.mjs';

const ARMORY_IGNORE = ['filters', 'search', 'shelf', 'guide', 'sorted', 'empty'].map(s => `camp-armory-${s}`);

const clickFirstUnequippedArmory = async (page, skipIds) => {
  const skip = new Set(skipIds);
  const tiles = page.locator('[data-testid^="camp-armory-"]');
  for (let i = 0, n = await tiles.count(); i < n; i++) {
    const tile = tiles.nth(i);
    const id = await tile.getAttribute('data-testid');
    if (id && !skip.has(id) && !ARMORY_IGNORE.some(p => id.startsWith(p))) { await tile.click(); return; }
  }
};

export default {
  'menu-open': {
    id: 'menu-open', about: 'MainMenu arrives on mount: title, mascot matchup card, and secondary shelf entrance',
    path: '/', ready: async () => {}, trigger: async () => {}, preroll: 1, settleMs: 0, frames: 45,
  },
  'menu-to-adventure': {
    id: 'menu-to-adventure', about: 'MainMenu Hero CTA pressed → directional ScreenTransition exit into Adventure (no hard cut)',
    path: '/', ready: (p, h) => h.until('menu-adventure'), prepare: (p, h) => h.advance(600), trigger: (p, h) => h.tap('menu-adventure'), frames: 45,
  },
  'menu-mascot-tap': {
    id: 'menu-mascot-tap', about: 'Tapping the MainMenu mascot gives a tactile non-nested pop, golden ring burst & companion swap/cheer',
    path: '/', ready: (p, h) => h.until('main-menu-mascot'), prepare: (p, h) => h.advance(600), clip: 'menu-hero-stage', ambient: 0, frames: 40,
    trigger: async (p, h) => h.tap((await h.present('main-menu-mascot-tap')) ? 'main-menu-mascot-tap' : 'main-menu-mascot'),
  },
  'menu-foe-breath': {
    id: 'menu-foe-breath', about: 'MainMenu Frontier Foe continuous lightweight GPU breathing loop (unfrozen, incommensurate with mascot)',
    path: '/', ready: (p, h) => h.until('menu-frontier-foe'), prepare: (p, h) => h.advance(700), trigger: async () => {},
    clip: 'menu-frontier-foe', preroll: 2, settleMs: 0, ambient: 0, frames: 90,
  },
  'map-open': {
    id: 'map-open', about: 'Returning from Camp back to AdventureMap on 2-3 (checks clean scroll positioning with no 120ms jump)',
    path: mapPath('before:2-3'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: async (p, h) => { await h.advance(500); await h.go('map-dock-camp'); await h.until('[aria-label="Back to map"]'); await h.advance(500); },
    trigger: (p, h) => h.tap('[aria-label="Back to map"]'), frames: 45,
  },
  'map-bob-stagger': {
    id: 'map-bob-stagger', about: 'AdventureMap frontier node & fighter marker bob phase-staggered (never lockstep)',
    path: mapPath('before:2-3'), ready: (p, h) => h.until('map-node-2-3'), prepare: (p, h) => h.advance(600),
    trigger: async () => {}, preroll: 2, settleMs: 0, ambient: 0, frames: 72,
  },
  'map-focus-select': {
    id: 'map-focus-select', about: 'Zoomed tilt-shift AdventureMap (before:1-4): tapping unselected Stage 3 focuses camera, hops fighter over, expands stage & enlarges opponent',
    path: mapPath('before:1-4'), ready: (p, h) => h.until('map-node-1-4'), prepare: (p, h) => h.advance(500),
    trigger: (p, h) => h.tap('map-node-1-3'), frames: 48,
  },
  'map-ufo-transit': {
    id: 'map-ufo-transit', about: 'Tapping the Boarding UFO Saucer between Earth (Crash-Site Woods) and S.S. Galaxy Noggin launches the fighter aboard the saucer into World 3',
    path: mapPath('before:3-2', '&revealed=true'), ready: (p, h) => h.until('map-transit-woods-to-canyon'),
    prepare: async (p, h) => { await p.getByTestId('map-transit-woods-to-canyon').scrollIntoViewIfNeeded(); await h.advance(450); },
    trigger: (p, h) => h.tap('map-transit-woods-to-canyon'), frames: 80,
  },
  'camp-open': {
    id: 'camp-open', about: 'Camp hub opens and drills into Workshop section with smooth menu ↔ section transition & card stagger',
    path: mapPath('maxed'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: (p, h) => openCampTab(h, null, 'camp-tab-workshop'),
    trigger: (p, h) => h.tap('camp-tab-workshop'), frames: 45,
  },
  'camp-equip-pop': {
    id: 'camp-equip-pop', about: 'Equipping an Armory weapon pops the newly filled belt slot cleanly with golden burst ring',
    path: mapPath('before:2-5', '&weapons=clarity-lens'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: (p, h) => openCampTab(h, 'camp-tab-armory', 'camp-charm-slots'),
    clip: 'camp-charm-slots', ambient: 0, frames: 36,
    trigger: p => clickFirstUnequippedArmory(p, ['camp-armory-clarity-lens']),
  },
  'camp-slots-full': {
    id: 'camp-slots-full', about: 'Tapping a 5th weapon when all 4 World-2 belt slots are full triggers horizontal geometric refusal shake',
    path: mapPath('before:2-5', '&weapons=clarity-lens,blast-powder,echo-stone,flint-spark'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: (p, h) => openCampTab(h, 'camp-tab-armory', 'camp-charm-slots'),
    clip: 'camp-belt-zone', ambient: 0, frames: 36,
    trigger: p => clickFirstUnequippedArmory(p, ['camp-armory-clarity-lens', 'camp-armory-blast-powder', 'camp-armory-echo-stone', 'camp-armory-flint-spark']),
  },
  'armory-evo-picker': {
    id: 'armory-evo-picker', about: '1-tap switching across the 3 timed evolutions inside WeaponExplainer in Camp Armory (SPRING.snappy pop + Synergy chips)',
    path: mapPath('maxed'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: async (p, h) => {
      await openCampTab(h, 'camp-tab-armory', 'camp-armory-blast-powder', 0);
      await h.go('camp-armory-blast-powder');
      await h.until('weapon-explainer-evo-selector-blast-powder');
      await h.reveal('[data-testid="evo-option-blast-powder:napalm-payload"]');
      await h.advance(450);
    },
    clip: 'camp-armory-guide', ambient: 0, frames: 36,
    trigger: (p, h) => h.tap('[data-testid="evo-option-blast-powder:napalm-payload"]'),
  },
  'bounty-board-200': {
    id: 'bounty-board-200', about: '200 weapon-linked BountyBoard filter switching (Open -> Evos -> By Weapon) with virtualized FlatList responsiveness',
    path: mapPath('before:2-5'), ready: (p, h) => h.until('map-dock-camp'),
    prepare: (p, h) => openCampTab(h, 'camp-tab-bounties', 'bounty-list'),
    ambient: 0, trigger: (p, h) => h.tap('bounty-filter-evos'),
    actions: [{ at: 24, do: (p, h) => h.tap('bounty-filter-by_weapon') }], frames: 52,
  },
  'story-ending-alive': {
    id: 'story-ending-alive', about: 'Campaign Ending Beat 2 Reunion: painted meadow plate + staggered living crew breathing alive',
    path: '/dev/results?level=5-5&stars=3&save=geared', ready: (p, h) => h.until('results-watch-ending'),
    prepare: async (p, h) => {
      await h.advance(1600);
      if (await h.present('unlock-claim-all')) { await h.tap('unlock-claim-all'); await h.advance(400); }
      await p.locator('[data-testid="results-watch-ending"]').first().evaluate(el => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
      await h.advance(120);
      await h.tap('results-watch-ending');
      await h.until('ending-next');
      await h.advance(700);
    },
    trigger: (p, h) => h.tap('ending-next'), frames: 68,
  },
  'btn-tactile-press': {
    id: 'btn-tactile-press', about: 'Holding and releasing a tactile tabletop button on MainMenu (60 ms push-down + snappy spring rebound)',
    path: '/', ready: (p, h) => h.until('menu-options'),
    prepare: async (p, h) => { await h.advance(600); },
    clip: 'menu-options', ambient: 0, frames: 28,
    trigger: p => holdCenterDown(p, 'menu-options'),
    actions: [{ at: 6, do: async p => { await p.mouse.move(2, 2); await p.mouse.up(); } }],
  },
  'settings-sheet-toggle': {
    id: 'settings-sheet-toggle', about: 'Opening SettingsSheet from MainMenu, letting it settle, and closing it cleanly (verifies full enter AND exit choreography)',
    path: '/', ready: (p, h) => h.until('menu-options'), prepare: (p, h) => h.advance(600),
    trigger: (p, h) => h.tap('menu-options'), actions: [{ at: 32, do: (p, h) => h.tap('options-close') }], frames: 64,
  },
  'leaderboard-toggle': {
    id: 'leaderboard-toggle', about: 'Opening LeaderboardModal from MainMenu top utility button and closing it cleanly (enter stagger + exit choreography)',
    path: '/', ready: (p, h) => h.until('menu-leaderboard-top'), prepare: (p, h) => h.advance(600),
    trigger: (p, h) => h.tap('menu-leaderboard-top'), actions: [{ at: 32, do: (p, h) => h.tap('leaderboard-close') }], frames: 64,
  },
  'keybinding-sheet-toggle': {
    id: 'keybinding-sheet-toggle', about: 'Opening KeybindingSheet from Settings, activating listening banner on a card slot, and closing cleanly',
    path: '/', ready: (p, h) => h.until('menu-options'),
    prepare: async (p, h) => {
      await h.advance(600);
      await h.go('menu-options');
      await h.until('options-keyboard-controls');
      await h.reveal('options-keyboard-controls');
      await h.advance(400);
    },
    trigger: (p, h) => h.tap('options-keyboard-controls'),
    actions: [
      { at: 20, do: (p, h) => h.tap('keybinding-diagram-card_0') },
      { at: 38, do: (p, h) => h.tap('keybinding-done') },
    ],
    frames: 68,
  },
};
