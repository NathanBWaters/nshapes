/**
 * Lane 4 motion shots: MainMenu, AdventureMap, Camp, SkillTree, StoryEnding,
 * FriendRescue, and shared screen/modal/button transitions.
 */
import { mapPath } from '../shot-kit.mjs';

export default {
  'menu-open': {
    id: 'menu-open',
    about: 'MainMenu arrives on mount: title, mascot matchup card, and secondary shelf entrance',
    path: '/',
    ready: async () => {},
    trigger: async () => {},
    preroll: 1,
    settleMs: 0,
    frames: 45,
  },
  'menu-to-adventure': {
    id: 'menu-to-adventure',
    about: 'MainMenu Hero CTA pressed → directional ScreenTransition exit into Adventure (no hard cut)',
    path: '/',
    ready: (page, h) => h.until('menu-adventure'),
    prepare: (page, h) => h.advance(600),
    trigger: (page, h) => h.tap('menu-adventure'),
    frames: 45,
  },
  'menu-mascot-tap': {
    id: 'menu-mascot-tap',
    about: 'Tapping the MainMenu mascot gives a tactile non-nested pop, golden ring burst & companion swap/cheer',
    path: '/',
    ready: (page, h) => h.until('main-menu-mascot'),
    prepare: (page, h) => h.advance(600),
    clip: 'menu-hero-stage',
    ambient: 0,
    trigger: async (page, h) => {
      if (await h.present('main-menu-mascot-tap')) {
        await h.tap('main-menu-mascot-tap');
      } else {
        await h.tap('main-menu-mascot');
      }
    },
    frames: 40,
  },
  'menu-foe-breath': {
    id: 'menu-foe-breath',
    about: 'MainMenu Frontier Foe continuous lightweight GPU breathing loop (unfrozen, incommensurate with mascot)',
    path: '/',
    ready: (page, h) => h.until('menu-frontier-foe'),
    prepare: (page, h) => h.advance(700),
    trigger: async () => {},
    clip: 'menu-frontier-foe',
    preroll: 2,
    settleMs: 0,
    ambient: 0,
    frames: 90,
  },
  'map-open': {
    id: 'map-open',
    about: 'Returning from Camp back to AdventureMap on 2-3 (checks clean scroll positioning with no 120ms jump)',
    path: mapPath('before:2-3'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(500);
      await h.go('map-dock-camp');
      await h.until('[aria-label="Back to map"]');
      await h.advance(500);
    },
    trigger: (page, h) => h.tap('[aria-label="Back to map"]'),
    frames: 45,
  },
  'map-bob-stagger': {
    id: 'map-bob-stagger',
    about: 'AdventureMap frontier node & fighter marker bob phase-staggered (never lockstep)',
    path: mapPath('before:2-3'),
    ready: (page, h) => h.until('map-node-2-3'),
    prepare: (page, h) => h.advance(600),
    trigger: async () => {},
    preroll: 2,
    settleMs: 0,
    ambient: 0,
    frames: 72,
  },
  'map-focus-select': {
    id: 'map-focus-select',
    about: 'Zoomed tilt-shift AdventureMap (before:1-4): tapping unselected Stage 3 focuses camera, hops fighter over, expands stage & enlarges opponent',
    path: mapPath('before:1-4'),
    ready: (page, h) => h.until('map-node-1-4'),
    prepare: (page, h) => h.advance(500),
    trigger: (page, h) => h.tap('map-node-1-3'),
    frames: 48,
  },
  'map-world-healing': {
    id: 'map-world-healing',
    about: 'AdventureMap catch-up world-healing wave sweeping from 1-2 through 1-4 -> 1-5 (craters pop into Paper Mario origami blooms, golden road unrolls & gloom veil recedes)',
    path: mapPath('before:1-5', '&replayFrom=1-1&revealed=true'),
    ready: (page, h) => h.until('map-alien-gloom-curtain'),
    prepare: async () => {},
    trigger: async () => {},
    preroll: 2,
    settleMs: 0,
    ambient: 0,
    frames: 112,
  },
  'map-single-mission-heal': {
    id: 'map-single-mission-heal',
    about: 'Single-mission victory (X = 1-5): starts right on 1-5 (never X-1), heals 1-5 in place with desaturated-to-vibrant wave, 4 Paper Mario bloom pop-ups & unfurling golden road 1-5 -> 1-6, then hops ONCE forward to 1-6',
    path: mapPath('before:1-6', '&replayFrom=1-4&revealed=true'),
    ready: (page, h) => h.until('map-alien-gloom-curtain'),
    prepare: async () => {},
    trigger: async () => {},
    preroll: 2,
    settleMs: 0,
    ambient: 0,
    frames: 96,
  },
  'map-alien-cutesify-heal': {
    id: 'map-alien-cutesify-heal',
    about: 'Single-mission victory aboard S.S. Galaxy Noggin (X = 3-3): alien wreckage & cracks fold into pastel bows, smiling potted plants & washi bunting as pink-gold road unrolls 3-3 -> 3-4',
    path: mapPath('before:3-4', '&replayFrom=3-2&revealed=true'),
    ready: (page, h) => h.until('map-alien-gloom-curtain'),
    prepare: async () => {},
    trigger: async () => {},
    preroll: 2,
    settleMs: 0,
    ambient: 0,
    frames: 96,
  },
  'map-ufo-transit': {
    id: 'map-ufo-transit',
    about: 'Tapping the Boarding UFO Saucer between Earth (Crash-Site Woods) and S.S. Galaxy Noggin launches the fighter aboard the saucer into World 3',
    path: mapPath('before:3-2', '&revealed=true'),
    ready: (page, h) => h.until('map-transit-woods-to-canyon'),
    prepare: async (page, h) => {
      await page.getByTestId('map-transit-woods-to-canyon').scrollIntoViewIfNeeded();
      await h.advance(450);
    },
    trigger: (page, h) => h.tap('map-transit-woods-to-canyon'),
    frames: 80,
  },
  'camp-open': {
    id: 'camp-open',
    about: 'Camp hub opens and drills into Workshop section with smooth menu ↔ section transition & card stagger',
    path: mapPath('maxed'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.until('camp-tab-workshop');
      await h.advance(500);
    },
    trigger: (page, h) => h.tap('camp-tab-workshop'),
    frames: 45,
  },
  'camp-equip-pop': {
    id: 'camp-equip-pop',
    about: 'Equipping an Armory weapon pops the newly filled belt slot cleanly with golden burst ring',
    path: mapPath('before:2-5', '&weapons=clarity-lens'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.go('camp-tab-armory');
      await h.until('camp-charm-slots');
      await h.advance(500);
    },
    clip: 'camp-charm-slots',
    ambient: 0,
    trigger: async page => {
      // Tap the first unequipped Armory weapon tile
      const tiles = page.locator('[data-testid^="camp-armory-"]');
      const count = await tiles.count();
      for (let i = 0; i < count; i++) {
        const tile = tiles.nth(i);
        const testId = await tile.getAttribute('data-testid');
        if (
          testId &&
          !testId.startsWith('camp-armory-filters') &&
          !testId.startsWith('camp-armory-search') &&
          !testId.startsWith('camp-armory-shelf') &&
          !testId.startsWith('camp-armory-guide') &&
          !testId.startsWith('camp-armory-sorted') &&
          !testId.startsWith('camp-armory-empty') &&
          testId !== 'camp-armory-clarity-lens'
        ) {
          await tile.click();
          return;
        }
      }
    },
    frames: 36,
  },
  'camp-slots-full': {
    id: 'camp-slots-full',
    about: 'Tapping a 5th weapon when all 4 World-2 belt slots are full triggers horizontal geometric refusal shake',
    path: mapPath('before:2-5', '&weapons=clarity-lens,blast-powder,echo-stone,flint-spark'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.go('camp-tab-armory');
      await h.until('camp-charm-slots');
      await h.advance(500);
    },
    clip: 'camp-belt-zone',
    ambient: 0,
    trigger: async page => {
      const equipped = new Set([
        'camp-armory-clarity-lens',
        'camp-armory-blast-powder',
        'camp-armory-echo-stone',
        'camp-armory-flint-spark',
      ]);
      const tiles = page.locator('[data-testid^="camp-armory-"]');
      const count = await tiles.count();
      for (let i = 0; i < count; i++) {
        const tile = tiles.nth(i);
        const testId = await tile.getAttribute('data-testid');
        if (
          testId &&
          !equipped.has(testId) &&
          !testId.startsWith('camp-armory-filters') &&
          !testId.startsWith('camp-armory-search') &&
          !testId.startsWith('camp-armory-shelf') &&
          !testId.startsWith('camp-armory-guide') &&
          !testId.startsWith('camp-armory-sorted') &&
          !testId.startsWith('camp-armory-empty')
        ) {
          await tile.click();
          return;
        }
      }
    },
    frames: 36,
  },
  'armory-evo-picker': {
    id: 'armory-evo-picker',
    about: '1-tap switching across the 3 timed evolutions inside WeaponExplainer in Camp Armory (SPRING.snappy pop + Synergy chips)',
    path: mapPath('maxed'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.go('camp-tab-armory');
      await h.until('camp-armory-blast-powder');
      await h.go('camp-armory-blast-powder');
      await h.until('weapon-explainer-evo-selector-blast-powder');
      await h.reveal('[data-testid="evo-option-blast-powder:napalm-payload"]');
      await h.advance(450);
    },
    clip: 'camp-armory-guide',
    ambient: 0,
    trigger: (page, h) => h.tap('[data-testid="evo-option-blast-powder:napalm-payload"]'),
    frames: 36,
  },
  'bounty-board-200': {
    id: 'bounty-board-200',
    about: '200 weapon-linked BountyBoard filter switching (Open -> Evos -> By Weapon) with virtualized FlatList responsiveness',
    path: mapPath('before:2-5'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.go('camp-tab-bounties');
      await h.until('bounty-list');
      await h.advance(500);
    },
    ambient: 0,
    trigger: (page, h) => h.tap('bounty-filter-evos'),
    actions: [{ at: 24, do: (page, h) => h.tap('bounty-filter-by_weapon') }],
    frames: 52,
  },
  'story-ending-alive': {
    id: 'story-ending-alive',
    about: 'Campaign Ending Beat 2 Reunion: painted meadow plate + staggered living crew breathing alive',
    path: '/dev/results?level=5-5&stars=3&save=geared',
    ready: (page, h) => h.until('results-watch-ending'),
    prepare: async (page, h) => {
      await h.advance(1600);
      if (await h.present('unlock-claim-all')) {
        await h.tap('unlock-claim-all');
        await h.advance(400);
      }
      await page.locator('[data-testid="results-watch-ending"]').first().evaluate(el => {
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
      });
      await h.advance(120);
      await h.tap('results-watch-ending');
      await h.until('ending-next');
      await h.advance(700);
    },
    trigger: (page, h) => h.tap('ending-next'),
    frames: 68,
  },
  'btn-tactile-press': {
    id: 'btn-tactile-press',
    about: 'Holding and releasing a tactile tabletop Btn (6f push-down + snappy spring rebound)',
    path: mapPath('maxed'),
    ready: (page, h) => h.until('map-dock-camp'),
    prepare: async (page, h) => {
      await h.advance(400);
      await h.go('map-dock-camp');
      await h.until('camp-toggle-analytics');
      await h.reveal('camp-toggle-analytics');
      await h.advance(400);
    },
    clip: 'camp-toggle-analytics',
    ambient: 0,
    trigger: async page => {
      const box = await page.locator('[data-testid="camp-toggle-analytics"]').first().boundingBox();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
    },
    actions: [{ at: 6, do: page => page.mouse.up() }],
    frames: 26,
  },
  'settings-sheet-toggle': {
    id: 'settings-sheet-toggle',
    about: 'Opening SettingsSheet from MainMenu and closing it (verifies smooth enter AND exit choreography)',
    path: '/',
    ready: (page, h) => h.until('menu-options'),
    prepare: (page, h) => h.advance(600),
    trigger: (page, h) => h.tap('menu-options'),
    actions: [{ at: 20, do: (page, h) => h.tap('options-close') }],
    frames: 46,
  },
};
