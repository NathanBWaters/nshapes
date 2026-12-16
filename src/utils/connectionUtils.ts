import type { BoardConnection } from '../types';

export const arePositionsConnected = (
  connections: BoardConnection[],
  posA: number,
  posB: number
): boolean => {
  return connections.some(
    conn =>
      (conn.positionA === posA && conn.positionB === posB) ||
      (conn.positionA === posB && conn.positionB === posA)
  );
};

const getConnectedPositions = (
  connections: BoardConnection[],
  position: number
): number[] => {
  const connected: number[] = [];
  for (const conn of connections) {
    if (conn.positionA === position) {
      connected.push(conn.positionB);
    } else if (conn.positionB === position) {
      connected.push(conn.positionA);
    }
  }
  return connected;
};

export const getLinkedDestructionPositions = (
  connections: BoardConnection[],
  destroyedPosition: number,
  alreadyProcessed: Set<number> = new Set()
): number[] => {
  if (alreadyProcessed.has(destroyedPosition)) {
    return [];
  }

  alreadyProcessed.add(destroyedPosition);
  const directlyConnected = getConnectedPositions(connections, destroyedPosition);
  const allDestroyed: number[] = [];

  for (const pos of directlyConnected) {
    if (!alreadyProcessed.has(pos)) {
      allDestroyed.push(pos);
      const chainedDestruction = getLinkedDestructionPositions(connections, pos, alreadyProcessed);
      allDestroyed.push(...chainedDestruction);
    }
  }

  return allDestroyed;
};

export const selectPositionsToConnect = (
  matchedPositions: number[],
  existingConnections: BoardConnection[],
  boardSize?: number
): [number, number] | null => {
  if (matchedPositions.length < 2) return null;

  for (let i = 0; i < matchedPositions.length; i++) {
    for (let j = i + 1; j < matchedPositions.length; j++) {
      const posA = matchedPositions[i];
      const posB = matchedPositions[j];
      if (!arePositionsConnected(existingConnections, posA, posB)) {
        return [posA, posB];
      }
    }
  }

  // Fallback when all matched slots are already mutually linked: bridge one matched slot to an unconnected board slot
  if (boardSize !== undefined && boardSize >= 2) {
    for (const posA of matchedPositions) {
      for (let posB = 0; posB < boardSize; posB++) {
        if (posA === posB || arePositionsConnected(existingConnections, posA, posB)) continue;
        return [posA, posB];
      }
    }
  }

  return null;
};

/**
 * Pick a 3rd board slot to branch from `anchorSlots` (`[posA, posB]`) into a 3-card chain
 * (Neural Network). Prefers a slot not already in the anchor's connected component.
 */
export const selectBranchingConnection = (
  anchorSlots: readonly number[],
  existingConnections: BoardConnection[],
  boardSize: number,
  rand: () => number
): [number, number] | null => {
  if (anchorSlots.length === 0 || boardSize < 3) return null;
  const inComponent = new Set<number>();
  for (const s of anchorSlots) {
    if (!inComponent.has(s)) getLinkedDestructionPositions(existingConnections, s, inComponent);
  }
  const anchors = anchorSlots.filter(s => s >= 0 && s < boardSize);
  if (anchors.length === 0) return null;

  const outsideCandidates: [number, number][] = [];
  const insideCandidates: [number, number][] = [];
  for (const a of anchors) {
    for (let b = 0; b < boardSize; b++) {
      if (a === b || arePositionsConnected(existingConnections, a, b)) continue;
      if (!inComponent.has(b)) outsideCandidates.push([a, b]);
      else insideCandidates.push([a, b]);
    }
  }
  const pool = outsideCandidates.length > 0 ? outsideCandidates : insideCandidates;
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
  return pool[idx];
};

/**
 * Partition active board links into connected components (sorted by smallest slot index)
 * so the board renderer can assign one consistent high-contrast color per linked circuit.
 */
export const groupConnectionComponents = (
  connections: readonly BoardConnection[]
): { componentBySlot: Map<number, number>; componentOfConn: number[] } => {
  const componentBySlot = new Map<number, number>();
  const componentOfConn: number[] = [];
  if (connections.length === 0) return { componentBySlot, componentOfConn };

  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.has(r) && parent.get(r)! !== r) r = parent.get(r)!;
    let cur = x;
    while (parent.has(cur) && parent.get(cur)! !== r) {
      const next = parent.get(cur)!;
      parent.set(cur, r);
      cur = next;
    }
    return r;
  };
  const union = (a: number, b: number) => {
    if (!parent.has(a)) parent.set(a, a);
    if (!parent.has(b)) parent.set(b, b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) {
      if (ra < rb) parent.set(rb, ra);
      else parent.set(ra, rb);
    }
  };

  for (const c of connections) union(c.positionA, c.positionB);

  const roots = [...new Set([...parent.keys()].map(find))].sort((a, b) => a - b);
  const rootToIdx = new Map<number, number>();
  roots.forEach((r, i) => rootToIdx.set(r, i));

  for (const slot of parent.keys()) {
    componentBySlot.set(slot, rootToIdx.get(find(slot)) ?? 0);
  }
  for (const c of connections) {
    componentOfConn.push(rootToIdx.get(find(c.positionA)) ?? 0);
  }
  return { componentBySlot, componentOfConn };
};
