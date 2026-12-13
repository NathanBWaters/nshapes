import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createSpireRun, selectSpireNode, startSpireEncounter } from '@/spire/engine/runState';
import { spireEncounterToLevel, spireRunToVirtualSave } from '@/spire/engine/bridge';
import { createRun } from '@/adventure/engine/run';
import { hydrateSpireRun, loadSpireRun, resetSpireStorage } from '@/spire/save';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireMode from '@/spire/components/SpireMode';
import type { RunState } from '@/adventure/types';
import type { FightTape } from '@/adventure/engine/replay';
import type { CoopPlayerDamageBreakdown, CoopPlayerHighlightStats, CoopPlayerInfo } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import type { SpireClimbHighlights, SpireRun } from '@/spire/types';
import {
  expectIds, makeCoopBreakdown, makeCoopComparison, makeCoopPlayer, noop, spireEndProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('react-native-safe-area-context', () => require('./testUtils/mockPresets').mockSafeAreaContext());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

const mockFighterAvatar = jest.fn();
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: Record<string, unknown>) => {
      mockFighterAvatar(props);
      return <RNText testID={`mock-fighter-${String(props.character)}`}>{String(props.character)}</RNText>;
    },
  };
});
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => true }));
jest.mock('@/audio', () => ({
  sfx: jest.fn(), music: { play: jest.fn(), stop: jest.fn() }, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn(),
  band: { cue: jest.fn(), fighterCall: jest.fn(), playScreenMusic: jest.fn(), releaseScreenMusic: jest.fn(), setLoadoutPreview: jest.fn(), cushion: jest.fn() },
}));

let capturedAdventureOnFinish: ((fightRun: RunState, tape: FightTape) => void) | null = null;
jest.mock('@/adventure/components/AdventureRun', () => {
  const { TouchableOpacity, Text: RNText } = require('react-native');
  return function MockAdventureRun({ onFinish }: { onFinish: (fightRun: RunState, tape: FightTape) => void }) {
    capturedAdventureOnFinish = onFinish;
    return <TouchableOpacity testID="mock-adventure-run-root" onPress={() => {}}><RNText>Mock AdventureRun</RNText></TouchableOpacity>;
  };
});

const MAYA_WARDROBE: WardrobeLoadout = { hat: 'royal_crown', eyewear: 'starburst_shades', neck: 'red_bell_collar', outfit: 'explorer_vest', cape: 'hero_cape', prop: null, eyeStyle: 'default', swatches: { hat: 'sovereign_gold' }, favoriteEmoteId: 'victory_boogie' };
const LEO_WARDROBE: WardrobeLoadout = { hat: 'tiny_green_fedora', eyewear: 'cyber_visor', neck: 'star_bandana', outfit: null, cape: 'jet_pack', prop: null, eyeStyle: 'default', swatches: { hat: 'agent_moss' }, favoriteEmoteId: 'happy_zoomies_spin' };
const KODA_WARDROBE: WardrobeLoadout = { hat: 'wizard_hat', eyewear: 'scholar_glasses', neck: 'striped_fringe_scarf', outfit: 'cozy_hoodie', cape: null, prop: null, eyeStyle: 'default', swatches: { hat: 'astral_indigo' }, favoriteEmoteId: 'counter_stance' };

const makeHighlights = (over: Partial<CoopPlayerHighlightStats>): CoopPlayerHighlightStats => ({
  biggestHit: 1480, biggestHitSource: 'Cluster Charge', fastestSetMs: 1420, maxCombo: 14, maxCleanStreak: 16,
  parries: 10, perfectParries: 5, heals: 4, shields: 8, rainbows: 12, overkillDamage: 1500, mistakes: 0,
  clutchWins: 0, evolutionsForged: 4, topWeaponName: 'Cluster Charge', elapsedMs: 360_000, ...over,
});

function makeCoopVictoryFixture() {
  const base = createSpireRun('Orange Tabby', 2, 4242);
  const climbHighlights: SpireClimbHighlights = {
    floors: [{
      floor: 21, act: 3, enemyName: 'Ancient Dragon', isBoss: true, isElite: false, won: true, damage: 9400,
      biggestHit: 1480, biggestHitSource: 'Cluster Charge', fastestSetMs: 1420, maxCombo: 14, maxCleanStreak: 16,
      parries: 6, perfectParries: 3, heals: 2, shields: 4, rainbows: 5, evolutionsForged: 3, overkillDamage: 880,
      sets: 42, mistakes: 0, elapsedMs: 140_000, lowHpClutch: false,
    }],
    biggestHit: 1480, biggestHitFloor: 21, biggestHitEnemy: 'Ancient Dragon', biggestHitSource: 'Cluster Charge',
    fastestSetMs: 1420, fastestSetFloor: 21, maxCombo: 14, maxCleanStreak: 16, totalParries: 10,
    totalPerfectParries: 5, totalHeals: 4, totalShields: 8, totalRainbows: 12, totalOverkill: 1500,
    totalMistakes: 0, clutchWins: 0, totalEvolutionsForged: 4,
  };
  const run: SpireRun = {
    ...base, phase: 'victory', act: 3, floor: 21, coopPartySize: 3, coopRoomCode: 'STAR',
    stats: { ...base.stats, floorsCleared: 21, bossesWon: 3, totalDamage: 18_450, biggestHit: 1480, peakDpm: 3200, totalSets: 96, parries: 10, perfectParries: 5, evolutionsForged: 4 },
    climbHighlights,
  };
  const coopComparison = makeCoopComparison({
    mode: 'climb', durationMs: 360_000,
    players: [
      { playerId: 'p1', name: 'Maya', fighter: 'Orange Tabby', isLocal: true, totalDamage: 18_450, sets: 96, color: '#F5B800' },
      { playerId: 'p2', name: 'Leo', fighter: 'Sly Fox', isLocal: false, totalDamage: 12_200, sets: 82, color: '#16AA98' },
      { playerId: 'p3', name: 'Koda', fighter: 'Panda', isLocal: false, totalDamage: 8_700, sets: 64, color: '#EC4899' },
    ],
    points: [{ tMs: 0, label: 'Start', byPlayer: { p1: 0, p2: 0, p3: 0 } }, { tMs: 360_000, label: 'Summit', byPlayer: { p1: 18_450, p2: 12_200, p3: 8_700 } }],
  });
  const emptyBd = (dmg: number, headline: string, wardrobe: WardrobeLoadout, highlights: CoopPlayerHighlightStats): CoopPlayerDamageBreakdown =>
    makeCoopBreakdown('Base', dmg, headline, { durationMs: 140_000, sources: [], points: [], weaponLevels: undefined, wardrobe, highlights });
  const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {
    p1: emptyBd(9400, 'Cluster Charge carried the dragon fight', MAYA_WARDROBE, makeHighlights({})),
    p2: emptyBd(6100, 'Lightning Sets', LEO_WARDROBE, makeHighlights({ biggestHit: 790, biggestHitSource: 'Prismatic Ray', fastestSetMs: 1120, maxCombo: 17, maxCleanStreak: 14, parries: 4, perfectParries: 1, heals: 1, shields: 2, rainbows: 9, overkillDamage: 320, evolutionsForged: 2, topWeaponName: 'Prismatic Ray' })),
    p3: emptyBd(4300, 'Iron Parries', KODA_WARDROBE, makeHighlights({ biggestHit: 540, biggestHitSource: 'War Drum', fastestSetMs: 2240, maxCombo: 7, maxCleanStreak: 8, parries: 18, perfectParries: 10, heals: 7, shields: 15, rainbows: 4, overkillDamage: 180, mistakes: 2, clutchWins: 2, evolutionsForged: 2, topWeaponName: 'Mending Charm' })),
  };
  const coopPlayers: CoopPlayerInfo[] = [
    makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Maya', fighter: 'Orange Tabby', ready: true, hearts: 5, maxHearts: 6, combo: 14, rescueNeeded: 0, phaseReady: true, wardrobe: MAYA_WARDROBE, highlights: coopBreakdowns.p1.highlights }),
    makeCoopPlayer({ playerId: 'p2', name: 'Leo', fighter: 'Sly Fox', ready: true, hearts: 4, maxHearts: 5, combo: 17, rescueNeeded: 0, phaseReady: true, wardrobe: LEO_WARDROBE, highlights: coopBreakdowns.p2.highlights }),
    makeCoopPlayer({ playerId: 'p3', name: 'Koda', fighter: 'Panda', ready: true, hearts: 5, maxHearts: 6, combo: 7, rescueNeeded: 0, phaseReady: true, wardrobe: KODA_WARDROBE, highlights: coopBreakdowns.p3.highlights }),
  ];
  return { run, climbHighlights, coopComparison, coopBreakdowns, coopPlayers };
}

const renderCoopEnd = (f: ReturnType<typeof makeCoopVictoryFixture>, extra: Record<string, unknown> = {}) =>
  render(<SpireEndScreen {...spireEndProps(f.run, true, {
    climbHighlights: f.climbHighlights, coopClimbComparison: f.coopComparison, coopBreakdowns: f.coopBreakdowns,
    coopPlayers: f.coopPlayers, coopLocalPlayerId: 'p1', localPlayerName: 'Maya', localWardrobe: MAYA_WARDROBE, ...extra,
  })} />);

describe('Starfall Summit End Screen Recap Wiring & SpireMode Highlight Accumulation', () => {
  beforeEach(() => { jest.clearAllMocks(); capturedAdventureOnFinish = null; resetSpireStorage(); });

  it('renders 3P Co-Op equal-stature crew crest, CREW HONORS card with compliments & ZERO MVP, and switches Highlight Reel <-> Group Photo', () => {
    const screen = renderCoopEnd(makeCoopVictoryFixture());
    expectIds(screen, [
      'spire-victory', 'spire-end-crew-crest', 'spire-end-crest', 'spire-end-awards-card', 'spire-end-crew-tagline',
      'spire-end-award-p1', 'spire-end-award-p2', 'spire-end-award-p3', 'spire-end-rating', 'spire-end-share-card',
      'spire-hero-share-btn', 'spire-hero-video-btn',
    ]);
    expect(screen.getByText('CREW HONORS')).toBeTruthy();
    expect([screen.queryByTestId('spire-end-mvp-card'), screen.queryByText(/\bMVP\b/i)]).toEqual([null, null]);
    expect(screen.getByText(/Your 3-hero crew shattered the Starfall Summit!/i)).toBeTruthy();

    const crestCalls = mockFighterAvatar.mock.calls.map(c => c[0] as Record<string, unknown>);
    const [maya, leo, koda] = [['Orange Tabby', MAYA_WARDROBE], ['Sly Fox', LEO_WARDROBE], ['Panda', KODA_WARDROBE]]
      .map(([character, loadoutOverride]) => crestCalls.find(p => p.character === character && p.loadoutOverride === loadoutOverride));
    expect(maya && leo && koda).toBeTruthy();
    expect(new Set([maya?.size, leo?.size, koda?.size]).size).toBe(1);

    expect([screen.queryByTestId('summit-highlight-reel-modal'), screen.queryByTestId('summit-group-photo-modal')]).toEqual([null, null]);
    fireEvent.press(screen.getByTestId('spire-open-highlight-reel'));
    expect(screen.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(screen.queryByTestId('summit-group-photo-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('summit-reel-open-photo'));
    expect(screen.getByTestId('summit-group-photo-modal')).toBeTruthy();
    expect([screen.queryByTestId('summit-highlight-reel-modal'), screen.queryByText(/SEED ##/)]).toEqual([null, null]);
    expect(screen.getByText(/^SEED #4242 ·/)).toBeTruthy();

    fireEvent.press(screen.getByTestId('summit-photo-back-to-reel'));
    expect(screen.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(screen.queryByTestId('summit-group-photo-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('summit-reel-close'));
    expect(screen.queryByTestId('summit-highlight-reel-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('spire-open-group-photo'));
    expect(screen.getByTestId('summit-group-photo-modal')).toBeTruthy();
  });

  it('upgrades solo SpireEndScreen hero crest with celebrating FighterAvatar & equipped outfit', () => {
    const base = createSpireRun('Sly Fox', 1, 777);
    const soloRun: SpireRun = {
      ...base, phase: 'victory', act: 3, floor: 21,
      stats: { ...base.stats, floorsCleared: 21, totalDamage: 14_200, biggestHit: 920, peakDpm: 2600, totalSets: 88, parries: 9, perfectParries: 4, evolutionsForged: 3 },
    };
    const screen = render(<SpireEndScreen {...spireEndProps(soloRun, true, { localPlayerName: 'Nova', localWardrobe: LEO_WARDROBE })} />);
    expectIds(screen, ['spire-end-solo-crest', 'spire-end-awards-card']);
    expect(screen.getByText('CLIMB HONORS')).toBeTruthy();
    expect(screen.queryByText(/\bMVP\b/i)).toBeNull();

    const avatarCall = mockFighterAvatar.mock.calls.find(c => (c[0] as Record<string, unknown>).character === 'Sly Fox')?.[0] as Record<string, unknown> | undefined;
    expect(avatarCall).toMatchObject({ loadoutOverride: LEO_WARDROBE, emotion: 'victory_proud' });
    expect(Number(avatarCall?.size)).toBeGreaterThanOrEqual(100);
    expect((avatarCall?.emote as { id?: string } | undefined)?.id).toBe('victory_boogie');
  });

  it('accumulates and persists floor highlights onto SpireRun.climbHighlights inside SpireMode.handleBattleFinish', () => {
    let run = createSpireRun('Orange Tabby', 0, 5150);
    const firstBattleNode = run.map.nodes.find(n => n.row === 0 && (n.kind === 'skirmish' || n.kind === 'elite' || n.kind === 'boss'))!;
    expect(firstBattleNode).toBeDefined();
    run = startSpireEncounter(selectSpireNode(run, firstBattleNode.id));
    expect(run.phase).toBe('fight');

    render(<SpireMode initialRun={run} onExit={noop} />);
    expect(capturedAdventureOnFinish).not.toBeNull();

    const level = spireEncounterToLevel(run, run.activeEncounter!);
    const virtualSave = spireRunToVirtualSave(run);
    const baseFightRun = createRun(level, virtualSave, { seed: 5150 });
    const syntheticFightRun: RunState = {
      ...baseFightRun, status: 'won', endReason: 'defeated', foeHp: 0, hearts: 4, totalDamage: 640, biggestHit: 285,
      matches: 14, mistakes: 0, maxCombo: 7, maxCleanStreak: 14, parriesLanded: 3, perfectParriesLanded: 2,
      shields: 2, waveShields: 1, overkillDamage: 120, evolutionsTriggered: 1, forgedEvolutions: ['blast-powder:cluster-charge'],
      elapsedMs: 42_000, realElapsedMs: 42_000, timeLeft: 48,
      log: [{ id: 1, kind: 'set', t: 42_000, damage: 285, label: 'Blast Powder', set: { sinceLastMs: 1380 } as NonNullable<RunState['log'][number]['set']>, lines: [{ type: 'weapon', source: 'Blast Powder', text: 'Blast Powder', amount: 285 }] } as unknown as RunState['log'][number]],
      fightMetrics: { ...baseFightRun.fightMetrics, sets: 14, rainbows: 3, heals: 1, parries: 3, perfectParries: 2, maxCombo: 7, maxCleanStreak: 14, maxSingleHit: 285, maxOverkill: 120, mistakes: 0, evolutionsTriggered: 1 },
    };
    const syntheticTape = { recording: { version: 1, seed: 5150, levelId: level.id, fighter: 'Orange Tabby', actions: [] }, save: virtualSave } as unknown as FightTape;
    act(() => { capturedAdventureOnFinish?.(syntheticFightRun, syntheticTape); });

    const saved = loadSpireRun();
    expect(saved?.climbHighlights).toMatchObject({ biggestHit: 285, fastestSetMs: 1380, maxCombo: 7, totalParries: 3, totalPerfectParries: 2, totalRainbows: 3 });
    expect(saved?.climbHighlights?.floors).toHaveLength(1);
  });

  it('honors initialModal="reel" and initialModal="photo" dev preview shortcuts cleanly', () => {
    const fixture = makeCoopVictoryFixture();
    const reelView = renderCoopEnd(fixture, { initialModal: 'reel' });
    expect(reelView.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(reelView.queryByTestId('summit-group-photo-modal')).toBeNull();

    const photoView = renderCoopEnd(fixture, { initialModal: 'photo' });
    expect(photoView.getByTestId('summit-group-photo-modal')).toBeTruthy();
    expect(photoView.queryByTestId('summit-highlight-reel-modal')).toBeNull();
  });

  it('defensively hydrates legacy saved SpireRuns missing stats.forgedRecipeIds without throwing', () => {
    const legacy = createSpireRun('Orange Tabby', 0, 1337);
    const { forgedRecipeIds: _dropped, ...legacyStats } = legacy.stats;
    void _dropped;
    const hydrated = hydrateSpireRun({ ...legacy, stats: legacyStats });
    expect(hydrated?.stats.forgedRecipeIds).toEqual([]);
  });
});
