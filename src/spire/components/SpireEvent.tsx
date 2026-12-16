/**
 * Starfall Summit — Mystery Narrative Event Screen.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { PaperRibbon, PaperSurface, StitchedButton, WashiTape } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { WeaponOfferRow } from '@/adventure/components/SharedCards';
import { band, sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { formatSpireEventDisplay, formatSpireEventOutcomeText } from '../data/displayCopy';
import { getSpireEvent } from '../data/events';
import { isCoopPartySize, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, SKIP_WEAPON_COINS } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEventState, SpireRun } from '../types';
import SpireSwapPicker from './SpireSwapPicker';
import { SpireCrossfadeSwap, SpireStaggerItem, SpireTactilePressable } from './SpireMotion';
import { SpireCoopReadyBanner, computeWeaponOfferMeta, getCoopReadyCta, spireUiStyles } from './spireUi';

interface Props {
  run: SpireRun;
  eventState: SpireEventState;
  coopReady?: SpireCoopReadyBarrier;
  onChoose: (optionId: string) => void;
  onPickWeapon: (index: number, replaceWeaponId?: string) => void;
  onSkipWeapon?: () => void;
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
  onPickForge,
  onLeave,
}) => {
  const [swapIdx, setSwapIdx] = useState<number | null>(null);
  const eventScrollRef = useRef<ScrollView | null>(null);
  const def = formatSpireEventDisplay(getSpireEvent(eventState.eventId));
  const formattedOutcomeText = formatSpireEventOutcomeText(eventState.eventId, eventState.outcomeText);
  const held = spireHeldWeapons(run);
  const isCoopEvent = Boolean(coopReady || isCoopPartySize(run.coopPartySize));
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const hasPendingSubPick = (eventState.pendingWeaponOptions?.length ?? 0) > 0 || (Boolean(eventState.pendingForge) && held.length > 0);
  const leaveCta = getCoopReadyCta(coopReady, {
    soloLabel: eventState.ambushEncounter ? 'Face the Guardian!' : 'Continue Climb',
    soloIcon: eventState.ambushEncounter ? 'lorc/crossed-swords' : 'lorc/mountaintop',
    readyLabel: 'Ready to Continue',
    togetherLabel: 'Ready — Continue Together!',
  });

  return (
    <View style={spireUiStyles.rootWalnut} testID="spire-event">
      <NineSlicePlate source={NB3_SUMMIT_ASSETS.hubBg} slice={NB3_SUMMIT_SLICES.hubBg.slice} edgeWidth={NB3_SUMMIT_SLICES.hubBg.edgeWidth} />
      <ScrollView ref={eventScrollRef} style={spireUiStyles.flexOne} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={14} hero>
          <View style={st.storyTapeHost}>
            <WashiTape variant="lavender" angle={18} width={44} height={14} style={st.storyTapeTR} />
            <PaperSurface tone="navy" stitched stitchColor="rgba(249, 223, 123, 0.32)" borderColor={PAPER.goldDark} borderWidth={2} radius={14} elevation="md" contentStyle={st.storyCardInner}>
              <View style={st.storyHead}>
                <View style={[st.iconBadge, { backgroundColor: def.accent }]}>
                  <Icon name={def.icon} size={28} color={COLORS.canvasWhite} />
                </View>
                <View style={st.headMeta}>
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
                  const isCoopHoard = isCoopEvent && `${def.id}:${opt.id}` === 'sleeping_hoard:wake';
                  const displayLabel = isCoopHoard ? 'Raid the Hoard!' : opt.label;
                  const displayDetail = isCoopHoard
                    ? run.hearts <= 1
                      ? 'Dash past the stirring Guardian for +90 coins & a Level 2 weapon draft!'
                      : 'Take 1 ♥ recoil → Draft a Level 2 weapon & grab +110 coins!'
                    : opt.detail;
                  const lockedCoins = opt.minCoins !== undefined && run.coins < opt.minCoins;
                  const lockedHearts = opt.minHearts !== undefined && run.hearts < opt.minHearts;
                  const lockedWeapon = Boolean(opt.needsWeapon) && held.length === 0;
                  const disabled = lockedCoins || lockedHearts || lockedWeapon;
                  const lockNote = lockedCoins ? `Needs ${opt.minCoins} coins` : lockedHearts ? `Needs ${opt.minHearts}+ ♥` : lockedWeapon ? 'No upgradeable weapon' : null;
                  return (
                    <SpireStaggerItem key={opt.id} index={idx} count={def.options.length} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                      <SpireTactilePressable
                        testID={`spire-event-opt-${idx}`}
                        disabled={disabled}
                        onPress={() => { band.cue(opt.tone === 'bold' ? 'boonGain' : 'tap'); onChoose(opt.id); }}
                        style={[st.optCard, opt.tone === 'bold' && st.optBold, opt.tone === 'safe' && st.optSafe, disabled && { opacity: 0.45 }]}
                      >
                        <NineSlicePlate source={NB3_HUB_ASSETS.cardCream} slice={NB3_HUB_SLICES.cardCream.slice} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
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
              <PaperSurface testID="spire-event-outcome" tone="cream" stitched foldedCorner="br" elevation="lg" radius={14} borderWidth={2} borderColor={PAPER.kraftRim} contentStyle={st.outcomeCardInner}>
                <Text style={st.outcomeTitle}>{eventState.outcomeTitle ?? 'Outcome'}</Text>
                <Text style={st.outcomeText}>{formattedOutcomeText}</Text>

                {eventState.pendingWeaponOptions && eventState.pendingWeaponOptions.length > 0 && (
                  <View style={st.gap8}>
                    {eventState.pendingWeaponOptions.map((o, i) => {
                      const w = getArmoryWeapon(o.weaponId, { [o.weaponId]: { level: o.level, tuning: {} } });
                      if (!w) return null;
                      const meta = computeWeaponOfferMeta(run, o.weaponId, o.level, { mode: 'compact' });
                      const handlePick = () => {
                        if (meta.needsSwap) { sfx('click'); setSwapIdx(prev => (prev === i ? null : i)); return; }
                        band.cue(meta.isUpgrade ? 'levelUp' : 'weaponGet');
                        setSwapIdx(null);
                        onPickWeapon(i);
                      };
                      return (
                        <SpireStaggerItem key={`${o.weaponId}-${i}`} index={i} count={eventState.pendingWeaponOptions!.length} gapMs={STAGGER.card} distance={8}>
                          <View style={st.gap5}>
                            <WeaponOfferRow
                              testID={`spire-event-weapon-${i}`}
                              weapon={w}
                              level={o.level}
                              badges={meta.badges.length > 0 ? meta.badges : undefined}
                              focused
                              onPress={handlePick}
                              right={<StitchedButton testID={`spire-event-weapon-btn-${i}`} variant="gold" size="sm" label={meta.isUpgrade ? 'Upgrade' : meta.needsSwap ? 'Swap' : 'Claim'} onPress={handlePick} />}
                            />
                            {meta.needsSwap && (
                              <SpireSwapPicker
                                visible={swapIdx === i}
                                run={run}
                                incomingWeaponId={o.weaponId}
                                incomingLevel={o.level}
                                testIDPrefix="spire-event-swap"
                                onConfirmSwap={dropId => { band.cue('weaponGet'); setSwapIdx(null); onPickWeapon(i, dropId); }}
                                onCancel={() => { sfx('click'); setSwapIdx(null); }}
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
                        label={`Keep current belt (+${SKIP_WEAPON_COINS} coins)`}
                        onPress={() => { sfx('click'); setSwapIdx(null); onSkipWeapon(); }}
                      />
                    )}
                  </View>
                )}

                {eventState.pendingForge && held.length > 0 && (
                  <View style={st.gap8}>
                    {held.map((w, i) => {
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
                        <SpireStaggerItem key={w.id} index={i} count={held.length} gapMs={STAGGER.card} distance={8}>
                          <WeaponOfferRow testID={`spire-event-forge-${w.id}`} weapon={w} level={lv} subtitle={subtitle} focused onPress={() => { band.cue('levelUp'); onPickForge(w.id); }} />
                        </SpireStaggerItem>
                      );
                    })}
                  </View>
                )}

                {!hasPendingSubPick && (
                  <>
                    <SpireCoopReadyBanner coopReady={coopReady} testID="spire-event-coop-status" />
                    <StitchedButton
                      testID="spire-event-leave"
                      variant={eventState.ambushEncounter && !coopReady ? 'terracotta' : 'gold'}
                      size="md"
                      fullWidth
                      staples
                      disabled={leaveCta.disabled}
                      label={leaveCta.label}
                      icon={leaveCta.icon}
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
  gap5: { gap: 5 },
  gap8: { gap: 8 },
  body: { padding: 14, gap: 12, maxWidth: 500, width: '100%', alignSelf: 'center', paddingBottom: 32 },
  storyTapeHost: { position: 'relative', paddingTop: 4 },
  storyTapeTR: { position: 'absolute', top: -2, right: 10, zIndex: 10 },
  storyCardInner: { padding: 15, gap: 10 },
  storyHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headMeta: { flex: 1, minWidth: 0, gap: 3 },
  iconBadge: { width: 46, height: 46, borderRadius: 11, borderWidth: 2, borderColor: 'rgba(255, 250, 238, 0.45)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.cream },
  storyText: { fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, color: PAPER.creamDeep },
  optList: { gap: 10 },
  optCard: { position: 'relative', backgroundColor: PAPER.cream, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.corrugated, padding: 14, gap: 4, ...PAPER_SHADOW.sm },
  optBold: { borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge, backgroundColor: '#FBF2D6' },
  optSafe: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark, backgroundColor: '#EDF6EE' },
  optHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  optLabel: { fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: PAPER.ink },
  optDetail: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 17, color: PAPER.inkMuted },
  lockTag: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark, backgroundColor: PAPER.roseBanner, borderWidth: 1, borderColor: PAPER.crimson, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1.5 },
  outcomeTapeHost: { position: 'relative', paddingTop: 6 },
  outcomeTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 10 },
  outcomeCardInner: { padding: 16, gap: 11 },
  outcomeTitle: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  outcomeText: { fontFamily: BODY_FONT, fontSize: 13.5, lineHeight: 19, color: PAPER.ink, textAlign: 'center' },
});

export default SpireEvent;
