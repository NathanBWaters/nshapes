/**
 * Lightweight fallback Social overlay (`LeaderboardModal` + `SocialReplayHost`)
 * for standalone mounts of `AdventureMode` or `SpireMode` (e.g., `/dev/adventure`,
 * `/dev/spire`, `/dev/summit`) that are not wrapped by `Game.tsx`.
 *
 * Mounts zero heavy modals until the user actually taps a Leaderboard or Watch button.
 */
import React, { useCallback, useMemo, useState } from 'react';
import type { AdventureSave } from '@/adventure/types';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyLeaderboardModal } from '@/utils/lazyRegistry';
import { fetchSocialReplay } from '../client';
import type {
  SocialAudience,
  SocialLeaderboardEntry,
  SocialMetric,
  SocialReplayResponse,
} from '../protocol';
import { SocialReplayHost, type SocialReplayHostState } from './SocialReplayHost';

export interface OpenLeaderboardOptions {
  /** Lock modal strictly to the requested level/mode scope (hides multi-mode & level switcher). */
  lockScope?: boolean;
}

export interface LocalSocialOverlayRequest {
  scope: string;
  view?: SocialAudience;
  metric: SocialMetric;
  lockScope: boolean;
}

export function useLocalSocialFallback(options: {
  defaultScope: () => string;
  externalOpenLeaderboard?: (
    scope?: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    openOptions?: OpenLeaderboardOptions,
  ) => void;
  externalWatchReplayId?: (replayId: string) => void;
  serverBaseUrl?: string | null;
}) {
  const { defaultScope, externalOpenLeaderboard, externalWatchReplayId, serverBaseUrl } = options;
  const [modalRequest, setModalRequest] = useState<LocalSocialOverlayRequest | null>(null);
  const [spectatorReplay, setSpectatorReplay] = useState<SocialReplayResponse | null>(null);

  const openLeaderboard = useCallback(
    (
      scope?: string,
      view?: SocialAudience,
      metric: SocialMetric = 'dpm',
      openOptions?: OpenLeaderboardOptions,
    ) => {
      if (externalOpenLeaderboard) {
        externalOpenLeaderboard(scope, view, metric, openOptions);
        return;
      }
      setModalRequest({
        scope: scope ?? defaultScope(),
        view,
        metric,
        lockScope: Boolean(openOptions?.lockScope),
      });
    },
    [externalOpenLeaderboard, defaultScope],
  );

  const watchReplayId = useCallback(
    (replayId: string) => {
      if (externalWatchReplayId) {
        externalWatchReplayId(replayId);
        return;
      }
      void fetchSocialReplay(replayId, { serverBaseUrl }).then(res => {
        if (res.ok) setSpectatorReplay(res.data);
      });
    },
    [externalWatchReplayId, serverBaseUrl],
  );

  const closeLeaderboard = useCallback(() => setModalRequest(null), []);
  const closeReplay = useCallback(() => setSpectatorReplay(null), []);
  const openReplay = useCallback((replay: SocialReplayResponse) => {
    setModalRequest(null);
    setSpectatorReplay(replay);
  }, []);

  return {
    openLeaderboard,
    watchReplayId,
    modalRequest,
    spectatorReplay,
    closeLeaderboard,
    closeReplay,
    openReplay,
  };
}

interface OverlayProps {
  modalRequest: LocalSocialOverlayRequest | null;
  spectatorReplay: SocialReplayResponse | null;
  adventureSave?: AdventureSave | null;
  serverBaseUrl?: string | null;
  onWatchReplay: (replay: SocialReplayResponse) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onCloseLeaderboard: () => void;
  onCloseReplay: () => void;
}

export const LocalSocialOverlay: React.FC<OverlayProps> = ({
  modalRequest,
  spectatorReplay,
  adventureSave,
  serverBaseUrl,
  onWatchReplay,
  onChallengeEntry,
  onCloseLeaderboard,
  onCloseReplay,
}) => {
  const replayHostState = useMemo<SocialReplayHostState | null>(
    () =>
      spectatorReplay
        ? {
            replay: spectatorReplay,
            plan: null,
            initialMode: 'full',
            autoRecord: false,
          }
        : null,
    [spectatorReplay],
  );

  if (!modalRequest && !replayHostState) return null;
  return (
    <>
      {modalRequest && (
        <LazyModalBoundary>
          <LazyLeaderboardModal
            visible
            initialScope={modalRequest.scope}
            initialView={modalRequest.view}
            initialMetric={modalRequest.metric}
            scopeLocked={modalRequest.lockScope}
            adventureSave={adventureSave}
            serverBaseUrl={serverBaseUrl}
            onWatchReplay={onWatchReplay}
            onChallengeEntry={onChallengeEntry}
            onClose={onCloseLeaderboard}
          />
        </LazyModalBoundary>
      )}
      <SocialReplayHost
        state={replayHostState}
        serverBaseUrl={serverBaseUrl}
        onClose={onCloseReplay}
      />
    </>
  );
};
