/**
 * Tactile reusable Soundtrack Switcher Pill & Modal.
 *
 * Displays the active soundtrack's accent dot, icon, title, and BPM (omitted when `compact`
 * for tight 320px/375px headers). Tapping opens a Storybook-styled `MotionModal` listing
 * all 6 tracks (5 playlist-inspired synthwave systems + frozen Classic NShapes score) along
 * with quick toggles for Dynamic Pitch Shifts and Overworld Light Snare.
 */
import React, { useCallback, useContext, useEffect, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated from 'react-native-reanimated';
import { unlockAudio } from '@/audio';
import {
  AudioConfigStore,
  SONG_CATALOG,
  SONG_IDS,
  useAudioConfig,
} from '@/audio/config';
import type { SongId } from '@/audio/types';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { COLORS, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import Icon from './Icon';
import { MotionModal } from './MotionModal';
import { useModalMotion } from './ScreenTransition';

export interface SongSwitcherPillProps {
  /** Omit BPM badge and tighten padding for narrow mobile headers & floating docks. */
  compact?: boolean;
  /** Render as a sleek circular icon-only music button with accent dot for mobile map docks. */
  iconOnly?: boolean;
  /** Optional testID for the trigger pill button (defaults to `'song-switcher-pill'`). */
  testID?: string;
  /** Optional container style override for positioning inside headers or pause rows. */
  style?: StyleProp<ViewStyle>;
}

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const SongSwitcherModal: React.FC<{
  visible: boolean;
  onClose: () => void;
}> = ({ visible, onClose }) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const audioSnap = useAudioConfig();
  const soundtrack = audioSnap.draft.soundtrack;
  const activeSong = soundtrack.activeSong;
  const pitchShiftOn = soundtrack.dynamicPitchShift;
  const overworldSnareOn = soundtrack.overworldLightSnare;

  useKeyboardNav({
    enabled: visible,
    priority: KEY_PRIORITY.MODAL,
    onCancel: onClose,
  });

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, {
    travelY: 28,
    sheet: true,
  });

  const handleSelectSong = useCallback((id: SongId) => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setActiveSong(id, { persist: true });
  }, []);

  const handleTogglePitchShift = useCallback(() => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setDynamicPitchShift(!pitchShiftOn, { persist: true });
  }, [pitchShiftOn]);

  const handleToggleOverworldSnare = useCallback(() => {
    if (typeof unlockAudio === 'function') unlockAudio();
    AudioConfigStore.setOverworldLightSnare(!overworldSnareOn, { persist: true });
  }, [overworldSnareOn]);

  if (!rendered) return null;

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={onClose}
    >
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(10, insets.top + 8),
            paddingBottom: Math.max(10, insets.bottom + 8),
            paddingLeft: Math.max(10, insets.left + 8),
            paddingRight: Math.max(10, insets.right + 8),
          },
        ]}
        testID="song-switcher-modal"
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, st.overlayBackdrop, backdropStyle]}
        />
        <TouchableOpacity
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Close soundtrack picker"
        />

        <Animated.View style={[st.modalCard, panelStyle]}>
          {/* Header */}
          <View style={st.header}>
            <View style={st.headerTitleRow}>
              <Icon name="delapouite/harp" size={19} color={COLORS.canvasWhite} noShadow />
              <Text style={st.headerText} numberOfLines={1}>
                SOUNDTRACK
              </Text>
            </View>
            <TouchableOpacity
              testID="song-switcher-close"
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close Soundtrack"
              style={st.closeButton}
            >
              <Icon name="lorc/cross-mark" size={16} color={COLORS.canvasWhite} noShadow />
            </TouchableOpacity>
          </View>

          <Animated.View style={[{ flexShrink: 1 }, contentStyle]}>
            {/* Song Catalog Cards */}
            <ScrollView
              style={st.scrollArea}
              contentContainerStyle={st.scrollContent}
              bounces={false}
              showsVerticalScrollIndicator={false}
            >
              {SONG_IDS.map((id) => {
                const song = SONG_CATALOG[id];
                const selected = activeSong === id;
                return (
                  <TouchableOpacity
                    key={id}
                    testID={`song-option-${id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${song.title}, ${song.bpm} BPM, ${song.genre}`}
                    activeOpacity={0.8}
                    onPress={() => handleSelectSong(id)}
                    style={[st.songCard, selected && st.songCardSelected]}
                  >
                    <View style={st.songCardBody}>
                      <View style={st.songTopRow}>
                        <View style={st.songTitleGroup}>
                          <View style={[st.cardAccentDot, { backgroundColor: song.accentHex }]} />
                          <Text style={st.songTitle} numberOfLines={1}>
                            {song.title}
                          </Text>
                        </View>
                        {selected ? (
                          <View style={st.activeBadge}>
                            <Icon name="lorc/checked-shield" size={12} color={COLORS.canvasWhite} noShadow />
                            <Text style={st.activeBadgeText} numberOfLines={1}>
                              ACTIVE
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <View style={st.metaBadgesRow}>
                        <View style={st.metaPill}>
                          <Text style={st.metaPillMono} numberOfLines={1}>
                            {`${song.bpm} BPM · ${song.keyLabel}`}
                          </Text>
                        </View>
                        <View style={st.metaPillSoft}>
                          <Text style={st.metaPillText} numberOfLines={1}>
                            {song.genre}
                          </Text>
                        </View>
                        {song.isClassic ? (
                          <View style={st.classicBadge}>
                            <Icon name="lorc/rainbow-star" size={11} color={COLORS.deepOnyx} noShadow />
                            <Text style={st.classicBadgeText} numberOfLines={1}>
                              Original Frozen Chiptune Score
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      <Text style={st.songTagline}>{song.tagline}</Text>
                      <Text style={st.songCredit}>{song.inspiredBy}</Text>
                    </View>
                  </TouchableOpacity>
                );
              })}

              {/* Footer Quick Toggles */}
              <View style={st.togglesBox}>
                <View style={st.toggleRow}>
                  <View style={st.toggleLabelGroup}>
                    <Icon name="skoll/sound-waves" size={18} color={COLORS.slateCharcoal} noShadow />
                    <View style={st.toggleTextCol}>
                      <Text style={st.toggleTitle}>Dynamic Pitch Shifts</Text>
                      <Text style={st.toggleSub}>
                        Lift song key during intense streaks &amp; evolutions
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="song-toggle-pitch-shift"
                    accessibilityRole="switch"
                    accessibilityState={{ checked: pitchShiftOn }}
                    onPress={handleTogglePitchShift}
                    style={[st.togglePill, pitchShiftOn ? st.togglePillOn : st.togglePillOff]}
                  >
                    <Text
                      style={[
                        st.togglePillText,
                        pitchShiftOn ? st.toggleTextOn : st.toggleTextOff,
                      ]}
                    >
                      {pitchShiftOn ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>

                <View style={st.toggleRowLast}>
                  <View style={st.toggleLabelGroup}>
                    <Icon name="delapouite/drum" size={18} color={COLORS.slateCharcoal} noShadow />
                    <View style={st.toggleTextCol}>
                      <Text style={st.toggleTitle}>Overworld Light Snare</Text>
                      <Text style={st.toggleSub}>
                        Soft brush snare on beats 2 &amp; 4 in calm screens
                      </Text>
                    </View>
                  </View>
                  <TouchableOpacity
                    testID="song-toggle-overworld-snare"
                    accessibilityRole="switch"
                    accessibilityState={{ checked: overworldSnareOn }}
                    onPress={handleToggleOverworldSnare}
                    style={[st.togglePill, overworldSnareOn ? st.togglePillOn : st.togglePillOff]}
                  >
                    <Text
                      style={[
                        st.togglePillText,
                        overworldSnareOn ? st.toggleTextOn : st.toggleTextOff,
                      ]}
                    >
                      {overworldSnareOn ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

export const SongSwitcherPill: React.FC<SongSwitcherPillProps> = ({
  compact = false,
  iconOnly = false,
  testID = 'song-switcher-pill',
  style,
}) => {
  const audioSnap = useAudioConfig();
  const activeSong = audioSnap.draft.soundtrack.activeSong;
  const meta = SONG_CATALOG[activeSong] ?? SONG_CATALOG['cloudline-drift'];
  const [open, setOpen] = useState(false);
  const [modalMounted, setModalMounted] = useState(false);

  useEffect(() => {
    if (open && !modalMounted) setModalMounted(true);
  }, [open, modalMounted]);

  const handleOpen = useCallback(() => {
    if (typeof unlockAudio === 'function') unlockAudio();
    setModalMounted(true);
    setOpen(true);
  }, []);

  const handleClose = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <>
      {iconOnly ? (
        <TouchableOpacity
          testID={testID}
          onPress={handleOpen}
          activeOpacity={0.82}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={`Soundtrack: ${meta.title}, ${meta.bpm} BPM. Tap to switch song.`}
          style={[st.iconCircleBtn, style]}
        >
          <Icon
            name="delapouite/sound-on"
            size={17}
            color={COLORS.slateCharcoal}
            noShadow
          />
          <View style={[st.iconOnlyDot, { backgroundColor: meta.accentHex }]} />
        </TouchableOpacity>
      ) : (
        <TouchableOpacity
          testID={testID}
          onPress={handleOpen}
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel={`Soundtrack: ${meta.title}, ${meta.bpm} BPM. Tap to switch song.`}
          style={[st.pill, compact && st.pillCompact, style]}
        >
          <View style={[st.pillDot, { backgroundColor: meta.accentHex }]} />
          <Icon
            name="delapouite/sound-on"
            size={compact ? 14 : 15}
            color={COLORS.slateCharcoal}
            noShadow
          />
          <Text
            style={[st.pillTitle, compact && st.pillTitleCompact]}
            numberOfLines={1}
          >
            {meta.title}
          </Text>
          {!compact ? (
            <View style={st.bpmBadge}>
              <Text style={st.bpmText} numberOfLines={1}>
                {meta.bpm} BPM
              </Text>
            </View>
          ) : null}
        </TouchableOpacity>
      )}

      {modalMounted ? <SongSwitcherModal visible={open} onClose={handleClose} /> : null}
    </>
  );
};

const st = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    maxWidth: '100%',
    minWidth: 0,
    flexShrink: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: COLORS.slateCharcoal,
  },
  pillCompact: {
    minHeight: 36,
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
  },
  iconCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 253, 247, 0.94)',
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: COLORS.slateCharcoal,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  iconOnlyDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 7,
    height: 7,
    borderRadius: 3.5,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
  },
  pillDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: COLORS.slateCharcoal,
    flexShrink: 0,
  },
  pillTitle: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.deepOnyx,
  },
  pillTitleCompact: {
    fontSize: 12,
  },
  bpmBadge: {
    flexShrink: 0,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1,
    borderColor: '#CFC8BD',
  },
  bpmText: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
  },
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 10,
  },
  overlayBackdrop: {
    backgroundColor: 'rgba(18, 18, 18, 0.72)',
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2.5,
    borderBottomWidth: 6,
    borderColor: COLORS.slateCharcoal,
    overflow: 'hidden',
  },
  header: {
    backgroundColor: COLORS.tealSurface,
    paddingVertical: 10,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  headerTitleRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    color: COLORS.canvasWhite,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  closeButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.22)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollArea: {
    flexShrink: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 8,
  },
  songCard: {
    flexDirection: 'row',
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#CFC8BD',
    overflow: 'hidden',
  },
  songCardSelected: {
    backgroundColor: '#F0FDFA',
    borderColor: COLORS.tealSurface,
    borderWidth: 2,
  },
  accentBar: {
    width: 6,
    alignSelf: 'stretch',
  },
  songCardBody: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 4,
  },
  songTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  songTitleGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cardAccentDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    flexShrink: 0,
  },
  songTitle: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  activeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
    backgroundColor: COLORS.tealSurface,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  activeBadgeText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: COLORS.canvasWhite,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  metaPill: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#D4CCC0',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
  },
  metaPillMono: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.slateCharcoal,
    flexShrink: 1,
  },
  metaPillSoft: {
    backgroundColor: '#F6F2EC',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
  },
  metaPillText: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#57524C',
    flexShrink: 1,
  },
  classicBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#D97706',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
  },
  classicBadgeText: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.deepOnyx,
    flexShrink: 1,
  },
  songTagline: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: COLORS.deepOnyx,
  },
  songCredit: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '600',
    color: '#6B655D',
  },
  togglesBox: {
    marginTop: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D4CCC0',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#DFD8CE',
  },
  toggleRowLast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 7,
  },
  toggleLabelGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toggleTextCol: {
    flex: 1,
    minWidth: 0,
  },
  toggleTitle: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.deepOnyx,
  },
  toggleSub: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
    color: COLORS.slateCharcoal,
    marginTop: 1,
  },
  togglePill: {
    minWidth: 60,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: COLORS.slateCharcoal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  togglePillOn: {
    backgroundColor: COLORS.tealSurface,
    borderColor: COLORS.tealSurface,
  },
  togglePillOff: {
    backgroundColor: COLORS.canvasWhite,
  },
  togglePillText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
  },
  toggleTextOn: {
    color: COLORS.canvasWhite,
  },
  toggleTextOff: {
    color: COLORS.slateCharcoal,
  },
});

export default SongSwitcherPill;
