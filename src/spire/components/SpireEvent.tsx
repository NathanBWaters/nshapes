/**
 * Starfall Summit — Mystery Narrative Event Screen.
 *
 * Reuses shared `WeaponOfferRow` and `SkillNodeRow` for inline rewards.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import {
  PaperRibbon,
  PaperSurface,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import { SkillNodeRow, WeaponOfferRow, type OfferBadge } from '@/adventure/components/SharedCards';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { formatSpireEventDisplay, formatSpireEventOutcomeText } from '../data/displayCopy';
import { getSpireEvent } from '../data/events';
import { clashesWithBelt, isCoopPartySize, spireHeldWeapons, spireWeaponSynergyOverlap } from '../engine/bridge';
import { hasSpireOneHpLock, MAX_SUMMIT_WEAPONS, SKIP_WEAPON_COINS } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEventState, SpireRun } from '../types';
import SpireSwapPicker from './SpireSwapPicker';
import { SpireCrossfadeSwap, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';

interface Props {
  run: SpireRun;
  eventState: SpireEventState;
  coopReady?: SpireCoopReadyBarrier;
  onChoose: (optionId: string) => void;
  onPickWeapon: (index: number, replaceWeaponId?: string) => void;
  onSkipWeapon?: () => void;
  onPickSkill: (nodeId: string) => void;
  onPickForge: (weaponId: string) => void;
  onLeave: () => void;
}

const SpireEvent: React.FC<Props> = ({
  run,
  eventState,
  coopReady,
  onChoose,
  onPickWeapon,
  onSkipWeapon,
  onPickSkill,
  onPickForge,
  onLeave,
}) => {
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const eventScrollRef = useRef<ScrollView | null>(null);
  const def = formatSpireEventDisplay(getSpireEvent(eventState.eventId));
  const formattedOutcomeText = formatSpireEventOutcomeText(eventState.eventId, eventState.outcomeText);
  const held = spireHeldWeapons(run);
  const oneHpLocked = hasSpireOneHpLock(run);
  const isCoopEvent = Boolean(coopReady || isCoopPartySize(run.coopPartySize));
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  // Maxed Lv 5 weapons can still be Starforged (+Mastery ★) so pendingForge never soft-locks
  const forgeable = held;
  const availSkills = (eventState.pendingSkillOptions ?? []).filter(id => !run.skillNodes.includes(id));

  const hasPendingSubPick =
    (eventState.pendingWeaponOptions?.length ?? 0) > 0 ||
    availSkills.length > 0 ||
    (!!eventState.pendingForge && forgeable.length > 0);

  return (
    <View style={st.root} testID="spire-event">
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.hubBg}
        slice={NB3_SUMMIT_SLICES.hubBg.slice}
        edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth}
      />
      <ScrollView ref={eventScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero>
          <View style={st.storyTapeHost}>
            <WashiTape variant="lavender" angle={18} width={44} height={14} style={st.storyTapeTR} />
            <PaperSurface
              tone="navy"
              stitched
              stitchColor="rgba(249, 223, 123, 0.32)"
              borderColor={PAPER.goldDark}
              borderWidth={2}
              radius={14}
              elevation="md"
              contentStyle={st.storyCardInner}
            >
              <View style={st.storyHead}>
                <View style={[st.iconBadge, { backgroundColor: def.accent }]}>
                  <Icon name={def.icon} size={28} color={COLORS.canvasWhite} />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                  <PaperRibbon tone="gold" size="xs" notches="right" label="MYSTERY ENCOUNTER" />
                  <Text style={st.title}>{def.title}</Text>
                </View>
                {!eventState.resolved && !coopReady && (
                  <SpotlightHelpButton tourId="spire_mystery_event" compact dark testID="spire-event-help-btn" />
                )}
              </View>
              <Text style={st.storyText}>{def.story}</Text>
            </PaperSurface>
          </View>
        </SpireStaggerItem>

        <SpireCrossfadeSwap swapKey={eventState.resolved ? 'resolved' : 'choices'}>
          {!eventState.resolved ? (
            <SpotlightTarget id="spire:event-choices" scrollRef={eventScrollRef}>
            <View style={st.optList}>
              {def.options.map((opt, idx) => {
                const key = `${def.id}:${opt.id}`;
                let displayLabel = opt.label;
                let displayDetail = opt.detail;
                if (isCoopEvent && key === 'sleeping_hoard:wake') {
                  displayLabel = 'Raid the Hoard!';
                  displayDetail =
                    oneHpLocked || run.hearts <= 1
                      ? 'Dash past the stirring Guardian for +90¢ & a Level 2 weapon draft!'
                      : 'Take 1 ♥ recoil → Draft a Level 2 weapon & grab +110¢!';
                } else if (oneHpLocked) {
                  if (key === 'starfall_shrine:rest') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): absorb the basin’s glow for +35¢ instead of healing.';
                  } else if (key === 'mirror_pond:drink') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): collect +45¢ from the ripples instead of healing.';
                  } else if (key === 'wandering_alchemist:heart') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): trade the Crimson Brew back for +50¢ instead of +Max ♥.';
                  } else if (key === 'bounty_camp:patch') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): +25¢ & +1 Starting Grace.';
                  } else if (key === 'prism_obelisk:bask') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): harvest +45¢ of prism dust instead of +Max ♥.';
                  } else if (key === 'starlight_forge:rest_cairn') {
                    displayDetail = 'Glass Cannon (1 ♥ lock): gather +60¢ of starlight coins by the cairn.';
                  }
                }
                const lockedCoins = opt.minCoins !== undefined && run.coins < opt.minCoins;
                const lockedHearts = opt.minHearts !== undefined && run.hearts < opt.minHearts;
                const lockedWeapon = !!opt.needsWeapon && forgeable.length === 0;
                const disabled = lockedCoins || lockedHearts || lockedWeapon;
                const lockNote = lockedCoins
                  ? `Needs ${opt.minCoins}¢`
                  : lockedHearts
                    ? `Needs ${opt.minHearts}+ ♥`
                    : lockedWeapon
                      ? 'No upgradeable weapon'
                      : null;

                return (
                  <SpireStaggerItem
                    key={opt.id}
                    index={idx}
                    count={def.options.length}
                    baseDelayMs={OVERLAP.secondaryMs}
                    gapMs={STAGGER.item}
                  >
                    <SpireTactilePressable
                      testID={`spire-event-opt-${idx}`}
                      disabled={disabled}
                      onPress={() => {
                        band.cue(opt.tone === 'bold' ? 'boonGain' : 'tap');
                        onChoose(opt.id);
                      }}
                      style={[
                        st.optCard,
                        opt.tone === 'bold' && st.optBold,
                        opt.tone === 'safe' && st.optSafe,
                        disabled && { opacity: 0.45 },
                      ]}
                    >
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.cardCream}
                        slice={NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
                      />
                      <View style={st.optHead}>
                        <Text style={st.optLabel}>{displayLabel}</Text>
                        {lockNote && <Text style={st.lockTag}>{lockNote}</Text>}
                      </View>
                      <Text style={st.optDetail}>{displayDetail}</Text>
                    </SpireTactilePressable>
                  </SpireStaggerItem>
                );
              })}
            </View>
            </SpotlightTarget>
          ) : (
            <View style={st.outcomeTapeHost}>
              <WashiTape variant="cream" angle={-2} width={58} height={14} style={st.outcomeTape} />
              <PaperSurface
                testID="spire-event-outcome"
                tone="cream"
                stitched
                foldedCorner="br"
                elevation="lg"
                radius={14}
                borderWidth={2}
                borderColor={PAPER.kraftRim}
                contentStyle={st.outcomeCardInner}
              >
                <Text style={st.outcomeTitle}>{eventState.outcomeTitle ?? 'Outcome'}</Text>
                <Text style={st.outcomeText}>{formattedOutcomeText}</Text>

                {/* Inline Weapon Pick */}
                {eventState.pendingWeaponOptions && eventState.pendingWeaponOptions.length > 0 && (
                  <View style={{ gap: 8 }}>
                    {eventState.pendingWeaponOptions.map((o, i) => {
                      const w = getArmoryWeapon(o.weaponId, { [o.weaponId]: { level: o.level, tuning: {} } });
                      if (!w) return null;
                      const heldLv = run.weaponLevels[o.weaponId];
                      const isUpgrade = heldLv !== undefined;
                      const needsSwap = beltFull && !isUpgrade;
                      const synergyAttrs = isUpgrade ? [] : spireWeaponSynergyOverlap(run, o.weaponId);
                      const clashes = isUpgrade ? [] : clashesWithBelt(run.weapons, o.weaponId);
                      const badges: OfferBadge[] = [];
                      if (isUpgrade && heldLv !== undefined) {
                        const nextLv = Math.min(MAX_WEAPON_LEVEL, Math.max(heldLv + 1, o.level));
                        badges.push(
                          heldLv >= MAX_WEAPON_LEVEL
                            ? { text: `MAXED (Lv ${MAX_WEAPON_LEVEL})`, bg: '#6B7280' }
                            : { icon: 'delapouite/upgrade', text: `LV ${heldLv} → ${nextLv}`, bg: '#D97706' }
                        );
                      }
                      if (synergyAttrs.length > 0) {
                        const top = getSynergyAttrMeta(synergyAttrs[0]);
                        badges.push({
                          icon: top.icon,
                          text:
                            synergyAttrs.length > 1
                              ? `SYNERGY: ${top.label.toUpperCase()} +${synergyAttrs.length - 1}`
                              : `SYNERGY: ${top.label.toUpperCase()}`,
                          bg: top.color,
                        });
                      }
                      if (clashes.length > 0) badges.push({ icon: 'lorc/laser-warning', text: 'CLASH', bg: '#B91C1C' });
                      const handlePick = () => {
                        if (needsSwap) {
                          sfx('click');
                          setSwapIdx(prev => (prev === i ? null : i));
                          return;
                        }
                        band.cue(isUpgrade ? 'levelUp' : 'weaponGet');
                        setSwapIdx(null);
                        onPickWeapon(i);
                      };
                      return (
                        <SpireStaggerItem key={`${o.weaponId}-${i}`} index={i} count={eventState.pendingWeaponOptions!.length} gapMs={STAGGER.card} distance={8}>
                          <View style={{ gap: 5 }}>
                            <WeaponOfferRow
                              testID={`spire-event-weapon-${i}`}
                              weapon={w}
                              level={o.level}
                              badges={badges.length > 0 ? badges : undefined}
                              focused
                              onPress={handlePick}
                              right={
                                <StitchedButton
                                  testID={`spire-event-weapon-btn-${i}`}
                                  variant="gold"
                                  size="sm"
                                  label={isUpgrade ? 'Upgrade' : needsSwap ? 'Swap' : 'Claim'}
                                  onPress={handlePick}
                                />
                              }
                            />
                            {needsSwap && (
                              <SpireSwapPicker
                                visible={swapIdx === i}
                                run={run}
                                incomingWeaponId={o.weaponId}
                                incomingLevel={o.level}
                                testIDPrefix="spire-event-swap"
                                onConfirmSwap={dropId => {
                                  band.cue('weaponGet');
                                  setSwapIdx(null);
                                  onPickWeapon(i, dropId);
                                }}
                                onCancel={() => {
                                  sfx('click');
                                  setSwapIdx(null);
                                }}
                              />
                            )}
                          </View>
                        </SpireStaggerItem>
                      );
                    })}
                    {beltFull && onSkipWeapon && (
                      <StitchedButton
                        testID="spire-event-weapon-skip"
                        variant="cream"
                        size="sm"
                        fullWidth
                        label={`Keep current belt (+${SKIP_WEAPON_COINS}¢)`}
                        onPress={() => {
                          sfx('click');
                          setSwapIdx(null);
                          onSkipWeapon();
                        }}
                      />
                    )}
                  </View>
                )}

                {/* Inline Skill Node Pick */}
                {availSkills.length > 0 && (
                  <View style={{ gap: 8 }}>
                    {availSkills.map((id, i) => (
                      <SpireStaggerItem key={id} index={i} count={availSkills.length} gapMs={STAGGER.card} distance={8}>
                        <SkillNodeRow
                          testID={`spire-event-skill-${i}`}
                          nodeId={id}
                          onPress={() => { band.cue('levelUp'); onPickSkill(id); }}
                        />
                      </SpireStaggerItem>
                    ))}
                  </View>
                )}

                {/* Inline Forge (+1/+2 Levels, or Starforge ★ past Lv 5) */}
                {eventState.pendingForge && forgeable.length > 0 && (
                  <View style={{ gap: 8 }}>
                    {forgeable.map((w, i) => {
                      const lv = run.weaponLevels[w.id] ?? 1;
                      const delta = eventState.pendingForgeDelta ?? 2;
                      const curStacks = run.weaponStarforge?.[w.id] ?? 0;
                      const lvGain = Math.min(delta, Math.max(0, MAX_WEAPON_LEVEL - lv));
                      const overflow = delta - lvGain;
                      const subtitle =
                        lv >= MAX_WEAPON_LEVEL
                          ? `Lv ${MAX_WEAPON_LEVEL} · Starforge ★${curStacks} → ★${curStacks + delta}`
                          : overflow > 0
                            ? `Level ${lv} → Level ${MAX_WEAPON_LEVEL} + ★${curStacks + overflow}`
                            : `Level ${lv} → Level ${lv + lvGain}`;
                      return (
                        <SpireStaggerItem key={w.id} index={i} count={forgeable.length} gapMs={STAGGER.card} distance={8}>
                          <WeaponOfferRow
                            testID={`spire-event-forge-${w.id}`}
                            weapon={w}
                            level={lv}
                            subtitle={subtitle}
                            focused
                            onPress={() => { band.cue('levelUp'); onPickForge(w.id); }}
                          />
                        </SpireStaggerItem>
                      );
                    })}
                  </View>
                )}

                {!hasPendingSubPick && (
                  <>
                    {coopReady && (coopReady.localReady || coopReady.allyReady) && (
                      <TornBanner
                        tone="sage"
                        icon={coopReady.localReady && !coopReady.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
                        testID="spire-event-coop-status"
                        contentStyle={st.coopBannerInner}
                      >
                        <Text style={st.coopReadyText}>
                          {coopReady.localReady && !coopReady.allyReady
                            ? (coopReady.totalPlayers ?? 2) > 2
                              ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
                              : `Waiting for ${coopReady.allyName}…`
                            : (coopReady.totalPlayers ?? 2) > 2
                              ? 'All allies ready ✓'
                              : `${coopReady.allyName} is ready ✓`}
                        </Text>
                      </TornBanner>
                    )}
                    <StitchedButton
                      testID="spire-event-leave"
                      variant={eventState.ambushEncounter && !coopReady ? 'terracotta' : 'gold'}
                      size="md"
                      fullWidth
                      staples
                      disabled={Boolean(coopReady && coopReady.localReady && !coopReady.allyReady)}
                      label={
                        coopReady
                          ? coopReady.localReady && !coopReady.allyReady
                            ? `Waiting for ${coopReady.allyName}…`
                            : coopReady.allyReady
                              ? 'Ready — Continue Together!'
                              : 'Ready to Continue'
                          : eventState.ambushEncounter
                            ? 'Face the Guardian!'
                            : 'Continue Climb'
                      }
                      icon={
                        coopReady
                          ? coopReady.localReady && !coopReady.allyReady
                            ? 'lorc/hourglass'
                            : 'lorc/checked-shield'
                          : eventState.ambushEncounter
                            ? 'lorc/crossed-swords'
                            : 'lorc/mountaintop'
                      }
                      onPress={() => { sfx('confirm'); onLeave(); }}
                    />
                  </>
                )}
              </PaperSurface>
            </View>
          )}
        </SpireCrossfadeSwap>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: PAPER.walnut, position: 'relative' },
  tableStitch: {
    position: 'absolute',
    top: 6,
    right: 6,
    bottom: 6,
    left: 6,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(255, 250, 238, 0.14)',
    zIndex: 0,
  },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  storyTapeHost: { position: 'relative', paddingTop: 4 },
  storyTapeTR: { position: 'absolute', top: -2, right: 10, zIndex: 10 },
  storyCardInner: { padding: 15, gap: 10 },
  storyHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconBadge: {
    width: 46,
    height: 46,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'rgba(255, 250, 238, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.cream },
  storyText: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, color: PAPER.creamDeep },
  optList: { gap: 10 },
  optCard: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    padding: 14,
    gap: 4,
    ...PAPER_SHADOW.sm,
  },
  optCardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  optBold: { borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge, backgroundColor: '#FBF2D6' },
  optSafe: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark, backgroundColor: '#EDF6EE' },
  optHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  optLabel: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: PAPER.ink },
  optDetail: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17, color: PAPER.inkMuted },
  lockTag: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.crimsonDark,
    backgroundColor: PAPER.roseBanner,
    borderWidth: 1,
    borderColor: PAPER.crimson,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  outcomeTapeHost: { position: 'relative', paddingTop: 6 },
  outcomeTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 10 },
  outcomeCardInner: { padding: 16, gap: 11 },
  outcomeTitle: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  outcomeText: { fontFamily: BODY_FONT, fontSize: 13.5, lineHeight: 19, color: PAPER.ink, textAlign: 'center' },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 5 },
  coopReadyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.tealDark },
});

export default SpireEvent;
