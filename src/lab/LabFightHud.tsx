/**
 * Everything around the board in a fight, and it is not much: a row with pause, your build, the clock and the hint, and
 * under it the scene, with your hero, your hearts, your friends, the foe and its health
 * (docs/plans/2027-01-01-calm-fight-design.md). Whatever else there is to know is one tap away: on your hero, on the foe,
 * in the build, on the pause page. What matters only now and then comes up as one line over the scene and goes again.
 *
 * Three shapes, one group of pieces: `top` over the board of a phone or a tablet held upright, `side` beside the board of a
 * phone on its side, `tall` beside the board of a laptop or a tablet on its side.
 *
 * Its size never changes during a fight, so the board never moves.
 */
import React, { memo, useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer, WeaponArtIcon, type CraftIconName } from '@/components/papercraft';
import { HpBar } from '@/components/battle/HpBar';
import { StageAtmosphereOverlay } from '@/components/battle/StageAtmosphereOverlay';
import StageBackdrop from '@/components/battle/StageBackdrop';
import { INK, TactilePressable } from '@/components/ui';
import { getBiome, type BiomeId } from '@/utils/biomes';
import type { useAnchors } from '@/fx/anchors';
import { PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, exitMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { canUseHintWithDare } from './bigBrainEngine';
import { LAB_ENEMY_ABILITY_MAP, LAB_WEAPON_MAP, getLabEnemySquad, getLabFighterPassive } from './catalog';
import { labFoeAlso, labFoeSays } from './foeSays';
import { foeNowLabel, foeWarning } from './foeNow';
import { relicCount, type LabFightRuntimeState, type LabRunRuntimeState } from './engine';
import { labHeroBullets } from './itemBullets';
import { LAB_WEAPON_ART_MAP } from './itemArt';
import { LabBullets } from './LabBullets';
import { LabChestCarried } from './LabChestFlight';
import { LabEnemySquadStage } from './LabEnemySquadStage';
import { LabFightBar } from './LabFightBar';
import { LabHearts, LabHeartTag } from './LabHearts';
import { heroTell } from './heroRules';
import { LabHeroTell } from './LabHeroTell';
import { LabSentence } from './LabItemCard';
import { LabLearnLine, LabMissNote } from './LabLearnLine';
import { LabTopRow } from './LabPlace';
import { SET_RULE } from './setCheck';
import type { ChainStep, LabFightState, LabRunState } from './types';

/** Whose card is open: a tap on your hero, or on the foe. */
export type LabInspect = 'hero' | 'foe';

export interface LabFightHudProps {
  run: LabRunState;
  fight: LabFightState;
  anchors: ReturnType<typeof useAnchors>;
  biomeId: BiomeId;
  displayHp: number;
  hitNonce: number;
  lastHitDmg: number | null;
  /** Which enemy in a multi-foe Endless squad is currently displayed in front (lags until chain KO lands). */
  displaySquadIdx?: number;
  /** Index of an enemy currently playing its mid-wave KO tumble-off beat. */
  koVisualIdx?: number | null;
  /** The step playing right now, or null while the board is quiet. */
  step: ChainStep | null;
  onPause: () => void;
  onOpenBuild: () => void;
  onHint: () => void;
  /** Out of the demo. */
  onExit: () => void;
  shieldNotice: boolean;
  traitNotice: string | null;
  /** A Treasure Chest stands by your hero, to be opened after the fight. */
  chest?: boolean;
  /** It has just arrived. */
  chestNotice?: boolean;
  live: boolean;
  reduced: boolean;
  topInset: number;
  /** The width it has, and the height of the whole screen. */
  roomW: number;
  roomH: number;
  /** Beside the board, not over it. */
  wide: boolean;
  coop?: boolean;
  /** Your friends, next to your hero. They are told how wide their place is. */
  team?: (room: number) => React.ReactNode;
  /** One line for a moment: what a friend did, or what just saved you. */
  news?: string | null;
  /** The line to your friends is broken: said calmly, for as long as it is. */
  offline?: string | null;
  /** The demo's coach. While it is here, everything a first fight does not need stays away. */
  demo?: React.ReactNode;
  /** Still learning the traits: the Match check comes up while you pick. */
  learning?: boolean;
  /** The first floors of somebody new: nothing about the hero's habit yet. */
  calm?: boolean;
  /** From this many seconds the clock is red. */
  hotSecs?: number;
  /** What to do now, for somebody who is new or stuck. */
  tip?: string | null;
  onSkipDemo?: () => void;
  /** Opens the full hero `? Info` modal from the tapped hero inspect card. */
  onExplainHero?: () => void;
  inspect?: LabInspect | null;
  onInspectChange?: (next: LabInspect | null) => void;
}

/** Looking this long without a Match calls the hint, and then again after every such pause. */
const HINT_CALL = { afterMs: 12000, againMs: 9000 } as const;
/** So many seconds before the clock turns red the hint is worth a look too. */
const HINT_BEFORE_HOT_SECS = 10;

interface NoticeSays { id?: string; text: string; color: string; icon: CraftIconName; testID?: string }

const Notice: React.FC<NoticeSays & { big: boolean; leaving: boolean; reduced: boolean }> = ({ text, color, icon, big, leaving, reduced, testID }) => {
  const textScale = useTextScale();
  const px = scaleText(big ? 16.5 : 13, textScale);
  const shown = useSharedValue(0);
  const scale = useSharedValue<number>(reduced ? 1 : SCALE.starStart);
  useEffect(() => {
    shown.value = stayTiming(1, { duration: Math.round(MS.feedback / 2), easing: EASE.ui });
    if (!reduced) scale.value = withSpring(1, SPRING.lively);
    return () => { cancelAnimation(shown); cancelAnimation(scale); };
  }, [reduced, scale, shown]);
  useEffect(() => { if (leaving) shown.value = stayTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }); }, [leaving, shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[s.notice, { backgroundColor: color }, pop]} testID={testID} accessibilityLiveRegion="polite">
      <CraftIcon name={icon} size={big ? 21 : 16} />
      <Text style={[s.noticeText, { fontSize: px, lineHeight: Math.round(px * 1.24) }]}>{text}</Text>
    </Animated.View>
  );
};

/** One line at a time. The last one fades when there is nothing more to say. */
const NoticeSlot: React.FC<{ says: NoticeSays | null; big: boolean; reduced: boolean }> = ({ says, big, reduced }) => {
  const [last, setLast] = useState(says);
  if (says && (says.text !== last?.text || says.id !== last.id)) setLast(says);
  const gone = !says;
  useEffect(() => {
    if (!gone) return;
    const t = setTimeout(() => setLast(null), exitMs(MS.quick));
    return () => clearTimeout(t);
  }, [gone]);
  if (!last) return null;
  return <Notice key={last.id ?? last.text} {...last} testID={gone ? undefined : last.testID} big={big} leaving={gone} reduced={reduced} />;
};

/** The demo's weapon stands beside the hero, where the hearts are later, and hops when it goes off. */
const DemoWeapon: React.FC<{ id: string; now: boolean; reduced: boolean }> = ({ id, now, reduced }) => {
  const weapon = LAB_WEAPON_MAP.get(id);
  const scale = useSharedValue<number>(reduced ? 1 : SCALE.starStart);
  useEffect(() => { if (!reduced) scale.value = withSpring(1, SPRING.lively); }, [reduced, scale]);
  useEffect(() => {
    if (!now || reduced) return;
    scale.value = withSequence(withTiming(SCALE.slam, { duration: MS.feedback, easing: EASE.enter }), withSpring(1, SPRING.lively));
    return () => cancelAnimation(scale);
  }, [now, reduced, scale]);
  const hop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View testID={`lab-belt-weapon-${id}`} style={[s.demoWeapon, hop]} accessible accessibilityLabel={`Your ${weapon?.name ?? 'weapon'}`}>
      <WeaponArtIcon weaponId={LAB_WEAPON_ART_MAP[id] ?? id} fallbackIcon={weapon?.icon ?? 'lorc/crossed-swords'} size={32} color={weapon?.accent ?? INK} />
    </Animated.View>
  );
};

/** How big everybody is, by the room there is. */
const sizesFor = (shape: 'top' | 'side' | 'tall', w: number, h: number, team: boolean) => {
  if (shape === 'top') {
    if (w >= 680) return { button: 54, hero: 116, foe: 134, stage: 142, heart: 27, bar: 32 };
    return h <= 700 ? { button: 44, hero: 64, foe: 72, stage: 84, heart: 18, bar: 25 } : { button: 44, hero: 80, foe: 92, stage: 100, heart: 21, bar: 27 };
  }
  if (shape === 'side') {
    const foe = Math.round(Math.min(150, (h - 176) * 0.72, (w - 40) * (team ? 0.36 : 0.5)));
    return { button: 44, hero: Math.round(foe * 0.88), foe, stage: foe + 6, heart: 23, bar: 27 };
  }
  const foe = Math.round(Math.min(300, w * (team ? 0.56 : 0.64), h * 0.33));
  return { button: w >= 400 ? 54 : 46, hero: Math.round(foe * (team ? 0.62 : 0.7)), foe, stage: foe + 6, heart: 26, bar: 32 };
};

export const LabFightHud: React.FC<LabFightHudProps> = memo(function LabFightHud({
  run, fight, anchors, biomeId, displayHp, hitNonce, lastHitDmg, displaySquadIdx, koVisualIdx = null, step,
  onPause, onOpenBuild, onHint, onExit, shieldNotice, traitNotice, chest = false, chestNotice = false,
  live, reduced, topInset, roomW, roomH, wide, coop = false, team, news = null, offline = null, demo, onSkipDemo, onExplainHero, learning = false, calm = false, hotSecs = 15, tip = null,
  inspect: controlledInspect, onInspectChange,
}) {
  const textScale = useTextScale();
  const [ownInspect, setOwnInspect] = useState<LabInspect | null>(null);
  const inspect = onInspectChange ? controlledInspect ?? null : ownInspect;
  const setInspect = onInspectChange ?? setOwnInspect;
  const show = (who: LabInspect) => setInspect(inspect === who ? null : who);

  const shape = !wide ? 'top' : roomH >= 560 ? 'tall' : 'side';
  const size = sizesFor(shape, roomW, roomH, Boolean(team));
  const narrow = roomW < 360;
  const biome = getBiome(biomeId);
  const passive = getLabFighterPassive(run.fighter);
  const secs = Math.ceil(fight.timeLeftMs / 1000), hearts = fight.caged ? 0 : run.hearts;
  const tell = demo || calm ? null : heroTell(run.fighter, fight);
  /** The place between your hero and the foe: your hearts, or your friends. */
  const [between, setBetween] = useState(0);

  // The line for a learner has its own place, kept from the first second: the board never moves. Somebody who starts to
  // need it in the middle of a fight gets it over the scene.
  const [line, setLine] = useState({ floor: run.floor, on: learning || tip !== null });
  if (line.floor !== run.floor) setLine({ floor: run.floor, on: learning || tip !== null });
  const hasLine = line.on && !demo;

  // ── The foe, or the front one of several ──
  const squad = useMemo(() => getLabEnemySquad(fight.enemy), [fight.enemy]);
  const many = !demo && squad.length > 1;
  const front = many ? Math.max(0, Math.min(squad.length - 1, displaySquadIdx ?? fight.squadIndex ?? 0)) : 0;
  const maxHps = many && fight.squadMaxHps?.length === squad.length ? fight.squadMaxHps : null;
  const foeMax = maxHps ? maxHps[front] : fight.foeMaxHp;
  const behind = maxHps ? maxHps.slice(front + 1).reduce((sum, hp) => sum + hp, 0) : 0;
  const foeHp = !maxHps ? displayHp : koVisualIdx === front ? 0 : Math.max(0, Math.min(foeMax, Math.round(displayHp - behind)));
  const foeLeft = many ? Math.max(1, squad.length - front) : 1;

  // ── The hint ──
  const dareRt = (fight as LabFightRuntimeState).dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
  const hintLocked = !canUseHintWithDare(dareRt);
  const hintOff = run.hints <= 0 || Boolean(fight.caged) || hintLocked;
  const waited = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  const hintCalls = hintOff || demo || fight.activeHintCardIds?.length ? 0 : waited >= HINT_CALL.afterMs ? 1 + Math.floor((waited - HINT_CALL.afterMs) / HINT_CALL.againMs) : secs <= hotSecs + HINT_BEFORE_HOT_SECS ? 1 : 0;

  // ── One line over the scene, for a moment ──
  const warning = demo ? null : foeWarning(fight, run);
  const notice: NoticeSays | null = offline ? { text: offline, color: '#6B4A1E', icon: 'chain-link', testID: 'coop-offline' }
    : shieldNotice ? { text: 'Shield blocked it!', color: '#166534', icon: 'shield' }
    : warning ? { id: warning.key, text: warning.text, color: '#B91C1C', icon: 'heart', testID: 'lab-foe-warning' }
    : traitNotice ? { text: traitNotice, color: '#5B21B6', icon: 'warning-tri', testID: 'lab-trait-shift-banner' }
    : chestNotice ? { text: 'Open it when you win!', color: '#92400E', icon: 'chest', testID: 'lab-chest-notice' }
    : news ? { text: news, color: '#1D5455', icon: team ? 'people' : 'sparkles', testID: 'lab-news' }
    : tip && !hasLine ? { text: tip, color: '#7A4D0B', icon: 'lightbulb', testID: 'lab-tip' }
    : null;

  const health = (
    <View testID="lab-enemy-hp" style={s.hp}>
      <HpBar hp={foeHp} max={foeMax} isBoss={many ? Boolean(squad[front]?.isBoss) : fight.enemy.isBoss} reduced={reduced} height={size.bar} />
    </View>
  );
  const overScene = (
    <View pointerEvents="box-none" style={s.overScene}>
      <View pointerEvents="none"><NoticeSlot says={notice} big={size.button > 48} reduced={reduced} /></View>
      {!hasLine && !demo && learning && <LabLearnLine traits={fight.activeAttributes} on floating reduced={reduced} narrow={narrow || wide}>{null}</LabLearnLine>}
    </View>
  );
  const hero = (
    <View style={s.heroSide}>
      <View ref={anchors.ref('fighter')} collapsable={false} style={s.heroWrap}>
        <TactilePressable testID="lab-fighter-stage-btn" onPress={() => show('hero')} disabled={Boolean(demo)} accessibilityRole="button" accessibilityLabel={`${run.fighter}. What they do`}>
          <FighterAvatar character={run.fighter} size={size.hero} mood={step ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase />
        </TactilePressable>
        {tell && <View pointerEvents="none" style={s.tell}><LabHeroTell tell={tell} reduced={reduced} /></View>}
        <View pointerEvents="none" ref={anchors.ref('chest')} collapsable={false} style={[s.chest, { width: size.hero * 0.5, height: size.hero * 0.5, left: size.hero * 0.62 }]}>
          {chest && <LabChestCarried size={size.hero * 0.5} reduced={reduced} />}
        </View>
      </View>
      {team && <View ref={anchors.ref('hearts')} collapsable={false} style={s.youTag}><LabHeartTag hearts={hearts} shields={fight.shields} reduced={reduced} /></View>}
    </View>
  );
  const friends = team && <View style={s.friends} onLayout={e => setBetween(Math.floor(e.nativeEvent.layout.width))}>{between > 0 && team(between)}</View>;
  const life = (room: number) => (demo
    ? run.weapons[0] ? <View ref={anchors.ref(`weapon:${run.weapons[0]}`)} collapsable={false} style={s.start}><DemoWeapon id={run.weapons[0]} now={step?.sourceRef === `weapon:${run.weapons[0]}`} reduced={reduced} /></View> : null
    : <View ref={anchors.ref('hearts')} collapsable={false} style={s.start}><LabHearts hearts={hearts} max={run.maxHearts} shields={fight.shields} room={room} size={size.heart} reduced={reduced} /></View>);
  const foe = (
    <View ref={anchors.ref('foe')} collapsable={false} style={s.foe}>
      <TactilePressable testID="lab-enemy-stage-btn" onPress={() => show('foe')} disabled={Boolean(demo)} translateY={0} accessibilityRole="button"
        accessibilityLabel={many ? `${foeLeft} of ${squad.length} foes left: ${squad.slice(front).map(m => m.name).join(', ')}. What they do` : `${fight.enemy.name}. What it does`}>
        {many ? (
          <LabEnemySquadStage squad={squad} activeIndex={front} defeatedCount={front} koMemberIndex={koVisualIdx} size={size.foe} mode="fight" hp={foeHp} maxHp={foeMax}
            hitReactionNonce={hitNonce} lastHitDamage={lastHitDmg} reduced={reduced} testID="lab-enemy-squad" />
        ) : (
          <EnemyAvatar enemy={fight.enemy.enemy} size={size.foe} hp={displayHp} maxHp={fight.foeMaxHp} hitReactionNonce={hitNonce} lastHitDamage={lastHitDmg ?? undefined} lightweight paperCutout showStandeeBase />
        )}
      </TactilePressable>
    </View>
  );
  const learnLine = hasLine && (
    <View style={[s.line, wide && s.lineWide]} testID="lab-learn-line">
      <LabLearnLine traits={fight.activeAttributes} on={learning} reduced={reduced} narrow={narrow || wide}>
        <Text testID="lab-tip" style={[s.tip, { fontSize: scaleText(narrow ? 14 : 15.5, textScale) }]} numberOfLines={1}>{(!step && tip) || SET_RULE}</Text>
      </LabLearnLine>
    </View>
  );
  /** Your hero to the foe: the widest the row of hearts can be before it is measured. */
  const guess = roomW - 16 - size.hero - size.foe - 14;

  return (
    <View style={[s.root, wide && s.fill]}>
      <View style={[s.scene, wide && s.fill, { paddingTop: topInset + 6, paddingBottom: wide ? 10 : 7 }]}>
        <View style={s.sceneArt}>
          <StageBackdrop biomeId={biome.id} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact={!wide} hideBottomLip isLive={live} />
        </View>

        {demo ? (
          <LabTopRow onBack={onExit} backLabel="Main menu" backTestID="lab-fight-exit">
            <TactilePressable testID="lab-demo-skip" onPress={onSkipDemo} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.skipDemo} accessibilityRole="button" accessibilityLabel="Skip the demo">
              <Text style={[s.skipDemoText, { fontSize: scaleText(14, textScale) }]}>Skip</Text>
            </TactilePressable>
          </LabTopRow>
        ) : (
          <LabFightBar anchors={anchors} size={size.button} narrow={narrow} secs={secs} hot={secs <= hotSecs} frozen={!coop && (fight as LabFightRuntimeState).enemyRuntime?.chronoPhase === 'freeze'}
            floor={run.floor} hints={run.hints} hintOff={hintOff} hintLocked={hintLocked} hintCalls={hintCalls} menu={Boolean(team)} reduced={reduced} onPause={onPause} onBuild={onOpenBuild} onHint={onHint} />
        )}

        {shape === 'tall' ? (
          <>
            {health}
            <View style={[s.stage, s.fill, s.foeFar]}>{foe}{overScene}</View>
            <View style={s.stage}>{hero}{friends || <View style={s.besideHero}>{life(roomW - 16 - size.hero - 10)}</View>}</View>
          </>
        ) : shape === 'side' ? (
          <>
            {health}
            <View style={[s.stage, s.fill]}>{hero}{friends || <View style={s.fill} />}{foe}{overScene}</View>
            {!team && life(roomW - 16)}
          </>
        ) : team ? (
          <>
            {health}
            <View style={[s.stage, { minHeight: size.stage }]}>{hero}{friends}{foe}{overScene}</View>
          </>
        ) : (
          <View style={[s.stage, { minHeight: size.stage }]}>
            {hero}
            <View style={s.middle} onLayout={e => setBetween(Math.floor(e.nativeEvent.layout.width))}>{health}{overScene}{life(between || guess)}</View>
            {foe}
          </View>
        )}
        {wide && learnLine}
        {!demo && <View pointerEvents="box-none" style={[s.missSpot, { top: topInset + size.button + 10 }, shape === 'top' && !team && { left: size.hero + 12 }]}><LabMissNote traits={fight.activeAttributes} reduced={reduced} narrow={narrow || wide} /></View>}
        <StageAtmosphereOverlay biomeId={biome.id} compact isLive={live} />
        {!wide && <View pointerEvents="none" style={s.ledge}><PaperTextureLayer tone="kraft" opacity={0.3} /></View>}
      </View>

      {demo}
      {!wide && learnLine}

      {inspect && !demo && (
        <View style={[s.inspectWrap, wide && { top: topInset + size.button + 14 }]} pointerEvents="box-none">
          <View testID="lab-inspect-banner" style={[s.inspect, PAPER_SHADOW.lg, { borderColor: inspect === 'hero' ? passive.accent : '#B91C1C' }]}>
            <Pressable
              testID="lab-inspect-dismiss"
              style={StyleSheet.absoluteFill}
              onPress={() => setInspect(null)}
              accessibilityRole="button"
              accessibilityLabel="Tap to close"
            />
            {inspect === 'hero' ? (
              <>
                <View pointerEvents="none">
                  <FighterAvatar character={run.fighter} size={58} mood="idle" animate={false} lightweight paperCutout />
                </View>
                <View style={s.inspectCol} pointerEvents="box-none">
                  <View style={s.inspectTitleRow} pointerEvents="box-none">
                    <Text pointerEvents="none" style={[s.inspectTitle, s.inspectTitleFlex, { fontSize: scaleText(17, textScale) }]}>{passive.title}</Text>
                    {onExplainHero && (
                      <TactilePressable
                        testID="lab-inspect-hero-why"
                        translateY={BTN_PRESS.smallTranslateY}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        style={s.inspectWhy}
                        onPress={() => {
                          setInspect(null);
                          onExplainHero();
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`How ${run.fighter} works`}
                      >
                        <Text style={[s.inspectWhyText, { fontSize: scaleText(12, textScale) }]}>? Info</Text>
                      </TactilePressable>
                    )}
                  </View>
                  {run.fighter === 'Ember Tiger' && relicCount(run, 'pure-optics-rig') > 0 && (
                    <View pointerEvents="none" testID="lab-inspect-hero-paused" style={s.inspectPausedPill}>
                      <Text style={[s.inspectPausedText, { fontSize: scaleText(11.5, textScale) }]}>Paused · Pure Optics Rig</Text>
                    </View>
                  )}
                  <View pointerEvents="none">
                    <LabBullets bullets={labHeroBullets(run.fighter)} size={15} testID="lab-inspect-bullets" />
                    {coop && <Text style={[s.inspectKind, { fontSize: scaleText(12.5, textScale) }]}>{run.fighter} (you)</Text>}
                  </View>
                </View>
              </>
            ) : (
              <View style={s.inspectCol} pointerEvents="none">
                <FoeCard run={run} fight={fight} coop={coop} front={front} koIdx={koVisualIdx} many={many} />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
});

/** Who the foe is, what it does, and how that stands right now. Of several: each of them. */
const FoeCard: React.FC<{ run: LabRunState; fight: LabFightState; coop: boolean; front: number; koIdx: number | null; many: boolean }> = ({ run, fight, coop, front, koIdx, many }) => {
  const textScale = useTextScale();
  const squad = getLabEnemySquad(fight.enemy);
  const rows = (many ? squad : [fight.enemy]).map((m, idx) => {
    const ability = m.ability ?? (m.abilityId ? LAB_ENEMY_ABILITY_MAP[m.abilityId] : undefined);
    const ko = many && (idx < front || idx === koIdx);
    const says = ability ? labFoeSays(ability.id, { traits: fight.activeAttributes, difficulty: run.difficulty, fighter: run.fighter, foe: fight.enemy, coop }) : 'Beat me before the time is up!';
    return { name: m.name, isBoss: m.isBoss, ko, now: many && idx === front && !ko, icon: ability?.icon ?? ('lorc/crossed-swords' as IconName), accent: ability?.accent ?? '#7F1D1D',
      says: many ? says : [says, labFoeAlso(fight.enemy, run.difficulty)].filter(Boolean).join(' '), live: ability && !ko && (!many || idx === front) ? foeNowLabel(ability.id, fight, run, coop) : null };
  });
  return (
    <View style={s.inspectCol} testID={many ? 'lab-squad-inspect-card' : 'lab-foe-card'}>
      {many && <Text style={[s.inspectTitle, { fontSize: scaleText(16, textScale) }]}>{`${Math.max(1, rows.filter(r => !r.ko).length)} of ${squad.length} Foes Left`}</Text>}
      {rows.map((row, idx) => (
        <View key={`${row.name}-${idx}`} style={[s.foeRow, row.ko && s.foeRowKo]} testID={many ? `lab-squad-inspect-row-${idx}` : undefined}>
          <View style={[s.foeIcon, !many && s.foeIconBig, { borderColor: `${row.accent}88` }]}><Icon name={row.icon} size={many ? 18 : 32} color={row.ko ? '#9C8B76' : row.accent} noShadow /></View>
          <View style={s.foeText}>
            <View style={s.foeNameRow}>
              <Text style={[s.inspectTitle, s.foeName, row.ko && s.foeNameKo, { fontSize: scaleText(many ? 13.5 : 17, textScale) }]} numberOfLines={1}>{row.name}</Text>
              {(row.ko || row.now || row.isBoss) && <View style={[s.foeTag, row.ko && s.foeTagKo, !row.ko && row.isBoss && s.foeTagBoss]}><Text style={[s.foeTagText, { fontSize: scaleText(10, textScale) }]}>{row.ko ? 'KO' : row.isBoss ? 'BOSS' : 'NOW'}</Text></View>}
            </View>
            <LabSentence text={row.ko ? 'Knocked out! Effect stopped.' : row.says} size={many ? 13 : 15} />
            {row.live && <Text testID="lab-foe-now" style={[s.inspectKind, { fontSize: scaleText(13, textScale) }]}>Right now: {row.live}</Text>}
          </View>
        </View>
      ))}
    </View>
  );
};

const s = StyleSheet.create({
  root: { position: 'relative', zIndex: 20, width: '100%' },
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  scene: { position: 'relative', paddingHorizontal: 8, gap: 5 },
  sceneArt: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  ledge: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundColor: '#8A6239', borderBottomWidth: 2, borderBottomColor: '#5B3E20', overflow: 'hidden' },
  skipDemo: { height: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: 'rgba(255, 250, 238, 0.86)', borderWidth: 1.75, borderColor: '#B98B58' },
  skipDemoText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  stage: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, zIndex: 2 },
  foeFar: { justifyContent: 'flex-end', paddingRight: 10 },
  hp: { alignSelf: 'stretch', zIndex: 3 },
  heroSide: { alignItems: 'center' },
  heroWrap: { alignItems: 'center' },
  /** Close to the hero it belongs to, and clear of the hearts. */
  tell: { position: 'absolute', top: -6, left: -3, zIndex: 4 },
  chest: { position: 'absolute', bottom: 0, zIndex: 3 },
  youTag: { marginTop: -5, zIndex: 4 },
  middle: { flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'space-between', zIndex: 3 },
  besideHero: { flex: 1, minWidth: 0, justifyContent: 'flex-end', paddingBottom: 8 },
  start: { alignSelf: 'flex-start' },
  friends: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-end' },
  foe: { marginRight: -2 },
  // Between the foe's health and your hearts, wider than the place it stands in.
  overScene: { position: 'absolute', left: -60, right: -60, top: 30, alignItems: 'center', zIndex: 14 },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 28, paddingLeft: 9, paddingRight: 11, paddingVertical: 4, borderRadius: 14, maxWidth: 330, borderWidth: 1.25, borderColor: 'rgba(255, 253, 247, 0.35)' },
  noticeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', flexShrink: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  missSpot: { position: 'absolute', left: 8, right: 8, height: 58, zIndex: 15 },
  demoWeapon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  line: { height: 38, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  lineWide: { height: 44, borderRadius: 14, backgroundColor: 'rgba(255, 250, 238, 0.96)' },
  tip: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E', textAlign: 'center' },
  inspectWrap: { position: 'absolute', left: 8, right: 8, top: '100%', zIndex: 40, alignItems: 'center' },
  inspect: { position: 'relative', width: '100%', maxWidth: 560, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFFAEE', borderWidth: 2.5, borderBottomWidth: 5 },
  inspectCol: { flex: 1, minWidth: 0, gap: 6 },
  inspectTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectTitleFlex: { flex: 1, minWidth: 0 },
  inspectWhy: { paddingHorizontal: 9, paddingVertical: 3.5, borderRadius: 10, backgroundColor: '#CFE6EE', borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: '#5F98AC' },
  inspectWhyText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
  inspectPausedPill: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: '#F3ECE0', borderWidth: 1, borderColor: '#C9B390' },
  inspectPausedText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  inspectKind: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foeRowKo: { opacity: 0.52 },
  foeIcon: { width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  foeIconBig: { width: 54, height: 54, borderRadius: 14 },
  foeText: { flex: 1, minWidth: 0, gap: 2 },
  foeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  foeName: { flexShrink: 1 },
  foeNameKo: { textDecorationLine: 'line-through', color: '#786652' },
  foeTag: { backgroundColor: '#DC2626', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  foeTagKo: { backgroundColor: '#786652' },
  foeTagBoss: { backgroundColor: '#5B21B6' },
  foeTagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
});
