/**
 * Convenience root provider binding `SpotlightProvider` + `SpotlightOverlay`
 * together cleanly (zero circular imports).
 */
import React, { useCallback } from 'react';
import type { CharacterName } from '@/types';
import { SpotlightProvider } from './SpotlightContext';
import { SpotlightOverlay } from './SpotlightOverlay';

export interface SpotlightAppProviderProps {
  children: React.ReactNode;
  initialSpeaker?: CharacterName;
  initialAutoEnabled?: boolean;
}

export const SpotlightAppProvider: React.FC<SpotlightAppProviderProps> = ({
  children,
  initialSpeaker,
  initialAutoEnabled,
}) => {
  const renderOverlay = useCallback(() => <SpotlightOverlay />, []);
  return (
    <SpotlightProvider
      initialSpeaker={initialSpeaker}
      initialAutoEnabled={initialAutoEnabled}
      renderOverlay={renderOverlay}
    >
      {children}
    </SpotlightProvider>
  );
};

export default SpotlightAppProvider;
