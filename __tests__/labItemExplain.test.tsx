/**
 * Nobody should have to guess what the game is talking about: every item has a page behind its "?" with a plain sentence
 * and a demo that the real engine plays, and three cards that were not a Set stop the game and say why.
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { LAB_CRIMSON_DARES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS, LAB_WEAPON_UNIONS } from '@/lab/catalog';
import { advanceAfterLabFloorWin, createLabRunForFighter, generateLabShop, startLabFloor } from '@/lab/engine';
import { ALL_ITEM_HOWS, itemHow } from '@/lab/itemHow';
import { itemScene, sayBeat, sceneFrom, type SceneRecipe } from '@/lab/itemScene';
import scenes from '@/lab/itemScenes.json';
import { labItemInfo } from '@/lab/LabItemCard';
import { explainSlot, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import { LabItemDemo } from '@/lab/LabItemDemo';
import { LabMissSheet } from '@/lab/LabMissSheet';
import { LabShopView } from '@/lab/LabShopView';
import { missOf, MissSheetStorage, waysToFix } from '@/lab/missSheet';
import { checkSet } from '@/lab/setCheck';
import type { AttributeName, Card } from '@/types';
import { storage } from '@/utils/storage';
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
/** They work in the Shop, with Luck, on hearts or on a whole climb: there is nothing to show on one board. */
const WORDS_ONLY = [
  'weapon:field-stone',
  ...['lucky-clover', 'coupon-clip', 'loaded-dice', 'overheal-cannon', 'piggy-bank', 'lucky-bunny', 'bone-dice', 'cursed-hook', 'treasure-map', 'tardigrade-shell', 'clean-floor', 'midas-debt',
    'phoenix-feather', 'dread-banner', 'silver-bullet', 'duplicator-mirror', 'trait-sculptor', 'miracle-fertilizer', 'harvest-scythe', 'nine-lives', 'black-market', 'master-anvil'].map(id => `relic:${id}`),
  ...['remove-5', 'repaint-8', 'bolt-8', 'mark-6'].map(id => `craft:craft-${id}`),
];
const ALL_REFS = [
  ...LAB_WEAPONS.flatMap(w => [`weapon:${w.id}`, `weapon:${w.id}:A`, `weapon:${w.id}:B`]), ...LAB_RELICS.map(r => `relic:${r.id}`),
  ...LAB_SHOP_CRAFTS.map(c => `craft:${c.id}`), ...LAB_WEAPON_UNIONS.map(u => `union:${u.id}`),
];

describe('the sentence behind the "?"', () => {
  it('is there for everything that can be bought, found or fused', () => {
    const missing = [
      ...LAB_WEAPONS.filter(w => !itemHow('weapon', w.id)), ...LAB_RELICS.filter(r => !itemHow('relic', r.id)),
      ...LAB_SHOP_CRAFTS.filter(c => !itemHow('craft', c.id)), ...LAB_CRIMSON_DARES.filter(d => !itemHow('dare', d.id)),
    ].map(x => x.id);
    expect(missing).toEqual([]);
    expect(itemHow('union', 'any')).toBeTruthy();
  });

  it('belongs to an item that exists', () => {
    const known = new Set([...ALL_REFS, ...LAB_CRIMSON_DARES.map(d => `dare:${d.id}`)]);
    expect(ALL_ITEM_HOWS.map(([ref]) => ref).filter(ref => !known.has(ref))).toEqual([]);
  });

  it('is short and plain', () => {
    for (const [ref, how] of ALL_ITEM_HOWS) {
      expect([ref, how.split(/\s+/).length <= 45, how.split(/[.!?](?:\s|$)/).filter(Boolean).every(part => part.split(/\s+/).length <= 24)]).toEqual([ref, true, true]);
      // What is tuned stands on the card. The words we do not use for players stay out.
      expect([ref, how.match(/\d%|attribute|dimension|proc\b|trigger|scal(?:es|ing)/i)?.[0]]).toEqual([ref, undefined]);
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
      // A card of a craft may say nothing: then it is in the Set, and that is the demo.
      return !scene || scene.pick.length !== 3 || scene.beats.length < (ref === 'craft:craft-wild-2' ? 1 : 2);
    }).map(([ref]) => ref);
    expect(gone).toEqual([]);
  });

  it('says what happens in words, not in the shorthand of the engine', () => {
    for (const [ref, recipe] of Object.entries(RECIPES)) {
      for (const beat of sceneFrom(ref, recipe)!.beats) {
        const says = sayBeat(beat);
        expect([ref, says, says.match(/REPLAY|CLIMB|HINT|CRIT|!!|undefined|NaN|\b1 (?:cards|Links|Marks|Twins|Shields)\b|^[a-z]/)?.[0]]).toEqual([ref, says, undefined]);
        expect([ref, says, says.length <= 90]).toEqual([ref, says, true]);
      }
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
    const once = ['Here is a board.', 'You pick 3 cards: a Set!', ...scene.beats.map(sayBeat), 'New cards come in.'];
    expect(heard).toEqual([...once, ...once.slice(0, -1)].slice(0, heard.length));
    expect(heard.length).toBeGreaterThanOrEqual(once.length * 2 - 1);
    fireEvent.press(screen.getByTestId('lab-item-demo-again'));
    expect(collectText(screen.getByTestId('lab-item-demo-says'))).toBe('Here is a board.');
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
      expect(collectText(page.getByTestId('lab-item-explain-how'))).toBe(itemHow(offer.kind, offer.itemId));
      expect(page.getByTestId('lab-item-explain-card')).toBeTruthy();
      fireEvent.press(page.getByTestId('lab-item-explain-got-it'));
    });
    expect(onBuyOffer).not.toHaveBeenCalled();
  });

  it('says what a Fuse is made of, and what an evolved weapon does', () => {
    const union = LAB_WEAPON_UNIONS[0];
    const run = createLabRunForFighter('Panda', 3, { difficulty: 'standard' });
    const about = explainSlot(run, { uid: 'u', id: union.parentA, unionPartnerId: union.parentB, unionId: union.id, unionName: union.name })!;
    const fused = collectText(render(wrap(<Host about={about} />)).getByTestId('lab-item-explain'));
    for (const id of [union.parentA, union.parentB]) expect(fused).toContain(itemHow('weapon', id));
    const evolved = render(wrap(<Host about={{ item: labItemInfo('weapon', 'blast-powder', true, 'A')!, branch: 'A' }} />));
    expect(collectText(evolved.getByTestId('lab-item-explain-how'))).toBe(itemHow('weapon', 'blast-powder', 'A'));
  });

  it('is there for the cards of a later Shop too, sold or not', () => {
    const { run, shop } = generateLabShop({ ...createLabRunForFighter('Panda', 9, { difficulty: 'standard' }), floor: 3, phase: 'shop' });
    const offers = shop.offers.map((o, i) => (i === 0 ? { ...o, sold: true } : o));
    const screen = render(wrap(<LabShopView run={{ ...run, shop: { ...shop, offers } }} onBuyOffer={noop} onToggleLock={noop} onReroll={noop} onOpenBuild={noop} onNextFloor={noop} onExit={noop} />));
    offers.forEach((_, i) => expect(screen.getByTestId(`lab-shop-why-${i}`)).toBeTruthy());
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
    for (const words of ['Not a Set!', 'Shape', 'all the same', 'all different', 'Got it!', 'Don\'t show this again']) expect(says).toContain(words);
    act(() => { jest.advanceTimersByTime(60_000); });
    expect(screen.getByTestId('lab-miss-sheet')).toBeTruthy();
    fireEvent.press(screen.getByTestId('lab-miss-got-it'));
    fireEvent.press(screen.getByTestId('lab-miss-never'));
    expect([onGotIt.mock.calls.length, onNever.mock.calls.length]).toEqual([1, 1]);
  });

  it('is explained to everybody until they say no, and Settings brings it back', () => {
    expect(MissSheetStorage.get()).toBe(true);
    MissSheetStorage.set(false);
    expect(MissSheetStorage.get()).toBe(false);
    MissSheetStorage.set(true);
    expect(MissSheetStorage.get()).toBe(true);
  });
});
