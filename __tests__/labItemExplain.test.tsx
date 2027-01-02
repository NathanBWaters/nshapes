/**
 * Nobody should have to guess what the game is talking about: every item has a page behind its "?" with a plain sentence
 * and a demo that the real engine plays, and three cards that were not a Set stop the game and say why.
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { getLabFighterPassive, LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import { advanceAfterLabFloorWin, createLabRunForFighter, generateLabShop, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { CARD_MARKS } from '@/components/cardMarks';
import { ALL_ITEM_HOWS, itemHow } from '@/lab/itemHow';
import { itemScene, sayAfter, sayBeat, sceneFrom, sceneLook, type SceneRecipe } from '@/lab/itemScene';
import scenes from '@/lab/itemScenes.json';
import { LabBullets, labExplainWordInfo, labWordInfo, labWordsInTexts, sanitizeSetWord } from '@/lab/LabBullets';
import { SPOTLIGHT_BY_ID } from '@/spotlight/catalog';
import { LabAutoBuyLedger, type AutoBuyLedgerEntry } from '@/lab/LabAutoBuyLedger';
import { LabBoardForgeModal } from '@/lab/LabBoardForgeModal';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabEvoModal } from '@/lab/LabEvoModal';
import { LabFightHud } from '@/lab/LabFightHud';
import { LabHeroCard } from '@/lab/LabHeroCard';
import { labItemInfo } from '@/lab/LabItemCard';
import { explainHero, explainSlot, hasDemoScene, sceneRefOf, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import { LabItemDemo } from '@/lab/LabItemDemo';
import { LabMissSheet } from '@/lab/LabMissSheet';
import { LabShopView } from '@/lab/LabShopView';
import { LabWinPrize } from '@/lab/LabWinRewards';
import { missOf, MissSheetStorage, waysToFix } from '@/lab/missSheet';
import { checkSet } from '@/lab/setCheck';
import type { AttributeName, Card } from '@/types';
import { allSets } from '@/utils/setMath';
import { storage } from '@/utils/storage';
import { makeStubAnchors } from './testUtils/audioFxTestHarness';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import { collectText, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());

beforeEach(() => { storage.clearAll(); });
afterEach(() => { jest.useRealTimers(); });

const RECIPES = scenes as unknown as Record<string, SceneRecipe>;
/** They work purely in the Shop, with Luck, between floors, or deck removal: nothing to show on one board. */
const WORDS_ONLY = [
  ...[
    'lucky-clover', 'coupon-clip', 'loaded-dice', 'piggy-bank', 'lucky-bunny', 'bone-dice', 'cursed-hook',
    'clean-floor', 'duplicator-mirror', 'black-market', 'master-anvil',
  ].map(id => `relic:${id}`),
  'craft:craft-remove-5',
];
const ALL_REFS = [
  ...LAB_WEAPONS.flatMap(w => [`weapon:${w.id}`, `weapon:${w.id}:A`, `weapon:${w.id}:B`]),
  ...LAB_RELICS.map(r => `relic:${r.id}`),
  ...LAB_SHOP_CRAFTS.map(c => `craft:${c.id}`),
  ...LAB_CRIMSON_DARES.map(d => `dare:${d.id}`),
  ...LAB_FIGHTER_PASSIVES.map(f => `hero:${f.fighter}`),
];

describe('the sentence behind the "?"', () => {
  it('has a dedicated entry for every weapon, both evolutions, relic, craft, dare, and hero', () => {
    const howMap = new Map(ALL_ITEM_HOWS);
    const missing = ALL_REFS.filter(ref => !howMap.has(ref));
    expect(missing).toEqual([]);
    for (const w of LAB_WEAPONS) {
      expect(itemHow('weapon', w.id, 'A')).not.toBe(itemHow('weapon', w.id));
      expect(itemHow('weapon', w.id, 'B')).not.toBe(itemHow('weapon', w.id));
    }
    for (const f of LAB_FIGHTER_PASSIVES) {
      expect(itemHow('hero', f.fighter)).toBeTruthy();
    }
  });

  it('belongs to an item or hero that exists', () => {
    const known = new Set(ALL_REFS);
    expect(ALL_ITEM_HOWS.map(([ref]) => ref).filter(ref => !known.has(ref))).toEqual([]);
  });

  it('is clear, newcomer-readable, free of "Set"/"Sets", and free of tuned percentages or jargon', () => {
    for (const [ref, how] of ALL_ITEM_HOWS) {
      const words = how.split(/\s+/).length;
      const longestSentence = Math.max(...how.split(/[.!?](?:\s|$)/).filter(Boolean).map(part => part.trim().split(/\s+/).length));
      expect([ref, words <= 65, longestSentence <= 28]).toEqual([ref, true, true]);
      // What is tuned stands on the card. The words we do not use for players stay out.
      expect([ref, how.match(/\bsets?\b|\d%|attribute|dimension|\bprocs?\b|trigger|scal(?:es|ing)|\bslot power\b/i)?.[0]]).toEqual([ref, undefined]);
      expect([ref, how.match(/\bCLIMB!|\b(?:Turned off|Eased)\s+(?:number|shape|color|shading)\b/)?.[0]]).toEqual([ref, undefined]);
    }
  });
});

describe('the demo', () => {
  it('is there for every item that does something on a board (npm run scenes:write finds new ones)', () => {
    expect(ALL_REFS.filter(ref => !RECIPES[ref]).sort()).toEqual([...WORDS_ONLY].sort());
    expect(Object.keys(RECIPES).filter(ref => !ALL_REFS.includes(ref))).toEqual([]);
  });

  it('still shows the item at work, played by the engine as it is today (if not: npm run scenes:write)', () => {
    const gone = Object.entries(RECIPES).filter(([ref, recipe]) => {
      const scene = sceneFrom(ref, recipe);
      // Board-state/craft/dare demos may have 1 match beat plus visible board/after-state change.
      return !scene || scene.pick.length !== 3 || scene.beats.length < 1;
    }).map(([ref]) => ref);
    expect(gone).toEqual([]);
  });

  it('says what happens in words, not in the shorthand of the engine', () => {
    const rawTraitRe = /\b(?:Turned off|Eased)\s+(?:number|shape|color|shading)\b/;
    for (const [ref, recipe] of Object.entries(RECIPES)) {
      const scene = sceneFrom(ref, recipe)!;
      const look = sceneLook(scene);
      for (const text of [look.first, look.picks]) {
        expect([ref, text, text.match(/\bsets?\b|→|undefined|NaN/i)?.[0]]).toEqual([ref, text, undefined]);
        expect([ref, text, text.match(/\bCLIMB!/)?.[0]]).toEqual([ref, text, undefined]);
        expect([ref, text, text.match(rawTraitRe)?.[0]]).toEqual([ref, text, undefined]);
        expect([ref, text, text.match(/\bprocs?\b/i)?.[0]]).toEqual([ref, text, undefined]);
      }
      for (const beat of scene.beats) {
        const says = sayBeat(beat);
        expect([ref, says, says.match(/REPLAY|CLIMB|HINT|CRIT|!!|→|undefined|NaN|\b1 (?:cards|Links|Marks|Twins|Shields)\b|^[a-z]/)?.[0]]).toEqual([ref, says, undefined]);
        expect([ref, says, says.match(/\bsets?\b|\bprocs?\b/i)?.[0]]).toEqual([ref, says, undefined]);
        expect([ref, says, says.match(rawTraitRe)?.[0]]).toEqual([ref, says, undefined]);
        expect([ref, says, says.length <= 90]).toEqual([ref, says, true]);
      }
      const after = sayAfter(scene);
      expect([ref, after, after.match(/\bsets?\b|\bprocs?\b|→|undefined|NaN/i)?.[0]]).toEqual([ref, after, undefined]);
      expect([ref, after, after.match(/\bCLIMB!/)?.[0]]).toEqual([ref, after, undefined]);
      expect([ref, after, after.match(rawTraitRe)?.[0]]).toEqual([ref, after, undefined]);
    }
  });

  it('picks the three cards, tells each thing that happens, deals the new board, and waits to be asked again', () => {
    jest.useFakeTimers();
    const scene = itemScene('weapon:blast-powder')!;
    const screen = render(wrap(<LabItemDemo scene={scene} width={300} maxH={300} />));
    const heard: string[] = [];
    for (let i = 0; i < 60 && !screen.queryByTestId('lab-item-demo-again'); i++) {
      const says = collectText(screen.getByTestId('lab-item-demo-says'));
      if (heard[heard.length - 1] !== says) heard.push(says);
      act(() => { jest.advanceTimersByTime(600); });
    }
    const once = ['Here is a board.', sceneLook(scene).picks, ...scene.beats.map(sayBeat), sayAfter(scene)];
    expect(heard).toEqual([...once, ...once.slice(0, -1)].slice(0, heard.length));
    expect(heard.length).toBeGreaterThanOrEqual(once.length * 2 - 1);
    fireEvent.press(screen.getByTestId('lab-item-demo-again'));
    expect(collectText(screen.getByTestId('lab-item-demo-says'))).toBe('Here is a board.');
    screen.unmount();
  });
});

describe('the page', () => {
  const Host: React.FC<{ about: ExplainedItem }> = ({ about }) => {
    const { explain, page } = useItemExplain();
    React.useEffect(() => { explain(about); }, [about, explain]);
    return <>{page}</>;
  };

  it('opens beside every card of the very first Shop, buys nothing, and closes', () => {
    const f = startLabFloor(createLabRunForFighter('Corgi', 21, { difficulty: 'standard', unlockedItems: [], isFirstRun: true }));
    const run = { ...advanceAfterLabFloorWin(f.run, { ...f.fight, foeHp: 0, status: 'won' }), pendingTreasure: null };
    const onBuyOffer = jest.fn();
    const screen = render(wrap(<LabShopView run={run} first onboardingStage={1} onBuyOffer={onBuyOffer} onToggleLock={noop} onReroll={noop} onOpenBuild={noop} onNextFloor={noop} onExit={noop} />));
    run.shop!.offers.forEach((offer, i) => {
      fireEvent.press(screen.getByTestId(`lab-shop-why-${i}`));
      const page = within(screen.getByTestId('lab-item-explain'));
      expect(collectText(page.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow(offer.kind, offer.itemId)!));
      expect(page.getByTestId('lab-item-explain-card')).toBeTruthy();
      fireEvent.press(page.getByTestId('lab-item-explain-got-it'));
    });
    expect(onBuyOffer).not.toHaveBeenCalled();
    screen.unmount();
  });

  it('shows the Lv 1..5 upgrade track for a weapon, and what an evolved weapon does', () => {
    const run = createLabRunForFighter('Panda', 3, { difficulty: 'standard' });
    const about = explainSlot(run, { uid: 'w1', id: 'blast-powder', level: 3 })!;
    const upgraded = render(wrap(<Host about={about} />));
    expect(upgraded.getByTestId('lab-item-explain-levels')).toBeTruthy();
    expect(collectText(upgraded.getByTestId('lab-item-explain-levels'))).toContain('Upgrades (Lv 1–5)');
    expect(collectText(upgraded.getByTestId('lab-item-explain-levels'))).toContain('★5');
    upgraded.unmount();
    const evolved = render(wrap(<Host about={{ item: labItemInfo('weapon', 'blast-powder', true, 'A', 4)!, branch: 'A', level: 4 }} />));
    expect(collectText(evolved.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', 'blast-powder', 'A')!));
    expect(evolved.getByTestId('lab-item-explain-levels')).toBeTruthy();
    evolved.unmount();
  });

  it('is there for the cards of a later Shop too, sold or not', () => {
    const { run, shop } = generateLabShop({ ...createLabRunForFighter('Panda', 9, { difficulty: 'standard' }), floor: 3, phase: 'shop' });
    const offers = shop.offers.map((o, i) => (i === 0 ? { ...o, sold: true } : o));
    const screen = render(wrap(<LabShopView run={{ ...run, shop: { ...shop, offers } }} onBuyOffer={noop} onToggleLock={noop} onReroll={noop} onOpenBuild={noop} onNextFloor={noop} onExit={noop} />));
    offers.forEach((_, i) => expect(screen.getByTestId(`lab-shop-why-${i}`)).toBeTruthy());
    screen.unmount();
  });

  it('detects special glossary terms across bullets & itemHow without "Set" leaks or false positives', () => {
    // lucky-clover explains luck + Hidden Chests (NOT Gold cards)
    const clover = labItemInfo('relic', 'lucky-clover')!;
    const cloverWords = labWordsInTexts(
      [clover.bullets],
      ['Higher Luck means more coin cards, more Hidden Chests, and rarer Shop choices.'],
      { kind: 'relic' }
    );
    expect(cloverWords).toEqual(expect.arrayContaining(['luck', 'hidden_chest']));
    expect(cloverWords).not.toContain('gold');

    // True Gold card items & Twin Seed resolve their exact glossary terms
    expect(labWordsInTexts([labItemInfo('relic', 'golden-bone')!.bullets], [itemHow('relic', 'golden-bone')], { kind: 'relic' }))
      .toEqual(expect.arrayContaining(['holo', 'gold', 'deck']));
    expect(labWordsInTexts([labItemInfo('weapon', 'twin-seed')!.bullets], [itemHow('weapon', 'twin-seed')], { kind: 'weapon' }))
      .toContain('twin_card');
    expect(labWordsInTexts([labItemInfo('relic', 'chroma-supernova')!.bullets], [itemHow('relic', 'chroma-supernova')], { kind: 'relic' }))
      .not.toContain('fire');

    // Prism card stamp vs Prism Match, Clock stamp vs Trap clock, Mirror card
    expect(labWordsInTexts([labItemInfo('craft', 'craft-prism-3')!.bullets], [itemHow('craft', 'craft-prism-3')], { kind: 'craft' }))
      .toContain('prism_stamp');
    expect(labWordsInTexts([labItemInfo('craft', 'craft-prism-3')!.bullets], [itemHow('craft', 'craft-prism-3')], { kind: 'craft' }))
      .not.toContain('prism');
    expect(labWordsInTexts([labItemInfo('craft', 'craft-time-3')!.bullets], [itemHow('craft', 'craft-time-3')], { kind: 'craft' }))
      .toContain('clock_stamp');
    expect(labWordsInTexts([labItemInfo('weapon', 'mirror-splitter')!.bullets], [itemHow('weapon', 'mirror-splitter')], { kind: 'weapon' }))
      .toContain('mirror_card');
    expect(labWordsInTexts([labItemInfo('dare', 'bombed_chest')!.bullets], [itemHow('dare', 'bombed_chest')], { kind: 'dare' }))
      .not.toEqual(expect.arrayContaining(['fire', 'growing', 'clock_stamp']));
    expect(labWordsInTexts([labItemInfo('dare', 'guillotine_crown')!.bullets], [itemHow('dare', 'guillotine_crown')], { kind: 'dare' }))
      .not.toContain('clock_stamp');
    expect(labWordsInTexts([labItemInfo('relic', 'treasure-map')!.bullets], [itemHow('relic', 'treasure-map')], { kind: 'relic' }))
      .not.toContain('growing');

    // Every glossary label & meaning resolved through labWordInfo / labExplainWordInfo has ZERO "Set"/"Sets"
    const sampleIds = [
      'slot_power', 'links', 'blast', 'coins', 'fire', 'echo', 'holo', 'board', 'laser', 'ricochet', 'marks', 'shields',
      'bolts', 'rainbow', 'prism', 'streak', 'luck', 'crit', 'vitality', 'clones',
      'sticky', 'gold', 'glass', 'steel', 'wild', 'deck', 'trait', 'all_climb', 'this_floor', 'oil', 'mine', 'copy_mark',
      'replay', 'pinata', 'growing', 'hidden_chest', 'spike_trap', 'timed_trap', 'roll', 'lock', 'evolve', 'hint',
      'elite_boss', 'board_wipe', 'weapon', 'touch', 'line', 'between', 'fast_set', 'upgraded_card', 'full_hearts',
      'prism_stamp', 'clock_stamp', 'mirror_card', 'twin_card',
    ] as const;
    for (const id of sampleIds) {
      const info = id === 'prism_stamp' || id === 'clock_stamp' || id === 'mirror_card' || id === 'twin_card'
        ? labExplainWordInfo(id)
        : labWordInfo(id);
      expect(info.label).not.toMatch(/\bsets?\b/i);
      expect(info.meaning).not.toMatch(/\bsets?\b/i);
    }

    // Unified v0.1.535 Fast Match window (8s / 12s on 4-trait floors; Match 1 always counts) & Replay indigo badge
    expect(labWordInfo('fast_set').meaning).toBe('Under 8s (12s on 4-trait floors; Match 1 always counts).');
    expect(labWordInfo('replay')).toMatchObject({ color: '#4F46E5', bg: '#EEF2FF', icon: 'lorc/cycle' });

    // clock_stamp aligns with CARD_MARKS.clock (`lorc/hourglass`); twin_card aligns dynamically with CARD_MARKS.twin
    expect(labExplainWordInfo('clock_stamp').icon).toBe('lorc/hourglass');
    expect(labExplainWordInfo('twin_card')).toMatchObject({
      icon: CARD_MARKS.twin.icon,
      color: CARD_MARKS.twin.ink,
      bg: CARD_MARKS.twin.bg,
    });
    expect(labExplainWordInfo('twin_card').meaning).toMatch(/pops too for bonus damage/i);
  });

  it('prevents false-positive glossary terms across verbs, shapes, and waived clauses (case-sensitive matchers)', () => {
    // Lowercase verb "fires" never triggers Fire; bolt-shape never triggers Bolts; waived penalty clauses never inject lane terms
    expect(labWordsInTexts([], ['Laser fires twice down the column.'])).not.toContain('fire');
    expect(labWordsInTexts([], ['Every 3rd Match fires a beam.'])).not.toContain('fire');
    expect(labWordsInTexts([], ['Matches with bolt shapes deal extra damage.'])).not.toContain('bolts');
    expect(labWordsInTexts([], ['A card with a Replay stamp plays twice.'])).not.toContain('marks');
    expect(labWordsInTexts([], ['No Laser penalty! Blasts hit harder.'])).not.toContain('laser');
    expect(labWordsInTexts([], ['Blasts with no Fire penalty.'])).not.toContain('fire');
    expect(labWordsInTexts([], ['Cards bounce across the row.'])).not.toContain('ricochet');
    expect(labWordsInTexts([], ['Stronger Blast cards with no Crit penalty.'])).toContain('blast');
    expect(labWordsInTexts([], ['Stronger Blast cards with no Crit penalty.'])).not.toContain('crit');

    // Positive glossary detection for real mechanics
    expect(labWordsInTexts([], ['Turns 4 cards into Gold cards in your deck.'], { kind: 'relic' })).toContain('gold');
    expect(labWordsInTexts([], ['Strengthens a board spot with Spot Power.'], { kind: 'relic' })).toContain('slot_power');
    expect(labWordsInTexts([], ['Burns brighter while strengthening spots underneath.'], { kind: 'weapon' })).toContain('slot_power');
    expect(labWordsInTexts([], ['Every Crit makes one spot stronger for the rest of the climb.'], { kind: 'weapon' })).toContain('slot_power');
    expect(labWordsInTexts([labItemInfo('relic', 'master-anvil')!.bullets], [itemHow('relic', 'master-anvil')], { kind: 'relic' })).toContain('evolve');

    // Hidden Treasure Chest visual unity: LabBullets chest icon and spotlight catalog both use locked-chest
    const chestBullets = render(wrap(<LabBullets bullets={{ good: [{ icon: 'chest', text: 'Hidden Chest on floor' }] }} />));
    expect(collectText(chestBullets.toJSON())).toContain('lorc/locked-chest');
    chestBullets.unmount();
    expect(SPOTLIGHT_BY_ID.lab_hidden_chest.steps[0].icon).toBe('lorc/locked-chest');
  });

  it('uses 2-column side-by-side layout on 667x375 landscape phones, handles words-only items, and opens all 15 heroes with starter drill-down', () => {
    const rn = require('react-native');
    const spy = jest.spyOn(rn, 'useWindowDimensions').mockReturnValue({ width: 667, height: 375, scale: 2, fontScale: 1 });
    try {
      const view = render(wrap(<Host about={{ item: labItemInfo('weapon', 'blast-powder')! }} />));
      const scroll = view.getByTestId('lab-item-explain-scroll');
      const flatStyle = rn.StyleSheet.flatten(scroll.props.contentContainerStyle);
      expect(flatStyle.flexDirection).toBe('row');
      view.unmount();
    } finally {
      spy.mockRestore();
    }

    // Words-only item skips demo frame immediately
    expect(hasDemoScene('relic:lucky-clover')).toBe(false);
    expect(hasDemoScene('weapon:blast-powder')).toBe(true);
    const wordsOnly = render(wrap(<Host about={{ item: labItemInfo('relic', 'lucky-clover')! }} />));
    expect(wordsOnly.queryByTestId('lab-item-demo')).toBeNull();
    wordsOnly.unmount();

    // Evolved weapon in evolvedWeapons without slot.evolvedBranch still resolves branch A
    const run = createLabRunForFighter('Panda', 5, { difficulty: 'standard' });
    const evoRun = { ...run, evolvedWeapons: ['blast-powder'], evolvedBranches: {} };
    expect(explainSlot(evoRun, { uid: 'e', id: 'blast-powder' })?.branch).toBe('A');

    // All 15 heroes map to hero:<name>, render Set-free copy, and support starter weapon drill-down with ← Back
    for (const fp of LAB_FIGHTER_PASSIVES) {
      expect(sceneRefOf(explainHero(fp.fighter))).toBe(`hero:${fp.fighter}`);
      const heroScreen = render(wrap(<Host about={explainHero(fp.fighter)} />));
      const howText = collectText(heroScreen.getByTestId('lab-item-explain-how'));
      expect(howText.length).toBeGreaterThan(10);
      expect(howText).not.toMatch(/\bsets?\b/i);
      if (fp.fighter === 'Corgi') {
        const starterId = fp.starterWeapons[0];
        fireEvent.press(heroScreen.getByTestId(`lab-explain-starter-why-${starterId}`));
        expect(heroScreen.getByTestId('lab-item-explain-back')).toBeTruthy();
        expect(collectText(heroScreen.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', starterId)!));
        fireEvent.press(heroScreen.getByTestId('lab-item-explain-back'));
        expect(collectText(heroScreen.getByTestId('lab-item-explain-how'))).toBe(howText);
      }
      heroScreen.unmount();
    }
  });

  it('wires ? Info across Build Drawer (hero, weapons, relics, damage steps), Evo Modal, Calm Fight HUD, Hero Card, Win Rewards, Board Forge, and Auto-Buy Ledger', () => {
    const base = createLabRunForFighter('Emperor Penguin', 77, { difficulty: 'standard' });
    const richRun = {
      ...base,
      coins: 120,
      weapons: ['blast-powder', 'prismatic-ray'],
      weaponSlots: [{ uid: 'w0', id: 'blast-powder', level: 2 as const }, { uid: 'w1', id: 'prismatic-ray', level: 1 as const }],
      relics: ['lucky-clover'],
      freeEvoTokens: 1,
    };
    const started = startLabFloor(richRun);
    const sets = allSets(started.fight.board, started.fight.activeAttributes);
    const resolved = resolveLabMatch(started.run, started.fight, sets[0]);

    // 1. Build Drawer: Hero, Relic, and Breakdown "Your Matches" + receipt step ? Info
    const drawer = render(wrap(<LabBuildDrawer visible initialTab="build" run={resolved.run} fight={resolved.fight} onClose={noop} />));
    fireEvent.press(drawer.getByTestId('lab-build-hero-why'));
    expect(drawer.getByTestId('lab-item-explain')).toBeTruthy();
    fireEvent.press(drawer.getByTestId('lab-item-explain-got-it'));

    fireEvent.press(drawer.getByTestId('lab-build-relic-lucky-clover'));
    fireEvent.press(drawer.getByTestId('lab-build-why'));
    expect(collectText(drawer.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('relic', 'lucky-clover')!));
    fireEvent.press(drawer.getByTestId('lab-item-explain-got-it'));

    fireEvent.press(drawer.getByTestId('lab-drawer-tab-breakdown'));
    expect(collectText(drawer.getByTestId('lab-breakdown-tab-content'))).toContain('Your Matches');
    drawer.unmount();

    // 2. Evo Modal: Base + Branch A + Branch B ? Info
    const evo = render(wrap(<LabEvoModal run={{ ...richRun, phase: 'shop' }} onPickBranch={noop} onDismiss={noop} />));
    fireEvent.press(evo.getByTestId('lab-evo-why-base'));
    expect(collectText(evo.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', 'blast-powder')!));
    fireEvent.press(evo.getByTestId('lab-item-explain-got-it'));
    fireEvent.press(evo.getByTestId('lab-evo-why-A'));
    expect(collectText(evo.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', 'blast-powder', 'A')!));
    fireEvent.press(evo.getByTestId('lab-item-explain-got-it'));
    fireEvent.press(evo.getByTestId('lab-evo-why-B'));
    expect(collectText(evo.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', 'blast-powder', 'B')!));
    evo.unmount();

    // 3. Calm Fight HUD: tap fighter -> inspect banner -> ? Info
    const onExplainHero = jest.fn();
    const hud = render(wrap(
      <LabFightHud
        run={started.run}
        fight={started.fight}
        anchors={makeStubAnchors() as never}
        biomeId="meadow"
        displayHp={started.fight.foeHp}
        hitNonce={0}
        lastHitDmg={null}
        step={null}
        onPause={noop}
        onOpenBuild={noop}
        onHint={noop}
        onExit={noop}
        shieldNotice={false}
        traitNotice={null}
        live
        reduced
        topInset={0}
        roomW={390}
        roomH={844}
        wide={false}
        onExplainHero={onExplainHero}
      />
    ));
    fireEvent.press(hud.getByTestId('lab-fighter-stage-btn'));
    expect(hud.getByTestId('lab-inspect-hero-why')).toBeTruthy();
    fireEvent.press(hud.getByTestId('lab-inspect-hero-why'));
    expect(onExplainHero).toHaveBeenCalledTimes(1);
    expect(hud.queryByTestId('lab-inspect-banner')).toBeNull();
    hud.unmount();

    // 4. Hero Card: Hero passive & starter weapons ? Info
    const corgiStarter = getLabFighterPassive('Corgi').starterWeapons[0];
    const heroCard = render(wrap(<LabHeroCard fighter="Corgi" visible onClose={noop} />));
    fireEvent.press(heroCard.getByTestId('lab-hero-passive-why'));
    expect(heroCard.getByTestId('lab-item-explain')).toBeTruthy();
    fireEvent.press(heroCard.getByTestId('lab-item-explain-got-it'));
    fireEvent.press(heroCard.getByTestId(`lab-hero-starter-why-${corgiStarter}`));
    expect(collectText(heroCard.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('weapon', corgiStarter)!));
    heroCard.unmount();

    // 5. Win Rewards: Unlocked relic & hero ? Info
    const onExplainPrize = jest.fn();
    const rewardItem = labItemInfo('relic', 'iron-bamboo')!;
    const itemPrize = render(wrap(<LabWinPrize prize={{ kind: 'item', item: rewardItem }} hero="Panda" waits={false} onWorn={noop} onExplain={onExplainPrize} />));
    fireEvent.press(itemPrize.getByTestId('lab-reward-item-why-iron-bamboo'));
    expect(onExplainPrize).toHaveBeenCalledWith({ item: rewardItem });
    itemPrize.unmount();

    const heroPrize = render(wrap(<LabWinPrize prize={{ kind: 'hero', hero: 'Sly Fox' }} hero="Panda" waits={false} onWorn={noop} onExplain={onExplainPrize} />));
    fireEvent.press(heroPrize.getByTestId('lab-reward-hero-why'));
    expect(onExplainPrize).toHaveBeenCalledWith(expect.objectContaining({ item: expect.objectContaining({ kind: 'hero', id: 'Sly Fox' }) }));
    heroPrize.unmount();

    // 6. Board Forge Modal: ? Info + zero "Set" copy
    const forge = render(wrap(<LabBoardForgeModal visible run={richRun} fightBoardSize={12} pendingStamp="echo_well" onPickSlot={noop} onClose={noop} />));
    expect(collectText(forge.getByTestId('lab-board-forge-sheet'))).toContain('Match');
    expect(collectText(forge.getByTestId('lab-board-forge-sheet'))).not.toMatch(/\bSet\b/);
    fireEvent.press(forge.getByTestId('lab-board-forge-why'));
    expect(collectText(forge.getByTestId('lab-item-explain-how'))).toBe(sanitizeSetWord(itemHow('craft', 'craft-echo-well')!));
    forge.unmount();

    // 7. Auto-Buy Ledger: ? Info button on bought/upgraded entries
    const onExplainLedger = jest.fn();
    const entries: AutoBuyLedgerEntry[] = [
      { id: 'e1', kind: 'buy', title: 'Holo Mint', note: 'Great helper!', tag: '21¢', coinsSpent: 21, item: labItemInfo('relic', 'holo-mint')!, tone: 'gold' },
      { id: 'e2', kind: 'upgrade', title: 'Blast Powder', note: 'Up to Lv 2!', tag: '16¢', coinsSpent: 16, item: labItemInfo('weapon', 'blast-powder', false, 'A', 2)!, explain: { item: labItemInfo('weapon', 'blast-powder', false, 'A', 2)!, level: 2 }, tone: 'upgrade' },
    ];
    const ledger = render(wrap(
      <LabAutoBuyLedger entries={entries} build={{ lane: 'holo', name: 'Holo', tag: 'Holo build' }} active={false} doneLine={null} totalSpent={37} boughtCount={2} reducedMotion onExplain={onExplainLedger} onDismiss={noop} />
    ));
    fireEvent.press(ledger.getByTestId('lab-auto-buy-why-0'));
    expect(onExplainLedger).toHaveBeenCalledWith({ item: labItemInfo('relic', 'holo-mint')! });
    fireEvent.press(ledger.getByTestId('lab-auto-buy-why-1'));
    expect(onExplainLedger).toHaveBeenCalledWith(expect.objectContaining({ level: 2 }));
    ledger.unmount();
  });
});

describe('a wrong pick', () => {
  const card = (id: string, color: Card['color'], shape: Card['shape']): Card => ({ id, color, shape, number: 1, shading: 'solid', selected: false });
  const TRAITS: AttributeName[] = ['color', 'shape'];
  const twoAndOne = [card('a', 'red', 'diamond'), card('b', 'red', 'diamond'), card('c', 'red', 'oval')];

  it('is only explained when a trait broke', () => {
    expect(missOf(twoAndOne, TRAITS)).toEqual({ cards: twoAndOne, traits: TRAITS });
    expect(missOf([card('a', 'red', 'diamond'), card('b', 'red', 'oval'), card('c', 'red', 'squiggle')], TRAITS)).toBeNull();
  });

  it('shows both ways the trait would have been right, like the two that matched or one of each', () => {
    const line = checkSet(twoAndOne, TRAITS).find(l => l.verdict === 'broken')!;
    const { same, different } = waysToFix(line);
    expect(line.trait).toBe('shape');
    expect(same).toEqual(['diamond', 'diamond', 'diamond']);
    expect(new Set(different).size).toBe(3);
  });

  it('stops on a sheet that says why, and stays until somebody says "Got it!"', () => {
    jest.useFakeTimers();
    const onGotIt = jest.fn(), onNever = jest.fn();
    const sheet = (miss: ReturnType<typeof missOf>) => wrap(<LabMissSheet miss={miss} onGotIt={onGotIt} onNever={onNever} reduced topInset={0} bottomInset={0} />);
    const screen = render(sheet(missOf(twoAndOne, TRAITS)));
    expect(screen.queryByTestId('lab-miss-sheet')).toBeNull();
    act(() => { jest.advanceTimersByTime(700); });
    const says = collectText(screen.getByTestId('lab-miss-sheet'));
    expect(says).toMatch(/Not a (?:Set|Match)!/);
    for (const words of ['Shape', 'all the same', 'all different', 'Got it!', 'Don\'t show this again']) expect(says).toContain(words);
    act(() => { jest.advanceTimersByTime(60_000); });
    expect(screen.getByTestId('lab-miss-sheet')).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-miss-got-it'));
    fireEvent.press(screen.getByTestId('lab-miss-never'));
    expect([onGotIt.mock.calls.length, onNever.mock.calls.length]).toEqual([1, 1]);
    screen.unmount();
  });

  it('is explained to everybody until they say no, and Settings brings it back', () => {
    expect(MissSheetStorage.get()).toBe(true);
    MissSheetStorage.set(false);
    expect(MissSheetStorage.get()).toBe(false);
    MissSheetStorage.set(true);
    expect(MissSheetStorage.get()).toBe(true);
  });
});

describe('Round 9 demo copy', () => {
  it('shows the exact Turkey Strike number, says what Top Banana did, and words Nova Cannon plainly', () => {
    const strike = itemScene('weapon:bowling-ball:B')!;
    const said = strike.beats.map(sayBeat).join(' | ');
    expect(said).toContain('+120');
    expect(said).not.toContain('+122');

    const banana = itemScene('relic:top-banana')!;
    expect(sayAfter(banana)).not.toBe('New cards come in.');
    expect(sayAfter(banana)).toMatch(/mirror line/);

    expect(sceneLook(itemScene('relic:union-nova-cannon')!).first).toBe('With Prismatic Ray on your belt, any Laser fires a free Blast!');
  });
});
