/**
 * Universal TrioEvo Game ID Resolver (`scripts/lib/fetchGameById.ts`).
 *
 * Accepts ANY short Game ID a player copies from the game:
 *  - PostHog `fight_id` (e.g. `1796739123456-483768846` or `game:1796739123456-483768846`)
 *  - PostHog event UUID (e.g. `a644ca82-d01d-4fa7-a76d-1573618b39b1`)
 *  - SocialHub 7-char `replayId` (e.g. `9JYBMKF`) or share URL (`https://trioevo.com/r/9JYBMKF`)
 *
 * Hydrates the fetched game into a full deterministic `DirectorRenderRequest`
 * ready for `analyzeMatchForDirector`, `scripts/fetch-game.ts`, and `scripts/director-cut.ts`.
 */
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import { BIOMES } from '../../src/adventure/data/biomes';
import { LEVELS, PRACTICE_LEVELS } from '../../src/adventure/data/levels';
import { foeDisplay } from '../../src/adventure/data/foes';
import { isEnemyRegistered } from '../../src/utils/enemyFactory';
import { resolveParrySpec } from '../../src/adventure/data/parry';
import { ascensionModifiers } from '../../src/spire/data/ascensions';
import type {
  AdventureSave,
  BiomeId,
  LevelDef,
  LevelHazards,
  ParrySpec,
  ScalingPassiveId,
} from '../../src/adventure/types';
import type { FightRecording } from '../../src/adventure/engine/replay';
import {
  normalizeDirectorDuration,
  type DirectorDurationSec,
  type DirectorRecordedMeta,
  type DirectorRenderRequest,
} from '../../src/director/protocol';
import type { SocialReplayResponse } from '../../src/social/protocol';
import { loadLocalEnv } from './loadEnv';

const DEFAULT_POSTHOG_HOST = 'https://us.posthog.com';
const DEFAULT_SOCIAL_API_BASE = 'https://api.trioevo.com';

const FIGHT_ID_RE = /^\d{10,16}-\d{1,12}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REPLAY_CODE_RE = /^[A-Za-z0-9]{5,12}$/;

const VALID_BIOMES = new Set<BiomeId>(BIOMES.map(b => b.id));
const ALL_LEVELS: readonly LevelDef[] = [...LEVELS, ...PRACTICE_LEVELS];
const LEVEL_BY_ID = new Map<string, LevelDef>(ALL_LEVELS.map(l => [l.id, l]));

export type ClassifiedGameId =
  | { kind: 'fight_id'; id: string }
  | { kind: 'posthog_uuid'; id: string }
  | { kind: 'social_replay'; id: string };

/** Classify a pasted TrioEvo Game ID, PostHog UUID, SocialHub replay code, or share URL. */
export function classifyGameId(rawInput: string): ClassifiedGameId | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Strip optional friendly prefixes like `game:`, `fight:`, `id:`, or `#`
  const unprefixed = trimmed.replace(/^(?:game|fight|id)\s*:\s*/i, '').replace(/^#/, '').trim();
  if (!unprefixed) return null;

  // 1. URL forms: https://trioevo.com/r/<ID>, /social/replay/<ID>, or ?replay=<ID>
  const urlMatch = /\/(?:r|social\/replay)\/([A-Za-z0-9_-]{5,16})(?:[/?#]|$)/i.exec(trimmed);
  if (urlMatch) {
    return { kind: 'social_replay', id: urlMatch[1].toUpperCase() };
  }
  try {
    const parsed = new URL(trimmed);
    const replayParam = parsed.searchParams.get('replay');
    if (replayParam && /^[A-Za-z0-9_-]{5,16}$/.test(replayParam.trim())) {
      return { kind: 'social_replay', id: replayParam.trim().toUpperCase() };
    }
    const fightParam = parsed.searchParams.get('fightId') ?? parsed.searchParams.get('gameId');
    if (fightParam && FIGHT_ID_RE.test(fightParam.trim())) {
      return { kind: 'fight_id', id: fightParam.trim() };
    }
  } catch {
    // not a URL
  }

  // 2. Canonical PostHog per-fight ID (`${timestampMs}-${seed}`)
  if (FIGHT_ID_RE.test(unprefixed)) {
    return { kind: 'fight_id', id: unprefixed };
  }

  // 3. PostHog event UUID
  if (UUID_RE.test(unprefixed)) {
    return { kind: 'posthog_uuid', id: unprefixed.toLowerCase() };
  }

  // 4. Short SocialHub replay code (standard 7 chars, e.g. `9JYBMKF`)
  if (REPLAY_CODE_RE.test(unprefixed)) {
    return { kind: 'social_replay', id: unprefixed.toUpperCase() };
  }

  return null;
}

function parseJsonMaybe<T>(raw: unknown): T | null {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function asFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number(raw);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function asBoolMaybe(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'string') {
    const lower = raw.trim().toLowerCase();
    if (lower === 'true' || lower === '1') return true;
    if (lower === 'false' || lower === '0') return false;
  }
  return null;
}

/** Scan recorded card references (`b0`..`b17`) to detect the minimum board size used during a fight. */
function inferMinBoardSizeFromRecording(rec: FightRecording): number {
  let maxSlot = -1;
  const visit = (v: unknown) => {
    if (typeof v === 'string') {
      const m = /^@?b(\d+)$/.exec(v);
      if (m) maxSlot = Math.max(maxSlot, Number(m[1]));
      return;
    }
    if (Array.isArray(v)) {
      for (const item of v) visit(item);
      return;
    }
    if (v && typeof v === 'object') {
      for (const val of Object.values(v as Record<string, unknown>)) visit(val);
    }
  };
  for (const act of rec.actions ?? []) {
    if ('a' in act) visit(act.a);
  }
  if (maxSlot >= 15) return 18;
  if (maxSlot >= 12) return 15;
  return 12;
}

/** Reconstruct a Starfall Summit `LevelDef` from a PostHog `fight_ended` properties map. */
function buildSpireLevelFromPostHogProps(
  p: Record<string, unknown>,
  rec: FightRecording,
): LevelDef {
  const levelId = typeof p.level_id === 'string' && p.level_id.trim() ? p.level_id.trim() : 'spire-1-1';
  const foeName =
    (typeof p.foe === 'string' && p.foe.trim()) ||
    (typeof p.level_name === 'string' && p.level_name.trim()) ||
    'Summit Foe';
  const act = Math.max(1, Math.round(asFiniteNumber(p.spire_act) ?? 1));
  const ascension = Math.max(0, Math.round(asFiniteNumber(p.spire_ascension) ?? 0));
  const nodeKind =
    p.spire_node_kind === 'boss' || p.spire_node_kind === 'elite' || p.spire_node_kind === 'skirmish'
      ? p.spire_node_kind
      : asBoolMaybe(p.boss)
        ? 'boss'
        : 'skirmish';

  const srcLevel = ALL_LEVELS.find(l => l.foes.some(f => f.enemy === foeName || f.name === foeName));
  const srcFoe = srcLevel?.foes.find(f => f.enemy === foeName || f.name === foeName) ?? {
    enemy: isEnemyRegistered(foeName) ? foeName : 'Raging Bear',
    name: foeName,
    hp: Math.max(1, Math.round(asFiniteNumber(p.foe_max_hp) ?? 1000)),
    taunt: '',
  };

  const explicitBoardSize = asFiniteNumber(p.spire_board_size);
  const inferredMinBoard = inferMinBoardSizeFromRecording(rec);
  const resolvedBoardSize = Math.max(
    inferredMinBoard,
    explicitBoardSize !== null ? Math.round(explicitBoardSize) : nodeKind === 'boss' || act >= 3 ? 15 : 12,
  );

  const rawBiome = typeof p.spire_biome === 'string' ? (p.spire_biome.trim() as BiomeId) : null;
  const resolvedBiome: BiomeId =
    rawBiome && VALID_BIOMES.has(rawBiome) ? rawBiome : srcLevel?.biome ?? 'canyon';

  const resolvedTimer = Math.max(
    30,
    Math.round(asFiniteNumber(p.spire_timer_sec) ?? (nodeKind === 'boss' ? 155 : 120)),
  );
  const resolvedHearts = Math.max(
    1,
    Math.round(asFiniteNumber(p.spire_base_max_hearts) ?? asFiniteNumber(p.max_hearts) ?? 3),
  );
  const resolvedShadingSurge = asBoolMaybe(p.spire_shading_surge) ?? act >= 2;
  const parsedHazards = parseJsonMaybe<LevelHazards>(p.spire_hazards);
  const parsedParry = parseJsonMaybe<ParrySpec>(p.spire_parry);

  let resolvedParry: ParrySpec | undefined;
  if (parsedParry) {
    resolvedParry = parsedParry;
  } else if (p.spire_parry !== null && srcLevel) {
    const srcParry = resolveParrySpec(srcLevel, srcFoe);
    if (srcParry) {
      const asc = ascensionModifiers(ascension);
      resolvedParry = {
        ...srcParry,
        cooldownMs: Math.max(8000, Math.round(srcParry.cooldownMs * asc.parrySpeedScale)),
        windupMs: Math.max(10500, Math.round(srcParry.windupMs * asc.parrySpeedScale)),
        penalty: srcParry.penalty === 'time' ? 'time' : 'heart',
      };
    }
  }

  const rawDiff = asFiniteNumber(p.spire_difficulty);
  const difficulty = (
    rawDiff !== null && rawDiff >= 1 && rawDiff <= 5
      ? Math.round(rawDiff)
      : Math.min(5, Math.max(1, act + (nodeKind === 'boss' ? 2 : nodeKind === 'elite' ? 1 : 0)))
  ) as 1 | 2 | 3 | 4 | 5;

  const extraEvoDur = Math.max(0, Math.round(asFiniteNumber(p.spire_extra_evo_duration_ms) ?? 0));
  const extraEvoCharge = Math.max(0, Math.round(asFiniteNumber(p.spire_extra_evo_charge_bonus) ?? 0));
  const startingHints = asFiniteNumber(p.spire_starting_hints);
  const startingGraces = asFiniteNumber(p.spire_starting_graces);

  return {
    id: levelId,
    biome: resolvedBiome,
    name: (typeof p.level_name === 'string' && p.level_name.trim()) || foeName,
    introduces: 'timer',
    rules: {
      attributes: ['shape', 'color', 'number'],
      boardSize: resolvedBoardSize,
      timer: resolvedTimer,
      hearts: resolvedHearts,
      ...(startingHints !== null ? { startingHints: Math.round(startingHints) } : {}),
      ...(startingGraces !== null ? { startingGraces: Math.round(startingGraces) } : {}),
      shadingSurge: resolvedShadingSurge,
      ...(parsedHazards ? { hazards: parsedHazards } : {}),
      ...(extraEvoDur > 0 ? { extraEvolutionDurationMs: extraEvoDur } : {}),
      ...(extraEvoCharge > 0 ? { extraEvolutionChargeBonus: extraEvoCharge } : {}),
    },
    foes: [
      {
        ...srcFoe,
        hp: Math.max(1, Math.round(asFiniteNumber(p.foe_max_hp) ?? srcFoe.hp)),
        ...(resolvedParry ? { parry: resolvedParry } : {}),
      },
    ],
    challenge: { kind: 'noMistakes' },
    coinMultiplier: 1 + act * 0.35,
    difficulty,
    rewards: { star1: { coins: 0 }, star2: { coins: 0 }, star3: { coins: 0 } },
    isBoss: nodeKind === 'boss',
    ...(nodeKind === 'elite' ? { isElite: true } : {}),
  };
}

/** Pure converter: PostHog `fight_ended` event -> hydrated `DirectorRenderRequest`. */
export function buildDirectorRequestFromPostHogEvent(
  event: {
    uuid?: string;
    timestamp?: string;
    properties: Record<string, unknown>;
  },
  overrides: {
    durationSec?: DirectorDurationSec;
    fps?: 30 | 60;
    offline?: boolean;
  } = {},
): DirectorRenderRequest {
  const p = event.properties ?? {};
  const recording = parseJsonMaybe<FightRecording>(p.recording);
  const save = parseJsonMaybe<AdventureSave>(p.save);
  if (!recording || !Array.isArray(recording.actions) || !save) {
    throw new Error(
      `PostHog fight "${String(p.fight_id ?? event.uuid ?? 'unknown')}" is missing a replayable recording or save payload.`,
    );
  }

  const rawMode = typeof p.mode === 'string' ? p.mode.trim().toLowerCase() : 'adventure';
  const levelId = typeof p.level_id === 'string' && p.level_id.trim() ? p.level_id.trim() : '1-1';
  const isSpire = rawMode === 'spire' || rawMode === 'summit' || levelId.startsWith('spire-');
  const mode = isSpire ? 'summit' : 'adventure';

  const levelDef: LevelDef | null = isSpire
    ? buildSpireLevelFromPostHogProps(p, recording)
    : (LEVEL_BY_ID.get(levelId) ?? null);

  const fighter =
    (typeof p.fighter === 'string' && p.fighter.trim()) ||
    save.selectedFighter ||
    'Orange Tabby';
  const foeName =
    (typeof p.foe === 'string' && p.foe.trim()) ||
    levelDef?.foes[0]?.name ||
    levelDef?.foes[0]?.enemy ||
    levelId;
  const outcome = typeof p.outcome === 'string' ? p.outcome.trim().toLowerCase() : 'won';
  const won = outcome === 'won' || outcome === 'survived';

  const weaponLevelsObj = parseJsonMaybe<Record<string, number>>(p.spire_weapon_levels) ?? {};
  const equippedEvosObj =
    parseJsonMaybe<Record<string, string>>(p.equipped_evolutions) ?? save.equippedEvolutions ?? {};
  const rawWeapons =
    parseJsonMaybe<string[]>(p.weapons) ??
    (Array.isArray(p.weapons) ? (p.weapons as string[]) : save.charms ?? []);
  const parsedSkillNodes = parseJsonMaybe<unknown>(p.skill_nodes);
  const saveSkillNodesRaw = save.skillNodes as unknown;
  const saveSkillNodesForFighter: string[] = Array.isArray(saveSkillNodesRaw)
    ? (saveSkillNodesRaw as string[])
    : saveSkillNodesRaw && typeof saveSkillNodesRaw === 'object'
      ? ((saveSkillNodesRaw as Record<string, string[] | undefined>)[fighter] ?? [])
      : [];
  const skillNodes: string[] = Array.isArray(parsedSkillNodes)
    ? (parsedSkillNodes as string[])
    : Array.isArray(p.skill_nodes)
      ? (p.skill_nodes as string[])
      : saveSkillNodesForFighter;

  const scalingPassiveRaw =
    (typeof p.spire_scaling_passive === 'string' && p.spire_scaling_passive.trim()) ||
    (save.activeScalingPassives?.[fighter as keyof typeof save.activeScalingPassives] as
      | ScalingPassiveId
      | undefined) ||
    undefined;

  const fightId =
    (typeof p.fight_id === 'string' && p.fight_id.trim()) ||
    (typeof event.uuid === 'string' && event.uuid.trim()) ||
    'GAME';

  const act = asFiniteNumber(p.spire_act);
  const floor = asFiniteNumber(p.spire_floor);
  const ascension = asFiniteNumber(p.spire_ascension);
  const parries = asFiniteNumber(p.parries);
  const perfectParries = asFiniteNumber(p.perfect_parries);
  const evolutions = asFiniteNumber(p.evolutions);

  const recordedMeta: DirectorRecordedMeta = {
    ...(event.uuid ? { posthogUuid: event.uuid } : {}),
    ...(floor !== null ? { floor: Math.round(floor) } : {}),
    ...(act !== null ? { act: Math.round(act) } : {}),
    ...(typeof p.spire_node_kind === 'string' ? { nodeKind: p.spire_node_kind } : {}),
    ...(parries !== null ? { parries: Math.round(parries) } : {}),
    ...(perfectParries !== null ? { perfectParries: Math.round(perfectParries) } : {}),
    ...(evolutions !== null ? { evolutionsTriggered: Math.round(evolutions) } : {}),
    ...(scalingPassiveRaw ? { scalingPassive: scalingPassiveRaw } : {}),
    ...(Object.keys(weaponLevelsObj).length > 0 ? { spireWeaponLevels: weaponLevelsObj } : {}),
  };

  const foeMeta = foeDisplay(
    levelDef?.foes[0] ?? {
      enemy: isEnemyRegistered(foeName) ? foeName : undefined,
      name: foeName,
      hp: 100,
    },
  );
  const displayName =
    (typeof p.player_code === 'string' && p.player_code.trim()) || 'Player';

  return {
    replayBundle: {
      recordingJson: JSON.stringify(recording),
      saveSnapshotJson: JSON.stringify(save),
      ...(levelDef ? { levelSnapshotJson: JSON.stringify(levelDef) } : {}),
    },
    replayId: fightId,
    displayName,
    mode,
    stars: Math.max(0, Math.min(3, Math.round(asFiniteNumber(p.stars) ?? (won ? 3 : 0)))),
    won,
    stats: {
      dpm: Math.round(asFiniteNumber(p.dpm) ?? 0),
      clearMs: Math.round(asFiniteNumber(p.duration_ms) ?? 0),
      biggestHit: Math.round(asFiniteNumber(p.biggest_hit) ?? 0),
      totalDamage: Math.round(asFiniteNumber(p.damage) ?? 0),
      matches: Math.round(asFiniteNumber(p.sets) ?? 0),
      mistakes: Math.round(asFiniteNumber(p.mistakes) ?? 0),
      stars: Math.max(0, Math.min(3, Math.round(asFiniteNumber(p.stars) ?? (won ? 3 : 0)))),
      victory: won,
      ...(floor !== null ? { floorsCleared: Math.round(floor) } : {}),
      ...(act !== null ? { act: Math.round(act) } : {}),
      ...(ascension !== null ? { ascension: Math.round(ascension) } : {}),
    },
    build: {
      fighter,
      weapons: rawWeapons.map(id => ({
        id,
        level: Math.max(1, Math.round(weaponLevelsObj[id] ?? 1)),
        ...(equippedEvosObj[id] ? { evolutionId: equippedEvosObj[id] } : {}),
      })),
      skillNodes,
      levelId,
      levelName:
        (typeof p.level_name === 'string' && p.level_name.trim()) ||
        (isSpire && act !== null && floor !== null
          ? `${foeName} · Act ${Math.round(act)} Floor ${Math.round(floor)}`
          : levelDef?.name ?? foeName),
      foeName,
      ...(foeMeta?.icon ? { foeIcon: foeMeta.icon } : {}),
      ...(act !== null ? { act: Math.round(act) } : {}),
      ...(floor !== null ? { floorsCleared: Math.round(floor) } : {}),
      ...(ascension !== null ? { ascension: Math.round(ascension) } : {}),
    },
    wardrobe: null,
    durationSec: normalizeDirectorDuration(overrides.durationSec ?? 60),
    ...(overrides.fps ? { fps: overrides.fps } : {}),
    recordedMeta,
    offlineFallback: Boolean(overrides.offline),
  };
}

export interface FetchGameByIdOptions {
  apiBaseUrl?: string;
  posthogApiKey?: string;
  posthogHost?: string;
  posthogProjectId?: number;
  durationSec?: DirectorDurationSec;
  fps?: 30 | 60;
  offline?: boolean;
  fetchImpl?: typeof fetch;
}

export interface FetchedGameResult {
  source: 'posthog' | 'social';
  id: string;
  kind: ClassifiedGameId['kind'];
  request: DirectorRenderRequest;
  timestamp?: string;
  appVersion?: string;
}

/** Query PostHog HogQL for a single `fight_ended` event by `fight_id` or event `uuid`. */
export async function fetchGameFromPostHogById(
  id: string,
  kind: 'fight_id' | 'posthog_uuid',
  options: FetchGameByIdOptions = {},
): Promise<FetchedGameResult> {
  loadLocalEnv();
  const apiKey = options.posthogApiKey ?? process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      `Game ID "${id}" is a PostHog fight ID, but POSTHOG_PERSONAL_API_KEY is not set in .env.local.`,
    );
  }
  const host = (options.posthogHost ?? process.env.POSTHOG_API_HOST ?? DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');
  const projectId = options.posthogProjectId ?? POSTHOG_PROJECT_ID;
  const fetcher = options.fetchImpl ?? globalThis.fetch;

  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const whereClause =
    kind === 'fight_id'
      ? `toString(properties.fight_id) = '${safeId}'`
      : `toString(uuid) = '${safeId}'`;

  const query = `
    SELECT toString(uuid) AS uuid, toString(timestamp) AS ts, properties
    FROM events
    WHERE event = 'fight_ended' AND ${whereClause}
    ORDER BY length(toString(properties.recording)) DESC, timestamp DESC
    LIMIT 1
  `;

  const res = await fetcher(`${host}/api/projects/${projectId}/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: { kind: 'HogQLQuery', query } }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`PostHog lookup failed for Game ID "${id}" (${res.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await res.json()) as { results?: unknown[][] };
  const row = data.results?.[0];
  if (!row || row.length < 3) {
    throw new Error(
      `Game ID "${id}" was not found in PostHog yet. (If the fight just finished, wait a few seconds for event ingestion and retry.)`,
    );
  }

  const uuid = String(row[0] ?? '');
  const timestamp = String(row[1] ?? '');
  const rawProps = typeof row[2] === 'string' ? (JSON.parse(row[2]) as Record<string, unknown>) : (row[2] as Record<string, unknown>);
  const request = buildDirectorRequestFromPostHogEvent(
    { uuid, timestamp, properties: rawProps },
    {
      durationSec: options.durationSec,
      fps: options.fps,
      offline: options.offline,
    },
  );

  return {
    source: 'posthog',
    id,
    kind,
    request,
    timestamp,
    appVersion: typeof rawProps.app_version === 'string' ? rawProps.app_version : undefined,
  };
}

/** Resolve any TrioEvo Game ID (`fight_id`, PostHog UUID, SocialHub `replayId`, or share URL) into a hydrated `DirectorRenderRequest`. */
export async function fetchGameById(
  rawInput: string,
  options: FetchGameByIdOptions = {},
): Promise<FetchedGameResult> {
  const classified = classifyGameId(rawInput);
  if (!classified) {
    throw new Error(
      `Unrecognized TrioEvo Game ID "${rawInput}". Expected a fight ID (e.g. 1796739123456-483768846), replay code (e.g. 9JYBMKF), PostHog UUID, or https://trioevo.com/r/<id>.`,
    );
  }

  if (classified.kind === 'fight_id' || classified.kind === 'posthog_uuid') {
    return fetchGameFromPostHogById(classified.id, classified.kind, options);
  }

  const apiBase = (options.apiBaseUrl ?? process.env.TRIOEVO_API_BASE_URL ?? DEFAULT_SOCIAL_API_BASE).replace(/\/+$/, '');
  const fetcher = options.fetchImpl ?? globalThis.fetch;
  const fetchUrl = `${apiBase}/social/replay/${encodeURIComponent(classified.id)}`;
  const res = await fetcher(fetchUrl, { method: 'GET' });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `Failed to fetch replay ${classified.id} from ${fetchUrl} (${res.status}): ${errText.slice(0, 160)}`,
    );
  }
  const social = (await res.json()) as Partial<SocialReplayResponse> & {
    recordedMeta?: DirectorRecordedMeta | null;
  };
  if (!social.replayBundle?.recordingJson || !social.replayBundle?.saveSnapshotJson) {
    throw new Error(`Replay ${classified.id} does not include a full deterministic replayBundle.`);
  }

  return {
    source: 'social',
    id: classified.id,
    kind: 'social_replay',
    request: {
      replayBundle: social.replayBundle,
      replayId: social.replayId ?? classified.id,
      displayName: social.displayName,
      mode: social.mode === 'summit' ? 'summit' : 'adventure',
      stars: social.stats?.stars,
      won: social.stats?.victory,
      stats: social.stats,
      build: social.build,
      wardrobe: social.appearance?.wardrobe ?? null,
      durationSec: normalizeDirectorDuration(options.durationSec ?? 60),
      ...(options.fps ? { fps: options.fps } : {}),
      recordedMeta: social.recordedMeta ?? null,
      offlineFallback: Boolean(options.offline),
    },
    appVersion: social.appVersion,
  };
}
