/**
 * Global & Friends Leaderboards + Friends Manager Modal (`LeaderboardModal`).
 *
 * Features:
 *  - Global vs. Friends tabs (with warm Invite-a-Friend empty state when 0 friends!)
 *  - Scope switcher: Adventure per-level, Daily Starfall Summit, Standard Starfall Summit
 *  - 3 Competitive Metrics: Damage/Min, Fastest Win, Biggest Hit
 *  - Build Strip on every entry (tappable via single `WeaponExplainer.tsx`)
 *  - 1-Click Watch Replay (Live Visual Spectator), Copy Build (with missing items/unlock hints), & Challenge
 *  - Zero-login Display Name editor + 6-char Friend Code + 1-tap Invite Link + Add Friend Code
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { CharacterName, Weapon } from '@/types';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { sfx } from '@/audio';
import { formatBattleTitle } from '@/adventure/battleLabels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { levelFoe } from '@/adventure/data/foes';
import { LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { getTodayUtcDate } from '@/adventure/dailySeed';
import { INK } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import type { AdventureSave } from '@/adventure/types';
import {
  ensureSocialProfile,
  fetchSocialFriends,
  fetchSocialLeaderboard,
  fetchSocialReplay,
  pairSocialFriend,
  removeSocialFriend,
  updateSocialProfile,
} from '../client';
import { applyCopiedBuild, type CopyBuildResult } from '../copyBuild';
import {
  BlockedSocialPlayersStorage,
  buildLeaderboardReportUrl,
  safeDisplayNameForViewer,
  type BlockedSocialPlayer,
} from '../moderation';
import { SocialProfileStorage } from '../profile';
import {
  SOCIAL_METRICS,
  SOCIAL_METRIC_LABELS,
  adventureLeaderboardScope,
  formatClearTime,
  formatFriendCodeDisplay,
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type SocialAudience,
  type SocialFriendEntry,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SocialProfileWithToken,
  type SocialReplayResponse,
} from '../protocol';
import { shareFriendInvite } from '../share';

interface Props {
  visible: boolean;
  initialScope?: string;
  initialView?: SocialAudience;
  initialMetric?: SocialMetric;
  /**
   * When true (opened from inside a specific level or Summit climb), locks the
   * modal strictly to `initialScope`: hides the generic multi-mode tabs and
   * Adventure level picker strip, and displays the level/mode identity clearly.
   * Keep false (default) when opened from Main Menu or Map for full browsing.
   */
  scopeLocked?: boolean;
  /** Current Adventure save (used for Copy Build + applying copied loadout). */
  adventureSave?: AdventureSave | null;
  onApplyCopiedSave?: (nextSave: AdventureSave, result: CopyBuildResult) => void;
  onWatchReplay?: (replay: SocialReplayResponse) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onClose: () => void;
  serverBaseUrl?: string | null;
  testID?: string;
}

const ALL_ADVENTURE_LEVELS = MAIN_LEVELS;

const LeaderboardModal: React.FC<Props> = ({
  visible,
  initialScope,
  initialView = 'friends',
  initialMetric = 'dpm',
  scopeLocked = false,
  adventureSave,
  onApplyCopiedSave,
  onWatchReplay,
  onChallengeEntry,
  onClose,
  serverBaseUrl,
  testID = 'leaderboard-modal',
}) => {
  const insets = useSafeAreaInsets();
  const todayUtc = useMemo(() => getTodayUtcDate(), []);
  const defaultScope = initialScope || adventureLeaderboardScope('1-1');

  const [scope, setScope] = useState<string>(defaultScope);
  const [view, setView] = useState<SocialAudience>(initialView);
  const [metric, setMetric] = useState<SocialMetric>(initialMetric);
  const [profile, setProfile] = useState<SocialProfileWithToken | null>(() => SocialProfileStorage.load());
  const [friends, setFriends] = useState<SocialFriendEntry[]>(() => SocialProfileStorage.loadFriends());
  const [entries, setEntries] = useState<SocialLeaderboardEntry[]>([]);
  const [selfEntry, setSelfEntry] = useState<SocialLeaderboardEntry | null>(null);
  const [friendCount, setFriendCount] = useState<number>(friends.length);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copyResultModal, setCopyResultModal] = useState<CopyBuildResult | null>(null);
  const [inspectedWeapon, setInspectedWeapon] = useState<{ weapon: Weapon; level: number; evoId?: string } | null>(null);
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile?.displayName ?? '');
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedSocialPlayer[]>(() =>
    BlockedSocialPlayersStorage.load(),
  );
  const [moderationTarget, setModerationTarget] = useState<SocialLeaderboardEntry | null>(null);
  const loadReqIdRef = useRef(0);

  useEffect(() => BlockedSocialPlayersStorage.subscribe(setBlockedPlayers), []);

  const blockedIdSet = useMemo(() => new Set(blockedPlayers.map(p => p.playerId)), [blockedPlayers]);
  const visibleEntries = useMemo(
    () => entries.filter(e => e.isSelf || !blockedIdSet.has(e.playerId)),
    [entries, blockedIdSet],
  );

  useEffect(() => {
    if (!visible) return;
    if (initialScope) setScope(initialScope);
    setView(initialView);
    setMetric(initialMetric);
  }, [visible, initialScope, initialView, initialMetric]);

  // Bootstrap zero-login profile + friend list when opened
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      const p = await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl });
      if (cancelled || !p) return;
      setProfile(p);
      setNameInput(p.displayName);
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (!cancelled && fRes.ok) {
        setFriends(fRes.friends);
        setFriendCount(fRes.friends.length);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, adventureSave?.selectedFighter, serverBaseUrl]);

  const loadBoard = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    setErrorText(null);
    const res = await fetchSocialLeaderboard({ scope, metric, view, limit: 30 }, { serverBaseUrl });
    if (reqId !== loadReqIdRef.current) return;
    setLoading(false);
    if (!res.ok) {
      setErrorText(res.error);
      return;
    }
    setEntries(res.data.entries);
    setSelfEntry(res.data.selfEntry);
    setFriendCount(res.data.friendCount);
  }, [scope, metric, view, serverBaseUrl]);

  useEffect(() => {
    if (!visible) return;
    void loadBoard();
  }, [visible, loadBoard]);

  const handleSaveName = useCallback(async () => {
    const res = await updateSocialProfile(
      nameInput,
      adventureSave?.selectedFighter ?? profile?.fighter ?? 'Orange Tabby',
      { serverBaseUrl },
    );
    if (res.ok) {
      sfx('confirm');
      setProfile(res.profile);
      setEditingName(false);
      setStatusBanner(`Name updated to ${res.profile.displayName}!`);
      void loadBoard();
    } else {
      setStatusBanner(res.error);
    }
  }, [nameInput, adventureSave?.selectedFighter, profile?.fighter, serverBaseUrl, loadBoard]);

  const handleAddFriend = useCallback(async () => {
    if (!friendCodeInput.trim()) return;
    const res = await pairSocialFriend(
      friendCodeInput,
      adventureSave?.selectedFighter ?? profile?.fighter ?? 'Orange Tabby',
      { serverBaseUrl },
    );
    if (res.ok) {
      sfx('confirm');
      setFriendCodeInput('');
      const safeFriendName = safeDisplayNameForViewer(res.data.friend.displayName);
      setStatusBanner(
        res.data.alreadyFriends
          ? `Already friends with ${safeFriendName}!`
          : `Added ${safeFriendName} as a friend!`,
      );
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (fRes.ok) {
        setFriends(fRes.friends);
        setFriendCount(fRes.friends.length);
      }
      void loadBoard();
    } else {
      setStatusBanner(res.error);
    }
  }, [friendCodeInput, adventureSave?.selectedFighter, profile?.fighter, serverBaseUrl, loadBoard]);

  const handleRemoveFriend = useCallback(
    async (friend: SocialFriendEntry) => {
      sfx('click');
      const res = await removeSocialFriend(friend.playerId, { serverBaseUrl });
      if (res.ok) {
        setFriends(prev => prev.filter(f => f.playerId !== friend.playerId));
        setFriendCount(c => Math.max(0, c - 1));
        setStatusBanner(`Removed ${safeDisplayNameForViewer(friend.displayName)}.`);
        void loadBoard();
      }
    },
    [serverBaseUrl, loadBoard],
  );

  const handleInviteFriend = useCallback(async () => {
    sfx('click');
    const p = profile ?? (await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl }));
    if (!p) {
      setStatusBanner('Connect online to generate your Friend Invite Link.');
      return;
    }
    setProfile(p);
    const out = await shareFriendInvite({ displayName: p.displayName, friendCode: p.friendCode });
    setStatusBanner(out.message);
  }, [profile, adventureSave?.selectedFighter, serverBaseUrl]);

  const handleWatchEntry = useCallback(
    async (entry: SocialLeaderboardEntry) => {
      if (!onWatchReplay) return;
      sfx('click');
      setLoadingReplayId(entry.replayId);
      const res = await fetchSocialReplay(entry.replayId, { serverBaseUrl });
      setLoadingReplayId(null);
      if (!res.ok) {
        setStatusBanner(res.error);
        return;
      }
      onWatchReplay(res.data);
    },
    [onWatchReplay, serverBaseUrl],
  );

  const handleHidePlayer = useCallback((entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    setModerationTarget(null);
    setStatusBanner(`Hidden ${safeName} from leaderboards.`);
  }, []);

  const handleReportAndHidePlayer = useCallback(async (entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    setModerationTarget(null);
    const reportUrl = buildLeaderboardReportUrl({
      playerId: entry.playerId,
      displayName: entry.displayName,
      scope: entry.scope,
      replayId: entry.replayId,
    });
    try {
      await Linking.openURL(reportUrl);
      setStatusBanner(`Hidden ${safeName} and opened support report page.`);
    } catch {
      const copied = await copyToClipboard(reportUrl);
      setStatusBanner(
        copied
          ? `Hidden ${safeName}. Report link copied to clipboard.`
          : `Hidden ${safeName} from leaderboards.`,
      );
    }
  }, []);

  const handleUnblockPlayer = useCallback((player: BlockedSocialPlayer) => {
    sfx('click');
    BlockedSocialPlayersStorage.unblock(player.playerId);
    setStatusBanner(`Restored ${player.displayName} to leaderboards.`);
  }, []);

  const handleCopyBuild = useCallback(
    (entry: SocialLeaderboardEntry) => {
      if (!adventureSave) {
        setStatusBanner('Open Adventure Mode to equip copied builds.');
        return;
      }
      sfx('confirm');
      const res = applyCopiedBuild(adventureSave, entry.build);
      onApplyCopiedSave?.(res.save, res);
      setCopyResultModal(res);
    },
    [adventureSave, onApplyCopiedSave],
  );

  const scopeMode: 'adventure' | 'daily_summit' | 'summit' = scope.startsWith('adventure:')
    ? 'adventure'
    : scope.startsWith('summit:daily:')
      ? 'daily_summit'
      : 'summit';

  const activeAdventureLevelId = scopeMode === 'adventure' ? scope.slice('adventure:'.length) : '1-1';
  const activeAdventureLevel = useMemo(
    () => (scopeMode === 'adventure' ? LEVELS.find(l => l.id === activeAdventureLevelId) ?? null : null),
    [scopeMode, activeAdventureLevelId],
  );
  const activeFoeName = useMemo(
    () => (activeAdventureLevel ? levelFoe(activeAdventureLevel).name : null),
    [activeAdventureLevel],
  );
  const lockedScopeMeta = useMemo((): {
    eyebrow: string;
    title: string;
    bannerIcon: IconName;
    bannerLabel: string;
    bannerBadge: string;
    emptyFriendsTitle: string;
    emptyTitle: string;
    emptySubtitle: string;
  } => {
    if (scopeMode === 'adventure') {
      const battleTitle = formatBattleTitle(activeAdventureLevelId);
      const worldMatch = /^(\d+)-/.exec(activeAdventureLevelId);
      const worldLabel = worldMatch ? `World ${worldMatch[1]}` : battleTitle;
      const bannerLabel = activeFoeName ? `${worldLabel} · vs ${activeFoeName}` : battleTitle;
      return {
        eyebrow: activeAdventureLevel?.isBoss ? 'BOSS HIGH SCORES' : 'LEVEL HIGH SCORES',
        title: `Battle ${activeAdventureLevelId}`,
        bannerIcon: 'lorc/crossed-swords',
        bannerLabel,
        bannerBadge: 'THIS LEVEL',
        emptyFriendsTitle: `Challenge friends on ${activeAdventureLevelId}!`,
        emptyTitle: `No scores for ${activeAdventureLevelId} yet`,
        emptySubtitle: activeFoeName
          ? `Beat ${activeFoeName} on ${battleTitle} to claim #1!`
          : `Finish ${battleTitle} to claim the #1 spot!`,
      };
    }
    if (scopeMode === 'daily_summit') {
      const dateStr = scope.slice('summit:daily:'.length) || todayUtc;
      return {
        eyebrow: 'DAILY CLIMB SCORES',
        title: 'Daily Summit',
        bannerIcon: 'lorc/rainbow-star',
        bannerLabel: `Daily Starfall Summit · ${dateStr}`,
        bannerBadge: 'TODAY',
        emptyFriendsTitle: 'Challenge friends on Today’s Climb!',
        emptyTitle: 'No Daily Summit scores yet',
        emptySubtitle: 'Finish today’s climb to claim the #1 spot!',
      };
    }
    return {
      eyebrow: 'SUMMIT HIGH SCORES',
      title: 'Starfall Summit',
      bannerIcon: 'lorc/mountaintop',
      bannerLabel: 'Starfall Summit · 3-Act Climb',
      bannerBadge: 'STANDARD',
      emptyFriendsTitle: 'Challenge friends on the Summit!',
      emptyTitle: 'No Summit scores yet',
      emptySubtitle: 'Complete a climb to claim the #1 spot!',
    };
  }, [scopeMode, activeAdventureLevelId, activeAdventureLevel, activeFoeName, scope, todayUtc]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible, { travelY: 26 });
  if (!rendered) return null;

  const formatMetricValue = (entry: SocialLeaderboardEntry) => {
    if (metric === 'fastest') return formatClearTime(entry.stats.clearMs);
    if (metric === 'biggest_hit') return entry.stats.biggestHit.toLocaleString('en-US');
    return `${entry.stats.dpm.toLocaleString('en-US')}`;
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={onClose} testID={testID}>
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 8,
            paddingLeft: Math.max(10, insets.left),
            paddingRight: Math.max(10, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />
        <Animated.View style={[st.sheet, panelStyle]}>
          {/* Header */}
          <View style={st.header}>
            <Icon name="lorc/trophy" size={20} color={INK} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.eyebrow} numberOfLines={1}>
                {scopeLocked ? lockedScopeMeta.eyebrow : 'ALL MODES & LEVELS'}
              </Text>
              <Text style={st.title} numberOfLines={1} testID="leaderboard-modal-title">
                {scopeLocked ? lockedScopeMeta.title : 'Leaderboards'}
              </Text>
            </View>
            <TouchableOpacity
              testID="leaderboard-friends-btn"
              onPress={() => {
                sfx('click');
                setFriendsDrawerOpen(o => !o);
              }}
              style={[st.headerPill, friendsDrawerOpen && st.headerPillActive]}
              activeOpacity={0.85}
            >
              <Icon name="lorc/two-shadows" size={14} color={friendsDrawerOpen ? COLORS.canvasWhite : INK} />
              <Text style={[st.headerPillText, friendsDrawerOpen && { color: COLORS.canvasWhite }]}>
                Friends ({friendCount})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity testID="leaderboard-close" onPress={onClose} style={st.closeBtn} accessibilityRole="button">
              <Icon name="lorc/cross-mark" size={16} color={INK} />
            </TouchableOpacity>
          </View>

          <Animated.View style={[{ flex: 1 }, contentStyle]}>
            {/* Zero-Login Identity Bar */}
            <View style={st.profileBar}>
              {editingName ? (
                <View style={st.nameEditRow}>
                  <TextInput
                    testID="social-name-input"
                    value={nameInput}
                    onChangeText={setNameInput}
                    maxLength={24}
                    placeholder="Display name"
                    style={st.input}
                    autoFocus
                    onSubmitEditing={handleSaveName}
                  />
                  <TouchableOpacity testID="social-name-save" onPress={handleSaveName} style={st.smallGoldBtn}>
                    <Text style={st.smallBtnText}>Save</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  testID="social-name-edit-trigger"
                  onPress={() => {
                    sfx('click');
                    setNameInput(profile?.displayName ?? '');
                    setEditingName(true);
                  }}
                  style={st.profileIdentity}
                  activeOpacity={0.8}
                >
                  <FighterAvatar
                    character={(profile?.fighter ?? adventureSave?.selectedFighter ?? 'Orange Tabby') as CharacterName}
                    size={26}
                    framed
                    animate={false}
                  />
                  <Text style={st.profileName} numberOfLines={1}>
                    {profile?.displayName ?? 'Setting up profile…'}
                  </Text>
                  <Text style={st.editHint}>Edit</Text>
                </TouchableOpacity>
              )}

              {profile && (
                <TouchableOpacity
                  testID="social-invite-top"
                  onPress={handleInviteFriend}
                  style={st.codeChip}
                  activeOpacity={0.85}
                >
                  <Text style={st.codeChipLabel}>CODE {formatFriendCodeDisplay(profile.friendCode)}</Text>
                  <Icon name="lorc/star-swirl" size={12} color={INK} />
                </TouchableOpacity>
              )}
            </View>

            {statusBanner && (
              <View style={st.banner} testID="leaderboard-status-banner">
                <Text style={st.bannerText}>{statusBanner}</Text>
                <TouchableOpacity onPress={() => setStatusBanner(null)}>
                  <Icon name="lorc/cross-mark" size={13} color={INK} />
                </TouchableOpacity>
              </View>
            )}

            {/* Collapsible Friends Manager Drawer */}
            {friendsDrawerOpen && (
              <View style={st.friendsDrawer} testID="friends-manager-drawer">
                <View style={st.addFriendRow}>
                  <TextInput
                    testID="friend-code-input"
                    value={friendCodeInput}
                    onChangeText={setFriendCodeInput}
                    placeholder="Friend Code (e.g. FOX-942)"
                    autoCapitalize="characters"
                    maxLength={8}
                    style={[st.input, { flex: 1 }]}
                    onSubmitEditing={handleAddFriend}
                  />
                  <TouchableOpacity testID="friend-code-add" onPress={handleAddFriend} style={st.smallGoldBtn}>
                    <Text style={st.smallBtnText}>Add</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="friend-invite-share" onPress={handleInviteFriend} style={st.smallTealBtn}>
                    <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Invite</Text>
                  </TouchableOpacity>
                </View>

                {friends.length === 0 ? (
                  <Text style={st.friendsEmptyNote}>
                    No friends added yet—send your invite link so you and your friends/partner can race scores together!
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: 120 }} contentContainerStyle={{ gap: 6 }}>
                    {friends.map(f => (
                      <View key={f.playerId} style={st.friendRow}>
                        <FighterAvatar character={f.fighter as CharacterName} size={24} framed animate={false} />
                        <Text style={st.friendName} numberOfLines={1}>{safeDisplayNameForViewer(f.displayName)}</Text>
                        <Text style={st.friendCodeTag}>{formatFriendCodeDisplay(f.friendCode)}</Text>
                        <TouchableOpacity onPress={() => handleRemoveFriend(f)} style={st.removeBtn}>
                          <Text style={st.removeBtnText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                )}

                {blockedPlayers.length > 0 && (
                  <View style={st.blockedSection} testID="blocked-players-section">
                    <Text style={st.blockedHeading}>HIDDEN PLAYERS ({blockedPlayers.length})</Text>
                    {blockedPlayers.map(bp => (
                      <View key={bp.playerId} style={st.friendRow}>
                        <Text style={st.friendName} numberOfLines={1}>{bp.displayName}</Text>
                        <TouchableOpacity
                          testID={`unblock-player-${bp.playerId}`}
                          onPress={() => handleUnblockPlayer(bp)}
                          style={st.removeBtn}
                        >
                          <Text style={st.removeBtnText}>Restore</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Focused Level/Mode Banner (in-level view) OR Full Mode/Level Switcher (Main Menu view) */}
            {scopeLocked ? (
              <View style={st.lockedScopeBanner} testID="leaderboard-locked-scope-banner">
                <Icon name={lockedScopeMeta.bannerIcon} size={15} color={INK} noShadow />
                <Text style={st.lockedScopeText} numberOfLines={1}>
                  {lockedScopeMeta.bannerLabel}
                </Text>
                <View style={st.lockedScopeBadge}>
                  <Text style={st.lockedScopeBadgeText}>{lockedScopeMeta.bannerBadge}</Text>
                </View>
              </View>
            ) : (
              <>
                <View style={st.scopeRow}>
                  <TouchableOpacity
                    testID="scope-tab-adventure"
                    onPress={() => {
                      sfx('click');
                      setScope(adventureLeaderboardScope(activeAdventureLevelId));
                    }}
                    style={[st.scopeBtn, scopeMode === 'adventure' && st.scopeBtnOn]}
                  >
                    <Text style={[st.scopeText, scopeMode === 'adventure' && st.scopeTextOn]}>Adventure</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-daily-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitDailyLeaderboardScope(todayUtc));
                    }}
                    style={[st.scopeBtn, scopeMode === 'daily_summit' && st.scopeBtnOn]}
                  >
                    <Text style={[st.scopeText, scopeMode === 'daily_summit' && st.scopeTextOn]}>Daily Summit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitStandardLeaderboardScope());
                    }}
                    style={[st.scopeBtn, scopeMode === 'summit' && st.scopeBtnOn]}
                  >
                    <Text style={[st.scopeText, scopeMode === 'summit' && st.scopeTextOn]}>Starfall Summit</Text>
                  </TouchableOpacity>
                </View>

                {/* Quick Adventure Level Picker Strip (pins the active level first if beyond 1-5) */}
                {scopeMode === 'adventure' && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={st.levelStrip}
                    contentContainerStyle={st.levelStripContent}
                  >
                    {(() => {
                      const activeIdx = ALL_ADVENTURE_LEVELS.findIndex(l => l.id === activeAdventureLevelId);
                      const ordered =
                        activeIdx >= 5
                          ? [
                              ALL_ADVENTURE_LEVELS[activeIdx],
                              ...ALL_ADVENTURE_LEVELS.filter((_, i) => i !== activeIdx),
                            ]
                          : ALL_ADVENTURE_LEVELS;
                      return ordered.map(lvl => {
                        const selected = activeAdventureLevelId === lvl.id;
                        return (
                          <TouchableOpacity
                            key={lvl.id}
                            testID={`scope-level-${lvl.id}`}
                            onPress={() => {
                              sfx('click');
                              setScope(adventureLeaderboardScope(lvl.id));
                            }}
                            style={[st.levelChip, selected && st.levelChipOn]}
                          >
                            <Text style={[st.levelChipText, selected && st.levelChipTextOn]}>{lvl.id}</Text>
                          </TouchableOpacity>
                        );
                      });
                    })()}
                  </ScrollView>
                )}
              </>
            )}

            {/* Audience Tabs (Friends / Global) + 3 Metric Pills */}
            <View style={st.filterRow}>
              <View style={st.segmented}>
                {(['friends', 'global'] as const).map(tab => (
                  <TouchableOpacity
                    key={tab}
                    testID={`audience-tab-${tab}`}
                    onPress={() => {
                      sfx('click');
                      setView(tab);
                    }}
                    style={[st.segBtn, view === tab && st.segBtnOn]}
                  >
                    <Text style={[st.segText, view === tab && st.segTextOn]}>
                      {tab === 'friends' ? `Friends${friendCount > 0 ? ` (${friendCount})` : ''}` : 'Global'}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={st.metricRow}>
                {SOCIAL_METRICS.map(m => (
                  <TouchableOpacity
                    key={m}
                    testID={`metric-tab-${m}`}
                    onPress={() => {
                      sfx('click');
                      setMetric(m);
                    }}
                    style={[st.metricPill, metric === m && st.metricPillOn]}
                  >
                    <Text style={[st.metricText, metric === m && st.metricTextOn]}>
                      {SOCIAL_METRIC_LABELS[m].short}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Leaderboard Body */}
            <ScrollView style={{ flex: 1 }} contentContainerStyle={st.listContent}>
              {loading ? (
                <View style={st.centerState}>
                  <ActivityIndicator size="small" color={INK} />
                  <Text style={st.stateText}>Loading scores…</Text>
                </View>
              ) : errorText ? (
                <View style={st.centerState}>
                  <Text style={st.stateTitle}>Could not load leaderboard</Text>
                  <Text style={st.stateText}>{errorText}</Text>
                  <TouchableOpacity onPress={loadBoard} style={st.smallGoldBtn}>
                    <Text style={st.smallBtnText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : view === 'friends' && friendCount === 0 ? (
                <View style={st.emptyFriendsCard} testID="leaderboard-empty-friends">
                  <Icon name="lorc/two-shadows" size={34} color={COLORS.logicTeal} />
                  <Text style={st.emptyFriendsTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyFriendsTitle : 'Challenge your friends!'}
                  </Text>
                  <Text style={st.emptyFriendsBody}>
                    Send NShapes to your friends or partner to see how well they do—compare DPM, Fastest Wins, Biggest Hits, and watch each other's replays.
                  </Text>
                  <TouchableOpacity
                    testID="empty-friends-invite-btn"
                    onPress={handleInviteFriend}
                    style={st.inviteHeroBtn}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/star-swirl" size={16} color={INK} />
                    <Text style={st.inviteHeroText}>Send NShapes to Friends</Text>
                  </TouchableOpacity>
                  <View style={st.emptyCodeRow}>
                    <TextInput
                      value={friendCodeInput}
                      onChangeText={setFriendCodeInput}
                      placeholder="Have a friend's code? (FOX-942)"
                      autoCapitalize="characters"
                      maxLength={8}
                      style={[st.input, { flex: 1 }]}
                      onSubmitEditing={handleAddFriend}
                    />
                    <TouchableOpacity onPress={handleAddFriend} style={st.smallTealBtn}>
                      <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Add</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : visibleEntries.length === 0 ? (
                <View style={st.centerState} testID="leaderboard-empty">
                  <Icon name="lorc/trophy" size={30} color="#78716C" />
                  <Text style={st.stateTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyTitle : 'No scores posted yet'}
                  </Text>
                  <Text style={st.stateText}>
                    {scopeLocked ? lockedScopeMeta.emptySubtitle : 'Play a round and claim the #1 spot!'}
                  </Text>
                </View>
              ) : (
                visibleEntries.map(entry => {
                  const isTop3 = entry.rank <= 3;
                  const safeName = safeDisplayNameForViewer(entry.displayName);
                  return (
                    <View
                      key={`${entry.replayId}-${entry.rank}`}
                      testID={`leaderboard-row-${entry.rank}`}
                      style={[st.entryCard, entry.isSelf && st.entryCardSelf]}
                    >
                      <View style={st.entryTop}>
                        <View style={[st.rankBadge, isTop3 && st.rankBadgeTop]}>
                          <Text style={st.rankText}>#{entry.rank}</Text>
                        </View>
                        <FighterAvatar character={entry.fighter as CharacterName} size={34} framed animate={false} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <View style={st.entryNameRow}>
                            <Text style={st.entryName} numberOfLines={1}>
                              {safeName}
                              {entry.isSelf ? ' (You)' : ''}
                            </Text>
                            {entry.mode === 'adventure' && entry.stats.stars > 0 && (
                              <Text style={st.starsSmall}>
                                {'★'.repeat(Math.max(0, Math.min(3, Math.round(entry.stats.stars))))}
                              </Text>
                            )}
                          </View>
                          <Text style={st.entrySub} numberOfLines={1}>
                            {entry.fighter} · DPM {entry.stats.dpm.toLocaleString('en-US')} · Hit {entry.stats.biggestHit.toLocaleString('en-US')}
                            {entry.stats.victory ? ` · ${formatClearTime(entry.stats.clearMs)}` : ''}
                          </Text>
                        </View>
                        <View style={st.scoreBox}>
                          <Text style={st.scoreVal}>{formatMetricValue(entry)}</Text>
                          <Text style={st.scoreUnit}>{SOCIAL_METRIC_LABELS[metric].short}</Text>
                        </View>
                      </View>

                      {/* Player Build Strip (weapons tappable -> WeaponExplainer) */}
                      {entry.build.weapons.length > 0 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.buildStrip}>
                          {entry.build.weapons.map((bw, idx) => {
                            const weapon = getArmoryWeapon(bw.id);
                            if (!weapon) return null;
                            return (
                              <TouchableOpacity
                                key={`${bw.id}-${idx}`}
                                style={[st.weaponBadge, bw.evolutionId && st.weaponBadgeEvo]}
                                onPress={() => {
                                  sfx('click');
                                  setInspectedWeapon({ weapon, level: bw.level, evoId: bw.evolutionId });
                                }}
                                activeOpacity={0.8}
                              >
                                <WeaponAvatar weapon={weapon} size={18} />
                                <Text style={st.weaponBadgeText} numberOfLines={1}>
                                  {weapon.name}
                                  {bw.level > 1 ? ` L${bw.level}` : ''}
                                </Text>
                                {bw.evolutionId && <Icon name="delapouite/sparkles" size={11} color="#7C3AED" />}
                              </TouchableOpacity>
                            );
                          })}
                          {(entry.build.skillNodes?.length ?? 0) > 0 && (
                            <View style={st.skillCountPill}>
                              <Icon name="lorc/flat-star" size={11} color={INK} />
                              <Text style={st.skillCountText}>{entry.build.skillNodes.length} skills</Text>
                            </View>
                          )}
                        </ScrollView>
                      )}

                      {/* 1-Click Actions: Watch · Copy Build · Challenge */}
                      <View style={st.entryActions}>
                        {onWatchReplay && (
                          <TouchableOpacity
                            testID={`leaderboard-watch-${entry.rank}`}
                            disabled={!entry.hasRecording || loadingReplayId === entry.replayId}
                            onPress={() => handleWatchEntry(entry)}
                            style={[st.rowBtn, (!entry.hasRecording || loadingReplayId === entry.replayId) && { opacity: 0.45 }]}
                            activeOpacity={0.85}
                          >
                            <Icon name="delapouite/eye-target" size={13} color={INK} />
                            <Text style={st.rowBtnText}>
                              {loadingReplayId === entry.replayId ? 'Loading…' : 'Watch'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {entry.mode === 'adventure' && adventureSave && (
                          <TouchableOpacity
                            testID={`leaderboard-copy-${entry.rank}`}
                            onPress={() => handleCopyBuild(entry)}
                            style={st.rowBtn}
                            activeOpacity={0.85}
                          >
                            <Icon name="lorc/belt-buckles" size={13} color={INK} />
                            <Text style={st.rowBtnText}>Copy Build</Text>
                          </TouchableOpacity>
                        )}
                        {onChallengeEntry && !entry.isSelf && (
                          <TouchableOpacity
                            testID={`leaderboard-challenge-${entry.rank}`}
                            onPress={() => {
                              sfx('confirm');
                              onChallengeEntry(entry);
                            }}
                            style={[st.rowBtn, st.rowBtnGold]}
                            activeOpacity={0.85}
                          >
                            <Icon name="lorc/crossed-swords" size={13} color={INK} />
                            <Text style={st.rowBtnText}>Challenge</Text>
                          </TouchableOpacity>
                        )}
                        {!entry.isSelf && (
                          <TouchableOpacity
                            testID={`leaderboard-moderate-${entry.rank}`}
                            onPress={() => {
                              sfx('click');
                              setModerationTarget(entry);
                            }}
                            style={st.moderateBtn}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Hide or report ${safeName}`}
                          >
                            <Icon name="lorc/laser-warning" size={13} color="#78716C" noShadow />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Sticky Self-Rank Bar when ranked below visible slice */}
            {selfEntry && !entries.some(e => e.playerId === selfEntry.playerId) && (
              <View style={st.selfBar}>
                <Text style={st.selfBarText}>
                  Your Rank: #{selfEntry.rank} · {formatMetricValue(selfEntry)} {SOCIAL_METRIC_LABELS[metric].short}
                </Text>
              </View>
            )}
          </Animated.View>
        </Animated.View>
      </View>

      {/* Copy Build Feedback Modal (shows exact missing items/skills + unlock hints) */}
      {copyResultModal && (
        <MotionModal visible interactive transparent onRequestClose={() => setCopyResultModal(null)} testID="copy-build-result-modal">
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <Text style={st.subTitle}>{copyResultModal.summary}</Text>
              <ScrollView style={st.subScroll} contentContainerStyle={{ gap: 6 }} bounces={false}>
                {copyResultModal.missing.length > 0 ? (
                  <>
                    <Text style={st.subEyebrow}>
                      {copyResultModal.missing.length} NOT AVAILABLE YET:
                    </Text>
                    {copyResultModal.missing.map((m, idx) => (
                      <View key={`${m.kind}-${m.id}-${idx}`} style={st.missingRow}>
                        <Icon name="lorc/padlock" size={14} color={COLORS.impactRed} />
                        <View style={{ flex: 1 }}>
                          <Text style={st.missingLabel}>{m.label}</Text>
                          <Text style={st.missingReason}>{m.reason}</Text>
                        </View>
                      </View>
                    ))}
                  </>
                ) : (
                  <Text style={st.stateText}>
                    Fighter, weapons, evolutions, and skill tree nodes are equipped and ready to fight!
                  </Text>
                )}
              </ScrollView>
              <TouchableOpacity
                testID="copy-build-result-ok"
                style={st.inviteHeroBtn}
                onPress={() => setCopyResultModal(null)}
              >
                <Text style={st.inviteHeroText}>Got it!</Text>
              </TouchableOpacity>
            </View>
          </View>
        </MotionModal>
      )}

      {/* Hide / Report Player Confirmation Modal (Apple Guideline 1.2 UGC compliance) */}
      {moderationTarget && (
        <MotionModal
          visible
          interactive
          transparent
          onRequestClose={() => setModerationTarget(null)}
          testID="leaderboard-moderation-modal"
        >
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <Text style={st.subTitle}>
                Hide or Report {safeDisplayNameForViewer(moderationTarget.displayName)}?
              </Text>
              <Text style={st.stateText}>
                Hiding removes this player&apos;s entries from your leaderboards immediately. You can restore hidden players anytime in Friends.
              </Text>
              <View style={st.moderationActions}>
                <TouchableOpacity
                  testID="moderation-hide-btn"
                  style={st.inviteHeroBtn}
                  onPress={() => handleHidePlayer(moderationTarget)}
                  accessibilityRole="button"
                >
                  <Text style={st.inviteHeroText}>Hide Player</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="moderation-report-btn"
                  style={[st.inviteHeroBtn, st.reportDangerBtn]}
                  onPress={() => void handleReportAndHidePlayer(moderationTarget)}
                  accessibilityRole="button"
                >
                  <Text style={[st.inviteHeroText, { color: COLORS.canvasWhite }]}>
                    Report &amp; Hide
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="moderation-cancel-btn"
                  style={st.cancelModerationBtn}
                  onPress={() => setModerationTarget(null)}
                  accessibilityRole="button"
                >
                  <Text style={st.rowBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </MotionModal>
      )}

      {/* Single WeaponExplainer Modal for inspecting build weapons */}
      {inspectedWeapon && (
        <MotionModal visible interactive transparent onRequestClose={() => setInspectedWeapon(null)}>
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <ScrollView style={st.subScroll} bounces={false}>
                <WeaponExplainer
                  weapon={inspectedWeapon.weapon}
                  build={{ level: inspectedWeapon.level, tuning: {} }}
                  evolutionMode="preview"
                  equippedEvolutionId={inspectedWeapon.evoId ?? null}
                  evolutionUnlockContext={
                    scope.startsWith('summit:') || scope.startsWith('spire') ? 'summit' : 'adventure'
                  }
                  defaultOpen
                />
              </ScrollView>
              <TouchableOpacity style={st.inviteHeroBtn} onPress={() => setInspectedWeapon(null)}>
                <Text style={st.inviteHeroText}>Close</Text>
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
    paddingHorizontal: 10,
  },
  backdropScrim: {
    backgroundColor: 'rgba(18,18,18,0.74)',
  },
  sheet: {
    width: '100%',
    maxWidth: 480,
    height: '90%',
    maxHeight: 740,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 18,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: INK,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderColor: INK,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
    opacity: 0.72,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  headerPillActive: {
    backgroundColor: COLORS.logicTeal,
  },
  headerPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: COLORS.canvasWhite,
    borderBottomWidth: 1.5,
    borderColor: '#DDD6CA',
  },
  profileIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  profileName: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  editHint: {
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.logicTeal,
    textDecorationLine: 'underline',
  },
  nameEditRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  input: {
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
    fontSize: 12.5,
    fontWeight: '700',
    color: INK,
    minWidth: 110,
  },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  codeChipLabel: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#CCFBF1',
    borderBottomWidth: 1.5,
    borderColor: INK,
  },
  bannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  friendsDrawer: {
    padding: 10,
    gap: 8,
    backgroundColor: '#FFFDF5',
    borderBottomWidth: 2,
    borderColor: INK,
  },
  addFriendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  friendsEmptyNote: {
    fontSize: 11.5,
    color: '#57534E',
    lineHeight: 16,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6CFC5',
  },
  friendName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  friendCodeTag: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#57534E',
  },
  removeBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: COLORS.impactRed,
  },
  removeBtnText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.impactRed,
  },
  lockedScopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 10,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF9C3',
    borderWidth: 1.5,
    borderColor: INK,
  },
  lockedScopeText: {
    flex: 1,
    minWidth: 0,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  lockedScopeBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: INK,
  },
  lockedScopeBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: COLORS.actionYellow,
  },
  scopeRow: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
  scopeBtn: {
    flex: 1,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
  },
  scopeBtnOn: {
    backgroundColor: INK,
  },
  scopeText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  scopeTextOn: {
    color: COLORS.actionYellow,
  },
  levelStrip: {
    maxHeight: 36,
    marginTop: 6,
  },
  levelStripContent: {
    paddingHorizontal: 10,
    gap: 5,
    alignItems: 'center',
  },
  levelChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#B8B0A4',
    backgroundColor: COLORS.canvasWhite,
  },
  levelChipOn: {
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  levelChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#57534E',
  },
  levelChipTextOn: {
    color: INK,
    fontWeight: '900',
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
    backgroundColor: COLORS.canvasWhite,
  },
  segBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  segBtnOn: {
    backgroundColor: COLORS.logicTeal,
  },
  segText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  segTextOn: {
    color: COLORS.canvasWhite,
  },
  metricRow: {
    flexDirection: 'row',
    gap: 4,
  },
  metricPill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  metricPillOn: {
    backgroundColor: COLORS.actionYellow,
  },
  metricText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  metricTextOn: {
    color: INK,
  },
  listContent: {
    paddingHorizontal: 10,
    paddingBottom: 16,
    gap: 8,
  },
  centerState: {
    paddingVertical: 34,
    alignItems: 'center',
    gap: 8,
  },
  stateTitle: {
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
  },
  stateText: {
    fontSize: 12,
    color: '#57534E',
    textAlign: 'center',
  },
  emptyFriendsCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 16,
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  emptyFriendsTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: INK,
  },
  emptyFriendsBody: {
    fontSize: 12.5,
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 18,
  },
  inviteHeroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    alignSelf: 'stretch',
  },
  inviteHeroText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
  emptyCodeRow: {
    flexDirection: 'row',
    gap: 6,
    alignSelf: 'stretch',
    marginTop: 2,
  },
  smallGoldBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  smallTealBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.logicTeal,
  },
  smallBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  entryCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 9,
    gap: 7,
  },
  entryCardSelf: {
    backgroundColor: '#FFFBEB',
    borderColor: '#B45309',
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rankBadge: {
    minWidth: 30,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  rankBadgeTop: {
    backgroundColor: COLORS.actionYellow,
  },
  rankText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  entryNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  entryName: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  starsSmall: {
    fontSize: 11,
    color: '#D97706',
  },
  entrySub: {
    fontSize: 10.5,
    fontWeight: '700',
    color: '#57534E',
  },
  scoreBox: {
    alignItems: 'flex-end',
  },
  scoreVal: {
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  scoreUnit: {
    fontSize: 9,
    fontWeight: '900',
    color: '#78716C',
    textTransform: 'uppercase',
  },
  buildStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  weaponBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#C4BCB0',
    backgroundColor: COLORS.paperBeige,
  },
  weaponBadgeEvo: {
    borderColor: '#7C3AED',
    backgroundColor: '#F5F3FF',
  },
  weaponBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: INK,
    maxWidth: 92,
  },
  skillCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#D97706',
  },
  skillCountText: {
    fontSize: 10,
    fontWeight: '900',
    color: INK,
  },
  entryActions: {
    flexDirection: 'row',
    gap: 6,
  },
  rowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  rowBtnGold: {
    backgroundColor: COLORS.actionYellow,
  },
  rowBtnText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  moderateBtn: {
    width: 34,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    backgroundColor: COLORS.paperBeige,
  },
  blockedSection: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: '#E5DDD0',
    gap: 4,
  },
  blockedHeading: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#78716C',
  },
  moderationActions: {
    gap: 8,
    marginTop: 4,
  },
  reportDangerBtn: {
    backgroundColor: COLORS.impactRed,
    borderColor: INK,
  },
  cancelModerationBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    backgroundColor: COLORS.paperBeige,
  },
  selfBar: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#1C1917',
    borderTopWidth: 2,
    borderColor: INK,
    alignItems: 'center',
  },
  selfBarText: {
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  subOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18,18,18,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  subCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 16,
    borderWidth: 3,
    borderColor: INK,
    padding: 14,
    gap: 10,
    overflow: 'hidden',
  },
  subScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  subTitle: {
    fontSize: 15,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  subEyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    color: COLORS.impactRed,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  missingLabel: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  missingReason: {
    fontSize: 11,
    color: '#57534E',
  },
});

export default LeaderboardModal;
