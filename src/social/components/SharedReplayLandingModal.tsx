/**
 * Shared Replay Deep-Link Landing Card (`?replay=K7M2P9X`).
 *
 * When a player clicks a friend's shared NShapes link, immediately presents
 * their Critter, Build, Stats, and 3 crisp actions:
 *   1. Watch Replay (Live Visual Spectator Player)
 *   2. Challenge [Name] (Exact Same Seed + Quiet Rival Pace Pip)
 *   3. Copy Build (Adventure runs)
 */
import React, { useContext } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS } from '@/utils/colors';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { INK } from '@/adventure/components/ui';
import { safeDisplayNameForViewer } from '../moderation';
import { formatClearTime, type SocialReplayResponse } from '../protocol';

interface Props {
  visible: boolean;
  replay: SocialReplayResponse | null;
  onWatch: (replay: SocialReplayResponse) => void;
  onChallenge: (replay: SocialReplayResponse) => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onClose: () => void;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const SharedReplayLandingModal: React.FC<Props> = ({
  visible,
  replay,
  onWatch,
  onChallenge,
  onCopyBuild,
  onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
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
  const safeClearMs = typeof stats.clearMs === 'number' ? stats.clearMs : 0;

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
        <Animated.View style={[st.card, panelStyle]}>
          <View style={st.hero}>
            <View style={st.heroRow}>
              <Text style={st.eyebrow}>{titleLine.toUpperCase()}</Text>
              <TouchableOpacity onPress={onClose} style={st.closeBtn}>
                <Icon name="lorc/cross-mark" size={15} color={INK} />
              </TouchableOpacity>
            </View>
            <View style={st.playerRow}>
              <FighterAvatar character={(replay.fighter || 'Orange Tabby') as CharacterName} size={52} framed />
              <View style={{ flex: 1 }}>
                <Text style={st.playerName}>{safeDisplayNameForViewer(replay.displayName)}</Text>
                <Text style={st.playerSub}>
                  {replay.fighter || 'Orange Tabby'}
                  {build.foeName ? ` · vs ${build.foeName}` : ''}
                </Text>
              </View>
              {replay.mode === 'adventure' && (() => {
                const clampedStars = Math.max(0, Math.min(3, Math.round(Number(stats.stars) || 0)));
                return (
                  <Text style={st.stars}>
                    {'★'.repeat(clampedStars)}
                    {'☆'.repeat(3 - clampedStars)}
                  </Text>
                );
              })()}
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
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.weapons}>
                {weapons.map((bw, idx) => {
                  if (!bw || typeof bw.id !== 'string') return null;
                  const w = getArmoryWeapon(bw.id);
                  if (!w) return null;
                  return (
                    <View key={`${bw.id}-${idx}`} style={st.weaponChip}>
                      <WeaponAvatar weapon={w} size={18} />
                      <Text style={st.weaponName}>{w.name}</Text>
                    </View>
                  );
                })}
              </ScrollView>
            )}

            <View style={st.actions}>
              <TouchableOpacity
                testID="shared-replay-challenge-btn"
                style={[st.btn, st.btnPrimary]}
                onPress={() => onChallenge(replay)}
                activeOpacity={0.85}
              >
                <Icon name="lorc/crossed-swords" size={16} color={INK} />
                <Text style={st.btnText}>Challenge {safeDisplayNameForViewer(replay.displayName)} (Same Seed)</Text>
              </TouchableOpacity>
              {replay.replayBundle?.recordingJson && (
                <TouchableOpacity
                  testID="shared-replay-watch-btn"
                  style={[st.btn, st.btnTeal]}
                  onPress={() => onWatch(replay)}
                  activeOpacity={0.85}
                >
                  <Icon name="delapouite/eye-target" size={16} color={COLORS.canvasWhite} />
                  <Text style={[st.btnText, { color: COLORS.canvasWhite }]}>Watch Replay</Text>
                </TouchableOpacity>
              )}
              {onCopyBuild && replay.mode === 'adventure' && (
                <TouchableOpacity
                  testID="shared-replay-copy-btn"
                  style={st.btn}
                  onPress={() => onCopyBuild(replay)}
                  activeOpacity={0.85}
                >
                  <Icon name="lorc/belt-buckles" size={15} color={INK} />
                  <Text style={st.btnText}>Copy Build</Text>
                </TouchableOpacity>
              )}
            </View>
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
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
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: '#FFF7E0',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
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
  playerName: {
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  playerSub: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E7E0D5',
  },
  stars: {
    fontSize: 20,
    color: '#F5B800',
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
    fontSize: 9.5,
    fontWeight: '900',
    color: '#78716C',
    letterSpacing: 0.8,
  },
  weapons: {
    flexDirection: 'row',
    gap: 6,
  },
  weaponChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  weaponName: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  actions: {
    gap: 8,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 11,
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
  btnText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
});

export default SharedReplayLandingModal;
