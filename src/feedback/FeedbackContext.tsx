/**
 * Global Item Feedback Provider & Root Modal Host.
 *
 * Mounted once in `app/_layout.tsx` so ANY screen or component (`SettingsSheet`,
 * `GearBelt`, `WeaponExplainer`, `WeaponChip`, `Camp`, `FieldGuide`) can open
 * either the Quick Feedback Modal or the full Feedback Deck with zero prop
 * drilling, and `AdventureRun` automatically freezes fight timers while open.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { MotionModal } from '@/components/MotionModal';
import { LazyModalBoundary } from '@/utils/lazySplit';
import {
  LazyFeedbackDeckScreen,
  LazyFxFeedbackDeckScreen,
  LazyItemFeedbackModal,
  deferredBundleLoader,
} from '@/utils/lazyRegistry';
import {
  isStudioFeedbackTargetType,
  type FeedbackTargetType,
  type ItemFeedbackTargetType,
  type StudioFeedbackTargetType,
} from './protocol';
import { startFeedbackSyncLifecycle } from './store';
import type { ItemFeedbackTargetRequest } from './components/ItemFeedbackModal';

export interface FeedbackContextValue {
  /** True whenever any Feedback Modal or Grading Deck is open (auto-pauses active fights). */
  isFeedbackOpen: boolean;
  /** Open the Quick Feedback Modal pre-targeted at any weapon, evolution, passive, or fighter. */
  openItemFeedback: (req: ItemFeedbackTargetRequest) => void;
  /** Open the full Item Feedback Deck modal (or Visual FX Deck if given an FX targetType). */
  openFeedbackDeck: (initialType?: FeedbackTargetType, initialItemId?: string) => void;
  /** Open the full looping Visual & Sound FX Grading Deck modal. */
  openFxFeedbackDeck: (initialType?: StudioFeedbackTargetType, initialItemId?: string) => void;
  /** Close any open feedback modal. */
  closeFeedback: () => void;
}

const NOOP_CONTEXT: FeedbackContextValue = {
  isFeedbackOpen: false,
  openItemFeedback: () => {},
  openFeedbackDeck: () => {},
  openFxFeedbackDeck: () => {},
  closeFeedback: () => {},
};

const FeedbackContext = createContext<FeedbackContextValue>(NOOP_CONTEXT);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [quickRequest, setQuickRequest] = useState<ItemFeedbackTargetRequest | null>(null);
  const [deckState, setDeckState] = useState<{
    open: boolean;
    initialType?: ItemFeedbackTargetType;
    initialItemId?: string;
  }>({ open: false });
  const [fxDeckState, setFxDeckState] = useState<{
    open: boolean;
    initialType?: StudioFeedbackTargetType;
    initialItemId?: string;
  }>({ open: false });

  useEffect(() => startFeedbackSyncLifecycle(), []);

  const openItemFeedback = useCallback((req: ItemFeedbackTargetRequest) => {
    // Guard against unknown/unmigrated targets: setting quickRequest without a catalog item
    // would set isFeedbackOpen=true (freezing active fights) while ItemFeedbackModal renders null!
    const cached = deferredBundleLoader.getCached();
    if (cached) {
      if (!cached.lookupFeedbackItem(req.targetType, req.targetId)) return;
      setDeckState({ open: false });
      setFxDeckState({ open: false });
      setQuickRequest(req);
      return;
    }
    void deferredBundleLoader.load().then(mod => {
      if (!mod.lookupFeedbackItem(req.targetType, req.targetId)) return;
      setDeckState({ open: false });
      setFxDeckState({ open: false });
      setQuickRequest(req);
    });
  }, []);

  const openFxFeedbackDeck = useCallback(
    (initialType?: StudioFeedbackTargetType, initialItemId?: string) => {
      setQuickRequest(null);
      setDeckState({ open: false });
      setFxDeckState({ open: true, initialType, initialItemId });
    },
    [],
  );

  const openFeedbackDeck = useCallback(
    (initialType?: FeedbackTargetType, initialItemId?: string) => {
      if (isStudioFeedbackTargetType(initialType)) {
        openFxFeedbackDeck(initialType, initialItemId);
        return;
      }
      setQuickRequest(null);
      setFxDeckState({ open: false });
      setDeckState({ open: true, initialType, initialItemId });
    },
    [openFxFeedbackDeck],
  );

  const closeFeedback = useCallback(() => {
    setQuickRequest(null);
    setDeckState({ open: false });
    setFxDeckState({ open: false });
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({
      isFeedbackOpen: Boolean(quickRequest) || deckState.open || fxDeckState.open,
      openItemFeedback,
      openFeedbackDeck,
      openFxFeedbackDeck,
      closeFeedback,
    }),
    [quickRequest, deckState.open, fxDeckState.open, openItemFeedback, openFeedbackDeck, openFxFeedbackDeck, closeFeedback],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {quickRequest && (
        <LazyModalBoundary>
          <LazyItemFeedbackModal
            request={quickRequest}
            onClose={() => setQuickRequest(null)}
            onOpenDeck={(type, id) => openFeedbackDeck(type, id)}
          />
        </LazyModalBoundary>
      )}
      {deckState.open && (
        <MotionModal
          visible={deckState.open}
          interactive={deckState.open}
          transparent={false}
          onRequestClose={() => setDeckState({ open: false })}
          testID="feedback-deck-modal"
        >
          <LazyModalBoundary>
            <LazyFeedbackDeckScreen
              initialType={deckState.initialType}
              initialItemId={deckState.initialItemId}
              onSwitchToFx={() => openFxFeedbackDeck('weapon_fx')}
              onClose={() => setDeckState({ open: false })}
            />
          </LazyModalBoundary>
        </MotionModal>
      )}
      {fxDeckState.open && (
        <MotionModal
          visible={fxDeckState.open}
          interactive={fxDeckState.open}
          transparent={false}
          onRequestClose={() => setFxDeckState({ open: false })}
          testID="fx-feedback-deck-modal"
        >
          <LazyModalBoundary>
            <LazyFxFeedbackDeckScreen
              initialType={fxDeckState.initialType}
              initialItemId={fxDeckState.initialItemId}
              onSwitchToItems={() => openFeedbackDeck('weapon')}
              onClose={() => setFxDeckState({ open: false })}
            />
          </LazyModalBoundary>
        </MotionModal>
      )}
    </FeedbackContext.Provider>
  );
};

export function useItemFeedback(): FeedbackContextValue {
  return useContext(FeedbackContext);
}
