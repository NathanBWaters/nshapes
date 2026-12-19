/**
 * Reusable Social Replay Theater Host (`SocialReplayHost` + `useSocialReplayHost`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

export interface UseSocialReplayHostOptions { serverBaseUrl?: string | null; onError?: (message: string) => void; }

export function useSocialReplayHost({ serverBaseUrl, onError }: UseSocialReplayHostOptions = {}) {
  const [state, setState] = useState<SocialReplayHostState | null>(null);
  const openReplay = useCallback((replay: SocialReplayResponse, opts?: { mode?: ReplayTheaterMode; autoRecord?: boolean }) => {
    setState({ replay, plan: null, initialMode: opts?.mode ?? 'full', autoRecord: Boolean(opts?.autoRecord) });
  }, []);
  const openReplayById = useCallback(async (replayId: string, opts?: { mode?: ReplayTheaterMode; autoRecord?: boolean }): Promise<boolean> => {
    const res = await fetchSocialReplay(replayId, { serverBaseUrl });
    if (res.ok) { openReplay(res.data, opts); return true; }
    onError?.(res.error);
    return false;
  }, [serverBaseUrl, openReplay, onError]);
  const openHighlightPlan = useCallback((plan: HighlightReelPlan, opts?: { autoRecord?: boolean }) => {
    setState({ replay: null, plan, initialMode: 'highlights', autoRecord: Boolean(opts?.autoRecord) });
  }, []);
  const close = useCallback(() => setState(null), []);
  return useMemo(() => ({ state, isOpen: state !== null, openReplay, openReplayById, openHighlightPlan, close }), [state, openReplay, openReplayById, openHighlightPlan, close]);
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

export const SocialReplayHost: React.FC<SocialReplayHostProps> = ({ state, serverBaseUrl, onCopyBuild, onChallenge, onToast, onClose, testID }) => {
  const [hasOpened, setHasOpened] = useState(Boolean(state));
  const lastStateRef = useRef<SocialReplayHostState | null>(state);
  if (state) lastStateRef.current = state;

  useEffect(() => {
    if (state && !hasOpened) setHasOpened(true);
  }, [state, hasOpened]);

  const active = state ?? lastStateRef.current;
  if ((!hasOpened && !state) || !active) return null;
  return (
    <LazyModalBoundary>
      <LazyReplayTheaterModal
        visible={Boolean(state)}
        replay={active.replay}
        plan={active.plan}
        initialMode={active.initialMode}
        autoRecord={active.autoRecord}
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
