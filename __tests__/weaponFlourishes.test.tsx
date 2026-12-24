import React from 'react';
import { render } from '@testing-library/react-native';
import StageBackdrop,{ BIOME_BACKDROP_ASSETS } from '@/components/battle/StageBackdrop';
import { CARD_MOTION } from '@/components/CardMotion';
import type { BiomeId } from '@/utils/biomes';
import { SHAKE,geometricShakeKeyframes } from '@/utils/motion';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

describe('Lane 3: Bespoke 8-Category Weapon Flourishes, Diorama Backdrops & HUD Motion', () => {

  it('renders painted paper-cut StageBackdrop for all 5 biomes with canonical run-stage-backdrop testID', () => {
    const biomes: BiomeId[] = ['meadow', 'woods', 'canyon', 'peaks', 'summit'];
    expect(Object.keys(BIOME_BACKDROP_ASSETS).sort()).toEqual([...biomes].sort());

    for (const biomeId of biomes) {
      const view = render(
        <StageBackdrop
          biomeId={biomeId}
          skyColor="#EEF7E8"
          groundColor="#B9D9A3"
          compact={biomeId === 'summit'}
        />
      );
      expect(view.getByTestId('run-stage-backdrop')).toBeTruthy();
      expect(view.getByTestId(`stage-backdrop-image-${biomeId}`)).toBeTruthy();
      view.unmount();
    }
  });

  it('derives CardMotion wrong-pick shake deterministically from geometricShakeKeyframes', () => {
    expect(CARD_MOTION.missShakePx).toEqual(geometricShakeKeyframes(12, 3, SHAKE.decay, -1));
    expect(CARD_MOTION.hopCrouchMs).toBe(32);
  });
});
