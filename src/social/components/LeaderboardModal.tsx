/**
 * Global & Friends Leaderboards + Friends Manager Modal (`LeaderboardModal`).
 *
 * Tactile Tabletop Storybook overhaul:
 *  - Smart default tab: Friends when the player has friends, Global otherwise
 *  - Reactive global profile (`useSocialProfile`) + cache-invalidation refresh
 *  - Warm username onboarding prompt when still on an auto-generated name,
 *    plus 1-tap inline edit via shared `UsernameModal`
 *  - Frozen run appearance portraits (`resolveFrozenWardrobe`) so historical
 *    entries never leak the viewer's own local cosmetics
 *  - Distinct Gold/Silver/Bronze podium badges, collision-safe `#XXX` tags,
 *    dedicated `YOU` pill + inline quick-edit, tappable `WeaponExplainer` strip,
 *    unified Watch Replay trigger, and Apple Guideline 1.2 moderation controls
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
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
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
  subscribeSocialInvalidation,
} from '../client';
import { applyCopiedBuild, type CopyBuildResult } from '../copyBuild';
import {
  BlockedSocialPlayersStorage,
  buildLeaderboardReportUrl,
  type BlockedSocialPlayer,
} from '../moderation';
import { SocialProfileStorage, useSocialProfile } from '../profile';
import {
  EMPTY_FROZEN_WARDROBE,
  SOCIAL_METRICS,
  SOCIAL_METRIC_LABELS,
  adventureLeaderboardScope,
  formatClearTime,
  formatFriendCodeDisplay,
  resolveFrozenWardrobe,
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
import {
  findCollidingDisplayNames,
  formatDisambiguatedName,
  safeDisplayNameForViewer,
} from '../username';
import UsernameModal from './UsernameModal';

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

function resolveSmartInitialView(explicitView?: SocialAudience): SocialAudience {
  if (explicitView) return explicitView;
  try {
    return SocialProfileStorage.loadFriends().length > 0 ? 'friends' : 'global';
  } catch {
    return 'global';
  }
}

function podiumStyleForRank(rank: number) {
  if (rank === 1) return st.rankBadgeGold;
  if (rank === 2) return st.rankBadgeSilver;
  if (rank === 3) return st.rankBadgeBronze;
  return null;
}

const LeaderboardModal: React.FC<Props> = ({
  visible,
  initialScope,
  initialView,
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

  const liveProfile = useSocialProfile();
  const [bootProfile, setBootProfile] = useState<SocialProfileWithToken | null>(null);
  const profile = liveProfile ?? bootProfile;

  const [scope, setScope] = useState<string>(defaultScope);
  const [view, setView] = useState<SocialAudience>(() => resolveSmartInitialView(initialView));
  const [metric, setMetric] = useState<SocialMetric>(initialMetric);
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
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedSocialPlayer[]>(() =>
    BlockedSocialPlayersStorage.load(),
  );
  const [moderationTarget, setModerationTarget] = useState<SocialLeaderboardEntry | null>(null);
  const loadReqIdRef = useRef(0);
  const lastLoadedQueryKeyRef = useRef<string | null>(null);

  useEffect(() => BlockedSocialPlayersStorage.subscribe(setBlockedPlayers), []);

  const blockedIdSet = useMemo(() => new Set(blockedPlayers.map(p => p.playerId)), [blockedPlayers]);
  const visibleEntries = useMemo(
    () => entries.filter(e => e.isSelf || !blockedIdSet.has(e.playerId)),
    [entries, blockedIdSet],
  );
  const collidingNames = useMemo(() => findCollidingDisplayNames(visibleEntries), [visibleEntries]);

  useEffect(() => {
    if (!visible) return;
    if (initialScope) setScope(initialScope);
    setView(resolveSmartInitialView(initialView));
    setMetric(initialMetric);
  }, [visible, initialScope, initialView, initialMetric]);

  // Bootstrap zero-login profile + friend list when opened
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      const p = await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl });
      if (cancelled || !p) return;
      setBootProfile(p);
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
    const queryKey = `${scope}|${metric}|${view}`;
    if (lastLoadedQueryKeyRef.current !== queryKey) {
      lastLoadedQueryKeyRef.current = queryKey;
      setEntries([]);
      setSelfEntry(null);
    }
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

  // Auto-refresh mounted leaderboard whenever username/friends/runs invalidate caches
  useEffect(() => {
    if (!visible || typeof subscribeSocialInvalidation !== 'function') return;
    return subscribeSocialInvalidation(() => {
      void loadBoard();
    });
  }, [visible, loadBoard]);

  // Keep visible self row & sticky selfBar immediately synced with live profile displayName
  const resolvedVisibleEntries = useMemo(() => {
    if (!profile) return visibleEntries;
    return visibleEntries.map(entry =>
      entry.isSelf || entry.playerId === profile.playerId
        ? { ...entry, displayName: profile.displayName, isSelf: true }
        : entry,
    );
  }, [visibleEntries, profile]);

  const resolvedSelfEntry = useMemo(() => {
    if (!selfEntry) return null;
    if (!profile) return selfEntry;
    return { ...selfEntry, displayName: profile.displayName, isSelf: true };
  }, [selfEntry, profile]);

  const handleUsernameSaved = useCallback(
    (saved: SocialProfileWithToken, synced: boolean) => {
      setBootProfile(saved);
      setStatusBanner(
        synced
          ? `Username updated to ${saved.displayName} across all leaderboards!`
          : `Username set to ${saved.displayName} — will sync once back online.`,
      );
      void loadBoard();
    },
    [loadBoard],
  );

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
    setBootProfile(p);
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

  const selfFighter = (profile?.fighter ?? adventureSave?.selectedFighter ?? 'Orange Tabby') as CharacterName;
  const hasCustomName = Boolean(profile?.hasCustomName);
  const selfNameSafe = profile ? safeDisplayNameForViewer(profile.displayName) : 'Setting up profile…';

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={usernameModalOpen ? undefined : onClose}
      testID={testID}
    >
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
          {/* Tactile Gold Header */}
          <View style={st.header}>
            <View style={st.headerTrophyBadge}>
              <Icon name="lorc/trophy" size={18} color="#92400E" noShadow />
            </View>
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
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              style={[st.headerPill, friendsDrawerOpen && st.headerPillActive]}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Friends list (${friendCount})`}
            >
              <Icon name="lorc/two-shadows" size={14} color={friendsDrawerOpen ? COLORS.canvasWhite : INK} noShadow />
              <Text style={[st.headerPillText, friendsDrawerOpen && st.headerPillTextActive]}>
                Friends ({friendCount})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="leaderboard-close"
              onPress={() => {
                sfx('click');
                onClose();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              style={st.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close leaderboards"
            >
              <Icon name="lorc/cross-mark" size={15} color={INK} noShadow />
            </TouchableOpacity>
          </View>

          <Animated.View style={[{ flex: 1, minHeight: 0 }, contentStyle]}>
            {/* Slim Profile & Username Onboarding / Quick-Edit Bar */}
            {!hasCustomName ? (
              <View style={st.usernamePromptBar} testID="leaderboard-username-prompt">
                <TouchableOpacity
                  testID="social-name-edit-trigger"
                  onPress={() => {
                    sfx('click');
                    setUsernameModalOpen(true);
                  }}
                  style={st.promptIdentityBtn}
                  activeOpacity={0.85}
                  hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel="Set your custom leaderboard username"
                >
                  <FighterAvatar
                    character={selfFighter}
                    size={30}
                    framed
                    animate={false}
                    closeup="face"
                  />
                  <View style={st.promptTextCol}>
                    <Text style={st.promptHeadline} numberOfLines={1}>
                      Playing as {selfNameSafe}
                    </Text>
                    <Text style={st.promptSub} numberOfLines={1}>
                      Set a username for all your scores
                    </Text>
                  </View>
                  <View style={st.setNameChip}>
                    <Icon name="delapouite/scroll-quill" size={13} color={INK} noShadow />
                    <Text style={st.setNameChipText}>Set Name</Text>
                  </View>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={st.profileBar}>
                <TouchableOpacity
                  testID="social-name-edit-trigger"
                  onPress={() => {
                    sfx('click');
                    setUsernameModalOpen(true);
                  }}
                  style={st.profileIdentity}
                  activeOpacity={0.8}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit username ${selfNameSafe}`}
                >
                  <FighterAvatar
                    character={selfFighter}
                    size={30}
                    framed
                    animate={false}
                    closeup="face"
                  />
                  <Text style={st.profileName} numberOfLines={1}>
                    {selfNameSafe}
                  </Text>
                  <View style={st.editPill}>
                    <Icon name="delapouite/scroll-quill" size={12} color={COLORS.tealSurface} noShadow />
                    <Text style={st.editHint}>Edit</Text>
                  </View>
                </TouchableOpacity>

                {profile && (
                  <TouchableOpacity
                    testID="social-invite-top"
                    onPress={handleInviteFriend}
                    style={st.codeChip}
                    activeOpacity={0.85}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Share friend code ${formatFriendCodeDisplay(profile.friendCode)}`}
                  >
                    <Text style={st.codeChipLabel}>CODE {formatFriendCodeDisplay(profile.friendCode)}</Text>
                    <Icon name="lorc/star-swirl" size={12} color={INK} noShadow />
                  </TouchableOpacity>
                )}
              </View>
            )}

            {statusBanner && (
              <View style={st.banner} testID="leaderboard-status-banner">
                <Text style={st.bannerText}>{statusBanner}</Text>
                <TouchableOpacity
                  onPress={() => setStatusBanner(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss notice"
                >
                  <Icon name="lorc/cross-mark" size={14} color={INK} noShadow />
                </TouchableOpacity>
              </View>
            )}

            {/* Collapsible Friends Manager Drawer */}
            {friendsDrawerOpen && (
              <View style={st.friendsDrawer} testID="friends-manager-drawer">
                {profile && !hasCustomName && (
                  <View style={st.drawerCodeRow}>
                    <Text style={st.drawerCodeText}>
                      Your Friend Code: <Text style={st.drawerCodeMono}>{formatFriendCodeDisplay(profile.friendCode)}</Text>
                    </Text>
                    <TouchableOpacity
                      testID="social-invite-top"
                      onPress={handleInviteFriend}
                      style={st.codeChip}
                      activeOpacity={0.85}
                    >
                      <Icon name="lorc/star-swirl" size={12} color={INK} noShadow />
                      <Text style={st.codeChipLabel}>Share</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={st.addFriendRow}>
                  <TextInput
                    testID="friend-code-input"
                    value={friendCodeInput}
                    onChangeText={setFriendCodeInput}
                    placeholder="Friend Code (e.g. FOX-942)"
                    placeholderTextColor="#9A9186"
                    autoCapitalize="characters"
                    maxLength={8}
                    style={[st.input, { flex: 1 }]}
                    onSubmitEditing={handleAddFriend}
                  />
                  <TouchableOpacity
                    testID="friend-code-add"
                    onPress={handleAddFriend}
                    style={st.smallGoldBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                  >
                    <Text style={st.smallBtnText}>Add</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="friend-invite-share"
                    onPress={handleInviteFriend}
                    style={st.smallTealBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                  >
                    <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Invite</Text>
                  </TouchableOpacity>
                </View>

                {friends.length === 0 ? (
                  <Text style={st.friendsEmptyNote}>
                    No friends added yet — send your invite link so you and your friends can race scores together!
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: 132 }} contentContainerStyle={{ gap: 6 }}>
                    {friends.map(f => (
                      <View key={f.playerId} style={st.friendRow}>
                        <FighterAvatar
                          character={f.fighter as CharacterName}
                          size={28}
                          framed
                          animate={false}
                          closeup="face"
                          loadoutOverride={f.wardrobe ?? EMPTY_FROZEN_WARDROBE}
                        />
                        <Text style={st.friendName} numberOfLines={1}>
                          {safeDisplayNameForViewer(f.displayName)}
                        </Text>
                        <Text style={st.friendCodeTag}>{formatFriendCodeDisplay(f.friendCode)}</Text>
                        <TouchableOpacity
                          onPress={() => handleRemoveFriend(f)}
                          style={st.removeBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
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
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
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
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <Text style={[st.scopeText, scopeMode === 'adventure' && st.scopeTextOn]} numberOfLines={1}>
                      Adventure
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-daily-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitDailyLeaderboardScope(todayUtc));
                    }}
                    style={[st.scopeBtn, scopeMode === 'daily_summit' && st.scopeBtnOn]}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <Text style={[st.scopeText, scopeMode === 'daily_summit' && st.scopeTextOn]} numberOfLines={1}>
                      Daily Summit
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitStandardLeaderboardScope());
                    }}
                    style={[st.scopeBtn, scopeMode === 'summit' && st.scopeBtnOn]}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <Text style={[st.scopeText, scopeMode === 'summit' && st.scopeTextOn]} numberOfLines={1}>
                      Starfall Summit
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Quick Adventure Level Picker Strip (pins active level first if beyond 1-5) */}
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
                            hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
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

            {/* Audience Tabs (Friends / Global) + 3 Metric Pills — wraps cleanly on 320px */}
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
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: view === tab }}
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
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: metric === m }}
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
              {loading && resolvedVisibleEntries.length === 0 ? (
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
                  <Icon name="lorc/two-shadows" size={34} color={COLORS.tealSurface} noShadow />
                  <Text style={st.emptyFriendsTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyFriendsTitle : 'Challenge your friends!'}
                  </Text>
                  <Text style={st.emptyFriendsBody}>
                    Send TrioEvo to your friends or partner to compare DPM, Fastest Wins, Biggest Hits, and watch each other’s replays.
                  </Text>
                  <TouchableOpacity
                    testID="empty-friends-invite-btn"
                    onPress={handleInviteFriend}
                    style={st.inviteHeroBtn}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/star-swirl" size={16} color={INK} noShadow />
                    <Text style={st.inviteHeroText}>Send TrioEvo to Friends</Text>
                  </TouchableOpacity>
                  <View style={st.emptyCodeRow}>
                    <TextInput
                      value={friendCodeInput}
                      onChangeText={setFriendCodeInput}
                      placeholder="Have a friend's code? (FOX-942)"
                      placeholderTextColor="#9A9186"
                      autoCapitalize="characters"
                      maxLength={8}
                      style={[st.input, { flex: 1 }]}
                      onSubmitEditing={handleAddFriend}
                    />
                    <TouchableOpacity onPress={handleAddFriend} style={st.smallTealBtn}>
                      <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Add</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    testID="empty-friends-view-global"
                    onPress={() => {
                      sfx('click');
                      setView('global');
                    }}
                    style={st.browseGlobalBtn}
                    activeOpacity={0.85}
                  >
                    <Icon name="lorc/trophy" size={13} color={COLORS.tealSurface} noShadow />
                    <Text style={st.browseGlobalText}>Browse Global Leaderboard</Text>
                  </TouchableOpacity>
                </View>
              ) : resolvedVisibleEntries.length === 0 ? (
                <View style={st.centerState} testID="leaderboard-empty">
                  <Icon name="lorc/trophy" size={32} color="#78716C" noShadow />
                  <Text style={st.stateTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyTitle : 'No scores posted yet'}
                  </Text>
                  <Text style={st.stateText}>
                    {scopeLocked ? lockedScopeMeta.emptySubtitle : 'Play a round and claim the #1 spot!'}
                  </Text>
                </View>
              ) : (
                resolvedVisibleEntries.map(entry => {
                  const safeName = safeDisplayNameForViewer(entry.displayName);
                  const displayNameLabel = formatDisambiguatedName(
                    safeName,
                    entry.friendCode,
                    collidingNames.has(safeName.toLowerCase()),
                  );
                  const clampedStars =
                    entry.mode === 'adventure'
                      ? Math.max(0, Math.min(3, Math.round(entry.stats.stars || 0)))
                      : 0;
                  const frozenWardrobe = resolveFrozenWardrobe(entry.appearance);
                  const podiumStyle = podiumStyleForRank(entry.rank);
                  const weapons = entry.build?.weapons ?? [];
                  const skillCount = entry.build?.skillNodes?.length ?? 0;
                  const secondaryStat =
                    metric === 'fastest'
                      ? `${entry.stats.dpm.toLocaleString('en-US')} DPM`
                      : entry.stats.victory
                        ? formatClearTime(entry.stats.clearMs)
                        : `${entry.stats.biggestHit.toLocaleString('en-US')} hit`;
                  const entrySubText = `${entry.fighter} · ${secondaryStat}`;

                  return (
                    <View
                      key={`${entry.replayId}-${entry.rank}`}
                      testID={`leaderboard-row-${entry.rank}`}
                      style={[
                        st.entryCard,
                        entry.rank === 1 && st.entryCardFirst,
                        entry.isSelf && st.entryCardSelf,
                      ]}
                    >
                      <View style={st.entryTop}>
                        {/* Distinct Podium Rank Medallion */}
                        <View style={[st.rankBadge, podiumStyle]}>
                          {entry.rank === 1 && (
                            <Icon name="lorc/crown" size={11} color="#78350F" noShadow />
                          )}
                          <Text style={st.rankText}>#{entry.rank}</Text>
                        </View>

                        {/* Frozen Run Appearance Avatar (never leaks viewer cosmetics!) */}
                        <FighterAvatar
                          character={entry.fighter as CharacterName}
                          size={38}
                          framed
                          animate={false}
                          closeup="face"
                          loadoutOverride={frozenWardrobe}
                        />

                        {/* Player Username + Dedicated YOU Pill + Secondary Stats */}
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={st.entryNameRow}>
                            <Text style={st.entryName} numberOfLines={1}>
                              {displayNameLabel}
                            </Text>
                            {entry.isSelf && (
                              <View style={st.youPill} testID="leaderboard-self-badge">
                                <Text style={st.youPillText}>YOU</Text>
                              </View>
                            )}
                            {entry.isSelf && (
                              <TouchableOpacity
                                testID="leaderboard-self-edit-name"
                                onPress={() => {
                                  sfx('click');
                                  setUsernameModalOpen(true);
                                }}
                                hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                                style={st.inlineEditBtn}
                                accessibilityRole="button"
                                accessibilityLabel="Edit your username"
                              >
                                <Icon name="delapouite/scroll-quill" size={11} color={COLORS.tealSurface} noShadow />
                              </TouchableOpacity>
                            )}
                          </View>
                          <View style={st.entrySubRow}>
                            {clampedStars > 0 && (
                              <View style={st.starsRow} accessibilityLabel={`${clampedStars} stars`}>
                                {Array.from({ length: clampedStars }).map((_, starIdx) => (
                                  <Icon
                                    key={starIdx}
                                    name="lorc/flat-star"
                                    size={11}
                                    color="#D97706"
                                    noShadow
                                  />
                                ))}
                              </View>
                            )}
                            <Text style={st.entrySub} numberOfLines={1}>
                              {entrySubText}
                            </Text>
                          </View>
                        </View>

                        {/* Primary Metric Readout */}
                        <View style={st.scoreBox}>
                          <Text style={st.scoreVal}>{formatMetricValue(entry)}</Text>
                          <Text style={st.scoreUnit}>{SOCIAL_METRIC_LABELS[metric].short}</Text>
                        </View>
                      </View>

                      {/* Player Build Strip (weapons tappable -> single WeaponExplainer.tsx) */}
                      {weapons.length > 0 && (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.buildStrip}>
                          {weapons.map((bw, idx) => {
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
                                hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                                activeOpacity={0.8}
                                accessibilityRole="button"
                                accessibilityLabel={`Inspect ${weapon.name}`}
                              >
                                <WeaponAvatar weapon={weapon} size={18} />
                                <Text style={st.weaponBadgeText} numberOfLines={1}>
                                  {weapon.name}
                                  {bw.level > 1 ? ` L${bw.level}` : ''}
                                </Text>
                                {bw.evolutionId && (
                                  <Icon name="delapouite/sparkles" size={11} color="#7C3AED" noShadow />
                                )}
                              </TouchableOpacity>
                            );
                          })}
                          {skillCount > 0 && (
                            <View style={st.skillCountPill}>
                              <Icon name="lorc/flat-star" size={11} color={INK} noShadow />
                              <Text style={st.skillCountText}>{skillCount} skills</Text>
                            </View>
                          )}
                        </ScrollView>
                      )}

                      {/* Unified 1-Tap Actions: Watch Replay & Clip · Copy Build · Challenge · Moderate */}
                      <View style={st.entryActions}>
                        {onWatchReplay && (
                          <TouchableOpacity
                            testID={`leaderboard-watch-${entry.rank}`}
                            disabled={!entry.hasRecording || loadingReplayId === entry.replayId}
                            onPress={() => handleWatchEntry(entry)}
                            style={[
                              st.rowBtn,
                              entry.hasRecording && st.rowBtnTeal,
                              (!entry.hasRecording || loadingReplayId === entry.replayId) && st.rowBtnDisabled,
                            ]}
                            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Watch ${safeName}'s replay and highlight clip`}
                          >
                            <Icon
                              name="delapouite/eye-target"
                              size={14}
                              color={entry.hasRecording ? COLORS.canvasWhite : INK}
                              noShadow
                            />
                            <Text
                              style={[
                                st.rowBtnText,
                                entry.hasRecording && st.rowBtnTextLight,
                              ]}
                            >
                              {loadingReplayId === entry.replayId ? 'Loading…' : 'Watch'}
                            </Text>
                          </TouchableOpacity>
                        )}
                        {entry.mode === 'adventure' && adventureSave && (
                          <TouchableOpacity
                            testID={`leaderboard-copy-${entry.rank}`}
                            onPress={() => handleCopyBuild(entry)}
                            style={st.rowBtn}
                            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Copy ${safeName}'s build`}
                          >
                            <Icon name="lorc/belt-buckles" size={13} color={INK} noShadow />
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
                            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Challenge ${safeName}`}
                          >
                            <Icon name="lorc/crossed-swords" size={13} color={INK} noShadow />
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
                            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                            activeOpacity={0.85}
                            accessibilityRole="button"
                            accessibilityLabel={`Hide or report ${safeName}`}
                          >
                            <Icon name="lorc/laser-warning" size={14} color="#78716C" noShadow />
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Sticky Self-Rank Bar when ranked below visible slice */}
            {resolvedSelfEntry &&
              !resolvedVisibleEntries.some(e => e.playerId === resolvedSelfEntry.playerId) && (
                <View style={st.selfBar} testID="leaderboard-self-bar">
                  <FighterAvatar
                    character={resolvedSelfEntry.fighter as CharacterName}
                    size={28}
                    framed
                    animate={false}
                    closeup="face"
                    loadoutOverride={resolveFrozenWardrobe(resolvedSelfEntry.appearance)}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.selfBarName} numberOfLines={1}>
                      #{resolvedSelfEntry.rank} · {safeDisplayNameForViewer(resolvedSelfEntry.displayName)}
                    </Text>
                    <Text style={st.selfBarStat} numberOfLines={1}>
                      {formatMetricValue(resolvedSelfEntry)} {SOCIAL_METRIC_LABELS[metric].short}
                    </Text>
                  </View>
                  <TouchableOpacity
                    testID="leaderboard-self-edit-name"
                    onPress={() => {
                      sfx('click');
                      setUsernameModalOpen(true);
                    }}
                    style={st.selfBarEditBtn}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Edit your username"
                  >
                    <Icon name="delapouite/scroll-quill" size={13} color={INK} noShadow />
                    <Text style={st.selfBarEditText}>Edit Name</Text>
                  </TouchableOpacity>
                </View>
              )}
          </Animated.View>
        </Animated.View>
      </View>

      {/* Shared Global Username Onboarding & Edit Modal */}
      <UsernameModal
        visible={usernameModalOpen}
        fighter={selfFighter}
        serverBaseUrl={serverBaseUrl}
        onSaved={handleUsernameSaved}
        onClose={() => setUsernameModalOpen(false)}
        testID="leaderboard-username-modal"
      />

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
                        <Icon name="lorc/padlock" size={14} color={COLORS.redSurface} noShadow />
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
    maxWidth: 488,
    height: '90%',
    maxHeight: 760,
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
  headerTrophyBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.ivoryCard,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: INK,
    opacity: 0.78,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    color: INK,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  headerPillActive: {
    backgroundColor: COLORS.tealSurface,
  },
  headerPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  headerPillTextActive: {
    color: COLORS.canvasWhite,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  usernamePromptBar: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1.5,
    borderColor: '#E5C453',
  },
  promptIdentityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
  },
  promptTextCol: {
    flex: 1,
    minWidth: 0,
  },
  promptHeadline: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  promptSub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#78350F',
  },
  setNameChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  setNameChipText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  profileBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 1.5,
    borderColor: '#DDD6CA',
  },
  profileIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
    minHeight: 34,
  },
  profileName: {
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    backgroundColor: '#F0FDFA',
  },
  editHint: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.tealSurface,
  },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  codeChipLabel: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#CCFBF1',
    borderBottomWidth: 1.5,
    borderColor: INK,
  },
  bannerText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  friendsDrawer: {
    padding: 10,
    gap: 8,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: INK,
  },
  drawerCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drawerCodeText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
  },
  drawerCodeMono: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    color: INK,
  },
  addFriendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  input: {
    minHeight: 38,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: INK,
    minWidth: 110,
  },
  friendsEmptyNote: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    color: '#57534E',
    lineHeight: 17,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#D6CFC5',
  },
  friendName: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: INK,
  },
  friendCodeTag: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  removeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.redSurface,
  },
  removeBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.redSurface,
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
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  lockedScopeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: INK,
  },
  lockedScopeBadgeText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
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
    minHeight: 34,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBtnOn: {
    backgroundColor: INK,
  },
  scopeText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  scopeTextOn: {
    color: COLORS.actionYellow,
  },
  levelStrip: {
    maxHeight: 38,
    marginTop: 6,
  },
  levelStripContent: {
    paddingHorizontal: 10,
    gap: 5,
    alignItems: 'center',
  },
  levelChip: {
    minHeight: 30,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#B8B0A4',
    backgroundColor: COLORS.canvasWhite,
    justifyContent: 'center',
  },
  levelChipOn: {
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  levelChipText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  levelChipTextOn: {
    color: INK,
    fontWeight: '900',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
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
    minHeight: 32,
    paddingHorizontal: 10,
    paddingVertical: 5,
    justifyContent: 'center',
  },
  segBtnOn: {
    backgroundColor: COLORS.tealSurface,
  },
  segText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  segTextOn: {
    color: COLORS.canvasWhite,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  metricPill: {
    minHeight: 32,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    justifyContent: 'center',
  },
  metricPillOn: {
    backgroundColor: COLORS.actionYellow,
  },
  metricText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  stateText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyFriendsCard: {
    backgroundColor: COLORS.ivoryCard,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  emptyFriendsBody: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 19,
  },
  inviteHeroBtn: {
    minHeight: 44,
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
    fontFamily: BODY_FONT,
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
  browseGlobalBtn: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.tealSurface,
    backgroundColor: '#F0FDFA',
  },
  browseGlobalText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.tealSurface,
  },
  smallGoldBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallTealBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.tealSurface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  entryCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 13,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 9,
    gap: 8,
  },
  entryCardFirst: {
    backgroundColor: '#FFFDF5',
    borderColor: INK,
  },
  entryCardSelf: {
    backgroundColor: '#F0FDFA',
    borderColor: COLORS.tealSurface,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rankBadge: {
    minWidth: 30,
    minHeight: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 1,
  },
  rankBadgeGold: {
    backgroundColor: COLORS.actionYellow,
  },
  rankBadgeSilver: {
    backgroundColor: '#E2E8F0',
  },
  rankBadgeBronze: {
    backgroundColor: '#FDBA74',
  },
  rankText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  entryNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  entryName: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  youPill: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: COLORS.tealSurface,
    borderWidth: 1.25,
    borderColor: INK,
    flexShrink: 0,
  },
  youPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.3,
  },
  inlineEditBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.25,
    borderColor: COLORS.tealSurface,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  entrySubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    flexShrink: 0,
  },
  entrySub: {
    flex: 1,
    minWidth: 0,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  scoreBox: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  scoreVal: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  scoreUnit: {
    fontFamily: BODY_FONT,
    fontSize: 11,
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
    minHeight: 28,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1.25,
    borderColor: '#C4BCB0',
    backgroundColor: COLORS.paperBeige,
  },
  weaponBadgeEvo: {
    borderColor: '#7C3AED',
    backgroundColor: '#F5F3FF',
  },
  weaponBadgeText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    maxWidth: 108,
  },
  skillCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 28,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.25,
    borderColor: '#D97706',
  },
  skillCountText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  entryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  rowBtn: {
    flex: 1,
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  rowBtnTeal: {
    backgroundColor: COLORS.tealSurface,
  },
  rowBtnGold: {
    backgroundColor: COLORS.actionYellow,
  },
  rowBtnDisabled: {
    opacity: 0.45,
  },
  rowBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  rowBtnTextLight: {
    color: COLORS.canvasWhite,
  },
  moderateBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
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
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#78716C',
  },
  moderationActions: {
    gap: 8,
    marginTop: 4,
  },
  reportDangerBtn: {
    backgroundColor: COLORS.redSurface,
    borderColor: INK,
  },
  cancelModerationBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    backgroundColor: COLORS.paperBeige,
  },
  selfBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.walnutFrame,
    borderTopWidth: 2,
    borderColor: INK,
  },
  selfBarName: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  selfBarStat: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: COLORS.actionYellow,
    fontVariant: ['tabular-nums'],
  },
  selfBarEditBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  selfBarEditText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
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
    backgroundColor: COLORS.ivoryCard,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  subEyebrow: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: COLORS.redSurface,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
  },
  missingLabel: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  missingReason: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    color: '#57534E',
  },
});

export default LeaderboardModal;
