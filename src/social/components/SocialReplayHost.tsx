/**
 * Reusable Social Replay Theater Host (`SocialReplayHost` + `useSocialReplayHost`).
 *
 * Centralizes unified `ReplayTheaterModal` state orchestration so top-level
 * hosts (`Game.tsx`, `LocalSocialOverlay.tsx`) never duplicate separate
 * spectator / highlight modal state machines.
 *
 * Mounts zero heavy modal trees when closed (`state === null`).
 */
import React, { useCallback, useMemo, useState } from 'react';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyReplayTheaterModal } from '@/utils/lazyRegistry';
import { fetchSocialReplay } from '../client';
import type { HighlightReelPlan } from '../highlightReel';
import type { SocialReplayResponse } from '../protocol';
import type { ReplayTheaterMode } from './ReplayTheaterModal';

export interface SocialReplayHostState {
  replay: SocialReplayResponse | null;
  plan: HighlightReelPlan | null;
  initialMode: ReplayTheaterMode;
  autoRecord: boolean;
}

export interface UseSocialReplayHostOptions {
  serverBaseUrl?: string | null;
  onError?: (message: string) => void;
}

export function useSocialReplayHost(options: UseSocialReplayHostOptions = {}) {
  const { serverBaseUrl, onError } = options;
  const [state, setState] = useState<SocialReplayHostState | null>(null);

  const openReplay = useCallback(
    (
      replay: SocialReplayResponse,
      opts?: { mode?: ReplayTheaterMode; autoRecord?: boolean },
    ) => {
      setState({
        replay,
        plan: null,
        initialMode: opts?.mode ?? 'full',
        autoRecord: Boolean(opts?.autoRecord),
      });
    },
    [],
  );

  const openReplayById = useCallback(
    async (
      replayId: string,
      opts?: { mode?: ReplayTheaterMode; autoRecord?: boolean },
    ): Promise<boolean> => {
      const res = await fetchSocialReplay(replayId, { serverBaseUrl });
      if (res.ok) {
        openReplay(res.data, opts);
        return true;
      }
      onError?.(res.error);
      return false;
    },
    [serverBaseUrl, openReplay, onError],
  );

  const openHighlightPlan = useCallback(
    (plan: HighlightReelPlan, opts?: { autoRecord?: boolean }) => {
      setState({
        replay: null,
        plan,
        initialMode: 'highlights',
        autoRecord: Boolean(opts?.autoRecord),
      });
    },
    [],
  );

  const close = useCallback(() => {
    setState(null);
  }, []);

  return useMemo(
    () => ({
      state,
      isOpen: state !== null,
      openReplay,
      openReplayById,
      openHighlightPlan,
      close,
    }),
    [state, openReplay, openReplayById, openHighlightPlan, close],
  );
}

export interface SocialReplayHostProps {
  state: SocialReplayHostState | null;
  serverBaseUrl?: string | null;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onToast?: (message: string) => void;
  onClose: () => void;
  testID?: string;
}

export const SocialReplayHost: React.FC<SocialReplayHostProps> = ({
  state,
  serverBaseUrl,
  onCopyBuild,
  onChallenge,
  onToast,
  onClose,
  testID,
}) => {
  if (!state) return null;
  return (
    <LazyModalBoundary>
      <LazyReplayTheaterModal
        visible
        replay={state.replay}
        plan={state.plan}
        initialMode={state.initialMode}
        autoRecord={state.autoRecord}
        serverBaseUrl={serverBaseUrl}
        onCopyBuild={onCopyBuild}
        onChallenge={onChallenge}
        onShareStatus={onToast}
        onVideoExported={out => onToast?.(out.message)}
        onClose={onClose}
        testID={testID}
      />
    </LazyModalBoundary>
  );
};

export default SocialReplayHost;
