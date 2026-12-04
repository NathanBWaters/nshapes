/**
 * Lightweight fallback Social overlay (`LeaderboardModal` + `SpectatorReplayModal`)
 * for standalone mounts of `AdventureMode` or `SpireMode` (e.g., `/dev/adventure`,
 * `/dev/spire`, `/dev/summit`) that are not wrapped by `Game.tsx`.
 *
 * Mounts zero heavy modals until the user actually taps a Leaderboard or Watch button.
 */
import React, { useCallback, useState } from 'react';
import type { AdventureSave } from '@/adventure/types';
import { fetchSocialReplay } from '../client';
import type {
  SocialAudience,
  SocialLeaderboardEntry,
  SocialMetric,
  SocialReplayResponse,
} from '../protocol';
import LeaderboardModal from './LeaderboardModal';
import SpectatorReplayModal from './SpectatorReplayModal';
import HighlightReelModal from './HighlightReelModal';
import { buildHighlightReelFromSocialReplay, type HighlightReelPlan } from '../highlightReel';
import { isOnDeviceVideoCaptureSupported } from '../videoCapture';

export interface OpenLeaderboardOptions {
  /** Lock modal strictly to the requested level/mode scope (hides multi-mode & level switcher). */
  lockScope?: boolean;
}

export interface LocalSocialOverlayRequest {
  scope: string;
  view: SocialAudience;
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
      view: SocialAudience = 'friends',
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
  const [highlightReelPlan, setHighlightReelPlan] = useState<HighlightReelPlan | null>(null);
  const [highlightReelAutoRecord, setHighlightReelAutoRecord] = useState(false);

  if (!modalRequest && !spectatorReplay && !highlightReelPlan) return null;
  return (
    <>
      {modalRequest && (
        <LeaderboardModal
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
      )}
      {spectatorReplay && (
        <SpectatorReplayModal
          visible
          replay={spectatorReplay}
          onSaveVideo={({ replay }) => {
            onCloseReplay();
            setHighlightReelAutoRecord(isOnDeviceVideoCaptureSupported());
            setHighlightReelPlan(buildHighlightReelFromSocialReplay(replay));
          }}
          onClose={onCloseReplay}
        />
      )}
      {highlightReelPlan && (
        <HighlightReelModal
          visible
          plan={highlightReelPlan}
          autoRecord={highlightReelAutoRecord}
          onClose={() => setHighlightReelPlan(null)}
        />
      )}
    </>
  );
};
