/** The items of one Set, in the order they went off, as the seats above the big number show them. */
import { addGains, gainShort, gainWords } from './growth';
import { whoIs } from './story';
import type { ChainStep, LabGain, LabRunState } from './types';
import type { IconName } from '@/components/Icon';

/** The step of a chain that finds a Treasure Chest. It has its own show (`LabChestFlight`) and no seat: no item did it. */
export const LAB_CHEST_BADGE = 'TREASURE!';
/** Step badge emitted when a massive chain (>250 steps) losslessly folds overflow damage & coins into one slam. */
export const LAB_SUPERNOVA_BADGE = 'CHAIN SUPERNOVA!';

const seated = (step: ChainStep): boolean => step.badge !== LAB_CHEST_BADGE;

export interface ComboSeat { ref: string; name: string; icon: IconName; accent: string; damage: number; coins: number; hits: number;
  /** What stays under it when it is not its turn: its damage, or else what it did (`×2`, `+30%`). */
  did: string }

export interface ComboState {
  /** Who has gone off so far. One seat each, however often it goes off. */
  seats: ComboSeat[];
  /** Seats this Set will need, known from the start, so nobody moves once seated. */
  places: number;
  /** The one going off now. */
  now: number;
  /** What it just did, in a word or a number. */
  say: string;
  /** It took something away: a price, or the foe. */
  bad: boolean;
  /** The damage of that one step. */
  hit: number;
  /** What the Set has raised so far. */
  gains: LabGain[];
}

export const NO_COMBO: ComboState = { seats: [], places: 0, now: -1, say: '', bad: false, hit: 0, gains: [] };

/** A step in a few plain words: what this one did, said by the one who did it. */
export const sayStep = (step: ChainStep): string => {
  if (step.say) return step.say;
  if (step.badge === LAB_SUPERNOVA_BADGE) return 'SUPERNOVA!';
  if (step.damageDelta > 0) return `${step.isSuperCrit ? 'SUPER ' : step.isCrit ? 'CRIT ' : ''}+${step.damageDelta.toLocaleString('en-US')}`;
  if (step.coinsDelta > 0) return `+${step.coinsDelta} coins`;
  if (step.gains?.length) return gainWords(step.gains[0]);
  return step.badge.length <= 22 && /^[\wÀ-ÿ\s+\-−×!%./·♥]+$/.test(step.badge) ? step.badge : '';
};

const shortly = (step: ChainStep): string =>
  step.coinsDelta > 0 ? `+${step.coinsDelta}¢` : step.kind !== 'boost' && step.gains?.length ? gainShort(step.gains[0]) : /[×+−-][\d.,]+%?/.exec(sayStep(step))?.[0] ?? '';

const whoIsWithRun = whoIs as (
  ref: string,
  run?: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>,
) => ReturnType<typeof whoIs>;

export const comboAt = (
  steps: readonly ChainStep[],
  idx: number,
  run?: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>,
): ComboState => {
  const seats: ComboSeat[] = [];
  let gains: LabGain[] = [];
  let now = -1;
  const sourceById = new Map<string, string>();
  for (const s of steps) sourceById.set(s.id, s.sourceRef);
  for (const step of steps.slice(0, idx + 1).filter(seated)) {
    now = seats.findIndex(s => s.ref === step.sourceRef);
    if (now < 0) now = seats.push({ ref: step.sourceRef, ...(whoIsWithRun(step.sourceRef, run) ?? { name: step.sourceName, icon: step.icon, accent: step.accent }), damage: 0, coins: 0, hits: 0, did: '' }) - 1;
    const seat = seats[now];
    // A boost told by the very item whose hit it raises (`<id>-b<n>`, same source) is still that item's damage.
    const parentId = step.kind === 'boost' ? /^(.+)-b\d+$/.exec(step.id)?.[1] : undefined;
    if (step.kind !== 'boost' || (parentId !== undefined && sourceById.get(parentId) === step.sourceRef)) seat.damage += step.damageDelta;
    seat.coins += step.coinsDelta;
    seat.hits += 1;
    seat.did = seat.damage > 0 ? `+${seat.damage.toLocaleString('en-US')}` : shortly(step) || seat.did || '✓';
    if (step.gains) gains = addGains(gains, step.gains);
  }
  return {
    seats,
    places: new Set(steps.filter(seated).map(s => s.sourceRef)).size,
    now,
    say: idx >= 0 && steps[idx] && seated(steps[idx]) ? sayStep(steps[idx]) : '',
    bad: Boolean(steps[idx]?.bad),
    hit: Math.max(0, steps[idx]?.damageDelta ?? 0),
    gains,
  };
};

export interface Seat { x: number; y: number; size: number }

/**
 * Where the seats are, from the middle of the board: rows above the number, read left to right and top to bottom, each a
 * little arched. `above` is the room from the middle of the board up to whatever must stay clear.
 * Half of all Sets need 6 or fewer, one in ten more than 11, the busiest 21.
 */
export const seatsAbove = (places: number, boardW: number, above: number, numberHalf: number, roomy = 1): Seat[] => {
  if (places <= 0) return [];
  const rows = places <= 6 ? 1 : places <= 12 ? 2 : 3;
  const perRow = Math.ceil(places / rows);
  const gap = 7 * roomy;
  /** Room under a row for the sums its items show. */
  const between = 19 * roomy;
  const size = Math.floor(Math.max(24, Math.min(
    [56, 48, 42][rows - 1] * roomy,
    (boardW - 12) / perRow - gap,
    (above - numberHalf - between * 0.6) / rows - between * (rows - 1) / rows,
  )));
  return Array.from({ length: places }, (_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, places - row * perRow);
    const at = (i % perRow) - (inRow - 1) / 2;
    return {
      x: at * (size + gap),
      y: -(numberHalf + size / 2 + between * 0.6 + (rows - 1 - row) * (size + between)) + (at / 3) ** 2 * 9 * roomy,
      size,
    };
  });
};
