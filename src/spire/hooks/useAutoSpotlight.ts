import { useEffect } from 'react';
import type { CharacterName } from '@/types';
import { useSpotlightOptional } from '@/spotlight';

export interface UseAutoSpotlightOptions {
  tourId: string;
  speaker: CharacterName;
  enabled: boolean;
  delayMs?: number;
  dismissWhenDisabled?: boolean;
  dismissOnUnmount?: boolean;
  requireSeenTourId?: string;
}

/**
 * Shared auto-trigger hook for Starfall Summit Spotlight onboarding tours.
 * Returns the optional Spotlight context so callers can still inspect state,
 * notify target activation, or dismiss on exit.
 */
export const useAutoSpotlight = ({
  tourId,
  speaker,
  enabled,
  delayMs = 420,
  dismissWhenDisabled = false,
  dismissOnUnmount = false,
  requireSeenTourId,
}: UseAutoSpotlightOptions) => {
  const spotlight = useSpotlightOptional();
  const triggerTour = spotlight?.triggerTour;
  const dismissTransient = spotlight?.dismissTransient;
  const seenIds = spotlight?.persisted.seenIds;

  useEffect(() => {
    const seenOk = !requireSeenTourId || Boolean(seenIds?.includes(requireSeenTourId));
    if (!enabled || !seenOk) {
      if (dismissWhenDisabled && !enabled) dismissTransient?.();
      return;
    }
    if (!triggerTour) return;
    const t = setTimeout(() => {
      triggerTour(tourId, { speaker });
    }, delayMs);
    return () => clearTimeout(t);
  }, [enabled, triggerTour, dismissTransient, dismissWhenDisabled, tourId, speaker, delayMs, requireSeenTourId, seenIds]);

  useEffect(() => {
    if (!dismissOnUnmount) return;
    return () => {
      dismissTransient?.();
    };
  }, [dismissOnUnmount, dismissTransient]);

  return spotlight;
};
