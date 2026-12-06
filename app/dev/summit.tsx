import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import type { CharacterName } from '@/types';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import { FIGHTERS } from '@/adventure/data/fighters';
import SpireMode from '@/spire/components/SpireMode';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import { generateActMap } from '@/spire/engine/mapGen';
import { createSpireRun, MAX_SUMMIT_WEAPONS, selectSpireNode, startSpireEncounter } from '@/spire/engine/runState';
import type { CoopPlayerDamageBreakdown, CoopPlayerInfo } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import type { CoopDamageComparison, SpireClimbHighlights, SpireNodeKind, SpireRun } from '@/spire/types';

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
    weapons: ['blast-powder', 'war-drum', 'snowball', 'mending-charm'],
    weaponLevels: {
      'blast-powder': 4,
      'war-drum': 3,
      snowball: 3,
      'mending-charm': 2,
    },
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'mending-charm': 'mending-charm:heart-bloom',
    },
    awakenedEvoIds: ['blast-powder:cluster-charge', 'mending-charm:heart-bloom'],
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
      weaponLevels: { 'blast-powder': 4, 'war-drum': 3, snowball: 3, 'mending-charm': 2 },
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
      weaponLevels: { 'prismatic-ray': 4, snowball: 3 },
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
      weaponLevels: { 'mending-charm': 4, 'war-drum': 3 },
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

  const isCoopVictoryView =
    params.view === 'victory-coop' ||
    params.view === 'victory-coop-reel' ||
    params.view === 'victory-coop-photo';

  const coopVictoryPreview = useMemo(
    () => (isCoopVictoryView ? buildDevCoopVictoryPreview(seed, ascension) : null),
    [isCoopVictoryView, seed, ascension],
  );

  if (coopVictoryPreview) {
    const initialModal =
      params.view === 'victory-coop-reel'
        ? 'reel'
        : params.view === 'victory-coop-photo'
          ? 'photo'
          : null;
    return (
      <View style={{ flex: 1 }}>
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
    <View style={{ flex: 1 }}>
      <SpireMode
        initialRun={initialRun}
        autoPlayer={params.autoplay === 'true'}
        onExit={() => router.replace('/')}
      />
    </View>
  );
}
