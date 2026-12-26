/**
 * Everything above the board in a Summit fight, as one scene instead of a stack of strips:
 *
 *   back · where you are on the climb · coins · clock · hint
 *   your fighter  —  the foe's name, health and what is happening  —  the foe
 *   the shelf: your gear, each piece hopping when it fires
 *   one line: your numbers, and Skip while a chain plays (the chain itself is told around the big number: `LabCombo.tsx`)
 *
 * What the Set adds up to is not here but in the middle of the board (`LabBigNumber`). Afterwards it lives in the "last Set" chip.
 *
 * Its height never changes during a fight, so the board never moves: details open over the board, not above it.
 */
import React, { memo, useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer, PassiveArtIcon, WeaponArtIcon, type CraftIconName } from '@/components/papercraft';
import { HpBar } from '@/components/battle/HpBar';
import { StageAtmosphereOverlay } from '@/components/battle/StageAtmosphereOverlay';
import StageBackdrop from '@/components/battle/StageBackdrop';
import { INK, TactilePressable } from '@/components/ui';
import { getBiome } from '@/utils/biomes';
import { Anchor, type useAnchors } from '@/fx/anchors';
import type { BiomeId } from '@/utils/biomes';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_RELIC_MAP, LAB_WEAPON_MAP, getLabFighterPassive } from './catalog';
import { LAB_VOICE_MAP, computeLabLiveStats, formatLabStatValue, isLabStatOverflow } from './engine';
import { LAB_WORD_MEANINGS, labBulletsText, labHeroBullets, LAB_RELIC_BULLETS, labWeaponBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabChestCarried } from './LabChestFlight';
import { heroTell } from './heroRules';
import { LabHeroTell } from './LabHeroTell';
import type { AttributeName } from '@/types';
import { LabSentence, LabTraitChips } from './LabItemCard';
import { LabLearnLine, LabMissNote } from './LabLearnLine';
import { LabSign, LabTag, LabTopRow } from './LabPlace';
import { LabRuleTable } from './LabSetCheck';
import { livePick } from './livePick';
import { SET_RULE } from './setCheck';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabFightState, LabRunState } from './types';

type LabLiveStats = ReturnType<typeof computeLabLiveStats>;

/** What the little card over the board explains. */
export interface LabInspect { key: string; title: string; kind: string; body: string | Bullets; accent: string; icon: IconName; artId?: string; passiveArtId?: string; rule?: true }

export interface LabFightHudProps {
  run: LabRunState;
  fight: LabFightState;
  stats: LabLiveStats;
  attrs: readonly LabAttrMeta[];
  anchors: ReturnType<typeof useAnchors>;
  biomeId: BiomeId;
  displayHp: number;
  hitNonce: number;
  lastHitDmg: number | null;
  /** The step playing right now, or null while the board is quiet. */
  step: ChainStep | null;
  chainIdx: number;
  runningDamage: number;
  fast: boolean;
  onToggleFast: () => void;
  onSkip: () => void;
  onOpenBuild: () => void;
  onOpenDamage: () => void;
  onExit: () => void;
  onHint: () => void;
  shieldNotice: boolean;
  traitNotice: string | null;
  /** A Treasure Chest stands by your hero, to be opened after the fight. */
  chest?: boolean;
  /** It has just arrived. */
  chestNotice?: boolean;
  live: boolean;
  reduced: boolean;
  topInset: number;
  short: boolean;
  wide: boolean;
  /** The column beside the board is as narrow as the smallest phone. */
  slim?: boolean;
  coop?: boolean;
  coopBanner?: React.ReactNode;
  coopAllies?: React.ReactNode;
  /** The demo's coach. While it is here, everything a first fight does not need stays away. */
  demo?: React.ReactNode;
  /** The demo's quiz asks about these, whatever counts in the fight. */
  demoTraits?: readonly AttributeName[];
  /** Still learning the traits: the Set check takes the numbers' place while you pick. */
  learning?: boolean;
  /** What to do now, for somebody who is new. It stands where the numbers are. */
  tip?: string | null;
  onSkipDemo?: () => void;
}

const TEMP_BONUS: Partial<Record<LabAttrId, (s: LabLiveStats) => number>> = {
  blast: s => s.tempBlastBonusPct, fire: s => s.tempFireBonusPct, laser: s => s.tempLaserBonusPct,
  ricochet: s => s.tempRicochetBonusPct, echo: s => s.tempEchoBonusPct, crit: s => s.tempCritBonusPct,
};

/** Already on screen in the scene, so never again in the numbers line. */
const SHOWN_IN_SCENE: ReadonlySet<LabAttrId> = new Set<LabAttrId>(['coins', 'shields', 'board'] as LabAttrId[]);

// ─── Pieces ──────────────────────────────────────────────────────────────────

const Notice: React.FC<{ text: string; color: string; icon: CraftIconName; testID?: string }> = ({ text, color, icon, testID }) => {
  const textScale = useTextScale();
  return (
    <View style={[s.notice, { backgroundColor: color }]} testID={testID}>
      <CraftIcon name={icon} size={16} />
      <Text style={[s.noticeText, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{text}</Text>
    </View>
  );
};

/** One piece of gear on the shelf. It hops on its beat of the chain; what it did is told around the big number. */
const GearChip: React.FC<{
  testID: string; icon: IconName; artId?: string; passiveArtId?: string; accent: string; label: string; count?: number; evolved?: boolean;
  /** Its turn in the chain, and which step that is: twice in a row is two hops. */
  now: boolean; nth: number; selected: boolean; reduced: boolean; onPress: () => void;
}> = memo(function GearChip({ testID, icon, artId, passiveArtId, accent, label, count = 1, evolved = false, now, nth, selected, reduced, onPress }) {
  const textScale = useTextScale();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!now || reduced) { cancelAnimation(scale); scale.value = 1; return; }
    scale.value = SCALE.windup;
    scale.value = withSequence(withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }), withSpring(1, SPRING.snappy));
    return () => cancelAnimation(scale);
  }, [now, nth, reduced, scale]);
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - scale.value) * 26 }, { scale: scale.value }] }));
  return (
    <Animated.View style={[s.gearOuter, now ? s.gearOuterLive : null, hop]}>
      <TactilePressable testID={testID} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3, left: 1, right: 1 }}
        style={[s.gear, evolved && s.gearEvolved, now ? { borderColor: accent, borderBottomColor: accent } : null, selected && s.gearSelected]}
        accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={`${label}${evolved ? ', evolved' : ''}${count > 1 ? `, ${count} of them` : ''}. What it does`}>
        {artId ? <WeaponArtIcon weaponId={artId} fallbackIcon={icon} size={30} color={accent} /> : passiveArtId ? <PassiveArtIcon passiveId={passiveArtId} fallbackIcon={icon} size={30} color={accent} /> : <Icon name={icon} size={24} color={accent} noShadow />}
      </TactilePressable>
      {count > 1 && <View pointerEvents="none" style={s.gearCount}><Text style={[s.gearCountText, { fontSize: scaleText(11, textScale) }]}>{count}</Text></View>}
      {evolved && <View pointerEvents="none" style={s.gearStar}><CraftIcon name="sparkles" size={15} /></View>}
    </Animated.View>
  );
});

// ─── The HUD ─────────────────────────────────────────────────────────────────

export const LabFightHud: React.FC<LabFightHudProps> = memo(function LabFightHud({
  run, fight, stats, attrs, anchors, biomeId, displayHp, hitNonce, lastHitDmg, step, chainIdx, runningDamage,
  fast, onToggleFast, onSkip, onOpenBuild, onOpenDamage, onExit, onHint, shieldNotice, traitNotice, chest = false, chestNotice = false,
  live, reduced, topInset, short, wide, slim = false, coop = false, coopBanner, coopAllies, demo, demoTraits, onSkipDemo, learning = false, tip = null,
}) {
  const textScale = useTextScale();
  const { width: winW } = useWindowDimensions();
  const [inspect, setInspect] = useState<LabInspect | null>(null);
  const show = useCallback((next: LabInspect) => setInspect(prev => (prev?.key === next.key ? null : next)), []);
  // A new Set (or a new fight) puts the card away.
  useEffect(() => { setInspect(null); }, [fight.matchHistory.length, run.floor]);

  const biome = getBiome(biomeId);
  const passive = getLabFighterPassive(run.fighter);
  const fighterFiring = step?.sourceRef === `fighter:${run.fighter}`;
  const secs = Math.ceil(fight.timeLeftMs / 1000);
  const playing = step !== null;
  const relics = [...new Set(run.relics)];
  const numbers = attrs.filter(a => !SHOWN_IN_SCENE.has(a.id));
  const heroSize = short ? 62 : wide ? 84 : 76;
  const foeSize = short ? 68 : wide ? 96 : 88;
  const veil = fight.activeAttributes.length >= 4;
  const narrowLine = slim || winW < 360;
  const tell = demo ? null : heroTell(run.fighter, fight);

  const passiveInfo: LabInspect = { key: 'fighter', title: passive.title, kind: run.fighter, body: labHeroBullets(run.fighter), accent: passive.accent, icon: passive.icon };

  return (
    <View style={[s.root, wide && s.rootWide]}>
      <View style={[s.scene, wide && s.sceneWide, { paddingTop: topInset + 6 }]}>
        <View style={s.sceneArt}>
          <StageBackdrop biomeId={biome.id} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact hideBottomLip isLive={live} />
          <View pointerEvents="none" style={s.sceneShade} />
        </View>

        <LabTopRow onBack={onExit} backLabel={demo ? 'Main menu' : 'Leave the climb'} backTestID="lab-fight-exit" floor={demo ? undefined : run.floor} slim={slim}>
          {demo ? (
            <TactilePressable testID="lab-demo-skip" onPress={onSkipDemo} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.skipDemo} accessibilityRole="button" accessibilityLabel="Skip the demo">
              <Text style={[s.skipDemoText, { fontSize: scaleText(14, textScale) }]}>Skip</Text>
            </TactilePressable>
          ) : (
            <>
            <View ref={anchors.ref('coins')} collapsable={false}><LabTag icon="coin" value={run.coins} label={`${run.coins} coins`} testID="lab-hud-coins" /></View>
            <View ref={anchors.ref('clock')} collapsable={false}><LabTag icon="stopwatch" value={secs} label={`${secs} seconds left`} hot={secs <= 15} /></View>
            <TactilePressable testID="lab-hint-btn" onPress={onHint} disabled={run.hints <= 0 || Boolean(fight.caged)} translateY={BTN_PRESS.smallTranslateY}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 4 }} accessibilityRole="button" accessibilityLabel={`Hint, ${run.hints} left`}
              style={[s.hint, (run.hints <= 0 || fight.caged) && s.off]}>
              <CraftIcon name="lightbulb" size={19} />
              <Text style={[s.hintText, { fontSize: scaleText(14, textScale) }]}>{run.hints}</Text>
            </TactilePressable>
            </>
          )}
        </LabTopRow>

        {coopBanner}

        <View style={[s.stage, { minHeight: foeSize + 8 }]}>
          <View style={s.heroSide}>
            <View ref={anchors.ref('fighter')} collapsable={false}>
              <TactilePressable testID="lab-fighter-stage-btn" onPress={() => show(passiveInfo)} accessibilityRole="button" accessibilityLabel={`${run.fighter}. What they do`}>
                <FighterAvatar character={run.fighter} size={heroSize} mood={fighterFiring || playing ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase />
              </TactilePressable>
              {tell && <View pointerEvents="none" style={s.tell}><LabHeroTell tell={tell} reduced={reduced} /></View>}
              <View pointerEvents="none" ref={anchors.ref('chest')} collapsable={false} style={[s.chest, { width: heroSize * 0.5, height: heroSize * 0.5, left: heroSize * 0.62 }]}>
                {chest && <LabChestCarried size={heroSize * 0.5} reduced={reduced} />}
              </View>
            </View>
            {coopAllies}
          </View>

          <View style={s.middle}>
            <LabSign text={fight.enemy.name} size={short ? 15 : 17} />
            <View testID="lab-enemy-hp" style={s.hp}><HpBar hp={displayHp} max={fight.foeMaxHp} isBoss={fight.enemy.isBoss} reduced={reduced} /></View>
            <View style={s.word} testID="lab-active-traits">
              {shieldNotice ? <Notice text="Shield blocked it!" color="#166534" icon="shield" />
                : traitNotice ? <Notice text={traitNotice} color="#5B21B6" icon="warning-tri" testID="lab-trait-shift-banner" />
                : chestNotice ? <Notice text="Open it when you win!" color="#92400E" icon="chest" testID="lab-chest-notice" />
                : demo ? <LabTraitChips traits={demoTraits ?? fight.activeAttributes} />
                : (
                  <TactilePressable testID="lab-rule-btn" translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }} style={s.ruleBtn}
                    onPress={() => { livePick.forget(); show({ key: 'rule', title: SET_RULE, kind: '', body: '', accent: '#A16207', icon: 'lorc/light-bulb', rule: true }); }}
                    accessibilityRole="button" accessibilityState={{ selected: inspect?.rule === true }} accessibilityLabel="What is a Set?">
                    <LabTraitChips traits={fight.activeAttributes} />
                    <View style={s.ruleMark}><Text style={[s.ruleMarkText, { fontSize: scaleText(11.5, textScale) }]}>?</Text></View>
                  </TactilePressable>
                )}
            </View>
          </View>

          <View ref={anchors.ref('foe')} collapsable={false} style={s.foe}>
            <EnemyAvatar enemy={fight.enemy.enemy} size={foeSize} hp={displayHp} maxHp={fight.foeMaxHp} hitReactionNonce={hitNonce} lastHitDamage={lastHitDmg ?? undefined} lightweight paperCutout showStandeeBase />
          </View>
        </View>
        <StageAtmosphereOverlay biomeId={biome.id} compact isLive={live} />
      </View>

      <View style={s.under}>
      {(!demo || run.weapons.length > 0) && <View style={[s.shelf, wide && s.shelfWide]} testID="lab-gear-rail">
        <View pointerEvents="none" style={s.shelfTexture}><PaperTextureLayer tone="kraft" opacity={0.3} /></View>
        {!demo && <View style={s.life}>
          <View ref={anchors.ref('hearts')} collapsable={false}><LabTag icon="heart" value={run.hearts} label={`${run.hearts} hearts`} size={fight.shields > 0 ? 'slim' : 'big'} hot={run.hearts <= 1} /></View>
          {fight.shields > 0 && <LabTag icon="shield" value={fight.shields} label={`${fight.shields} shields`} testID="lab-hud-shields" size="slim" />}
        </View>}
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={[s.gearRow, wide && s.lineWrap]} style={s.gearScroll} onScrollEndDrag={() => anchors.measure()} onMomentumScrollEnd={() => anchors.measure()}>
          {run.weapons.map(id => {
            const w = LAB_WEAPON_MAP.get(id);
            if (!w) return null;
            const evolved = run.evolvedWeapons.includes(id);
            const artId = LAB_VOICE_MAP[id] ?? id;
            const title = evolved ? w.evoName : w.name;
            return (
              <View key={id} ref={anchors.ref(`weapon:${id}`)} collapsable={false}>
                <GearChip testID={`lab-belt-weapon-${id}`} icon={w.icon} artId={artId} accent={w.accent} label={title} evolved={evolved}
                  now={step?.sourceRef === `weapon:${id}`} nth={chainIdx} selected={inspect?.key === id} reduced={reduced}
                  onPress={() => show({ key: id, title, kind: evolved ? 'Evolved weapon' : 'Weapon', body: labWeaponBullets(id, evolved) ?? w.summary, accent: w.accent, icon: w.icon, artId })} />
              </View>
            );
          })}
          {relics.map(id => {
            const r = LAB_RELIC_MAP.get(id);
            if (!r) return null;
            return (
              <View key={id} ref={anchors.ref(`passive:${id}`)} collapsable={false}>
                <GearChip testID={`lab-belt-relic-${id}`} icon={r.icon} passiveArtId={r.artId} accent={r.accent} label={r.name} count={run.relics.filter(x => x === id).length}
                  now={step?.sourceRef === `relic:${id}`} nth={chainIdx} selected={inspect?.key === id} reduced={reduced}
                  onPress={() => show({ key: id, title: r.name, kind: 'Item', body: LAB_RELIC_BULLETS[id] ?? r.summary, accent: r.accent, icon: r.icon, passiveArtId: r.artId })} />
              </View>
            );
          })}
        </ScrollView>
        {!demo && <TactilePressable testID="lab-open-build" onPress={onOpenBuild} style={s.build} accessibilityRole="button" accessibilityLabel={`My build: ${run.weapons.length} weapons, ${run.relics.length} items`}>
          <CraftIcon name="briefcase" size={21} />
          <Text style={[s.buildText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Build</Text>
        </TactilePressable>}
      </View>}

      {demo ?? <View style={[s.line, wide && s.lineWide]} testID="lab-chain-ticker">
        <LabLearnLine traits={fight.activeAttributes} on={learning} reduced={reduced} narrow={narrowLine}>
        {!playing && !tip && runningDamage > 0 && (
          <Anchor name="lastSet">
          <TactilePressable testID="lab-open-breakdown" onPress={onOpenDamage} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.last}
            accessibilityRole="button" accessibilityLabel={`Last Set: ${runningDamage} damage. See where it came from`}>
            <CraftIcon name="fist" size={16} />
            <Text style={[s.lastText, { fontSize: scaleText(13, textScale) }]}>{runningDamage.toLocaleString('en-US')}</Text>
            <Text style={[s.lastArrow, { fontSize: scaleText(13, textScale) }]}>›</Text>
          </TactilePressable>
          </Anchor>
        )}
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} style={s.lineScroll} contentContainerStyle={[s.lineRow, wide && s.lineWrap]} testID="lab-live-stats">
          {!playing && tip && <Text testID="lab-tip" style={[s.tip, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{tip}</Text>}
          {(playing || !tip) && numbers.map(a => {
              const value = formatLabStatValue(a.id, stats, fight, true);
              const extra = TEMP_BONUS[a.id]?.(stats) ?? 0;
              return (
                <TactilePressable key={a.id} testID={`lab-stat-${a.id}`} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => show({ key: a.id, title: `${a.label.replace(/ %$/, '')} ${value}`, kind: extra > 0 ? `${extra}% of it is for this floor only` : a.persistence === 'wave' ? 'This floor only' : 'Kept all climb', body: LAB_WORD_MEANINGS[a.id], accent: a.color, icon: a.icon })}
                  accessibilityRole="button" accessibilityLabel={`${a.label} ${value}`} style={[s.stat, isLabStatOverflow(a.id, stats) && s.statOver]}>
                  <Icon name={a.icon} size={15} color={a.color} noShadow />
                  <Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>{value}</Text>
                </TactilePressable>
              );
            })}
          {!playing && veil && (
            <View style={s.stat} accessible accessibilityLabel="Four traits: every Set hits harder">
              <CraftIcon name="shapes-trio" size={16} />
              <Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>×{run.weapons.includes('prism-veil') ? (run.evolvedWeapons.includes('prism-veil') ? '2.25' : '1.75') : '1.6'}</Text>
            </View>
          )}
          {!playing && fight.simplifiedTrait && (
            <View style={[s.stat, s.statClear]}><Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>No {fight.simplifiedTrait}: {fight.clarityMatchesLeft} left</Text></View>
          )}
          {!playing && !tip && numbers.length === 0 && !runningDamage && (
            <Text style={[s.quiet, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>Find a Set. Your gear does the rest.</Text>
          )}
        </ScrollView>
        </LabLearnLine>
        {playing && (
          <TactilePressable testID="lab-chain-skip" onPress={onSkip} hitSlop={{ top: 8, bottom: 8 }} style={s.speed} accessibilityRole="button" accessibilityLabel="Skip to the end of the chain">
            <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }]}>Skip</Text>
          </TactilePressable>
        )}
        <TactilePressable testID="lab-speed-toggle" onPress={onToggleFast} hitSlop={{ top: 8, bottom: 8, right: 6 }} style={[s.speed, fast && s.speedOn]} accessibilityRole="button" accessibilityState={{ selected: fast }}
          accessibilityLabel={fast ? 'Chains play at double speed. Tap for normal' : 'Chains play at normal speed. Tap for double'}>
          <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }, fast && s.onColor]}>{fast ? '2×' : '1×'}</Text>
        </TactilePressable>
      </View>}
      {!demo && <LabMissNote traits={fight.activeAttributes} reduced={reduced} narrow={narrowLine} />}
      </View>

      {inspect && (
        <View style={[s.inspectWrap, wide && s.inspectWrapWide]} pointerEvents="box-none">
          <TactilePressable onPress={() => setInspect(null)} testID="lab-inspect-banner" style={[s.inspect, PAPER_SHADOW.lg, { borderColor: inspect.accent }]} accessibilityRole="button" accessibilityLabel={`${inspect.title}. ${typeof inspect.body === 'string' ? `${inspect.body}.` : labBulletsText(inspect.body)} Tap to close`}>
            {inspect.rule ? (
              <View style={s.inspectCol} testID="lab-rule-card">
                <Text style={[s.inspectTitle, s.ruleTitle, { fontSize: scaleText(17, textScale) }]}>{inspect.title}</Text>
                <LabRuleTable traits={fight.activeAttributes} narrow={narrowLine} />
              </View>
            ) : <>
            <View style={[s.inspectArt, { borderColor: `${inspect.accent}66` }]}>
              {inspect.artId ? <WeaponArtIcon weaponId={inspect.artId} fallbackIcon={inspect.icon} size={44} color={inspect.accent} /> : inspect.passiveArtId ? <PassiveArtIcon passiveId={inspect.passiveArtId} fallbackIcon={inspect.icon} size={38} color={inspect.accent} /> : <Icon name={inspect.icon} size={34} color={inspect.accent} noShadow />}
            </View>
            <View style={s.inspectCol}>
              <Text style={[s.inspectTitle, { fontSize: scaleText(17, textScale) }]}>{inspect.title}</Text>
              {typeof inspect.body === 'string' ? <LabSentence text={inspect.body} size={14.5} /> : <LabBullets bullets={inspect.body} size={15} testID="lab-inspect-bullets" />}
              <Text style={[s.inspectKind, { fontSize: scaleText(12, textScale) }]}>{inspect.kind}{coop && inspect.key === 'fighter' ? ' (you)' : ''}</Text>
            </View>
            </>}
          </TactilePressable>
        </View>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  root: { position: 'relative', zIndex: 20, width: '100%' },
  rootWide: { gap: 10 },
  scene: { position: 'relative', paddingHorizontal: 8, gap: 2 },
  sceneWide: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: PAPER.kraftDark, paddingBottom: 6 },
  sceneArt: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  sceneShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 64, backgroundColor: 'rgba(255, 246, 224, 0.2)' },
  hint: { height: 42, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 8, borderRadius: 13, backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#8A5A0B' },
  skipDemo: { height: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: 'rgba(255, 250, 238, 0.86)', borderWidth: 1.75, borderColor: '#B98B58' },
  skipDemoText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  hintText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  off: { opacity: 0.45 },
  stage: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, zIndex: 2 },
  chest: { position: 'absolute', bottom: 0, zIndex: 3 },
  tell: { position: 'absolute', top: -2, right: -10, zIndex: 3 },
  heroSide: { flexDirection: 'row', alignItems: 'flex-end' },
  middle: { flex: 1, minWidth: 0, alignSelf: 'center', alignItems: 'center', gap: 3 },
  hp: { alignSelf: 'stretch' },
  word: { height: 34, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  foe: { marginRight: -2 },
  ruleBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  ruleMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#8A5A0B' },
  ruleMarkText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  ruleTitle: { textAlign: 'center' },
  under: { position: 'relative', zIndex: 4 },
  tip: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E' },
  // On the hero's side: the foe's hit numbers land on the other end.
  notice: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingLeft: 7, paddingRight: 11, borderRadius: 14, maxWidth: '100%' },
  noticeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', flexShrink: 1 },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 56, paddingHorizontal: 8, backgroundColor: '#8A6239', borderTopWidth: 3, borderTopColor: '#B98B58', borderBottomWidth: 4, borderBottomColor: '#5B3E20', zIndex: 4 },
  shelfWide: { borderRadius: 14, height: 'auto', minHeight: 56, paddingVertical: 6 },
  shelfTexture: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  life: { gap: 2, minWidth: 46 },
  gearScroll: { flex: 1, overflow: 'visible' },
  gearRow: { alignItems: 'center', gap: 5, paddingHorizontal: 2 },
  gearOuter: { position: 'relative' },
  gearOuterLive: { zIndex: 10 },
  gear: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  gearEvolved: { backgroundColor: '#F1E8FF', borderColor: '#7C3AED' },
  gearSelected: { backgroundColor: PAPER.goldLight, borderColor: INK },
  gearCount: { position: 'absolute', right: -4, bottom: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: INK },
  gearCountText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  gearStar: { position: 'absolute', right: -4, top: -4 },
  build: { width: 50, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#5B3E20' },
  buildText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 9 },
  lineWide: { height: 'auto', minHeight: 38, paddingHorizontal: 0 },
  lineScroll: { flex: 1 },
  lineRow: { alignItems: 'center', gap: 5 },
  lineWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  stat: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#D9C7A6' },
  statOver: { backgroundColor: '#FFEDD5', borderColor: '#C2410C' },
  statClear: { backgroundColor: '#E0F2FE', borderColor: '#0369A1' },
  statValue: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  onColor: { color: '#FFFDF7' },
  quiet: { flexShrink: 1, fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  last: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6, paddingRight: 8, borderRadius: 10, backgroundColor: '#7F1D1D', borderBottomWidth: 3, borderBottomColor: '#450A0A' },
  lastText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  lastArrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FECACA' },
  speed: { height: 30, minWidth: 36, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#B79A6E' },
  speedOn: { backgroundColor: '#0F766E', borderColor: '#134E4A' },
  speedText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectWrap: { position: 'absolute', left: 8, right: 8, top: '100%', zIndex: 40 },
  inspectWrapWide: { position: 'relative', left: 0, right: 0, top: 0 },
  inspect: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFFAEE', borderWidth: 2.5, borderBottomWidth: 5 },
  inspectArt: { width: 62, height: 62, borderRadius: 14, borderWidth: 1.5, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  inspectCol: { flex: 1, minWidth: 0, gap: 5 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectKind: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
});
