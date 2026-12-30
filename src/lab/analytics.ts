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
import {
  commitStagedEvent,
  patchStagedFightProperties,
  stageEvent,
  type FightProfileUpdate,
} from '@/analytics/posthog';
import type { CharacterName } from '@/types';
import { classifySourceToArchetype } from './balance/archetypeManifest';
import { getLabFighterPassive } from './catalog';
import { getDeckSummary } from './deckEngine';
import { isDemoRun } from './demo';
import { labDifficulty } from './difficulty';
import { computeLabLiveStats, LAB_FINAL_FLOOR, LAB_MAX_RETRIES } from './engine';
import {
  MAX_LAB_RECORDING_BYTES,
  serializeLabRecording,
  type LabFightRecording,
} from './replay';
import { cloneShopVisitLog, finalizeShopVisitLog } from './shopTrace';
import type {
  LabFightState,
  LabRunState,
  LabShopFunnelStats,
  LabShopOfferLedger,
  LabShopVisitLog,
} from './types';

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
  coopPartnerHeroes?: readonly CharacterName[];
  /** Optional server-derived `[0, 1]` personal share of party damage (prevents overkill >1.0 skew). */
  coopPersonalDmgShare?: number | null;
  /** Optional compact deterministic fight recording attached onto the single wide `fight_ended` event. */
  recording?: LabFightRecording | string | null;
}

const collectOwnedLabWeapons = (run: LabRunState): string[] => {
  if (run.weaponSlots && run.weaponSlots.length > 0) {
    const out: string[] = [];
    for (const slot of run.weaponSlots) {
      if (slot.id) out.push(slot.id);
      if (slot.unionPartnerId) out.push(slot.unionPartnerId);
    }
    if (out.length > 0) return out;
  }
  return [...run.weapons];
};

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

  // ── Gate D Telemetry (all 6 blind spots closed on this single `fight_ended` event) ──
  const rawOffers: LabShopOfferLedger | undefined = run.stats.shopOffers;
  const labShopOffers: LabShopOfferLedger = {
    lastShop: (rawOffers?.lastShop ?? []).slice(0, 32),
    lastChest: (rawOffers?.lastChest ?? []).slice(0, 6),
    offeredRunItems: (rawOffers?.offeredRunItems ?? []).slice(0, 48),
  };

  const rawFunnel: LabShopFunnelStats | undefined = run.stats.shopFunnel;
  let labShopFunnel: Omit<LabShopFunnelStats, '_sawArchThisVisit'> | null = null;
  if (rawFunnel) {
    const { _sawArchThisVisit: _strip, ...cleanFunnel } = rawFunnel;
    labShopFunnel = { ...cleanFunnel };
  }
  const labShopWhiffShops = labShopFunnel?.whiffShops ?? 0;
  const labShopArchOfferRate =
    labShopFunnel && labShopFunnel.offersSeen > 0
      ? round3(labShopFunnel.archOffersSeen / labShopFunnel.offersSeen)
      : null;

  // Lossless per-visit Shop & Chest decision trace (preceding Shop that prepared this floor)
  const labShopLog: LabShopVisitLog | null = run.stats.lastShopLog
    ? cloneShopVisitLog(run.stats.lastShopLog)
    : null;
  const labFloorAttempt = Math.max(1, Math.round(run.stats.floorAttempt ?? 1));
  const labActiveDares = [...(run.activeDares ?? [])];
  const labShopOfferedItems = labShopLog ? [...labShopLog.offeredIds] : [];
  const labShopOfferedAffordable = labShopLog ? [...labShopLog.affordableIds] : [];
  const labShopBoughtItems = labShopLog ? [...labShopLog.boughtIds] : [];
  const labShopSkippedItems = labShopLog ? [...labShopLog.skippedIds] : [];
  const labShopSkippedAffordable = labShopLog ? [...labShopLog.skippedAffordableIds] : [];
  const labShopLockedItems = labShopLog ? [...labShopLog.lockedOutIds] : [];
  const labChestOfferedItems = labShopLog?.chest ? labShopLog.chest.choices.map(c => c.id) : [];
  const labChestPickedItem = labShopLog?.chest ? labShopLog.chest.pickedId : null;
  const labChestSkipped = Boolean(
    labShopLog?.chest &&
      labShopLog.chest.pickedId === null &&
      labShopLog.chest.skippedCoins !== undefined
  );

  const ownedWeapons = collectOwnedLabWeapons(run);

  const labEvolvedBranches: Record<string, 'A' | 'B'> = { ...(run.evolvedBranches ?? {}) };
  for (const slot of run.weaponSlots ?? []) {
    if (slot.evolvedBranch && !labEvolvedBranches[slot.id]) {
      labEvolvedBranches[slot.id] = slot.evolvedBranch;
    }
    if (slot.unionPartnerId && slot.partnerEvolvedBranch && !labEvolvedBranches[slot.unionPartnerId]) {
      labEvolvedBranches[slot.unionPartnerId] = slot.partnerEvolvedBranch;
    }
  }
  const labEvolvedBranchList = Object.entries(labEvolvedBranches)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([wid, branch]) => `${wid}:${branch}`);

  const labUnionsForged = (run.weaponSlots ?? [])
    .filter(s => Boolean(s.unionId))
    .map(s => s.unionId!);

  const sortedSourceDamage = Object.entries(fight.sourceDamage ?? {})
    .map(([ref, dmg]) => [ref, Math.round(dmg)] as const)
    .filter(([, dmg]) => Number.isFinite(dmg) && dmg > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const labSourceDamage: Record<string, number> = Object.fromEntries(sortedSourceDamage.slice(0, 12));

  const archTotals = new Map<string, number>();
  let totalSourceDmg = 0;
  for (const [ref, dmg] of sortedSourceDamage) {
    const arch = classifySourceToArchetype(ref);
    archTotals.set(arch, (archTotals.get(arch) ?? 0) + dmg);
    totalSourceDmg += dmg;
  }
  const sortedArchs = [...archTotals.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const labArchetypeShares: Record<string, number> =
    totalSourceDmg > 0
      ? Object.fromEntries(sortedArchs.slice(0, 5).map(([arch, dmg]) => [arch, round3(dmg / totalSourceDmg)]))
      : {};
  const topNonBaseArch = sortedArchs.find(([arch]) => arch !== 'base');
  const labPrimaryArchetype = topNonBaseArch ? topNonBaseArch[0] : 'base';

  const deckSum = Array.isArray(run.deck) ? getDeckSummary(run.deck) : null;
  const deckSize = deckSum ? deckSum.totalCards : 81;
  const labDeckMods = {
    size: deckSize,
    trimmed: Math.max(0, 81 - deckSize),
    glass: deckSum?.glassCount ?? 0,
    gold: deckSum?.goldCount ?? 0,
    holo: deckSum?.holoCount ?? 0,
    steel: deckSum?.steelCount ?? 0,
    sticky: deckSum?.stickyCount ?? 0,
    wilds: deckSum?.singleWildCount ?? 0,
    retriggers: deckSum?.totalRetriggerStamps ?? 0,
    popOffs: deckSum?.totalPopOffStamps ?? 0,
    bolts: deckSum ? deckSum.byShape.squiggle : 27,
    orange: deckSum ? deckSum.byColor.red : 27,
    echoWells: (fight.boardSlotStamps ?? run.boardSlotStamps ?? []).filter(s => s === 'echo_well').length,
    peakBoardMarks: Math.max(0, Math.round(fight.peakBoardMarks ?? 0)),
  };

  const isCoop = Boolean(extras.isCoop);
  const partySize = isCoop ? Math.max(1, Math.round(extras.coopPartySize ?? 1)) : 1;
  const personalDmgShare = isCoop
    ? typeof extras.coopPersonalDmgShare === 'number' && Number.isFinite(extras.coopPersonalDmgShare)
      ? round3(Math.max(0, Math.min(1, extras.coopPersonalDmgShare)))
      : fight.foeMaxHp > 0
        ? round3(Math.max(0, Math.min(1, fight.damageDealt / fight.foeMaxHp)))
        : null
    : null;
  const partnerHeroes: CharacterName[] = isCoop ? [...(extras.coopPartnerHeroes ?? [])] : [];
  const retriesUsed = Math.max(
    run.stats.retriesUsed ?? 0,
    Math.max(0, LAB_MAX_RETRIES - (run.retriesLeft ?? LAB_MAX_RETRIES)),
  );
  const labCoopContext = {
    isCoop,
    partySize,
    personalDmgShare,
    partnerHeroes,
    retriesUsed,
  };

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
    /** The one number the balance goals start with: 0.2 is a win with a fifth of the clock left. */
    lab_clock_left_share: fight.timerTotalMs > 0 ? round3(Math.min(1, Math.max(0, fight.timeLeftMs) / fight.timerTotalMs)) : 0,
    lab_clock_ms: Math.round(fight.timerTotalMs),
    close_call: (extras.outcome === 'won' && run.hearts <= 1) || (extras.outcome === 'lost' && foeHpPctLeft <= 0.15),
    died_with_hints: extras.outcome === 'lost' && run.hints > 0,
    hints_used: fight.hintsUsed,
    coins: run.coins,
    weapons: ownedWeapons,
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
    lab_is_first_run: Boolean(run.isFirstRun),
    lab_unlocked_items: run.unlockedItems?.length ?? 0,
    lab_unlocked_item_ids: [...(run.unlockedItems ?? [])],
    lab_fighter_passive_id: fighterPassive.id,
    lab_floor: fight.floor,
    lab_biome: fight.enemy.biome,
    lab_is_elite: fight.enemy.isElite,
    lab_is_endless: fight.floor > LAB_FINAL_FLOOR,
    lab_is_coop: isCoop,
    lab_coop_party_size: partySize,
    lab_evolved_weapons: [...run.evolvedWeapons],
    lab_evolved_branches: labEvolvedBranches,
    lab_evolved_branch_list: labEvolvedBranchList,
    lab_unions_forged: labUnionsForged,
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
    lab_source_damage: labSourceDamage,
    lab_archetype_shares: labArchetypeShares,
    lab_primary_archetype: labPrimaryArchetype,
    lab_shop_buys: run.stats.shopBuys,
    lab_shop_rerolls: run.stats.shopRerolls,
    lab_shop_offers: labShopOffers,
    lab_shop_funnel: labShopFunnel,
    lab_shop_whiff_shops: labShopWhiffShops,
    lab_shop_arch_offer_rate: labShopArchOfferRate,
    lab_floor_attempt: labFloorAttempt,
    lab_active_dares: labActiveDares,
    lab_shop_offered_items: labShopOfferedItems,
    lab_shop_offered_affordable: labShopOfferedAffordable,
    lab_shop_bought_items: labShopBoughtItems,
    lab_shop_skipped_items: labShopSkippedItems,
    lab_shop_skipped_affordable: labShopSkippedAffordable,
    lab_shop_locked_items: labShopLockedItems,
    lab_chest_offered_items: labChestOfferedItems,
    lab_chest_picked_item: labChestPickedItem,
    lab_chest_skipped: labChestSkipped,
    lab_shop_log: labShopLog,
    lab_deck_mods: labDeckMods,
    lab_coop_context: labCoopContext,
    lab_coop_dmg_share: personalDmgShare,
    lab_retries_used: retriesUsed,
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
    weapons: props.weapons,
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

/**
 * Builds a finalized snapshot of the player's current in-progress Shop / Chest visit
 * (for patching onto the staged Floor N `fight_ended` event so abandon-in-shop visits
 * are never lost).
 */
export const buildStagedLabPostShopSnapshot = (
  run: LabRunState | null | undefined,
  opts?: { leftInShop?: boolean }
): LabShopVisitLog | null => {
  if (!run || run.phase !== 'shop' || !run.stats.activeShopLog) return null;
  const lockedOutIds = run.shop
    ? run.shop.offers.filter(o => !o.sold && o.locked).map(o => o.itemId)
    : run.lockedShopOffers.map(o => o.itemId);
  return finalizeShopVisitLog(run.stats.activeShopLog, {
    coinsOut: run.coins,
    heartsOut: run.hearts,
    maxHeartsOut: run.maxHearts,
    lockedOutIds,
    leftInShop: opts?.leftInShop ?? true,
  });
};

/**
 * Patches `lab_post_shop_log` in-place onto the staged Floor N `fight_ended` event
 * while the player browses/buys/rerolls in the post-fight Shop (zero extra PostHog events).
 */
export const syncStagedLabPostShop = (
  fightId: string | null | undefined,
  run: LabRunState | null | undefined,
  opts?: { leftInShop?: boolean }
): boolean => {
  if (!fightId) return false;
  const snapshot = buildStagedLabPostShopSnapshot(run, opts);
  if (!snapshot) return false;
  return patchStagedFightProperties(fightId, { lab_post_shop_log: snapshot });
};
