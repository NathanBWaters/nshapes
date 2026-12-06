/**
 * Backward-compatible thin wrapper over the unified `ReplayTheaterModal`
 * opening directly in `initialMode="full"` (Full Fight tab).
 *
 * All replay reconstruction, live combat audio, frozen cosmetics, scrubbable
 * highlight markers, 9:16 Highlight Video tab, and sharing live in
 * `ReplayTheaterModal.tsx`.
 */
import React from 'react';
import type { View } from 'react-native';
import type { SocialReplayResponse } from '../protocol';
import ReplayTheaterModal, { type ReplayPlaybackSpeed } from './ReplayTheaterModal';

export type SpectatorSpeed = ReplayPlaybackSpeed;

export interface SpectatorReplayModalProps {
  visible: boolean;
  replay: SocialReplayResponse | null;
  onClose: () => void;
  onCopyBuild?: (replay: SocialReplayResponse) => void;
  onChallenge?: (replay: SocialReplayResponse) => void;
  onSaveVideo?: (params: {
    replay: SocialReplayResponse;
    stageRef: React.RefObject<View | null>;
    jumpToPeak: () => void;
  }) => void;
  savingVideo?: boolean;
  videoProgress?: number;
  serverBaseUrl?: string | null;
  onShareStatus?: (message: string) => void;
  testID?: string;
}

const SpectatorReplayModal: React.FC<SpectatorReplayModalProps> = ({
  visible,
  replay,
  onClose,
  onCopyBuild,
  onChallenge,
  onSaveVideo,
  savingVideo = false,
  videoProgress = 0,
  serverBaseUrl,
  onShareStatus,
  testID = 'spectator-replay-modal',
}) => (
  <ReplayTheaterModal
    visible={visible}
    replay={replay}
    initialMode="full"
    onClose={onClose}
    onCopyBuild={onCopyBuild}
    onChallenge={onChallenge}
    onSaveVideo={onSaveVideo}
    savingVideo={savingVideo}
    videoProgress={videoProgress}
    serverBaseUrl={serverBaseUrl}
    onShareStatus={onShareStatus}
    closeTestID="spectator-close"
    testID={testID}
  />
);

export default SpectatorReplayModal;
