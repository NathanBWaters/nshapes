/**
 * Universal TrioEvo Game ID Resolver (`scripts/lib/fetchGameById.ts`).
 * Resolves PostHog `fight_id`, PostHog UUID, SocialHub `replayId`, or share URLs into `DirectorRenderRequest`.
 */
import { POSTHOG_PROJECT_ID } from '../../src/analytics/config';
import { BIOMES } from '../../src/adventure/data/biomes';
import { LEVELS, PRACTICE_LEVELS } from '../../src/adventure/data/levels';
import { foeDisplay } from '../../src/adventure/data/foes';
import { isEnemyRegistered } from '../../src/utils/enemyFactory';
import { resolveParrySpec } from '../../src/adventure/data/parry';
import { ascensionModifiers } from '../../src/spire/data/ascensions';
import type { AdventureSave, BiomeId, LevelDef, LevelHazards, ParrySpec } from '../../src/adventure/types';
import type { FightRecording } from '../../src/adventure/engine/replay';
import { normalizeDirectorDuration, type DirectorDurationSec, type DirectorRecordedMeta, type DirectorRenderRequest } from '../../src/director/protocol';
import type { SocialReplayResponse } from '../../src/social/protocol';
import { loadLocalEnv } from './loadEnv';
import { runHogql } from './posthogFetch';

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
  const unprefixed = trimmed.replace(/^(?:game|fight|id)\s*:\s*/i, '').replace(/^#/, '').trim();
  if (!unprefixed) return null;

  const urlMatch = /\/(?:r|social\/replay)\/([A-Za-z0-9_-]{5,16})(?:[/?#]|$)/i.exec(trimmed);
  if (urlMatch) return { kind: 'social_replay', id: urlMatch[1].toUpperCase() };
  try {
    const sp = new URL(trimmed).searchParams;
    const replayParam = sp.get('replay')?.trim();
    if (replayParam && /^[A-Za-z0-9_-]{5,16}$/.test(replayParam)) return { kind: 'social_replay', id: replayParam.toUpperCase() };
    const fightParam = (sp.get('fightId') ?? sp.get('gameId'))?.trim();
    if (fightParam && FIGHT_ID_RE.test(fightParam)) return { kind: 'fight_id', id: fightParam };
  } catch { /* not a URL */ }

  if (FIGHT_ID_RE.test(unprefixed)) return { kind: 'fight_id', id: unprefixed };
  if (UUID_RE.test(unprefixed)) return { kind: 'posthog_uuid', id: unprefixed.toLowerCase() };
  if (REPLAY_CODE_RE.test(unprefixed)) return { kind: 'social_replay', id: unprefixed.toUpperCase() };
  return null;
}

const trimStr = (raw: unknown): string | null => (typeof raw === 'string' && raw.trim() ? raw.trim() : null);
const parseJsonMaybe = <T,>(raw: unknown): T | null => {
  if (raw && typeof raw === 'object') return raw as T;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try { return JSON.parse(raw) as T; } catch { return null; }
};
const asNum = (raw: unknown): number | null => {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : null;
};
const asInt = (raw: unknown): number | undefined => { const n = asNum(raw); return n !== null ? Math.round(n) : undefined; };
const asBool = (raw: unknown): boolean | null =>
  typeof raw === 'boolean' ? raw : typeof raw === 'string' ? (/^(?:true|1)$/i.test(raw.trim()) ? true : /^(?:false|0)$/i.test(raw.trim()) ? false : null) : null;
const compact = <T extends Record<string, unknown>>(obj: T): T =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as T;

function inferMinBoardSizeFromRecording(rec: FightRecording): number {
  let maxSlot = -1;
  const visit = (v: unknown) => {
    if (typeof v === 'string') { const m = /^@?b(\d+)$/.exec(v); if (m) maxSlot = Math.max(maxSlot, Number(m[1])); }
    else if (Array.isArray(v)) v.forEach(visit);
    else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach(visit);
  };
  for (const act of rec.actions ?? []) if ('a' in act) visit(act.a);
  return maxSlot >= 15 ? 18 : maxSlot >= 12 ? 15 : 12;
}

function buildSpireLevelFromPostHogProps(p: Record<string, unknown>, rec: FightRecording): LevelDef {
  const levelId = trimStr(p.level_id) ?? 'spire-1-1';
  const foeName = trimStr(p.foe) ?? trimStr(p.level_name) ?? 'Summit Foe';
  const act = Math.max(1, asInt(p.spire_act) ?? 1);
  const ascension = Math.max(0, asInt(p.spire_ascension) ?? 0);
  const nodeKind = p.spire_node_kind === 'boss' || p.spire_node_kind === 'elite' || p.spire_node_kind === 'skirmish'
    ? p.spire_node_kind : asBool(p.boss) ? 'boss' : 'skirmish';

  const srcLevel = ALL_LEVELS.find(l => l.foes.some(f => f.enemy === foeName || f.name === foeName));
  const srcFoe = srcLevel?.foes.find(f => f.enemy === foeName || f.name === foeName) ?? {
    enemy: isEnemyRegistered(foeName) ? foeName : 'Raging Bear', name: foeName, hp: Math.max(1, asInt(p.foe_max_hp) ?? 1000), taunt: '',
  };
  const boardSize = Math.max(inferMinBoardSizeFromRecording(rec), asInt(p.spire_board_size) ?? (nodeKind === 'boss' || act >= 3 ? 15 : 12));
  const rawBiome = trimStr(p.spire_biome) as BiomeId | null;
  const biome: BiomeId = rawBiome && VALID_BIOMES.has(rawBiome) ? rawBiome : srcLevel?.biome ?? 'canyon';

  let parry = parseJsonMaybe<ParrySpec>(p.spire_parry) ?? undefined;
  if (!parry && p.spire_parry !== null && srcLevel) {
    const srcParry = resolveParrySpec(srcLevel, srcFoe);
    if (srcParry) {
      const asc = ascensionModifiers(ascension);
      parry = { ...srcParry, cooldownMs: Math.max(8000, Math.round(srcParry.cooldownMs * asc.parrySpeedScale)), windupMs: Math.max(10500, Math.round(srcParry.windupMs * asc.parrySpeedScale)), penalty: srcParry.penalty === 'time' ? 'time' : 'heart' };
    }
  }
  const rawDiff = asInt(p.spire_difficulty);
  const difficulty = (rawDiff !== undefined && rawDiff >= 1 && rawDiff <= 5 ? rawDiff : Math.min(5, Math.max(1, act + (nodeKind === 'boss' ? 2 : nodeKind === 'elite' ? 1 : 0)))) as 1 | 2 | 3 | 4 | 5;
  const extraEvoDur = Math.max(0, asInt(p.spire_extra_evo_duration_ms) ?? 0);
  const extraEvoCharge = Math.max(0, asInt(p.spire_extra_evo_charge_bonus) ?? 0);

  return {
    id: levelId, biome, name: trimStr(p.level_name) ?? foeName, introduces: 'timer',
    rules: compact({
      attributes: ['shape', 'color', 'number'] as LevelDef['rules']['attributes'], boardSize,
      timer: Math.max(30, asInt(p.spire_timer_sec) ?? (nodeKind === 'boss' ? 155 : 120)),
      hearts: Math.max(1, asInt(p.spire_base_max_hearts) ?? asInt(p.max_hearts) ?? 3),
      startingHints: asInt(p.spire_starting_hints),
      shadingSurge: asBool(p.spire_shading_surge) ?? act >= 2,
      hazards: parseJsonMaybe<LevelHazards>(p.spire_hazards) ?? undefined,
      extraEvolutionDurationMs: extraEvoDur > 0 ? extraEvoDur : undefined,
      extraEvolutionChargeBonus: extraEvoCharge > 0 ? extraEvoCharge : undefined,
    }),
    foes: [{ ...srcFoe, hp: Math.max(1, asInt(p.foe_max_hp) ?? srcFoe.hp), ...(parry ? { parry } : {}) }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 1 + act * 0.35, difficulty,
    rewards: { star1: { coins: 0 }, star2: { coins: 0 }, star3: { coins: 0 } },
    isBoss: nodeKind === 'boss', ...(nodeKind === 'elite' ? { isElite: true } : {}),
  };
}

/** Pure converter: PostHog `fight_ended` event -> hydrated `DirectorRenderRequest`. */
export function buildDirectorRequestFromPostHogEvent(
  event: { uuid?: string; timestamp?: string; properties: Record<string, unknown> },
  overrides: { durationSec?: DirectorDurationSec; fps?: 30 | 60; offline?: boolean } = {},
): DirectorRenderRequest {
  const p = event.properties ?? {};
  const recording = parseJsonMaybe<FightRecording>(p.recording);
  const save = parseJsonMaybe<AdventureSave>(p.save);
  if (!recording || !Array.isArray(recording.actions) || !save) {
    throw new Error(`PostHog fight "${String(p.fight_id ?? event.uuid ?? 'unknown')}" is missing a replayable recording or save payload.`);
  }

  const rawMode = (trimStr(p.mode) ?? 'adventure').toLowerCase();
  const levelId = trimStr(p.level_id) ?? '1-1';
  const isSpire = rawMode === 'spire' || rawMode === 'summit' || levelId.startsWith('spire-');
  const levelDef = isSpire ? buildSpireLevelFromPostHogProps(p, recording) : (LEVEL_BY_ID.get(levelId) ?? null);
  const fighter = trimStr(p.fighter) ?? save.selectedFighter ?? 'Orange Tabby';
  const foeName = trimStr(p.foe) ?? levelDef?.foes[0]?.name ?? levelDef?.foes[0]?.enemy ?? levelId;
  const outcome = (trimStr(p.outcome) ?? 'won').toLowerCase();
  const won = outcome === 'won' || outcome === 'survived';
  const stars = Math.max(0, Math.min(3, asInt(p.stars) ?? (won ? 3 : 0)));
  const weaponLevels = parseJsonMaybe<Record<string, number>>(p.spire_weapon_levels) ?? {};
  const equippedEvos = parseJsonMaybe<Record<string, string>>(p.equipped_evolutions) ?? save.equippedEvolutions ?? {};
  const rawWeapons = parseJsonMaybe<string[]>(p.weapons) ?? (Array.isArray(p.weapons) ? (p.weapons as string[]) : save.charms ?? []);
  const act = asInt(p.spire_act), floor = asInt(p.spire_floor), ascension = asInt(p.spire_ascension);

  const recordedMeta: DirectorRecordedMeta = compact({
    posthogUuid: event.uuid || undefined, floor, act,
    nodeKind: typeof p.spire_node_kind === 'string' ? p.spire_node_kind : undefined,
    parries: asInt(p.parries), perfectParries: asInt(p.perfect_parries), evolutionsTriggered: asInt(p.evolutions),
    spireWeaponLevels: Object.keys(weaponLevels).length ? weaponLevels : undefined,
  });
  const foeMeta = foeDisplay(levelDef?.foes[0] ?? { enemy: isEnemyRegistered(foeName) ? foeName : undefined, name: foeName, hp: 100 });

  return {
    replayBundle: compact({
      recordingJson: JSON.stringify(recording), saveSnapshotJson: JSON.stringify(save),
      levelSnapshotJson: levelDef ? JSON.stringify(levelDef) : undefined,
    }),
    replayId: trimStr(p.fight_id) ?? trimStr(event.uuid) ?? 'GAME',
    displayName: trimStr(p.player_code) ?? 'Player',
    mode: isSpire ? 'summit' : 'adventure',
    stars, won,
    stats: compact({
      dpm: asInt(p.dpm) ?? 0, clearMs: asInt(p.duration_ms) ?? 0, biggestHit: asInt(p.biggest_hit) ?? 0,
      totalDamage: asInt(p.damage) ?? 0, matches: asInt(p.sets) ?? 0, mistakes: asInt(p.mistakes) ?? 0,
      stars, victory: won, floorsCleared: floor, act, ascension,
    }),
    build: compact({
      fighter,
      weapons: rawWeapons.map(id => compact({ id, level: Math.max(1, Math.round(weaponLevels[id] ?? 1)), evolutionId: equippedEvos[id] || undefined })),
      levelId,
      levelName: trimStr(p.level_name) ?? (isSpire && act !== undefined && floor !== undefined ? `${foeName} · Act ${act} Floor ${floor}` : levelDef?.name ?? foeName),
      foeName, foeIcon: foeMeta?.icon || undefined, act, floorsCleared: floor, ascension,
    }),
    wardrobe: null,
    durationSec: normalizeDirectorDuration(overrides.durationSec ?? 60),
    ...(overrides.fps ? { fps: overrides.fps } : {}),
    recordedMeta,
    offlineFallback: Boolean(overrides.offline),
  };
}

export interface FetchGameByIdOptions {
  apiBaseUrl?: string; posthogApiKey?: string; posthogHost?: string; posthogProjectId?: number;
  durationSec?: DirectorDurationSec; fps?: 30 | 60; offline?: boolean; fetchImpl?: typeof fetch;
}

export interface FetchedGameResult {
  source: 'posthog' | 'social'; id: string; kind: ClassifiedGameId['kind'];
  request: DirectorRenderRequest; timestamp?: string; appVersion?: string;
}

/** Query PostHog HogQL for a single `fight_ended` event by `fight_id` or event `uuid`. */
export async function fetchGameFromPostHogById(
  id: string, kind: 'fight_id' | 'posthog_uuid', options: FetchGameByIdOptions = {},
): Promise<FetchedGameResult> {
  loadLocalEnv();
  const apiKey = options.posthogApiKey ?? process.env.POSTHOG_PERSONAL_API_KEY?.trim();
  if (!apiKey) throw new Error(`Game ID "${id}" is a PostHog fight ID, but POSTHOG_PERSONAL_API_KEY is not set in .env.local.`);
  const host = (options.posthogHost ?? process.env.POSTHOG_API_HOST ?? DEFAULT_POSTHOG_HOST).replace(/\/+$/, '');
  const projectId = options.posthogProjectId ?? POSTHOG_PROJECT_ID;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
  const where = kind === 'fight_id' ? `toString(properties.fight_id) = '${safeId}'` : `toString(uuid) = '${safeId}'`;
  const sql = `SELECT toString(uuid) AS uuid, toString(timestamp) AS ts, properties FROM events WHERE event = 'fight_ended' AND ${where} ORDER BY length(toString(properties.recording)) DESC, timestamp DESC LIMIT 1`;

  let results: unknown[][];
  try { ({ results } = await runHogql(host, projectId, apiKey, sql, options.fetchImpl ?? globalThis.fetch)); }
  catch (err) { throw new Error(`PostHog lookup failed for Game ID "${id}": ${err instanceof Error ? err.message : String(err)}`); }
  const row = results[0];
  if (!row || row.length < 3) throw new Error(`Game ID "${id}" was not found in PostHog yet. (If the fight just finished, wait a few seconds for event ingestion and retry.)`);

  const rawProps = typeof row[2] === 'string' ? (JSON.parse(row[2]) as Record<string, unknown>) : (row[2] as Record<string, unknown>);
  const request = buildDirectorRequestFromPostHogEvent(
    { uuid: String(row[0] ?? ''), timestamp: String(row[1] ?? ''), properties: rawProps },
    { durationSec: options.durationSec, fps: options.fps, offline: options.offline },
  );
  return { source: 'posthog', id, kind, request, timestamp: String(row[1] ?? ''), appVersion: typeof rawProps.app_version === 'string' ? rawProps.app_version : undefined };
}

/** Resolve any TrioEvo Game ID (`fight_id`, PostHog UUID, SocialHub `replayId`, or share URL) into a hydrated `DirectorRenderRequest`. */
export async function fetchGameById(rawInput: string, options: FetchGameByIdOptions = {}): Promise<FetchedGameResult> {
  const classified = classifyGameId(rawInput);
  if (!classified) throw new Error(`Unrecognized TrioEvo Game ID "${rawInput}". Expected a fight ID (e.g. 1796739123456-483768846), replay code (e.g. 9JYBMKF), PostHog UUID, or https://trioevo.com/r/<id>.`);
  if (classified.kind !== 'social_replay') return fetchGameFromPostHogById(classified.id, classified.kind, options);

  const apiBase = (options.apiBaseUrl ?? process.env.TRIOEVO_API_BASE_URL ?? DEFAULT_SOCIAL_API_BASE).replace(/\/+$/, '');
  const fetchUrl = `${apiBase}/social/replay/${encodeURIComponent(classified.id)}`;
  const res = await (options.fetchImpl ?? globalThis.fetch)(fetchUrl, { method: 'GET' });
  if (!res.ok) throw new Error(`Failed to fetch replay ${classified.id} from ${fetchUrl} (${res.status}): ${(await res.text().catch(() => '')).slice(0, 160)}`);
  const social = (await res.json()) as Partial<SocialReplayResponse> & { recordedMeta?: DirectorRecordedMeta | null };
  if (!social.replayBundle?.recordingJson || !social.replayBundle?.saveSnapshotJson) {
    throw new Error(`Replay ${classified.id} does not include a full deterministic replayBundle.`);
  }
  return {
    source: 'social', id: classified.id, kind: 'social_replay', appVersion: social.appVersion,
    request: {
      replayBundle: social.replayBundle, replayId: social.replayId ?? classified.id, displayName: social.displayName,
      mode: social.mode === 'summit' ? 'summit' : 'adventure', stars: social.stats?.stars, won: social.stats?.victory,
      stats: social.stats, build: social.build, wardrobe: social.appearance?.wardrobe ?? null,
      durationSec: normalizeDirectorDuration(options.durationSec ?? 60), ...(options.fps ? { fps: options.fps } : {}),
      recordedMeta: social.recordedMeta ?? null, offlineFallback: Boolean(options.offline),
    },
  };
}
