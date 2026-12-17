import { Card, PlayerStats, Weapon, AttributeName, EffectCaps } from '../types';
import { findFirstSetFast } from './setMath';
import { getEffectiveStat } from './gameConfig';
import { EFFECT_CAP_TYPES, EffectCapType, getMainStatForCap } from '@/game/effectCaps';
import { DEFAULT_EFFECT_CAPS, rollBridgeEffects } from './gameDefinitions';
import { rollEntropyProc, shouldUseEntropy, type ProcAccumulatorState } from '@/adventure/engine/entropy';

// Grid dimensions (assumes 3 columns)
const GRID_COLS = 3;

const nextRandom = (rng?: () => number): number => (rng ? rng() : Math.random());

/**
 * Get the effective (capped) value for a stat, respecting the player's current caps.
 * Uses the player's effectCaps if available, otherwise falls back to defaults.
 */
const getCappedStat = (
  accumulated: number,
  effectType: EffectCapType,
  playerCaps?: EffectCaps
): number => {
  const caps = playerCaps || DEFAULT_EFFECT_CAPS;
  const cap = caps[effectType];
  return getEffectiveStat(accumulated, cap);
};

/**
 * Get grid dimensions based on board size
 */
export const getGridDimensions = (boardSize: number): { cols: number; rows: number } => {
  const cols = GRID_COLS;
  const rows = Math.ceil(boardSize / cols);
  return { cols, rows };
};

/**
 * Get adjacent card indices (up, down, left, right) for a given card index
 */
export const getAdjacentIndices = (index: number, boardSize: number): number[] => {
  const adjacent: number[] = [];
  const row = (index / GRID_COLS) | 0;
  const col = index - row * GRID_COLS;

  // Up
  if (row > 0) adjacent.push(index - GRID_COLS);
  // Down
  if (index + GRID_COLS < boardSize) adjacent.push(index + GRID_COLS);
  // Left
  if (col > 0) adjacent.push(index - 1);
  // Right
  if (col < GRID_COLS - 1 && index + 1 < boardSize) adjacent.push(index + 1);

  return adjacent;
};

/**
 * Get all card indices in the same row or column
 */
export const getLineIndices = (index: number, boardSize: number, isRow: boolean): number[] => {
  const indices: number[] = [];
  const row = (index / GRID_COLS) | 0;
  const col = index - row * GRID_COLS;

  if (isRow) {
    const base = row * GRID_COLS;
    for (let c = 0; c < GRID_COLS; c++) {
      const idx = base + c;
      if (idx < boardSize) indices.push(idx);
    }
  } else {
    const rows = Math.ceil(boardSize / GRID_COLS);
    for (let r = 0; r < rows; r++) {
      const idx = r * GRID_COLS + col;
      if (idx < boardSize) indices.push(idx);
    }
  }

  return indices;
};

const isMatchedCardId = (matchedCards: readonly Card[], id: string): boolean => {
  for (let i = 0; i < matchedCards.length; i++) {
    if (matchedCards[i].id === id) return true;
  }
  return false;
};

const findCardIndexById = (board: readonly Card[], id: string): number => {
  for (let i = 0; i < board.length; i++) {
    if (board[i].id === id) return i;
  }
  return -1;
};

/** Canonical ascending board indices for matched cards so RNG rolls stay tap-order commutative. */
const sortedMatchedIndices = (board: readonly Card[], matchedCards: readonly Card[]): number[] => {
  const indices: number[] = [];
  for (let i = 0; i < matchedCards.length; i++) {
    const idx = findCardIndexById(board, matchedCards[i].id);
    if (idx !== -1 && !indices.includes(idx)) indices.push(idx);
  }
  indices.sort((a, b) => a - b);
  return indices;
};

/** True when every concrete card in the matched Set is a Circle (`shape === 'oval'`, Wild cards pass). */
export const isAllCircleSet = (matchedCards: readonly Card[]): boolean =>
  matchedCards.length > 0 && matchedCards.every(c => c.isWild || c.shape === 'oval');

/** True when every concrete card in the matched Set is Orange (`color === 'red'`, Wild cards pass). */
export const isAllOrangeSet = (matchedCards: readonly Card[]): boolean =>
  matchedCards.length > 0 && matchedCards.every(c => c.isWild || c.color === 'red');

/**
 * Order a set of board indices into a rising bottom-to-top serpentine wildfire wave
 * so flames catch low and roar upward across every touching card (distinct from
 * Blast Powder's clockwise perimeter loop).
 */
export const orderFireWaveIndices = (indices: readonly number[], boardLen: number): number[] => {
  const unique = [...new Set(indices)].filter(i => i >= 0 && i < boardLen);
  if (unique.length <= 1) return unique;
  const cols = getGridDimensions(boardLen).cols;
  const byRow = new Map<number, number[]>();
  for (const idx of unique) {
    const row = Math.floor(idx / cols);
    const bucket = byRow.get(row);
    if (bucket) bucket.push(idx);
    else byRow.set(row, [idx]);
  }
  const rowsDesc = [...byRow.keys()].sort((a, b) => b - a);
  const ordered: number[] = [];
  let prevCol: number | null = null;
  for (const row of rowsDesc) {
    const rowSlots = byRow.get(row)!.sort((a, b) => (a % cols) - (b % cols));
    if (prevCol !== null && rowSlots.length > 1) {
      const firstDist = Math.abs((rowSlots[0] % cols) - prevCol);
      const lastDist = Math.abs((rowSlots[rowSlots.length - 1] % cols) - prevCol);
      if (lastDist < firstDist) rowSlots.reverse();
    }
    ordered.push(...rowSlots);
    prevCol = rowSlots[rowSlots.length - 1] % cols;
  }
  return ordered;
};

/**
 * Order a set of board indices into a contiguous nearest-neighbor domino wave
 * starting from the top-leftmost card so staggered explosions flow smoothly
 * around matched cards ("pop, pop, pop, pop") instead of jumping erratically.
 */
export const orderExplosionWaveIndices = (indices: readonly number[], boardLen: number): number[] => {
  const unique = [...new Set(indices)].filter(i => i >= 0 && i < boardLen).sort((a, b) => a - b);
  if (unique.length <= 1) return unique;
  const cols = getGridDimensions(boardLen).cols;
  const ordered: number[] = [unique.shift()!];
  while (unique.length > 0) {
    const cur = ordered[ordered.length - 1];
    const cr = Math.floor(cur / cols);
    const cc = cur % cols;
    let bestPos = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i < unique.length; i++) {
      const idx = unique[i];
      const dr = Math.floor(idx / cols) - cr;
      const dc = (idx % cols) - cc;
      const distSq = dr * dr + dc * dc;
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestPos = i;
      }
    }
    ordered.push(unique.splice(bestPos, 1)[0]);
  }
  return ordered;
};

/**
 * Get cards to explode (ALL orthogonally touching cards around an all-Circle match).
 * Rolls `explosionChance` ONCE for the whole blast; when triggered, every card touching
 * any matched card (up/down/left/right) explodes in contiguous domino wave order.
 */
export const getExplosiveCards = (
  board: Card[],
  matchedCards: Card[],
  explosionChance: number,
  rng?: () => number
): Card[] => {
  if (explosionChance <= 0 || !isAllCircleSet(matchedCards)) return [];
  if (nextRandom(rng) * 100 >= explosionChance) return [];

  const boardLen = board.length;
  const adjIndices: number[] = [];
  const seen = new Set<number>();

  for (const matchedIndex of sortedMatchedIndices(board, matchedCards)) {
    for (const adjIndex of getAdjacentIndices(matchedIndex, boardLen)) {
      if (seen.has(adjIndex)) continue;
      seen.add(adjIndex);
      const adjCard = board[adjIndex];
      if (adjCard && !isMatchedCardId(matchedCards, adjCard.id)) {
        adjIndices.push(adjIndex);
      }
    }
  }

  return orderExplosionWaveIndices(adjIndices, boardLen).map(idx => board[idx]);
};

/**
 * Get cards to destroy with laser (entire row or column).
 * Set-geometric aiming: if 2+ matched cards share a row or column (with at least
 * one other card on that line), aim the laser along that axis through that card!
 */
export const getLaserCards = (board: Card[], matchedCards: Card[], rng?: () => number): Card[] => {
  const cardsToDestroy: Card[] = [];
  const matchedIdSet = new Set(matchedCards.map(mc => mc.id));
  const matchedIndices = sortedMatchedIndices(board, matchedCards);
  if (matchedIndices.length === 0) return cardsToDestroy;

  const { cols } = getGridDimensions(board.length);
  const rowGroups = new Map<number, number[]>();
  const colGroups = new Map<number, number[]>();
  for (const idx of matchedIndices) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    rowGroups.set(r, [...(rowGroups.get(r) ?? []), idx]);
    colGroups.set(c, [...(colGroups.get(c) ?? []), idx]);
  }
  const hasTargetsOnLine = (idx: number, rowAxis: boolean) =>
    getLineIndices(idx, board.length, rowAxis).some(i => board[i] && !matchedIdSet.has(board[i].id));

  const alignedRows = [...rowGroups.values()].filter(v => v.length >= 2 && hasTargetsOnLine(v[0], true));
  const alignedCols = [...colGroups.values()].filter(v => v.length >= 2 && hasTargetsOnLine(v[0], false));

  let originIndex: number;
  let isRow: boolean;
  if (alignedRows.length > 0 && alignedCols.length > 0) {
    if (nextRandom(rng) < 0.5) {
      isRow = true;
      originIndex = alignedRows[Math.floor(nextRandom(rng) * alignedRows.length)][0];
    } else {
      isRow = false;
      originIndex = alignedCols[Math.floor(nextRandom(rng) * alignedCols.length)][0];
    }
  } else if (alignedCols.length > 0) {
    isRow = false;
    originIndex = alignedCols[Math.floor(nextRandom(rng) * alignedCols.length)][0];
  } else if (alignedRows.length > 0) {
    isRow = true;
    originIndex = alignedRows[Math.floor(nextRandom(rng) * alignedRows.length)][0];
  } else {
    originIndex = matchedIndices[Math.floor(nextRandom(rng) * matchedIndices.length)];
    // If the random axis would hit zero non-matched cards (e.g. 3 matched in one row), fire perpendicular
    const tryRow = nextRandom(rng) < 0.5;
    isRow = hasTargetsOnLine(originIndex, tryRow) ? tryRow : !tryRow;
  }

  const lineIndices = getLineIndices(originIndex, board.length, isRow);

  lineIndices.forEach(idx => {
    const card = board[idx];
    if (card && !matchedIdSet.has(card.id)) {
      cardsToDestroy.push(card);
    }
  });

  return cardsToDestroy;
};

/**
 * Get cards to destroy with ricochet (random chain destruction)
 *
 * @param board - Current game board
 * @param matchedCards - Cards already matched (exclude from targeting)
 * @param excludedCards - Cards already destroyed by other effects (explosions, lasers)
 * @param ricochetChance - Initial % chance to start ricochet
 * @param chainChance - % chance for each ricochet to chain to another card
 * @returns Array of cards destroyed by ricochet chain
 */
export const getRicochetCards = (
  board: Card[],
  matchedCards: Card[],
  excludedCards: Card[],
  ricochetChance: number,
  chainChance: number,
  rng?: () => number
): Card[] => {
  const ricochetedCards: Card[] = [];

  // Roll initial ricochet chance before allocating tracking sets
  if (nextRandom(rng) * 100 >= ricochetChance) {
    return ricochetedCards; // No ricochet triggered
  }

  const destroyedIds = new Set<string>();
  for (let i = 0; i < matchedCards.length; i++) destroyedIds.add(matchedCards[i].id);
  for (let i = 0; i < excludedCards.length; i++) destroyedIds.add(excludedCards[i].id);

  // Start the chain!
  let chaining = true;
  while (chaining) {
    // Get available targets (not matched, not exploded, not already ricocheted)
    const availableTargets: Card[] = [];
    for (let i = 0; i < board.length; i++) {
      if (!destroyedIds.has(board[i].id)) availableTargets.push(board[i]);
    }

    if (availableTargets.length === 0) {
      break; // No more cards to hit
    }

    // Pick a random target
    const randomIndex = Math.floor(nextRandom(rng) * availableTargets.length);
    const targetCard = availableTargets[randomIndex];

    // Destroy this card
    ricochetedCards.push(targetCard);
    destroyedIds.add(targetCard.id);

    // Roll for chain continuation
    if (nextRandom(rng) * 100 >= chainChance) {
      chaining = false; // Chain ends
    }
  }

  return ricochetedCards;
};

/**
 * Get cards to set on fire (ALL orthogonally touching cards around an all-Orange match).
 * Rolls `fireChance` ONCE for the whole wildfire; when triggered, every untouched card
 * touching any matched card (up/down/left/right) ignites in rising bottom-to-top wave order.
 */
export const getFireSpreadCards = (
  board: Card[],
  matchedCards: Card[],
  fireChance: number,
  rng?: () => number
): Card[] => {
  if (fireChance <= 0 || !isAllOrangeSet(matchedCards)) return [];
  if (nextRandom(rng) * 100 >= fireChance) return [];

  const boardLen = board.length;
  const adjIndices: number[] = [];
  const seen = new Set<number>();

  for (const matchedIndex of sortedMatchedIndices(board, matchedCards)) {
    for (const adjIndex of getAdjacentIndices(matchedIndex, boardLen)) {
      if (seen.has(adjIndex)) continue;
      seen.add(adjIndex);
      const adjCard = board[adjIndex];
      // Don't ignite already burning cards or matched cards
      if (adjCard && !adjCard.onFire && !isMatchedCardId(matchedCards, adjCard.id)) {
        adjIndices.push(adjIndex);
      }
    }
  }

  return orderFireWaveIndices(adjIndices, boardLen).map(idx => board[idx]);
};

/**
 * Find a valid set on the board, excluding certain cards
 * Returns the first valid set found, or null if none exists
 */
export const findValidSet = (
  board: Card[],
  excludedCards: Card[],
  activeAttributes: AttributeName[]
): Card[] | null => {
  const excludedIds = excludedCards.length > 0 ? new Set(excludedCards.map(c => c.id)) : null;
  const availableCards: Card[] = [];
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (c.isDud || c.isFaceDown || c.locked) continue;
    if (excludedIds && excludedIds.has(c.id)) continue;
    availableCards.push(c);
  }
  return findFirstSetFast(availableCards, activeAttributes);
};

/**
 * Result of processing weapon effects after a match
 */
export interface WeaponEffectResult {
  explosiveCards: Card[];
  laserCards: Card[];
  laserCount: number; // How many lasers fired (for visual effects)
  fireCards: Card[];
  ricochetCards: Card[];
  ricochetCount: number;
  autoMatchedSets: Card[][]; // Sets auto-matched by Echo Stone
  bonusPoints: number;
  bonusMoney: number;
  bonusTime: number;
  bonusHealing: number;
  bonusHints: number;
  bonusCoins: number;
  boardGrowth: number;
  notifications: string[];
  timeGainTriggered: boolean;  // Whether time gain actually triggered (for tracking)
  /** Updated damped-entropy pity-bag accumulator state when `procAccum` was supplied */
  nextProcAccum?: ProcAccumulatorState;
}

/**
 * Process all weapon effects after a valid match
 *
 * @param board - Current game board
 * @param matchedCards - Cards that were matched
 * @param playerStats - Combined player stats
 * @param weapons - Optional array of player's weapons (for independent laser rolls)
 * @param activeAttributes - Active attributes for valid set detection (for echo)
 * @param isEchoMatch - If true, this is an auto-matched set (don't trigger more echoes)
 */
export const processWeaponEffects = (
  board: Card[],
  matchedCards: Card[],
  playerStats: PlayerStats,
  weapons?: Weapon[],
  activeAttributes?: AttributeName[],
  isEchoMatch: boolean = false,
  timeGainContext?: {
    triggersThisRound: number;
    effectiveCap: number;
  },
  rng?: () => number,
  procAccum?: ProcAccumulatorState,
  skipEchoRoll: boolean = false
): WeaponEffectResult => {
  const result: WeaponEffectResult = {
    explosiveCards: [],
    laserCards: [],
    laserCount: 0,
    fireCards: [],
    ricochetCards: [],
    ricochetCount: 0,
    autoMatchedSets: [],
    bonusPoints: 0,
    bonusMoney: 0,
    bonusTime: 0,
    bonusHealing: 0,
    bonusHints: 0,
    bonusCoins: 0,
    boardGrowth: 0,
    notifications: [],
    timeGainTriggered: false,
  };

  const rand = rng ?? Math.random;
  let curAccum: ProcAccumulatorState | undefined = procAccum;
  const rollProc = (channel: string, pct: number): boolean => {
    if (curAccum !== undefined && shouldUseEntropy(pct)) {
      const rolled = rollEntropyProc(curAccum, channel, pct, rand);
      curAccum = rolled.nextState;
      return rolled.triggered;
    }
    return nextRandom(rng) * 100 < pct;
  };

  // Get player's effect caps (or use defaults)
  const playerCaps = playerStats.effectCaps;

  const capped = Object.fromEntries(
    EFFECT_CAP_TYPES.map(type => [type, getCappedStat(playerStats[getMainStatForCap(type)], type, playerCaps)])
  ) as Record<EffectCapType, number>;

  // Echo effect - MUST be processed FIRST to reserve the echo set before explosions
  // Only triggers on player matches (not on echoed matches) to prevent infinite loops;
  // suppressed when `skipEchoRoll` is set (Adventure Mode runs canonical `autoSet` Echoes in `run.ts`).
  if (!isEchoMatch && !skipEchoRoll && capped.echo > 0 && activeAttributes && rollProc('echo', capped.echo)) {
    // Find a valid set among remaining cards (only excluding matched cards at this point)
    const echoSet = findValidSet(board, matchedCards, activeAttributes);
    if (echoSet) {
      result.autoMatchedSets.push(echoSet);
      result.notifications.push('Echo!');

      // Check for Chain Reaction - chance for a second auto-match
      if (playerStats.chainReactionChance > 0 && nextRandom(rng) * 100 < playerStats.chainReactionChance) {
        // Exclude the first echo set too
        const excludedForSecond = [...matchedCards, ...echoSet];
        const secondEchoSet = findValidSet(board, excludedForSecond, activeAttributes);
        if (secondEchoSet) {
          result.autoMatchedSets.push(secondEchoSet);
          // Update notification to show chain reaction
          result.notifications[result.notifications.length - 1] = 'Chain Reaction!';
        }
      }
    }
  }

  // Collect all echo cards to exclude from explosions/lasers/ricochet
  const echoCardIds = new Set(result.autoMatchedSets.flat().map(c => c.id));

  // Explosive effect (Blast Powder): all-Circle matches roll once (`capped.explosion`%) to explode ALL touching cards
  if (capped.explosion > 0 && isAllCircleSet(matchedCards) && rollProc('explosion', capped.explosion)) {
    const adjIndices: number[] = [];
    const seen = new Set<number>();
    for (const matchedIndex of sortedMatchedIndices(board, matchedCards)) {
      for (const adjIndex of getAdjacentIndices(matchedIndex, board.length)) {
        if (seen.has(adjIndex)) continue;
        seen.add(adjIndex);
        const adjCard = board[adjIndex];
        if (!adjCard || matchedCards.some(mc => mc.id === adjCard.id) || echoCardIds.has(adjCard.id)) continue;
        adjIndices.push(adjIndex);
      }
    }
    for (const adjIndex of orderExplosionWaveIndices(adjIndices, board.length)) {
      result.explosiveCards.push(board[adjIndex]);
    }
    if (result.explosiveCards.length > 0) {
      result.bonusPoints += result.explosiveCards.length;
      result.bonusMoney += result.explosiveCards.length;
      result.notifications.push(`Explosion! +${result.explosiveCards.length}`);
    }
  }

  // Laser effect - each laser weapon rolls independently, scaled by capped.laser
  // so effectCaps.laser, Second Chance luck, weaponChanceScale.laser (Searchlight / Cascade Beam), and enemy counters all apply!
  const laserWeapons = weapons && weapons.length > 0
    ? weapons.filter(w => w.specialEffect === 'laser' && (w.effects.laserChance ?? 0) > 0)
    : [];
  if (laserWeapons.length > 0) {
    const rawLaserSum = laserWeapons.reduce((sum, w) => sum + (w.effects.laserChance || 0), 0);
    // Scale proportionally to capped.laser; when capped.laser <= 0 (zeroed/disabled by enemy counters or 0 stat), never fire.
    const laserScale = capped.laser > 0 && rawLaserSum > 0 ? capped.laser / rawLaserSum : 0;
    const laserCardIdSet = new Set<string>();
    let lasersActivated = 0;

    if (laserScale > 0) {
      laserWeapons.forEach(weapon => {
        const chance = Math.min(100, (weapon.effects.laserChance || 0) * laserScale);
        const channel = laserWeapons.length === 1 ? 'laser' : `laser:${weapon.id}`;
        if (chance > 0 && rollProc(channel, chance)) {
          // This laser fires! Get cards for this laser
          const thisLaserCards = getLaserCards(board, matchedCards, rng);
          thisLaserCards.forEach(card => {
            // Only add if not already exploded, already lasered, or part of echo set
            if (!result.explosiveCards.some(ec => ec.id === card.id) &&
                !laserCardIdSet.has(card.id) &&
                !echoCardIds.has(card.id)) {
              laserCardIdSet.add(card.id);
              result.laserCards.push(card);
            }
          });
          lasersActivated++;
        }
      });
    }

    result.laserCount = lasersActivated;
    if (lasersActivated > 0 && result.laserCards.length > 0) {
      result.bonusPoints += result.laserCards.length * 2;
      result.bonusMoney += result.laserCards.length;
      const laserText = lasersActivated > 1 ? `${lasersActivated}x Laser!` : 'Laser!';
      result.notifications.push(`${laserText} +${result.laserCards.length * 2}`);
    }
  } else if (capped.laser > 0 && rollProc('laser', capped.laser)) {
    // Fallback: single roll with combined chance (for backward compatibility or non-laser-tagged sources)
    result.laserCards = getLaserCards(board, matchedCards, rng);
    result.laserCards = result.laserCards.filter(
      lc => !result.explosiveCards.some(ec => ec.id === lc.id) && !echoCardIds.has(lc.id)
    );
    result.laserCount = 1;
    if (result.laserCards.length > 0) {
      result.bonusPoints += result.laserCards.length * 2;
      result.bonusMoney += result.laserCards.length;
      result.notifications.push(`Laser! +${result.laserCards.length * 2}`);
    }
  }

  // Ricochet effect - random chain destruction
  if (capped.ricochet > 0) {
    // Calculate ricochet after explosions and lasers to avoid double-destruction
    // Also exclude echo set cards
    const excludedCards = [
      ...result.explosiveCards,
      ...result.laserCards,
      ...result.autoMatchedSets.flat(),
    ];
    if (curAccum !== undefined && shouldUseEntropy(capped.ricochet)) {
      if (rollProc('ricochet', capped.ricochet)) {
        result.ricochetCards = getRicochetCards(
          board,
          matchedCards,
          excludedCards,
          101,
          playerStats.ricochetChainChance,
          rng
        );
      }
    } else {
      result.ricochetCards = getRicochetCards(
        board,
        matchedCards,
        excludedCards,
        capped.ricochet,
        playerStats.ricochetChainChance,  // Chain chance isn't capped (ricochet cap is for initial chance)
        rng
      );
    }

    result.ricochetCount = result.ricochetCards.length;

    if (result.ricochetCards.length > 0) {
      // Award +1 point per ricocheted card (similar to explosions)
      result.bonusPoints += result.ricochetCards.length;
      result.bonusMoney += result.ricochetCards.length;

      const chainText = result.ricochetCards.length > 1
        ? `Ricochet x${result.ricochetCards.length}!`
        : 'Ricochet!';
      result.notifications.push(chainText);
    }
  }

  // Fire spread effect - all-Orange matches roll once to ignite EVERY touching surviving card in rising wildfire order
  if (capped.fire > 0 && isAllOrangeSet(matchedCards)) {
    const destroyedCollateralIds = new Set<string>([
      ...result.explosiveCards.map(c => c.id),
      ...result.laserCards.map(c => c.id),
      ...result.ricochetCards.map(c => c.id),
      ...result.autoMatchedSets.flat().map(c => c.id),
    ]);
    const fireTriggered =
      curAccum !== undefined && shouldUseEntropy(capped.fire)
        ? rollProc('fire', capped.fire)
        : nextRandom(rng) * 100 < capped.fire;
    if (fireTriggered) {
      const adjIndices: number[] = [];
      const seen = new Set<number>();
      for (const matchedIndex of sortedMatchedIndices(board, matchedCards)) {
        for (const adjIndex of getAdjacentIndices(matchedIndex, board.length)) {
          if (seen.has(adjIndex)) continue;
          seen.add(adjIndex);
          const adjCard = board[adjIndex];
          if (
            adjCard &&
            !adjCard.onFire &&
            !destroyedCollateralIds.has(adjCard.id) &&
            !isMatchedCardId(matchedCards, adjCard.id)
          ) {
            adjIndices.push(adjIndex);
          }
        }
      }
      result.fireCards = orderFireWaveIndices(adjIndices, board.length).map(idx => board[idx]);
    }
    if (result.fireCards.length > 0) {
      result.notifications.push(`Fire! ${result.fireCards.length} cards`);
    }
  }

  // Healing chance
  if (capped.healing > 0 && nextRandom(rng) * 100 < capped.healing) {
    result.bonusHealing = 1;
    result.notifications.push('+1 HP');
  }

  // Hint gain chance
  if (capped.hint > 0 && nextRandom(rng) * 100 < capped.hint) {
    result.bonusHints = 1;
    result.notifications.push('+1 Hint');
  }

  // Time gain chance - respects per-round trigger cap
  if (capped.timeGain > 0 && nextRandom(rng) * 100 < capped.timeGain) {
    // Check if we're under the trigger cap
    const canTrigger = !timeGainContext ||
      timeGainContext.triggersThisRound < timeGainContext.effectiveCap;

    if (canTrigger) {
      result.bonusTime = playerStats.timeGainAmount || 10;
      result.timeGainTriggered = true;
      result.notifications.push(`+${result.bonusTime}s`);
    }
    // If over cap, the roll happened but no time awarded
  }

  // Coin gain chance - handles stacking above 100%
  if (capped.coinGain > 0) {
    const totalChance = capped.coinGain;
    const guaranteedCoins = Math.floor(totalChance / 100);
    const remainingChance = totalChance % 100;

    // Add guaranteed coins
    result.bonusCoins += guaranteedCoins;

    // Roll for the remaining chance
    if (remainingChance > 0 && nextRandom(rng) * 100 < remainingChance) {
      result.bonusCoins += 1;
    }

    if (result.bonusCoins > 0) {
      result.notifications.push(`+${result.bonusCoins} Coins`);
    }
  }

  // Board growth chance
  if (capped.boardGrowth > 0 && nextRandom(rng) * 100 < capped.boardGrowth) {
    result.boardGrowth = playerStats.boardGrowthAmount || 1;
    result.notifications.push(`+${result.boardGrowth} Cards`);
  }

  // Bridge weapon cross-system triggers (non-cascading, player matches only)
  if (!isEchoMatch && weapons && weapons.some(w => w.specialEffect === 'bridge')) {
    if (!skipEchoRoll && result.timeGainTriggered && activeAttributes) {
      for (const b of rollBridgeEffects('onTimeGain', weapons, rng)) {
        if (b.effect === 'triggerEcho') {
          const excluded = [
            ...matchedCards,
            ...result.explosiveCards,
            ...result.laserCards,
            ...result.ricochetCards,
            ...result.autoMatchedSets.flat(),
          ];
          const bridgeEcho = findValidSet(board, excluded, activeAttributes);
          if (bridgeEcho) {
            result.autoMatchedSets.push(bridgeEcho);
            result.notifications.push(`${b.weaponName}: Echo!`);
          }
        }
      }
    }

    if (!skipEchoRoll && result.autoMatchedSets.length > 0) {
      for (const b of rollBridgeEffects('onEcho', weapons, rng)) {
        if (b.effect === 'fireCard') {
          const count = b.amount ?? 1;
          const busyIds = new Set([
            ...matchedCards.map(c => c.id),
            ...result.explosiveCards.map(c => c.id),
            ...result.laserCards.map(c => c.id),
            ...result.ricochetCards.map(c => c.id),
            ...result.autoMatchedSets.flat().map(c => c.id),
            ...result.fireCards.map(c => c.id),
          ]);
          const candidates = board.filter(c => !c.onFire && !busyIds.has(c.id));
          let addedCount = 0;
          for (let i = 0; i < count && candidates.length > 0; i++) {
            const pickIdx = Math.floor(nextRandom(rng) * candidates.length);
            const [picked] = candidates.splice(pickIdx, 1);
            busyIds.add(picked.id);
            result.fireCards.push(picked);
            addedCount += 1;
          }
          if (addedCount > 0) {
            result.notifications.push(`${b.weaponName}: Fire!`);
          }
        }
      }
    }

    // Soul Harvest (onDestruction): in Free Play (`!skipEchoRoll`), roll once PER destroyed card.
    // In Adventure Mode (`skipEchoRoll`), `fight.ts:destroyCards` and `run.ts` own all `onDestruction` bridge rolls.
    const destroyedCount =
      result.explosiveCards.length + result.laserCards.length + result.ricochetCards.length;
    if (!skipEchoRoll && destroyedCount > 0) {
      let totalHeal = 0;
      let lastWeaponName = '';
      for (let i = 0; i < destroyedCount; i++) {
        for (const b of rollBridgeEffects('onDestruction', weapons, rng)) {
          if (b.effect === 'heal') {
            totalHeal += b.amount ?? 1;
            lastWeaponName = b.weaponName;
          }
        }
      }
      if (totalHeal > 0) {
        result.bonusHealing += totalHeal;
        result.notifications.push(`${lastWeaponName}: +${totalHeal} HP`);
      }
    }

    // Fortune's Blessing (onCoinGain): in Adventure Mode (`skipEchoRoll`), `fight.ts:addCoins` owns all `onCoinGain` rolls.
    if (!skipEchoRoll && result.bonusCoins > 0) {
      for (const b of rollBridgeEffects('onCoinGain', weapons, rng)) {
        if (b.effect === 'gainHint') {
          const amt = b.amount ?? 1;
          result.bonusHints += amt;
          result.notifications.push(`${b.weaponName}: +${amt} Hint`);
        }
      }
    }
  }

  if (curAccum !== undefined) {
    result.nextProcAccum = curAccum;
  }

  return result;
};
