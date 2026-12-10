/**
 * Single Zero-Dependency Canonical Registry for the 31-Node Synergy Graph.
 *
 * Keep this file 100% pure TypeScript with ZERO React Native, Expo, Node,
 * Cloudflare, or `@/` alias imports so BOTH targets share the exact same list:
 *   - Solo & Adventure combat engine (`src/adventure/**`)
 *   - Starfall Summit 2P Co-Op client & Cloudflare Workers Durable Object
 *     (`src/coop/protocol.ts`, `workers/coop-room/**`)
 *   - Synergy Graph linter, FX morphs, bounties, and dev studios
 */

/** Canonical ordered list of all 31 Granular Synergy Graph nodes (21 Core + 10 Card Traits). */
export const SYNERGY_ATTR_IDS = [
  // ── 21 Core Mechanic Nodes ──
  'destruction',
  'board_wipe',
  'field_size',
  'board_power',
  'sticky',
  'marks',
  'burn',
  'links',
  'holo',
  'echoes',
  'parries',
  'streaks',
  'time',
  'hazards',
  'coins',
  'graces',
  'shields',
  'hints',
  'vitality',
  'max_hearts',
  'evolutions',
  // ── 10 Granular Card Trait Nodes ──
  'prism',
  'color_orange',
  'color_blue',
  'color_pink',
  'shape_circle',
  'shape_triangle',
  'shape_bolt',
  'number_diff',
  'number_same',
  'shading',
] as const;

export type SynergyAttrId = (typeof SYNERGY_ATTR_IDS)[number];

/** Live 30-node Synergy Graph counter ledger stored on `RunState.synergy` and shared in Co-Op. */
export type SynergyCounters = Record<SynergyAttrId, number>;

export const SYNERGY_ATTR_ID_SET: ReadonlySet<string> = new Set(SYNERGY_ATTR_IDS);

export const isSynergyAttrId = (v: unknown): v is SynergyAttrId =>
  typeof v === 'string' && SYNERGY_ATTR_ID_SET.has(v);

/** Create a zeroed 30-node Synergy counter map. */
export const createEmptySynergyCounters = (): SynergyCounters => {
  const out = {} as SynergyCounters;
  for (const id of SYNERGY_ATTR_IDS) out[id] = 0;
  return out;
};

/** Create a 30-node Synergy counter map initialized for a starting board size (default 12). */
export const createInitialSynergyCounters = (boardSize = 12): SynergyCounters => {
  const out = createEmptySynergyCounters();
  out.field_size = Math.max(0, boardSize - 12);
  return out;
};
