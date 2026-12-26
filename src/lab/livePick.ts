/**
 * The cards under the player's finger right now, and the last three they put down. Kept outside React state on purpose:
 * a pick only redraws the Set check, never the whole fight.
 */
import { useSyncExternalStore } from 'react';
import type { Card } from '@/types';

export interface LivePick {
  cards: readonly Card[];
  /** The last three cards, until the next pick (or until they are put away). */
  judged: { cards: readonly Card[]; isSet: boolean; at: number } | null;
}
const EMPTY: LivePick = { cards: [], judged: null };
let now: LivePick = EMPTY;
let count = 0;
const listeners = new Set<() => void>();
const set = (next: LivePick) => { if (next === now) return; now = next; listeners.forEach(l => l()); };

export const livePick = {
  get: (): LivePick => now,
  /** What is picked at this moment. The first card of a new pick puts the last answer away. */
  picked: (cards: readonly Card[]): void => {
    if (!cards.length && !now.cards.length) return;
    set({ cards, judged: cards.length && cards.length < 3 ? null : now.judged });
  },
  judge: (cards: readonly Card[], isSet: boolean): void => set({ cards: [], judged: { cards, isSet, at: ++count } }),
  /** Puts an answer away, unless a newer one has come. */
  forget: (at?: number): void => { if (now.judged && (at === undefined || now.judged.at === at)) set({ ...now, judged: null }); },
  clear: (): void => set(EMPTY),
};
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useLivePick = (): LivePick => useSyncExternalStore(subscribe, livePick.get, livePick.get);
