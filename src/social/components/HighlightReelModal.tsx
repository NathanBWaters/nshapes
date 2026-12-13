/**
 * Thin wrapper over unified `ReplayTheaterModal` opening directly in Highlights mode.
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
  autoRecord?: boolean;
  onClose: () => void;
  onVideoExported?: (result: HighlightVideoResult) => void;
  serverBaseUrl?: string | null;
  testID?: string;
}

const HighlightReelModal: React.FC<HighlightReelModalProps> = ({ visible, autoRecord = false, testID = 'highlight-reel-modal', ...rest }) => {
  const [hasOpened, setHasOpened] = useState(visible);
  if (visible && !hasOpened) setHasOpened(true);
  if (!hasOpened) return null;
  return (
    <LazyModalBoundary>
      <LazyReplayTheaterModal visible={visible} initialMode="highlights" autoRecord={autoRecord} closeTestID="highlight-reel-close" testID={testID} {...rest} />
    </LazyModalBoundary>
  );
};

export default HighlightReelModal;
