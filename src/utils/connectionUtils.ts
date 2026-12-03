import type { BoardConnection } from '../types';

export const arePositionsConnected = (
  connections: BoardConnection[],
  posA: number,
  posB: number
): boolean => {
  const minPos = Math.min(posA, posB);
  const maxPos = Math.max(posA, posB);
  return connections.some(
    conn => conn.positionA === minPos && conn.positionB === maxPos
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
  existingConnections: BoardConnection[]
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

  return null;
};
