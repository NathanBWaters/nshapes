import React from 'react';
import { Composition } from 'remotion';
import {
  DIRECTOR_LOCAL_DEFAULT_FPS,
  DIRECTOR_VIDEO_HEIGHT,
  DIRECTOR_VIDEO_WIDTH,
} from '@/director/protocol';
import type { DirectorRenderProps } from '@/director/storyboardSchema';
import { computeSceneSchedule, DirectorCut } from './DirectorCut';
import { DEFAULT_DIRECTOR_PROPS } from './sampleProps';

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="DirectorCut"
      component={DirectorCut as unknown as React.FC<Record<string, unknown>>}
      width={DIRECTOR_VIDEO_WIDTH}
      height={DIRECTOR_VIDEO_HEIGHT}
      fps={DIRECTOR_LOCAL_DEFAULT_FPS}
      durationInFrames={DEFAULT_DIRECTOR_PROPS.storyboard.totalFrames}
      defaultProps={DEFAULT_DIRECTOR_PROPS as unknown as Record<string, unknown>}
      calculateMetadata={({ props }) => {
        const typed = props as unknown as DirectorRenderProps;
        const sb = typed?.storyboard ?? DEFAULT_DIRECTOR_PROPS.storyboard;
        const fps = sb.fps === 30 ? 30 : 60;
        const { totalFrames } = computeSceneSchedule({ ...sb, fps });
        return {
          fps,
          durationInFrames: Math.max(fps, totalFrames),
          width: sb.width || DIRECTOR_VIDEO_WIDTH,
          height: sb.height || DIRECTOR_VIDEO_HEIGHT,
        };
      }}
    />
  );
};
