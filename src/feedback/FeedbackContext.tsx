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
import {
  isFxFeedbackTargetType,
  type FeedbackTargetType,
  type FxFeedbackTargetType,
  type ItemFeedbackTargetType,
} from './protocol';
import { lookupFeedbackItem } from './catalog';
import { startFeedbackSyncLifecycle } from './store';
import { FeedbackDeckScreen } from './components/FeedbackDeckScreen';
import { FxFeedbackDeckScreen } from './components/FxFeedbackDeckScreen';
import {
  ItemFeedbackModal,
  type ItemFeedbackTargetRequest,
} from './components/ItemFeedbackModal';

export interface FeedbackContextValue {
  /** True whenever any Feedback Modal or Grading Deck is open (auto-pauses active fights). */
  isFeedbackOpen: boolean;
  /** Open the Quick Feedback Modal pre-targeted at any weapon, evolution, passive, or fighter. */
  openItemFeedback: (req: ItemFeedbackTargetRequest) => void;
  /** Open the full Item Feedback Deck modal (or Visual FX Deck if given an FX targetType). */
  openFeedbackDeck: (initialType?: FeedbackTargetType, initialItemId?: string) => void;
  /** Open the full looping Visual FX Grading Deck modal (60 Weapon FX + 43 Board/Event FX). */
  openFxFeedbackDeck: (initialType?: FxFeedbackTargetType, initialItemId?: string) => void;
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
    initialType?: FxFeedbackTargetType;
    initialItemId?: string;
  }>({ open: false });

  useEffect(() => startFeedbackSyncLifecycle(), []);

  const openItemFeedback = useCallback((req: ItemFeedbackTargetRequest) => {
    // Guard against unknown/unmigrated targets: setting quickRequest without a catalog item
    // would set isFeedbackOpen=true (freezing active fights) while ItemFeedbackModal renders null!
    if (!lookupFeedbackItem(req.targetType, req.targetId)) return;
    setDeckState({ open: false });
    setFxDeckState({ open: false });
    setQuickRequest(req);
  }, []);

  const openFxFeedbackDeck = useCallback(
    (initialType?: FxFeedbackTargetType, initialItemId?: string) => {
      setQuickRequest(null);
      setDeckState({ open: false });
      setFxDeckState({ open: true, initialType, initialItemId });
    },
    [],
  );

  const openFeedbackDeck = useCallback(
    (initialType?: FeedbackTargetType, initialItemId?: string) => {
      if (isFxFeedbackTargetType(initialType)) {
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
          onSwitchToFx={() => openFxFeedbackDeck('weapon_fx')}
          onClose={() => setDeckState({ open: false })}
        />
      </MotionModal>
      <MotionModal
        visible={fxDeckState.open}
        interactive={fxDeckState.open}
        transparent={false}
        onRequestClose={() => setFxDeckState({ open: false })}
        testID="fx-feedback-deck-modal"
      >
        <FxFeedbackDeckScreen
          initialType={fxDeckState.initialType}
          initialItemId={fxDeckState.initialItemId}
          onSwitchToItems={() => openFeedbackDeck('weapon')}
          onClose={() => setFxDeckState({ open: false })}
        />
      </MotionModal>
    </FeedbackContext.Provider>
  );
};

export function useItemFeedback(): FeedbackContextValue {
  return useContext(FeedbackContext);
}
