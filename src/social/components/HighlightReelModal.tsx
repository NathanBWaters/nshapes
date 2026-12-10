/**
 * Backward-compatible thin wrapper over the unified `ReplayTheaterModal`
 * opening directly in `initialMode="highlights"` (9:16 Highlight Video tab).
 *
 * All real-React Act 1 / Act 2 highlight playback, live combat audio,
 * `buildPreviewRunState`, `captureDomVideo` / `getVideoCaptureCapability`, and
 * sharing live in `ReplayTheaterModal.tsx`.
 */
import React, { useState } from 'react';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyReplayTheaterModal } from '@/utils/lazyRegistry';
import type { HighlightReelPlan } from '../highlightReel';
import type { HighlightVideoResult } from '../videoCapture';
import type { HighlightReelAct } from './ReplayTheaterModal';

export type { HighlightReelAct };

export interface HighlightReelModalProps {
  visible: boolean;
  plan: HighlightReelPlan | null;
  /** Automatically begin recording the live React stage to MP4/WebM on open. */
  autoRecord?: boolean;
  onClose: () => void;
  onVideoExported?: (result: HighlightVideoResult) => void;
  serverBaseUrl?: string | null;
  testID?: string;
}

const HighlightReelModal: React.FC<HighlightReelModalProps> = ({
  visible,
  plan,
  autoRecord = false,
  onClose,
  onVideoExported,
  serverBaseUrl,
  testID = 'highlight-reel-modal',
}) => {
  const [hasOpened, setHasOpened] = useState(visible);
  if (visible && !hasOpened) setHasOpened(true);
  if (!hasOpened) return null;
  return (
    <LazyModalBoundary>
      <LazyReplayTheaterModal
        visible={visible}
        plan={plan}
        initialMode="highlights"
        autoRecord={autoRecord}
        onClose={onClose}
        onVideoExported={onVideoExported}
        serverBaseUrl={serverBaseUrl}
        closeTestID="highlight-reel-close"
        testID={testID}
      />
    </LazyModalBoundary>
  );
};

export default HighlightReelModal;
