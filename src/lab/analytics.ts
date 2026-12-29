/**
 * Summit Peak PostHog Telemetry (`src/lab/analytics.ts`).
 *
 * Strictly enforces TrioEvo's "one wide `fight_ended` event per finished fight" rule:
 *  - Stages ONE wide `fight_ended` event with `mode: 'lab'` when a Summit Peak floor finishes
 *    (`won`, `lost`, or `left` after >= 1 match).
 *  - Merges player `👍`/`👎` enjoyment ratings & tags in-place via `rateFight(..., { source: 'lab' })`
 *    before committing/flushing on Next Floor, Menu, Play Again, or App Background.
 *  - Optionally attaches a compact serialized `LabFightRecording` (`lab_fight_recording`) on that
 *    same wide event so any PostHog Game ID can be replayed deterministically via `scripts/fetch-game.ts`.
 *  - Keeps `mode: 'lab'` strictly separated from `adventure` and `spire` PostHog cohorts.
 */
import { FIGHT_EVENT, rateFight, type FunRating, type FunTag } from '@/analytics/fightEvent';
import { commitStagedEvent, stageEvent, type FightProfileUpdate } from '@/analytics/posthog';
import { getLabFighterPassive } from './catalog';
import { isDemoRun } from './demo';
import { labDifficulty } from './difficulty';
import { computeLabLiveStats, LAB_FINAL_FLOOR } from './engine';
import {
  MAX_LAB_RECORDING_BYTES,
  serializeLabRecording,
  type LabFightRecording,
} from './replay';
import type { LabFightState, LabRunState } from './types';

export type LabFightOutcome = 'won' | 'lost' | 'left';
export type LabEndReason = 'ko' | 'timeout' | 'hearts' | 'left';

let lastStagedLabFightId: string | null = null;

/** Most recent `fight_id` staged by `stageLabFight` (surfaced by Copy Game ID on `LabEndScreen`). */
export const getLastLabFightId = (): string | null => lastStagedLabFightId;

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const median = (vals: readonly number[]): number => {
  if (vals.length === 0) return 0;
  const s = [...vals].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const utf8ByteLength = (str: string): number => {
  if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
};

const encodeOptionalRecording = (raw?: LabFightRecording | string | null): string | undefined => {
  if (!raw) return undefined;
  const serialized = typeof raw === 'string' ? raw.trim() : serializeLabRecording(raw);
  if (!serialized || utf8ByteLength(serialized) > MAX_LAB_RECORDING_BYTES) return undefined;
  return serialized;
};

export interface LabFightEventExtras {
  fightId?: string;
  outcome: LabFightOutcome;
  endReason: LabEndReason;
  funRating?: FunRating | null;
  funTags?: FunTag[];
  isCoop?: boolean;
  coopPartySize?: number;
  /** Optional compact deterministic fight recording attached onto the single wide `fight_ended` event. */
  recording?: LabFightRecording | string | null;
}

export const buildLabFightEventProps = (
  run: LabRunState,
  fight: LabFightState,
  extras: LabFightEventExtras
) => {
  const fightId = extras.fightId ?? `${run.runId}-f${fight.floor}-${Date.now()}`;
  const demo = isDemoRun(run);
  const live = computeLabLiveStats(run, fight);
  const fighterPassive = getLabFighterPassive(run.fighter);
  const durationMs = Math.max(250, Math.round(fight.elapsedMs || (fight.timerTotalMs - fight.timeLeftMs)));
  const dpm = durationMs > 0 ? Math.round((fight.damageDealt / durationMs) * 60_000) : 0;
  const foeHpLeft = Math.max(0, Math.round(fight.foeHp));
  const foeHpPctLeft = fight.foeMaxHp > 0 ? round3(foeHpLeft / fight.foeMaxHp) : 0;
  const totalAttempts = fight.matches + fight.mistakes;
  const funRating = extras.funRating ?? null;
  const topChainSources = Object.entries(fight.sourceTriggers)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([ref, count]) => `${ref}×${count}`);
  const encodedRecording = encodeOptionalRecording(extras.recording);

  return {
    fight_id: fightId,
    mode: 'lab' as const,
    level_id: demo ? 'lab-demo' : `lab-floor-${fight.floor}`,
    level_name: demo ? 'Demo' : fight.enemy.title,
    level_order: demo ? 0 : fight.floor,
    world: 1,
    side_path: false,
    boss: fight.enemy.isBoss,
    practice: demo,
    foe: fight.enemy.name,
    fighter: run.fighter,
    outcome: extras.outcome,
    end_reason: extras.endReason,
    stars: extras.outcome === 'won' ? (fight.mistakes === 0 ? 3 : run.hearts >= Math.ceil(run.maxHearts / 2) ? 2 : 1) : 0,
    damage: Math.round(fight.damageDealt),
    dpm,
    biggest_hit: Math.round(fight.biggestChainDamage),
    biggest_hit_share: fight.damageDealt > 0 ? round3(fight.biggestChainDamage / fight.damageDealt) : 0,
    sets: fight.matches,
    mistakes: fight.mistakes,
    accuracy: totalAttempts > 0 ? round3(fight.matches / totalAttempts) : null,
    duration_ms: durationMs,
    median_find_ms: fight.findTimesMs.length > 0 ? Math.round(median(fight.findTimesMs)) : null,
    max_drought_ms: fight.findTimesMs.length > 0 ? Math.max(...fight.findTimesMs) : durationMs,
    hearts_left: run.hearts,
    max_hearts: run.maxHearts,
    foe_hp_left: foeHpLeft,
    foe_max_hp: fight.foeMaxHp,
    foe_hp_pct_left: foeHpPctLeft,
    close_call: (extras.outcome === 'won' && run.hearts <= 1) || (extras.outcome === 'lost' && foeHpPctLeft <= 0.15),
    died_with_hints: extras.outcome === 'lost' && run.hints > 0,
    hints_used: fight.hintsUsed,
    coins: run.coins,
    weapons: [...run.weapons],
    evolutions: [...run.evolvedWeapons],
    fun_rating: funRating,
    fun_score: funRating === 'up' ? 1 : funRating === 'down' ? 0 : null,
    fun_tags: extras.funTags ?? [],
    seed: run.seed,

    // Rich Summit Peak build, Crit/Vitality, Co-Op & cascade telemetry
    lab_run_id: run.runId,
    lab_preset_id: run.presetId,
    lab_is_demo: demo,
    lab_difficulty: labDifficulty(run.difficulty).id,
    lab_unlocked_items: run.unlockedItems?.length ?? 0,
    lab_fighter_passive_id: fighterPassive.id,
    lab_floor: fight.floor,
    lab_biome: fight.enemy.biome,
    lab_is_elite: fight.enemy.isElite,
    lab_is_endless: fight.floor > LAB_FINAL_FLOOR,
    lab_is_coop: Boolean(extras.isCoop),
    lab_coop_party_size: extras.coopPartySize ?? 1,
    lab_evolved_weapons: [...run.evolvedWeapons],
    lab_relics: [...run.relics],
    lab_relic_count: run.relics.length,
    lab_longest_chain_steps: fight.longestChainSteps,
    lab_biggest_chain_damage: Math.round(fight.biggestChainDamage),
    lab_blasts: fight.blastsThisFight,
    lab_lasers: fight.lasersThisFight,
    lab_ricochets: fight.ricochetsThisFight,
    lab_echoes: fight.echoesThisFight,
    lab_links_snapped: fight.linksSnappedThisFight,
    lab_slot_power_total: live.slotPowerTotal,
    lab_active_links: live.activeLinks,
    lab_shields_left: fight.shields,
    lab_bolt_charge: live.boltCharge,
    lab_rainbow_count: live.rainbowCount,
    lab_unique_count: live.uniqueCount,
    lab_has_shading: live.hasShading,
    lab_active_traits: fight.activeAttributes.join(','),
    lab_trait_shifted: fight.traitShifted,
    lab_luck: live.luck,
    lab_crit_pct: live.critPct,
    lab_crits: fight.critsThisFight,
    lab_super_crits: fight.superCritsThisFight,
    lab_heals: fight.healsThisFight,
    lab_overheals: fight.overhealsThisFight,
    lab_lucky_crits: fight.critsThisFight,
    lab_coins_earned_total: run.attrs.totalCoinsEarned,
    lab_board_size: live.boardSize,
    lab_top_chain_sources: topChainSources,
    lab_shop_buys: run.stats.shopBuys,
    lab_shop_rerolls: run.stats.shopRerolls,
    ...(encodedRecording ? { lab_fight_recording: encodedRecording } : {}),
  };
};

export const stageLabFight = (
  run: LabRunState,
  fight: LabFightState,
  extras: LabFightEventExtras
): string => {
  const fightId = extras.fightId ?? `${run.runId}-f${fight.floor}-${Date.now()}`;
  lastStagedLabFightId = fightId;
  const props = buildLabFightEventProps(run, fight, { ...extras, fightId });
  const profileDelta: FightProfileUpdate = {
    mode: 'lab',
    outcome: extras.outcome,
    durationMs: props.duration_ms,
    fighter: run.fighter,
    weapons: [...run.weapons],
    levelOrder: props.level_order,
    levelId: props.level_id,
    world: 1,
    funRating: extras.funRating ?? null,
  };
  stageEvent(FIGHT_EVENT, props, { fightId, profileDelta });
  return fightId;
};

export const commitLabFight = (reason = 'lab_navigation'): boolean =>
  commitStagedEvent(reason, true);

export const rateLabFight = (
  fightId: string,
  feedback: { funRating: FunRating | null; funTags: FunTag[] }
): { updatedStaged: boolean } =>
  rateFight(fightId, feedback, { source: 'lab' });
