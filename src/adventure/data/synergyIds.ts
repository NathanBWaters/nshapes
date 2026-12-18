/**
 * Single Zero-Dependency Canonical Registry for the 30-Node Synergy Graph.
 *
 * Keep this file 100% pure TypeScript with ZERO React Native, Expo, Node,
 * Cloudflare, or `@/` alias imports so BOTH targets share the exact same list:
 *   - Solo & Adventure combat engine (`src/adventure/**`)
 *   - Starfall Summit 2P Co-Op client & Cloudflare Workers Durable Object
 *     (`src/coop/protocol.ts`, `workers/coop-room/**`)
 *   - Synergy Graph linter, FX morphs, bounties, and dev studios
 */

/** Canonical ordered list of all 30 Granular Synergy Graph nodes (20 Core + 10 Card Traits). */
export const SYNERGY_ATTR_IDS = [
  // ── 20 Core Mechanic Nodes ──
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
  'shields',
  'hints',
  'vitality',
  'max_hearts',
  'evolutions',
  // ── 10 Granular Card Trait Nodes ──
  'prism',
  'color_orange',
  'color_blue',
  'color_purple',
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

/** Legacy synergy node IDs migrated seamlessly to canonical `SynergyAttrId` keys. */
export type LegacySynergyAttrId = 'color_pink';

export const LEGACY_SYNERGY_ATTR_MAP: Readonly<Record<LegacySynergyAttrId, SynergyAttrId>> = {
  color_pink: 'color_purple',
};

export const isSynergyAttrId = (v: unknown): v is SynergyAttrId =>
  typeof v === 'string' && SYNERGY_ATTR_ID_SET.has(v);

export const isLegacySynergyAttrId = (v: unknown): v is LegacySynergyAttrId =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(LEGACY_SYNERGY_ATTR_MAP, v);

/**
 * Normalize a canonical or legacy synergy ID (`'color_pink'` -> `'color_purple'`).
 * Returns `null` for unknown/non-string values so serialized saves, Co-Op payloads,
 * and historical analytics records stay 100% backwards-compatible.
 */
export const normalizeSynergyId = (raw: unknown): SynergyAttrId | null => {
  if (typeof raw !== 'string') return null;
  if (SYNERGY_ATTR_ID_SET.has(raw)) return raw as SynergyAttrId;
  if (Object.prototype.hasOwnProperty.call(LEGACY_SYNERGY_ATTR_MAP, raw)) {
    return LEGACY_SYNERGY_ATTR_MAP[raw as LegacySynergyAttrId];
  }
  return null;
};

/** Create a zeroed 30-node Synergy counter map. */
export const createEmptySynergyCounters = (): SynergyCounters => {
  const out = {} as SynergyCounters;
  for (const id of SYNERGY_ATTR_IDS) out[id] = 0;
  return out;
};

/** Normalize any serialized synergy counter map, folding legacy `'color_pink'` into `'color_purple'`. */
export const normalizeSynergyCounters = (raw: unknown): SynergyCounters => {
  const out = createEmptySynergyCounters();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const id = normalizeSynergyId(key);
    if (id && typeof val === 'number' && Number.isFinite(val)) {
      out[id] = (out[id] ?? 0) + val;
    }
  }
  return out;
};

/** Create a 30-node Synergy counter map initialized for a starting board size (default 12). */
export const createInitialSynergyCounters = (boardSize = 12): SynergyCounters => {
  const out = createEmptySynergyCounters();
  out.field_size = Math.max(0, boardSize - 12);
  return out;
};
