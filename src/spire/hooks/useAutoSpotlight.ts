import { useEffect, useRef } from 'react';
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
 * Shared auto-trigger hook for Spotlight onboarding tours.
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
  const reqSeen = !requireSeenTourId || Boolean(seenIds?.includes(requireSeenTourId));
  const alreadySeen = Boolean(seenIds?.includes(tourId));

  const speakerRef = useRef(speaker);
  speakerRef.current = speaker;
  const tourIdRef = useRef(tourId);
  tourIdRef.current = tourId;
  const sessionRef = useRef(spotlight?.session ?? null);
  sessionRef.current = spotlight?.session ?? null;
  const isActiveRef = useRef(Boolean(spotlight?.isActive));
  isActiveRef.current = Boolean(spotlight?.isActive);

  useEffect(() => {
    if (!enabled || !reqSeen) {
      if (dismissWhenDisabled && !enabled) {
        const cur = sessionRef.current;
        if (!(cur && cur.tour.id === tourId && cur.step.advanceOnUnmount)) {
          dismissTransient?.(tourId);
        }
      }
      return;
    }
    if (!triggerTour || alreadySeen) return;
    const t = setTimeout(() => {
      if (isActiveRef.current) return;
      triggerTour(tourId, { speaker: speakerRef.current });
    }, delayMs);
    return () => clearTimeout(t);
  }, [enabled, reqSeen, alreadySeen, triggerTour, dismissTransient, dismissWhenDisabled, tourId, delayMs]);

  useEffect(() => {
    if (!dismissOnUnmount) return;
    return () => {
      const cur = sessionRef.current;
      if (cur && cur.tour.id === tourIdRef.current && cur.step.advanceOnUnmount) {
        return;
      }
      dismissTransient?.(tourIdRef.current);
    };
  }, [dismissOnUnmount, dismissTransient]);

  return spotlight;
};
