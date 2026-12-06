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
import type { FeedbackTargetType } from './protocol';
import { lookupFeedbackItem } from './catalog';
import { startFeedbackSyncLifecycle } from './store';
import { FeedbackDeckScreen } from './components/FeedbackDeckScreen';
import {
  ItemFeedbackModal,
  type ItemFeedbackTargetRequest,
} from './components/ItemFeedbackModal';

export interface FeedbackContextValue {
  /** True whenever either the Quick Feedback Modal or Feedback Deck is open (auto-pauses active fights). */
  isFeedbackOpen: boolean;
  /** Open the Quick Feedback Modal pre-targeted at any weapon, evolution, passive, or fighter. */
  openItemFeedback: (req: ItemFeedbackTargetRequest) => void;
  /** Open the full Feedback Deck modal (optionally focused on a specific tab/item). */
  openFeedbackDeck: (initialType?: FeedbackTargetType, initialItemId?: string) => void;
  /** Close any open feedback modal. */
  closeFeedback: () => void;
}

const NOOP_CONTEXT: FeedbackContextValue = {
  isFeedbackOpen: false,
  openItemFeedback: () => {},
  openFeedbackDeck: () => {},
  closeFeedback: () => {},
};

const FeedbackContext = createContext<FeedbackContextValue>(NOOP_CONTEXT);

export const FeedbackProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [quickRequest, setQuickRequest] = useState<ItemFeedbackTargetRequest | null>(null);
  const [deckState, setDeckState] = useState<{
    open: boolean;
    initialType?: FeedbackTargetType;
    initialItemId?: string;
  }>({ open: false });

  useEffect(() => startFeedbackSyncLifecycle(), []);

  const openItemFeedback = useCallback((req: ItemFeedbackTargetRequest) => {
    // Guard against unknown/unmigrated targets: setting quickRequest without a catalog item
    // would set isFeedbackOpen=true (freezing active fights) while ItemFeedbackModal renders null!
    if (!lookupFeedbackItem(req.targetType, req.targetId)) return;
    setDeckState({ open: false });
    setQuickRequest(req);
  }, []);

  const openFeedbackDeck = useCallback(
    (initialType?: FeedbackTargetType, initialItemId?: string) => {
      setQuickRequest(null);
      setDeckState({ open: true, initialType, initialItemId });
    },
    [],
  );

  const closeFeedback = useCallback(() => {
    setQuickRequest(null);
    setDeckState({ open: false });
  }, []);

  const value = useMemo<FeedbackContextValue>(
    () => ({
      isFeedbackOpen: Boolean(quickRequest) || deckState.open,
      openItemFeedback,
      openFeedbackDeck,
      closeFeedback,
    }),
    [quickRequest, deckState.open, openItemFeedback, openFeedbackDeck, closeFeedback],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <ItemFeedbackModal
        request={quickRequest}
        onClose={() => setQuickRequest(null)}
        onOpenDeck={(type, id) => openFeedbackDeck(type, id)}
      />
      <MotionModal
        visible={deckState.open}
        interactive={deckState.open}
        transparent={false}
        onRequestClose={() => setDeckState({ open: false })}
        testID="feedback-deck-modal"
      >
        <FeedbackDeckScreen
          initialType={deckState.initialType}
          initialItemId={deckState.initialItemId}
          onClose={() => setDeckState({ open: false })}
        />
      </MotionModal>
    </FeedbackContext.Provider>
  );
};

export function useItemFeedback(): FeedbackContextValue {
  return useContext(FeedbackContext);
}
