/** Dev builds only: lets Settings open the Feedback Deck over any screen. Mounted once in `app/_layout.tsx`. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MotionModal } from '@/components/MotionModal';
import { LazyModalBoundary } from '@/utils/lazySplit';
import { LazyFeedbackDeckScreen } from '@/utils/lazyRegistry';
import { startFeedbackSyncLifecycle } from './store';

export interface FeedbackContextValue { isFeedbackOpen: boolean; openFeedbackDeck: () => void }

const FeedbackContext = createContext<FeedbackContextValue>({ isFeedbackOpen: false, openFeedbackDeck: () => {} });

export const useItemFeedback = (): FeedbackContextValue => useContext(FeedbackContext);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState(false);
  useEffect(() => startFeedbackSyncLifecycle(), []);
  const close = useCallback(() => setOpen(false), []);
  const value = useMemo<FeedbackContextValue>(() => ({ isFeedbackOpen: open, openFeedbackDeck: () => setOpen(true) }), [open]);
  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {open ? (
        <MotionModal visible interactive transparent={false} onRequestClose={close} testID="feedback-deck-modal">
          <LazyModalBoundary><LazyFeedbackDeckScreen onClose={close} /></LazyModalBoundary>
        </MotionModal>
      ) : null}
    </FeedbackContext.Provider>
  );
};
