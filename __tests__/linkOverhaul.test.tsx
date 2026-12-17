import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BoardLinkTethers, CHAIN_GANG_TETHER_COLOR, LINK_CIRCUIT_PALETTE } from '@/components/BoardLinkTethers';
import Card from '@/components/Card';
import GameBoard from '@/components/GameBoard';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { isCardMarked, isCardSticky } from '@/adventure/engine/cardPredicates';
import { COLLATERAL_DAMAGE } from '@/adventure/engine/fight';
import { createRun, runReducer } from '@/adventure/engine/run';
import { resolveBeatDopamineProfile } from '@/adventure/fx/dopamineMax/eventProfiles';
import { WEAPON_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/weaponProfiles';
import type { AdventureSave, FeatureFlag, FoeDef, LevelRules, RunState } from '@/adventure/types';
import { EVENT_CUE, soundsFor } from '@/audio/fightAudio';
import { hasWeaponArtwork, resolveWeaponArtId } from '@/components/weapons/weaponMeta';
import type { BoardConnection, Card as CardType, Color, Shape } from '@/types';
import { groupConnectionComponents, selectBranchingConnection, selectPositionsToConnect } from '@/utils/connectionUtils';
import { ALL_FEATURES, relic, testLevel, testSave, withWeapons } from './testUtils/adventureFight';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) => ReactActual.createElement(View, { testID: `mock-icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

const mkCard = (id: string, shape: Shape, color: Color, number: 1 | 2 | 3, extra: Partial<CardType> = {}): CardType => ({
  id, shape, color, number, shading: 'solid', selected: false, ...extra,
});
const mkConn = (id: string, positionA: number, positionB: number, createdBy?: string): BoardConnection => ({
  id, positionA, positionB, createdAt: 0, ...(createdBy ? { createdBy } : {}),
});

const deterministicBoard = (): CardType[] => [
  mkCard('c0', 'oval', 'red', 1), mkCard('c1', 'oval', 'red', 2), mkCard('c2', 'oval', 'red', 3),
  mkCard('c3', 'diamond', 'green', 1), mkCard('c4', 'diamond', 'green', 2), mkCard('c5', 'diamond', 'green', 3),
  mkCard('c6', 'squiggle', 'purple', 1), mkCard('c7', 'squiggle', 'purple', 2), mkCard('c8', 'squiggle', 'purple', 3),
  mkCard('c9', 'oval', 'green', 1), mkCard('c10', 'diamond', 'purple', 2), mkCard('c11', 'squiggle', 'red', 3),
];

const startLinkFight = (
  charms: string[] = [],
  equippedEvolutions: Record<string, string> = {},
  opts?: { fighter?: AdventureSave['selectedFighter']; foes?: FoeDef[]; rules?: Partial<LevelRules>; features?: FeatureFlag[]; seed?: number; weaponLevel?: number },
): RunState => {
  const level = testLevel({
    id: '4-5',
    foes: opts?.foes ?? [{ name: 'Link Dummy', hp: 500_000 }],
    rules: { boardSize: 12, timer: 180, attributes: ['shape', 'color', 'number'], ...(opts?.rules ?? {}) },
  });
  const legacyWeaponTiers = Object.fromEntries(charms.map(w => [w, Math.max(0, (opts?.weaponLevel ?? 3) - 1)]));
  const save = testSave({
    selectedFighter: opts?.fighter ?? 'Axolotl',
    stars: { '1-10': 3, '2-10': 3 },
    armory: charms,
    charms,
    legacyWeaponTiers,
    unlockedWeaponEvolutions: Object.values(equippedEvolutions),
    equippedEvolutions,
  });
  return createRun(level, save, { features: new Set(opts?.features ?? ALL_FEATURES), seed: opts?.seed ?? 17 });
};

const matchOnly = (s: RunState, cards: CardType[]): RunState => runReducer(s, { type: 'MATCH', cards });
const replacePending = (s: RunState): RunState =>
  s.status === 'playing' && s.replacing.length > 0 ? runReducer(s, { type: 'REPLACE', ids: [...s.replacing] }) : s;
const matchAndReplace = (s: RunState, cards: CardType[]): RunState => replacePending(matchOnly(s, cards));
const triggerEvo = (s: RunState, weaponId: string): RunState => runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });

describe('Link Weapons Design & Implementation Overhaul', () => {
  it('consumes triggered links on match (zero percolation), records history, and pays COLLATERAL_DAMAGE.connected = 10', () => {
    expect(COLLATERAL_DAMAGE.connected).toBe(10);
    const board = deterministicBoard();
    const base = startLinkFight([], {}, { seed: 23 });
    const link = mkConn('conn-0-4', 0, 4, 'weapon:connector');
    const seeded: RunState = { ...base, board, connections: [link] };

    const after1 = matchOnly(seeded, [board[0], board[1], board[2]]);
    expect(after1.connections).toHaveLength(0);
    expect((after1.destroyedLinksHistory ?? []).some(c => c.id === 'conn-0-4')).toBe(true);
    expect(after1.fightMetrics.linksDestroyed).toBeGreaterThanOrEqual(1);
    expect(after1.synergy.links).toBeGreaterThanOrEqual(1);
    expect(after1.replacing).toContain('c4');
    expect(after1.events.some(e => e.type === 'link_burst' && e.source === 'weapon:connector')).toBe(true);
    expect(after1.log[after1.log.length - 1]?.set?.collateral?.connected).toBe(10);

    // Replace and make a second match touching slot 0 — link must stay consumed (no free re-fire)
    const afterReplace = replacePending(after1);
    const prevEventsLen = afterReplace.events.length;
    const nextBoard = deterministicBoard();
    const after2 = matchAndReplace({ ...afterReplace, board: nextBoard }, [nextBoard[0], nextBoard[1], nextBoard[2]]);
    expect(after2.connections).toHaveLength(0);
    expect(after2.events.slice(prevEventsLen).some(e => e.type === 'link_burst')).toBe(false);
  });

  it('preserves broken-link slots across separate MATCH -> REPLACE actions for Sticky Web and Same-Number Chamber', () => {
    // Sticky Web (web-weaver:silk-snare)
    let stickyRun = triggerEvo(startLinkFight(['web-weaver'], { 'web-weaver': 'web-weaver:silk-snare' }, { seed: 31 }), 'web-weaver');
    const boardA = deterministicBoard();
    stickyRun = {
      ...stickyRun,
      board: boardA,
      connections: [mkConn('ww-0-4', 0, 4, 'weapon:web-weaver')],
    };
    const midSticky = matchOnly(stickyRun, [boardA[0], boardA[1], boardA[2]]);
    expect(midSticky.pendingBrokenLinkSlots).toEqual(expect.arrayContaining([0, 4]));
    const afterSticky = replacePending(midSticky);
    expect(isCardSticky(afterSticky.board[0])).toBe(true);
    expect(isCardMarked(afterSticky.board[0], afterSticky.gear.bounty)).toBe(true);
    expect(isCardSticky(afterSticky.board[4])).toBe(true);
    expect(isCardMarked(afterSticky.board[4], afterSticky.gear.bounty)).toBe(true);

    // Same-Number Chamber (echo-chamber:overclock-web)
    let sameNumRun = triggerEvo(startLinkFight(['echo-chamber'], { 'echo-chamber': 'echo-chamber:overclock-web' }, { seed: 37 }), 'echo-chamber');
    const boardB = deterministicBoard();
    sameNumRun = {
      ...sameNumRun,
      board: boardB,
      connections: [mkConn('ec-0-4', 0, 4, 'weapon:echo-chamber')],
    };
    const midNum = matchOnly(sameNumRun, [boardB[0], boardB[1], boardB[2]]);
    expect(midNum.pendingBrokenLinkSlots).toEqual(expect.arrayContaining([0, 4]));
    const afterNum = replacePending(midNum);
    expect(afterNum.board[0].number).toBe(afterNum.board[4].number);
    expect(afterNum.slotBonus?.[0] ?? 0).toBeGreaterThanOrEqual(2);
    expect(afterNum.slotBonus?.[4] ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('consumes links and chips Sticky linked partners consistently across Blast and Fire destruction', () => {
    // Blast path via destroyCards (cross from matched slot 0 hits column 0 including slot 3, linked to sticky slot 10)
    const boardBlast = deterministicBoard();
    boardBlast[10] = { ...boardBlast[10], health: 2 };
    let blastRun = withWeapons(startLinkFight([], {}, { seed: 41 }), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'cross' } }] },
    ]));
    blastRun = {
      ...blastRun,
      board: boardBlast,
      connections: [mkConn('blast-3-10', 3, 10, 'weapon:connector')],
    };
    const afterBlast = matchAndReplace(blastRun, [boardBlast[0], boardBlast[1], boardBlast[2]]);
    expect(afterBlast.connections).toHaveLength(0);
    // 2-HP Sticky linked partner was chipped by 1 HP (survives on board with wasSticky: true, no longer Sticky)
    expect(afterBlast.board[10].id).toBe('c10');
    expect(isCardSticky(afterBlast.board[10])).toBe(false);
    expect(afterBlast.board[10].wasSticky).toBe(true);
    expect(afterBlast.fightMetrics.linksDestroyed).toBeGreaterThanOrEqual(1);

    // Fire path via burnPendingCards (target: 'neighbors' ignites row 1 including slot 3, never directly igniting sticky slot 9)
    const boardFire = deterministicBoard();
    boardFire[9] = { ...boardFire[9], health: 2 };
    let fireRun = withWeapons(startLinkFight([], {}, { seed: 43 }), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 3, target: 'neighbors' }] },
    ]));
    fireRun = {
      ...fireRun,
      board: boardFire,
      connections: [mkConn('fire-3-9', 3, 9, 'weapon:connector')],
    };
    const afterFire = matchAndReplace(fireRun, [boardFire[0], boardFire[1], boardFire[2]]);
    expect(afterFire.connections).toHaveLength(0);
    expect(afterFire.board[9].id).toBe('c9');
    expect(isCardSticky(afterFire.board[9])).toBe(false);
    expect(afterFire.board[9].wasSticky).toBe(true);
    expect(afterFire.fightMetrics.linksDestroyed).toBeGreaterThanOrEqual(1);
  });

  it('branches Neural Network links into true 3-card chains and falls back cleanly on already-linked sets', () => {
    const existing: BoardConnection[] = [mkConn('c-0-1', 0, 1)];
    const branch = selectBranchingConnection([0, 1], existing, 12, () => 0.1);
    expect(branch).not.toBeNull();
    const [a, b] = branch!;
    expect(a === 0 || a === 1).toBe(true);
    expect(b).not.toBe(0);
    expect(b).not.toBe(1);

    // Resulting component has 3 connected cards
    const grouped = groupConnectionComponents([...existing, mkConn('c-branch', a, b)]);
    expect(new Set(grouped.componentBySlot.values()).size).toBe(1);
    expect(grouped.componentBySlot.get(0)).toBe(grouped.componentBySlot.get(b));

    // When all 3 matched slots are already mutually linked, selectPositionsToConnect bridges outward if boardSize provided
    const saturated: BoardConnection[] = [
      mkConn('c01', 0, 1),
      mkConn('c12', 1, 2),
      mkConn('c02', 0, 2),
    ];
    expect(selectPositionsToConnect([0, 1, 2], saturated)).toBeNull();
    const bridged = selectPositionsToConnect([0, 1, 2], saturated, 12);
    expect(bridged).not.toBeNull();
    expect([0, 1, 2]).toContain(bridged![0]);
    expect([0, 1, 2]).not.toContain(bridged![1]);
  });

  it('scales ALL Link damage sources (collateral, Web Spinner, Neural Network, Circuit Breaker, Chain Gang) by linkDamageMult', () => {
    const board = deterministicBoard();
    const baseRun = startLinkFight(['web-weaver', 'neural-network'], {}, { seed: 51, weaponLevel: 1 });
    const makeCase = (mult: number): RunState => ({
      ...baseRun,
      board: deterministicBoard(),
      connections: [mkConn('scale-0-4', 0, 4, 'weapon:web-weaver')],
      fightScaling: { ...baseRun.fightScaling, linkDamageMult: mult },
    });

    const r1 = matchOnly(makeCase(1), [board[0], board[1], board[2]]);
    const r2 = matchOnly(makeCase(2), [board[0], board[1], board[2]]);

    const burst1 = r1.log[r1.log.length - 1]?.set?.collateral?.connected ?? 0;
    const burst2 = r2.log[r2.log.length - 1]?.set?.collateral?.connected ?? 0;
    expect(burst1).toBe(10);
    expect(burst2).toBe(20);

    // Web Spinner and Neural Network linkDestroyed strikes scale 2× under linkDamageMult = 2
    const hitOf = (state: RunState, weaponId: string) =>
      state.events
        .filter(e => e.type === 'hit' && e.source?.includes(weaponId))
        .reduce((s, e) => s + (e.amount ?? 0), 0);
    const web1 = hitOf(r1, 'web-weaver');
    const web2 = hitOf(r2, 'web-weaver');
    expect(web1).toBeGreaterThan(0);
    expect(web2).toBe(web1 * 2);

    const nn1 = hitOf(r1, 'neural-network');
    const nn2 = hitOf(r2, 'neural-network');
    expect(nn1).toBeGreaterThan(0);
    expect(nn2).toBe(nn1 * 2);

    // Circuit Breaker snapAllLinks also scales by linkDamageMult
    const cbBase = triggerEvo(startLinkFight(['connector'], { connector: 'connector:circuit-breaker' }, { seed: 53 }), 'connector');
    const cbLinks: BoardConnection[] = [
      mkConn('cb1', 6, 7, 'weapon:connector'),
      mkConn('cb2', 8, 9, 'weapon:connector'),
    ];
    const cb1 = matchOnly({ ...cbBase, board: deterministicBoard(), connections: cbLinks, fightScaling: { ...cbBase.fightScaling, linkDamageMult: 1 } }, [board[0], board[1], board[2]]);
    const cb2 = matchOnly({ ...cbBase, board: deterministicBoard(), connections: cbLinks, fightScaling: { ...cbBase.fightScaling, linkDamageMult: 2 } }, [board[0], board[1], board[2]]);
    const snap1 = cb1.events.find(e => e.type === 'links_snapped')?.amount ?? 0;
    const snap2 = cb2.events.find(e => e.type === 'links_snapped')?.amount ?? 0;
    expect(snap1).toBeGreaterThan(0);
    expect(snap2).toBe(snap1 * 2);

    // Chain Gang pair payout scales by linkDamageMult
    const cgBase = startLinkFight(['chain-gang'], {}, { seed: 59, weaponLevel: 1 });
    const cgBoard1 = deterministicBoard();
    cgBoard1[0] = { ...cgBoard1[0], shackle: cgBoard1[1].id };
    cgBoard1[1] = { ...cgBoard1[1], shackle: cgBoard1[0].id };
    const cgConn: BoardConnection[] = [mkConn('cg-0-1', 0, 1, 'weapon:chain-gang')];
    const cg1 = matchOnly({ ...cgBase, board: cgBoard1, connections: cgConn, fightScaling: { ...cgBase.fightScaling, linkDamageMult: 1 } }, [cgBoard1[0], cgBoard1[1], cgBoard1[2]]);
    const cg2 = matchOnly({ ...cgBase, board: cgBoard1, connections: cgConn, fightScaling: { ...cgBase.fightScaling, linkDamageMult: 2 } }, [cgBoard1[0], cgBoard1[1], cgBoard1[2]]);
    const cgRule1 = cg1.events.find(e => e.type === 'rule' && e.text === 'Chain Gang!')?.amount ?? 0;
    const cgRule2 = cg2.events.find(e => e.type === 'rule' && e.text === 'Chain Gang!')?.amount ?? 0;
    expect(cgRule1).toBe(14);
    expect(cgRule2).toBe(28);
  });

  it('purges stale Chain Gang links on pair break (zero permanent link leak) and credits pair snaps to linksDestroyed', () => {
    const cgBase = startLinkFight(['chain-gang'], {}, { seed: 61, weaponLevel: 1 });
    const board = deterministicBoard();
    board[0] = { ...board[0], shackle: board[1].id };
    board[1] = { ...board[1], shackle: board[0].id };
    const state: RunState = {
      ...cgBase,
      board,
      connections: [
        mkConn('cg-active', 0, 1, 'weapon:chain-gang'),
        mkConn('cg-stale-leak', 7, 8, 'weapon:chain-gang'),
      ],
    };

    const afterMatch = matchOnly(state, [board[0], board[1], board[2]]);
    expect(afterMatch.fightMetrics.linksDestroyed).toBeGreaterThanOrEqual(1);
    expect(afterMatch.synergy.links).toBeGreaterThanOrEqual(1);

    const afterReplace = replacePending(afterMatch);
    const chainGangConns = afterReplace.connections.filter(c => c.createdBy === 'weapon:chain-gang');
    expect(chainGangConns.length).toBeLessThanOrEqual(1);
    expect(chainGangConns.some(c => c.id === 'cg-stale-leak')).toBe(false);
  });

  it('renames Echo Chamber -> Chrono Tether while keeping ID, legacy art lookup, distinct audio cues, and bespoke DopamineMax VFX attribution', () => {
    const weapon = getArmoryWeapon('echo-chamber');
    expect(weapon?.id).toBe('echo-chamber');
    expect(weapon?.name).toBe('Chrono Tether');
    expect(hasWeaponArtwork('Chrono Tether')).toBe(true);
    expect(hasWeaponArtwork('Echo Chamber')).toBe(true);
    expect(resolveWeaponArtId('Echo Chamber')).toBe('echo-chamber');

    expect(EVENT_CUE.link).toBe('link');
    expect(EVENT_CUE.link_burst).toBe('linkBurst');
    expect(EVENT_CUE.links_snapped).toBe('linksSnapped');

    const burstSounds = soundsFor(
      [{ id: 1, type: 'hit', amount: 6 }, { id: 2, type: 'link_burst', amount: 12, source: 'weapon:web-weaver' }],
      { weapons: ['web-weaver'], combo: 1 },
    );
    expect(burstSounds.some(s => s.kind === 'cue' && s.name === 'linkBurst')).toBe(true);
    expect(burstSounds.some(s => s.kind === 'sting' && s.weapon === 'web-weaver')).toBe(true);

    // Bespoke DopamineMax VFX profile resolves from event.source instead of defaulting to connector
    const nnProfile = resolveBeatDopamineProfile({ event: { id: 10, type: 'link', source: 'weapon:neural-network' } });
    expect(nnProfile).toBe(WEAPON_DOPAMINE_PROFILES['neural-network']);
    const wwProfile = resolveBeatDopamineProfile({ event: { id: 11, type: 'link_burst', source: 'weapon:web-weaver' } });
    expect(wwProfile).toBe(WEAPON_DOPAMINE_PROFILES['web-weaver']);
  });

  it('renders BoardLinkTethers strictly BEHIND cards (zIndex 0, before card rows) with under-card halos and zero overlays covering cards', () => {
    const cards = deterministicBoard();
    cards[6] = { ...cards[6], shackle: cards[7].id };
    cards[7] = { ...cards[7], shackle: cards[6].id };
    const connections: BoardConnection[] = [
      mkConn('c1', 0, 4, 'weapon:connector'),
      mkConn('c2', 6, 7, 'weapon:chain-gang'),
    ];

    const tetherView = render(
      <BoardLinkTethers
        connections={connections}
        cards={cards}
        selectedSlots={new Set([0])}
        gridW={320}
        gridH={420}
        rowCount={4}
      />,
    );
    const svgNode = tetherView.getByTestId('board-link-tethers');
    expect(svgNode.props.style).toMatchObject({ zIndex: 0 });
    const tree = JSON.stringify(tetherView.toJSON());
    expect(tree).toContain(LINK_CIRCUIT_PALETTE[0]);
    expect(tree).toContain(CHAIN_GANG_TETHER_COLOR);
    // Uses behind-card <Rect> halos + <Path> cords, never <Circle> clasp dots over cards
    expect(tree).toContain('"type":"Rect"');
    expect(tree).not.toContain('"type":"Circle"');

    // Inside GameBoard, board-link-tethers renders BEFORE card-row-0 so cards paint on top
    const boardView = render(
      <GameBoard
        cards={cards}
        connections={connections}
        onMatch={() => {}}
        onInvalidSelection={() => {}}
        isPlayerTurn
        playerStats={{} as never}
        weapons={[]}
      />,
    );
    const grid = boardView.getByTestId('game-board').children[0] as unknown as { props: { onLayout: (e: unknown) => void } };
    fireEvent(grid as never, 'layout', { nativeEvent: { layout: { width: 320, height: 420 } } });
    const boardJson = JSON.stringify(boardView.toJSON());
    const tethersIdx = boardJson.indexOf('"board-link-tethers"');
    const firstRowIdx = boardJson.indexOf('"card-row-0"');
    expect(tethersIdx).toBeGreaterThan(-1);
    expect(firstRowIdx).toBeGreaterThan(tethersIdx);

    // Linked Card renders zero UI overlays covering the card face while preserving linked accessibility label
    const crowdedCard = mkCard('crowded', 'diamond', 'green', 2, {
      marked: true,
      health: 2,
      bonusPoints: 5,
    });
    const cardView = render(
      <Card
        card={crowdedCard}
        onClick={() => {}}
        isConnected
      />,
    );
    expect(cardView.queryByTestId('card-link-badge')).toBeNull();
    expect(cardView.queryByTestId('card-link-preview-ring')).toBeNull();
    expect(cardView.getByLabelText(/linked card/i)).toBeTruthy();
  });
});
