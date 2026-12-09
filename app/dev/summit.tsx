import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import { INK } from '@/adventure/components/ui';
import AdventureRun from '@/adventure/components/AdventureRun';
import type { CoopAllyStatus, CoopCombatSession, CoopInboundEvent } from '@/adventure/types';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import { FIGHTERS } from '@/adventure/data/fighters';
import SpireMode from '@/spire/components/SpireMode';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import {
  SPIRE_FIGHT_FEATURES,
  spireEncounterToLevel,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { generateActMap } from '@/spire/engine/mapGen';
import { createSpireRun, MAX_SUMMIT_WEAPONS, selectSpireNode, startSpireEncounter } from '@/spire/engine/runState';
import type { CoopPlayerDamageBreakdown, CoopPlayerInfo } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import type { CoopDamageComparison, SpireClimbHighlights, SpireNodeKind, SpireRun } from '@/spire/types';
import {
  buildSummitEndPreview,
  buildSummitFloorRewardPreview,
  type SummitCrewSize,
  type SummitFloorKind,
} from '@/dev/rewardsStudioData';

function buildDevCoopVictoryPreview(seed: number, ascension: number): {
  run: SpireRun;
  climbHighlights: SpireClimbHighlights;
  coopComparison: CoopDamageComparison;
  coopBreakdowns: Record<string, CoopPlayerDamageBreakdown>;
  coopPlayers: CoopPlayerInfo[];
  localWardrobe: WardrobeLoadout;
} {
  const baseRun = createSpireRun('Orange Tabby', ascension, seed);
  const mayaWardrobe: WardrobeLoadout = {
    hat: 'royal_crown',
    eyewear: 'starburst_shades',
    neck: 'red_bell_collar',
    outfit: 'explorer_vest',
    cape: 'hero_cape',
    prop: null,
    eyeStyle: 'default',
    swatches: {
      hat: 'sovereign_gold',
      eyewear: 'rockstar_gold',
      neck: 'tabby_crimson',
      outfit: 'panda_saddle',
      cape: 'crimson_hero',
    },
    favoriteEmoteId: 'victory_boogie',
  };
  const leoWardrobe: WardrobeLoadout = {
    hat: 'tiny_green_fedora',
    eyewear: 'cyber_visor',
    neck: 'star_bandana',
    outfit: null,
    cape: 'jet_pack',
    prop: null,
    eyeStyle: 'default',
    swatches: {
      hat: 'agent_moss',
      eyewear: 'retro_cyan',
      neck: 'fox_cocoa',
      cape: 'star_ranger',
    },
    favoriteEmoteId: 'happy_zoomies_spin',
  };
  const kodaWardrobe: WardrobeLoadout = {
    hat: 'wizard_hat',
    eyewear: 'scholar_glasses',
    neck: 'striped_fringe_scarf',
    outfit: 'cozy_hoodie',
    cape: null,
    prop: null,
    eyeStyle: 'default',
    swatches: {
      hat: 'astral_indigo',
      eyewear: 'antique_brass',
      neck: 'cranberry_wool',
      outfit: 'sage_fleece',
    },
    favoriteEmoteId: 'counter_stance',
  };

  const climbHighlights: SpireClimbHighlights = {
    floors: [
      {
        floor: 7,
        act: 1,
        enemyName: 'Obsidian Golem',
        isBoss: true,
        isElite: false,
        won: true,
        damage: 4620,
        biggestHit: 640,
        biggestHitSource: 'Blast Powder',
        fastestSetMs: 1840,
        maxCombo: 9,
        maxCleanStreak: 11,
        parries: 3,
        perfectParries: 1,
        heals: 1,
        shields: 2,
        rainbows: 4,
        evolutionsForged: 1,
        overkillDamage: 380,
        sets: 31,
        mistakes: 1,
        elapsedMs: 112_000,
        lowHpClutch: false,
      },
      {
        floor: 14,
        act: 2,
        enemyName: 'Frost Hydra',
        isBoss: true,
        isElite: false,
        won: true,
        damage: 6180,
        biggestHit: 980,
        biggestHitSource: 'Cluster Charge',
        fastestSetMs: 1520,
        maxCombo: 12,
        maxCleanStreak: 14,
        parries: 4,
        perfectParries: 2,
        heals: 2,
        shields: 3,
        rainbows: 5,
        evolutionsForged: 2,
        overkillDamage: 620,
        sets: 34,
        mistakes: 0,
        elapsedMs: 128_000,
        lowHpClutch: false,
      },
      {
        floor: 21,
        act: 3,
        enemyName: 'Ancient Dragon',
        isBoss: true,
        isElite: false,
        won: true,
        damage: 7650,
        biggestHit: 1480,
        biggestHitSource: 'Cluster Charge',
        fastestSetMs: 1420,
        maxCombo: 14,
        maxCleanStreak: 16,
        parries: 5,
        perfectParries: 3,
        heals: 2,
        shields: 4,
        rainbows: 6,
        evolutionsForged: 2,
        overkillDamage: 920,
        sets: 38,
        mistakes: 0,
        elapsedMs: 145_000,
        lowHpClutch: false,
      },
    ],
    biggestHit: 1480,
    biggestHitFloor: 21,
    biggestHitEnemy: 'Ancient Dragon',
    biggestHitSource: 'Cluster Charge',
    fastestSetMs: 1420,
    fastestSetFloor: 21,
    maxCombo: 14,
    maxCleanStreak: 16,
    totalParries: 12,
    totalPerfectParries: 6,
    totalHeals: 5,
    totalShields: 9,
    totalRainbows: 15,
    totalOverkill: 1920,
    totalMistakes: 1,
    clutchWins: 0,
    totalEvolutionsForged: 5,
  };

  const run: SpireRun = {
    ...baseRun,
    phase: 'victory',
    act: 3,
    floor: 21,
    endless: false,
    hearts: 5,
    maxHearts: 6,
    coins: 310,
    coopPartySize: 3,
    coopRoomCode: 'STAR',
    weapons: ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'],
    weaponLevels: {
      'blast-powder': 4,
      'prismatic-ray': 3,
      'rainbow-charm': 3,
      'amplifier-coil': 2,
      'mending-charm': 2,
      'mirror-shard': 2,
    },
    weaponStarforge: {
      'blast-powder': 1,
    },
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'mending-charm': 'mending-charm:immortal-bloom',
    },
    awakenedEvoIds: ['blast-powder:cluster-charge', 'mending-charm:immortal-bloom'],
    skillNodes: ['tabby-0-1', 'tabby-0-2', 'tabby-1-1'],
    stats: {
      ...baseRun.stats,
      floorsCleared: 21,
      skirmishesWon: 10,
      elitesWon: 4,
      bossesWon: 3,
      totalDamage: 18_450,
      biggestHit: 1480,
      peakDpm: 3240,
      totalSets: 103,
      parries: 12,
      perfectParries: 6,
      evolutionsForged: 5,
      coinsSpent: 520,
      eventsResolved: 3,
      lastFightTimeLeftSec: 34,
    },
    climbHighlights,
  };

  const coopComparison: CoopDamageComparison = {
    mode: 'climb',
    durationMs: 385_000,
    players: [
      {
        playerId: 'p1-maya',
        name: 'Maya',
        fighter: 'Orange Tabby',
        isLocal: true,
        totalDamage: 18_450,
        sets: 103,
        color: '#F5B800',
      },
      {
        playerId: 'p2-leo',
        name: 'Leo',
        fighter: 'Sly Fox',
        isLocal: false,
        totalDamage: 12_680,
        sets: 88,
        color: '#16AA98',
      },
      {
        playerId: 'p3-koda',
        name: 'Koda',
        fighter: 'Panda',
        isLocal: false,
        totalDamage: 8_920,
        sets: 66,
        color: '#EC4899',
      },
    ],
    points: [
      { tMs: 0, label: 'Start', byPlayer: { 'p1-maya': 0, 'p2-leo': 0, 'p3-koda': 0 } },
      { tMs: 112_000, label: 'Act 1', byPlayer: { 'p1-maya': 4620, 'p2-leo': 3540, 'p3-koda': 2480 } },
      { tMs: 240_000, label: 'Act 2', byPlayer: { 'p1-maya': 10_800, 'p2-leo': 7890, 'p3-koda': 5640 } },
      { tMs: 385_000, label: 'Summit', byPlayer: { 'p1-maya': 18_450, 'p2-leo': 12_680, 'p3-koda': 8_920 } },
    ],
  };

  const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {
    'p1-maya': {
      totalDamage: 7650,
      durationMs: 145_000,
      xAxisMode: 'time',
      headline: 'Cluster Charge detonated the Ancient Dragon',
      sources: [
        {
          id: 'blast-powder',
          name: 'Cluster Charge',
          kind: 'evolution',
          weaponId: 'blast-powder',
          icon: 'lorc/fireball',
          color: '#F5B800',
          totalDamage: 4820,
          share: 0.63,
          hits: 14,
          biggestHit: 1480,
          cumulative: [0, 1200, 3100, 4820],
        },
        {
          id: 'war-drum',
          name: 'War Drum',
          kind: 'weapon',
          weaponId: 'war-drum',
          icon: 'lorc/drum',
          color: '#FB923C',
          totalDamage: 2830,
          share: 0.37,
          hits: 24,
          biggestHit: 460,
          cumulative: [0, 820, 1890, 2830],
        },
      ],
      points: [
        { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 48_000, label: '48s', totalCumulative: 2020, stepDamage: 2020, peakSourceId: 'blast-powder' },
        { tMs: 96_000, label: '1:36', totalCumulative: 4990, stepDamage: 2970, peakSourceId: 'blast-powder' },
        { tMs: 145_000, label: '2:25', totalCumulative: 7650, stepDamage: 2660, peakSourceId: 'blast-powder', callout: '1.48K Nuke!' },
      ],
      crescendoBeats: [],
      weaponLevels: {
        'blast-powder': 4,
        'prismatic-ray': 3,
        'rainbow-charm': 3,
        'amplifier-coil': 2,
        'mending-charm': 2,
        'mirror-shard': 2,
      },
      equippedEvolutions: {
        'blast-powder': 'blast-powder:cluster-charge',
        'mending-charm': 'mending-charm:immortal-bloom',
      },
      wardrobe: mayaWardrobe,
      highlights: {
        biggestHit: 1480,
        biggestHitSource: 'Cluster Charge',
        fastestSetMs: 1420,
        maxCombo: 14,
        maxCleanStreak: 16,
        parries: 12,
        perfectParries: 6,
        heals: 5,
        shields: 9,
        rainbows: 15,
        overkillDamage: 1920,
        mistakes: 1,
        clutchWins: 0,
        evolutionsForged: 5,
        topWeaponName: 'Cluster Charge',
        elapsedMs: 385_000,
      },
    },
    'p2-leo': {
      totalDamage: 5420,
      durationMs: 145_000,
      xAxisMode: 'time',
      headline: 'Non-stop speed chains kept the boss staggered',
      sources: [
        {
          id: 'prismatic-ray',
          name: 'Prismatic Ray',
          kind: 'weapon',
          weaponId: 'prismatic-ray',
          icon: 'lorc/lightning-helix',
          color: '#16AA98',
          totalDamage: 3560,
          share: 0.66,
          hits: 19,
          biggestHit: 820,
          cumulative: [0, 960, 2240, 3560],
        },
        {
          id: 'snowball',
          name: 'Snowball',
          kind: 'weapon',
          weaponId: 'snowball',
          icon: 'lorc/snowflake-2',
          color: '#38BDF8',
          totalDamage: 1860,
          share: 0.34,
          hits: 16,
          biggestHit: 340,
          cumulative: [0, 520, 1210, 1860],
        },
      ],
      points: [
        { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 48_000, label: '48s', totalCumulative: 1480, stepDamage: 1480, peakSourceId: 'prismatic-ray' },
        { tMs: 96_000, label: '1:36', totalCumulative: 3450, stepDamage: 1970, peakSourceId: 'prismatic-ray' },
        { tMs: 145_000, label: '2:25', totalCumulative: 5420, stepDamage: 1970, peakSourceId: 'prismatic-ray' },
      ],
      crescendoBeats: [],
      weaponLevels: { 'prismatic-ray': 4, snowball: 3, 'war-drum': 3, 'chrono-shard': 2 },
      equippedEvolutions: { 'prismatic-ray': 'prismatic-ray:sweep-beam' },
      wardrobe: leoWardrobe,
      highlights: {
        biggestHit: 820,
        biggestHitSource: 'Prismatic Ray',
        fastestSetMs: 1120,
        maxCombo: 16,
        maxCleanStreak: 15,
        parries: 5,
        perfectParries: 2,
        heals: 1,
        shields: 3,
        rainbows: 11,
        overkillDamage: 480,
        mistakes: 0,
        clutchWins: 0,
        evolutionsForged: 3,
        topWeaponName: 'Prismatic Ray',
        elapsedMs: 385_000,
      },
    },
    'p3-koda': {
      totalDamage: 3840,
      durationMs: 145_000,
      xAxisMode: 'time',
      headline: 'Golden Parries shut down every dragon breath',
      sources: [
        {
          id: 'war-drum',
          name: 'Aegis Ward',
          kind: 'weapon',
          weaponId: 'mending-charm',
          icon: 'lorc/checked-shield',
          color: '#EC4899',
          totalDamage: 3840,
          share: 1,
          hits: 18,
          biggestHit: 610,
          cumulative: [0, 1080, 2410, 3840],
        },
      ],
      points: [
        { tMs: 0, label: '0s', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
        { tMs: 48_000, label: '48s', totalCumulative: 1080, stepDamage: 1080, peakSourceId: 'war-drum' },
        { tMs: 96_000, label: '1:36', totalCumulative: 2410, stepDamage: 1330, peakSourceId: 'war-drum' },
        { tMs: 145_000, label: '2:25', totalCumulative: 3840, stepDamage: 1430, peakSourceId: 'war-drum' },
      ],
      crescendoBeats: [],
      weaponLevels: { 'mending-charm': 4, 'rally-horn': 3, 'clarity-lens': 2 },
      equippedEvolutions: { 'mending-charm': 'mending-charm:immortal-bloom' },
      wardrobe: kodaWardrobe,
      highlights: {
        biggestHit: 610,
        biggestHitSource: 'Aegis Counter',
        fastestSetMs: 2150,
        maxCombo: 8,
        maxCleanStreak: 9,
        parries: 18,
        perfectParries: 11,
        heals: 7,
        shields: 16,
        rainbows: 6,
        overkillDamage: 240,
        mistakes: 2,
        clutchWins: 2,
        evolutionsForged: 2,
        topWeaponName: 'Mending Charm',
        elapsedMs: 385_000,
      },
    },
  };

  const now = Date.now();
  const coopPlayers: CoopPlayerInfo[] = [
    {
      playerId: 'p1-maya',
      role: 'host',
      name: 'Maya',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 5,
      maxHearts: 6,
      combo: 14,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      build: {
        fighter: 'Orange Tabby',
        act: 3,
        floor: 21,
        hearts: 5,
        maxHearts: 6,
        coins: 310,
        weapons: ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'],
        weaponLevels: {
          'blast-powder': 4,
          'prismatic-ray': 3,
          'rainbow-charm': 3,
          'amplifier-coil': 2,
          'mending-charm': 2,
          'mirror-shard': 2,
        },
        weaponStarforge: { 'blast-powder': 1 },
        equippedEvolutions: {
          'blast-powder': 'blast-powder:cluster-charge',
          'mending-charm': 'mending-charm:immortal-bloom',
        },
        awakenedEvoIds: ['blast-powder:cluster-charge', 'mending-charm:immortal-bloom'],
        skillNodes: ['tabby-0-1', 'tabby-0-2', 'tabby-1-1'],
        wardrobe: mayaWardrobe,
        highlights: coopBreakdowns['p1-maya'].highlights,
      },
      wardrobe: mayaWardrobe,
      highlights: coopBreakdowns['p1-maya'].highlights,
    },
    {
      playerId: 'p2-leo',
      role: 'guest',
      name: 'Leo',
      fighter: 'Sly Fox',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 4,
      maxHearts: 5,
      combo: 16,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      build: {
        fighter: 'Sly Fox',
        act: 3,
        floor: 21,
        hearts: 4,
        maxHearts: 5,
        coins: 240,
        weapons: ['prismatic-ray', 'snowball', 'war-drum', 'chrono-shard'],
        weaponLevels: { 'prismatic-ray': 4, snowball: 3, 'war-drum': 3, 'chrono-shard': 2 },
        equippedEvolutions: { 'prismatic-ray': 'prismatic-ray:sweep-beam' },
        awakenedEvoIds: ['prismatic-ray:sweep-beam'],
        skillNodes: [],
        wardrobe: leoWardrobe,
        highlights: coopBreakdowns['p2-leo'].highlights,
      },
      wardrobe: leoWardrobe,
      highlights: coopBreakdowns['p2-leo'].highlights,
    },
    {
      playerId: 'p3-koda',
      role: 'guest',
      name: 'Koda',
      fighter: 'Panda',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 5,
      maxHearts: 6,
      combo: 8,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      build: {
        fighter: 'Panda',
        act: 3,
        floor: 21,
        hearts: 5,
        maxHearts: 6,
        coins: 195,
        weapons: ['mending-charm', 'rally-horn', 'clarity-lens'],
        weaponLevels: { 'mending-charm': 4, 'rally-horn': 3, 'clarity-lens': 2 },
        equippedEvolutions: { 'mending-charm': 'mending-charm:immortal-bloom' },
        awakenedEvoIds: ['mending-charm:immortal-bloom'],
        skillNodes: [],
        wardrobe: kodaWardrobe,
        highlights: coopBreakdowns['p3-koda'].highlights,
      },
      wardrobe: kodaWardrobe,
      highlights: coopBreakdowns['p3-koda'].highlights,
    },
  ];

  return {
    run,
    climbHighlights,
    coopComparison,
    coopBreakdowns,
    coopPlayers,
    localWardrobe: mayaWardrobe,
  };
}

/** Deterministic Co-Op fight harness for `/dev/summit?view=coop-fight` & `view=coop-fight-3p` motion captures. */
function DevCoopFightPreview({
  fighter,
  seed,
  ascension,
  squad3p,
  onExit,
}: {
  fighter: CharacterName;
  seed: number;
  ascension: number;
  squad3p: boolean;
  onExit: () => void;
}) {
  const partySize = squad3p ? 3 : 2;
  const setup = useMemo(() => {
    let base = createSpireRun(fighter, ascension, seed);
    base = {
      ...base,
      coopPartySize: partySize,
      coopRoomCode: 'FX42',
      weapons: ['blast-powder', 'war-drum', 'snowball'],
      weaponLevels: { 'blast-powder': 2, 'war-drum': 2, snowball: 2 },
    };
    const firstNode = base.map.nodes.find(n => n.row === 0);
    if (firstNode) {
      base = selectSpireNode(base, firstNode.id);
      base = startSpireEncounter(base);
    }
    const enc = base.activeEncounter!;
    const level = spireEncounterToLevel(base, enc, { coopPartySize: partySize });
    // Give the shared foe plenty of HP so repeated ally volleys can be inspected cleanly
    const boostedLevel = {
      ...level,
      foes: level.foes.map(f => ({ ...f, hp: Math.max(f.hp, 420) })),
    };
    const save = spireRunToVirtualSave(base);
    const overrides = { ...spireRunOverrides(base), isCoop: true };
    const bossMaxHp = boostedLevel.foes[0]?.hp ?? 420;
    return { run: base, level: boostedLevel, save, overrides, bossMaxHp, enc };
  }, [fighter, ascension, seed, partySize]);

  const [sharedBossHp, setSharedBossHp] = useState(setup.bossMaxHp);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [allyCombo, setAllyCombo] = useState(3);
  const [ally2Combo, setAlly2Combo] = useState(2);
  const seqRef = useRef(0);

  const allies = useMemo<CoopAllyStatus[]>(() => {
    const fox: CoopAllyStatus = {
      playerId: 'ally-fox',
      fighter: 'Sly Fox',
      name: 'Fox',
      hearts: 5,
      maxHearts: 5,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      connected: true,
      combo: allyCombo,
    };
    if (!squad3p) return [fox];
    const penguin: CoopAllyStatus = {
      playerId: 'ally-penguin',
      fighter: 'Emperor Penguin',
      name: 'Penguin',
      hearts: 5,
      maxHearts: 5,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      connected: true,
      combo: ally2Combo,
    };
    return [fox, penguin];
  }, [squad3p, allyCombo, ally2Combo]);

  const triggerAllyEvent = useCallback(
    (opts?: {
      kind?: 'ally_hit' | 'cross_parry';
      amount?: number;
      isRainbow?: boolean;
      isBig?: boolean;
      allyPlayerId?: string;
      allyName?: string;
      vfxSource?: string;
      perfect?: boolean;
    }) => {
      const id = `dev-coop-${++seqRef.current}`;
      const allyId = opts?.allyPlayerId ?? 'ally-fox';
      const allyName = opts?.allyName ?? (allyId === 'ally-penguin' ? 'Penguin' : 'Fox');
      if (opts?.kind === 'cross_parry') {
        setInboundEvents(prev => [
          ...prev.slice(-24),
          {
            id,
            kind: 'cross_parry',
            perfect: Boolean(opts.perfect),
            staggerMs: 4500,
            allyPlayerId: allyId,
            allyName,
          },
        ]);
        return;
      }
      const dmg = Math.max(1, Math.round(opts?.amount ?? 42));
      if (allyId === 'ally-penguin') setAlly2Combo(c => c + 1);
      else setAllyCombo(c => c + 1);
      setSharedBossHp(prev => Math.max(10, prev - dmg));
      setInboundEvents(prev => [
        ...prev.slice(-24),
        {
          id,
          kind: 'ally_hit',
          amount: dmg,
          allyPlayerId: allyId,
          allyName,
          isRainbow: Boolean(opts?.isRainbow),
          isBig: opts?.isBig ?? (dmg >= 50 || Boolean(opts?.isRainbow)),
          ...(opts?.vfxSource ? { vfxSource: opts.vfxSource } : {}),
        },
      ]);
    },
    []
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const win = window as unknown as {
      __nshapesCoopTrigger?: typeof triggerAllyEvent;
    };
    win.__nshapesCoopTrigger = triggerAllyEvent;
    return () => {
      if (win.__nshapesCoopTrigger === triggerAllyEvent) {
        delete win.__nshapesCoopTrigger;
      }
    };
  }, [triggerAllyEvent]);

  const coopSession = useMemo<CoopCombatSession>(
    () => ({
      state: {
        allyFighter: 'Sly Fox',
        allyName: squad3p ? 'your allies' : 'Fox',
        allyHearts: 5,
        allyMaxHearts: 5,
        allyCaged: false,
        allyRescueProgress: 0,
        allyRescueNeeded: 3,
        allyConnected: true,
        allyCombo,
        ...(squad3p ? { allies } : {}),
        giftCharge: 1,
        giftChargeMax: 3,
        localCaged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        sharedBossHp,
        sharedBossMaxHp: setup.bossMaxHp,
        sharedOutcome: 'playing',
        inboundEvents,
      },
      callbacks: {
        onDealDamage: ({ amount }) => {
          setSharedBossHp(prev => Math.max(10, prev - Math.max(0, Math.round(amount))));
        },
        onParryLanded: () => {},
        onSynergyDelta: () => {},
        onHeartStateChange: () => {},
        onBoardCounterStatus: () => {},
        onSendGift: () => {},
        onSendEmote: () => {},
      },
    }),
    [squad3p, allyCombo, allies, sharedBossHp, setup.bossMaxHp, inboundEvents]
  );

  return (
    <View style={{ flex: 1 }} testID="dev-coop-fight-preview">
      <AdventureRun
        level={setup.level}
        save={setup.save}
        seed={seed}
        coopSession={coopSession}
        runOverrides={setup.overrides}
        featuresOverride={new Set(SPIRE_FIGHT_FEATURES)}
        initialIsRetry
        effects
        onFinish={onExit}
        onQuit={onExit}
        onRestart={() => {}}
        onCoachMarkSeen={() => {}}
        chrome={{
          statusBanner: {
            icon: 'lorc/two-shadows',
            text: `${partySize}P FX42 · Floor 1 · Battle`,
            testID: 'run-spire-bar',
          },
          pauseSubtitle: `Floor 1 · ${setup.enc.name}`,
          alwaysShowHudStats: true,
          allowRestart: false,
          requireKnockoutToWin: true,
          starlessVictory: true,
          isEliteEncounter: false,
          quitLabel: 'Leave Co-Op Climb',
        }}
      />
    </View>
  );
}

/**
 * Dev Starfall Summit Studio (/dev/summit; aliased at /dev/spire)
 *
 * URL params:
 * - ?view=victory-coop        — jump straight into a 3-fighter Co-Op Summit Victory screen
 * - ?view=victory-coop-reel   — open straight into the 3P Co-Op Summit Highlight Reel modal
 * - ?view=victory-coop-photo  — open straight into the 3P Co-Op Summit Group Photo Studio modal
 * - ?start=true       — jump straight onto the Act map with a fresh climb
 * - ?act=1|2|3        — start in Act 1, 2, or 3 (default 1)
 * - ?fight=true       — enter the Act's opening battle immediately
 * - ?room=shop|campfire|event|treasure — jump directly into a specific room
 * - ?fullBelt=true    — populate all 6 weapon slots to test 6/6 swap UX
 * - ?weapons=a,b,...  — equip exact weapon ids (up to 6)
 * - ?evo=true         — boost evolution charge speed & duration so Evolutions ignite quickly
 * - ?fighter=Sly+Fox  — fighter name (default Orange Tabby)
 * - ?ascension=0..20  — ascension tier (default 0)
 * - ?seed=12345       — deterministic seed
 * - ?autoplay=true    — board plays itself inside battles
 */
export default function DevSummit() {
  const params = useLocalSearchParams<{
    view?: string;
    start?: string;
    act?: string;
    fight?: string;
    room?: string;
    fullBelt?: string;
    weapons?: string;
    evo?: string;
    fighter?: string;
    ascension?: string;
    seed?: string;
    autoplay?: string;
    guides?: string;
  }>();
  const spotlight = useSpotlightOptional();
  const setSpotlightAuto = spotlight?.setAutoEnabled;
  const dismissSpotlight = spotlight?.dismissTransient;
  const devGuidesOn = params.guides === 'true' || params.guides === '1';

  useEffect(() => {
    if (!setSpotlightAuto || !dismissSpotlight) return;
    if (devGuidesOn) {
      SpotlightStorage.resetAll();
      setSpotlightAuto(true);
    } else {
      setSpotlightAuto(false);
    }
    return () => {
      dismissSpotlight();
      setSpotlightAuto(true);
    };
  }, [setSpotlightAuto, dismissSpotlight, devGuidesOn]);

  const rawFighter = params.fighter ? normalizeFighterName(params.fighter.trim()) : undefined;
  const fighter = (
    (rawFighter && FIGHTERS.find(f => f.name.toLowerCase() === rawFighter.toLowerCase())?.name) ??
    'Orange Tabby'
  ) as CharacterName;
  const ascension = Number.isFinite(Number(params.ascension)) ? Math.max(0, Number(params.ascension)) : 0;
  const seed = Number.isFinite(Number(params.seed)) ? Number(params.seed) : 4242;
  const actNum = Number.isFinite(Number(params.act)) ? Math.max(1, Math.min(3, Math.round(Number(params.act)))) : 1;

  const isCoopFightView =
    params.view === 'coop-fight' || params.view === 'coop-fight-3p';
  const isCoopVictoryView =
    params.view === 'victory-coop' ||
    params.view === 'victory-coop-reel' ||
    params.view === 'victory-coop-photo';

  const insets = useSafeAreaInsets();
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [quickPreview, setQuickPreview] = useState<
    | null
    | { kind: 'end'; victory: boolean; crewSize: SummitCrewSize; initialModal?: 'reel' | 'photo' | null; key: number }
    | { kind: 'floor'; floorKind: SummitFloorKind; key: number }
  >(null);

  const coopVictoryPreview = useMemo(
    () => (isCoopVictoryView ? buildDevCoopVictoryPreview(seed, ascension) : null),
    [isCoopVictoryView, seed, ascension],
  );

  const quickEndPreview = useMemo(
    () =>
      quickPreview?.kind === 'end'
        ? buildSummitEndPreview({
            victory: quickPreview.victory,
            crewSize: quickPreview.crewSize,
            fighter,
            seed,
            ascension,
          })
        : null,
    [quickPreview, fighter, seed, ascension],
  );

  const quickFloorPreview = useMemo(
    () =>
      quickPreview?.kind === 'floor'
        ? buildSummitFloorRewardPreview({ kind: quickPreview.floorKind, fighter, seed })
        : null,
    [quickPreview, fighter, seed],
  );

  const hideFloatingSwitcher =
    isCoopFightView ||
    params.view === 'victory-coop-reel' ||
    params.view === 'victory-coop-photo';

  const renderDevTopBar = () => {
    if (hideFloatingSwitcher) return null;
    return (
      <View
        style={[devSt.topStripWrap, { paddingTop: Math.max(5, insets.top + 3) }]}
        testID="summit-dev-switcher"
      >
        <View style={devSt.topStripRow}>
          <View style={devSt.topStripLeft}>
            <Icon name="lorc/gear-hammer" size={12} color={COLORS.actionYellow} noShadow />
            <Text style={devSt.topStripLabel} numberOfLines={1}>
              {quickPreview?.kind === 'end'
                ? `SUMMIT DEV · ${quickPreview.crewSize}P ${quickPreview.victory ? 'WIN' : 'LOSS'}`
                : quickPreview?.kind === 'floor'
                  ? `SUMMIT DEV · ${quickPreview.floorKind.toUpperCase()}`
                  : 'SUMMIT DEV'}
            </Text>
          </View>
          <View style={devSt.topStripActions}>
            {quickPreview && (
              <TouchableOpacity
                testID="summit-dev-bar-live"
                onPress={() => {
                  setQuickPreview(null);
                  setDevMenuOpen(false);
                }}
                style={devSt.miniChip}
                activeOpacity={0.85}
              >
                <Text style={devSt.miniChipText}>Live</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              testID="summit-dev-switcher-toggle"
              onPress={() => setDevMenuOpen(v => !v)}
              style={[devSt.pill, devMenuOpen && devSt.pillOpen]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={devMenuOpen ? 'Close Summit dev switcher' : 'Open Summit dev switcher'}
            >
              <Text style={[devSt.pillText, devMenuOpen && devSt.pillTextOpen]}>
                {devMenuOpen ? 'HIDE ▴' : 'QUICK JUMP ▾'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {devMenuOpen && (
          <View style={devSt.panel} testID="summit-dev-switcher-panel">
            <View style={devSt.panelHead}>
              <Text style={devSt.panelTitle}>SUMMIT QUICK JUMP</Text>
              <TouchableOpacity onPress={() => setDevMenuOpen(false)} style={devSt.closeBtn}>
                <Text style={devSt.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
            <View style={devSt.panelBody}>
              <Text style={devSt.section}>VICTORY &amp; DEFEAT (1P–8P)</Text>
              <View style={devSt.chipRow}>
                {([1, 2, 3, 4, 6, 8] as const).map(sz => (
                  <TouchableOpacity
                    key={sz}
                    testID={`summit-dev-win-${sz}p`}
                    style={[
                      devSt.chip,
                      quickPreview?.kind === 'end' && quickPreview.victory && quickPreview.crewSize === sz && devSt.chipOn,
                    ]}
                    onPress={() => {
                      setQuickPreview(prev => ({
                        kind: 'end',
                        victory: true,
                        crewSize: sz,
                        initialModal: null,
                        key: (prev?.key ?? 0) + 1,
                      }));
                      setDevMenuOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        devSt.chipText,
                        quickPreview?.kind === 'end' && quickPreview.victory && quickPreview.crewSize === sz && devSt.chipTextOn,
                      ]}
                    >
                      {sz === 1 ? 'Solo 1P' : `${sz}P Win`}
                    </Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity
                  testID="summit-dev-defeat"
                  style={[
                    devSt.chip,
                    quickPreview?.kind === 'end' && !quickPreview.victory && devSt.chipOn,
                  ]}
                  onPress={() => {
                    setQuickPreview(prev => ({
                      kind: 'end',
                      victory: false,
                      crewSize: prev?.kind === 'end' ? prev.crewSize : 3,
                      initialModal: null,
                      key: (prev?.key ?? 0) + 1,
                    }));
                    setDevMenuOpen(false);
                  }}
                >
                  <Text
                    style={[
                      devSt.chipText,
                      quickPreview?.kind === 'end' && !quickPreview.victory && devSt.chipTextOn,
                    ]}
                  >
                    Defeat
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={devSt.section}>HIGHLIGHT REEL &amp; CREW PHOTO</Text>
              <View style={devSt.chipRow}>
                <TouchableOpacity
                  testID="summit-dev-open-reel"
                  style={[devSt.chip, devSt.chipPrimary]}
                  onPress={() => {
                    setQuickPreview(prev => ({
                      kind: 'end',
                      victory: true,
                      crewSize: prev?.kind === 'end' ? prev.crewSize : 3,
                      initialModal: 'reel',
                      key: (prev?.key ?? 0) + 1,
                    }));
                    setDevMenuOpen(false);
                  }}
                >
                  <Text style={devSt.chipTextOn}>Highlight Reel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="summit-dev-open-photo"
                  style={[devSt.chip, devSt.chipPrimary]}
                  onPress={() => {
                    setQuickPreview(prev => ({
                      kind: 'end',
                      victory: true,
                      crewSize: prev?.kind === 'end' ? prev.crewSize : 3,
                      initialModal: 'photo',
                      key: (prev?.key ?? 0) + 1,
                    }));
                    setDevMenuOpen(false);
                  }}
                >
                  <Text style={devSt.chipTextOn}>Crew Photo</Text>
                </TouchableOpacity>
              </View>

              <Text style={devSt.section}>FLOOR REWARD SCREENS</Text>
              <View style={devSt.chipRow}>
                {(['skirmish', 'elite', 'boss'] as const).map(fk => (
                  <TouchableOpacity
                    key={fk}
                    testID={`summit-dev-floor-${fk}`}
                    style={[
                      devSt.chip,
                      quickPreview?.kind === 'floor' && quickPreview.floorKind === fk && devSt.chipOn,
                    ]}
                    onPress={() => {
                      setQuickPreview(prev => ({
                        kind: 'floor',
                        floorKind: fk,
                        key: (prev?.key ?? 0) + 1,
                      }));
                      setDevMenuOpen(false);
                    }}
                  >
                    <Text
                      style={[
                        devSt.chipText,
                        quickPreview?.kind === 'floor' && quickPreview.floorKind === fk && devSt.chipTextOn,
                      ]}
                    >
                      {fk === 'boss' ? 'Act Boss' : fk === 'elite' ? 'Elite' : 'Skirmish'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={devSt.chipRow}>
                {quickPreview && (
                  <TouchableOpacity
                    testID="summit-dev-back-live"
                    style={devSt.chip}
                    onPress={() => {
                      setQuickPreview(null);
                      setDevMenuOpen(false);
                    }}
                  >
                    <Text style={devSt.chipText}>← Live Climb</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  testID="summit-dev-open-rewards-studio"
                  style={[devSt.chip, devSt.chipPrimary]}
                  onPress={() => {
                    setDevMenuOpen(false);
                    router.push('/dev/rewards' as Href);
                  }}
                >
                  <Text style={devSt.chipTextOn}>Full Rewards Studio →</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
    );
  };

  if (quickEndPreview && quickPreview?.kind === 'end') {
    return (
      <View style={devSt.pageRoot}>
        {renderDevTopBar()}
        <View style={devSt.stage}>
          <SpireEndScreen
            key={`quick-end-${quickPreview.key}`}
            run={quickEndPreview.run}
            victory={quickEndPreview.victory}
            lastFight={null}
            climbHighlights={quickEndPreview.climbHighlights}
            coopClimbComparison={quickEndPreview.coopComparison}
            coopBreakdowns={quickEndPreview.coopBreakdowns}
            coopPlayers={quickEndPreview.coopPlayers}
            coopLocalPlayerId={quickEndPreview.localPlayerId}
            localPlayerName={quickEndPreview.localPlayerName}
            localWardrobe={quickEndPreview.localWardrobe}
            initialModal={quickPreview.initialModal ?? null}
            onNewRun={() => setQuickPreview(null)}
            onExitToMenu={() => router.replace('/')}
          />
        </View>
      </View>
    );
  }

  if (quickFloorPreview && quickPreview?.kind === 'floor') {
    return (
      <View style={devSt.pageRoot}>
        {renderDevTopBar()}
        <View style={devSt.stage}>
          <SpireRewardScreen
            key={`quick-floor-${quickPreview.key}`}
            run={quickFloorPreview.run}
            reward={quickFloorPreview.reward}
            lastFight={null}
            onClaimWeapon={() => {}}
            onRerollWeapons={() => {}}
            onSkipWeapon={() => {}}
            onClaimSkill={() => {}}
            onSkipSkill={() => {}}
            onClaimEvolution={() => {}}
            onSkipEvolution={() => {}}
            onClaimPassive={() => {}}
            onSkipPassive={() => {}}
            onContinue={() => setQuickPreview(null)}
          />
        </View>
      </View>
    );
  }

  if (isCoopFightView) {
    return (
      <DevCoopFightPreview
        fighter={fighter}
        seed={seed}
        ascension={ascension}
        squad3p={params.view === 'coop-fight-3p'}
        onExit={() => router.replace('/dev/summit')}
      />
    );
  }

  if (coopVictoryPreview) {
    const initialModal =
      params.view === 'victory-coop-reel'
        ? 'reel'
        : params.view === 'victory-coop-photo'
          ? 'photo'
          : null;
    return (
      <View style={devSt.pageRoot}>
        {renderDevTopBar()}
        <View style={devSt.stage}>
          <SpireEndScreen
            run={coopVictoryPreview.run}
            victory
            lastFight={null}
            climbHighlights={coopVictoryPreview.climbHighlights}
            coopClimbComparison={coopVictoryPreview.coopComparison}
            coopBreakdowns={coopVictoryPreview.coopBreakdowns}
            coopPlayers={coopVictoryPreview.coopPlayers}
            coopLocalPlayerId="p1-maya"
            localPlayerName="Maya"
            localWardrobe={coopVictoryPreview.localWardrobe}
            initialModal={initialModal}
            onNewRun={() => router.replace('/dev/summit')}
            onExitToMenu={() => router.replace('/')}
          />
        </View>
      </View>
    );
  }

  let initialRun: SpireRun | undefined;
  if (params.start === 'true' || params.room || params.fight === 'true') {
    let run = createSpireRun(fighter, ascension, seed);
    if (actNum > 1) {
      run = {
        ...run,
        act: actNum,
        floor: (actNum - 1) * 7,
        map: generateActMap(actNum, seed, ascension, [], []),
      };
    }
    if (params.weapons) {
      const validIds = new Set(SPIRE_WEAPON_POOL);
      const list = params.weapons
        .split(',')
        .map(s => s.trim())
        .filter(id => validIds.has(id))
        .slice(0, MAX_SUMMIT_WEAPONS);
      if (list.length > 0) {
        const defaultLv = actNum >= 3 ? 3 : 2;
        const weaponLevels: Record<string, number> = {};
        for (const id of list) weaponLevels[id] = defaultLv;
        run = { ...run, weapons: list, weaponLevels };
      }
    } else if (params.fullBelt === 'true') {
      const extra = SPIRE_WEAPON_POOL.filter(id => !run.weapons.includes(id)).slice(
        0,
        Math.max(0, MAX_SUMMIT_WEAPONS - run.weapons.length)
      );
      const weapons = [...run.weapons, ...extra].slice(0, MAX_SUMMIT_WEAPONS);
      const weaponLevels: Record<string, number> = {};
      for (const id of weapons) weaponLevels[id] = run.weaponLevels[id] ?? 2;
      run = { ...run, weapons, weaponLevels };
    }
    if (params.evo === 'true') {
      run = { ...run, extraEvolutionChargeBonus: 2, extraEvolutionDurationMs: 6000 };
    }
    const roomKind = params.room as SpireNodeKind | undefined;
    if (roomKind && ['shop', 'campfire', 'event', 'treasure'].includes(roomKind)) {
      const target = run.map.nodes.find(n => n.kind === roomKind);
      if (target) {
        // Expose target node as Row 0 reachable and stock coins/hearts so all room actions are testable
        run = {
          ...run,
          coins: 260,
          hearts: Math.max(2, run.maxHearts - 2),
          map: {
            ...run.map,
            nodes: run.map.nodes.map(n => (n.id === target.id ? { ...n, row: 0 } : n)),
          },
        };
        run = selectSpireNode(run, target.id);
      }
    } else if (params.fight === 'true') {
      const entrance = run.map.nodes.find(n => n.row === 0 && (n.kind === 'skirmish' || n.kind === 'elite' || n.kind === 'boss'));
      if (entrance) {
        run = selectSpireNode(run, entrance.id);
        run = startSpireEncounter(run);
      }
    }
    initialRun = run;
  }

  return (
    <View style={devSt.pageRoot}>
      {renderDevTopBar()}
      <View style={devSt.stage}>
        <SpireMode
          initialRun={initialRun}
          autoPlayer={params.autoplay === 'true'}
          onExit={() => router.replace('/')}
        />
      </View>
    </View>
  );
}

const devSt = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  stage: {
    flex: 1,
    minHeight: 0,
  },
  topStripWrap: {
    position: 'relative',
    zIndex: 240,
    backgroundColor: '#0F172A',
    borderBottomWidth: 1.5,
    borderBottomColor: COLORS.actionYellow,
    paddingHorizontal: 10,
    paddingBottom: 5,
  },
  topStripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topStripLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  topStripLabel: {
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: COLORS.actionYellow,
  },
  topStripActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniChip: {
    backgroundColor: '#1E293B',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#475569',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  miniChipText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#F1F5F9',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1E293B',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.actionYellow,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillOpen: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  pillText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: COLORS.actionYellow,
  },
  pillTextOpen: {
    color: INK,
  },
  panel: {
    position: 'absolute',
    top: '100%',
    right: 8,
    marginTop: 4,
    width: 288,
    zIndex: 250,
    backgroundColor: '#0F172A',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: COLORS.actionYellow,
    overflow: 'hidden',
  },
  panelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#1E293B',
    borderBottomWidth: 1,
    borderBottomColor: '#334155',
  },
  panelTitle: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: COLORS.actionYellow,
  },
  closeBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  closeText: {
    color: '#F8FAFC',
    fontWeight: '900',
    fontSize: 12,
  },
  panelBody: {
    padding: 9,
    gap: 7,
  },
  section: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#94A3B8',
    marginTop: 2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  chip: {
    backgroundColor: '#1E293B',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#475569',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  chipOn: {
    backgroundColor: '#38BDF8',
    borderColor: '#0284C7',
  },
  chipPrimary: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  chipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#F1F5F9',
  },
  chipTextOn: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
});
