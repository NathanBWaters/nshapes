/**
 * Persistent top bar shown across all non-combat Starfall Summit screens
 * (Map, Preview, Shop, Campfire, Event, Treasure, Rewards).
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { Heart, INK, TONE } from '@/adventure/components/ui';
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireRun } from '../types';
import { SpireCountUp, SpireLightweightBreath, SpireStatPop, SpireTactilePressable } from './SpireMotion';
import { SpotlightTarget } from '@/spotlight';

interface Props {
  run: SpireRun;
  onOpenBuild: () => void;
  onExitToMenu?: () => void;
  musicOn?: boolean;
  sfxOn?: boolean;
  onToggleAudio?: () => void;
}

const SpireHeader: React.FC<Props> = ({
  run,
  onOpenBuild,
  onExitToMenu,
  musicOn = true,
  sfxOn = true,
  onToggleAudio,
}) => {
  const { width: winW } = useWindowDimensions();
  const ultraNarrow = winW > 0 && winW < 360;
  const compact = winW > 0 && winW < 420;
  const synergyCount = summarizeBeltSynergies(run.weapons).length;
  const floorLabel = ultraNarrow
    ? run.endless
      ? `E${run.act} · F${run.floor}`
      : `A${run.act} · F${run.floor}`
    : compact
      ? run.endless
        ? `End ${run.act} · F${run.floor}`
        : `Act ${run.act} · F${run.floor}`
      : `${run.endless ? `Endless Act ${run.act}` : `Act ${run.act}`} · Floor ${run.floor}`;
  const gearLabel = ultraNarrow
    ? `${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`
    : `Gear ${run.weapons.length}/${MAX_SUMMIT_WEAPONS}`;
  const avatarSize = ultraNarrow ? 24 : compact ? 26 : 28;
  const audioAllOff = !musicOn && !sfxOn;
  const audioSfxOnly = !musicOn && sfxOn;
  const audioMusicOnly = musicOn && !sfxOn;
  const audioLabel = audioAllOff
    ? 'Audio muted — tap to turn music and sound effects on'
    : audioSfxOnly
      ? 'Sound effects only, music muted — tap to mute all'
      : audioMusicOnly
        ? 'Music only, sound effects muted — tap to mute all'
        : 'Music and sound effects on — tap to mute music';

  const prevHeartsRef = useRef(run.hearts);
  const [portraitPulse, setPortraitPulse] = useState(0);
  useEffect(() => {
    if (run.hearts !== prevHeartsRef.current) {
      prevHeartsRef.current = run.hearts;
      setPortraitPulse(n => n + 1);
    }
  }, [run.hearts]);

  return (
    <View style={[st.bar, ultraNarrow && st.barUltraNarrow]} testID="spire-header">
      <View style={[st.left, compact && st.leftCompact]}>
        {onExitToMenu && (
          <SpireTactilePressable
            testID="spire-back-menu"
            small
            onPress={onExitToMenu}
            style={[st.backBtn, compact && st.iconBtnCompact, ultraNarrow && st.iconBtnUltra]}
            hitSlop={{ top: 7, bottom: 7, left: 7, right: 7 }}
            accessibilityLabel="Save and return to menu"
            accessibilityRole="button"
          >
            <Icon name="ui/back-arrow" size={ultraNarrow ? 14 : 16} color={INK} noShadow />
          </SpireTactilePressable>
        )}
        <SpireLightweightBreath keySeed={`header-${run.fighter}`} size={avatarSize} pulseKey={portraitPulse}>
          <FighterAvatar character={run.fighter} size={avatarSize} health={run.hearts} maxHealth={run.maxHearts} animate={false} />
        </SpireLightweightBreath>
        <SpotlightTarget id="spire:header-stats" style={[st.statsGroup, compact && st.statsGroupCompact]}>
          <View style={st.metaCol}>
            <View style={st.metaRow}>
              <SpireStatPop value={`${run.act}-${run.floor}`} style={st.actPopWrap}>
                <Text style={[st.actText, ultraNarrow && st.actTextCompact]} numberOfLines={1}>
                  {floorLabel}
                </Text>
              </SpireStatPop>
              {run.isDaily && (
                <View style={st.dailyPill} testID="spire-header-daily-badge">
                  <Text style={st.dailyText}>DAILY</Text>
                </View>
              )}
            </View>
            <View style={st.heartsRow}>
              <SpireStatPop value={run.hearts} style={st.heartsPopWrap} testID="spire-header-hearts">
                <Heart size={ultraNarrow ? 11 : 13} />
                <Text style={[st.heartsText, ultraNarrow && st.heartsTextCompact]}>
                  {run.hearts}/{run.maxHearts}
                </Text>
              </SpireStatPop>
              {run.ascension > 0 && (
                <View style={st.ascPill}>
                  <Text style={st.ascText}>{ultraNarrow ? `A${run.ascension}` : `Asc ${run.ascension}`}</Text>
                </View>
              )}
              {synergyCount > 0 && (
                <SpireStatPop value={synergyCount} style={st.evoPopWrap} testID="spire-header-synergy">
                  <Text style={st.evoText}>·</Text>
                  <Icon name="lorc/linked-rings" size={11} color={TONE.upside} noShadow />
                  <Text style={st.evoText} numberOfLines={1}>
                    {synergyCount}
                  </Text>
                </SpireStatPop>
              )}
            </View>
          </View>
          <SpireStatPop value={run.coins} testID="spire-header-coins" style={st.coinsPopWrap}>
            <View style={[st.coinPill, compact && st.coinPillCompact]}>
              <Icon name="lorc/crown-coin" size={ultraNarrow ? 12 : 14} color={TONE.coinBright} />
              <SpireCountUp
                target={run.coins}
                animateChanges
                ticks={6}
                style={[st.coinText, compact && st.coinTextCompact]}
              />
            </View>
          </SpireStatPop>
        </SpotlightTarget>
      </View>

      <View style={[st.right, compact && st.rightCompact]}>
        {onToggleAudio && (
          <SpireTactilePressable
            testID="spire-toggle-audio"
            small
            onPress={onToggleAudio}
            style={[
              st.audioBtn,
              compact && st.iconBtnCompact,
              ultraNarrow && st.iconBtnUltra,
              audioSfxOnly && st.audioBtnSfxOnly,
              audioAllOff && st.audioBtnMuted,
            ]}
            hitSlop={{ top: 7, bottom: 7, left: 7, right: 7 }}
            accessibilityLabel={audioLabel}
            accessibilityRole="button"
          >
            <Icon
              name={audioMusicOnly ? 'delapouite/harp' : 'delapouite/sound-on'}
              size={ultraNarrow ? 14 : 16}
              color={audioAllOff ? TONE.spent : audioSfxOnly ? TONE.upside : INK}
              noShadow
            />
            {audioAllOff && <View pointerEvents="none" style={st.muteSlash} />}
          </SpireTactilePressable>
        )}
        <SpotlightTarget id="spire:build-btn">
          <SpireStatPop value={run.weapons.length}>
            <SpireTactilePressable
              testID="spire-open-build"
              small
              onPress={onOpenBuild}
              style={[st.buildBtn, compact && st.buildBtnCompact]}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel={`Inspect Summit gear (${run.weapons.length} of ${MAX_SUMMIT_WEAPONS})`}
              accessibilityRole="button"
            >
              <Icon name="lorc/gems" size={ultraNarrow ? 12 : 14} color={COLORS.actionYellow} noShadow />
              <Text style={[st.buildText, compact && st.buildTextCompact]}>
                {gearLabel}
              </Text>
            </SpireTactilePressable>
          </SpireStatPop>
        </SpotlightTarget>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 2,
    borderBottomColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  barUltraNarrow: {
    gap: 4,
    paddingHorizontal: 6,
  },
  left: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  leftCompact: {
    gap: 4,
  },
  statsGroup: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  statsGroupCompact: {
    gap: 4,
  },
  metaCol: {
    flexShrink: 1,
    minWidth: 0,
  },
  actPopWrap: {
    flexShrink: 1,
    minWidth: 0,
  },
  coinsPopWrap: {
    flexShrink: 0,
  },
  backBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#C9C2B8',
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnCompact: {
    width: 32,
    height: 32,
    borderRadius: 16,
  },
  iconBtnUltra: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  actText: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
  },
  actTextCompact: {
    fontSize: 11,
    letterSpacing: 0.2,
  },
  ascPill: {
    flexShrink: 0,
    backgroundColor: '#2B2118',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  ascText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: COLORS.actionYellow,
    fontVariant: ['tabular-nums'],
  },
  dailyPill: {
    backgroundColor: '#7C3AED',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  dailyText: {
    fontSize: 9,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.4,
  },
  heartsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  heartsPopWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  evoPopWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  heartsText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  heartsTextCompact: {
    fontSize: 11,
  },
  evoText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    color: TONE.upside,
    fontVariant: ['tabular-nums'],
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  rightCompact: {
    gap: 4,
  },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  coinPillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  coinText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  coinTextCompact: {
    fontSize: 11,
  },
  audioBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#C9C2B8',
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  audioBtnSfxOnly: {
    backgroundColor: '#CCFBF1',
    borderColor: TONE.upside,
  },
  audioBtnMuted: {
    backgroundColor: '#E5E0D8',
    borderColor: TONE.spent,
  },
  muteSlash: {
    position: 'absolute',
    width: 20,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: COLORS.impactRed,
    transform: [{ rotate: '-45deg' }],
  },
  buildBtn: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2B2118',
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  buildBtnCompact: {
    minHeight: 32,
    gap: 3.5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  buildText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.ivoryCard,
    fontVariant: ['tabular-nums'],
  },
  buildTextCompact: {
    fontSize: 11,
  },
});

export default SpireHeader;
