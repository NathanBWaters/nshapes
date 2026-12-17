import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useLocalSearchParams, router, type Href } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import AdventureRun from '@/adventure/components/AdventureRun';
import type { CoopAllyStatus, CoopCombatSession, CoopInboundEvent } from '@/adventure/types';
import SpireMode from '@/spire/components/SpireMode';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { createRng } from '@/adventure/engine/rng';
import {
  appliedSwapFromDef,
  getWeaponSwapDef,
  listCrossWeaponSwapPairs,
} from '@/adventure/swaps';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import {
  SPIRE_FIGHT_FEATURES, spireEncounterToLevel, spireRunOverrides, spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import { generateActMap } from '@/spire/engine/mapGen';
import {
  claimRewardSwap,
  createSpireRun,
  markSpireBlueprintSaved,
  MAX_SUMMIT_WEAPONS,
  rerollRewardSwaps,
  selectSpireNode,
  skipRewardSwap,
  startSpireEncounter,
} from '@/spire/engine/runState';
import { rollSpireSwapOffers } from '@/spire/engine/swapForge';
import type {
  SpireNodeKind,
  SpireRewardBundle,
  SpireRun,
  SpireSwapOffer,
} from '@/spire/types';
import {
  buildSummitEndPreview, buildSummitFloorRewardPreview,
  type SummitCrewSize, type SummitFloorKind,
} from '@/dev/rewardsStudioData';
import {
  STUDIO_THEME as T, StudioChip, resolveDevFighter, studioStyles, useDevSpotlightMode,
} from '@/dev/studioUi';

function DevCoopFightPreview({
  fighter, seed, ascension, squad3p, onExit,
}: {
  fighter: CharacterName; seed: number; ascension: number; squad3p: boolean; onExit: () => void;
}) {
  const partySize = squad3p ? 3 : 2;
  const setup = useMemo(() => {
    let base: SpireRun = {
      ...createSpireRun(fighter, ascension, seed),
      coopPartySize: partySize,
      coopRoomCode: 'FX42',
      weapons: ['blast-powder', 'war-drum', 'snowball'],
      weaponLevels: { 'blast-powder': 2, 'war-drum': 2, snowball: 2 },
    };
    const firstNode = base.map.nodes.find(n => n.row === 0);
    if (firstNode) base = startSpireEncounter(selectSpireNode(base, firstNode.id));
    const enc = base.activeEncounter!;
    const raw = spireEncounterToLevel(base, enc, { coopPartySize: partySize });
    const level = { ...raw, foes: raw.foes.map(f => ({ ...f, hp: Math.max(f.hp, 420) })) };
    return {
      run: base,
      level,
      save: spireRunToVirtualSave(base),
      overrides: { ...spireRunOverrides(base), isCoop: true },
      bossMaxHp: level.foes[0]?.hp ?? 420,
      enc,
    };
  }, [fighter, ascension, seed, partySize]);

  const [sharedBossHp, setSharedBossHp] = useState(setup.bossMaxHp);
  const [inboundEvents, setInboundEvents] = useState<CoopInboundEvent[]>([]);
  const [allyCombo, setAllyCombo] = useState(3);
  const [ally2Combo, setAlly2Combo] = useState(2);
  const seqRef = useRef(0);

  const allies = useMemo<CoopAllyStatus[]>(() => {
    const mk = (playerId: string, f: CharacterName, name: string, combo: number): CoopAllyStatus => ({
      playerId, fighter: f, name, hearts: 5, maxHearts: 5, caged: false, rescueProgress: 0, rescueNeeded: 3, connected: true, combo,
    });
    const fox = mk('ally-fox', 'Sly Fox', 'Fox', allyCombo);
    return squad3p ? [fox, mk('ally-penguin', 'Emperor Penguin', 'Penguin', ally2Combo)] : [fox];
  }, [squad3p, allyCombo, ally2Combo]);

  const triggerAllyEvent = useCallback(
    (opts?: {
      kind?: 'ally_hit' | 'cross_parry'; amount?: number; isRainbow?: boolean; isBig?: boolean;
      allyPlayerId?: string; allyName?: string; vfxSource?: string; perfect?: boolean;
    }) => {
      const id = `dev-coop-${++seqRef.current}`;
      const allyPlayerId = opts?.allyPlayerId ?? 'ally-fox';
      const allyName = opts?.allyName ?? (allyPlayerId === 'ally-penguin' ? 'Penguin' : 'Fox');
      if (opts?.kind === 'cross_parry') {
        setInboundEvents(p => [...p.slice(-24), { id, kind: 'cross_parry', perfect: Boolean(opts.perfect), staggerMs: 4500, allyPlayerId, allyName }]);
        return;
      }
      const amount = Math.max(1, Math.round(opts?.amount ?? 42));
      if (allyPlayerId === 'ally-penguin') setAlly2Combo(c => c + 1);
      else setAllyCombo(c => c + 1);
      setSharedBossHp(prev => Math.max(10, prev - amount));
      setInboundEvents(p => [
        ...p.slice(-24),
        {
          id, kind: 'ally_hit', amount, allyPlayerId, allyName,
          isRainbow: Boolean(opts?.isRainbow),
          isBig: opts?.isBig ?? (amount >= 50 || Boolean(opts?.isRainbow)),
          ...(opts?.vfxSource ? { vfxSource: opts.vfxSource } : {}),
        },
      ]);
    },
    [],
  );

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const win = window as unknown as { __trioevoCoopTrigger?: typeof triggerAllyEvent };
    win.__trioevoCoopTrigger = triggerAllyEvent;
    return () => { if (win.__trioevoCoopTrigger === triggerAllyEvent) delete win.__trioevoCoopTrigger; };
  }, [triggerAllyEvent]);

  const coopSession = useMemo<CoopCombatSession>(() => ({
    state: {
      allyFighter: 'Sly Fox', allyName: squad3p ? 'your allies' : 'Fox',
      allyHearts: 5, allyMaxHearts: 5, allyCaged: false, allyRescueProgress: 0, allyRescueNeeded: 3,
      allyConnected: true, allyCombo, ...(squad3p ? { allies } : {}),
      giftCharge: 1, giftChargeMax: 3, localCaged: false, rescueProgress: 0, rescueNeeded: 3,
      sharedBossHp, sharedBossMaxHp: setup.bossMaxHp, sharedOutcome: 'playing', inboundEvents,
    },
    callbacks: {
      onDealDamage: ({ amount }) => setSharedBossHp(prev => Math.max(10, prev - Math.max(0, Math.round(amount)))),
      onParryLanded: () => {}, onSynergyDelta: () => {}, onHeartStateChange: () => {},
      onBoardCounterStatus: () => {}, onSendGift: () => {}, onSendEmote: () => {},
    },
  }), [squad3p, allyCombo, allies, sharedBossHp, setup.bossMaxHp, inboundEvents]);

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
          statusBanner: { icon: 'lorc/two-shadows', text: `${partySize}P FX42 · Floor 1 · Battle`, testID: 'run-spire-bar' },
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

function buildDevSwapForgeRun(fighter: CharacterName, seed: number, ascension: number): SpireRun {
  const base = createSpireRun(fighter, ascension, seed);
  const weapons = ['blast-powder', 'rally-horn', 'mending-charm'];
  const weaponLevels: Record<string, number> = {
    'blast-powder': 3,
    'rally-horn': 2,
    'mending-charm': 2,
  };
  const equippedEvolutions: Record<string, string> = {
    'blast-powder': 'blast-powder:cluster-charge',
  };
  const unlockedEvolutions = ['blast-powder:cluster-charge'];
  const prepared: SpireRun = {
    ...base,
    floor: 3,
    coins: 260,
    weapons,
    weaponLevels,
    equippedEvolutions,
    unlockedEvolutions,
    weaponSwaps: {},
    phase: 'reward',
  };
  const rng = createRng((seed ^ 0x5f4a9b11) >>> 0);
  let swapOffers: SpireSwapOffer[] = rollSpireSwapOffers(prepared, rng);
  // Guarantee a Cross-Weapon offer in slot 2 for deterministic E2E & visual review
  if (!swapOffers.some(o => o.bucket === 'cross_weapon')) {
    const crossPair = listCrossWeaponSwapPairs(weapons, equippedEvolutions)[0];
    if (crossPair) {
      const crossOffer: SpireSwapOffer = {
        id: crossPair.id,
        bucket: 'cross_weapon',
        weaponId: crossPair.weaponAId,
        swap: crossPair.swapA,
        partnerWeaponId: crossPair.weaponBId,
        partnerSwap: crossPair.swapB,
      };
      swapOffers =
        swapOffers.length >= 3
          ? [swapOffers[0], crossOffer, swapOffers[2]]
          : [swapOffers[0], crossOffer].filter((x): x is SpireSwapOffer => Boolean(x));
    }
  }
  const reward: SpireRewardBundle = {
    nodeKind: 'elite',
    foeName: 'Obsidian Sentinel',
    coinsEarned: 95,
    parryBonusCoins: 14,
    dpm: 1420,
    biggestHit: 168,
    parries: 3,
    perfectParries: 1,
    timeLeftSec: 28,
    timerTotalSec: 75,
    weaponOptions: [],
    weaponClaimed: true,
    weaponRerolled: false,
    weaponRerolls: 0,
    evolutionOptions: [],
    evolutionClaimed: true,
    swapOffers,
    swapClaimed: false,
    swapRerolls: 0,
    freeSwapReroll: true,
    swapForgeUnlocked: true,
    challengeResults: [
      {
        id: 'dev-ch-1',
        challenge: { kind: 'noMistakes' },
        text: 'Win with 0 wrong matches',
        inspiredBy: 'Precision Play',
        rewardKind: 'swap_forge',
        rewardLabel: 'Swap Forge',
        completed: true,
        detail: 'Complete!',
      },
      {
        id: 'dev-ch-2',
        challenge: { kind: 'fullHearts' },
        text: "Don't lose a Heart",
        inspiredBy: 'Clean Defense',
        rewardKind: 'bonus_coins',
        rewardLabel: '+50 Coins Bonus',
        rewardAmount: 50,
        completed: true,
        detail: 'Complete!',
      },
    ],
    isActBoss: false,
  };
  return { ...prepared, reward };
}

function buildDevVictoryBlueprintRun(fighter: CharacterName, seed: number, ascension: number): SpireRun {
  const base = createSpireRun(fighter, ascension, seed);
  const parryDef = getWeaponSwapDef('swap:trigger:parry');
  const circleDef = getWeaponSwapDef('swap:trait:to-circle');
  const weaponSwaps: SpireRun['weaponSwaps'] = {};
  if (parryDef) {
    weaponSwaps['blast-powder'] = appliedSwapFromDef(parryDef, 'blast-powder', undefined, 'summit_forge');
  }
  if (circleDef) {
    weaponSwaps['prismatic-ray'] = appliedSwapFromDef(circleDef, 'prismatic-ray', 'prismatic-ray:sweep-beam', 'summit_forge');
  }
  return {
    ...base,
    phase: 'victory',
    act: 1,
    floor: 9,
    hearts: base.maxHearts,
    coins: 290,
    weapons: ['blast-powder', 'prismatic-ray', 'rally-horn', 'mending-charm'],
    weaponLevels: {
      'blast-powder': 4,
      'prismatic-ray': 3,
      'rally-horn': 3,
      'mending-charm': 2,
    },
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'prismatic-ray': 'prismatic-ray:sweep-beam',
    },
    unlockedEvolutions: ['blast-powder:cluster-charge', 'prismatic-ray:sweep-beam'],
    weaponSwaps,
    savedBlueprintId: null,
    stats: {
      ...base.stats,
      floorsCleared: 9,
      skirmishesWon: 5,
      elitesWon: 2,
      bossesWon: 1,
      totalDamage: 7420,
      biggestHit: 540,
      peakDpm: 2180,
      totalSets: 48,
      parries: 9,
      perfectParries: 4,
      evolutionsForged: 3,
    },
  };
}

/** Dev Starfall Summit Studio (/dev/summit; aliased at /dev/spire). Supports ?room=swap_forge & ?room=victory_blueprint. */
export default function DevSummit() {
  const params = useLocalSearchParams<{
    view?: string; start?: string; act?: string; fight?: string; room?: string;
    fullBelt?: string; weapons?: string; evo?: string; fighter?: string;
    ascension?: string; seed?: string; autoplay?: string; guides?: string;
  }>();
  useDevSpotlightMode(params.guides === 'true' || params.guides === '1');

  const fighter = resolveDevFighter(params.fighter) ?? 'Orange Tabby';
  const ascension = Number.isFinite(Number(params.ascension)) ? Math.max(0, Number(params.ascension)) : 0;
  const seed = Number.isFinite(Number(params.seed)) ? Number(params.seed) : 4242;
  const actNum = Number.isFinite(Number(params.act)) ? Math.max(1, Math.min(3, Math.round(Number(params.act)))) : 1;

  const isCoopFightView = params.view === 'coop-fight' || params.view === 'coop-fight-3p';
  const isCoopVictoryView =
    params.view === 'victory-coop' || params.view === 'victory-coop-reel' || params.view === 'victory-coop-photo';

  const insets = useSafeAreaInsets();
  const [devMenuOpen, setDevMenuOpen] = useState(false);
  const [quickPreview, setQuickPreview] = useState<
    | null
    | { kind: 'end'; victory: boolean; crewSize: SummitCrewSize; initialModal?: 'reel' | 'photo' | null; key: number }
    | { kind: 'floor'; floorKind: SummitFloorKind; key: number }
    | { kind: 'swap_forge'; key: number }
    | { kind: 'victory_blueprint'; key: number }
  >(() =>
    params.room === 'swap_forge'
      ? { kind: 'swap_forge', key: 1 }
      : params.room === 'victory_blueprint'
        ? { kind: 'victory_blueprint', key: 1 }
        : null
  );

  const [devSwapRun, setDevSwapRun] = useState<SpireRun>(() =>
    buildDevSwapForgeRun(fighter, seed, ascension)
  );
  const [devBlueprintRun, setDevBlueprintRun] = useState<SpireRun>(() =>
    buildDevVictoryBlueprintRun(fighter, seed, ascension)
  );

  useEffect(() => {
    if (params.room === 'swap_forge') {
      setDevSwapRun(buildDevSwapForgeRun(fighter, seed, ascension));
      setQuickPreview(prev => ({ kind: 'swap_forge', key: (prev?.key ?? 0) + 1 }));
    } else if (params.room === 'victory_blueprint') {
      setDevBlueprintRun(buildDevVictoryBlueprintRun(fighter, seed, ascension));
      setQuickPreview(prev => ({ kind: 'victory_blueprint', key: (prev?.key ?? 0) + 1 }));
    }
  }, [params.room, fighter, seed, ascension]);

  const coopVictoryPreview = useMemo(
    () =>
      isCoopVictoryView
        ? buildSummitEndPreview({
            victory: true, crewSize: 3, fighter: 'Orange Tabby', weaponCountsByMember: [6, 4, 3],
            outfitPreset: 'royal', shuffleIdx: 0, seed, ascension,
          })
        : null,
    [isCoopVictoryView, seed, ascension],
  );
  const quickEndPreview = useMemo(
    () =>
      quickPreview?.kind === 'end'
        ? buildSummitEndPreview({ victory: quickPreview.victory, crewSize: quickPreview.crewSize, fighter, seed, ascension })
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
    isCoopFightView || params.view === 'victory-coop-reel' || params.view === 'victory-coop-photo';

  const openEnd = (victory: boolean, crewSize?: SummitCrewSize, initialModal: 'reel' | 'photo' | null = null) => {
    setQuickPreview(prev => ({
      kind: 'end',
      victory,
      crewSize: crewSize ?? (prev?.kind === 'end' ? prev.crewSize : 3),
      initialModal,
      key: (prev?.key ?? 0) + 1,
    }));
    setDevMenuOpen(false);
  };

  const renderDevTopBar = () => {
    if (hideFloatingSwitcher) return null;
    const statusLabel =
      quickPreview?.kind === 'end'
        ? `SUMMIT DEV · ${quickPreview.crewSize}P ${quickPreview.victory ? 'WIN' : 'LOSS'}`
        : quickPreview?.kind === 'floor'
          ? `SUMMIT DEV · ${quickPreview.floorKind.toUpperCase()}`
          : quickPreview?.kind === 'swap_forge'
            ? 'SUMMIT DEV · SWAP FORGE'
            : quickPreview?.kind === 'victory_blueprint'
              ? 'SUMMIT DEV · TROPHY BLUEPRINT'
              : 'SUMMIT DEV';
    return (
      <View style={[devSt.topStripWrap, { paddingTop: Math.max(5, insets.top + 3) }]} testID="summit-dev-switcher">
        <View style={devSt.topStripRow}>
          <View style={devSt.topStripLeft}>
            <Icon name="lorc/gear-hammer" size={12} color={T.yellow} noShadow />
            <Text style={devSt.topStripLabel} numberOfLines={1}>{statusLabel}</Text>
          </View>
          <View style={devSt.topStripActions}>
            {quickPreview && (
              <TouchableOpacity testID="summit-dev-bar-live" onPress={() => { setQuickPreview(null); setDevMenuOpen(false); }} style={devSt.miniChip} activeOpacity={0.85}>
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
              <Text style={studioStyles.darkSubLabel}>VICTORY &amp; DEFEAT (1P–8P)</Text>
              <View style={studioStyles.chipRowTight}>
                {([1, 2, 3, 4, 6, 8] as const).map(sz => (
                  <StudioChip
                    key={sz} tone="dark" testID={`summit-dev-win-${sz}p`}
                    label={sz === 1 ? 'Solo 1P' : `${sz}P Win`}
                    active={quickPreview?.kind === 'end' && quickPreview.victory && quickPreview.crewSize === sz}
                    onPress={() => openEnd(true, sz)}
                  />
                ))}
                <StudioChip
                  tone="dark" testID="summit-dev-defeat" label="Defeat"
                  active={quickPreview?.kind === 'end' && !quickPreview.victory}
                  onPress={() => openEnd(false)}
                />
              </View>

              <Text style={studioStyles.darkSubLabel}>HIGHLIGHT REEL &amp; CREW PHOTO</Text>
              <View style={studioStyles.chipRowTight}>
                <StudioChip tone="primary" testID="summit-dev-open-reel" label="Highlight Reel" onPress={() => openEnd(true, undefined, 'reel')} />
                <StudioChip tone="primary" testID="summit-dev-open-photo" label="Crew Photo" onPress={() => openEnd(true, undefined, 'photo')} />
              </View>

              <Text style={studioStyles.darkSubLabel}>FLOOR REWARD SCREENS</Text>
              <View style={studioStyles.chipRowTight}>
                {([['skirmish', 'Skirmish'], ['elite', 'Elite'], ['boss', 'Act Boss']] as const).map(([fk, label]) => (
                  <StudioChip
                    key={fk} tone="dark" testID={`summit-dev-floor-${fk}`} label={label}
                    active={quickPreview?.kind === 'floor' && quickPreview.floorKind === fk}
                    onPress={() => { setQuickPreview(p => ({ kind: 'floor', floorKind: fk, key: (p?.key ?? 0) + 1 })); setDevMenuOpen(false); }}
                  />
                ))}
                <StudioChip
                  tone="dark"
                  testID="summit-dev-swap-forge"
                  label="Swap Forge"
                  active={quickPreview?.kind === 'swap_forge'}
                  onPress={() => {
                    setDevSwapRun(buildDevSwapForgeRun(fighter, seed, ascension));
                    setQuickPreview(prev => ({ kind: 'swap_forge', key: (prev?.key ?? 0) + 1 }));
                    setDevMenuOpen(false);
                  }}
                />
                <StudioChip
                  tone="dark"
                  testID="summit-dev-victory-blueprint"
                  label="Victory Blueprint"
                  active={quickPreview?.kind === 'victory_blueprint'}
                  onPress={() => {
                    setDevBlueprintRun(buildDevVictoryBlueprintRun(fighter, seed, ascension));
                    setQuickPreview(prev => ({ kind: 'victory_blueprint', key: (prev?.key ?? 0) + 1 }));
                    setDevMenuOpen(false);
                  }}
                />
              </View>

              <View style={studioStyles.chipRowTight}>
                {quickPreview && (
                  <StudioChip tone="dark" testID="summit-dev-back-live" label="← Live Climb" onPress={() => { setQuickPreview(null); setDevMenuOpen(false); }} />
                )}
                <StudioChip tone="primary" testID="summit-dev-open-rewards-studio" label="Full Rewards Studio →" onPress={() => { setDevMenuOpen(false); router.push('/dev/rewards' as Href); }} />
              </View>
            </View>
          </View>
        )}
      </View>
    );
  };

  const wrapStage = (child: React.ReactNode) => (
    <View style={studioStyles.darkRoot}>
      {renderDevTopBar()}
      <View style={devSt.stage}>{child}</View>
    </View>
  );

  if (quickPreview?.kind === 'swap_forge' && devSwapRun.reward) {
    return wrapStage(
      <SpireRewardScreen
        key={`dev-swap-forge-${quickPreview.key}`}
        run={devSwapRun}
        reward={devSwapRun.reward}
        lastFight={null}
        initialStage="swap"
        onClaimWeapon={() => {}}
        onRerollWeapons={() => {}}
        onSkipWeapon={() => {}}
        onClaimSwap={idx => setDevSwapRun(prev => claimRewardSwap(prev, idx))}
        onRerollSwaps={() => setDevSwapRun(prev => rerollRewardSwaps(prev))}
        onSkipSwap={() => setDevSwapRun(prev => skipRewardSwap(prev))}
        onContinue={() => setQuickPreview(null)}
      />,
    );
  }
  if (quickPreview?.kind === 'victory_blueprint') {
    return wrapStage(
      <SpireEndScreen
        key={`dev-victory-blueprint-${quickPreview.key}`}
        run={devBlueprintRun}
        victory
        lastFight={null}
        onBlueprintSaved={bp => setDevBlueprintRun(prev => markSpireBlueprintSaved(prev, bp.id))}
        onNewRun={() => setQuickPreview(null)}
        onExitToMenu={() => router.replace('/')}
      />,
    );
  }

  if (quickEndPreview && quickPreview?.kind === 'end') {
    return wrapStage(
      <SpireEndScreen
        key={`quick-end-${quickPreview.key}`}
        run={quickEndPreview.run} victory={quickEndPreview.victory} lastFight={null}
        climbHighlights={quickEndPreview.climbHighlights} coopClimbComparison={quickEndPreview.coopComparison}
        coopBreakdowns={quickEndPreview.coopBreakdowns} coopPlayers={quickEndPreview.coopPlayers}
        coopLocalPlayerId={quickEndPreview.localPlayerId} localPlayerName={quickEndPreview.localPlayerName}
        localWardrobe={quickEndPreview.localWardrobe} initialModal={quickPreview.initialModal ?? null}
        onNewRun={() => setQuickPreview(null)} onExitToMenu={() => router.replace('/')}
      />,
    );
  }
  if (quickFloorPreview && quickPreview?.kind === 'floor') {
    return wrapStage(
      <SpireRewardScreen
        key={`quick-floor-${quickPreview.key}`}
        run={quickFloorPreview.run} reward={quickFloorPreview.reward} lastFight={null}
        onClaimWeapon={() => {}} onRerollWeapons={() => {}} onSkipWeapon={() => {}}
        onClaimEvolution={() => {}} onSkipEvolution={() => {}} onContinue={() => setQuickPreview(null)}
      />,
    );
  }
  if (isCoopFightView) {
    return <DevCoopFightPreview fighter={fighter} seed={seed} ascension={ascension} squad3p={params.view === 'coop-fight-3p'} onExit={() => router.replace('/dev/summit')} />;
  }
  if (coopVictoryPreview) {
    const initialModal = params.view === 'victory-coop-reel' ? 'reel' : params.view === 'victory-coop-photo' ? 'photo' : null;
    return wrapStage(
      <SpireEndScreen
        run={coopVictoryPreview.run} victory lastFight={null}
        climbHighlights={coopVictoryPreview.climbHighlights} coopClimbComparison={coopVictoryPreview.coopComparison}
        coopBreakdowns={coopVictoryPreview.coopBreakdowns} coopPlayers={coopVictoryPreview.coopPlayers}
        coopLocalPlayerId={coopVictoryPreview.localPlayerId} localPlayerName={coopVictoryPreview.localPlayerName}
        localWardrobe={coopVictoryPreview.localWardrobe} initialModal={initialModal}
        onNewRun={() => router.replace('/dev/summit')} onExitToMenu={() => router.replace('/')}
      />,
    );
  }

  let initialRun: SpireRun | undefined;
  if (params.start === 'true' || params.room || params.fight === 'true') {
    let run = createSpireRun(fighter, ascension, seed);
    if (actNum > 1) {
      run = { ...run, act: actNum, floor: (actNum - 1) * 7, map: generateActMap(actNum, seed, ascension, [], []) };
    }
    if (params.weapons) {
      const validIds = new Set(SPIRE_WEAPON_POOL);
      const list = params.weapons.split(',').map(s => s.trim()).filter(id => validIds.has(id)).slice(0, MAX_SUMMIT_WEAPONS);
      if (list.length > 0) {
        run = { ...run, weapons: list, weaponLevels: Object.fromEntries(list.map(id => [id, actNum >= 3 ? 3 : 2])) };
      }
    } else if (params.fullBelt === 'true') {
      const weapons = [...run.weapons, ...SPIRE_WEAPON_POOL.filter(id => !run.weapons.includes(id))].slice(0, MAX_SUMMIT_WEAPONS);
      run = { ...run, weapons, weaponLevels: Object.fromEntries(weapons.map(id => [id, run.weaponLevels[id] ?? 2])) };
    }
    if (params.evo === 'true') run = { ...run, extraEvolutionChargeBonus: 2, extraEvolutionDurationMs: 6000 };

    const roomKind = params.room as SpireNodeKind | undefined;
    if (roomKind && ['shop', 'campfire', 'event', 'treasure'].includes(roomKind)) {
      const target = run.map.nodes.find(n => n.kind === roomKind);
      if (target) {
        run = selectSpireNode({
          ...run,
          coins: 260,
          hearts: Math.max(2, run.maxHearts - 2),
          map: { ...run.map, nodes: run.map.nodes.map(n => (n.id === target.id ? { ...n, row: 0 } : n)) },
        }, target.id);
      }
    } else if (params.fight === 'true') {
      const entrance = run.map.nodes.find(n => n.row === 0 && ['skirmish', 'elite', 'boss'].includes(n.kind));
      if (entrance) run = startSpireEncounter(selectSpireNode(run, entrance.id));
    }
    initialRun = run;
  }

  return wrapStage(
    <SpireMode initialRun={initialRun} autoPlayer={params.autoplay === 'true'} onExit={() => router.replace('/')} />,
  );
}

const devSt = StyleSheet.create({
  stage: { flex: 1, minHeight: 0 },
  topStripWrap: { position: 'relative', zIndex: 240, backgroundColor: T.darkBg, borderBottomWidth: 1.5, borderBottomColor: T.yellow, paddingHorizontal: 10, paddingBottom: 5 },
  topStripRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  topStripLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 5 },
  topStripLabel: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: T.yellow },
  topStripActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  miniChip: { backgroundColor: T.darkSurface, borderRadius: 999, borderWidth: 1, borderColor: T.darkBorderSoft, paddingHorizontal: 8, paddingVertical: 4 },
  miniChipText: { fontSize: 10, fontWeight: '800', color: T.darkText },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.darkSurface, borderRadius: 999, borderWidth: 1.5, borderColor: T.yellow, paddingHorizontal: 10, paddingVertical: 4 },
  pillOpen: { backgroundColor: T.yellow, borderColor: T.ink },
  pillText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.8, color: T.yellow },
  pillTextOpen: { color: T.ink },
  panel: { position: 'absolute', top: '100%', right: 8, marginTop: 4, width: 288, zIndex: 250, backgroundColor: T.darkBg, borderRadius: 12, borderWidth: 2, borderColor: T.yellow, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 7, backgroundColor: T.darkSurface, borderBottomWidth: 1, borderBottomColor: T.darkBorder },
  panelTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1, color: T.yellow },
  closeBtn: { paddingHorizontal: 6, paddingVertical: 2 },
  closeText: { color: '#F8FAFC', fontWeight: '900', fontSize: 12 },
  panelBody: { padding: 9, gap: 7 },
});
