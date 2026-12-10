/**
 * Compact Co-Op ready & linear N× HP bar embedded inside `LevelPreview.tsx`
 * when playing Adventure Mode in a 2–8P Co-Op party.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  TornBanner,
} from '@/components/papercraft';
import { parseCoopLoadout } from '@/rig/wardrobeStore';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import type { AdventureCoopPlayerView } from '../hooks/useCoopAdventure';

export interface AdventureCoopPreviewBarProps {
  roomCode: string;
  isHost: boolean;
  players: readonly AdventureCoopPlayerView[];
  localPlayer: AdventureCoopPlayerView | null;
  partySize: number;
  hpMultiplier: number;
  spectatingFight: boolean;
  canStartFight: boolean;
  allGuestsReady: boolean;
  readyCount: number;
  connectedCount: number;
  isPreviewPhase: boolean;
  onToggleReady: () => void;
  onStartPartyFight: () => void;
  onOpenPartyModal: () => void;
}

export const AdventureCoopPreviewBar: React.FC<AdventureCoopPreviewBarProps> = ({
  roomCode,
  isHost,
  players,
  localPlayer,
  partySize,
  hpMultiplier,
  spectatingFight,
  canStartFight,
  allGuestsReady,
  readyCount,
  connectedCount,
  isPreviewPhase,
  onToggleReady,
  onStartPartyFight,
  onOpenPartyModal,
}) => {
  const localReady = Boolean(
    localPlayer && (isPreviewPhase ? localPlayer.phaseReady : localPlayer.ready),
  );
  const effectiveMult = Math.max(1, Math.min(COOP_MAX_PLAYERS, hpMultiplier));
  const scaledLabel =
    effectiveMult >= 2 ? `${effectiveMult}× Party HP` : '1× Solo HP (Invite friends!)';

  return (
    <PaperSurface
      testID="adv-coop-preview-bar"
      tone="cream"
      stitched
      elevation="sm"
      radius={13}
      borderWidth={2}
      borderColor={PAPER.goldDark}
      contentStyle={st.inner}
    >
      <View style={st.topRow}>
        <View style={st.titleCluster}>
          <PaperRibbon
            tone="gold"
            size="xs"
            notches="right"
            icon="lorc/two-shadows"
            label={`CO-OP PARTY · ${roomCode}`}
          />
          <View style={st.hpBadge} testID="adv-coop-hp-badge">
            <Icon name="lorc/crossed-swords" size={11} color={PAPER.crimsonDark} noShadow />
            <Text style={st.hpBadgeText}>{scaledLabel}</Text>
          </View>
        </View>
        <TouchableOpacity
          testID="adv-coop-preview-manage"
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Open Adventure Co-Op Party sheet"
          onPress={() => {
            sfx('click');
            onOpenPartyModal();
          }}
          style={st.manageBtn}
        >
          <Text style={st.manageBtnText}>
            {connectedCount}/{COOP_MAX_PLAYERS}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Party roster ready pills */}
      <View style={st.rosterRow} testID="adv-coop-preview-roster">
        {players.map(p => {
          const isMe = p.playerId === localPlayer?.playerId;
          const pReady = p.role === 'host' ? true : isPreviewPhase ? p.phaseReady : p.ready;
          const statusLabel = p.spectatingFight
            ? 'Watching'
            : !p.connected
              ? 'Offline'
              : p.role === 'host'
                ? 'Host'
                : pReady
                  ? 'Ready ✓'
                  : 'Equipping…';
          const statusTone = p.spectatingFight
            ? st.pillSpectate
            : !p.connected
              ? st.pillOffline
              : p.role === 'host'
                ? st.pillHost
                : pReady
                  ? st.pillReady
                  : st.pillWait;
          return (
            <View
              key={p.playerId}
              testID={`adv-coop-roster-pill-${p.playerId}`}
              style={[st.playerPill, statusTone]}
            >
              <PaperSticker borderPx={1} showShadow={false}>
                <FighterAvatar
                  character={p.fighter}
                  loadoutOverride={p.wardrobe ? parseCoopLoadout(p.wardrobe) : undefined}
                  size={24}
                  animate={false}
                />
              </PaperSticker>
              <View style={st.pillTextWrap}>
                <View style={st.pillNameRow}>
                  {p.role === 'host' && (
                    <Icon name="lorc/crown" size={10} color={PAPER.goldDark} noShadow />
                  )}
                  <Text style={st.pillName} numberOfLines={1}>
                    {isMe ? `${p.name} (You)` : p.name}
                  </Text>
                </View>
                <Text style={st.pillStatus} numberOfLines={1}>
                  {statusLabel}
                </Text>
              </View>
            </View>
          );
        })}
      </View>

      {/* Spectating notice OR Host Start / Guest Ready actions */}
      {spectatingFight ? (
        <TornBanner tone="gold" icon="lorc/eyeball" testID="adv-coop-preview-spectating">
          <Text style={st.spectateText}>
            Fight in progress — you&apos;ll automatically join the party for the next battle!
          </Text>
        </TornBanner>
      ) : isHost ? (
        <View style={st.actionRow}>
          <StitchedButton
            testID="adv-coop-preview-start"
            variant="gold"
            size="sm"
            fullWidth
            staples
            icon="lorc/crossed-swords"
            disabled={!canStartFight}
            label={
              partySize <= 1
                ? 'Start Fight (Solo in Room)'
                : allGuestsReady
                  ? `Start Party Fight! (${partySize}P · ${effectiveMult}× HP)`
                  : `Start Party Fight (${readyCount}/${connectedCount} Ready)`
            }
            onPress={() => {
              sfx('confirm');
              onStartPartyFight();
            }}
          />
        </View>
      ) : (
        <View style={st.guestRow}>
          <StitchedButton
            testID="adv-coop-preview-ready-btn"
            variant={localReady ? 'cream' : 'gold'}
            size="sm"
            icon={localReady ? 'lorc/checked-shield' : 'lorc/crossed-swords'}
            label={localReady ? 'Ready ✓ (Tap to Unready)' : "I'm Ready!"}
            onPress={() => {
              sfx('click');
              onToggleReady();
            }}
            style={{ flex: 1 }}
          />
          <Text style={st.guestHint} numberOfLines={2}>
            {localReady ? 'Waiting for Host to start…' : 'Check your belt, then tap Ready!'}
          </Text>
        </View>
      )}
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  inner: {
    padding: 10,
    gap: 8,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  titleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  hpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.roseBanner,
    borderColor: PAPER.crimson,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  hpBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.crimsonDark,
  },
  manageBtn: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    ...PAPER_SHADOW.sm,
  },
  manageBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  rosterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  playerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 10,
    borderWidth: 1.5,
    maxWidth: '48%',
    minWidth: 112,
    flexGrow: 1,
  },
  pillHost: {
    backgroundColor: '#FEF6DC',
    borderColor: PAPER.goldDark,
  },
  pillReady: {
    backgroundColor: PAPER.sageHeader,
    borderColor: PAPER.teal,
  },
  pillWait: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftRim,
  },
  pillOffline: {
    backgroundColor: PAPER.creamMuted,
    borderColor: PAPER.kraftDark,
    opacity: 0.72,
  },
  pillSpectate: {
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
  },
  pillTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  pillNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  pillName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  pillStatus: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
  },
  spectateText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
    flex: 1,
  },
  actionRow: {
    marginTop: 2,
  },
  guestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  guestHint: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
    flexShrink: 1,
    maxWidth: 130,
  },
});

export default AdventureCoopPreviewBar;
