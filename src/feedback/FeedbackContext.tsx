/**
 * Global Item Feedback Provider & Root Modal Host.
 * Mounted once in `app/_layout.tsx` so any screen can open Quick Feedback or either Deck
 * with zero prop drilling while `AdventureRun` auto-pauses active fights.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MotionModal } from '@/components/MotionModal';
import { LazyModalBoundary } from '@/utils/lazySplit';
import {
  LazyFeedbackDeckScreen, LazyFxFeedbackDeckScreen, LazyItemFeedbackModal, deferredBundleLoader,
} from '@/utils/lazyRegistry';
import {
  isStudioFeedbackTargetType,
  type FeedbackTargetType, type ItemFeedbackTargetType, type StudioFeedbackTargetType,
} from './protocol';
import { startFeedbackSyncLifecycle } from './store';
import type { ItemFeedbackTargetRequest } from './components/ItemFeedbackModal';

export interface FeedbackContextValue {
  isFeedbackOpen: boolean;
  openItemFeedback: (req: ItemFeedbackTargetRequest) => void;
  openFeedbackDeck: (initialType?: FeedbackTargetType, initialItemId?: string) => void;
  openFxFeedbackDeck: (initialType?: StudioFeedbackTargetType, initialItemId?: string) => void;
  closeFeedback: () => void;
}

type ActiveModal =
  | { kind: 'quick'; request: ItemFeedbackTargetRequest }
  | { kind: 'deck'; initialType?: ItemFeedbackTargetType; initialItemId?: string }
  | { kind: 'fx'; initialType?: StudioFeedbackTargetType; initialItemId?: string };

const FeedbackContext = createContext<FeedbackContextValue>({
  isFeedbackOpen: false,
  openItemFeedback: () => {},
  openFeedbackDeck: () => {},
  openFxFeedbackDeck: () => {},
  closeFeedback: () => {},
});

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [modal, setModal] = useState<ActiveModal | null>(null);
  useEffect(() => startFeedbackSyncLifecycle(), []);

  const closeFeedback = useCallback(() => setModal(null), []);
  const openItemFeedback = useCallback((req: ItemFeedbackTargetRequest) => {
    const openIfValid = (lookup: (t: FeedbackTargetType, id: string) => unknown) => {
      if (lookup(req.targetType, req.targetId)) setModal({ kind: 'quick', request: req });
    };
    const cached = deferredBundleLoader.getCached();
    if (cached) openIfValid(cached.lookupFeedbackItem);
    else void deferredBundleLoader.load().then(mod => openIfValid(mod.lookupFeedbackItem));
  }, []);
  const openFxFeedbackDeck = useCallback((initialType?: StudioFeedbackTargetType, initialItemId?: string) => {
    setModal({ kind: 'fx', initialType, initialItemId });
  }, []);
  const openFeedbackDeck = useCallback((initialType?: FeedbackTargetType, initialItemId?: string) => {
    setModal(
      isStudioFeedbackTargetType(initialType)
        ? { kind: 'fx', initialType, initialItemId }
        : { kind: 'deck', initialType, initialItemId },
    );
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({ isFeedbackOpen: modal !== null, openItemFeedback, openFeedbackDeck, openFxFeedbackDeck, closeFeedback }),
    [modal, openItemFeedback, openFeedbackDeck, openFxFeedbackDeck, closeFeedback],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {modal?.kind === 'quick' ? (
        <LazyModalBoundary>
          <LazyItemFeedbackModal request={modal.request} onClose={closeFeedback} onOpenDeck={openFeedbackDeck} />
        </LazyModalBoundary>
      ) : null}
      {modal?.kind === 'deck' || modal?.kind === 'fx' ? (
        <MotionModal visible interactive transparent={false} onRequestClose={closeFeedback} testID={modal.kind === 'deck' ? 'feedback-deck-modal' : 'fx-feedback-deck-modal'}>
          <LazyModalBoundary>
            {modal.kind === 'deck' ? (
              <LazyFeedbackDeckScreen initialType={modal.initialType} initialItemId={modal.initialItemId} onSwitchToFx={() => openFxFeedbackDeck('weapon_fx')} onClose={closeFeedback} />
            ) : (
              <LazyFxFeedbackDeckScreen initialType={modal.initialType} initialItemId={modal.initialItemId} onSwitchToItems={() => openFeedbackDeck('weapon')} onClose={closeFeedback} />
            )}
          </LazyModalBoundary>
        </MotionModal>
      ) : null}
    </FeedbackContext.Provider>
  );
};

export const useItemFeedback = (): FeedbackContextValue => useContext(FeedbackContext);
