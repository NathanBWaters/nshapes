/**
 * Effects studio (/dev/fx): stand-in fight screen wired through the exact `onLand` + `fxClock.slow`
 * pipeline used in live fights, plus the persistent Finishing Blow Feel Lab.
 */
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { band } from '@/audio';
import { NO_ALERTS } from '@/audio/director';
import { playSounds, soundsFor } from '@/audio/fightAudio';
import Card from '@/components/Card';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Card as CardType } from '@/types';
import { COLORS } from '@/utils/colors';
import { EASE, MS, OVERLAP, STAGGER } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import {
  DopamineMaxStorage, EdgeBounceStorage, FINISHER_BANNER_DELAY_OFF, FINISHER_SLOWMO_BASE_HOLD_MS,
  FINISHER_SLOWMO_HOLD_MAX_MS, FINISHER_SLOWMO_HOLD_MIN_MS, FinisherBannerDelayMsStorage,
  FinisherBulletSpeedStorage, FinisherDamageMultStorage, FinisherNormalLeadMsStorage,
  FinisherSlowMoEaseMsStorage, FinisherSlowMoHoldMsStorage, resetFinisherTuningDefaults,
  resolveDefeatBulletTimeMs, ScreenFlashStorage, ScreenShakeStorage, useDopamineMaxEnabled,
  useEdgeBounceEnabled, useFinisherBannerDelayMs, useFinisherBulletSpeed, useFinisherDamageMult,
  useFinisherNormalLeadMs, useFinisherSlowMoEaseMs, useFinisherSlowMoHoldMs,
  useScreenFlashEnabled, useScreenShakeEnabled,
} from '@/utils/fxSettingsStorage';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon, getArmoryWeapon } from '@/adventure/data/armory';
import {
  WEAPON_EVOLUTIONS, defaultEvolutionForWeapon, evolutionConditionShort,
  evolutionConditionText, evolutionShortVerb, getWeaponEvolution,
} from '@/adventure/data/evolutions';
import { PASSIVES } from '@/adventure/data/passives';
import { ChiaroscuroFlash, EvolutionBanner, type EvolutionBannerEntry } from '@/adventure/components/RunFx';
import DefeatFreezeOverlay, { type FatalSourceInfo } from '@/adventure/components/DefeatFreezeOverlay';
import type { RunEvent, RunEventType, SetIgnition, WeaponEvolutionDef } from '@/adventure/types';
import type { EvolutionLiveStateVM } from '@/adventure/ui/evolutionViewModel';
import {
  Anchor, AnchorsProvider, EVENT_FX, EvolutionCutIn, FxStage, GearBelt, KillCamOverlay,
  SLOWMO_RELEASE_MS, fxClock, scriptFor, setBulletTime, useAnchors, useFightFx,
} from '@/adventure/fx';
import { SLOWMO_BOSS_EXTRA_HOLD_MS } from '@/adventure/fx/KillCamOverlay';
import type { EvolutionCutInEntry } from '@/adventure/fx/EvolutionCutIn';
import { combatShakeKindOf, hitKindOf } from '@/adventure/fx/catalog';
import type { Beat, Segment } from '@/adventure/fx/types';
import { STUDIO_THEME as T, StudioChip, StudioStepper, studioStyles } from '@/dev/studioUi';

const WEAPON_IDS = ['blast-powder', 'prismatic-ray', 'chaos-shard', 'flint-spark', 'mending-charm', 'fortunes-favor'];
const SPEEDS = [1, 4, 10] as const;
const STUDIO_MAX_HP = 180;
type BeltEvoPreview = 'idle' | 'progress' | 'almost' | 'active' | 'cooldown';
type FinisherDmgTier = 'default' | 300 | 1000 | 10000 | 1000000;

const BELT_EVO_MODES: readonly [BeltEvoPreview, string][] = [
  ['idle', 'Idle'], ['progress', 'Progress 2/3'], ['almost', 'Almost-Ready'], ['active', 'Evolved 18s'], ['cooldown', 'Cooldown 3s'],
];

const SHAPES = ['diamond', 'oval', 'squiggle'] as const;
const CARD_COLORS = ['red', 'green', 'purple'] as const;
const SHADINGS = ['solid', 'striped', 'open'] as const;
const BOARD: CardType[] = Array.from({ length: 12 }, (_, i) => ({
  id: `studio-${i}`,
  shape: SHAPES[i % 3],
  color: CARD_COLORS[Math.floor(i / 3) % 3],
  number: ((i % 3) + 1) as CardType['number'],
  shading: SHADINGS[(i + Math.floor(i / 3)) % 3],
  selected: false,
}));

const SAMPLE: Partial<Record<RunEventType, Partial<RunEvent>>> = {
  hit: { amount: 14, slots: [0, 4, 8] }, rainbow: { amount: 28, slots: [0, 4, 8] },
  surge_hit: { amount: 58, slots: [0, 4, 8] }, surge_warn: { amount: 3 }, surge_start: { amount: 1.8 },
  blast: { amount: 18, text: '4', slots: [1, 3, 4, 7], source: 'w0:blast-powder#0' },
  laser: { amount: 12, text: '3', slots: [3, 4, 5], source: 'w1:prismatic-ray#0' },
  ricochet: { amount: 9, text: '3', slots: [1, 6, 11], source: 'w2:chaos-shard#0' },
  link_burst: { text: '2', slots: [2, 9] }, echo: { text: '3', slots: [2, 5, 10] },
  fire: { amount: 4, slots: [10, 6, 8, 5], source: 'w3:flint-spark#0' }, pinata: { amount: 12, slots: [7] }, pinata_break: { amount: 26, slots: [7] },
  grow: { amount: 1, slots: [11] }, link: { amount: 1, slots: [0, 10] }, holo_spawn: { slots: [4] },
  marked: { slots: [2, 6] }, fetch: { amount: 2, slots: [2, 6] }, tidal_counter: { amount: 8 },
  evo_progress: { amount: 0.66, text: '2/3', source: 'weapon:blast-powder' },
  evo_almost: { text: '1 LEFT!', source: 'weapon:blast-powder' },
  evo_charge: { amount: 1, source: 'w0:blast-powder#0' }, evolution_start: { slots: [4], source: 'weapon:blast-powder' },
  trap_placed: { text: 'snare', slots: [6] }, trap_defused: { amount: 8, text: 'bomb', slots: [6] },
  trap_sprung: { amount: 1, text: 'bomb', slots: [6] }, dud: { slots: [1] }, face_down: { slots: [10] },
  card_revealed: { amount: 1, slots: [10], cards: [{ ...BOARD[10], isFaceDown: true }] },
  bomb: { slots: [8] }, countdown: { slots: [8] }, attr_shift: { slots: [3, 4] }, card_removed: { slots: [11] },
  heal: { amount: 1, source: 'w4:mending-charm#0' }, coins: { amount: 5 }, time_gain: { amount: 3 },
  hint: { amount: 1 }, hurt: { amount: 1 }, regen: { amount: 4 }, wave: { amount: 2 }, combo: { amount: 4 },
  hot_streak_hit: { amount: 1.35 }, grudge: { amount: 2 }, grudge_release: { amount: 6 }, patience: { amount: 3 },
  rule: { amount: 4, text: 'Mirror!' }, charged: { amount: 1.4 }, empowered: { amount: 1 },
  simplified: { text: 'color' }, purity: { amount: 2 }, purity_max: { amount: 3 }, overkill: { amount: 9 },
  evolution_end: { text: 'Cluster Charge', source: 'weapon:blast-powder' },
  parry: { amount: 1.25, slots: [0, 4, 8] }, perfect_parry: { amount: 1.35, slots: [0, 4, 8] }, foe_strike: { text: 'Strike' },
};

const REMOVES = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'link_burst', 'pinata_break', 'trap_sprung',
]);

let nextId = 1;
const sampleEvent = (type: RunEventType, overrides?: Partial<RunEvent>): RunEvent => {
  const s = { ...(SAMPLE[type] ?? {}), ...(overrides ?? {}) };
  return { id: nextId++, type, ...s, ...(s.slots && REMOVES.has(type) && !s.cards ? { cards: s.slots.map(i => BOARD[i]) } : {}) };
};

const CASCADE: RunEventType[] = ['hit', 'blast', 'coins', 'laser', 'heal', 'ricochet', 'evo_almost', 'time_gain'];

const DOPAMINE_SHOWCASE_WEAPONS: readonly [string, string, RunEventType, number[], number][] = [
  ['glass-sword', 'Glass Sword (Slice)', 'hit', [1, 4, 7], 26],
  ['prismatic-ray', 'Prismatic Ray (Prism)', 'laser', [3, 4, 5], 18],
  ['blast-powder', 'Blast Powder (Shatter)', 'blast', [1, 3, 4, 7], 24],
  ['chaos-shard', 'Chaos Shard (Ricochet)', 'ricochet', [0, 5, 10], 16],
  ['flint-spark', 'Flint Spark (Inferno)', 'fire', [4, 5, 7, 8], 14],
  ['pinata', 'Piñata (Confetti)', 'pinata_break', [4, 7], 32],
  ['ice-block', 'Ice Block (Frost)', 'blast', [2, 5, 8], 42],
  ['magnet', 'Magnet (Collapse)', 'hit', [3, 4, 5], 20],
  ['fortunes-favor', "Fortune's Favor (Mint)", 'coins', [0, 4, 8], 12],
  ['time-drop', 'Time Drop (Chrono)', 'time_gain', [1, 4, 7], 10],
  ['connector', 'Link Stone (Chain)', 'link_burst', [0, 4, 8], 18],
  ['war-drum', 'War Drum (Bass)', 'empowered', [3, 4, 5], 16],
  ['mirror-shard', 'Mirror Shard (Mirror)', 'hit', [1, 4], 22],
  ['devils-bargain', "Devil's Bargain (Abyss)", 'hit', [6, 7, 8], 28],
  ['echo-stone', 'Echo Stone (Echo)', 'echo', [2, 4, 6], 20],
  ['thorn-bush', 'Thorn Bush (Bloom)', 'blast', [3, 6, 9], 24],
];

const previewEvoState = (evo: WeaponEvolutionDef, mode: BeltEvoPreview): EvolutionLiveStateVM => ({
  weaponId: evo.weaponId, evolutionId: evo.id, evolutionName: evo.name, icon: evo.icon, accent: evo.accent,
  phase: mode === 'active' ? 'active' : mode === 'cooldown' ? 'cooldown' : 'charging',
  conditionShort: evolutionConditionShort(evo), conditionFull: evolutionConditionText(evo),
  summary: evo.summary, effectText: evolutionShortVerb(evo), progress: mode === 'progress' || mode === 'almost' ? 2 : 0, target: 3,
  almostReady: mode === 'almost', activeRemainingMs: mode === 'active' ? evo.durationMs : 0,
  activeDurationMs: evo.durationMs, cooldownRemainingMs: mode === 'cooldown' ? 3000 : 0,
  triggersThisFight: mode === 'active' || mode === 'cooldown' ? 1 : 0,
});

const FINISHER_HOLD_PRESETS = [
  [1280, '1.28s (Base)'], [1800, '1.80s (Default)'], [2300, '2.30s'], [3300, '3.30s'], [4280, '4.28s (+3s)'], [6280, '6.28s'],
] as const;
const FINISHER_SPEED_PRESETS = [0.05, 0.1, 0.15, 0.25, 0.5] as const;
const FINISHER_MULT_PRESETS = [1, 2, 3, 5, 10] as const;
const FINISHER_LEAD_PRESETS = [80, 160, 260, 400, 600] as const;
const FINISHER_EASE_PRESETS = [[0, '0ms (Snap)'], [150, '150ms'], [220, '220ms'], [380, '380ms'], [600, '600ms']] as const;
const FINISHER_BANNER_PRESETS = [
  [1000, '1.0s'], [1800, '1.8s (Default)'], [2300, '2.3s'], [3200, '3.2s'], [4000, '4.0s'], [FINISHER_BANNER_DELAY_OFF, 'Off (No Banner)'],
] as const;
const FINISHER_DMG_PRESETS: readonly [FinisherDmgTier, string][] = [['default', 'Default'], [300, '300'], [1000, '1K'], [10000, '10K'], [1000000, '1M']];

const VARIETY_QUAD_A: readonly [string, RunEventType, number][] = [
  ['glass-sword', 'hit', 0],
  ['pinata', 'pinata_break', 2],
  ['flint-spark', 'fire', 9],
  ['ice-block', 'blast', 11],
];

const VARIETY_QUAD_B: readonly [string, RunEventType, number][] = [
  ['prismatic-ray', 'laser', 0],
  ['chaos-shard', 'ricochet', 2],
  ['fortunes-favor', 'coins', 9],
  ['devils-bargain', 'hit', 11],
];

const fmtHold = (ms: number) => `${(ms / 1000).toFixed(2)}s`;
const fmtDelta = (ms: number) => {
  const d = (ms - FINISHER_SLOWMO_BASE_HOLD_MS) / 1000;
  return Math.abs(d) < 0.05 ? 'base' : `${d > 0 ? '+' : ''}${d.toFixed(1)}s`;
};

const FxChip: React.FC<{ label: string; on?: boolean; onPress: () => void; testID?: string }> = React.memo(({ label, on, onPress, testID }) => (
  <StudioChip tone="fx" label={label} active={on} onPress={onPress} testID={testID} />
));
FxChip.displayName = 'FxChip';

const PASSIVE_LIST = Object.values(PASSIVES);
const EVENT_FX_KEYS = Object.keys(EVENT_FX) as RunEventType[];

interface StudioCombatHudHandle {
  onLand: (beat: Beat) => void;
  resetHp: () => void;
}

const StudioCombatHud = React.memo(forwardRef<StudioCombatHudHandle, { appActive: boolean; reduced: boolean }>(
  function StudioCombatHud({ appActive, reduced }, ref) {
    const [hp, setHp] = useState(STUDIO_MAX_HP);
    const enemyConductor = useEnemyConductor({ enemyName: 'Sparring Dummy', hp, maxHp: STUDIO_MAX_HP });
    const fighterConductor = useFighterConductor({ health: 3, maxHealth: 4 });

    useImperativeHandle(ref, () => ({
      resetHp: () => setHp(STUDIO_MAX_HP),
      onLand: (beat: Beat) => {
        if (beat.damage > 0) setHp(cur => (cur - beat.damage <= 0 ? STUDIO_MAX_HP : cur - beat.damage));
        if (beat.quiet) return;
        const foeAct = beat.row.enemy;
        const hitOpts = { hitTier: beat.tier, hitKind: hitKindOf(beat.event.type), moveKind: beat.event.type, damage: beat.displayDamage ?? beat.damage, isLeadBeat: beat.lead };
        if (foeAct === 'criticalHit') enemyConductor.triggerReaction('crit_pain', hitOpts);
        else if (foeAct === 'hit') enemyConductor.triggerReaction('pain', hitOpts);
        else if (foeAct === 'attack' || foeAct === 'regen' || foeAct === 'entrance') enemyConductor.triggerReaction(foeAct);
        else if (foeAct === 'gloat') enemyConductor.triggerReaction('taunt');

        const fAct = beat.row.fighter;
        if (fAct === 'pain') fighterConductor.triggerMistake();
        else if (fAct === 'heal') fighterConductor.triggerMatch({ didHeal: true });
        else if (fAct === 'powerup') fighterConductor.triggerPowerup();
        else if (fAct === 'ecstatic') fighterConductor.triggerMatch({ isMegaMatch: true });
      },
    }), [enemyConductor, fighterConductor]);

    const shownHp = Math.max(0, Math.min(STUDIO_MAX_HP, hp));
    const hpPct = STUDIO_MAX_HP > 0 ? shownHp / STUDIO_MAX_HP : 1;

    return (
      <View style={st.row}>
        <Anchor name="fighter">
          <FighterAvatar character="Orange Tabby" size={44} mood={fighterConductor.mood} reaction={fighterConductor.reaction} streak={fighterConductor.streak} animate={appActive} quiet={reduced} framed />
        </Anchor>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={st.titleRow}>
            <Text style={st.name} numberOfLines={1}>Effects studio</Text>
            <Text style={st.hpText}>{Math.round(shownHp)}/{STUDIO_MAX_HP}</Text>
          </View>
          <View style={st.hp}><View style={[st.hpFill, { transform: [{ scaleX: Math.max(0.001, hpPct) }] }]} /></View>
          <Anchor name="combo" style={{ alignSelf: 'flex-start' }}><Text style={st.small}>COMBO ×4</Text></Anchor>
        </View>
        <Anchor name="foe">
          <View style={st.portrait}>
            <EnemyAvatar
              enemy={{ name: 'Sparring Dummy', icon: 'lorc/daemon-skull', tier: 1 }} size={44} hp={shownHp} maxHp={STUDIO_MAX_HP}
              mood={enemyConductor.mood} variant="full" reaction={enemyConductor.reaction} lastHitDamage={enemyConductor.lastHitDamage}
              hitReactionNonce={enemyConductor.hitReactionNonce} hitTier={enemyConductor.reaction?.hitTier} hitKind={enemyConductor.reaction?.hitKind}
              hideImpactStars animate={appActive} quiet={reduced}
            />
          </View>
        </Anchor>
      </View>
    );
  },
));

interface StudioFlashHandle {
  trigger: () => void;
}

const StudioFlashLayer = React.memo(forwardRef<StudioFlashHandle, { enabled: boolean; stageW: number }>(
  function StudioFlashLayer({ enabled, stageW }, ref) {
    const [flashTrigger, setFlashTrigger] = useState(0);
    useImperativeHandle(ref, () => ({ trigger: () => setFlashTrigger(t => t + 1) }), []);
    return <ChiaroscuroFlash trigger={flashTrigger} enabled={enabled} stageW={stageW} testID="studio-chiaroscuro-flash" />;
  },
));

const StudioBoardGrid: React.FC<{ anchors: ReturnType<typeof useAnchors> }> = React.memo(({ anchors }) => (
  <View ref={anchors.ref('board')} collapsable={false} style={st.board}>
    {[0, 1, 2, 3].map(r => (
      <View key={r} style={st.cardRow}>
        {[0, 1, 2].map(c => {
          const i = r * 3 + c;
          return (
            <View key={i} ref={anchors.ref(`slot:${i}`)} collapsable={false} onLayout={anchors.measure} style={st.slot}>
              <Card card={BOARD[i]} onClick={() => {}} disabled />
            </View>
          );
        })}
      </View>
    ))}
  </View>
));
StudioBoardGrid.displayName = 'StudioBoardGrid';

const StudioPassivesRow: React.FC<{ evo0?: WeaponEvolutionDef }> = React.memo(({ evo0 }) => (
  <View style={[st.row, { flexWrap: 'wrap', gap: 4 }]}>
    {PASSIVE_LIST.map(p => (
      <Anchor key={p.id} name={`passive:${p.id}`}><View style={st.passive}><Icon name={p.icon} size={13} color={T.ink} /></View></Anchor>
    ))}
    {evo0 && (
      <Anchor name={`evo:${evo0.id}`}>
        <View style={[st.passive, { backgroundColor: '#E9D5FF' }]}><Icon name={evo0.icon} size={13} color={T.ink} /></View>
      </Anchor>
    )}
  </View>
));
StudioPassivesRow.displayName = 'StudioPassivesRow';

export default function FxStudio() {
  const params = useLocalSearchParams<{ focus?: string }>();
  const isFinisherFocus = params.focus === 'finisher';
  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const anchors = useAnchors();
  const [stage, setStage] = useState({ w: 0, h: 0 });
  const [speed, setSpeed] = useState(1);
  const [reduced, setReduced] = useState(false);
  const effectiveReduced = reduced || osReduced;
  const hudRef = useRef<StudioCombatHudHandle | null>(null);
  const flashRef = useRef<StudioFlashHandle | null>(null);
  const [beltEvoMode, setBeltEvoMode] = useState<BeltEvoPreview>('progress');
  const [showAll60Weapons, setShowAll60Weapons] = useState(false);
  const [tarantinoMusicOn, setTarantinoMusicOn] = useState(false);
  const [tarantinoWin, setTarantinoWin] = useState<{ id: number; boss: boolean } | null>(null);
  const [tarantinoWinLanded, setTarantinoWinLanded] = useState(false);
  const [tarantinoLoss, setTarantinoLoss] = useState<FatalSourceInfo | null>(null);
  const [finisherDmgTier, setFinisherDmgTier] = useState<FinisherDmgTier>('default');
  const [finisherAutoReplay, setFinisherAutoReplay] = useState(true);
  const [lastFinisherKind, setLastFinisherKind] = useState<'win' | 'boss' | 'loss' | null>(null);
  const [finisherLive, setFinisherLive] = useState<{ kind: 'win' | 'boss' | 'loss'; startedAt: number; leadMs: number; holdMs: number; releaseMs: number } | null>(null);
  const [finisherNowMs, setFinisherNowMs] = useState(0);

  const tarantinoTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tarantinoZoom = useSharedValue(1);
  const tarantinoPanY = useSharedValue(0);
  const tarantinoTilt = useSharedValue(0);

  const dopaminePref = useDopamineMaxEnabled();
  const edgeBouncePref = useEdgeBounceEnabled();
  const finisherHoldMs = useFinisherSlowMoHoldMs();
  const finisherBulletSpeed = useFinisherBulletSpeed();
  const finisherDamageMult = useFinisherDamageMult();
  const finisherLeadMs = useFinisherNormalLeadMs();
  const finisherEaseMs = useFinisherSlowMoEaseMs();
  const finisherBannerDelayMs = useFinisherBannerDelayMs();
  const defeatHoldMs = resolveDefeatBulletTimeMs(finisherHoldMs);
  const shakePref = useScreenShakeEnabled();
  const flashPref = useScreenFlashEnabled();

  const { shakeValues, triggerCombatShake } = useCombatShake({ enabled: !effectiveReduced, reduced: effectiveReduced, stageW: stage.w || 375 });
  const stageCameraStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: shakeValues.translateX.value },
      { translateY: shakeValues.translateY.value + tarantinoPanY.value },
      { rotate: `${shakeValues.rotateDeg.value + tarantinoTilt.value}deg` },
      { scale: tarantinoZoom.value },
    ],
  }));

  const clearTarantinoTimers = useCallback(() => {
    tarantinoTimersRef.current.forEach(clearTimeout);
    tarantinoTimersRef.current = [];
  }, []);

  const resetTarantinoCamera = useCallback(() => {
    cancelAnimation(tarantinoZoom);
    cancelAnimation(tarantinoPanY);
    cancelAnimation(tarantinoTilt);
    tarantinoZoom.value = 1;
    tarantinoPanY.value = 0;
    tarantinoTilt.value = 0;
  }, [tarantinoZoom, tarantinoPanY, tarantinoTilt]);

  const pulseCamera = (zoom: number, panY: number, tilt: number, inDur: number, delayMs: number) => {
    if (effectiveReduced) return;
    const seq = (target: number, rest: number) =>
      withSequence(withTiming(target, { duration: inDur, easing: EASE.enterSoft }), withDelay(delayMs, withTiming(rest, { duration: SLOWMO_RELEASE_MS, easing: EASE.exitSoft })));
    tarantinoZoom.value = seq(zoom, 1);
    tarantinoPanY.value = seq(panY, 0);
    tarantinoTilt.value = seq(tilt, 0);
  };

  useEffect(() => () => {
    fxClock.slow = 1;
    setBulletTime(false);
    clearTarantinoTimers();
    resetTarantinoCamera();
    band.unmuffleMusic(0.12, 0.96);
  }, [clearTarantinoTimers, resetTarantinoCamera]);

  useEffect(() => {
    if (!appActive || !finisherLive) return;
    setFinisherNowMs(Date.now());
    const stopTrack = registerInterval('FxStudio.finisherCountdown');
    const iv = setInterval(() => setFinisherNowMs(Date.now()), 100);
    return () => { clearInterval(iv); stopTrack(); };
  }, [appActive, finisherLive]);

  const handleLand = useCallback(
    (beat: Beat) => {
      hudRef.current?.onLand(beat);
      if (beat.quiet) return;
      const shakeKind = combatShakeKindOf(beat.event.type, beat.tier);
      if (shakeKind) triggerCombatShake(shakeKind, stage.w || 375);
      if (beat.tier >= 3 || beat.event.type === 'perfect_parry') flashRef.current?.trigger();
    },
    [triggerCombatShake, stage.w],
  );

  const handleSegment = useCallback(
    (segment: Extract<Segment, { kind: 'beats' }>) => {
      if (effectiveReduced) return 0;
      return playSounds(soundsFor(segment.events, { weapons: WEAPON_IDS, combo: 4 }), segment.stride);
    },
    [effectiveReduced],
  );

  const fx = useFightFx({ anchors, reduced: effectiveReduced, onSegment: handleSegment, onLand: handleLand });
  const weapons = useMemo(() => WEAPON_IDS.map(id => getArmoryWeapon(id)).filter((w): w is NonNullable<typeof w> => Boolean(w)), []);
  const studioEvos = useMemo<WeaponEvolutionDef[]>(
    () => [defaultEvolutionForWeapon('blast-powder') ?? WEAPON_EVOLUTIONS[0], defaultEvolutionForWeapon('prismatic-ray') ?? WEAPON_EVOLUTIONS[1]].filter((e): e is WeaponEvolutionDef => Boolean(e)),
    [],
  );
  const beltEvolutions = useMemo<EvolutionLiveStateVM[]>(
    () => weapons.map(w => defaultEvolutionForWeapon(w.id)).filter((e): e is WeaponEvolutionDef => Boolean(e)).map((evo, i) => previewEvoState(evo, i === 0 ? beltEvoMode : i === 1 ? 'almost' : 'idle')),
    [weapons, beltEvoMode],
  );

  const playEvents = (events: RunEvent[], opts?: { isFinishingBlow?: boolean }) =>
    fx.play(scriptFor(events, { weapons, reduced: effectiveReduced, isFinishingBlow: opts?.isFinishingBlow }));
  const play = (types: RunEventType[]) => playEvents(types.map(t => sampleEvent(t)));
  const playWeaponShowcase = (weaponId: string, eventType: RunEventType = 'blast', slots: number[] = [1, 4, 7], amount = 22) =>
    playEvents([sampleEvent(eventType, { amount, text: armoryBaseWeapon(weaponId)?.name ?? weaponId, slots, cards: slots.map(i => BOARD[i]), source: `weapon:${weaponId}` })]);

  const playDopamineHyperCascade = (isFinishingBlow = false, dmgOverride: FinisherDmgTier = 'default') => {
    const sc = (base: number) => (dmgOverride === 'default' ? base : Math.max(base, Math.round(base * (dmgOverride / 54))));
    return playEvents([
      sampleEvent('rainbow', { amount: sc(54), slots: [0, 4, 8], cards: [BOARD[0], BOARD[4], BOARD[8]] }),
      sampleEvent('blast', { amount: sc(24), text: '3', slots: [1, 3, 7], cards: [BOARD[1], BOARD[3], BOARD[7]], source: 'w0:blast-powder#0' }),
      sampleEvent('laser', { amount: sc(22), text: '3', slots: [3, 4, 5], cards: [BOARD[3], BOARD[4], BOARD[5]], source: 'w1:prismatic-ray#0' }),
      sampleEvent('ricochet', { amount: sc(18), text: '3', slots: [2, 6, 11], cards: [BOARD[2], BOARD[6], BOARD[11]], source: 'w2:chaos-shard#0' }),
      sampleEvent('fire', { amount: 2, slots: [5, 9], cards: [BOARD[5], BOARD[9]], source: 'w3:flint-spark#0' }),
      sampleEvent('pinata_break', { amount: sc(34), slots: [10], cards: [BOARD[10]], source: 'weapon:pinata' }),
      sampleEvent('coins', { amount: 18, slots: [0, 4, 8], source: 'w5:fortunes-favor#0' }),
      sampleEvent('heal', { amount: 2, slots: [4], source: 'w4:mending-charm#0' }),
    ], { isFinishingBlow });
  };

  const playStress1MDamage = (sustained = false) => {
    EdgeBounceStorage.set(true);
    playDopamineHyperCascade(true, 1000000);
    if (!sustained) return;
    clearTarantinoTimers();
    tarantinoTimersRef.current.push(
      setTimeout(() => playDopamineHyperCascade(true, 1000000), 300),
      setTimeout(() => playDopamineHyperCascade(true, 1000000), 600),
    );
  };

  const playWeaponVarietyQuad = (quad: readonly [string, RunEventType, number][]) =>
    playEvents(
      quad.map(([weaponId, evType, slotIdx]) =>
        sampleEvent(evType, {
          amount: 180,
          text: armoryBaseWeapon(weaponId)?.name ?? weaponId,
          slots: [slotIdx],
          cards: [BOARD[slotIdx]],
          source: `weapon:${weaponId}`,
        }),
      ),
    );

  const playFireCascade = () => playEvents([
    sampleEvent('hit', { amount: 14, slots: [0, 10, 2] }),
    sampleEvent('fire', { amount: 6, slots: [9, 11, 7, 5, 3, 1], source: 'w3:flint-spark#0' }),
    sampleEvent('hit', {
      amount: 24,
      text: 'Burn',
      slots: [9, 11, 7, 5, 3, 1],
      cards: [9, 11, 7, 5, 3, 1].map(i => BOARD[i]),
      source: 'w3:flint-spark#0',
    }),
    sampleEvent('fire', { amount: 1, slots: [4], source: 'w3:flint-spark#0' }),
    sampleEvent('hit', { amount: 4, text: 'Burn', slots: [4], cards: [BOARD[4]], source: 'w3:flint-spark#0' }),
    sampleEvent('coins', { amount: 7 }),
  ]);

  const playBlastCascade = () => playEvents([
    sampleEvent('hit', { amount: 14, slots: [1, 4, 7] }),
    sampleEvent('blast', {
      amount: 28,
      text: '7',
      slots: [0, 3, 6, 10, 8, 5, 2],
      cards: [0, 3, 6, 10, 8, 5, 2].map(i => BOARD[i]),
      source: 'w0:blast-powder#0',
    }),
    sampleEvent('coins', { amount: 7 }),
  ]);

  const evolve = (list: WeaponEvolutionDef[], forceBanner = false) =>
    fx.play(scriptFor(list.map(evo => ({ ...sampleEvent('evolution_start'), text: evo.id, source: `weapon:${evo.weaponId}` })), { weapons, reduced: effectiveReduced, forceBanner }));

  const resetFinisherOverlays = () => {
    clearTarantinoTimers();
    resetTarantinoCamera();
    setTarantinoWin(null);
    setTarantinoWinLanded(false);
    setTarantinoLoss(null);
    setBulletTime(false);
  };

  const playTarantinoWin = (boss: boolean, overrides?: { holdMs?: number; leadMs?: number; dmgTier?: FinisherDmgTier }) => {
    resetFinisherOverlays();
    const id = nextId++;
    const holdMs = (overrides?.holdMs ?? FinisherSlowMoHoldMsStorage.get()) + (boss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
    const leadMs = overrides?.leadMs ?? finisherLeadMs;
    setLastFinisherKind(boss ? 'boss' : 'win');
    setFinisherLive({ kind: boss ? 'boss' : 'win', startedAt: Date.now(), leadMs, holdMs, releaseMs: SLOWMO_RELEASE_MS });
    playDopamineHyperCascade(true, overrides?.dmgTier ?? finisherDmgTier);
    setTarantinoWin({ id, boss });
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        setTarantinoWinLanded(true);
        triggerCombatShake(boss ? 'large' : 'medium', stage.w || 375);
        pulseCamera(1.06, 10, -0.9, MS.panel, Math.max(STAGGER.card, holdMs - MS.panel));
      }, leadMs),
      setTimeout(() => band.finale(true), leadMs + holdMs),
      setTimeout(() => { setTarantinoWin(null); setTarantinoWinLanded(false); setFinisherLive(null); }, leadMs + holdMs + SLOWMO_RELEASE_MS + STAGGER.card),
    );
  };

  const playTarantinoLoss = (overrides?: { holdMs?: number; leadMs?: number }) => {
    resetFinisherOverlays();
    const lossHoldMs = resolveDefeatBulletTimeMs(overrides?.holdMs ?? FinisherSlowMoHoldMsStorage.get());
    const leadMs = Math.min(overrides?.leadMs ?? finisherLeadMs, 260);
    setLastFinisherKind('loss');
    setFinisherLive({ kind: 'loss', startedAt: Date.now(), leadMs, holdMs: lossHoldMs, releaseMs: SLOWMO_RELEASE_MS });
    playEvents([
      sampleEvent('bomb', { amount: 24, slots: [1, 3, 4, 5, 7], cards: [1, 3, 4, 5, 7].map(i => BOARD[i]) }),
      sampleEvent('foe_strike', { text: 'FATAL STRIKE' }),
    ]);
    tarantinoTimersRef.current.push(
      setTimeout(() => {
        band.slowMoDefeat({ defeat: true });
        triggerCombatShake('medium', stage.w || 375);
        pulseCamera(1.045, 6, 1.2, MS.move, Math.max(OVERLAP.secondaryMs, lossHoldMs - MS.move - SLOWMO_RELEASE_MS));
        setTarantinoLoss({ anchor: 'slot:4', tag: 'BOMB!', icon: 'lorc/time-bomb' });
      }, leadMs),
    );
  };

  const maybeAutoReplay = (overrides?: { holdMs?: number; leadMs?: number; dmgTier?: FinisherDmgTier }) => {
    if (!finisherAutoReplay || !lastFinisherKind) return;
    if (lastFinisherKind === 'loss') playTarantinoLoss(overrides);
    else playTarantinoWin(lastFinisherKind === 'boss', overrides);
  };

  const applyHoldMs = (nextMs: number) => {
    const clamped = Math.max(FINISHER_SLOWMO_HOLD_MIN_MS, Math.min(FINISHER_SLOWMO_HOLD_MAX_MS, Math.round(nextMs)));
    FinisherSlowMoHoldMsStorage.set(clamped);
    maybeAutoReplay({ holdMs: clamped });
  };

  const toggleTarantinoMusic = () => {
    if (tarantinoMusicOn) { band.halt(); setTarantinoMusicOn(false); return; }
    band.enterFight({
      arrangement: 'boss', boss: true, status: 'playing', paused: false, hearts: 3, maxHearts: 4,
      timeLeft: 42, timeTotal: 60, foeHp: 0.25, wave: 1, waves: 1, combo: 5, hotStreak: true,
      evolutions: [], evolutionEndsMs: Infinity, idleMs: 0, frozen: false, weapons: WEAPON_IDS,
      alerts: NO_ALERTS, battlePhase: 'battle',
    });
    setTarantinoMusicOn(true);
  };

  const tarantinoWinIgnition = useMemo<SetIgnition | null>(
    () => tarantinoWin ? {
      id: tarantinoWin.id,
      math: { cards: 14, baseCards: 6, collateral: {}, flatBonus: 24, flatItems: [{ label: 'Blast Powder', amount: 24 }], multiplier: 8.5, multItems: [{ label: 'Rainbow Strike', amount: 8.5 }], rainbow: true, extra: 0, hit: 323, diffTraits: 4, sinceLastMs: 1100, combo: 6 },
      lethal: true, foeName: tarantinoWin.boss ? 'Dread Sovereign' : 'Sparring Dummy', isBossOrElite: tarantinoWin.boss, turnDamage: 1480,
    } : null,
    [tarantinoWin],
  );

  const cutInEntries = useMemo<EvolutionCutInEntry[]>(
    () => (fx.cutIn?.recipes ?? []).map(getWeaponEvolution).filter((e): e is WeaponEvolutionDef => Boolean(e)).map(evo => ({
      evolution: evo, weapon: weapons.find(w => w.id === evo.weaponId) ?? getArmoryWeapon(evo.weaponId),
      durationSec: Math.max(1, Math.round(evo.durationMs / 1000)),
    })),
    [fx.cutIn, weapons],
  );
  const bannerEntries = useMemo<EvolutionBannerEntry[]>(
    () => (fx.banner?.recipes ?? []).map(getWeaponEvolution).filter((e): e is WeaponEvolutionDef => Boolean(e)).map(evo => ({
      id: evo.id, name: evo.name, icon: evo.icon, text: evolutionShortVerb(evo),
      seconds: Math.max(1, Math.round(evo.durationMs / 1000)),
      weapon: weapons.find(w => w.id === evo.weaponId) ?? getArmoryWeapon(evo.weaponId),
    })),
    [fx.banner, weapons],
  );

  const finisherParamRows: readonly { label: string; items: { key: string; label: string; on: boolean; testID: string; onPress: () => void }[] }[] = [
    { label: 'Bullet-Time Speed (Particle Slow-Mo)', items: FINISHER_SPEED_PRESETS.map(s => ({ key: String(s), label: `${s}×`, on: Math.abs(finisherBulletSpeed - s) < 0.005, testID: `fx-finisher-speed-${s}`, onPress: () => { FinisherBulletSpeedStorage.set(s); maybeAutoReplay(); } })) },
    { label: 'Finisher VFX Weight (Simulated Damage Mult)', items: FINISHER_MULT_PRESETS.map(m => ({ key: String(m), label: `${m}×`, on: finisherDamageMult === m, testID: `fx-finisher-mult-${m}`, onPress: () => { FinisherDamageMultStorage.set(m); maybeAutoReplay(); } })) },
    { label: 'Test Hit Damage Tier (Lab Cascade)', items: FINISHER_DMG_PRESETS.map(([v, label]) => ({ key: String(v), label, on: finisherDmgTier === v, testID: `fx-finisher-dmg-${v}`, onPress: () => { setFinisherDmgTier(v); maybeAutoReplay({ dmgTier: v }); } })) },
    { label: '1× Normal Speed Before Slow-Mo', items: FINISHER_LEAD_PRESETS.map(ms => ({ key: String(ms), label: `${ms}ms`, on: Math.abs(finisherLeadMs - ms) < 20, testID: `fx-finisher-lead-${ms}`, onPress: () => { FinisherNormalLeadMsStorage.set(ms); maybeAutoReplay({ leadMs: ms }); } })) },
    { label: `Slow-Mo Deceleration Easing (1× → ${finisherBulletSpeed}×)`, items: FINISHER_EASE_PRESETS.map(([ms, label]) => ({ key: String(ms), label, on: Math.abs(finisherEaseMs - ms) < 20, testID: `fx-finisher-ease-${ms}`, onPress: () => { FinisherSlowMoEaseMsStorage.set(ms); maybeAutoReplay(); } })) },
    { label: 'Victory Screen Delay (Unobstructed Chaos Before Banner)', items: FINISHER_BANNER_PRESETS.map(([ms, label]) => ({ key: String(ms), label, on: ms === FINISHER_BANNER_DELAY_OFF ? finisherBannerDelayMs === FINISHER_BANNER_DELAY_OFF : Math.abs(finisherBannerDelayMs - ms) < 50, testID: `fx-finisher-banner-${ms === FINISHER_BANNER_DELAY_OFF ? 'off' : ms}`, onPress: () => { FinisherBannerDelayMsStorage.set(ms); maybeAutoReplay(); } })) },
  ];

  const renderLiveStatus = () => {
    if (!finisherLive) return null;
    const elapsed = Math.max(0, finisherNowMs - finisherLive.startedAt);
    const total = finisherLive.leadMs + finisherLive.holdMs + finisherLive.releaseMs;
    const inLead = elapsed < finisherLive.leadMs;
    const inHold = !inLead && elapsed < finisherLive.leadMs + finisherLive.holdMs;
    const holdRemSec = Math.max(0, (finisherLive.leadMs + finisherLive.holdMs - elapsed) / 1000);
    const pct = total > 0 ? Math.max(0.01, Math.min(1, elapsed / total)) : 1;
    return (
      <View style={st.finisherLiveBox} testID="fx-finisher-live-status">
        <View style={st.finisherLiveTop}>
          <Text style={st.finisherLivePhase} numberOfLines={1}>
            {inLead ? `⚡ STRIKE LEAD-IN (${finisherLive.leadMs}ms)` : inHold ? `🎬 ${finisherBulletSpeed}× SLOW-MO · ${holdRemSec.toFixed(1)}s left` : '✨ RELEASING → REWARDS'}
          </Text>
          <Text style={st.finisherLiveTimer}>{(elapsed / 1000).toFixed(1)}s / {(total / 1000).toFixed(1)}s</Text>
        </View>
        <View style={st.finisherProgressTrack}>
          <View style={[st.finisherProgressFill, finisherLive.kind === 'loss' && st.finisherProgressFillLoss, { transform: [{ scaleX: pct }] }]} />
        </View>
      </View>
    );
  };

  return (
    <AnchorsProvider value={anchors} quiet={effectiveReduced}>
      <View style={st.page}>
        <Animated.View
          testID="fx-stage-root"
          style={[st.fight, stageCameraStyle]}
          onLayout={e => setStage({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
        >
          <View ref={anchors.rootRef} collapsable={false} pointerEvents="none" style={StyleSheet.absoluteFill} />
          <View style={st.hud}>
            <StudioCombatHud ref={hudRef} appActive={appActive} reduced={reduced} />
            <View style={[st.row, { flexWrap: 'wrap', gap: 6 }]}>
              <Anchor name="hearts"><View style={st.stat}><Text style={st.statText}>♥ 3/4</Text></View></Anchor>
              <Anchor name="clock">
                <View style={[st.stat, fx.busy && st.statHeld]} testID="studio-clock">
                  <Icon name="lorc/stopwatch" size={14} color={fx.busy ? COLORS.logicTeal : T.ink} />
                  <Text style={st.statText}>{fx.busy ? 'held' : '60s'}</Text>
                </View>
              </Anchor>
              <View style={{ flex: 1 }} />
              <Anchor name="coins"><View style={st.stat}><Icon name="lorc/crown-coin" size={14} color="#E0A800" /><Text style={st.statText}>120</Text></View></Anchor>
              <Anchor name="hint"><View style={[st.stat, { backgroundColor: T.yellow }]}><Icon name="lorc/light-bulb" size={14} color={T.ink} /><Text style={st.statText}>3</Text></View></Anchor>
            </View>
            <StudioPassivesRow evo0={studioEvos[0]} />
            <GearBelt weapons={weapons} evolutions={beltEvolutions} active={!fx.busy} effects={!reduced} reduced={reduced} width={stage.w} onInspect={() => {}} />
          </View>

          <StudioBoardGrid anchors={anchors} />

          <FxStage fx={fx} anchors={anchors} size={stage} effects={!effectiveReduced} edgeBounce={edgeBouncePref} />
          <KillCamOverlay
            ignition={tarantinoWinIgnition} victory={Boolean(tarantinoWin)} stars={3} endReason="defeated"
            damageReceived={0} mistakes={0} hasHearts heartsLeft={4} isBoss={Boolean(tarantinoWin?.boss)}
            holdMs={finisherHoldMs} bannerDelayMs={finisherBannerDelayMs} easeInMs={finisherEaseMs} cinemaMode="full"
            triggerNow={tarantinoWin ? tarantinoWinLanded : false}
            onSkip={() => { resetFinisherOverlays(); setFinisherLive(null); }}
            anchors={anchors} stageSize={stage} enabled={!effectiveReduced} reduced={effectiveReduced}
          />
          <DefeatFreezeOverlay
            active={Boolean(tarantinoLoss)} fatal={tarantinoLoss} anchors={anchors} stageSize={stage}
            enabled={!effectiveReduced} reduced={effectiveReduced} bulletTime={!effectiveReduced} durationMs={defeatHoldMs}
            onComplete={() => { resetFinisherOverlays(); setFinisherLive(null); band.finale(false); }}
          />
          <StudioFlashLayer ref={flashRef} enabled={!effectiveReduced} stageW={stage.w || 375} />
          {fx.cutIn && cutInEntries.length > 0 && (
            <EvolutionCutIn key={fx.cutIn.key} evolutions={cutInEntries} weapons={weapons} size={stage} onDone={fx.dismissCutIn} />
          )}
          {fx.banner && bannerEntries.length > 0 && (
            <View style={st.bannerWrap} pointerEvents="none"><EvolutionBanner entries={bannerEntries} seq={fx.banner.key} /></View>
          )}
        </Animated.View>

        <ScrollView style={st.controls} contentContainerStyle={st.controlsBody}>
          <View style={[st.finisherLabCard, isFinisherFocus && st.finisherLabCardFocused]} testID="fx-finisher-feel-lab">
            <View style={st.finisherHeaderRow}>
              <Text style={st.finisherLabTitle}>FINISHING BLOW FEEL LAB</Text>
              <Text style={st.finisherLabBadge} testID="fx-finisher-readout">
                {fmtHold(finisherHoldMs)} ({fmtDelta(finisherHoldMs)}) · {finisherBulletSpeed}× · {finisherDamageMult}× DMG
              </Text>
            </View>
            <Text style={st.finisherSubcopy}>
              Tweak real-time slow-mo hold, bullet-time speed, VFX damage weight &amp; edge bounce — changes apply live here and in real battles.
            </Text>
            {renderLiveStatus()}

            <View style={studioStyles.chipRow}>
              <FxChip label="▶ Win Finisher" on={Boolean(tarantinoWin && !tarantinoWin.boss)} onPress={() => playTarantinoWin(false)} testID="fx-tarantino-win" />
              <FxChip label="★ Boss KO" on={Boolean(tarantinoWin?.boss)} onPress={() => playTarantinoWin(true)} testID="fx-tarantino-boss-win" />
              <FxChip label="✕ Loss Finisher" on={Boolean(tarantinoLoss)} onPress={() => playTarantinoLoss()} testID="fx-tarantino-loss" />
              <FxChip label={tarantinoMusicOn ? '♪ Music ON' : '♪ Music OFF'} on={tarantinoMusicOn} onPress={toggleTarantinoMusic} testID="fx-tarantino-music" />
              <FxChip label={finisherAutoReplay ? '↻ Auto-Replay ON' : '↻ Auto-Replay OFF'} on={finisherAutoReplay} onPress={() => setFinisherAutoReplay(v => !v)} testID="fx-finisher-auto-replay" />
            </View>

            <View style={st.finisherParamBlock}>
              <View style={st.finisherParamRow}>
                <Text style={st.finisherParamLabel} numberOfLines={1}>Slow-Mo Hold (Real Time)</Text>
                <StudioStepper
                  valueText={`${fmtHold(finisherHoldMs)} (${fmtDelta(finisherHoldMs)})`}
                  decLabel="−0.5s" incLabel="+0.5s"
                  decTestID="fx-finisher-hold-minus" valueTestID="fx-finisher-hold-value" incTestID="fx-finisher-hold-plus"
                  onDec={() => applyHoldMs(finisherHoldMs - 500)} onInc={() => applyHoldMs(finisherHoldMs + 500)}
                />
              </View>
              <View style={studioStyles.chipRow}>
                {FINISHER_HOLD_PRESETS.map(([ms, label]) => (
                  <FxChip key={ms} label={label} on={Math.abs(finisherHoldMs - ms) < 50} onPress={() => applyHoldMs(ms)} testID={`fx-finisher-hold-${ms}`} />
                ))}
              </View>
            </View>

            {finisherParamRows.map(row => (
              <View key={row.label} style={st.finisherParamBlock}>
                <Text style={st.finisherParamLabel}>{row.label}</Text>
                <View style={studioStyles.chipRow}>
                  {row.items.map(it => <FxChip key={it.key} label={it.label} on={it.on} onPress={it.onPress} testID={it.testID} />)}
                </View>
              </View>
            ))}

            <View style={studioStyles.chipRow}>
              <FxChip label={edgeBouncePref ? '⇄ Edge Bounce ON' : '⇄ Edge Bounce OFF'} on={edgeBouncePref} onPress={() => { EdgeBounceStorage.set(!edgeBouncePref); maybeAutoReplay(); }} testID="fx-finisher-edge-bounce" />
              <FxChip label="Reset Finisher Defaults" onPress={() => { resetFinisherTuningDefaults(); EdgeBounceStorage.set(true); setFinisherDmgTier('default'); }} testID="fx-finisher-reset" />
            </View>
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Speed &amp; Accessibility</Text>
            {SPEEDS.map(s => <FxChip key={s} label={s === 1 ? 'Real time' : `${s}× slower`} on={speed === s} onPress={() => { fxClock.slow = s; setSpeed(s); }} testID={`fx-speed-${s}`} />)}
            <FxChip label={reduced ? 'Effects off' : 'Effects on'} on={!reduced} onPress={() => setReduced(r => !r)} testID="fx-reduced" />
            <FxChip label={dopaminePref ? 'Dopamine Max ON' : 'Dopamine Max OFF'} on={dopaminePref} onPress={() => DopamineMaxStorage.set(!dopaminePref)} testID="fx-toggle-dopamine" />
            <FxChip label={edgeBouncePref ? 'Edge Bounce ON' : 'Edge Bounce OFF'} on={edgeBouncePref} onPress={() => EdgeBounceStorage.set(!edgeBouncePref)} testID="fx-toggle-edge-bounce" />
            <FxChip label={shakePref ? 'Shake on' : 'Shake off'} on={shakePref} onPress={() => ScreenShakeStorage.set(!shakePref)} testID="fx-toggle-shake" />
            <FxChip label={flashPref ? 'Flash on' : 'Flash off'} on={flashPref} onPress={() => ScreenFlashStorage.set(!flashPref)} testID="fx-toggle-flash" />
            <FxChip label="Reset HP" onPress={() => hudRef.current?.resetHp()} testID="fx-reset-hp" />
            <FxChip label="Grade Visual & Sound FX →" on onPress={() => router.push('/fx-feedback' as Href)} testID="fx-open-grading-deck" />
            <FxChip label="Rewards & Summit Studio →" on onPress={() => router.push('/dev/rewards' as Href)} testID="fx-open-rewards-studio" />
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Belt Evolution HUD State</Text>
            {BELT_EVO_MODES.map(([mode, label]) => <FxChip key={mode} label={label} on={beltEvoMode === mode} onPress={() => setBeltEvoMode(mode)} testID={`fx-belt-evo-${mode}`} />)}
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>1M-Damage Stress &amp; Weapon Variety Bench</Text>
            <FxChip label="1,000,000 DMG Burst (Bounce)" onPress={() => playStress1MDamage(false)} testID="fx-stress-1m-bounce" />
            <FxChip label="1,000,000 DMG Sustained Waves" onPress={() => playStress1MDamage(true)} testID="fx-stress-1m-sustained" />
            <FxChip label="Variety Quad A (Slice/Piñata/Fire/Ice)" onPress={() => playWeaponVarietyQuad(VARIETY_QUAD_A)} testID="fx-weapon-variety-quad-a" />
            <FxChip label="Variety Quad B (Prism/Chaos/Gold/Abyss)" onPress={() => playWeaponVarietyQuad(VARIETY_QUAD_B)} testID="fx-weapon-variety-quad-b" />
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Dopamine Max · Vampire Survivors Showcase</Text>
            <FxChip label="HYPER-CASCADE (8-Weapon Chain!)" on onPress={() => playDopamineHyperCascade(false)} testID="fx-dopamine-hyper-cascade" />
            <FxChip label={`HYPER-CASCADE · Finisher ${finisherDamageMult}×`} onPress={() => playDopamineHyperCascade(true, finisherDmgTier)} testID="fx-dopamine-finisher-cascade" />
            {DOPAMINE_SHOWCASE_WEAPONS.map(([id, label, ev, slots, amt]) => (
              <FxChip key={id} label={label} onPress={() => playWeaponShowcase(id, ev, slots, amt)} testID={`fx-dopamine-${id}`} />
            ))}
            <FxChip label={showAll60Weapons ? 'Hide All 60 Weapons' : `Audition All ${ALL_ARMORY_WEAPON_IDS.length} Weapons`} on={showAll60Weapons} onPress={() => setShowAll60Weapons(v => !v)} testID="fx-dopamine-all-60-toggle" />
            {showAll60Weapons && ALL_ARMORY_WEAPON_IDS.map((id, idx) => (
              <FxChip key={id} label={armoryBaseWeapon(id)?.name ?? id} onPress={() => playWeaponShowcase(id, 'blast', [idx % 4, ((idx % 4) + 4) % 12, ((idx % 4) + 8) % 12], 24)} testID={`fx-weapon-${id}`} />
            ))}
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Wave 4 VFX Showcase</Text>
            <FxChip label="4-Stage Explosion (6 slots)" onPress={() => playEvents([sampleEvent('blast', { amount: 28, text: '6', slots: [0, 1, 3, 4, 6, 7] })])} testID="fx-showcase-explosion" />
            <FxChip label="Chiaroscuro Flash + Edge Starburst (MEGA)" onPress={() => playEvents([sampleEvent('hit', { amount: 64, slots: [0, 4, 8] })])} testID="fx-showcase-mega" />
            <FxChip label="2f Snap Beam + Sparks" onPress={() => playEvents([sampleEvent('laser', { amount: 16, text: '3', slots: [3, 4, 5] })])} testID="fx-showcase-beam" />
            <FxChip label="Foe Strike (no foe flinch)" onPress={() => playEvents([sampleEvent('foe_strike')])} testID="fx-showcase-foe-strike" />
            <FxChip label="Evo Almost-Ready Pulse" onPress={() => { setBeltEvoMode('almost'); playEvents([sampleEvent('evo_almost')]); }} testID="fx-showcase-evo-almost" />
            <FxChip label="Evo Charge Bolt" onPress={() => playEvents([sampleEvent('evo_charge')])} testID="fx-showcase-evo-charge" />
            <FxChip label="Holo Card Spawn" onPress={() => playEvents([sampleEvent('holo_spawn')])} testID="fx-showcase-holo" />
            <FxChip label="Shake: Small (Y)" onPress={() => triggerCombatShake('small', stage.w || 375)} testID="fx-shake-small" />
            <FxChip label="Shake: Medium (XY)" onPress={() => triggerCombatShake('medium', stage.w || 375)} testID="fx-shake-medium" />
            <FxChip label="Shake: Large (XY+Roll)" onPress={() => triggerCombatShake('large', stage.w || 375)} testID="fx-shake-large" />
            <FxChip label="Flash: Chiaroscuro (112ms)" onPress={() => flashRef.current?.trigger()} testID="fx-flash-chiaroscuro" />
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Play</Text>
            <FxChip label="A Set and what it sets off" onPress={() => play(CASCADE)} testID="fx-cascade" />
            <FxChip label="Blast Powder Domino Cascade (7 touching)" onPress={playBlastCascade} testID="fx-blast-cascade" />
            <FxChip label="Synchronous Fire Cascade (2 waves)" onPress={playFireCascade} testID="fx-fire-cascade" />
            <FxChip label="Evolution (Cut-In)" onPress={() => evolve(studioEvos.slice(0, 1))} testID="fx-evolution" />
            <FxChip label="Two evolutions at once" onPress={() => evolve(studioEvos)} testID="fx-evolution-2" />
            <FxChip label="Repeat Evolution Banner" onPress={() => evolve(studioEvos, true)} testID="fx-evolution-banner" />
          </View>

          <View style={studioStyles.chipRow}>
            <Text style={st.heading}>Every event</Text>
            {EVENT_FX_KEYS.map(type => (
              <FxChip key={type} label={EVENT_FX[type] ? type : `${type} (nothing)`} onPress={() => play([type])} testID={`fx-event-${type}`} />
            ))}
          </View>
        </ScrollView>
      </View>
    </AnchorsProvider>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: T.paper, alignItems: 'center' },
  fight: { width: '100%', maxWidth: 480, backgroundColor: '#E8F3E4', overflow: 'hidden' },
  hud: { backgroundColor: T.white, borderBottomWidth: 2, borderBottomColor: T.ink, padding: 10, gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  portrait: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, borderColor: T.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: T.white },
  name: { flexShrink: 1, fontWeight: '900', fontSize: 15, color: T.ink },
  hpText: { fontSize: 11, fontWeight: '800', color: T.ink, opacity: 0.75, fontVariant: ['tabular-nums'] },
  small: { fontSize: 11, fontWeight: '900', color: COLORS.impactOrange },
  hp: { height: 16, borderRadius: 4, borderWidth: 2, borderColor: T.ink, backgroundColor: '#F1E9E0', overflow: 'hidden' },
  hpFill: { ...StyleSheet.absoluteFillObject, backgroundColor: COLORS.impactRed, transformOrigin: 'left center' },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 2, borderColor: T.ink, backgroundColor: T.white },
  statHeld: { backgroundColor: '#D4F4EE', borderColor: COLORS.logicTeal },
  statText: { fontWeight: '900', color: T.ink, fontSize: 13 },
  passive: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: T.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: T.paper },
  board: { paddingVertical: 8, paddingHorizontal: 44, gap: 6 },
  cardRow: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1, aspectRatio: 0.95 },
  bannerWrap: { position: 'absolute', left: 0, right: 0, top: 72, zIndex: 260 },
  controls: { width: '100%', maxWidth: 480, flex: 1 },
  controlsBody: { padding: 10, gap: 10 },
  heading: { width: '100%', fontSize: 11, fontWeight: '900', letterSpacing: 1.5, color: T.ink, opacity: 0.7, textTransform: 'uppercase' },
  finisherLabCard: { backgroundColor: '#FFFBF0', borderWidth: 2, borderColor: T.ink, borderRadius: 10, padding: 10, gap: 8 },
  finisherLabCardFocused: { borderColor: T.amber, borderWidth: 2.5, backgroundColor: '#FFF8E1' },
  finisherHeaderRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  finisherLabTitle: { fontSize: 12, fontWeight: '900', letterSpacing: 1.1, color: '#92400E' },
  finisherLabBadge: { fontSize: 10.5, fontWeight: '800', color: T.ink, backgroundColor: '#FEF3C7', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  finisherSubcopy: { fontSize: 11, fontWeight: '600', color: '#57534E', lineHeight: 15 },
  finisherLiveBox: { backgroundColor: '#1C1917', borderRadius: 7, paddingHorizontal: 9, paddingVertical: 6, gap: 5 },
  finisherLiveTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  finisherLivePhase: { fontSize: 11, fontWeight: '900', color: '#FDE68A', flex: 1 },
  finisherLiveTimer: { fontSize: 11, fontWeight: '800', color: '#E7E5E4', fontVariant: ['tabular-nums'] },
  finisherProgressTrack: { height: 6, borderRadius: 3, backgroundColor: '#44403C', overflow: 'hidden' },
  finisherProgressFill: { ...StyleSheet.absoluteFillObject, backgroundColor: '#F5B800', transformOrigin: 'left center' },
  finisherProgressFillLoss: { backgroundColor: '#EF4444' },
  finisherParamBlock: { gap: 5, paddingTop: 2 },
  finisherParamRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  finisherParamLabel: { fontSize: 11, fontWeight: '800', color: T.ink, flexShrink: 1 },
});
