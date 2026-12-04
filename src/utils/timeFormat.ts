/**
 * Shared remaining-timer formatting utilities across all timed game modes.
 */

/** Format remaining countdown seconds as compact `"42s"` (< 60s) or `"1:18"` (>= 60s). */
export const formatRemainingTime = (seconds: number): string => {
  const safe = Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : 0;
  if (safe < 60) return `${safe}s`;
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

/** Format remaining countdown seconds with a human-readable `"left"` suffix (e.g. `"42s left"` or `"1:18 left"`). */
export const formatRemainingTimeLeft = (seconds: number): string =>
  `${formatRemainingTime(seconds)} left`;
