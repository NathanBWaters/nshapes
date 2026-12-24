import type { BoardConnection } from '../types';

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
