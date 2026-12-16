/**
 * Shared Replay Deep-Link Landing Card (`?replay=K7M2P9X`).
 */
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { Weapon } from '@/types';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperTextureLayer, StitchedButton, WeaponArtIcon } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import type { WardrobeLoadout } from '@/rig/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import { DEFAULT_SHARE_BASE_URL } from '@/adventure/dailySeed';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { StarRow } from '@/adventure/components/ui';
import { safeDisplayNameForViewer } from '../moderation';
import { formatClearTime, formatFriendCodeDisplay, resolveFrozenWardrobe, type SocialReplayResponse, type SocialWeaponBuildEntry } from '../protocol';
import { shareRunResult } from '../share';
import { FaceAvatar, NO_INSETS, SOCIAL_HIT_SLOP, WeaponExplainerModal, safeBackdropPadding, socialStyles } from './socialUi';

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

const DEFAULT_STATS = { dpm: 0, clearMs: 0, biggestHit: 0, totalDamage: 0, matches: 0, mistakes: 0, stars: 0, victory: false };

const SharedReplayLandingModal: React.FC<SharedReplayLandingModalProps> = ({
  visible, replay, onWatch, onWatchHighlights, onChallenge, onCopyBuild, onShareStatus, serverBaseUrl, onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height: winH } = useWindowDimensions();
  const maxInnerSheetH = Math.max(260, Math.floor((winH - insets.top - insets.bottom - 32) * 0.92) - 22);
  const cardRef = useRef<View | null>(null);
  const [inspected, setInspected] = useState<{ weapon: Weapon; entry: SocialWeaponBuildEntry } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  useEffect(() => {
    setShareNote(null);
  }, [visible, replay?.replayId]);

  const frozenWardrobe = useMemo<WardrobeLoadout>(() => resolveFrozenWardrobe(replay?.appearance) as WardrobeLoadout, [replay?.appearance]);
  const weaponSnapshotById = useMemo(
    () => new Map((replay?.appearance?.weaponSnapshots ?? []).filter(s => s?.id).map(s => [s.id, s.name] as const)),
    [replay?.appearance?.weaponSnapshots],
  );

  const handleShareLink = useCallback(async () => {
    if (!replay || sharing) return;
    sfx('click');
    setSharing(true);
    try {
      const domEl = Platform.OS === 'web' ? (cardRef.current as unknown as HTMLElement | null) : null;
      const out = await shareRunResult({
        displayName: safeDisplayNameForViewer(replay.displayName),
        mode: replay.mode === 'summit' ? 'summit' : 'adventure',
        replayId: replay.replayId, fallbackUrl: DEFAULT_SHARE_BASE_URL,
        stats: replay.stats && typeof replay.stats === 'object' ? replay.stats : DEFAULT_STATS,
        build: replay.build && typeof replay.build === 'object' ? replay.build : { fighter: replay.fighter || 'Orange Tabby', weapons: [] },
        serverBaseUrl, cardElement: domEl,
      });
      setShareNote(out.message);
      onShareStatus?.(out.message);
    } catch { setShareNote('Could not share replay link right now.'); }
    finally { setSharing(false); }
  }, [replay, sharing, serverBaseUrl, onShareStatus]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible && Boolean(replay), { travelY: 26 });
  if (!rendered || !replay) return null;

  const build: Partial<SocialReplayResponse['build']> = replay.build && typeof replay.build === 'object' ? replay.build : {};
  const stats: Partial<SocialReplayResponse['stats']> = replay.stats && typeof replay.stats === 'object' ? replay.stats : {};
  const weapons = Array.isArray(build.weapons) ? build.weapons : [];
  const safeNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  const clampedStars = Math.max(0, Math.min(20, Math.round(Number(stats.stars) || 0)));
  const safeName = safeDisplayNameForViewer(replay.displayName);
  const friendCodeLabel = typeof replay.friendCode === 'string' && replay.friendCode.trim() ? formatFriendCodeDisplay(replay.friendCode) : null;
  const titleLine = replay.mode === 'summit'
    ? (build.dailyDate ? `Daily Summit · ${build.dailyDate}` : 'Starfall Summit Run')
    : `Adventure ${build.levelId ?? ''} ${build.levelName ?? ''}`.trim();

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID="shared-replay-landing">
      <View style={[socialStyles.backdrop, safeBackdropPadding(insets)]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, socialStyles.scrim, backdropStyle]} />
        <Animated.View ref={cardRef} collapsable={false} style={[st.cardWrap, panelStyle]}>
          <CorrugatedFrame framePadding={7} corrugatedDepth={6} innerTone="creamDeep" showStackedPages={false} style={socialStyles.fullWidth} innerStyle={[st.frameInner, { maxHeight: maxInnerSheetH }]}>
            <PaperTextureLayer tone="cream" opacity={0.55} />
            <View style={st.hero}>
              <PaperTextureLayer tone="navy" opacity={0.6} />
              <View pointerEvents="none" style={st.heroStitch} />
              <View style={st.heroRow}>
                <Text style={st.eyebrow} numberOfLines={1}>{titleLine.toUpperCase()}</Text>
                <TouchableOpacity testID="shared-replay-close-btn" onPress={onClose} style={st.closeBtn} hitSlop={SOCIAL_HIT_SLOP} accessibilityRole="button" accessibilityLabel="Close shared replay">
                  <View pointerEvents="none" style={socialStyles.stitchPill} />
                  <Icon name="lorc/cross-mark" size={14} color={PAPER.ink} noShadow />
                </TouchableOpacity>
              </View>
              <View style={st.playerRow}>
                <FaceAvatar character={replay.fighter || 'Orange Tabby'} size={56} loadoutOverride={frozenWardrobe} />
                <View style={[socialStyles.flex1Min0, { gap: 2 }]}>
                  <View style={st.nameRow}>
                    <Text style={st.playerName} numberOfLines={1}>{safeName}</Text>
                    {friendCodeLabel && <View style={st.codePill}><Text style={st.codePillText}>#{friendCodeLabel}</Text></View>}
                  </View>
                  <Text style={st.playerSub} numberOfLines={1}>{replay.fighter || 'Orange Tabby'}{build.foeName ? ` · vs ${build.foeName}` : ''}</Text>
                </View>
                {replay.mode === 'adventure' && clampedStars > 0 && <StarRow stars={Math.min(5, clampedStars)} max={Math.min(5, Math.max(1, clampedStars))} size={18} />}
              </View>
            </View>

            <Animated.View style={[socialStyles.shrinkScroll, contentStyle]}>
              <ScrollView style={socialStyles.shrinkScroll} contentContainerStyle={st.body} bounces={false}>
                <View style={st.rowGap8}>
                  {[
                    { label: 'DPM', value: safeNum(stats.dpm).toLocaleString('en-US') },
                    { label: 'TIME', value: formatClearTime(safeNum(stats.clearMs)), color: COLORS.logicTeal },
                    { label: 'BIG HIT', value: safeNum(stats.biggestHit).toLocaleString('en-US'), color: COLORS.impactRed },
                  ].map(tile => (
                    <View key={tile.label} style={st.statTile}>
                      <Text style={[st.statVal, tile.color ? { color: tile.color } : null]}>{tile.value}</Text>
                      <Text style={st.statLbl}>{tile.label}</Text>
                    </View>
                  ))}
                </View>

                {weapons.length > 0 && (
                  <View style={{ gap: 6 }}>
                    <Text style={st.weaponsHint}>Tap a weapon to inspect build</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.weapons}>
                      {weapons.map((bw, idx) => {
                        const w = bw?.id ? getArmoryWeapon(bw.id) : null;
                        if (!w) return null;
                        return (
                          <TouchableOpacity key={`${bw.id}-${idx}`} testID={`shared-replay-weapon-${bw.id}`} style={st.weaponChip} hitSlop={SOCIAL_HIT_SLOP} activeOpacity={0.85} onPress={() => { sfx('click'); setInspected({ weapon: w, entry: bw }); }}>
                            <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={18} />
                            <Text style={st.weaponName}>{weaponSnapshotById.get(bw.id) ?? w.name}</Text>
                            {bw.level > 1 && <Text style={st.weaponLv}>Lv{bw.level}</Text>}
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {shareNote ? <Text style={st.shareNote} testID="shared-replay-share-note">{shareNote}</Text> : null}

                <View style={{ gap: 8 }}>
                  <StitchedButton testID="shared-replay-challenge-btn" variant="gold" size="md" fullWidth icon="lorc/crossed-swords" label={`Challenge ${safeName} (Same Seed)`} onPress={() => onChallenge(replay)} />
                  {Boolean(replay.replayBundle?.recordingJson) && (
                    <View style={st.rowGap8}>
                      <View style={socialStyles.flex1}><StitchedButton testID="shared-replay-watch-btn" variant="teal" size="md" fullWidth icon="delapouite/eye-target" label="Watch Replay" onPress={() => onWatch(replay)} /></View>
                      {onWatchHighlights && <View style={socialStyles.flex1}><StitchedButton testID="shared-replay-highlights-btn" variant="dark" size="md" fullWidth icon="delapouite/sparkles" label="Highlight Reel" onPress={() => onWatchHighlights(replay)} /></View>}
                    </View>
                  )}
                  <View style={st.rowGap8}>
                    {onCopyBuild && replay.mode === 'adventure' && <View style={socialStyles.flex1}><StitchedButton testID="shared-replay-copy-btn" variant="cream" size="md" fullWidth icon="lorc/belt-buckles" label="Copy Build" onPress={() => onCopyBuild(replay)} /></View>}
                    <View style={socialStyles.flex1}><StitchedButton testID="shared-replay-share-btn" variant="cream" size="md" fullWidth disabled={sharing} icon="lorc/return-arrow" label={sharing ? 'Sharing…' : 'Share Link'} onPress={() => void handleShareLink()} /></View>
                  </View>
                </View>
              </ScrollView>
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>

      {inspected && (
        <WeaponExplainerModal
          weapon={inspected.weapon} build={{ level: Math.max(1, inspected.entry.level || 1), tuning: {} }}
          equippedEvolutionId={inspected.entry.evolutionId ?? null}
          evolutionUnlockContext={replay.mode === 'summit' ? 'summit' : 'adventure'}
          insets={insets} closeTestID="shared-replay-explainer-close" onClose={() => setInspected(null)}
        />
      )}
    </MotionModal>
  );
};

const st = StyleSheet.create({
  cardWrap: { width: '100%', maxWidth: 428, maxHeight: '94%', flexShrink: 1 },
  frameInner: { flexShrink: 1, overflow: 'hidden' },
  hero: { position: 'relative', backgroundColor: PAPER.navy, padding: 14, gap: 10, borderBottomWidth: 3, borderColor: PAPER.gold, overflow: 'hidden' },
  heroStitch: { position: 'absolute', top: 4, right: 4, bottom: 4, left: 4, borderRadius: 6, borderWidth: 1.25, borderStyle: 'dashed', borderColor: 'rgba(249, 223, 123, 0.42)' },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  eyebrow: { flex: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.goldLight },
  closeBtn: { position: 'relative', width: 34, height: 34, borderRadius: 17, backgroundColor: PAPER.cream, borderWidth: 2, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  playerName: { fontSize: 19, fontWeight: '900', color: COLORS.actionYellow, flexShrink: 1 },
  codePill: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  codePillText: { fontSize: 11, fontWeight: '800', color: '#E7E0D5' },
  playerSub: { fontSize: 12, fontWeight: '700', color: '#E7E0D5' },
  body: { padding: 14, gap: 12 },
  rowGap8: { flexDirection: 'row', gap: 8 },
  statTile: { flex: 1, backgroundColor: PAPER.cream, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBB89A', paddingVertical: 10, alignItems: 'center', gap: 2, ...PAPER_SHADOW.sm },
  statVal: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: PAPER.ink },
  statLbl: { fontSize: 11, fontWeight: '900', color: PAPER.inkMuted, letterSpacing: 0.6 },
  weaponsHint: { fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  weapons: { flexDirection: 'row', gap: 6 },
  weaponChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#C5B397', backgroundColor: PAPER.cream },
  weaponName: { fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  weaponLv: { fontSize: 11, fontWeight: '900', color: PAPER.teal },
  shareNote: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal, textAlign: 'center' },
});

export default SharedReplayLandingModal;
