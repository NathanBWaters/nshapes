/**
 * Fallback Social overlay (`LeaderboardModal` + `SocialReplayHost`) for standalone dev mounts.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AdventureSave } from '@/adventure/types';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyLeaderboardModal } from '@/utils/lazyRegistry';
import { fetchSocialReplay } from '../client';
import type { SocialAudience, SocialLeaderboardEntry, SocialMetric, SocialReplayResponse } from '../protocol';
import { SocialReplayHost, type SocialReplayHostState } from './SocialReplayHost';

export interface OpenLeaderboardOptions { lockScope?: boolean; }
export interface LocalSocialOverlayRequest { scope: string; view?: SocialAudience; metric: SocialMetric; lockScope: boolean; }

export function useLocalSocialFallback({
  defaultScope, externalOpenLeaderboard, externalWatchReplayId, serverBaseUrl,
}: {
  defaultScope: () => string;
  externalOpenLeaderboard?: (scope?: string, view?: SocialAudience, metric?: SocialMetric, openOptions?: OpenLeaderboardOptions) => void;
  externalWatchReplayId?: (replayId: string) => void;
  serverBaseUrl?: string | null;
}) {
  const [modalRequest, setModalRequest] = useState<LocalSocialOverlayRequest | null>(null);
  const [spectatorReplay, setSpectatorReplay] = useState<SocialReplayResponse | null>(null);

  const openLeaderboard = useCallback(
    (scope?: string, view?: SocialAudience, metric: SocialMetric = 'dpm', openOptions?: OpenLeaderboardOptions) => {
      if (externalOpenLeaderboard) { externalOpenLeaderboard(scope, view, metric, openOptions); return; }
      setModalRequest({ scope: scope ?? defaultScope(), view, metric, lockScope: Boolean(openOptions?.lockScope) });
    },
    [externalOpenLeaderboard, defaultScope],
  );

  const watchReplayId = useCallback((replayId: string) => {
    if (externalWatchReplayId) { externalWatchReplayId(replayId); return; }
    void fetchSocialReplay(replayId, { serverBaseUrl }).then(res => { if (res.ok) setSpectatorReplay(res.data); });
  }, [externalWatchReplayId, serverBaseUrl]);

  const closeLeaderboard = useCallback(() => setModalRequest(null), []);
  const closeReplay = useCallback(() => setSpectatorReplay(null), []);
  const openReplay = useCallback((replay: SocialReplayResponse) => { setModalRequest(null); setSpectatorReplay(replay); }, []);

  return { openLeaderboard, watchReplayId, modalRequest, spectatorReplay, closeLeaderboard, closeReplay, openReplay };
}

export const LocalSocialOverlay: React.FC<{
  modalRequest: LocalSocialOverlayRequest | null;
  spectatorReplay: SocialReplayResponse | null;
  adventureSave?: AdventureSave | null;
  serverBaseUrl?: string | null;
  onWatchReplay: (replay: SocialReplayResponse) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onCloseLeaderboard: () => void;
  onCloseReplay: () => void;
}> = ({ modalRequest, spectatorReplay, adventureSave, serverBaseUrl, onWatchReplay, onChallengeEntry, onCloseLeaderboard, onCloseReplay }) => {
  const [hasOpenedLeaderboard, setHasOpenedLeaderboard] = useState(Boolean(modalRequest));
  const lastRequestRef = useRef<LocalSocialOverlayRequest | null>(modalRequest);
  if (modalRequest) lastRequestRef.current = modalRequest;

  useEffect(() => {
    if (modalRequest && !hasOpenedLeaderboard) setHasOpenedLeaderboard(true);
  }, [modalRequest, hasOpenedLeaderboard]);

  const replayHostState = useMemo<SocialReplayHostState | null>(
    () => (spectatorReplay ? { replay: spectatorReplay, plan: null, initialMode: 'full', autoRecord: false } : null),
    [spectatorReplay],
  );
  const activeRequest = modalRequest ?? lastRequestRef.current;

  return (
    <>
      {(hasOpenedLeaderboard || Boolean(modalRequest)) && activeRequest && (
        <LazyModalBoundary>
          <LazyLeaderboardModal
            visible={Boolean(modalRequest)}
            initialScope={activeRequest.scope}
            initialView={activeRequest.view}
            initialMetric={activeRequest.metric}
            scopeLocked={activeRequest.lockScope}
            adventureSave={adventureSave}
            serverBaseUrl={serverBaseUrl}
            onWatchReplay={onWatchReplay}
            onChallengeEntry={onChallengeEntry}
            onClose={onCloseLeaderboard}
          />
        </LazyModalBoundary>
      )}
      <SocialReplayHost state={replayHostState} serverBaseUrl={serverBaseUrl} onClose={onCloseReplay} />
    </>
  );
};
