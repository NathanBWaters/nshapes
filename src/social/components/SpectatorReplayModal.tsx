/**
 * Thin wrapper over unified `ReplayTheaterModal` opening directly in Full Fight mode.
 */
import React, { useState } from 'react';
import type { View } from 'react-native';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyReplayTheaterModal } from '@/utils/lazyRegistry';
import type { SocialReplayResponse } from '../protocol';
import type { ReplayPlaybackSpeed } from './ReplayTheaterModal';

export type SpectatorSpeed = ReplayPlaybackSpeed;

export interface SpectatorReplayModalProps {
  visible: boolean;
  replay: SocialReplayResponse | null;
  onClose: () => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onSaveVideo?: (params: { replay: SocialReplayResponse; stageRef: React.RefObject<View | null>; jumpToPeak: () => void }) => void;
  savingVideo?: boolean;
  videoProgress?: number;
  serverBaseUrl?: string | null;
  onShareStatus?: (message: string) => void;
  testID?: string;
}

const SpectatorReplayModal: React.FC<SpectatorReplayModalProps> = ({ visible, savingVideo = false, videoProgress = 0, testID = 'spectator-replay-modal', ...rest }) => {
  const [hasOpened, setHasOpened] = useState(visible);
  if (visible && !hasOpened) setHasOpened(true);
  if (!hasOpened) return null;
  return (
    <LazyModalBoundary>
      <LazyReplayTheaterModal visible={visible} initialMode="full" savingVideo={savingVideo} videoProgress={videoProgress} closeTestID="spectator-close" testID={testID} {...rest} />
    </LazyModalBoundary>
  );
};

export default SpectatorReplayModal;
