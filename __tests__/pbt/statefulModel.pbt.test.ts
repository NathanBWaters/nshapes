/**
 * PBT 2.0 — Stateful Model-Based Testing (`fc.commands` + `fc.modelRun`),
 * Deep-Freeze Immutability, State-Space Reachability Gate, Pure Determinism
 * & Zero-Wall-Clock Law, Replay / JSON Round-Trip Laws, and Metamorphic Combat Laws.
 */
import { deepFreeze } from './harness';

// ─── Shared Helpers & Constants ─────────────────────────────────────────────

const BOARD_MIN = 6;
const BOARD_MAX = 21;

// ─── 1. Stateful Model-Based Testing (`fc.commands` + `fc.modelRun`) ────────

describe('PBT 2.0 — Deep-Freeze Guard Self-Verification', () => {
  it('deepFreeze recursively freezes nested objects, arrays, Sets, and Maps while safely guarding cycles', () => {
    interface CyclicNode {
      label: string;
      items: { n: number }[];
      tags: Set<string>;
      lookup: Map<string, { score: number }>;
      self?: CyclicNode;
    }
    const root: CyclicNode = {
      label: 'root',
      items: [{ n: 1 }],
      tags: new Set(['alpha']),
      lookup: new Map([['k', { score: 10 }]]),
    };
    root.self = root;

    const frozen = deepFreeze(root);
    expect(frozen).toBe(root);
    expect(() => {
      frozen.label = 'mutated';
    }).toThrow(TypeError);
    expect(() => {
      frozen.items.push({ n: 2 });
    }).toThrow(TypeError);
    expect(() => {
      frozen.items[0].n = 99;
    }).toThrow(TypeError);
    expect(() => {
      frozen.tags.add('beta');
    }).toThrow(TypeError);
    expect(() => {
      frozen.tags.delete('alpha');
    }).toThrow(TypeError);
    expect(() => {
      frozen.lookup.set('x', { score: 1 });
    }).toThrow(TypeError);
    expect(() => {
      frozen.lookup.get('k')!.score = 20;
    }).toThrow(TypeError);
    // Read operations continue working cleanly
    expect(frozen.tags.has('alpha')).toBe(true);
    expect(frozen.lookup.get('k')?.score).toBe(10);
    expect(frozen.self).toBe(frozen);
  });
});
