/**
 * Compact Co-Op ready & linear N× HP bar embedded inside `LevelPreview.tsx`.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, PaperSticker, PaperSurface, TornBanner } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { parseCoopLoadout } from '@/rig/wardrobeStore';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import type { AdventureCoopPlayerView } from '../hooks/useCoopAdventure';
import { FLEX_MIN, ROW, ROW_BETWEEN, paperPill } from './armoryHudShared';
import { TactilePressable } from './ui';

export interface AdventureCoopPreviewBarDisplayProps {
  roomCode: string;
  isHost: boolean;
  players: readonly AdventureCoopPlayerView[];
  localPlayer: AdventureCoopPlayerView | null;
  partySize: number;
  hpMultiplier: number;
  spectatingFight: boolean;
  canStartFight?: boolean;
  allGuestsReady?: boolean;
  readyCount?: number;
  connectedCount: number;
  isPreviewPhase: boolean;
  onOpenPartyModal: () => void;
}

/**
 * Full Adventure Co-Op preview bar props passed through `LevelPreview.tsx`
 * (which also binds `canStartFight`, `onToggleReady`, and `onStartPartyFight` onto the primary CTA).
 */
export interface AdventureCoopPreviewBarProps extends AdventureCoopPreviewBarDisplayProps {
  onToggleReady: () => void;
  onStartPartyFight?: () => void;
}

export const AdventureCoopPreviewBar: React.FC<AdventureCoopPreviewBarProps> = ({
  roomCode, isHost, players, localPlayer, partySize, hpMultiplier, spectatingFight,
  canStartFight = true, allGuestsReady = false, readyCount = 0, connectedCount, isPreviewPhase,
  onOpenPartyModal,
}) => {
  const localReady = Boolean(localPlayer && (isPreviewPhase ? localPlayer.phaseReady : localPlayer.ready));
  const effectiveMult = Math.max(1, Math.min(COOP_MAX_PLAYERS, hpMultiplier));
  const statusHint = isHost
    ? !canStartFight
      ? 'Reconnecting to party — wait to start…'
      : partySize <= 1
        ? 'Share your room code to invite friends, or start solo below.'
        : allGuestsReady
          ? `All ${connectedCount} players ready — tap below to start!`
          : `${readyCount}/${connectedCount} ready — start anytime below.`
    : localReady
      ? 'You’re ready! Waiting for Host to start the fight…'
      : 'Check your gear, then tap Ready below.';

  return (
    <PaperSurface testID="adv-coop-preview-bar" tone="cream" stitched elevation="sm" radius={13} borderWidth={2} borderColor={PAPER.goldDark} contentStyle={st.inner}>
      <View style={st.topRow}>
        <View style={st.titleCluster}>
          <PaperRibbon tone="gold" size="xs" notches="right" craftIcon="people" label={`CO-OP PARTY · ${roomCode}`} />
          <View style={st.hpBadge} testID="adv-coop-hp-badge">
            <Icon name="lorc/crossed-swords" size={11} color={PAPER.crimsonDark} noShadow />
            <Text style={st.hpBadgeText}>{effectiveMult >= 2 ? `${effectiveMult}× Party HP` : '1× Solo HP (Invite friends!)'}</Text>
          </View>
        </View>
        <TactilePressable testID="adv-coop-preview-manage" translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel="Manage Party" onPress={() => { sfx('click'); onOpenPartyModal(); }} style={st.manageBtn}>
          <Text style={st.manageBtnText}>Manage · {connectedCount}/{COOP_MAX_PLAYERS}</Text>
        </TactilePressable>
      </View>

      <View style={st.rosterRow} testID="adv-coop-preview-roster">
        {players.map(p => {
          const isMe = p.playerId === localPlayer?.playerId;
          const pReady = p.role === 'host' ? true : isPreviewPhase ? p.phaseReady : p.ready;
          const statusLabel = p.spectatingFight ? 'Watching' : !p.connected ? 'Offline' : p.role === 'host' ? 'Host' : pReady ? 'Ready ✓' : 'Equipping…';
          const statusTone = p.spectatingFight ? st.pillSpectate : !p.connected ? st.pillOffline : p.role === 'host' ? st.pillHost : pReady ? st.pillReady : st.pillWait;
          return (
            <View key={p.playerId} testID={`adv-coop-roster-pill-${p.playerId}`} style={[st.playerPill, statusTone]}>
              <PaperSticker borderPx={1} showShadow={false}>
                <FighterAvatar character={p.fighter} loadoutOverride={p.wardrobe ? parseCoopLoadout(p.wardrobe) : undefined} size={24} animate={false} />
              </PaperSticker>
              <View style={FLEX_MIN}>
                <View style={st.pillNameRow}>
                  {p.role === 'host' && <Icon name="lorc/crown" size={10} color={PAPER.goldDark} noShadow />}
                  <Text style={st.pillName} numberOfLines={1}>{isMe ? `${p.name} (You)` : p.name}</Text>
                </View>
                <Text style={st.pillStatus} numberOfLines={1}>{statusLabel}</Text>
              </View>
            </View>
          );
        })}
      </View>

      {spectatingFight ? (
        <TornBanner tone="gold" icon="lorc/eyeball" testID="adv-coop-preview-spectating">
          <Text style={st.spectateText}>Fight in progress — you&apos;ll automatically join the party for the next battle!</Text>
        </TornBanner>
      ) : (
        <Text style={st.statusHint} testID="adv-coop-preview-status" numberOfLines={2}>{statusHint}</Text>
      )}
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  inner: { padding: 10, gap: 8 },
  topRow: { ...ROW_BETWEEN, gap: 6 },
  titleCluster: { ...ROW, ...FLEX_MIN, flexWrap: 'wrap', gap: 6 },
  hpBadge: paperPill(PAPER.roseBanner, PAPER.crimson, { gap: 4, paddingHorizontal: 8, paddingVertical: 2 }),
  hpBadgeText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.crimsonDark },
  manageBtn: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftRim, borderWidth: 1.5, borderBottomWidth: 2.5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, ...PAPER_SHADOW.sm },
  manageBtnText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  rosterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  playerPill: { ...ROW, gap: 6, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 10, borderWidth: 1.5, maxWidth: '48%', minWidth: 112, flexGrow: 1 },
  pillHost: { backgroundColor: '#FEF6DC', borderColor: PAPER.goldDark },
  pillReady: { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal },
  pillWait: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftRim },
  pillOffline: { backgroundColor: PAPER.creamMuted, borderColor: PAPER.kraftDark, opacity: 0.72 },
  pillSpectate: { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark },
  pillNameRow: { ...ROW, gap: 3 },
  pillName: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  pillStatus: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted },
  spectateText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink, flex: 1 },
  statusHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted, textAlign: 'center' },
});

export default AdventureCoopPreviewBar;
