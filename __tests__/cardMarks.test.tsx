/**
 * What an item puts on a card or a spot is seen there, with the item's own picture, in the fight and on the page about
 * the item. The engine plays every weapon, evolution, fuse, item and hero here, and whatever it leaves on a card has to
 * change how that card is drawn (`src/components/cardMarks.ts`).
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { StyleSheet } from 'react-native';
import { act, render } from '@testing-library/react-native';
import Card, { type VisualCard } from '@/components/Card';
import { CARD_MARK_IDS, CARD_MARKS, type CardMarkId, SPOT_MARKS, STAMP_MARK } from '@/components/cardMarks';
import { boardViewOf } from '@/lab/boardView';
import { LAB_RELIC_MAP, LAB_RELICS, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP, LAB_WEAPON_UNIONS, LAB_WEAPONS } from '@/lab/catalog';
import { deckCardChanges } from '@/lab/deckChanges';
import { createLabRunForFighter, createNeutralLabRun, findValidLabSets, resolveLabMatch, startLabFloor } from '@/lab/engine';
import { LAB_EXTRA_WORDS } from '@/lab/itemBullets';
import { itemScene, markWanted, sceneLook } from '@/lab/itemScene';
import recipes from '@/lab/itemScenes.json';
import { LabBoard } from '@/lab/LabBoard';
import { LabItemDemo } from '@/lab/LabItemDemo';
import type { LabDeckCard, LabRunState } from '@/lab/types';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());

const PLAIN = { id: 'x', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false } as VisualCard;
/** What is drawn for a card. The numbers that the drawing gives its own parts are not part of it. */
const look = (card: VisualCard): string => {
  const view = render(wrap(<Card card={card} onClick={() => {}} />));
  const drawn = JSON.stringify(view.toJSON()).replace(/"nativeID":"\d+"/g, '');
  view.unmount();
  return drawn;
};

describe('what the engine puts on a card', () => {
  /** The card itself. Everything else on it was put there by somebody. */
  const CARD = new Set(['id', 'shape', 'color', 'number', 'shading', 'selected', 'deckCardId', 'background']);
  /** Only a number beside the thing that grows, so it is looked at together with that. */
  const BESIDE: Readonly<Record<string, Partial<VisualCard>>> = { orchardStacks: { orchardKind: 'bonsai' } };
  const isNothing = (key: string, v: unknown): boolean => !v || (Array.isArray(v) && v.length === 0) || (key === 'health' && v === 1) || (key === 'material' && v === 'paper');

  it('is drawn, whatever it is', () => {
    const found = new Map<string, { on: Partial<VisualCard>; who: string }>();
    const play = (who: string, start: LabRunState): void => {
      let { run, fight } = startLabFloor(start);
      for (let n = 0; n < 9; n++) {
        for (const card of fight.board) for (const [key, v] of Object.entries(card)) {
          if (CARD.has(key) || isNothing(key, v)) continue;
          if (key === 'stamps') for (const stamp of v as string[]) found.set(`stamp ${stamp}`, { on: { stamps: [stamp] } as Partial<VisualCard>, who });
          else if (!found.has(key)) found.set(key === 'material' || key === 'orchardKind' ? `${key} ${v}` : key, { on: { ...BESIDE[key], [key]: v }, who });
        }
        const now = { ...fight, foeHp: 9e7, foeMaxHp: 9e7, timeLeftMs: 60_000, elapsedMs: fight.elapsedMs + 4000 };
        const sets = findValidLabSets(now.board, now.activeAttributes, { limit: 6 });
        const res = sets.length ? resolveLabMatch(run, now, sets[n % sets.length]) : null;
        if (!res?.valid) return;
        ({ run, fight } = res);
      }
    };
    const bare = (coreWeapons: string[]): LabRunState => ({ ...createNeutralLabRun(11, { difficulty: 'standard', coreWeapons }), floor: 4 });
    for (const { id } of LAB_WEAPONS) {
      play(id, bare([id]));
      for (const evolvedBranch of ['A', 'B'] as const) {
        const run = bare([id]);
        play(`${id} ${evolvedBranch}`, { ...run, evolvedWeapons: [id], evolvedBranches: { [id]: evolvedBranch }, weaponSlots: run.weaponSlots?.map(s => ({ ...s, evolvedBranch })) });
      }
    }
    for (const { id } of LAB_RELICS) play(id, { ...bare([]), relics: [id] });
    for (const u of LAB_WEAPON_UNIONS) play(u.id, { ...bare([u.parentA, u.parentB]), weaponSlots: [{ uid: 'u', id: u.parentA, unionPartnerId: u.parentB, unionId: u.id, unionName: u.name }] });
    for (const { name } of CHARACTERS) play(name, { ...createLabRunForFighter(name, 11, { difficulty: 'big_brain' }), floor: 5 });

    expect([...found.keys()]).toEqual(expect.arrayContaining(['isMirrorSplitter', 'stamp oil', 'stamp powder', 'bounty', 'twinOf', 'marked', 'orchardKind bonsai']));
    const plain = look(PLAIN);
    expect(look(PLAIN)).toBe(plain);
    const unseen = [...found].filter(([key, { on }]) => look({ ...PLAIN, ...on }) === (key in BESIDE ? look({ ...PLAIN, ...BESIDE[key] }) : plain)).map(([key, { who }]) => `${key} (${who})`);
    expect(unseen).toEqual([]);
  }, 60_000);

  it('can still be read while the card is picked', () => {
    const view = render(wrap(<Card card={{ ...PLAIN, isMirrorSplitter: true }} selected onClick={() => {}} />));
    const layer = (el: { parent: unknown; props: { style?: unknown } } | null): number => {
      for (let at = el; at; at = at.parent as typeof el) { const z = StyleSheet.flatten(at.props.style as never) as { zIndex?: number } | undefined; if (z?.zIndex) return z.zIndex; }
      return 0;
    };
    expect(layer(view.getByTestId('card-mark-mirror') as never)).toBeGreaterThan(layer(view.getByTestId('card-selected-ring') as never));
    view.unmount();
  });
});

describe('one thing has one picture', () => {
  /** Who puts what on a card. A weapon with a drawing of its own (Chest, Goose, Piñata) shows the same thing in it. */
  const PUTS: Readonly<Record<string, CardMarkId>> = {
    'oil-canister': 'oil', 'proximity-mine': 'mine', 'mirror-splitter': 'mirror', 'bonsai-sapling': 'tree', pinata: 'pinata', 'wild-card': 'wild',
    'piggy-nest': 'nest', 'prism-chrysalis': 'chrysalis',
    'craft-oil-3': 'oil', 'craft-powder-3': 'mine', 'craft-prism-3': 'prism', 'craft-mirror-3': 'copy', 'craft-time-3': 'clock', 'craft-sticky-7': 'sticky', 'craft-glass-6': 'glass', 'craft-retrigger': 'replay',
  };
  it.each(Object.entries(PUTS))('%s has the picture of what it puts down', (id, mark) => {
    const item = LAB_WEAPON_MAP.get(id) ?? LAB_RELIC_MAP.get(id) ?? LAB_SHOP_CRAFT_MAP.get(id);
    expect(item?.icon).toBe(CARD_MARKS[mark].icon);
  });

  it('the words and the Deck page use it too', () => {
    expect(LAB_EXTRA_WORDS.oil.icon).toBe(CARD_MARKS.oil.icon);
    expect(LAB_EXTRA_WORDS.mine.icon).toBe(CARD_MARKS.mine.icon);
    expect(LAB_EXTRA_WORDS.copy_mark.icon).toBe(CARD_MARKS.copy.icon);
    expect(LAB_EXTRA_WORDS.sticky.icon).toBe(CARD_MARKS.sticky.icon);
    const card = { id: 'd', shape: 'oval', color: 'red', number: 1, shading: 'solid' } as unknown as LabDeckCard;
    for (const [stamp, mark] of Object.entries(STAMP_MARK)) expect(deckCardChanges({ ...card, stamps: [stamp] } as LabDeckCard).map(c => c.icon)).toContain(CARD_MARKS[mark].icon);
  });
});

describe('the spots an item waits for', () => {
  const spotsOf = (ref: string) => { const { run, before } = itemScene(ref)!; return { run, before, view: boardViewOf(run, before) }; };

  it('are pointed out to whoever owns the item, and to nobody else', () => {
    expect(spotsOf('relic:hot-spot').view.hotSlot).toBe(4);
    expect(spotsOf('weapon:mirror-shard').view.againSlots).toHaveLength(3);
    expect(spotsOf('relic:bingo-card').view.usedSlots?.length).toBeGreaterThan(0);
    expect(spotsOf('relic:living-mountain').view.showBestSpot).toBe(true);
    const other = spotsOf('weapon:mirror-splitter').view;
    expect([other.hotSlot, other.againSlots, other.usedSlots, other.showBestSpot]).toEqual([null, undefined, undefined, false]);
  });

  it.each([['relic:hot-spot', 'hot'], ['weapon:mirror-shard', 'again'], ['relic:living-mountain', 'best'], ['relic:bingo-card', 'used']] as const)('%s: its tab is on the board', (ref, mark) => {
    const { run, before } = spotsOf(ref);
    const view = render(wrap(<LabBoard run={run} fight={before} />));
    const hot = mark === 'hot' ? /^board-slot-mat-tab-4$/ : new RegExp(`^board-slot-${mark}-\\d+$`);
    expect(view.getAllByTestId(hot).length).toBeGreaterThan(0);
    if (mark === 'hot' || mark === 'again') expect(view.getAllByText(new RegExp(`^${SPOT_MARKS[mark].label}`)).length).toBeGreaterThan(0);
    view.unmount();
  });

  it('an evolved Bonsai counts to 2, as it is ready then', () => {
    expect(spotsOf('weapon:bonsai-sapling').view.treeSets).toBe(3);
    expect(spotsOf('weapon:bonsai-sapling:A').view.treeSets).toBe(2);
  });
});

describe('the page about an item', () => {
  const refs = Object.keys(recipes);

  it('draws the very board of the fight: one component, used by everybody', () => {
    const dir = path.join(__dirname, '../src/lab');
    const users = fs.readdirSync(dir).filter(f => /\.tsx?$/.test(f) && /^import GameBoard\b/m.test(fs.readFileSync(path.join(dir, f), 'utf8')));
    expect(users).toEqual(['LabBoard.tsx']);
    for (const f of ['LabMode.tsx', 'LabItemDemo.tsx', 'LabBoardForgeModal.tsx']) expect(fs.readFileSync(path.join(dir, f), 'utf8')).toMatch(/<LabBoard\b/);
  });

  it('shows only the traits that count, as a fight does', () => {
    const NEUTRAL = { number: 1, shading: 'solid', shape: 'oval', color: 'red' } as const;
    const stray = refs.filter(ref => [itemScene(ref)!.before, itemScene(ref)!.after].some(f => (Object.keys(NEUTRAL) as (keyof typeof NEUTRAL)[]).some(t => !f.activeAttributes.includes(t) && f.board.some(c => c[t] !== NEUTRAL[t]))));
    expect(stray).toEqual([]);
  });

  it('makes its Set with the card that the item asks for', () => {
    const wrong = refs.filter(ref => { const mark = markWanted(ref), { before, pick } = itemScene(ref)!; return mark && !before.board.some(c => CARD_MARKS[mark].on(c) && pick.some(p => p.id === c.id)); });
    expect(wrong).toEqual([]);
  });

  it('shows nothing of the foe on the cards: it would be taken for the work of the item', () => {
    const foes = refs.filter(ref => itemScene(ref)!.before.board.some(c => c.isGleam || c.isGleamCard || c.frozen || c.isCrystalLocked || c.isTrapBomb || c.isTrapSpike || c.isBrainCard));
    expect(foes).toEqual([]);
  });

  it.each([
    ['weapon:mirror-splitter', 'mirror'], ['weapon:oil-canister', 'oil'], ['weapon:proximity-mine', 'mine'], ['craft:craft-prism-3', 'prism'], ['craft:craft-mirror-3', 'copy'], ['craft:craft-time-3', 'clock'],
  ] as const)('%s: names its mark, draws it on every card that has it, and one of them is in the Set', (ref, mark) => {
    jest.useFakeTimers();
    const scene = itemScene(ref)!;
    const { first, picks, inSet, looks } = sceneLook(scene);
    expect(inSet).toContain(mark);
    expect(first).toBe(`This is ${CARD_MARKS[mark].one}.`);
    expect(picks).toBe(`You pick 3 cards: a Set with ${CARD_MARKS[mark].one}!`);
    expect(looks).toEqual([CARD_MARKS[mark]]);
    const view = render(wrap(<LabItemDemo scene={scene} width={320} maxH={330} />));
    expect(view.getByTestId('lab-item-demo-says').props.children).toBe(first);
    expect(view.getAllByTestId('lab-item-demo-mark')).toHaveLength(1);
    const count = scene.before.board.filter(CARD_MARKS[mark].on).length;
    expect(view.getAllByTestId(`card-mark-${mark}`, { includeHiddenElements: true })).toHaveLength(count);
    for (let i = 0; i < 3; i++) act(() => { jest.advanceTimersByTime(3000); });
    view.unmount();
    jest.useRealTimers();
  });

  it('has a name and a picture for every mark', () => {
    for (const id of CARD_MARK_IDS) expect(CARD_MARKS[id]).toMatchObject({ name: expect.any(String), one: expect.any(String), icon: expect.stringMatching(/\//) });
  });
});
