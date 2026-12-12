/**
 * Persistent top bar shown across all non-combat Starfall Summit screens
 * (Map, Preview, Shop, Campfire, Event, Treasure, Rewards).
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperSticker, PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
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
  const avatarSize = ultraNarrow ? 26 : compact ? 30 : 32;
  const hpPct = Math.max(0, Math.min(100, (run.hearts / Math.max(1, run.maxHearts)) * 100));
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
      <PaperTextureLayer tone="cream" opacity={0.74} />

      <View style={[st.left, compact && st.leftCompact]}>
        {onExitToMenu && (
          <SpireTactilePressable
            testID="spire-back-menu"
            small
            onPress={onExitToMenu}
            style={[st.roundPaperBtn, compact && st.iconBtnCompact, ultraNarrow && st.iconBtnUltra]}
            hitSlop={{ top: 7, bottom: 7, left: 7, right: 7 }}
            accessibilityLabel="Save and return to menu"
            accessibilityRole="button"
          >
            <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={17} />
            <View pointerEvents="none" style={st.roundPaperStitch} />
            <View accessibilityLabel="icon-ui/back-arrow">
              <CraftIcon name="back-arrow" size={ultraNarrow ? 15 : 17} />
            </View>
          </SpireTactilePressable>
        )}
        <SpireLightweightBreath keySeed={`header-${run.fighter}`} size={avatarSize} pulseKey={portraitPulse}>
          <PaperSticker borderPx={2} showShadow>
            <FighterAvatar
              character={run.fighter}
              size={avatarSize}
              health={run.hearts}
              maxHealth={run.maxHearts}
              animate={false}
            />
          </PaperSticker>
        </SpireLightweightBreath>
        <SpotlightTarget id="spire:header-stats" style={[st.statsGroup, compact && st.statsGroupCompact]}>
          <View style={[st.metaCol, !ultraNarrow && st.metaTicketBadge]}>
            {!ultraNarrow && (
              <PaperTextureLayer tone="cream" opacity={0.4} borderRadius={6} />
            )}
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
              {run.ascension > 0 && (
                <View style={st.ascPill}>
                  <Text style={st.ascText}>{ultraNarrow ? `A${run.ascension}` : `Asc ${run.ascension}`}</Text>
                </View>
              )}
            </View>
            <View style={st.heartsRow}>
              <SpireStatPop value={run.hearts} style={st.heartsPopWrap} testID="spire-header-hearts">
                <View style={st.heartIconLead}>
                  <CraftIcon name="heart" size={ultraNarrow ? 14 : 16} />
                </View>
                <View style={[st.hpBarTrack, ultraNarrow && st.hpBarTrackCompact]}>
                  <View style={[st.hpBarFill, { width: `${hpPct}%` }]}>
                    <View pointerEvents="none" style={st.hpBarHighlight} />
                  </View>
                  <Text style={[st.heartsText, ultraNarrow && st.heartsTextCompact]} numberOfLines={1}>
                    {run.hearts}/{run.maxHearts}
                  </Text>
                </View>
              </SpireStatPop>
              {synergyCount > 0 && (
                <SpireStatPop value={synergyCount} style={st.evoPopWrap} testID="spire-header-synergy">
                  <CraftIcon name="chain-link" size={13} />
                  <Text style={st.evoText} numberOfLines={1}>
                    {synergyCount}
                  </Text>
                </SpireStatPop>
              )}
            </View>
          </View>
          <SpireStatPop value={run.coins} testID="spire-header-coins" style={st.coinsPopWrap}>
            <View style={[st.coinPill, compact && st.coinPillCompact]}>
              <PaperTextureLayer tone="cream" opacity={0.42} borderRadius={999} />
              <CraftIcon name="coin" size={ultraNarrow ? 15 : 17} />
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
        {run.map.bossName && !compact && (
          <View
            testID="spire-header-boss-crest"
            style={st.bossCrestPill}
            accessibilityLabel={`Peak Boss: ${run.map.bossName}${run.map.bossArchetype ? ` (${run.map.bossArchetype})` : ''}`}
          >
            <PaperTextureLayer tone="cream" opacity={0.4} borderRadius={999} />
            <EnemyAvatar
              enemy={{
                name: run.map.bossName,
                icon: run.map.bossIcon,
                tier: 4,
                ...(run.map.bossSlug ? { alienSlug: run.map.bossSlug } : {}),
              } as { name: string; icon: typeof run.map.bossIcon; tier: number }}
              size={22}
              mood="enraged"
              variant="closeup"
              animate={false}
              lightweight
              showStandeeBase={false}
            />
            <Text style={st.bossCrestText} numberOfLines={1}>
              {run.map.bossName}
            </Text>
          </View>
        )}
        {onToggleAudio && (
          <SpireTactilePressable
            testID="spire-toggle-audio"
            small
            onPress={onToggleAudio}
            style={[
              st.roundPaperBtn,
              compact && st.iconBtnCompact,
              ultraNarrow && st.iconBtnUltra,
              audioSfxOnly && st.audioBtnSfxOnly,
              audioAllOff && st.audioBtnMuted,
            ]}
            hitSlop={{ top: 7, bottom: 7, left: 7, right: 7 }}
            accessibilityLabel={audioLabel}
            accessibilityRole="button"
          >
            <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={17} />
            <View pointerEvents="none" style={st.roundPaperStitch} />
            <View style={audioAllOff ? st.audioIconMuted : undefined}>
              <CraftIcon name="speaker" size={ultraNarrow ? 15 : 17} />
            </View>
            {audioAllOff && <View pointerEvents="none" style={st.muteSlash} />}
          </SpireTactilePressable>
        )}
        <SpotlightTarget id="spire:build-btn">
          <SpireStatPop value={run.weapons.length}>
            <SpireTactilePressable
              testID="spire-open-build"
              small
              onPress={onOpenBuild}
              style={[st.gearRibbonHost, compact && st.gearRibbonHostCompact]}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityLabel={`Inspect Summit gear (${run.weapons.length} of ${MAX_SUMMIT_WEAPONS})`}
              accessibilityRole="button"
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.gearRibbon}
                slice={NB3_SUMMIT_SLICES.gearRibbon.slice}
                edgeWidth={NB3_SUMMIT_SLICES.gearRibbon.edgeWidth}
                style={st.gearRibbonPlate}
              />
              <View style={[st.buildBtn, compact && st.buildBtnCompact]}>
                <CraftIcon name="gear" size={ultraNarrow ? 14 : 16} />
                <Text style={[st.buildText, compact && st.buildTextCompact]} numberOfLines={1}>
                  {gearLabel}
                </Text>
              </View>
            </SpireTactilePressable>
          </SpireStatPop>
        </SpotlightTarget>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  bar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderBottomWidth: 2,
    borderBottomColor: '#CBB898',
    paddingHorizontal: 8,
    paddingVertical: 6,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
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
    gap: 6,
    zIndex: 2,
  },
  leftCompact: {
    gap: 6,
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
    gap: 2,
  },
  metaTicketBadge: {
    position: 'relative',
    backgroundColor: '#F5ECDA',
    borderRadius: 6,
    borderWidth: 1,
    borderBottomWidth: 1.8,
    borderColor: '#D6C2A0',
    borderBottomColor: '#BEA47E',
    paddingHorizontal: 6,
    paddingVertical: 2,
    transform: [{ rotate: '-0.8deg' }],
    overflow: 'hidden',
  },
  actPopWrap: {
    flexShrink: 1,
    minWidth: 0,
  },
  coinsPopWrap: {
    flexShrink: 0,
  },
  roundPaperBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#C5AF8E',
    borderBottomColor: '#9A805D',
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    ...PAPER_SHADOW.sm,
  },
  roundPaperStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 86, 52, 0.36)',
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
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.2,
    fontVariant: ['tabular-nums'],
  },
  actTextCompact: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  ascPill: {
    flexShrink: 0,
    backgroundColor: PAPER.walnut,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  ascText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: PAPER.goldLight,
    fontVariant: ['tabular-nums'],
  },
  dailyPill: {
    backgroundColor: '#7C3AED',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  dailyText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.4,
  },
  heartsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  heartsPopWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  heartIconLead: {
    zIndex: 2,
    marginRight: -5,
  },
  hpBarTrack: {
    position: 'relative',
    minWidth: 58,
    height: 16,
    borderRadius: 999,
    backgroundColor: '#6E342E',
    borderWidth: 1.2,
    borderColor: '#52221D',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 8,
    paddingRight: 6,
  },
  hpBarTrackCompact: {
    minWidth: 50,
    height: 15,
    paddingLeft: 7,
    paddingRight: 5,
  },
  hpBarFill: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#D84B44',
  },
  hpBarHighlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
  },
  evoPopWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  heartsText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    zIndex: 2,
  },
  heartsTextCompact: {
    fontSize: 10.5,
  },
  evoText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.teal,
    fontVariant: ['tabular-nums'],
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
    zIndex: 2,
  },
  rightCompact: {
    gap: 4,
  },
  coinPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3E7CC',
    borderWidth: 1.25,
    borderColor: '#CBB48C',
    borderBottomWidth: 2.2,
    borderBottomColor: '#AC9269',
    borderRadius: 999,
    paddingHorizontal: 8.5,
    paddingVertical: 3.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  coinPillCompact: {
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  coinText: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  coinTextCompact: {
    fontSize: 11,
  },
  audioBtnSfxOnly: {
    backgroundColor: '#D6EFEA',
    borderColor: PAPER.teal,
  },
  audioBtnMuted: {
    backgroundColor: '#E5DCCB',
    borderColor: PAPER.kraftDark,
  },
  audioIconMuted: {
    opacity: 0.45,
  },
  muteSlash: {
    position: 'absolute',
    width: 20,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: PAPER.crimson,
    transform: [{ rotate: '-45deg' }],
  },
  gearRibbonHost: {
    position: 'relative',
    minHeight: 34,
    justifyContent: 'center',
  },
  gearRibbonHostCompact: {
    minHeight: 32,
  },
  gearRibbonPlate: {
    zIndex: 0,
  },
  buildBtn: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4.5,
    paddingLeft: 10,
    paddingRight: 18,
    paddingVertical: 5,
  },
  buildBtnCompact: {
    gap: 3.5,
    paddingLeft: 8,
    paddingRight: 16,
    paddingVertical: 4,
  },
  buildText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  buildTextCompact: {
    fontSize: 11,
  },
  bossCrestPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 138,
    backgroundColor: '#FBEBD6',
    borderWidth: 1.25,
    borderBottomWidth: 2.2,
    borderColor: '#C5925C',
    borderBottomColor: '#9E6E3C',
    borderRadius: 999,
    paddingLeft: 4,
    paddingRight: 8,
    paddingVertical: 2.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  bossCrestText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.crimsonDark,
    letterSpacing: 0.15,
  },
});

export default SpireHeader;
