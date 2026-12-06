/**
 * Shared Replay Deep-Link Landing Card (`?replay=K7M2P9X`).
 *
 * When a player clicks a friend's shared NShapes link, immediately presents
 * their frozen-cosmetic Critter, tappable Build (`WeaponExplainer.tsx`), Stats,
 * and crisp actions:
 *   1. Challenge [Name] (Exact Same Seed + Quiet Rival Pace Pip)
 *   2. Watch Replay (Unified Replay Theater — Full Fight)
 *   3. Highlight Reel (Unified Replay Theater — 9:16 Highlight Video)
 *   4. Copy Build (Adventure runs)
 *   5. Share Link (OS Share Sheet / Clipboard)
 */
import React, { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CharacterName, Weapon } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import type { WardrobeLoadout } from '@/rig/types';
import { COLORS } from '@/utils/colors';
import { sfx } from '@/audio';
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { INK, StarRow } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { safeDisplayNameForViewer } from '../moderation';
import {
  formatClearTime,
  formatFriendCodeDisplay,
  resolveFrozenWardrobe,
  type SocialReplayResponse,
  type SocialWeaponBuildEntry,
} from '../protocol';
import { shareRunResult } from '../share';

export interface SharedReplayLandingModalProps {
  visible: boolean;
  replay: SocialReplayResponse | null;
  onWatch: (replay: SocialReplayResponse) => void;
  onWatchHighlights?: (replay: SocialReplayResponse) => void;
  onChallenge: (replay: SocialReplayResponse) => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onShareStatus?: (message: string) => void;
  serverBaseUrl?: string | null;
  onClose: () => void;
}

interface InspectedWeaponEntry {
  weapon: Weapon;
  entry: SocialWeaponBuildEntry;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

const SharedReplayLandingModal: React.FC<SharedReplayLandingModalProps> = ({
  visible,
  replay,
  onWatch,
  onWatchHighlights,
  onChallenge,
  onCopyBuild,
  onShareStatus,
  serverBaseUrl,
  onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const cardRef = useRef<View | null>(null);
  const [inspected, setInspected] = useState<InspectedWeaponEntry | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const frozenWardrobe = useMemo<WardrobeLoadout>(
    () => resolveFrozenWardrobe(replay?.appearance) as WardrobeLoadout,
    [replay?.appearance],
  );

  const weaponSnapshotById = useMemo(() => {
    const map = new Map<string, { name: string; evolutionName?: string }>();
    const list = replay?.appearance?.weaponSnapshots;
    if (Array.isArray(list)) {
      for (const snap of list) {
        if (snap && typeof snap.id === 'string') {
          map.set(snap.id, { name: snap.name, evolutionName: snap.evolutionName });
        }
      }
    }
    return map;
  }, [replay?.appearance?.weaponSnapshots]);

  const handleShareLink = useCallback(async () => {
    if (!replay || sharing) return;
    sfx('click');
    setSharing(true);
    try {
      const safeBuild =
        replay.build && typeof replay.build === 'object'
          ? replay.build
          : { fighter: replay.fighter || 'Orange Tabby', weapons: [], skillNodes: [] };
      const safeStats =
        replay.stats && typeof replay.stats === 'object'
          ? replay.stats
          : {
              dpm: 0,
              clearMs: 0,
              biggestHit: 0,
              totalDamage: 0,
              matches: 0,
              mistakes: 0,
              stars: 0,
              victory: false,
            };
      const domEl = Platform.OS === 'web' ? (cardRef.current as unknown as HTMLElement | null) : null;
      const out = await shareRunResult({
        displayName: safeDisplayNameForViewer(replay.displayName),
        mode: replay.mode === 'summit' ? 'summit' : 'adventure',
        replayId: replay.replayId,
        fallbackUrl: DEFAULT_SHARE_BASE_URL,
        stats: safeStats,
        build: safeBuild,
        serverBaseUrl,
        cardElement: domEl,
      });
      setShareNote(out.message);
      onShareStatus?.(out.message);
    } catch {
      setShareNote('Could not share replay link right now.');
    } finally {
      setSharing(false);
    }
  }, [replay, sharing, serverBaseUrl, onShareStatus]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    visible && Boolean(replay),
    { travelY: 26 },
  );
  if (!rendered || !replay) return null;

  const build: Partial<SocialReplayResponse['build']> =
    replay.build && typeof replay.build === 'object' ? replay.build : {};
  const stats: Partial<SocialReplayResponse['stats']> =
    replay.stats && typeof replay.stats === 'object' ? replay.stats : {};
  const weapons = Array.isArray(build.weapons) ? build.weapons : [];
  const safeDpm = typeof stats.dpm === 'number' && Number.isFinite(stats.dpm) ? stats.dpm : 0;
  const safeBiggestHit =
    typeof stats.biggestHit === 'number' && Number.isFinite(stats.biggestHit) ? stats.biggestHit : 0;
  const safeClearMs = typeof stats.clearMs === 'number' && Number.isFinite(stats.clearMs) ? stats.clearMs : 0;
  const clampedStars = Math.max(0, Math.min(3, Math.round(Number(stats.stars) || 0)));
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const friendCodeLabel =
    typeof replay.friendCode === 'string' && replay.friendCode.trim().length > 0
      ? formatFriendCodeDisplay(replay.friendCode)
      : null;
  const hasRecording = Boolean(replay.replayBundle?.recordingJson);

  const titleLine =
    replay.mode === 'summit'
      ? build.dailyDate
        ? `Daily Summit · ${build.dailyDate}`
        : 'Starfall Summit Run'
      : `Adventure ${build.levelId ?? ''} ${build.levelName ?? ''}`.trim();

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID="shared-replay-landing">
      <View
        style={[
          st.backdrop,
          {
            paddingTop: Math.max(16, insets.top + 8),
            paddingBottom: Math.max(16, insets.bottom + 8),
            paddingLeft: Math.max(16, insets.left),
            paddingRight: Math.max(16, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.scrim, backdropStyle]} />
        <Animated.View ref={cardRef} collapsable={false} style={[st.card, panelStyle]}>
          <View style={st.hero}>
            <View style={st.heroRow}>
              <Text style={st.eyebrow} numberOfLines={1}>
                {titleLine.toUpperCase()}
              </Text>
              <TouchableOpacity
                testID="shared-replay-close-btn"
                onPress={onClose}
                style={st.closeBtn}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Close shared replay"
              >
                <Icon name="lorc/cross-mark" size={15} color={INK} />
              </TouchableOpacity>
            </View>
            <View style={st.playerRow}>
              <FighterAvatar
                character={(replay.fighter || 'Orange Tabby') as CharacterName}
                loadoutOverride={frozenWardrobe}
                size={54}
                framed
              />
              <View style={st.playerInfo}>
                <View style={st.nameRow}>
                  <Text style={st.playerName} numberOfLines={1}>
                    {safeName}
                  </Text>
                  {friendCodeLabel && (
                    <View style={st.codePill}>
                      <Text style={st.codePillText}>#{friendCodeLabel}</Text>
                    </View>
                  )}
                </View>
                <Text style={st.playerSub} numberOfLines={1}>
                  {replay.fighter || 'Orange Tabby'}
                  {build.foeName ? ` · vs ${build.foeName}` : ''}
                </Text>
              </View>
              {replay.mode === 'adventure' && (
                <StarRow stars={clampedStars} max={3} size={18} />
              )}
            </View>
          </View>

          <Animated.View style={[st.bodyWrap, contentStyle]}>
            <ScrollView style={st.bodyScroll} contentContainerStyle={st.body} bounces={false}>
              <View style={st.statsRow}>
                <View style={st.statTile}>
                  <Text style={st.statVal}>{safeDpm.toLocaleString('en-US')}</Text>
                  <Text style={st.statLbl}>DPM</Text>
                </View>
                <View style={st.statTile}>
                  <Text style={[st.statVal, { color: COLORS.logicTeal }]}>{formatClearTime(safeClearMs)}</Text>
                  <Text style={st.statLbl}>TIME</Text>
                </View>
                <View style={st.statTile}>
                  <Text style={[st.statVal, { color: COLORS.impactRed }]}>{safeBiggestHit.toLocaleString('en-US')}</Text>
                  <Text style={st.statLbl}>BIG HIT</Text>
                </View>
              </View>

              {weapons.length > 0 && (
                <View style={st.weaponsSection}>
                  <Text style={st.weaponsHint}>Tap a weapon to inspect build</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.weapons}>
                    {weapons.map((bw, idx) => {
                      if (!bw || typeof bw.id !== 'string') return null;
                      const w = getArmoryWeapon(bw.id);
                      if (!w) return null;
                      const snapMeta = weaponSnapshotById.get(bw.id);
                      const label = snapMeta?.name ?? w.name;
                      return (
                        <TouchableOpacity
                          key={`${bw.id}-${idx}`}
                          testID={`shared-replay-weapon-${bw.id}`}
                          style={st.weaponChip}
                          hitSlop={HIT_SLOP}
                          activeOpacity={0.85}
                          onPress={() => {
                            sfx('click');
                            setInspected({ weapon: w, entry: bw });
                          }}
                        >
                          <WeaponAvatar weapon={w} size={18} />
                          <Text style={st.weaponName}>{label}</Text>
                          {bw.level > 1 && <Text style={st.weaponLv}>Lv{bw.level}</Text>}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {shareNote ? (
                <Text style={st.shareNote} testID="shared-replay-share-note">
                  {shareNote}
                </Text>
              ) : null}

              <View style={st.actions}>
                <TouchableOpacity
                  testID="shared-replay-challenge-btn"
                  style={[st.btn, st.btnPrimary]}
                  onPress={() => onChallenge(replay)}
                  hitSlop={HIT_SLOP}
                  activeOpacity={0.85}
                >
                  <Icon name="lorc/crossed-swords" size={16} color={INK} />
                  <Text style={st.btnText}>Challenge {safeName} (Same Seed)</Text>
                </TouchableOpacity>

                {hasRecording && (
                  <View style={st.watchRow}>
                    <TouchableOpacity
                      testID="shared-replay-watch-btn"
                      style={[st.btn, st.btnTeal, st.watchBtn]}
                      onPress={() => onWatch(replay)}
                      hitSlop={HIT_SLOP}
                      activeOpacity={0.85}
                    >
                      <Icon name="delapouite/eye-target" size={16} color={COLORS.canvasWhite} />
                      <Text style={[st.btnText, st.btnTextLight]}>Watch Replay</Text>
                    </TouchableOpacity>

                    {onWatchHighlights && (
                      <TouchableOpacity
                        testID="shared-replay-highlights-btn"
                        style={[st.btn, st.btnOnyx, st.watchBtn]}
                        onPress={() => onWatchHighlights(replay)}
                        hitSlop={HIT_SLOP}
                        activeOpacity={0.85}
                      >
                        <Icon name="delapouite/sparkles" size={16} color={COLORS.actionYellow} />
                        <Text style={[st.btnText, st.btnTextGold]}>Highlight Reel</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}

                <View style={st.secondaryRow}>
                  {onCopyBuild && replay.mode === 'adventure' && (
                    <TouchableOpacity
                      testID="shared-replay-copy-btn"
                      style={[st.btn, st.secondaryBtn]}
                      onPress={() => onCopyBuild(replay)}
                      hitSlop={HIT_SLOP}
                      activeOpacity={0.85}
                    >
                      <Icon name="lorc/belt-buckles" size={15} color={INK} />
                      <Text style={st.btnText}>Copy Build</Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    testID="shared-replay-share-btn"
                    style={[st.btn, st.secondaryBtn, sharing && st.disabledOpacity]}
                    onPress={() => void handleShareLink()}
                    disabled={sharing}
                    hitSlop={HIT_SLOP}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/return-arrow" size={15} color={INK} />
                    <Text style={st.btnText}>{sharing ? 'Sharing…' : 'Share Link'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>

      {/* Single canonical WeaponExplainer modal for inspecting any build weapon */}
      {inspected && (
        <MotionModal visible interactive transparent onRequestClose={() => setInspected(null)}>
          <View
            style={[
              st.explainerOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.explainerCard}>
              <ScrollView style={st.bodyScroll} bounces={false}>
                <WeaponExplainer
                  weapon={inspected.weapon}
                  build={{ level: Math.max(1, inspected.entry.level || 1), tuning: {} }}
                  evolutionMode="preview"
                  equippedEvolutionId={inspected.entry.evolutionId ?? null}
                  evolutionUnlockContext={replay.mode === 'summit' ? 'summit' : 'adventure'}
                  defaultOpen
                />
              </ScrollView>
              <TouchableOpacity
                testID="shared-replay-explainer-close"
                style={st.explainerClose}
                onPress={() => setInspected(null)}
                hitSlop={HIT_SLOP}
                activeOpacity={0.85}
              >
                <Text style={st.explainerCloseText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </MotionModal>
      )}
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  scrim: {
    backgroundColor: 'rgba(18,18,18,0.75)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '92%',
    flexShrink: 1,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 18,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: INK,
    overflow: 'hidden',
  },
  bodyWrap: {
    flexShrink: 1,
    minHeight: 0,
  },
  bodyScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  hero: {
    backgroundColor: '#1C1917',
    padding: 14,
    gap: 10,
    borderBottomWidth: 4,
    borderColor: '#F5B800',
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  eyebrow: {
    flex: 1,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: '#FFF7E0',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  playerInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  playerName: {
    fontSize: 19,
    fontWeight: '900',
    color: COLORS.actionYellow,
    flexShrink: 1,
  },
  codePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  codePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#E7E0D5',
  },
  playerSub: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E7E0D5',
  },
  body: {
    padding: 14,
    gap: 12,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statTile: {
    flex: 1,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 2,
  },
  statVal: {
    fontSize: 17,
    fontWeight: '900',
    color: INK,
  },
  statLbl: {
    fontSize: 11,
    fontWeight: '900',
    color: '#57534E',
    letterSpacing: 0.6,
  },
  weaponsSection: {
    gap: 6,
  },
  weaponsHint: {
    fontSize: 11,
    fontWeight: '800',
    color: '#57534E',
  },
  weapons: {
    flexDirection: 'row',
    gap: 6,
  },
  weaponChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  weaponName: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  weaponLv: {
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.logicTeal,
  },
  shareNote: {
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.logicTeal,
    textAlign: 'center',
  },
  actions: {
    gap: 8,
  },
  watchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  watchBtn: {
    flex: 1,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  btnPrimary: {
    backgroundColor: COLORS.actionYellow,
  },
  btnTeal: {
    backgroundColor: COLORS.logicTeal,
  },
  btnOnyx: {
    backgroundColor: '#1C1917',
  },
  btnText: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
  btnTextLight: {
    color: COLORS.canvasWhite,
  },
  btnTextGold: {
    color: COLORS.actionYellow,
  },
  disabledOpacity: {
    opacity: 0.6,
  },
  explainerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18,18,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  explainerCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '86%',
    backgroundColor: COLORS.paperBeige,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  explainerClose: {
    alignSelf: 'center',
    minHeight: 40,
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    justifyContent: 'center',
  },
  explainerCloseText: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
});

export default SharedReplayLandingModal;
