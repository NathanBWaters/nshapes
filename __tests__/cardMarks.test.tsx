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
import Card, { isCardSticky, type VisualCard } from '@/components/Card';
import { CardCellProvider } from '@/components/cardCell';
import { CARD_MARK_IDS, CARD_MARKS, type CardMarkId, SPOT_MARKS, SPOT_STAMPS, STAMP_MARK } from '@/components/cardMarks';
import { boardViewOf } from '@/lab/boardView';
import { LAB_RELIC_MAP, LAB_RELICS, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP, LAB_WEAPONS } from '@/lab/catalog';
import { deckCardChanges } from '@/lab/deckChanges';
import { createLabRunForFighter, createNeutralLabRun, findValidLabSets, resolveLabMatch, startLabFloor, type LabFightRuntimeState } from '@/lab/engine';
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

const layerOf = (el: { parent: unknown; props: { style?: unknown } } | null): number => {
  for (let at = el; at; at = at.parent as typeof el) {
    const z = StyleSheet.flatten(at.props.style as never) as { zIndex?: number } | undefined;
    if (z?.zIndex) return z.zIndex;
  }
  return 0;
};

describe('what the engine puts on a card', () => {
  /** The card itself. Everything else on it was put there by somebody. */
  const CARD = new Set(['id', 'shape', 'color', 'number', 'shading', 'selected', 'deckCardId', 'background']);
  /** Only a number beside the thing that grows, so it is looked at together with that. */
  const BESIDE: Readonly<Record<string, Partial<VisualCard>>> = {
    orchardStacks: { orchardKind: 'bonsai' },
    chestCoins: { orchardKind: 'greedy_chest' },
  };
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
    for (const { name } of CHARACTERS) play(name, { ...createLabRunForFighter(name, 11, { difficulty: 'big_brain' }), floor: 5 });

    expect([...found.keys()]).toEqual(expect.arrayContaining(['isMirrorSplitter', 'stamp oil', 'stamp powder', 'bounty', 'twinOf', 'marked', 'orchardKind bonsai']));
    const plain = look(PLAIN);
    expect(look(PLAIN)).toBe(plain);
    const unseen = [...found].filter(([key, { on }]) => look({ ...PLAIN, ...on }) === (key in BESIDE ? look({ ...PLAIN, ...BESIDE[key] }) : plain)).map(([key, { who }]) => `${key} (${who})`);
    expect(unseen).toEqual([]);
  }, 60_000);

  it('can still be read while the card is picked (mirror and holo stay above selection ring)', () => {
    const mirrorView = render(wrap(<Card card={{ ...PLAIN, isMirrorSplitter: true }} selected onClick={() => {}} />));
    expect(layerOf(mirrorView.getByTestId('card-mark-mirror') as never)).toBeGreaterThan(layerOf(mirrorView.getByTestId('card-selected-ring') as never));
    mirrorView.unmount();

    const holoView = render(wrap(<Card card={{ ...PLAIN, holo: true }} selected onClick={() => {}} />));
    expect(layerOf(holoView.getByTestId('card-holo-badge') as never)).toBeGreaterThan(layerOf(holoView.getByTestId('card-selected-ring') as never));
    holoView.unmount();
  });

  it('renders growth readouts on Piggy Nest, stored damage on Golden Motherlode Egg, and Chest badge on Bombed Chest', () => {
    const nest = render(wrap(<Card card={{ ...PLAIN, orchardKind: 'piggy_nest', orchardStacks: 2 }} onClick={() => {}} />));
    expect(nest.getByText('+11¢')).toBeTruthy();
    nest.unmount();

    const egg = render(wrap(<Card card={{ ...PLAIN, orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 2 }} eggStoredStep={110} onClick={() => {}} />));
    expect(egg.getByText('+220')).toBeTruthy();
    egg.unmount();

    const bombed = render(
      wrap(
        <CardCellProvider w={90} h={64}>
          <Card card={{ ...PLAIN, isBombedChest: true, isTrapBomb: true, bombCountdownSec: 15 }} onClick={() => {}} />
        </CardCellProvider>
      )
    );
    expect(bombed.getByTestId('card-bombed-chest-badge')).toBeTruthy();
    expect(bombed.getByText('lorc/locked-chest')).toBeTruthy();
    expect(bombed.getByText('15s')).toBeTruthy();
    expect(bombed.queryByTestId('card-trap-bomb-badge')).toBeNull();
    expect(bombed.queryByTestId('card-orchard-badge')).toBeNull();
    expect(bombed.queryByTestId('card-state-overflow')).toBeNull();
    bombed.unmount();
  });

  it('drops Sticky Sap charges 2 → 1 when explicit stickyCharges overrides stamps:["sticky"] and aligns Replay & Motherlode Egg a11y', () => {
    const sticky2Card: VisualCard = { ...PLAIN, stickyCharges: 2, health: 2, stamps: ['sticky'] };
    const sticky1Card: VisualCard = { ...PLAIN, stickyCharges: 1, health: 1, stamps: ['sticky'] };
    expect(isCardSticky(sticky2Card)).toBe(true);
    expect(isCardSticky(sticky1Card)).toBe(false);

    const s2 = render(wrap(<Card card={sticky2Card} onClick={() => {}} />));
    expect(s2.getByTestId('card-sticky-badge')).toBeTruthy();
    expect(s2.getByText('2')).toBeTruthy();
    s2.unmount();

    const s1 = render(wrap(<Card card={sticky1Card} onClick={() => {}} />));
    expect(s1.getByTestId('card-sticky-badge')).toBeTruthy();
    expect(s1.getByText('1')).toBeTruthy();
    s1.unmount();

    // Motherlode Egg (Evo B) must not tell screen readers to avoid matching it.
    const motherlode = render(
      wrap(<Card card={{ ...PLAIN, orchardKind: 'golden_egg', goldenEgg: true, orchardStacks: 2 }} eggStoredStep={110} onClick={() => {}} />)
    );
    const motherlodeLabel = motherlode.getByTestId('card-oval-red-1-solid').props.accessibilityLabel as string;
    expect(motherlodeLabel).toContain('golden motherlode egg');
    expect(motherlodeLabel).toContain('220');
    expect(motherlodeLabel).not.toContain('avoid matching');
    motherlode.unmount();

    const fragileEgg = render(
      wrap(<Card card={{ ...PLAIN, orchardKind: 'golden_egg', goldenEgg: true }} eggStoredStep={0} onClick={() => {}} />)
    );
    expect(fragileEgg.getByTestId('card-oval-red-1-solid').props.accessibilityLabel).toContain('avoid matching');
    fragileEgg.unmount();

    // Replay badge renders CARD_MARKS.replay icon (`lorc/cycle`), and SPOT_STAMPS.echo_well uses Replay (not Echo).
    const replayCard = render(wrap(<Card card={{ ...PLAIN, retriggerCount: 1, stamps: ['retrigger'] }} onClick={() => {}} />));
    expect(replayCard.getByTestId('card-retrigger-badge')).toBeTruthy();
    expect(replayCard.getByText(CARD_MARKS.replay.icon)).toBeTruthy();
    replayCard.unmount();

    expect(CARD_MARKS.coins.one).toBe('a coin card');
    expect(SPOT_STAMPS.echo_well.label).toBe('Replay');
    expect(SPOT_STAMPS.echo_well.icon).toBe(CARD_MARKS.replay.icon);
  });

  it('distinguishes Guillotine Crown / Clockwork Snare lethal traps from 1-heart bombs and fixes Piñata cracked cue vs Sticky', () => {
    const guillotine = render(
      wrap(<Card card={{ ...PLAIN, isTrapBomb: true, lethalTrapKind: 'guillotine_crown', bombCountdownSec: 14 }} onClick={() => {}} />)
    );
    expect(guillotine.getByTestId('card-lethal-trap-badge')).toBeTruthy();
    expect(guillotine.getByText('KO 14s')).toBeTruthy();
    expect(guillotine.queryByTestId('card-trap-bomb-badge')).toBeNull();
    guillotine.unmount();

    const clockwork = render(
      wrap(<Card card={{ ...PLAIN, isTrapBomb: true, lethalTrapKind: 'clockwork_snare', bombCountdownSec: 12 }} onClick={() => {}} />)
    );
    expect(clockwork.getByTestId('card-lethal-trap-badge')).toBeTruthy();
    expect(clockwork.getByText('KO 12s')).toBeTruthy();
    clockwork.unmount();

    expect(CARD_MARKS.lethal_guillotine.on({ ...PLAIN, isTrapBomb: true, lethalTrapKind: 'guillotine_crown' })).toBe(true);
    expect(CARD_MARKS.trap_bomb.on({ ...PLAIN, isTrapBomb: true, lethalTrapKind: 'guillotine_crown' })).toBe(false);
    expect(CARD_MARKS.lethal_clockwork.on({ ...PLAIN, isTrapBomb: true, lethalTrapKind: 'clockwork_snare' })).toBe(true);

    // Piñata excludes honey-drop Sticky badge and visibly transitions from intact (2) to cracked (!).
    const intactPinata = render(
      wrap(<Card card={{ ...PLAIN, bounty: 195, health: 2, stickyCharges: 2 }} onClick={() => {}} />)
    );
    expect(intactPinata.queryByTestId('card-sticky-badge')).toBeNull();
    expect(intactPinata.getByText('+195 (2)')).toBeTruthy();
    intactPinata.unmount();

    const crackedPinata = render(
      wrap(<Card card={{ ...PLAIN, bounty: 195, health: 1, stickyCharges: 1 }} onClick={() => {}} />)
    );
    expect(crackedPinata.queryByTestId('card-sticky-badge')).toBeNull();
    expect(crackedPinata.getByText('+195!')).toBeTruthy();
    crackedPinata.unmount();

    // Corgi Golden Ball renders canonical CARD_MARKS icon + ×4 cue.
    const ball = render(wrap(<Card card={{ ...PLAIN, isGoldenBall: true }} onClick={() => {}} />));
    expect(ball.getByTestId('card-golden-ball-badge')).toBeTruthy();
    expect(ball.getByText('×4')).toBeTruthy();
    ball.unmount();

    // Twin badge & a11y label render on plain cards but are strictly gated off on Steel, Frozen, Crystal, and Wild cards
    const plainTwin = render(wrap(<Card card={{ ...PLAIN, twinOf: 'partner-1' }} onClick={() => {}} />));
    expect(plainTwin.getByTestId('card-twin-badge')).toBeTruthy();
    expect(plainTwin.getByTestId('card-oval-red-1-solid').props.accessibilityLabel).toContain('twin');
    plainTwin.unmount();

    for (const masked of [
      { ...PLAIN, material: 'steel' as const, twinOf: 'partner-1' },
      { ...PLAIN, frozen: 2, twinOf: 'partner-1' },
      { ...PLAIN, isCrystalLocked: true, twinOf: 'partner-1' },
      { ...PLAIN, isWild: true, twinOf: 'partner-1' },
      { ...PLAIN, phantomWildOverlay: true, twinOf: 'partner-1' },
    ]) {
      const maskedView = render(wrap(<Card card={masked} onClick={() => {}} />));
      expect(maskedView.queryByTestId('card-twin-badge')).toBeNull();
      expect(maskedView.getByTestId('card-oval-red-1-solid').props.accessibilityLabel).not.toContain('twin');
      maskedView.unmount();
    }

    // Orchards never match CARD_MARKS.sticky.on or isCardSticky (even with residual legacy sticky stamps/charges).
    for (const orchard of [
      { ...PLAIN, orchardKind: 'greedy_chest' as const, stamps: ['sticky' as const] },
      { ...PLAIN, orchardKind: 'piggy_nest' as const, stamps: ['sticky' as const] },
      { ...PLAIN, orchardKind: 'chrysalis' as const, stickyCharges: 2, health: 2, stamps: ['sticky' as const] },
      { ...PLAIN, orchardKind: 'bonsai' as const, stickyCharges: 1, stamps: ['sticky' as const] },
      { ...PLAIN, goldenEgg: true, stamps: ['sticky' as const] },
    ]) {
      expect(CARD_MARKS.sticky.on(orchard)).toBe(false);
      expect(isCardSticky(orchard)).toBe(false);
      const ov = render(wrap(<Card card={orchard} onClick={() => {}} />));
      expect(ov.queryByTestId('card-sticky-badge')).toBeNull();
      ov.unmount();
    }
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

  it('the words, Deck page, and card target colors agree', () => {
    expect(LAB_EXTRA_WORDS.oil.icon).toBe(CARD_MARKS.oil.icon);
    expect(LAB_EXTRA_WORDS.mine.icon).toBe(CARD_MARKS.mine.icon);
    expect(LAB_EXTRA_WORDS.copy_mark.icon).toBe(CARD_MARKS.copy.icon);
    expect(LAB_EXTRA_WORDS.sticky.icon).toBe(CARD_MARKS.sticky.icon);
    expect(CARD_MARKS.target.bg).toBe('#C93B36');
    expect(CARD_MARKS.twin.icon).toBe('trioevo/twin-seed');
    expect(CARD_MARKS.twin.icon).not.toBe(CARD_MARKS.copy.icon);
    expect(SPOT_MARKS.again.icon).toBe('lorc/return-arrow');
    expect(SPOT_MARKS.again.icon).not.toBe(CARD_MARKS.mirror.icon);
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
    expect(spotsOf('relic:top-banana').view.mirrorSeamActive).toBe(true);
    expect(spotsOf('weapon:golden-goose:B').view.eggStoredStep).toBe(110);
    expect(spotsOf('weapon:link-stone').view.linkMaxHops).toBe(1);
    expect(spotsOf('weapon:link-stone:A').view.linkMaxHops).toBe(2);
    const { run: lethalRun, fight: lethalFight } = startLabFloor(createNeutralLabRun(11));
    const lethalRt = lethalFight as LabFightRuntimeState;
    expect(boardViewOf(lethalRun, {
      ...lethalRt,
      dareRuntime: {
        ...lethalRt.dareRuntime!,
        lethalTrap: { dareId: 'guillotine_crown', slot: 2, cardId: lethalRt.board[2].id, armedAtMs: 0, fuseMs: 25_000, expiresAtMs: 25_000, defusesRequired: 1, defusesCompleted: 0 },
      },
    } as LabFightRuntimeState).lethalTrap?.kind).toBe('guillotine_crown');
    expect(boardViewOf(lethalRun, {
      ...lethalRt,
      dareRuntime: {
        ...lethalRt.dareRuntime!,
        lethalTrap: { dareId: 'clockwork_snare', slot: 3, cardId: lethalRt.board[3].id, armedAtMs: 0, fuseMs: 25_000, expiresAtMs: 25_000, defusesRequired: 1, defusesCompleted: 0 },
      },
    } as LabFightRuntimeState).lethalTrap?.kind).toBe('clockwork_snare');
    const other = spotsOf('weapon:mirror-splitter').view;
    expect([other.hotSlot, other.againSlots, other.usedSlots, other.showBestSpot, other.mirrorSeamActive, other.eggStoredStep]).toEqual([null, undefined, undefined, false, false, 0]);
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
  const TRAP_DEMO_REFS = new Set([
    'relic:tardigrade-shell', 'relic:phoenix-feather', 'relic:nine-lives',
    'dare:bombed_chest', 'dare:guillotine_crown', 'dare:clockwork_snare',
  ]);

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

  it('makes its Match with the card that the item asks for', () => {
    const wrong = refs.filter(ref => { const mark = markWanted(ref), { before, pick } = itemScene(ref)!; return mark && !before.board.some(c => CARD_MARKS[mark].on(c) && pick.some(p => p.id === c.id)); });
    expect(wrong).toEqual([]);
  });

  it('shows nothing of the foe on ordinary cards: only trap/revive demos carry a trap', () => {
    const foes = refs.filter(ref => {
      const board = itemScene(ref)!.before.board;
      if (TRAP_DEMO_REFS.has(ref)) return board.some(c => c.isGleam || c.isGleamCard || c.frozen || c.isCrystalLocked || c.isBrainCard);
      return board.some(c => c.isGleam || c.isGleamCard || c.frozen || c.isCrystalLocked || c.isTrapBomb || c.isTrapSpike || c.isBrainCard);
    });
    expect(foes).toEqual([]);
  });

  it.each([
    ['weapon:mirror-splitter', 'mirror'], ['weapon:oil-canister', 'oil'], ['weapon:proximity-mine', 'mine'], ['craft:craft-prism-3', 'prism'], ['craft:craft-mirror-3', 'copy'], ['craft:craft-time-3', 'clock'],
  ] as const)('%s: names its mark, draws it on every card that has it, and one of them is in the Match', (ref, mark) => {
    jest.useFakeTimers();
    const scene = itemScene(ref)!;
    const { first, picks, inSet, looks } = sceneLook(scene);
    expect(inSet).toContain(mark);
    expect(first).toBe(`This is ${CARD_MARKS[mark].one}.`);
    expect(picks).toMatch(new RegExp(`^You pick 3 cards: a (?:Set|Match) with ${CARD_MARKS[mark].one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}!$`));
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
