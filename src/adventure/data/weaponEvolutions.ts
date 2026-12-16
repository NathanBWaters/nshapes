/**
 * Per-Weapon Evolutions: curated permanent/ascending & 1-shot evolutions across
 * all Armory weapons powering the 30-Node Synergy Graph & `{evo}` scaling.
 */
import type { Color, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { EvolutionCondition, WeaponEvolutionDef, WeaponEvolutionLifecycle } from '../types';
import type { Effect, FightCounterKey, Modifiers, Rule, SynergyAttrId, WeaponTriggerKind } from '../rules/types';
import type { EvoScalingSpec } from './evoScaling';
import { SYNERGY_ATTR_META } from './synergy';
import { EVO_COUNTER_PASS } from './evoCounterPass';

const cap = (s: string): string =>
  s
    ? s
        .split('_')
        .map(w => (w ? w[0].toUpperCase() + w.slice(1) : w))
        .join(' ')
    : s;

const colorText = (color: Color, colorblind: boolean): string => {
  const name = cap(cardColorLabel(color, colorblind));
  return colorblind ? `${name} (${cardColorCode(color, true)})` : name;
};

const shapeSingular = (shape: Shape): string => cap(formatShapeName(shape));
const shapePlural = (shape: Shape): string => formatShapeName(shape, true);

const procTriggerText = (procKind: WeaponTriggerKind | 'own', target: number): string => {
  switch (procKind) {
    case 'explosion': return `Trigger ${target} explosions`;
    case 'laser': return `Fire ${target} lasers`;
    case 'fire': return `Start ${target} fires`;
    case 'ricochet': return `Trigger ${target} ricochets`;
    case 'echo': return `Trigger ${target} Echoes`;
    case 'heal': return `Trigger ${target} heals`;
    case 'coin': return `Gain coins ${target} times`;
    case 'time': return `Gain bonus time ${target} times`;
    case 'hint': return `Gain Hints ${target} times`;
    case 'growth': return `Grow the board ${target} times`;
    case 'own': return `Trigger this weapon ${target} times`;
  }
};

const procTriggerShort = (procKind: WeaponTriggerKind, target: number): string => {
  switch (procKind) {
    case 'explosion': return `${target} explosions`;
    case 'laser': return `${target} lasers`;
    case 'fire': return `${target} fires`;
    case 'ricochet': return `${target} ricochets`;
    case 'echo': return `${target} Echoes`;
    case 'heal': return `${target} heals`;
    case 'coin': return `${target} coin gains`;
    case 'time': return `${target} time gains`;
    case 'hint': return `${target} Hint gains`;
    case 'growth': return `${target} board grows`;
  }
};

/**
 * Format any `EvolutionCondition` into plain-English copy using the universal
 * CVD-safe palette (Orange (O) / Blue (B) / Pink (P), Circles / Triangles / Bolts).
 */
export const formatEvolutionConditionText = (cond: EvolutionCondition, colorblind = false): string => {
  switch (cond.kind) {
    case 'color_set': {
      const label = cond.color === 'any_same' ? 'single-color' : colorText(cond.color, colorblind);
      if (cond.exclude && cond.color !== 'any_same') {
        return cond.consecutive
          ? `Make ${cond.target} matches without ${label} in a row`
          : `Make ${cond.target} matches without ${label}`;
      }
      return cond.consecutive
        ? `Make ${cond.target} ${label} matches in a row`
        : `Make ${cond.target} ${label} matches`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') {
        return cond.consecutive
          ? `Make ${cond.target} Geo Matches (3 different shapes) in a row`
          : `Make ${cond.target} Geo Matches (3 different shapes)`;
      }
      const label = cond.shape === 'any_same' ? 'same-shape' : shapeSingular(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') {
        return `Make ${cond.target} matches without ${shapePlural(cond.shape)}`;
      }
      return cond.consecutive
        ? `Make ${cond.target} ${label} matches in a row`
        : `Make ${cond.target} ${label} matches`;
    }
    case 'number_set':
      if (cond.mode === 'diff') {
        return cond.consecutive
          ? `Make ${cond.target} Ascending Matches (1-2-3) in a row`
          : `Make ${cond.target} Ascending Matches (1-2-3)`;
      }
      return cond.consecutive
        ? `Make ${cond.target} same-number matches in a row`
        : `Make ${cond.target} same-number matches`;
    case 'exact_diff_traits': {
      if (cond.onlyDiffAttr) {
        return cond.consecutive
          ? `Make ${cond.target} matches in a row where only the ${cond.onlyDiffAttr} differs`
          : `Make ${cond.target} matches where only the ${cond.onlyDiffAttr} differs`;
      }
      if (cond.onlySameAttr) {
        return `Make ${cond.target} matches with ${cond.diffCount} different features and the same ${cond.onlySameAttr}`;
      }
      const featLabel = cond.diffCount === 1 ? 'only 1 different feature' : `${cond.diffCount} different features`;
      return cond.consecutive
        ? `Make ${cond.target} matches in a row with ${featLabel}`
        : `Make ${cond.target} matches with ${featLabel}`;
    }
    case 'rainbow_set':
      return cond.consecutive
        ? `Make ${cond.target} Rainbow Matches in a row`
        : `Make ${cond.target} Rainbow Matches`;
    case 'board_geometry':
      return `Make ${cond.target} matches in one row or column`;
    case 'trait_cycle':
      if (cond.attr === 'color') {
        return `Make an ${colorText('red', colorblind)}, ${colorText('green', colorblind)}, and ${colorText('purple', colorblind)} match`;
      }
      if (cond.attr === 'shape') {
        return `Make a ${shapeSingular('oval')}, ${shapeSingular('diamond')}, and ${shapeSingular('squiggle')} match`;
      }
      return 'Make an all-1s, all-2s, and all-3s match';
    case 'quick_sets':
      return `Make ${cond.target} quick matches (under ${cond.withinMs / 1000}s)`;
    case 'clean_streak':
      return `Make ${cond.target} clean matches`;
    case 'patient_sets':
      return `Make ${cond.target} slow matches (${cond.minGapMs / 1000}s+ wait)`;
    case 'combo_reach':
      return `Reach ${cond.minCombo}× Speed Combo ${cond.setsRequired ?? 3} times`;
    case 'snowball_reach':
      return `Reach ${cond.target} Snowball`;
    case 'special_cards_matched': {
      const label =
        cond.cardTag === 'boosted'
          ? 'boosted'
          : cond.cardTag === 'holo'
            ? 'Holo'
            : cond.cardTag === 'wild'
              ? 'Wild'
              : cond.cardTag === 'marked'
                ? 'Marked'
                : cond.cardTag === 'chained'
                  ? 'Chained'
                  : cond.cardTag;
      if (cond.exclude) return `Make ${cond.target} matches without ${label} cards`;
      if (cond.perSet) return `Make ${cond.target} matches on ${label} cards`;
      return cond.inSingleSet
        ? `Match ${cond.target}+ ${label} cards in one match`
        : `Match ${cond.target} ${label} cards`;
    }
    case 'trick_payout':
      return `Trigger ${cap(cond.trick)} ${cond.target} times`;
    case 'weapon_proc':
      return procTriggerText(cond.procKind, cond.target);
    case 'sets_or_proc':
      return `Make ${cond.altSetsTarget} matches or ${procTriggerText(cond.procKind, cond.target).toLowerCase()}`;
    case 'synergy_delta':
      if (cond.attr === 'coins') return `Earn ${cond.target} battle coins`;
      if (cond.attr === 'burn') return `Burn ${cond.target} cards`;
      return `Gain +${cond.target} ${SYNERGY_ATTR_META[cond.attr].label}`;
    case 'board_state': {
      const n = cond.setsRequired ?? 3;
      switch (cond.check) {
        case 'board_at_least': return `Score ${n} matches on a ${cond.threshold}+ card board`;
        case 'board_at_most': return `Score ${n} matches on ${cond.threshold} or fewer cards`;
        case 'hearts_full': return `Make ${n} matches at full hearts`;
        case 'hearts_low': return `Make ${n} matches at half hearts or fewer`;
        case 'has_shield': return `Make ${n} matches while Shielded`;
      }
      return `Score ${n} matches meeting board state`;
    }
    case 'parry_feat':
      switch (cond.mode) {
        case 'full_hearts': return `Land ${cond.target} Parries at full hearts`;
        case 'parry_or_rainbow': return `Land ${cond.target} Parries or Rainbow Matches`;
        default: return `Land ${cond.target} Parries`;
      }
    case 'hazard_feat':
      return `Clear ${cond.target} ${cap(cond.hazardKind)} cards`;
    case 'resource_action':
      switch (cond.action) {
        case 'hint_used_or_gained': return `Use or gain ${cond.target} Hints`;
        case 'unhinted_set': return `Make ${cond.target} unhinted matches`;
        case 'hinted_set': return `Make ${cond.target} Hinted matches`;
        case 'non_marked_set': return `Make ${cond.target} matches without Marks`;
        case 'shield_gained': return `Gain ${cond.target} Overshields`;
        case 'shield_blocked': return `Block ${cond.target} hits with Overshields`;
        case 'heart_lost_or_spent': return `Lose or spend ${cond.target} hearts`;
        case 'hurt': return `Lose ${cond.target} hearts`;
        case 'healed': return `Trigger ${cond.target} heals`;
        case 'any_evolution_started': return `Trigger ${cond.target} weapon evolutions`;
        case 'link_created': return `Create ${cond.target} Links`;
        case 'link_destroyed': return `Destroy ${cond.target} Links`;
        case 'link_created_or_destroyed': return `Create or destroy ${cond.target} Links`;
        case 'sticky_broken': return `Crack ${cond.target} Sticky cards`;
        case 'pinata_broken': return `Crack ${cond.target} Piñatas`;
        case 'double_triggered': return `Double ${cond.target} weapon triggers`;
      }
    case 'understudy_mirror':
      return `Trigger your left weapon ${cond.target ?? 3} times`;
  }
};

/** Compact CVD-safe HUD condition badge (plain English). */
export const formatEvolutionConditionShort = (cond: EvolutionCondition, colorblind = false): string => {
  switch (cond.kind) {
    case 'color_set': {
      const label = cond.color === 'any_same' ? 'same-color' : colorText(cond.color, colorblind);
      if (cond.exclude && cond.color !== 'any_same') {
        return `${cond.target} without ${label}`;
      }
      return cond.consecutive ? `${cond.target} ${label} in a row` : `${cond.target} ${label}`;
    }
    case 'shape_set': {
      if (cond.shape === 'all_diff') return `${cond.target} Geo Matches`;
      const label = cond.shape === 'any_same' ? 'same-shape' : shapePlural(cond.shape);
      if (cond.exclude && cond.shape !== 'any_same') return `${cond.target} without ${shapePlural(cond.shape)}`;
      return cond.consecutive ? `${cond.target} ${label} in a row` : `${cond.target} ${label}`;
    }
    case 'trait_cycle':
      if (cond.attr === 'color') return 'Orange + Blue + Pink';
      if (cond.attr === 'shape') return 'Circle, Triangle, Bolt';
      return '1s, 2s, and 3s';
    case 'snowball_reach':
      return `${cond.target} Snowball`;
    case 'sets_or_proc':
      return `${cond.altSetsTarget} matches or ${procTriggerShort(cond.procKind, cond.target)}`;
    case 'understudy_mirror':
      return cond.mode === 'left_weapon_proc' ? `Left weapon ${cond.target ?? 3}×` : 'Mirror left';
    default:
      return '';
  }
};

const DEFAULT_ASCEND_STEP: Record<1 | 2 | 3, number> = { 1: 2, 2: 1, 3: 0 };

interface EvoExtra {
  slotIndex?: 0 | 1 | 2;
  conditionText?: string;
  conditionShort?: string;
  tagline?: string;
  shortVerb?: string;
  durationMs?: number;
  cooldownMs?: number;
  oneShot?: boolean;
  lifecycle?: WeaponEvolutionLifecycle;
  difficultyTier?: 1 | 2 | 3;
  ascensionTargetStep?: number;
  isWorkhorse?: boolean;
  anti?: readonly SynergyAttrId[];
  accent?: string;
  rules?: Rule[];
  modifiers?: Modifiers;
  openingEffects?: Effect[];
  onAscend?: Effect[];
  resetCounters?: readonly FightCounterKey[];
  evoScaling?: EvoScalingSpec;
}

type EvoRow = readonly [
  slug: string,
  name: string,
  icon: IconName,
  condition: EvolutionCondition,
  enables: readonly SynergyAttrId[],
  payoffs: readonly SynergyAttrId[],
  extra?: EvoExtra,
];

const buildEvolutions = (groups: readonly (readonly [string, readonly EvoRow[]])[]): WeaponEvolutionDef[] => {
  const out: WeaponEvolutionDef[] = [];
  for (const [weaponId, rows] of groups) {
    rows.forEach(([slug, name, icon, condition, enables, payoffs, x = {}], idx) => {
      const id = slug.startsWith('!') ? slug.slice(1) : `${weaponId}:${slug}`;
      const ov = EVO_COUNTER_PASS[id];
      const anti = x.anti ?? [];
      const synergyTags = [...new Set<SynergyAttrId>([...enables, ...payoffs, ...anti])];
      const primaryAttr = enables[0] ?? payoffs[0] ?? anti[0] ?? 'streaks';
      const tier: 1 | 2 | 3 = x.difficultyTier ?? (x.oneShot ? 3 : 2);
      const lifecycle: WeaponEvolutionLifecycle = x.lifecycle ?? (x.oneShot ? 'one_shot' : 'permanent');
      const ascStep = x.ascensionTargetStep ?? (lifecycle === 'permanent' ? DEFAULT_ASCEND_STEP[tier] : undefined);
      const evoScaling = x.evoScaling ?? ov?.evoScaling;
      out.push({
        id,
        weaponId,
        slotIndex: x.slotIndex ?? (idx as 0 | 1 | 2),
        name,
        tagline: x.tagline ?? ov?.tagline ?? '',
        shortVerb: x.shortVerb ?? ov?.shortVerb ?? '',
        icon,
        accent: x.accent ?? SYNERGY_ATTR_META[primaryAttr].color,
        condition,
        conditionText: x.conditionText ?? formatEvolutionConditionText(condition, false),
        conditionShort: x.conditionShort ?? formatEvolutionConditionShort(condition, false),
        durationMs: x.durationMs ?? 20000,
        ...(x.cooldownMs !== undefined ? { cooldownMs: x.cooldownMs } : {}),
        ...(x.oneShot ? { oneShot: true } : {}),
        lifecycle,
        difficultyTier: tier,
        ...(ascStep !== undefined ? { ascensionTargetStep: ascStep } : {}),
        ...(x.isWorkhorse ? { isWorkhorse: true } : {}),
        enables,
        payoffs,
        anti,
        synergyTags,
        source: {
          ...(x.rules && x.rules.length > 0 ? { rules: x.rules } : {}),
          ...(x.modifiers ? { modifiers: x.modifiers } : {}),
        },
        ...(x.openingEffects && x.openingEffects.length > 0 ? { openingEffects: x.openingEffects } : {}),
        ...(x.onAscend && x.onAscend.length > 0 ? { onAscend: x.onAscend } : {}),
        ...(x.resetCounters && x.resetCounters.length > 0 ? { resetCounters: x.resetCounters } : {}),
        ...(evoScaling ? { evoScaling } : {}),
      });
    });
  }
  return out;
};

export const WEAPON_EVOLUTIONS: readonly WeaponEvolutionDef[] = buildEvolutions([
  ["blast-powder", [
    ["cluster-charge", "Marked Column", "lorc/sparky-bomb",
      { kind: "weapon_proc", procKind: "explosion", target: 3 }, ["destruction"], ["marks"],
      {
        conditionShort: "3 explosions",
        durationMs: 18000,
        difficultyTier: 1,
        ascensionTargetStep: 5,
        rules: [
          { trigger: { on: "markedMatched" }, effects: [{ do: "explode", area: { shape: "matched_column" } }, { do: "addFightScaling", stat: "blastDamage", amount: 4 }], callout: "Marked Column!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "add", base: 6 }, label: "Marked Column" }] },
      }],
    ["napalm-payload", "Napalm Payload", "lorc/flame-tunnel",
      { kind: "color_set", color: "red", target: 3 }, ["burn"], ["destruction", "color_orange"],
      {
        conditionShort: "3 Orange matches",
        rules: [
          { trigger: { on: "weapon", kind: "explosion" }, effects: [{ do: "ignite", count: 1, target: "neighbors" }, { do: "addFightScaling", stat: "burnMult", multiply: 1.25 }], when: [{ kind: "chance", pct: 50 }], callout: "Napalm!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "mul", coeff: 4 }, label: "Napalm Payload" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }],
      }],
    ["supernova-core", "Supernova Core", "lorc/bombing-run",
      { kind: "number_set", mode: "diff", target: 6 }, ["board_wipe"], ["destruction", "number_diff", "evolutions"],
      {
        conditionShort: "6 Ascending Matches (1-2-3)",
        durationMs: 24000,
        difficultyTier: 3,
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "addEvoCounter", key: "supernova123", amount: 1 }], when: [{ kind: "traitMatch", match: { number: "diff" } }] },
          { trigger: { on: "weapon", kind: "explosion" }, effects: [{ do: "wipeBoard" }], when: [{ kind: "chance", pct: 5, bonusPerStack: { counter: "supernova123", pctPerStack: 10, maxPct: 100 } }], callout: "Supernova!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "traitMatch", match: { number: "diff" } }], formula: { kind: "exp", base: 2 }, label: "Supernova Core" }] },
        resetCounters: ["supernova123"],
      }],
  ]],
  ["rainbow-charm", [
    ["spectrum-flare", "Four-Way Prism", "lorc/rainbow-star",
      { kind: "rainbow_set", target: 6 }, ["shading", "board_power"], ["prism", "shading", "evolutions"],
      {
        conditionShort: "6 Rainbow Matches",
        difficultyTier: 3,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "scaleSlotPower", factor: 1.35, target: "matched", minAdd: 2 }], when: [{ kind: "traitMatch", match: { fourFeatureRainbow: true } }], callout: "Four-Way ×1.35!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { fourFeatureRainbow: true } }], formula: { kind: "pow2" }, label: "Spectrum Flare" }] },
        openingEffects: [{ do: "triggerShading", ms: 15000 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }],
        onAscend: [{ do: "triggerShading", ms: 15000 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }],
      }],
    ["chroma-cascade", "Parry Refraction", "delapouite/sparkles",
      { kind: "trait_cycle", attr: "color" }, ["holo", "color_orange", "color_blue", "color_pink"], ["prism", "parries", "evolutions"],
      {
        conditionText: "Make an Orange, Blue, and Pink match",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "rainbow" }, effects: [{ do: "setRefillBias", bias: { triColorHolo: true }, scope: "matched_slots" }], callout: "Tri-Holo!" },
          { trigger: { on: "parry" }, effects: [{ do: "nextSetMultiplier", times: 3 }], when: [{ kind: "rainbowSet" }], callout: "Refraction ×3!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "rainbowSet" }], formula: { kind: "pow3" }, label: "Chroma Cascade" }] },
      }],
    ["prismatic-apotheosis", "Monochrome Collapse", "delapouite/galaxy",
      { kind: "exact_diff_traits", diffCount: 1, target: 3 }, ["destruction", "board_wipe"], ["prism"],
      {
        conditionShort: "3 matches (1 differs)",
        tagline: "Your next single-color match shatters that color (6+ wipes the board) and boosts future matches by ×1.55, then ends.",
        shortVerb: "1-shot: 1-color match shatters color & ×1.55 hits",
        oneShot: true,
        anti: ["prism"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "shatterColor", wipeThreshold: 6 }, { do: "addFightMult", mode: "multiply", amount: 1.55 }, { do: "endEvolution" }], when: [{ kind: "traitMatch", match: { sameColor: true } }], callout: "Monochrome ×1.55!" },
        ],
      }],
  ]],
  ["flint-spark", [
    ["cinder-trail", "Scorched Earth", "lorc/campfire",
      { kind: "synergy_delta", attr: "burn", target: 18 }, ["color_orange", "board_power"], ["burn", "field_size"],
      {
        conditionShort: "Burn 18 cards",
        ascensionTargetStep: 6,
        anti: ["field_size"],
        rules: [
          { trigger: { on: "cardBurned" }, effects: [{ do: "setRefillBias", bias: { forceColor: "red" }, scope: "burned_slots" }, { do: "shrinkBoard", count: 1 }, { do: "empowerSlots", amount: 3, target: "last_burned" }], callout: "Scorched!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "mul", coeff: 4 }, label: "Cinder Trail" }] },
        openingEffects: [{ do: "setRefillBias", bias: { forceColor: "red" }, scope: "burned_slots" }],
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }],
      }],
    ["smelting-forge", "Steam Quench", "lorc/anvil",
      { kind: "color_set", color: "green", target: 3 }, ["vitality"], ["color_blue", "burn"],
      {
        conditionShort: "3 Blue matches",
        anti: ["burn"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "heal", amount: 1 }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Steam Mend!", maxPerWave: 2 },
        ],
        modifiers: { suppressFire: true, evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "mul", coeff: 5 }, label: "Smelting Forge" }] },
        openingEffects: [{ do: "addFightMult", mode: "multiply", amount: 2.5 }],
      }],
    ["hellfire-corona", "Wildfire Melt", "lorc/fire-ring",
      { kind: "weapon_proc", procKind: "fire", target: 5 }, ["burn", "destruction"], ["burn", "sticky"],
      {
        conditionShort: "5 fires",
        ascensionTargetStep: 4,
        anti: ["sticky"],
        rules: [
          { trigger: { on: "stickyBurned" }, effects: [{ do: "stripSticky", target: "burned", igniteRow: true }, { do: "addFightScaling", stat: "burnMult", multiply: 1.3 }], callout: "Meltdown!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "add", base: 6 }, label: "Hellfire Corona" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }],
      }],
  ]],
  ["prismatic-ray", [
    ["sweep-beam", "Triangle Prism", "lorc/laser-blast",
      { kind: "shape_set", shape: "diamond", target: 3 }, ["destruction", "shape_triangle"], ["shape_triangle", "shape_circle"],
      {
        conditionShort: "3 Triangle matches",
        anti: ["shape_circle"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "laser", area: { shape: "row" } }, { do: "transformBoardCards", target: "random_row", toShape: "diamond" }, { do: "addFightScaling", stat: "blastMult", multiply: 1.25 }], when: [{ kind: "traitMatch", match: { shape: "diamond" } }], callout: "Triangle Beam!" },
        ],
        modifiers: { refillBias: { banishShapes: ["oval"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "diamond" } }], formula: { kind: "mul", coeff: 5 }, label: "Sweep Beam" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", multiply: 1.25 }],
      }],
    ["prism-refraction", "Holo Refraction", "lorc/beam-wake",
      { kind: "rainbow_set", target: 4 }, ["destruction"], ["holo", "destruction", "prism", "evolutions"],
      {
        conditionShort: "4 Rainbow Matches",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["holo"],
        rules: [
          { trigger: { on: "laserHitHolo" }, effects: [{ do: "drainHolo", count: 1, firePerpLaser: true, thenEffects: [{ do: "addFightScaling", stat: "blastMult", amount: 0.2 }] }], callout: "Refracted +20%!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "holoOnBoardAtLeast", n: 1 }], formula: { kind: "pow2" }, label: "Prism Refraction" }] },
        openingEffects: [{ do: "convert", to: "holo", count: 2 }],
        onAscend: [{ do: "convert", to: "holo", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
    ["orbital-lance", "Dull the Beam", "delapouite/beam-satellite",
      { kind: "weapon_proc", procKind: "laser", target: 3 }, ["marks", "board_power"], ["destruction"],
      {
        conditionShort: "3 lasers",
        difficultyTier: 1,
        anti: ["destruction"],
        rules: [
          { trigger: { on: "weapon", kind: "laser" }, effects: [{ do: "addFightScaling", stat: "cardPowerMult", amount: 0.35 }], callout: "Marked Beam!", maxPerTurn: 1 },
        ],
        modifiers: { dullLasers: { markCards: true, cardPowerBonus: 80 }, evoDamage: [{ formula: { kind: "add", base: 5 }, label: "Orbital Lance" }] },
        onAscend: [{ do: "addFightScaling", stat: "cardPowerMult", amount: 0.35 }],
      }],
  ]],
  ["chaos-shard", [
    ["pinball-frenzy", "Circle Pinball", "lorc/bouncing-sword",
      { kind: "shape_set", shape: "oval", target: 3 }, ["shape_circle", "destruction"], ["shape_circle", "shape_triangle"],
      {
        conditionShort: "3 Circle matches",
        anti: ["shape_triangle"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "addFightScaling", stat: "blastMult", multiply: 1.25 }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Pinball ×1.25!" },
        ],
        modifiers: { refillBias: { banishShapes: ["diamond"] }, ricochetCircleBonus: { pct: 20, maxPct: 80, refillCircle: true }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "oval" } }], formula: { kind: "mul", coeff: 5 }, label: "Pinball Frenzy" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", multiply: 1.2 }],
      }],
    ["butterfly-effect", "Pinball Cage", "lorc/vortex",
      { kind: "weapon_proc", procKind: "ricochet", target: 3 }, ["destruction"], ["destruction", "field_size"],
      {
        conditionShort: "3 ricochets",
        anti: ["field_size"],
        modifiers: { ricochetCompactRebounce: { pctPerMissingSlot: 10, maxPct: 80, shrinkPerHit: 1 }, evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "mul", coeff: 4 }, label: "Butterfly Effect" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", multiply: 1.2 }],
      }],
    ["shatterstorm", "Wipe Catcher", "lorc/spiral-arrow",
      { kind: "weapon_proc", procKind: "ricochet", target: 4 }, ["destruction", "board_power"], ["board_wipe"],
      {
        conditionShort: "4 ricochets",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        anti: ["board_wipe"],
        modifiers: { interceptBoardWipe: { mode: "ricochet_storm" }, evoDamage: [{ formula: { kind: "pow2" }, label: "Shatterstorm" }] },
        openingEffects: [{ do: "ricochet", count: 3 }],
        onAscend: [{ do: "ricochet", count: 3 }],
      }],
  ]],
  ["war-drum", [
    ["battle-cadence", "Battle Cadence", "delapouite/drum",
      { kind: "quick_sets", withinMs: 5000, target: 3 }, ["board_power"], ["streaks"],
      {
        conditionShort: "3 quick matches",
        durationMs: 18000,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "empowerSlots", amount: 3, target: "block3x3" }], when: [{ kind: "timeSinceLastSetAtMost", ms: 5000 }], callout: "Cadence +3!" },
          { trigger: { on: "set" }, effects: [{ do: "scaleSlotPower", factor: 1.35, target: "all", minAdd: 1 }], when: [{ kind: "timeSinceLastSetAtMost", ms: 5000 }], callout: "Cadence ×1.35!", everyNth: 3 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "timeSinceLastSetAtMost", ms: 5000 }], formula: { kind: "mul", coeff: 5 }, label: "Battle Cadence" }] },
        onAscend: [{ do: "scaleSlotPower", factor: 1.35, target: "all", minAdd: 1 }],
      }],
    ["thunder-anthem", "Thunder Anthem", "skoll/sound-waves",
      { kind: "combo_reach", minCombo: 3, setsRequired: 4 }, ["board_power", "streaks", "parries"], ["streaks", "parries", "evolutions"],
      {
        conditionShort: "4 matches at 3× Combo",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "comboStep" }, effects: [{ do: "empowerBoard", amount: 8 }], callout: "Anthem +8!" },
          { trigger: { on: "parry" }, effects: [{ do: "comboStep", amount: 2 }, { do: "widenParryWindow", pct: 30 }], callout: "Thunder +30%!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "comboAtLeast", n: 4 }], formula: { kind: "pow3" }, label: "Thunder Anthem" }] },
      }],
    ["warpath-crescendo", "Warpath Crescendo", "delapouite/trumpet-flag",
      { kind: "special_cards_matched", cardTag: "boosted", target: 3, perSet: true }, ["board_power"], ["streaks", "board_power"],
      {
        conditionShort: "3 boosted matches",
        tagline: "Resets your Speed Combo to add +15% future match damage per step lost and +4 Board-Slot Power everywhere, then ends.",
        shortVerb: "1-shot: cash in Combo for +15% each & +4 Slot Power",
        oneShot: true,
        anti: ["streaks"],
        openingEffects: [
          { do: "resetCombo", damagePerStep: 0, fightMultPerStep: 0.15, thenEffects: [{ do: "empowerSlots", amount: 4, target: "all" }] },
          { do: "endEvolution" },
        ],
      }],
  ]],
  ["rally-horn", [
    ["vanguard-blast", "Vanguard Blast", "lorc/hunting-horn",
      { kind: "weapon_proc", procKind: "own", target: 3 }, ["streaks", "shape_bolt"], ["streaks", "shape_bolt"],
      {
        conditionText: "Sound Rally Horn 3 times",
        conditionShort: "3 Rally triggers",
        difficultyTier: 1,
        isWorkhorse: true,
        rules: [
          { trigger: { on: "rally" }, effects: [{ do: "addFightScaling", stat: "rallyDamage", amount: 5 }], callout: "Vanguard +5!" },
        ],
        modifiers: { rallyEveryN: 2, evoDamage: [{ when: [{ kind: "onRallyTrigger" }], formula: { kind: "add", base: 8 }, label: "Vanguard Blast" }] },
        onAscend: [{ do: "addFightScaling", stat: "rallyDamage", amount: 5 }],
      }],
    ["counter-fanfare", "Counter Fanfare", "lorc/sonic-shout",
      { kind: "parry_feat", mode: "any", target: 3 }, ["streaks"], ["parries", "streaks"],
      {
        conditionShort: "Land 3 Parries",
        tagline: "Your next Parry doubles Rally damage and boosts all future matches by ×1.75 for the rest of the fight, then ends.",
        shortVerb: "1-shot: Parry doubles Rally damage & ×1.75 future hits",
        cooldownMs: 6000,
        oneShot: true,
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "addFightScaling", stat: "rallyDamage", multiply: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.75 }, { do: "endEvolution" }], callout: "Fanfare 2×!" },
        ],
      }],
    ["brass-apocalypse", "Brass Apocalypse", "lorc/sonic-boom",
      { kind: "number_set", mode: "same", target: 3 }, ["echoes", "destruction"], ["streaks", "number_same"],
      {
        conditionShort: "3 same-number matches",
        rules: [
          { trigger: { on: "rally" }, effects: [{ do: "explode", area: { shape: "row" } }, { do: "autoSet" }, { do: "addFightScaling", stat: "echoDamageMult", multiply: 1.25 }], callout: "Brass Blast!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "onRallyTrigger" }], formula: { kind: "mul", coeff: 6 }, label: "Brass Apocalypse" }] },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.25 }],
      }],
  ]],
  ["pinata", [
    ["candy-barrage", "Candy Barrage", "delapouite/pinata",
      { kind: "resource_action", action: "pinata_broken", target: 3 }, ["sticky", "marks"], ["parries", "sticky", "evolutions"],
      {
        conditionShort: "Crack 3 Piñatas",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "makeSticky", target: "right_col", extraHealth: 1, bounty: 16, asPinata: true }], when: [{ kind: "cardInSet", tag: "pinata" }], callout: "Candy Column!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "cardInSet", tag: "pinata" }], formula: { kind: "pow2" }, label: "Candy Barrage" }] },
        onAscend: [{ do: "makeSticky", target: "random", count: 2, extraHealth: 1, bounty: 16, asPinata: true }],
      }],
    ["powder-keg", "Powder Keg", "delapouite/barrel",
      { kind: "shape_set", shape: "oval", target: 3 }, ["board_wipe"], ["sticky", "marks", "shape_circle", "evolutions"],
      {
        conditionShort: "3 Circle matches",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "makeSticky", target: "random", count: 1, extraHealth: 1, bounty: 14, asPinata: true }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Hang Piñata!" },
          { trigger: { on: "set" }, effects: [{ do: "wipeBoard" }], when: [{ kind: "cardInSet", tag: "pinata", min: 2 }], callout: "Powder Keg Wipe!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "cardInSet", tag: "pinata", min: 2 }], formula: { kind: "exp", base: 2 }, label: "Powder Keg" }] },
      }],
    ["gilded-jackpot", "Gilded Jackpot", "delapouite/present",
      { kind: "special_cards_matched", cardTag: "marked", target: 3 }, ["holo"], ["sticky", "marks"],
      {
        conditionShort: "3 Marked cards",
        tagline: "Every 2nd Piñata cracked turns its 3×3 area Holo and permanently adds +15% to every Holo shine bonus.",
        shortVerb: "Every 2nd Piñata turns 3×3 Holo (+15% Holo shine)",
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "stickyBroken", bountyOnly: true }, effects: [{ do: "convert", to: "holo", count: 9, area: { shape: "around_trigger", cols: 3, rows: 3 } }, { do: "addFightScaling", stat: "holoMultBonus", amount: 0.15 }], callout: "Holo Jackpot!", everyNth: 2 },
        ],
        onAscend: [{ do: "addFightScaling", stat: "holoMultBonus", amount: 0.15 }],
      }],
  ]],
  ["amplifier-coil", [
    ["overvolt-arc", "Overvolt Arc", "lorc/tesla-coil",
      { kind: "resource_action", action: "double_triggered", target: 3 }, ["shape_bolt"], ["echoes", "evolutions"],
      {
        conditionShort: "3 doubled triggers",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "setRefillBias", bias: { forceShape: "squiggle" }, scope: "matched_slots" }], when: [{ kind: "weaponTriggeredThisSet", weaponId: "amplifier-coil" }], callout: "Overvolt!", maxPerTurn: 1 },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "weaponTriggeredThisSet", weaponId: "amplifier-coil" }], formula: { kind: "pow3" }, label: "Overvolt Arc" }] },
        onAscend: [{ do: "doubleNext" }],
      }],
    ["power-grid", "Power Grid", "lorc/power-lightning",
      { kind: "resource_action", action: "link_created_or_destroyed", target: 4 }, ["links", "echoes"], ["links"],
      {
        conditionShort: "4 Link events",
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "doubleNext" }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.15 }], callout: "Grid ×2!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "mul", coeff: 4 }, label: "Power Grid" }] },
        openingEffects: [{ do: "link", count: 3 }],
        onAscend: [{ do: "link", count: 2 }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.15 }],
      }],
    ["harmonic-overload", "Harmonic Overload", "lorc/lightning-helix",
      { kind: "quick_sets", withinMs: 5000, target: 5 }, ["echoes"], ["echoes", "time"],
      {
        conditionShort: "5 quick (under 5s)",
        tagline: "Spends 5 seconds to make your next match deal 3× damage and permanently add +25% to all future matches, then ends.",
        shortVerb: "1-shot: spend 5s for 3× next match & +25% future matches",
        oneShot: true,
        anti: ["time"],
        rules: [{ trigger: { on: "set" }, effects: [{ do: "endEvolution" }], callout: "Overload 3×!" }],
        openingEffects: [
          { do: "spendTime", seconds: 5 },
          { do: "nextSetMultiplier", times: 3 },
          { do: "addFightMult", mode: "add", amount: 0.25 },
        ],
      }],
  ]],
  ["magnet", [
    ["lodestone-pull", "Polarity Tether", "lorc/magnet",
      { kind: "trick_payout", trick: "magnet", target: 3 }, ["links", "color_pink", "marks"], ["marks"],
      {
        conditionText: "Match 3 Marked cards",
        conditionShort: "3 Marked cards",
        rules: [
          { trigger: { on: "trick", kind: "magnet" }, effects: [{ do: "linkMatchedSlots", oldToNewMagnet: true }, { do: "transformBoardCards", target: "new_magnet", toColor: "purple" }, { do: "addFightScaling", stat: "linkDamageMult", multiply: 1.25 }], callout: "Tethered ×1.25!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "mul", coeff: 5 }, label: "Lodestone Pull" }] },
        onAscend: [{ do: "link", count: 2 }, { do: "addFightScaling", stat: "linkDamageMult", multiply: 1.25 }],
      }],
    ["shrapnel-magnet", "Repel Field", "lorc/magnet-blast",
      { kind: "resource_action", action: "non_marked_set", target: 3 }, ["destruction"], ["marks"],
      {
        conditionShort: "3 unmarked matches",
        ascensionTargetStep: 2,
        anti: ["marks"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "laser", area: { shape: "magnet_row" }, bonusDamage: 12 }, { do: "addFightScaling", stat: "blastMult", amount: 0.15 }], when: [{ kind: "cardInSet", tag: "marked", exclude: true }], callout: "Repel Beam!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked", exclude: true }], formula: { kind: "mul", coeff: 4 }, label: "Shrapnel Magnet" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", amount: 0.15 }],
      }],
    ["gold-detector", "Bolt Lodestone", "delapouite/metal-detector",
      { kind: "shape_set", shape: "squiggle", target: 3 }, ["shape_bolt", "marks"], ["shape_bolt", "marks"],
      {
        conditionShort: "3 Bolt matches",
        rules: [
          { trigger: { on: "trick", kind: "magnet" }, effects: [{ do: "setRefillBias", bias: { forceShape: "squiggle", count: 2 }, scope: "matched_slots" }, { do: "addFightScaling", stat: "markMult", multiply: 1.35 }], when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], callout: "Lodestone ×1.35!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], formula: { kind: "mul", coeff: 6 }, label: "Gold Detector" }] },
        onAscend: [{ do: "addFightScaling", stat: "markMult", multiply: 1.25 }],
      }],
  ]],
  ["bounty-poster", [
    ["dead-or-alive", "Hired Gun", "delapouite/cowboy-holster",
      { kind: "trick_payout", trick: "bounty", target: 4 }, ["echoes"], ["marks", "coins"],
      {
        conditionText: "Match 4 Wanted cards",
        conditionShort: "4 Wanted cards",
        ascensionTargetStep: 2,
        anti: ["coins"],
        rules: [
          { trigger: { on: "trick", kind: "bounty" }, effects: [{ do: "spendCoins", amount: 15, requireHeld: true, thenEffects: [{ do: "autoSet" }, { do: "addFightScaling", stat: "echoDamageMult", amount: 0.2 }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 15 }], callout: "Hired Gun!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "wanted" }], formula: { kind: "mul", coeff: 5 }, label: "Dead or Alive" }] },
        onAscend: [{ do: "coins", amount: 10 }, { do: "addFightScaling", stat: "echoDamageMult", amount: 0.15 }],
      }],
    ["most-wanted", "Dead-Eye Parry", "delapouite/prisoner",
      { kind: "parry_feat", mode: "any", target: 3 }, ["coins"], ["parries", "marks", "evolutions"],
      {
        conditionShort: "Land 3 Parries",
        difficultyTier: 3,
        anti: ["marks"],
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "purgeMarks", claimWanted: true }], when: [{ kind: "cardInSet", tag: "wanted" }], callout: "Dead-Eye!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "cardInSet", tag: "wanted" }, { kind: "wasParry" }], formula: { kind: "exp", base: 1.5 }, label: "Most Wanted" }] },
      }],
    ["witch-hunt", "Bribe the Boss", "delapouite/pitchfork",
      { kind: "trick_payout", trick: "bounty", target: 4 }, ["shields", "marks"], ["parries", "coins"],
      {
        conditionText: "Match 4 Wanted cards",
        conditionShort: "4 Wanted cards",
        ascensionTargetStep: 4,
        anti: ["parries", "coins"],
        rules: [
          { trigger: { on: "parrySkipped" }, effects: [{ do: "spendCoins", amount: 20, requireHeld: true, thenEffects: [{ do: "shield", amount: 1, scope: "wave" }, { do: "markCard", count: 3 }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 20 }], callout: "Bribed!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "mul", coeff: 4 }, label: "Witch Hunt" }] },
      }],
  ]],
  ["mirror-shard", [
    ["hall-of-mirrors", "Symmetric Axis", "lorc/portal",
      { kind: "trick_payout", trick: "mirror", target: 3 }, ["holo", "board_power"], ["board_power"],
      {
        conditionText: "Trigger Mirror Shard 3 times",
        conditionShort: "3 Mirror Matches",
        rules: [
          { trigger: { on: "trick", kind: "mirror" }, effects: [{ do: "addFightScaling", stat: "slotPowerMult", amount: 0.15 }], callout: "Mirrored!", maxPerTurn: 1 },
        ],
        modifiers: { mirrorSymmetricAxis: { holoChancePct: 25 }, evoDamage: [{ when: [{ kind: "slotPowerAtLeast", n: 3 }], formula: { kind: "mul", coeff: 4 }, label: "Hall of Mirrors" }] },
        onAscend: [{ do: "scaleSlotPower", factor: 1.25, target: "all", minAdd: 1 }],
      }],
    ["looking-glass", "Twin Number Lock", "delapouite/door",
      { kind: "number_set", mode: "same", target: 3 }, ["number_same", "board_power"], ["number_same", "number_diff"],
      {
        conditionShort: "3 same-number matches",
        anti: ["number_diff"],
        rules: [
          { trigger: { on: "trick", kind: "mirror" }, effects: [{ do: "setRefillBias", bias: { forceNumber: "same_as_matched", forbid123: true }, scope: "reused_slots" }, { do: "empowerSlots", amount: 4, target: "reused_slots" }], callout: "Locked Slot +4!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 5 }, label: "Looking Glass" }] },
        onAscend: [{ do: "scaleSlotPower", factor: 1.3, target: "all", minAdd: 1 }],
      }],
    ["silver-reflection", "Shattered Glass", "lorc/water-splash",
      { kind: "trick_payout", trick: "mirror", target: 4 }, [], ["board_power"],
      {
        conditionText: "Trigger Mirror Shard 4 times",
        conditionShort: "4 Mirror Matches",
        tagline: "At 6+ total Board-Slot Power, drains it all for 2.5× that power in damage and +30% future match damage per 10 drained, then ends.",
        shortVerb: "1-shot: drain 6+ Slot Power for 2.5× & +30% per 10",
        oneShot: true,
        anti: ["board_power"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "drainSlotPower", mode: "next_set_mult_damage", damageMult: 2.5, fightMultPerTen: 0.3 }, { do: "endEvolution" }], when: [{ kind: "slotPowerAtLeast", n: 6 }], callout: "Shattered!" },
        ],
      }],
  ]],
  ["odd-one-out", [
    ["spot-the-difference", "Flat World", "lorc/spectacles",
      { kind: "exact_diff_traits", diffCount: 1, target: 4 }, ["hints"], ["prism", "shading", "evolutions"],
      {
        conditionShort: "4 matches (1 differs)",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["prism", "shading"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "quenchShading", thenEffects: [{ do: "hint", amount: 1 }] }], when: [{ kind: "diffCount", n: 1 }, { kind: "shadingActive" }], callout: "Flattened!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "diffCount", n: 1 }], formula: { kind: "exp", base: 2 }, label: "Spot the Difference" }] },
      }],
    ["outlier-surge", "Banish Orange", "lorc/spectacle-lenses",
      { kind: "color_set", color: "red", exclude: true, target: 3 }, ["streaks"], ["color_orange", "prism"],
      {
        durationMs: 22000,
        anti: ["color_orange", "prism", "evolutions"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "comboStep", amount: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.35 }], when: [{ kind: "diffCount", n: 1 }, { kind: "traitMatch", match: { noColor: "red" } }], callout: "Outlier ×1.35!" },
        ],
        modifiers: { refillBias: { banishColors: ["red"] }, conditionalMultiplier: [{ when: [{ kind: "diffCount", n: 1 }], multiplier: 2.5 }], suppressOtherEvos: true },
        onAscend: [{ do: "comboStep", amount: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }],
      }],
    ["purity-conductor", "Number Lock", "delapouite/puzzle",
      { kind: "number_set", mode: "same", target: 3 }, ["number_same"], ["number_same", "number_diff", "prism"],
      {
        conditionShort: "3 same-number matches",
        anti: ["number_diff", "prism"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "setRefillBias", bias: { forceNumber: "same_as_matched", count: 2, forbid123: true }, scope: "matched_slots" }], when: [{ kind: "diffCount", n: 1 }, { kind: "traitMatch", match: { number: "same" } }], callout: "Number Lock!" },
        ],
        modifiers: { refillBias: { forbid123: true }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 6 }, label: "Purity Conductor" }] },
      }],
  ]],
  ["collectors-album", [
    ["sticker-book", "Complete Collection Wipe", "delapouite/notebook",
      { kind: "trick_payout", trick: "album", target: 4 }, ["board_wipe", "prism"], ["prism"],
      {
        conditionText: "Stamp 4 Album pages",
        conditionShort: "4 Album pages",
        tagline: "Finishing your Album wipes the whole board, starts a fresh Album, and multiplies all future matches by ×2.25, then ends.",
        shortVerb: "1-shot: finish Album to wipe board, reset & ×2.25 matches",
        cooldownMs: 6000,
        oneShot: true,
        rules: [
          { trigger: { on: "albumComplete" }, effects: [{ do: "wipeBoard" }, { do: "resetAlbum" }, { do: "addFightMult", mode: "multiply", amount: 2.25 }, { do: "endEvolution" }], callout: "Collection ×2.25!" },
        ],
      }],
    ["foil-edition", "Foil Sleeves", "quoting/card-pickup",
      { kind: "shape_set", shape: "all_diff", target: 5 }, ["holo", "echoes"], ["prism", "holo", "evolutions"],
      {
        conditionText: "Make 5 matches with 3 different shapes",
        conditionShort: "5 different shapes",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        rules: [
          { trigger: { on: "trick", kind: "album" }, effects: [{ do: "convert", to: "holo", count: 2 }], callout: "Foil Sleeve!" },
          { trigger: { on: "albumComplete" }, effects: [{ do: "autoSet" }], callout: "Album Echo!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "holo", min: 2 }], formula: { kind: "pow3" }, label: "Foil Edition" }] },
      }],
    ["mint-completion", "Banish the Commons", "delapouite/stamper",
      { kind: "trick_payout", trick: "album", target: 3 }, ["prism"], ["color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionText: "Stamp 3 Album pages",
        conditionShort: "3 Album pages",
        durationMs: 22000,
        difficultyTier: 3,
        anti: ["color_orange", "color_blue", "color_pink"],
        rules: [
          { trigger: { on: "albumComplete" }, effects: [{ do: "addFightMult", mode: "multiply", amount: 1.4 }], callout: "Mint ×1.4!" },
        ],
        modifiers: { banishStampedAlbumColors: { maxBanished: 2, damagePerBanished: 0 }, setMultPerScale: [{ scale: "banishedColors", perUnit: 0.4, cap: 2 }], evoMultiplier: [{ formula: { kind: "pow2" }, label: "Mint Completion" }] },
      }],
  ]],
  ["snowball", [
    ["avalanche-roll", "Circle Roll", "lorc/snowing",
      { kind: "snowball_reach", target: 9 }, ["shape_circle", "streaks"], ["streaks", "shape_circle", "shape_triangle", "evolutions"],
      {
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["shape_triangle"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "addSnowball", amount: 2 }, { do: "setRefillBias", bias: { forceShape: "oval" }, scope: "matched_slots" }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Circle Roll!" },
        ],
        modifiers: { refillBias: { banishShapes: ["diamond"] }, evoDamage: [{ when: [{ kind: "snowballAtLeast", n: 10 }, { kind: "traitMatch", match: { shape: "oval" } }], formula: { kind: "pow3" }, label: "Avalanche Roll" }] },
      }],
    ["frostbite-glide", "Permafrost Glue", "lorc/snowflake-1",
      { kind: "color_set", color: "green", target: 3 }, ["sticky", "holo", "color_blue"], ["color_blue", "streaks", "sticky", "evolutions"],
      {
        conditionShort: "3 Blue matches",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "makeSticky", target: "random", count: 1, extraHealth: 1, holoOnCrack: true }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Permafrost!" },
        ],
        modifiers: { stickyProtectsSnowball: true, evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "pow2" }, label: "Frostbite Glide" }] },
        onAscend: [{ do: "addFightScaling", stat: "holoMultBonus", amount: 0.15 }],
      }],
    ["glacier-juggernaut", "Avalanche Crash", "lorc/pine-tree",
      { kind: "snowball_reach", target: 6 }, ["board_wipe"], ["streaks"],
      {
        tagline: "At 6+ Snowball, resets Snowball to wipe the whole board and add +20% future match damage for each Snowball spent, then ends.",
        shortVerb: "1-shot: spend 6+ Snowball to wipe board & +20% each",
        oneShot: true,
        anti: ["streaks"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "resetSnowball", damagePerStack: 0, fightMultPerStack: 0.2, triggerWipe: true }, { do: "endEvolution" }], when: [{ kind: "snowballAtLeast", n: 6 }], callout: "Avalanche!" },
        ],
      }],
  ]],
  ["glass-sword", [
    ["tempered-edge", "Kintsugi Blade", "lorc/anvil-impact",
      { kind: "parry_feat", mode: "parry_or_rainbow", target: 4 }, ["holo", "parries"], ["parries", "prism"],
      {
        conditionText: "Land 4 Parries or Rainbows",
        conditionShort: "4 Parry or Rainbow",
        durationMs: 22000,
        difficultyTier: 3,
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "glassReforged" }, effects: [{ do: "convert", to: "holo", count: 2 }, { do: "widenParryWindow", pct: 50, uses: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }], callout: "Kintsugi ×1.25!" },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "pow2" }, label: "Tempered Edge" }] },
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.15 }, { do: "convert", to: "holo", count: 2 }],
      }],
    ["knife-edge-parry", "Razor Sacrifice", "lorc/bowie-knife",
      { kind: "parry_feat", mode: "any", target: 3 }, ["parries", "shields"], ["parries", "max_hearts", "evolutions"],
      {
        conditionShort: "Land 3 Parries",
        difficultyTier: 3,
        anti: ["max_hearts"],
        rules: [{ trigger: { on: "parry", perfect: true }, effects: [{ do: "shield", amount: 1 }], callout: "Razor Shield!" }],
        modifiers: { unbreakableGlass: true, upgradeParryToPerfect: true, evoMultiplier: [{ when: [{ kind: "hasShield" }, { kind: "wasParry" }], formula: { kind: "exp", base: 2 }, label: "Knife-Edge Parry" }] },
        openingEffects: [{ do: "cutMaxHearts", amount: 1, minRemaining: 1 }],
        onAscend: [{ do: "shield", amount: 1 }],
      }],
    ["diamond-cleave", "Intentional Shatter", "lorc/diamond-hard",
      { kind: "clean_streak", target: 6 }, ["destruction"], ["streaks"],
      {
        conditionText: "Hit 6 clean matches",
        conditionShort: "6 clean matches",
        tagline: "Shatter Glass Sword on your next manual match for 3× damage, a 3×3 blast, and ×1.5 future match damage, then ends.",
        shortVerb: "1-Shot: shatter Glass for 3×, 3×3 blast & ×1.5 matches",
        oneShot: true,
        anti: ["streaks"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "shatterGlass", blastArea: { shape: "block", cols: 3, rows: 3 } }, { do: "addFightMult", mode: "multiply", amount: 1.5 }, { do: "endEvolution" }], callout: "Shatter ×1.5!" },
        ],
        modifiers: { conditionalMultiplier: [{ when: [{ kind: "manualSetOnly" }], multiplier: 3 }] },
      }],
  ]],
  ["devils-bargain", [
    ["blood-tithe", "Skipped-Parry Grudge", "zeromancer/heart-minus",
      { kind: "board_state", check: "hearts_low", threshold: 1, setsRequired: 4 }, ["destruction"], ["parries", "vitality", "shields", "evolutions"],
      {
        conditionText: "Make 4 matches at half hearts or fewer",
        conditionShort: "4 low-heart matches",
        difficultyTier: 3,
        ascensionTargetStep: 3,
        anti: ["parries", "vitality", "shields"],
        rules: [
          { trigger: { on: "parrySkipped" }, effects: [{ do: "explode", area: { shape: "block", cols: 2, rows: 2 } }], callout: "Grudge!" },
          { trigger: { on: "manualSet" }, effects: [{ do: "forfeitShield", amount: 1, thenEffects: [{ do: "explode", area: { shape: "block", cols: 2, rows: 2 } }] }], when: [{ kind: "hasShield" }], callout: "Shattered!", maxPerTurn: 1 },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "missingHeartsAtLeast", n: 1 }], formula: { kind: "pow2" }, label: "Blood Tithe" }] },
      }],
    ["brimstone-contract", "Brimstone Pact", "skoll/pentacle",
      { kind: "color_set", color: "red", target: 3 }, ["burn", "color_orange"], ["vitality", "color_orange", "color_blue", "evolutions"],
      {
        conditionShort: "3 Orange matches",
        anti: ["color_blue"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "ignite", count: 3 }, { do: "setRefillBias", bias: { forceColor: "red" }, scope: "matched_slots" }, { do: "addFightScaling", stat: "burnMult", multiply: 1.25 }], when: [{ kind: "heartsAtMost", n: 1 }], callout: "Brimstone!" },
          { trigger: { on: "set" }, effects: [{ do: "ignite", count: 3 }, { do: "setRefillBias", bias: { forceColor: "red" }, scope: "matched_slots" }, { do: "addFightScaling", stat: "burnMult", multiply: 1.25 }], when: [{ kind: "traitMatch", match: { color: "red" } }, { kind: "heartsAtLeast", n: 2 }], callout: "Brimstone!" },
        ],
        modifiers: { refillBias: { banishColors: ["green"] }, evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "pow2" }, label: "Brimstone Contract" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }, { do: "ignite", count: 3 }],
      }],
    ["faustian-zenith", "Hollow Vessel", "delapouite/devil-mask",
      { kind: "board_state", check: "hearts_low", threshold: 1, setsRequired: 4 }, ["max_hearts", "destruction"], ["vitality", "max_hearts", "evolutions"],
      {
        conditionText: "Make 4 matches at half hearts or fewer",
        conditionShort: "4 low-heart matches",
        difficultyTier: 3,
        ascensionTargetStep: 3,
        anti: ["vitality"],
        rules: [
          { trigger: { on: "healBlocked" }, effects: [{ do: "explode", area: { shape: "block", cols: 2, rows: 2 } }, { do: "emptyHeart", amount: 1, maxPerFight: 4 }], callout: "Hollow!" },
        ],
        modifiers: { blockHealing: true, evoMultiplier: [{ when: [{ kind: "heartsAtMost", n: 1 }], formula: { kind: "exp", base: 3 }, label: "Faustian Zenith" }] },
      }],
  ]],
  ["tightrope", [
    ["high-wire-act", "Tighter Rope", "darkzaitzev/acrobatic",
      { kind: "trick_payout", trick: "tightrope", target: 4 }, ["streaks"], ["streaks", "field_size"],
      {
        conditionText: "Land 4 Tightrope Matches",
        conditionShort: "4 Tightrope Matches",
        ascensionTargetStep: 2,
        anti: ["field_size"],
        rules: [{ trigger: { on: "trick", kind: "tightrope" }, effects: [{ do: "shrinkBoard", count: 1 }], callout: "Tighter Rope!" }],
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "mul", coeff: 5 }, label: "High-Wire Act" }] },
      }],
    ["compass-walk", "Row Tightrope", "delapouite/direction-signs",
      { kind: "board_geometry", geometry: "same_row", target: 3 }, ["board_power", "streaks"], ["board_power", "streaks", "evolutions"],
      {
        conditionText: "Make 3 matches in one row or column",
        conditionShort: "3 line matches",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        rules: [
          { trigger: { on: "trick", kind: "tightrope" }, effects: [{ do: "empowerSlots", amount: 4, target: "matched_row" }], when: [{ kind: "setInSingleRow" }], callout: "Row Walk +4!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "setInSingleRow" }, { kind: "tightropeStreakAtLeast", n: 3 }], formula: { kind: "exp", base: 3 }, label: "Compass Walk" }] },
      }],
    ["acrobat-encore", "Leap of Faith", "delapouite/tightrope",
      { kind: "trick_payout", trick: "tightrope", target: 5 }, ["destruction"], ["streaks"],
      {
        conditionText: "Land 5 Tightrope Matches",
        conditionShort: "5 Tightrope Matches",
        tagline: "Hit a 5+ Tightrope streak for a 3×3 blast and +5% future match damage per streak step, then ends.",
        shortVerb: "1-Shot: 5+ rope streak for 3×3 blast & +5%/step",
        oneShot: true,
        anti: ["streaks"],
        rules: [
          { trigger: { on: "trick", kind: "tightrope" }, effects: [{ do: "explode", area: { shape: "block", cols: 3, rows: 3 } }, { do: "addFightMult", mode: "add", amount: 0.05, per: "tightropeStreak" }, { do: "endEvolution" }], when: [{ kind: "tightropeStreakAtLeast", n: 5 }], callout: "Leap of Faith!" },
        ],
      }],
  ]],
  ["understudy", [
    ["dress-rehearsal", "Tight Stage", "delapouite/theater",
      { kind: "understudy_mirror", mode: "left_weapon_proc", target: 7 }, ["echoes"], ["echoes", "field_size"],
      {
        conditionText: "Trigger left weapon 7 times",
        ascensionTargetStep: 6,
        anti: ["field_size"],
        modifiers: { understudyCopyBothWhenCompact: true, evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "add", base: 6 }, label: "Dress Rehearsal" }] },
        openingEffects: [{ do: "shrinkBoard", count: 3 }],
      }],
    ["body-double", "Shaded Double", "lorc/backup",
      { kind: "understudy_mirror", mode: "left_weapon_proc", target: 8 }, ["shading", "echoes", "evolutions"], ["shading", "echoes"],
      {
        conditionText: "Trigger left weapon 8 times",
        ascensionTargetStep: 6,
        rules: [
          { trigger: { on: "manualSet" }, when: [{ kind: "shadingActive" }], effects: [{ do: "bumpEvoCounter", amount: 1 }], everyNth: 4, callout: "Double +1 EVO!" },
        ],
        modifiers: { understudyDoubleLeftInShading: true },
        openingEffects: [{ do: "triggerShading", ms: 12000 }],
        onAscend: [{ do: "triggerShading", ms: 12000 }],
      }],
    ["doppelganger-cast", "Holo Encore", "lorc/double-face-mask",
      { kind: "understudy_mirror", mode: "left_weapon_proc", target: 7 }, ["echoes"], ["holo", "echoes"],
      {
        conditionText: "Trigger left weapon 7 times",
        difficultyTier: 3,
        ascensionTargetStep: 6,
        anti: ["holo"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "drainHolo", count: 1, thenEffects: [{ do: "refireLeftWeapon", times: 1 }] }], when: [{ kind: "holoOnBoardAtLeast", n: 1 }], callout: "Holo Encore!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Doppelganger Cast" }] },
        onAscend: [{ do: "convert", to: "holo", count: 1 }],
      }],
  ]],
  ["cursed-idol", [
    ["evil-eye", "Hex Vitality", "skoll/evil-eyes",
      { kind: "trick_payout", trick: "curse", target: 3 }, ["vitality", "max_hearts"], ["hazards"],
      {
        conditionText: "Match 3 unlocked Cursed cards",
        conditionShort: "3 Curse cards",
        rules: [
          { trigger: { on: "trick", kind: "curse" }, effects: [{ do: "heal", amount: 1 }, { do: "emptyHeart", amount: 1, maxPerFight: 3 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }], callout: "Hex ×1.25!", everyNth: 3 },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "pow2" }, label: "Evil Eye" }] },
        onAscend: [{ do: "heal", amount: 1 }],
      }],
    ["ancient-relic", "Pink Hex", "lorc/tribal-mask",
      { kind: "color_set", color: "purple", target: 3 }, ["color_pink"], ["color_pink", "hazards", "evolutions"],
      {
        conditionShort: "3 Pink matches",
        anti: ["hazards"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "unlockAllCurses", damageEach: 20 }], when: [{ kind: "traitMatch", match: { color: "purple" } }], callout: "Pink Hex!" },
        ],
        modifiers: { curseFlipPink: true, evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "purple" } }], formula: { kind: "pow2" }, label: "Ancient Relic" }] },
      }],
    ["hex-monolith", "Blood Curse", "lorc/cursed-star",
      { kind: "trick_payout", trick: "curse", target: 3 }, ["shields"], ["hazards", "vitality", "evolutions"],
      {
        conditionText: "Match 3 unlocked Cursed cards",
        conditionShort: "3 Curse cards",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["vitality", "hazards"],
        modifiers: { matchLockedCursesWithHeart: { damageMult: 3, shieldOnce: true }, evoMultiplier: [{ when: [{ kind: "heartsAtMost", n: 3 }], formula: { kind: "pow2" }, label: "Hex Monolith" }] },
      }],
  ]],
  ["chain-gang", [
    ["shackle-line", "Sticky Sentence", "lorc/manacles",
      { kind: "special_cards_matched", cardTag: "chained", target: 3 }, ["sticky", "marks"], ["sticky", "links", "evolutions"],
      {
        conditionShort: "3 Chained cards",
        difficultyTier: 3,
        anti: ["links"],
        rules: [
          { trigger: { on: "singleChainedMatched" }, effects: [{ do: "makeSticky", target: "chained_partner", extraHealth: 1, bounty: 20, asPinata: true }], callout: "Shackled Piñata!" },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "pow3" }, label: "Shackle Line" }] },
      }],
    ["ball-and-chain", "Heavy Iron Anchor", "delapouite/flail",
      { kind: "trick_payout", trick: "chain", target: 3 }, ["board_power", "links"], ["board_wipe", "links", "evolutions"],
      {
        conditionText: "Match 3 Chained pairs",
        conditionShort: "3 Chained pairs",
        anti: ["board_wipe"],
        modifiers: { interceptBoardWipe: { mode: "anchor_links" }, evoMultiplier: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "pow2" }, label: "Ball and Chain" }] },
        onAscend: [{ do: "link", count: 2 }, { do: "scaleSlotPower", factor: 1.5, target: "linked", minAdd: 2 }],
      }],
    ["iron-brotherhood", "Twin Count Gang", "lorc/crossed-chains",
      { kind: "number_set", mode: "same", target: 3 }, ["number_same", "links"], ["number_same", "number_diff"],
      {
        conditionText: "Make 3 Same-Number matches",
        conditionShort: "3 same-number matches",
        anti: ["number_diff"],
        modifiers: { chainSameNumberLock: { sameNumberBonus: 0 }, refillBias: { forbid123: true }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 5 }, label: "Iron Brotherhood" }] },
      }],
  ]],
  ["thorn-bush", [
    ["rose-garden", "Last-Second Prune", "lorc/rose",
      { kind: "hazard_feat", hazardKind: "thorn", target: 3 }, ["vitality", "color_pink", "holo"], ["hazards", "evolutions"],
      {
        conditionText: "Defuse 3 Thorn cards",
        conditionShort: "3 Thorn cards",
        difficultyTier: 3,
        anti: ["hazards"],
        rules: [
          { trigger: { on: "trick", kind: "thorn" }, effects: [{ do: "heal", amount: 1 }, { do: "setRefillBias", bias: { forceColor: "purple", makeHolo: true, count: 1 }, scope: "matched_slots" }], callout: "Rose!" },
        ],
        modifiers: { conditionalMultiplier: [{ when: [{ kind: "cardInSet", tag: "thorn_final_3s" }], multiplier: 3 }], evoMultiplier: [{ formula: { kind: "pow2" }, label: "Rose Garden" }] },
      }],
    ["bramble-patch", "Triangle Briars", "lorc/thorny-tentacle",
      { kind: "shape_set", shape: "diamond", target: 3 }, ["hazards", "shape_triangle"], ["shape_triangle", "color_pink"],
      {
        conditionShort: "3 Triangle matches",
        anti: ["color_pink"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "sproutThorns", count: 2, bonusDamage: 20 }, { do: "setRefillBias", bias: { forceShape: "diamond", count: 2 }, scope: "matched_slots" }], when: [{ kind: "traitMatch", match: { shape: "diamond" } }], callout: "Triangle Briars!" },
        ],
        modifiers: { refillBias: { banishColors: ["purple"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "diamond" } }], formula: { kind: "mul", coeff: 5 }, label: "Bramble Patch" }] },
      }],
    ["crown-of-thorns", "Martyr's Crown", "lorc/crown-of-thorns",
      { kind: "hazard_feat", hazardKind: "thorn", target: 3 }, ["destruction"], ["shields", "vitality", "hazards", "evolutions"],
      {
        conditionText: "Defuse 3 Thorn cards",
        conditionShort: "3 Thorn cards",
        difficultyTier: 3,
        anti: ["vitality"],
        rules: [
          { trigger: { on: "hurt" }, effects: [{ do: "explode", area: { shape: "row" } }, { do: "addFightMult", mode: "multiply", amount: 1.4 }], callout: "Martyr ×1.4!", maxPerTurn: 1 },
          { trigger: { on: "shieldBlocked" }, effects: [{ do: "explode", area: { shape: "row" } }, { do: "addFightMult", mode: "multiply", amount: 1.4 }], callout: "Thorn ×1.4!", maxPerTurn: 1 },
        ],
        modifiers: { evoMultiplier: [{ formula: { kind: "pow2" }, label: "Crown of Thorns" }] },
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.25 }, { do: "explode", area: { shape: "row" } }],
      }],
  ]],
  ["rust", [
    ["patina-polish", "Blast-Proof Gold", "delapouite/amphora",
      { kind: "trick_payout", trick: "rust", target: 3 }, ["coins"], ["destruction", "hazards"],
      {
        conditionText: "Match 3 Golden Rusted cards",
        conditionShort: "3 Golden Rust",
        ascensionTargetStep: 3,
        anti: ["destruction"],
        modifiers: { blastShieldSpec: { protect: "rusting", ageRustSteps: 2 }, evoDamage: [{ formula: { kind: "pow2" }, label: "Patina Polish" }] },
        onAscend: [{ do: "advanceTricks", ms: 10000 }],
      }],
    ["old-powder", "Coin Detonator", "lorc/powder",
      { kind: "trick_payout", trick: "rust", target: 3 }, ["destruction"], ["coins", "hazards"],
      {
        conditionText: "Match 3 Golden Rusted cards",
        conditionShort: "3 Golden Rust",
        ascensionTargetStep: 3,
        anti: ["coins"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "spendCoins", amount: 8, requireHeld: true, thenEffects: [{ do: "goldenBlastAdjacent" }, { do: "addFightScaling", stat: "blastMult", amount: 0.15 }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 8 }], callout: "Gold Blast!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "holdingAtLeast", resource: "coins", n: 15 }], formula: { kind: "pow2" }, label: "Old Powder" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", amount: 0.15 }],
      }],
    ["alchemical-gold", "Gilded Liquidation", "delapouite/gold-stack",
      { kind: "trick_payout", trick: "rust", target: 3 }, ["board_wipe"], ["coins"],
      {
        conditionText: "Match 3 Golden Rusted cards",
        conditionShort: "3 Golden Rust",
        tagline: "Spend 50 battle coins on your next match to shatter every Rusted card, wipe the board, and multiply future matches by ×1.75, then ends.",
        shortVerb: "1-Shot: spend 50 coins to wipe board & ×1.75 matches",
        oneShot: true,
        anti: ["coins"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "spendCoins", amount: 50, requireHeld: true, thenEffects: [{ do: "shatterRusted", triggerWipe: true, noCoinRefund: true }, { do: "addFightMult", mode: "multiply", amount: 1.75 }, { do: "endEvolution" }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 50 }], callout: "Liquidated ×1.75!" },
        ],
      }],
  ]],
  ["tar-pit", [
    ["quicksand-snare", "Full Mire Wade", "lorc/quicksand",
      { kind: "trick_payout", trick: "tar", target: 6 }, ["board_power", "sticky"], ["sticky", "evolutions"],
      {
        conditionText: "Match 6 Tar Pit cards",
        conditionShort: "6 Tar Pit Matches",
        difficultyTier: 3,
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "empowerSlots", amount: 4, target: "tar_row" }], when: [{ kind: "setInTarRow" }], callout: "Mire!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "setInTarRow" }], formula: { kind: "exp", base: 2 }, label: "Quicksand Snare" }] },
      }],
    ["mangrove-mire", "Oil Slick Ignition", "delapouite/swamp",
      { kind: "color_set", color: "red", target: 3 }, ["burn", "color_orange"], ["sticky", "color_orange", "evolutions"],
      {
        conditionShort: "3 Orange matches",
        anti: ["sticky"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "stripSticky", target: "tar_row", igniteRow: true }, { do: "addFightScaling", stat: "burnMult", multiply: 1.3 }], when: [{ kind: "cardInSet", tag: "tar_orange" }], callout: "Oil Slick!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "pow2" }, label: "Mangrove Mire" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }],
      }],
    ["fossil-amber", "Amber Expansion", "delapouite/sticky-boot",
      { kind: "resource_action", action: "sticky_broken", target: 3 }, ["field_size", "number_diff"], ["sticky"],
      {
        conditionShort: "Crack 3 Sticky",
        rules: [
          { trigger: { on: "stickyBroken" }, effects: [{ do: "growBoard", count: 2 }, { do: "setRefillBias", bias: { balanced123: true }, scope: "next_refill" }], callout: "Amber Growth!", maxPerTurn: 2 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtLeast", n: 13 }], formula: { kind: "mul", coeff: 4 }, label: "Fossil Amber" }] },
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.2 }, { do: "growBoard", count: 1 }],
      }],
  ]],
  ["decoy", [
    ["private-eye", "Marked Surveillance", "lorc/fedora",
      { kind: "trick_payout", trick: "decoy", target: 3 }, ["marks", "holo"], ["hints", "evolutions"],
      {
        conditionText: "Match 3 Decoy pairs",
        conditionShort: "3 Decoy pairs",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["hints"],
        rules: [
          { trigger: { on: "hintUsed" }, effects: [{ do: "transformBoardCards", target: "decoy_pairs", makeMarked: true, makeHolo: true }, { do: "addFightMult", mode: "multiply", amount: 1.25 }], callout: "Unmasked ×1.25!" },
          { trigger: { on: "trick", kind: "decoy" }, effects: [{ do: "markCard", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }], callout: "Exposed ×1.25!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "pow2" }, label: "Private Eye" }] },
        onAscend: [{ do: "hint", amount: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
    ["red-herring", "Decoy Trap", "delapouite/plastic-duck",
      { kind: "trick_payout", trick: "decoy", target: 3 }, ["shields", "destruction"], ["parries", "shields", "evolutions"],
      {
        conditionText: "Match 3 Decoy pairs",
        conditionShort: "3 Decoy pairs",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        anti: ["parries"],
        rules: [
          { trigger: { on: "parrySkipped" }, effects: [{ do: "sacrificeDecoy", blastRowDamage: 35, thenEffects: [{ do: "shield", amount: 1, scope: "wave" }, { do: "addFightMult", mode: "multiply", amount: 1.35 }] }], callout: "Decoy Trap ×1.35!" },
          { trigger: { on: "trick", kind: "decoy" }, effects: [{ do: "explode", area: { shape: "random", count: 3 } }], when: [{ kind: "hasShield" }], callout: "Red Herring!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "hasShield" }], formula: { kind: "exp", base: 1.5 }, label: "Red Herring" }] },
        onAscend: [{ do: "shield", amount: 1, scope: "wave" }, { do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
    ["master-counterfeit", "Shading Mirage", "lorc/domino-mask",
      { kind: "exact_diff_traits", diffCount: 1, target: 3 }, ["shading", "echoes", "holo"], ["shading", "prism", "evolutions"],
      {
        conditionText: "Make 3 matches where only 1 feature differs",
        conditionShort: "3 one-feature matches",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["prism"],
        rules: [
          { trigger: { on: "trick", kind: "decoy" }, effects: [{ do: "autoSet" }, { do: "convert", to: "holo", count: 2 }], when: [{ kind: "shadingActive" }], callout: "Mirage!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "shadingActive" }], formula: { kind: "pow2" }, label: "Master Counterfeit" }] },
        openingEffects: [{ do: "triggerShading", ms: 12000 }],
      }],
  ]],
  ["long-fuse", [
    ["countdown-rush", "Final Two Seconds", "delapouite/alarm-clock",
      { kind: "trick_payout", trick: "fuse", target: 3 }, ["burn", "hazards"], ["hazards", "burn", "evolutions"],
      {
        conditionText: "Match 3 hot Fuse cards",
        conditionShort: "3 hot Fuses",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "trick", kind: "fuse" }, effects: [{ do: "ignite", count: 3 }], when: [{ kind: "cardInSet", tag: "hot_fuse_final_2s" }], callout: "Final 2s!" },
        ],
        modifiers: { conditionalMultiplier: [{ when: [{ kind: "cardInSet", tag: "hot_fuse_final_2s" }], multiplier: 3 }], evoMultiplier: [{ when: [{ kind: "cardInSet", tag: "hot_fuse_final_2s" }], formula: { kind: "exp", base: 1.5 }, label: "Countdown Rush" }] },
      }],
    ["playing-with-fire", "Blue Douse", "delapouite/matchbox",
      { kind: "color_set", color: "green", target: 3 }, ["vitality", "hints"], ["color_blue", "burn", "hazards", "evolutions"],
      {
        conditionShort: "3 Blue matches",
        anti: ["burn", "hazards"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "defuseFuses", healIfAny: 1, hintIfAny: 1 }, { do: "damage", amount: 25 }, { do: "addFightMult", mode: "add", amount: 0.15 }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Doused +25!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "pow2" }, label: "Playing with Fire" }] },
        openingEffects: [{ do: "defuseFuses", healIfAny: 1, hintIfAny: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.45 }],
        onAscend: [{ do: "addFightMult", mode: "add", amount: 0.15 }, { do: "hint", amount: 1 }],
      }],
    ["demolition-clock", "Grand Finale Fuse", "delapouite/time-dynamite",
      { kind: "trick_payout", trick: "fuse", target: 4 }, ["board_wipe", "burn"], ["hazards", "burn"],
      {
        conditionText: "Match 4 hot Fuse cards",
        conditionShort: "4 hot Fuses",
        tagline: "With 2 hot Fuses on the board, matching one blows them all up, wipes the board, and multiplies future matches by ×1.75, then ends.",
        shortVerb: "1-Shot: 2 hot Fuses → wipe board & ×1.75 matches",
        oneShot: true,
        rules: [
          { trigger: { on: "trick", kind: "fuse" }, effects: [{ do: "detonateFuses", triggerWipe: true }, { do: "addFightMult", mode: "multiply", amount: 1.75 }, { do: "endEvolution" }], when: [{ kind: "hotFusesOnBoardAtLeast", n: 2 }], callout: "Grand Finale ×1.75!" },
        ],
      }],
  ]],
  ["ice-block", [
    ["glacier-clock", "Glacial Refill", "delapouite/iceberg",
      { kind: "color_set", color: "green", target: 3 }, ["color_blue", "time"], ["color_blue", "hazards", "time", "evolutions"],
      {
        conditionShort: "3 Blue matches",
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "trick", kind: "ice" }, effects: [{ do: "setRefillBias", bias: { forceColor: "green" }, scope: "matched_slots" }, { do: "freeze", ms: 3000 }], callout: "Glacial!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "pow2" }, label: "Glacier Clock" }] },
        onAscend: [{ do: "freeze", ms: 3000 }],
      }],
    ["cryo-prism", "Steam Shatter", "lorc/frozen-orb",
      { kind: "trick_payout", trick: "ice", target: 3 }, ["holo", "destruction"], ["burn", "hazards", "evolutions"],
      {
        conditionText: "Thaw 3 Ice Blocks",
        conditionShort: "Thaw 3 Ice",
        difficultyTier: 3,
        anti: ["hazards", "burn"],
        rules: [
          { trigger: { on: "weapon", kind: "fire" }, effects: [{ do: "quenchFires" }, { do: "advanceTricks", ms: 60000 }, { do: "explode", area: { shape: "block", cols: 2, rows: 2 } }, { do: "convert", to: "holo", count: 2 }], when: [{ kind: "frozenIceOnBoard" }], callout: "Steam!" },
          { trigger: { on: "weapon", kind: "explosion" }, effects: [{ do: "advanceTricks", ms: 60000 }, { do: "explode", area: { shape: "block", cols: 2, rows: 2 } }, { do: "convert", to: "holo", count: 2 }], when: [{ kind: "frozenIceOnBoard" }], callout: "Steam!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "holoOnBoardAtLeast", n: 1 }], formula: { kind: "pow2" }, label: "Cryo Prism" }] },
        onAscend: [{ do: "convert", to: "holo", count: 2 }],
      }],
    ["absolute-zero", "Frozen Echo Bank", "lorc/ice-cube",
      { kind: "trick_payout", trick: "ice", target: 3 }, ["echoes"], ["echoes", "hazards", "evolutions"],
      {
        conditionText: "Thaw 3 Ice Blocks",
        conditionShort: "Thaw 3 Ice",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        anti: ["echoes"],
        rules: [
          { trigger: { on: "trick", kind: "ice" }, effects: [{ do: "releaseBankedEchoes", max: 3 }, { do: "addFightMult", mode: "multiply", amount: 1.45 }], callout: "Thaw ×1.45!" },
        ],
        modifiers: { suppressEchoesWhileFrozen: { maxBank: 3 }, evoDamage: [{ formula: { kind: "pow3" }, label: "Absolute Zero" }] },
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.25 }],
      }],
  ]],
  ["greedy-chest", [
    ["treasure-hunt", "Gilded Expansion", "skoll/open-treasure-chest",
      { kind: "trick_payout", trick: "chest", target: 3 }, ["field_size", "coins"], ["marks", "coins"],
      {
        conditionText: "Open 3 Greedy Chests",
        conditionShort: "Open 3 Chests",
        rules: [
          { trigger: { on: "chestUnopenedSet" }, effects: [{ do: "growBoard", count: 1 }, { do: "coins", amount: 5 }], callout: "Gilded!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "pow2" }, label: "Treasure Hunt" }] },
        onAscend: [{ do: "spawnChests", count: 1 }],
      }],
    ["mimic-bite", "Mimic Compact", "delapouite/mimic-chest",
      { kind: "trick_payout", trick: "chest", target: 3 }, ["coins"], ["marks", "field_size", "vitality", "evolutions"],
      {
        conditionText: "Open 3 Greedy Chests",
        conditionShort: "Open 3 Chests",
        difficultyTier: 3,
        ascensionTargetStep: 3,
        anti: ["field_size", "vitality"],
        modifiers: { chestCompactMode: { growthPerSet: 14, biteThreshold: 24, biteHearts: 1 }, evoMultiplier: [{ when: [{ kind: "boardAtMost", n: 12 }], formula: { kind: "pow2" }, label: "Mimic Bite" }] },
        openingEffects: [{ do: "shrinkBoard", count: 3 }],
      }],
    ["kings-vault", "Wipe Treasure", "lorc/crown",
      { kind: "trick_payout", trick: "chest", target: 3 }, ["marks", "coins"], ["board_wipe", "marks"],
      {
        conditionText: "Open 3 Greedy Chests",
        conditionShort: "Open 3 Chests",
        difficultyTier: 3,
        anti: ["evolutions"],
        rules: [
          { trigger: { on: "boardWipe" }, effects: [{ do: "spawnChests", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.75 }], callout: "Vault ×1.75!" },
          { trigger: { on: "trick", kind: "chest" }, when: [{ kind: "evoCounterAtLeast", n: 4 }], effects: [{ do: "spendEvoCounter", amount: "all", minRequired: 4, perSpent: { coinsEach: 10 }, thenEffects: [{ do: "wipeBoard" }] }], callout: "Vault Cash-In!" },
        ],
        modifiers: { chestWipeDoubleAndRespawn: true },
        onAscend: [{ do: "spawnChests", count: 1 }],
      }],
  ]],
  ["hot-potato", [
    ["hot-shrapnel", "Orange Toss", "delapouite/fried-eggs",
      { kind: "trick_payout", trick: "potato", target: 3 }, ["color_orange", "burn"], ["marks", "color_orange"],
      {
        conditionText: "Match 3 Hot cards",
        conditionShort: "3 Hot cards",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "passHotPotato", damage: 20 }, { do: "setRefillBias", bias: { forceColor: "red" }, scope: "matched_slots" }, { do: "addFightScaling", stat: "burnMult", multiply: 1.25 }], when: [{ kind: "traitMatch", match: { color: "red" } }], callout: "Orange Toss!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "pow2" }, label: "Hot Shrapnel" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.25 }],
      }],
    ["sizzle-sprint", "Bolt Toss", "delapouite/speedometer",
      { kind: "quick_sets", withinMs: 5000, target: 4 }, ["shape_bolt", "streaks"], ["marks", "streaks", "shape_circle"],
      {
        conditionShort: "4 quick matches",
        tagline: "Banish Circles; fast Hot Potato matches (under 5s) refill 2 Bolts, add +2 Speed Combo, and add +15% to future matches.",
        shortVerb: "Banish Circles; fast Potato gives 2 Bolts, Combo & +15%",
        ascensionTargetStep: 2,
        anti: ["shape_circle"],
        rules: [
          { trigger: { on: "trick", kind: "potato" }, effects: [{ do: "setRefillBias", bias: { forceShape: "squiggle", count: 2 }, scope: "matched_slots" }, { do: "comboStep", amount: 2 }, { do: "addFightMult", mode: "add", amount: 0.15 }], when: [{ kind: "timeSinceLastSetAtMost", ms: 5000 }], callout: "Bolt Toss +15%!" },
        ],
        modifiers: { refillBias: { banishShapes: ["oval"] } },
        onAscend: [{ do: "addFightMult", mode: "add", amount: 0.15 }],
      }],
    ["volcanic-toss", "Cool Off", "delapouite/fire-gem",
      { kind: "color_set", color: "green", target: 3 }, ["shields", "vitality"], ["color_blue", "burn", "marks"],
      {
        conditionShort: "3 Blue matches",
        anti: ["burn", "evolutions"],
        rules: [
          { trigger: { on: "trick", kind: "potato" }, effects: [{ do: "quenchFires", thenEffects: [{ do: "heal", amount: 1 }, { do: "shield", amount: 1, scope: "wave" }] }], callout: "Cooled Off!", maxPerWave: 2 },
          { trigger: { on: "set" }, effects: [{ do: "ignite", count: 2 }, { do: "addFightMult", mode: "add", amount: 0.15 }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Steam +15%!", everyNth: 2, maxPerTurn: 1 },
        ],
        openingEffects: [
          { do: "suppressEvolution", target: "other", thenEffects: [{ do: "heal", amount: 1 }, { do: "ignite", count: 3 }] },
          { do: "addFightMult", mode: "multiply", amount: 1.4 },
        ],
        onAscend: [{ do: "shield", amount: 1, scope: "wave" }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
  ]],
  ["twin-seed", [
    ["burning-twins", "Twin Links", "lorc/twin-shell",
      { kind: "trick_payout", trick: "twin", target: 3 }, ["links", "destruction"], ["links", "destruction"],
      {
        conditionText: "Match 3 Twin cards",
        conditionShort: "3 Twin cards",
        rules: [
          { trigger: { on: "trick", kind: "twin" }, effects: [{ do: "addFightScaling", stat: "linkDamageMult", amount: 0.2 }], callout: "Twin Link +20%!" },
        ],
        modifiers: { twinAutoLink: { damagePerLink: 12 }, evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "mul", coeff: 4 }, label: "Burning Twins" }] },
        onAscend: [{ do: "link", count: 2 }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.15 }],
      }],
    ["sprouting-doubles", "Circle Twins", "lorc/sprout",
      { kind: "shape_set", shape: "oval", target: 3 }, ["shape_circle", "sticky"], ["shape_circle", "shape_triangle"],
      {
        conditionShort: "3 Circle matches",
        anti: ["shape_triangle"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "duplicateCards", count: 2, makeSticky: true, bounty: 22 }, { do: "addFightMult", mode: "add", amount: 0.15 }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Circle Twins +15%!" },
        ],
        modifiers: { refillBias: { banishShapes: ["diamond"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "oval" } }], formula: { kind: "mul", coeff: 5 }, label: "Sprouting Doubles" }] },
        onAscend: [
          { do: "duplicateCards", count: 2, makeSticky: true, bounty: 22 },
          { do: "addFightMult", mode: "multiply", amount: 1.15 },
        ],
      }],
    ["mirrored-echo", "Twin Echoes", "lorc/body-swapping",
      { kind: "trick_payout", trick: "twin", target: 4 }, ["echoes", "number_same"], ["destruction", "echoes"],
      {
        conditionText: "Match 4 Twin cards",
        conditionShort: "4 Twin cards",
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "trick", kind: "twin" }, effects: [{ do: "autoSet", priority: "same_number" }], when: [{ kind: "chance", pct: 35 }], callout: "Twin Echo!", maxPerTurn: 1 },
          { trigger: { on: "trick", kind: "twin" }, effects: [{ do: "addFightScaling", stat: "echoDamageMult", amount: 0.15 }], callout: "Echo +15%!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 4 }, label: "Mirrored Echo" }] },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", amount: 0.15 }],
      }],
  ]],
  ["fog-lantern", [
    ["lighthouse-beam", "Lighthouse Sweep", "delapouite/fog-light",
      { kind: "trick_payout", trick: "fog", target: 3 }, ["color_blue", "destruction"], ["hazards", "streaks", "evolutions"],
      {
        conditionText: "Match 3 Fog-revealed cards",
        conditionShort: "3 Fog cards",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        rules: [
          { trigger: { on: "trick", kind: "fog" }, effects: [{ do: "laser", area: { shape: "matched_column" } }, { do: "empowerSlots", amount: 2, target: "matched" }, { do: "addFightMult", mode: "multiply", amount: 1.35 }], when: [{ kind: "cardInSet", tag: "fog_within_4s" }], callout: "Lighthouse ×1.35!" },
        ],
        modifiers: { fogFlipBlue: true, evoMultiplier: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "pow2" }, label: "Lighthouse Beam" }] },
        onAscend: [{ do: "addFightScaling", stat: "laserDamage", amount: 4 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
    ["smoke-bomb", "Fog Horn Hint", "darkzaitzev/smoke-bomb",
      { kind: "trick_payout", trick: "fog", target: 3 }, ["marks", "board_power"], ["hints", "hazards"],
      {
        conditionText: "Match 3 Fog-revealed cards",
        conditionShort: "3 Fog cards",
        anti: ["hints", "hazards"],
        rules: [
          { trigger: { on: "hintUsed" }, effects: [{ do: "transformBoardCards", target: "flipped_fog", makeMarked: true }, { do: "empowerBoard", amount: 15 }], callout: "Fog Horn +15!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "mul", coeff: 4 }, label: "Smoke Bomb" }] },
      }],
    ["whiteout-mirage", "Shading Mist", "lorc/fluffy-cloud",
      { kind: "patient_sets", minGapMs: 5000, target: 3 }, ["shading", "holo", "board_power"], ["hazards", "shading", "time"],
      {
        conditionText: "Make 3 slow matches (5s+)",
        conditionShort: "3 slow matches (5s+)",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["streaks"],
        rules: [
          { trigger: { on: "fogFlipped" }, effects: [{ do: "triggerShading", ms: 8000 }, { do: "transformBoardCards", target: "last_event_slots", makeHolo: true }, { do: "empowerSlots", amount: 2, target: "last_slot" }], callout: "Shading Mist!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "shadingActive" }], formula: { kind: "pow2" }, label: "Whiteout Mirage" }] },
        onAscend: [{ do: "convert", to: "holo", count: 2 }],
      }],
  ]],
  ["field-stone", [
    ["fertile-expanse", "Fertile Expanse", "lorc/field",
      { kind: "board_state", check: "board_at_least", threshold: 15, setsRequired: 6 }, ["field_size"], ["field_size"],
      {
        conditionText: "Score 6 matches on a 15+ card field",
        conditionShort: "6 matches on 15+ cards",
        difficultyTier: 1,
        ascensionTargetStep: 5,
        isWorkhorse: true,
        modifiers: { setMultPerScale: [{ scale: "cardsAbove12", perUnit: 0.1 }], evoDamage: [{ when: [{ kind: "boardAtLeast", n: 13 }], formula: { kind: "add", base: 5 }, label: "Fertile Expanse" }] },
        openingEffects: [{ do: "growBoard", count: 3 }],
      }],
    ["megalith-quiver", "Row by Row", "lorc/stone-sphere",
      { kind: "board_geometry", geometry: "same_row", target: 3 }, ["field_size", "board_power"], ["field_size", "board_power"],
      {
        conditionText: "Make 3 matches in one row or column",
        conditionShort: "3 line matches",
        tagline: "Matching 3 cards in one row or column adds 3 cards, +4 permanent Board-Slot Power to that line, and +20% match damage.",
        shortVerb: "Line match (row/col): +3 cards, +4 line Slots & +20%",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "growBoard", count: 3 }, { do: "empowerSlots", amount: 4, target: "matched_row" }, { do: "addFightMult", mode: "add", amount: 0.2 }], when: [{ kind: "setInSingleRow" }], callout: "Row by Row +20%!" },
        ],
        onAscend: [{ do: "scaleSlotPower", factor: 1.3, target: "all", minAdd: 3 }, { do: "addFightMult", mode: "add", amount: 0.15 }],
      }],
    ["horizon-monolith", "Horizon Monolith", "lorc/stone-tablet",
      { kind: "board_state", check: "board_at_least", threshold: 18, setsRequired: 5 }, ["field_size", "sticky"], ["field_size", "sticky", "evolutions"],
      {
        conditionText: "Score 5 matches on an 18+ card field",
        conditionShort: "5 matches on 18+ cards",
        durationMs: 22000,
        difficultyTier: 3,
        ascensionTargetStep: 3,
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtLeast", n: 21 }], formula: { kind: "pow3" }, label: "Horizon Monolith" }] },
        openingEffects: [{ do: "growBoard", count: 6 }, { do: "makeSticky", target: "all", extraHealth: 1 }],
      }],
  ]],
  ["growth-seed", [
    ["overgrowth-bloom", "Overgrowth Bloom", "lorc/vine-flower",
      { kind: "weapon_proc", procKind: "growth", target: 3 }, ["board_power", "field_size"], ["field_size", "board_wipe"],
      {
        conditionText: "Grow the field 3 times",
        conditionShort: "Grow field 3×",
        difficultyTier: 1,
        rules: [
          { trigger: { on: "fieldGrew" }, effects: [{ do: "empowerSlots", amount: 3, target: "bottom_row" }], callout: "Overgrowth +3!", maxPerTurn: 2 },
          { trigger: { on: "boardWipe" }, effects: [{ do: "growBoard", count: 3 }, { do: "scaleSlotPower", factor: 1.3, target: "all", minAdd: 1 }], callout: "Regrowth ×1.3!" },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "add", base: 5 }, label: "Overgrowth Bloom" }] },
      }],
    ["sunflower-harvest", "Prune & Harvest", "delapouite/sunflower",
      { kind: "board_state", check: "board_at_least", threshold: 15, setsRequired: 3 }, ["vitality"], ["field_size"],
      {
        conditionText: "Score 3 matches on a 15+ card field",
        conditionShort: "3 matches on 15+ cards",
        tagline: "Shrink the board by 6 cards for 25 damage each, heal 1 heart, and boost all future matches by ×1.5, then this evolution ends.",
        shortVerb: "1-shot: shrink 6 cards, heal 1 heart & ×1.5 future matches",
        oneShot: true,
        anti: ["field_size"],
        openingEffects: [
          { do: "shrinkBoard", count: 6, damagePerPruned: 25 },
          { do: "heal", amount: 1 },
          { do: "addFightMult", mode: "multiply", amount: 1.5 },
          { do: "endEvolution" },
        ],
      }],
    ["world-tree", "1-2-3 Sprout", "lorc/oak",
      { kind: "number_set", mode: "diff", target: 4 }, ["field_size", "holo", "number_diff"], ["number_diff", "number_same"],
      {
        conditionShort: "4× Ascending Matches (1-2-3)",
        tagline: "Refills avoid repeating numbers, and every 3rd Ascending Match (1-2-3) adds 2 cards, turns 1 card Holo, and boosts matches by ×1.15.",
        shortVerb: "Refills favor 1-2-3; 3rd Ascending +2, Holo 1 & ×1.15",
        ascensionTargetStep: 2,
        anti: ["number_same"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "growBoard", count: 2 }, { do: "convert", to: "holo", count: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }], when: [{ kind: "traitMatch", match: { number: "diff" } }], callout: "1-2-3 Sprout!", everyNth: 3, maxPerTurn: 1 },
        ],
        modifiers: { refillBias: { forbidSameNumber: true } },
        onAscend: [{ do: "convert", to: "holo", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
  ]],
  ["clarity-lens", [
    ["crystal-focus", "Quench Clarity", "lorc/magnifying-glass",
      { kind: "weapon_proc", procKind: "own", target: 3 }, ["shields", "holo"], ["prism", "shading"],
      {
        conditionText: "Trigger Clarity 3 times",
        conditionShort: "Trigger Clarity 3×",
        anti: ["shading"],
        rules: [
          { trigger: { on: "clarity" }, effects: [{ do: "convert", to: "holo", count: 2 }], callout: "Crystal Holo!" },
          { trigger: { on: "clarity" }, effects: [{ do: "quenchShading", thenEffects: [{ do: "shield", amount: 1 }] }], when: [{ kind: "shadingActive" }], callout: "Quench Shield!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "holoOnBoardAtLeast", n: 1 }], formula: { kind: "mul", coeff: 5 }, label: "Crystal Focus" }] },
        onAscend: [{ do: "convert", to: "holo", count: 2 }],
      }],
    ["prism-optics", "All-Same Lens", "lorc/burning-eye",
      { kind: "number_set", mode: "same", target: 3 }, ["number_same"], ["number_same", "number_diff"],
      {
        conditionText: "Make 3 Same-Number matches",
        conditionShort: "3 same-number matches",
        anti: ["number_diff"],
        modifiers: { clarityLockSameNumber: { sameNumberMult: 2 }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 5 }, label: "Prism Optics" }] },
      }],
    ["omniscient-sweep", "Omniscient Purge", "delapouite/broom",
      { kind: "weapon_proc", procKind: "own", target: 3 }, ["board_wipe"], ["hints", "prism"],
      {
        conditionText: "Trigger Clarity 3 times",
        conditionShort: "Trigger Clarity 3×",
        tagline: "Your next manual match (or Clarity) with 2+ Hints spends 2 Hints to wipe the board and boost all future matches by ×1.75, then ends.",
        shortVerb: "1-shot: spend 2 Hints for Board Wipe & ×1.75 future hits",
        oneShot: true,
        anti: ["hints"],
        rules: [
          { trigger: { on: "clarity" }, effects: [{ do: "forfeitHints", count: 2, minRequired: 2, thenEffects: [{ do: "wipeBoard" }, { do: "addFightMult", mode: "multiply", amount: 1.75 }, { do: "endEvolution" }] }], when: [{ kind: "holdingAtLeast", resource: "hints", n: 2 }], callout: "Omniscient ×1.75!" },
          { trigger: { on: "manualSet" }, effects: [{ do: "forfeitHints", count: 2, minRequired: 2, thenEffects: [{ do: "wipeBoard" }, { do: "addFightMult", mode: "multiply", amount: 1.75 }, { do: "endEvolution" }] }], when: [{ kind: "holdingAtLeast", resource: "hints", n: 2 }], callout: "Omniscient ×1.75!" },
        ],
      }],
  ]],
  ["wild-card", [
    ["jokers-rainbow", "Joker's Shading", "delapouite/jester-hat",
      { kind: "special_cards_matched", cardTag: "wild", target: 3 }, ["shading", "prism", "holo"], ["holo", "prism", "shading"],
      {
        conditionShort: "3 Wild cards",
        difficultyTier: 3,
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "trick", kind: "wild" }, effects: [{ do: "triggerShading", ms: 10000 }, { do: "addFightMult", mode: "add", amount: 0.15 }], callout: "Joker's +15%!" },
        ],
        modifiers: { wildCountsAsRainbow: true, evoDamage: [{ when: [{ kind: "rainbowSet" }], formula: { kind: "pow2" }, label: "Joker's Rainbow" }] },
        onAscend: [{ do: "addFightMult", mode: "add", amount: 0.15 }],
      }],
    ["stacked-deck", "Wild Piñata", "lorc/poker-hand",
      { kind: "special_cards_matched", cardTag: "wild", target: 3 }, ["sticky", "coins", "holo"], ["holo", "sticky"],
      {
        conditionShort: "3 Wild cards",
        ascensionTargetStep: 2,
        modifiers: { wildsArriveSticky: { crackCoins: 10 }, evoDamage: [{ formula: { kind: "mul", coeff: 4 }, label: "Stacked Deck" }] },
      }],
    ["chaos-royal", "Wild Anchor", "delapouite/card-joker",
      { kind: "rainbow_set", target: 5 }, ["holo", "board_power"], ["board_wipe", "prism", "evolutions"],
      {
        conditionShort: "5 Rainbow Matches",
        difficultyTier: 3,
        ascensionTargetStep: 4,
        anti: ["board_wipe"],
        modifiers: { interceptBoardWipe: { mode: "wild_anchor" }, evoMultiplier: [{ when: [{ kind: "rainbowSet" }, { kind: "cardInSet", tag: "wild" }], formula: { kind: "pow2" }, label: "Chaos Royal" }] },
      }],
  ]],
  ["mending-charm", [
    ["sanctuary-pulse", "Sanctuary Pulse", "lorc/shining-heart",
      { kind: "parry_feat", mode: "full_hearts", target: 3 }, ["field_size"], ["parries", "vitality", "evolutions"],
      {
        conditionShort: "3 full-heart Parries",
        difficultyTier: 3,
        anti: ["vitality"],
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "sacrificeHeart", amount: 1, minRemaining: 1, thenEffects: [{ do: "growBoard", count: 3 }] }], when: [{ kind: "heartsFull" }], callout: "Sanctuary +3!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "wasParry" }], formula: { kind: "exp", base: 2 }, label: "Sanctuary Pulse" }] },
        onAscend: [{ do: "growBoard", count: 2 }],
      }],
    ["phoenix-pyre", "Phoenix Pyre", "lorc/fireball",
      { kind: "resource_action", action: "healed", target: 3 }, ["vitality", "marks", "sticky"], ["vitality"],
      {
        conditionShort: "Trigger 3 heals",
        tagline: "Every 2nd match heals 1 heart; each heal Marks 2 cards, makes 1 random row Sticky, and adds +15% to all future match damage.",
        shortVerb: "2nd match heals; heals Mark 2, Sticky row & +15% matches",
        rules: [
          { trigger: { on: "everyNthSet", n: 2 }, effects: [{ do: "heal", amount: 1 }], callout: "Phoenix Mend!" },
          { trigger: { on: "healed" }, effects: [{ do: "markCard", count: 2 }, { do: "makeSticky", target: "row", extraHealth: 1 }, { do: "addFightMult", mode: "add", amount: 0.15 }], callout: "Phoenix Pyre!", maxPerTurn: 1 },
        ],
        onAscend: [{ do: "markCard", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
    ["immortal-bloom", "Immortal Bloom", "lorc/heart-bottle",
      { kind: "shape_set", shape: "all_diff", target: 3 }, ["max_hearts"], ["prism", "color_orange"],
      {
        conditionText: "Make 3 all-different-shape matches",
        conditionShort: "3 all-different shapes",
        tagline: "Matches with 3 different shapes have a 35% chance for +1 Max Heart (up to +4) and +25% future match damage; Orange matches shrink the board by 1.",
        shortVerb: "3-shape matches 35% +1 Max Heart & +25%; Orange shrinks -1",
        durationMs: 22000,
        anti: ["field_size"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "emptyHeart", amount: 1, fill: true, maxPerFight: 4 }, { do: "addFightMult", mode: "add", amount: 0.25 }], when: [{ kind: "traitMatch", match: { allDiffShape: true } }, { kind: "chance", pct: 35 }], callout: "Immortal Bloom!" },
          { trigger: { on: "set" }, effects: [{ do: "shrinkBoard", count: 1 }], when: [{ kind: "traitMatch", match: { color: "red" } }], callout: "Wither -1!" },
        ],
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
  ]],
  ["life-vessel", [
    ["vital-bastion", "Pristine Edge", "skoll/hearts",
      { kind: "board_state", check: "hearts_full", threshold: 1, setsRequired: 3 }, [], ["max_hearts", "vitality", "shields"],
      {
        conditionShort: "3 full-heart matches",
        ascensionTargetStep: 2,
        modifiers: { setMultPerScale: [{ scale: "maxHearts", perUnit: 0.1, when: [{ kind: "heartsFull" }] }], conditionalMultiplier: [{ when: [{ kind: "fullHpAndShield" }], multiplier: 1.25 }], evoDamage: [{ when: [{ kind: "heartsFull" }], formula: { kind: "mul", coeff: 5 }, label: "Vital Bastion" }] },
        onAscend: [{ do: "shield", amount: 1, scope: "wave" }, { do: "addFightMult", mode: "add", amount: 0.1 }],
      }],
    ["bloodline-beam", "Heartline Laser", "lorc/broken-heart-zone",
      { kind: "board_state", check: "hearts_full", threshold: 1, setsRequired: 4 }, ["destruction", "board_power"], ["max_hearts", "vitality"],
      {
        conditionShort: "4 full-heart matches",
        tagline: "While at full hearts, every 2nd match fires a row laser and permanently gives every spot in that row +3 Board-Slot Power.",
        shortVerb: "Full hearts: every 2nd match row-lasers & +3 row slots",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "laser", area: { shape: "matched_row" } }, { do: "empowerSlots", amount: 3, target: "matched_row" }], when: [{ kind: "heartsFull" }], callout: "Heartline Laser!", everyNth: 2 },
        ],
        onAscend: [{ do: "scaleSlotPower", factor: 1.3, target: "all", minAdd: 2 }],
      }],
    ["titans-pulse", "Crack the Vessel", "lorc/heart-organ",
      { kind: "resource_action", action: "hurt", target: 3 }, ["vitality"], ["max_hearts"],
      {
        conditionShort: "Lose 3 hearts",
        tagline: "Give up 1 Max Heart to heal to full; each Max Heart left deals 35 damage and adds +30% to all future matches, then this evolution ends.",
        shortVerb: "1-shot: -1 Max Heart → full heal & +30% per heart left",
        oneShot: true,
        anti: ["max_hearts"],
        openingEffects: [
          { do: "cutMaxHearts", amount: 1, minRemaining: 1, damagePerRemaining: 35, healToFull: true, thenEffects: [{ do: "addFightMult", mode: "add", amount: 0.3, per: "maxHearts" }] },
          { do: "endEvolution" },
        ],
      }],
  ]],
  ["life-link", [
    ["heartblast-ward", "Grudge Counter", "lorc/bleeding-heart",
      { kind: "board_state", check: "has_shield", threshold: 1, setsRequired: 3 }, ["destruction", "links"], ["parries", "vitality", "shields"],
      {
        conditionText: "Score 3 matches while Shielded",
        conditionShort: "3 Shielded matches",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["parries", "vitality", "shields"],
        rules: [
          { trigger: { on: "parrySkipped" }, effects: [{ do: "explode", area: { shape: "random", count: 4 } }, { do: "link", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.25 }], callout: "Grudge ×1.25!" },
          { trigger: { on: "manualSet" }, effects: [{ do: "forfeitShield", amount: 1, thenEffects: [{ do: "explode", area: { shape: "random", count: 4 } }, { do: "link", count: 2 }, { do: "addFightMult", mode: "add", amount: 0.25 }] }], when: [{ kind: "hasShield" }], callout: "Shield Shatter +25%!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "linksAtLeast", n: 2 }], formula: { kind: "pow2" }, label: "Heartblast Ward" }] },
        onAscend: [{ do: "link", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
    ["martyrs-retort", "Crimson Buffer", "lorc/broken-heart",
      { kind: "resource_action", action: "link_created_or_destroyed", target: 5 }, ["shields", "board_power", "destruction", "links"], ["links", "shields"],
      {
        conditionShort: "5 Link actions",
        ascensionTargetStep: 4,
        rules: [
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "shield", amount: 1 }, { do: "empowerSlots", amount: 2, target: "linked" }], callout: "Crimson Ward!", maxPerTurn: 1 },
          { trigger: { on: "shieldBlocked" }, effects: [{ do: "explode", area: { shape: "random", count: 3 } }], callout: "Retort!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "hasShield" }], formula: { kind: "add", base: 6 }, label: "Martyr's Retort" }] },
        onAscend: [{ do: "shield", amount: 1 }],
      }],
    ["crimson-superpulse", "Heart Sacrifice Beam", "lorc/burning-passion",
      { kind: "color_set", color: "purple", target: 3 }, ["destruction", "links", "color_pink"], ["color_pink", "color_orange", "vitality"],
      {
        conditionShort: "3 Pink matches",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        anti: ["color_orange", "vitality"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "sacrificeHeart", amount: 1, minRemaining: 1, thenEffects: [{ do: "laser", area: { shape: "cross" } }, { do: "setRefillBias", bias: { forceColor: "purple" }, scope: "matched_slots" }] }], when: [{ kind: "traitMatch", match: { color: "purple" } }, { kind: "heartsAtLeast", n: 2 }], callout: "Heart Beam!" },
        ],
        modifiers: { refillBias: { banishColors: ["red"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "purple" } }], formula: { kind: "pow2" }, label: "Crimson Superpulse" }] },
        onAscend: [{ do: "link", count: 2 }],
      }],
  ]],
  ["soul-harvest", [
    ["reapers-toll", "Overstuffed Soul", "lorc/scythe",
      { kind: "synergy_delta", attr: "destruction", target: 4 }, ["max_hearts"], ["vitality", "destruction"],
      {
        slotIndex: 1,
        conditionText: "Destroy 4 cards",
        conditionShort: "Destroy 4 cards",
        difficultyTier: 1,
        ascensionTargetStep: 4,
        anti: ["evolutions"],
        rules: [
          { trigger: { on: "overheal" }, effects: [{ do: "bankSoul", triggerAt: 3, maxHeartOnce: true, burstDamage: 30 }], callout: "Soul Banked!", maxPerTurn: 1 },
          { trigger: { on: "overheal" }, effects: [{ do: "addFightMult", mode: "add", amount: 0.3 }], callout: "Soul Harvest +30%!", everyNth: 3, maxPerTurn: 1 },
          { trigger: { on: "hurt" }, when: [{ kind: "evoCounterAtLeast", n: 2 }], effects: [{ do: "spendEvoCounter", amount: 2, minRequired: 2, thenEffects: [{ do: "heal", amount: 1 }, { do: "shield", amount: 1, scope: "fight" }] }], maxPerTurn: 1, callout: "Soul Cash-In!" },
        ],
        onAscend: [{ do: "heal", amount: 1 }, { do: "addFightMult", mode: "add", amount: 0.1 }],
      }],
    ["pyre-of-souls", "Ash Harvest", "skoll/burning-skull",
      { kind: "color_set", color: "red", target: 3 }, ["burn", "vitality"], ["burn", "color_orange"],
      {
        slotIndex: 0,
        conditionShort: "3 Orange matches",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "ignite", count: 2 }], when: [{ kind: "traitMatch", match: { color: "red" } }], callout: "Ash Spark!" },
          { trigger: { on: "cardBurned" }, effects: [{ do: "heal", amount: 1 }, { do: "addFightScaling", stat: "burnMult", multiply: 1.3 }], callout: "Ash Harvest ×1.3!", everyNth: 4 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "mul", coeff: 4 }, label: "Pyre of Souls" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.2 }, { do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
    ["spectral-choir", "Wipe Resurrection", "lorc/ghost",
      { kind: "synergy_delta", attr: "destruction", target: 4 }, ["vitality", "max_hearts"], ["board_wipe", "destruction"],
      {
        conditionText: "Destroy 4 cards",
        conditionShort: "Destroy 4 cards",
        ascensionTargetStep: 4,
        rules: [
          { trigger: { on: "healed" }, effects: [{ do: "explode", area: { shape: "random", count: 2 } }, { do: "addFightMult", mode: "add", amount: 0.15 }], callout: "Choir +15%!", everyNth: 2, maxPerTurn: 1 },
          { trigger: { on: "boardWipe" }, effects: [{ do: "heal", amount: 2 }, { do: "emptyHeart", amount: 1, maxPerFight: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.4 }], callout: "Resurrect ×1.4!" },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Spectral Choir" }] },
        onAscend: [{ do: "heal", amount: 1 }, { do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
  ]],
  ["revenge-linker", [
    ["tripwire-web", "Tripwire Triangles", "lorc/linked-rings",
      { kind: "resource_action", action: "link_created", target: 3 }, ["links", "shape_triangle"], ["links", "hazards"],
      {
        conditionShort: "Create 3 Links",
        difficultyTier: 1,
        rules: [
          { trigger: { on: "everyNthSet", n: 4 }, effects: [{ do: "link", count: 2 }, { do: "setRefillBias", bias: { forceShape: "diamond", count: 2 }, scope: "matched_slots" }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.2 }], callout: "Tripwire!" },
          { trigger: { on: "trapDefused" }, effects: [{ do: "link", count: 2 }, { do: "setRefillBias", bias: { forceShape: "diamond", count: 2 }, scope: "matched_slots" }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.2 }], callout: "Tripwire!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "add", base: 6 }, label: "Tripwire Web" }] },
      }],
    ["trap-counter", "Counter Snare", "lorc/wolf-trap",
      { kind: "parry_feat", mode: "any", target: 3 }, ["shields", "board_power", "links"], ["parries", "hazards", "links", "evolutions"],
      {
        conditionShort: "Land 3 Parries",
        difficultyTier: 3,
        anti: ["hazards"],
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "cleanseOneHazard", empowerLinkedSlot: 3, fallbackLinks: 2 }, { do: "shield", amount: 1, scope: "wave" }], callout: "Counter Snare!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "wasParry" }], formula: { kind: "pow2" }, label: "Trap Counter" }] },
        onAscend: [{ do: "scaleSlotPower", factor: 1.4, target: "linked", minAdd: 2 }],
      }],
    ["vendetta-matrix", "Vendetta Counter", "lorc/crossed-swords",
      { kind: "resource_action", action: "link_created_or_destroyed", target: 5 }, ["links"], ["parries", "links"],
      {
        conditionShort: "5 Link actions",
        tagline: "Your next Parry with a Link on the board doubles all Link damage and boosts future matches by ×1.4, then ends.",
        shortVerb: "1-shot: Parry with Link doubles Links & ×1.4 future hits",
        cooldownMs: 12000,
        oneShot: true,
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "addFightScaling", stat: "linkDamageMult", multiply: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.4 }, { do: "endEvolution" }], when: [{ kind: "linksAtLeast", n: 1 }], callout: "Vendetta 2×!" },
        ],
      }],
  ]],
  ["seeker-lens", [
    ["hoarders-glare", "Hoarder's Glare", "lorc/light-bulb",
      { kind: "resource_action", action: "unhinted_set", target: 4 }, ["hints"], ["hints"],
      {
        conditionShort: "4 unhinted matches",
        difficultyTier: 1,
        ascensionTargetStep: 5,
        isWorkhorse: true,
        modifiers: { setMultPerScale: [{ scale: "heldHints", perUnit: 0.2, cap: 2.5 }], evoDamage: [{ when: [{ kind: "holdingAtLeast", resource: "hints", n: 1 }], formula: { kind: "add", base: 5 }, label: "Hoarder's Glare" }] },
      }],
    ["seeker-swarm", "Hint Bounties", "lorc/chained-arrow-heads",
      { kind: "resource_action", action: "hint_used_or_gained", target: 3 }, ["marks", "sticky"], ["hints"],
      {
        conditionShort: "3 Hint actions",
        tagline: "Using a Hint Marks all 3 hinted cards as Sticky (+25 bounty) and boosts all future matches by ×1.2.",
        shortVerb: "Hints Mark 3 cards Sticky (+25) & boost matches ×1.2",
        anti: ["hints"],
        rules: [
          { trigger: { on: "hintUsed" }, effects: [{ do: "makeSticky", target: "hinted", extraHealth: 1, bounty: 25, alsoMark: true }, { do: "addFightMult", mode: "multiply", amount: 1.2 }], callout: "Hint Bounty ×1.2!" },
        ],
        onAscend: [{ do: "hint", amount: 1 }, { do: "addFightScaling", stat: "markMult", multiply: 1.2 }],
      }],
    ["eureka-flash", "Blind Genius", "delapouite/idea",
      { kind: "resource_action", action: "unhinted_set", target: 3 }, ["board_power"], ["hints", "evolutions"],
      {
        conditionShort: "3 unhinted matches",
        durationMs: 22000,
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["hints"],
        rules: [
          { trigger: { on: "hintGained" }, effects: [{ do: "forfeitHints", count: "all" }, { do: "empowerSlots", amount: 2, target: "all" }], callout: "Hints Burned +2!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "holdingZero", resource: "hints" }], formula: { kind: "pow2" }, label: "Eureka Flash" }] },
        openingEffects: [{ do: "forfeitHints", count: "all" }, { do: "empowerSlots", amount: 10, target: "all" }],
      }],
  ]],
  ["crystal-orb", [
    ["time-stop-vault", "Crystal Circles", "lorc/floating-crystal",
      { kind: "shape_set", shape: "oval", target: 3 }, ["hints", "shape_circle", "holo"], ["shape_circle", "hints"],
      {
        conditionShort: "3 Circle matches",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "setRefillBias", bias: { forceShape: "oval", makeHolo: true, count: 1 }, scope: "matched_slots" }, { do: "hint", amount: 1 }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Crystal Circle!", maxPerTurn: 1 },
        ],
        modifiers: { setMultPerScale: [{ scale: "heldHints", perUnit: 0.1, cap: 2 }], evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "oval" } }], formula: { kind: "mul", coeff: 4 }, label: "Time-Stop Vault" }] },
        onAscend: [
          { do: "addFightScaling", stat: "maxHints", amount: 1, cap: 4 },
          { do: "hint", amount: 1 },
          { do: "addFightMult", mode: "multiply", amount: 1.2 },
        ],
      }],
    ["crystal-garden", "Compact Vision", "lorc/gem-pendant",
      { kind: "resource_action", action: "hint_used_or_gained", target: 3 }, [], ["hints", "field_size"],
      {
        conditionShort: "3 Hint actions",
        anti: ["hints", "field_size"],
        rules: [{ trigger: { on: "hintUsed" }, effects: [{ do: "shrinkBoard", count: 1 }], callout: "Compact −1!" }],
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "mul", coeff: 5 }, label: "Crystal Garden" }] },
      }],
    ["astral-archive", "Astral Cash-In", "lorc/crystal-ball",
      { kind: "resource_action", action: "unhinted_set", target: 6 }, ["echoes"], ["hints"],
      {
        conditionShort: "6 unhinted matches",
        tagline: "With 2+ Hints held, your next match spends up to 3 Hints to fire 1 Echo Match each and boost all future matches by ×1.5, then ends.",
        shortVerb: "1-shot: spend 2–3 Hints for Echoes and ×1.5 future matches",
        oneShot: true,
        anti: ["hints"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "forfeitHints", count: "all", minRequired: 2, maxSpent: 3, echoPerSpent: true, thenEffects: [{ do: "addFightMult", mode: "multiply", amount: 1.5 }, { do: "endEvolution" }] }], when: [{ kind: "holdingAtLeast", resource: "hints", n: 2 }], callout: "Astral Cash-In!" },
        ],
      }],
  ]],
  ["fortunes-favor", [
    ["golden-touch", "Golden Touch", "willdabeast/gold-bar",
      { kind: "synergy_delta", attr: "coins", target: 80 }, ["coins"], ["coins", "board_power"],
      {
        slotIndex: 1,
        conditionShort: "Earn 80 coins",
        ascensionTargetStep: 80,
        anti: ["board_power", "evolutions"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "drainSlotPower", mode: "coins_and_base", coinMult: 2, baseDamagePerTen: 0 }], when: [{ kind: "slotPowerAtLeast", n: 10 }], callout: "Golden Touch!" },
          { trigger: { on: "manualSet" }, when: [{ kind: "evoCounterAtLeast", n: 3 }], effects: [{ do: "spendEvoCounter", amount: "all", minRequired: 3, perSpent: { coinsEach: 15 } }], everyNth: 3, callout: "EVO Cash-In!" },
        ],
        modifiers: { setMultPerScale: [{ scale: "coinsEarned", perUnit: 0.05, cap: 2 }] },
        onAscend: [{ do: "addFightMult", mode: "multiply", amount: 1.15 }],
      }],
    ["gold-rush-blast", "Paid Explosives", "delapouite/coins-pile",
      { kind: "weapon_proc", procKind: "coin", target: 6 }, ["destruction", "burn"], ["coins"],
      {
        slotIndex: 0,
        conditionShort: "6 coin gains",
        ascensionTargetStep: 5,
        anti: ["coins"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "spendCoins", amount: 12, requireHeld: true, thenEffects: [{ do: "explode", area: { shape: "block", cols: 2, rows: 2 } }, { do: "ignite", count: 1, target: "neighbors" }, { do: "addFightScaling", stat: "blastMult", amount: 0.1 }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 12 }], callout: "Gold Rush!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "holdingAtLeast", resource: "coins", n: 10 }], formula: { kind: "add", base: 6 }, label: "Gold Rush Blast" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", amount: 0.1 }],
      }],
    ["midas-cascade", "Golden Numbers", "lorc/gold-scarab",
      { kind: "number_set", mode: "same", target: 3 }, ["coins", "number_same"], ["number_same", "coins"],
      {
        conditionText: "Make 3 Same-Number matches",
        conditionShort: "3 Same-Number matches",
        anti: ["number_diff"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "coins", amount: 10 }, { do: "setRefillBias", bias: { forceNumber: "same_as_matched", count: 2, forbid123: true }, scope: "matched_slots" }, { do: "addFightMult", mode: "add", amount: 0.15 }], when: [{ kind: "traitMatch", match: { number: "same" } }], callout: "Midas +15%!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 5 }, label: "Midas Cascade" }] },
      }],
  ]],
  ["fortunes-blessing", [
    ["gilded-oracle", "Bounty Atlas", "delapouite/two-coins",
      { kind: "special_cards_matched", cardTag: "boosted", target: 4, perSet: true }, ["marks", "coins", "hints"], ["hints", "marks"],
      {
        conditionText: "Make 4 matches with a Gold or Power card",
        conditionShort: "4 Gold/Power matches",
        ascensionTargetStep: 4,
        rules: [
          { trigger: { on: "hintGained" }, effects: [{ do: "markCard", count: 1 }, { do: "addFightScaling", stat: "markMult", amount: 0.1 }], callout: "Bounty Atlas!", maxPerTurn: 1 },
        ],
        modifiers: { markedCardBonusCoins: 3, evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "add", base: 6 }, label: "Gilded Oracle" }] },
      }],
    ["treasure-map", "Buy-a-Row", "lorc/treasure-map",
      { kind: "special_cards_matched", cardTag: "boosted", target: 5, perSet: true }, ["field_size", "board_power"], ["coins"],
      {
        conditionText: "Make 5 matches with a Gold or Power card",
        conditionShort: "5 Gold/Power matches",
        tagline: "Every 4th match, spend 25 coins to add 3 cards with +3 permanent Board-Slot Power each and add +15% match damage.",
        shortVerb: "Every 4th match: spend 25 coins for +3 Power & +15%",
        ascensionTargetStep: 4,
        anti: ["coins"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "spendCoins", amount: 25, requireHeld: true, thenEffects: [{ do: "growBoard", count: 3 }, { do: "empowerSlots", amount: 3, target: "new_row" }, { do: "addFightMult", mode: "add", amount: 0.15 }] }], when: [{ kind: "holdingAtLeast", resource: "coins", n: 25 }], callout: "Buy-a-Row +15%!", everyNth: 4 },
        ],
        onAscend: [{ do: "scaleSlotPower", factor: 1.2, target: "all", minAdd: 1 }],
      }],
    ["sovereign-mint", "Mint Circles", "lorc/gems",
      { kind: "shape_set", shape: "oval", target: 3 }, ["shape_circle", "coins"], ["shape_circle", "shape_bolt", "coins"],
      {
        conditionShort: "3 Circle matches",
        anti: ["shape_bolt"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "coins", amount: 8 }, { do: "empowerSlots", amount: 2, target: "matched" }, { do: "setRefillBias", bias: { forceShape: "oval", count: 2 }, scope: "matched_slots" }], when: [{ kind: "traitMatch", match: { shape: "oval" } }], callout: "Mint +8 coins!" },
        ],
        modifiers: { refillBias: { banishShapes: ["squiggle"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "oval" } }], formula: { kind: "mul", coeff: 5 }, label: "Sovereign Mint" }] },
      }],
  ]],
  ["chrono-shard", [
    ["tempo-lock", "Blue Freeze Clock", "delapouite/metronome",
      { kind: "color_set", color: "green", target: 3 }, ["color_blue", "time"], ["color_blue", "color_orange", "time"],
      {
        conditionShort: "3 Blue matches",
        ascensionTargetStep: 3,
        anti: ["color_orange"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "freeze", ms: 2000 }, { do: "setRefillBias", bias: { forceColor: "green", count: 1 }, scope: "matched_slots" }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Blue Freeze!", everyNth: 2, maxPerTurn: 1 },
        ],
        modifiers: { refillBias: { banishColors: ["red"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "green" } }], formula: { kind: "mul", coeff: 5 }, label: "Tempo Lock" }] },
      }],
    ["time-sight", "Anchor Time", "delapouite/time-synchronization",
      { kind: "quick_sets", withinMs: 5000, target: 5 }, ["time"], ["board_wipe", "time", "evolutions"],
      {
        conditionShort: "5 quick (under 5s)",
        difficultyTier: 3,
        ascensionTargetStep: 4,
        anti: ["board_wipe"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "freeze", ms: 2000 }], when: [{ kind: "traitMatch", match: { color: "green" } }], callout: "Frozen +2s!", everyNth: 2 },
        ],
        modifiers: { interceptBoardWipe: { mode: "time_anchor" }, evoMultiplier: [{ when: [{ kind: "frozen" }], formula: { kind: "pow2" }, label: "Time Sight" }] },
        openingEffects: [{ do: "freeze", ms: 7000 }],
      }],
    ["chronosphere", "Bolt Overclock", "lorc/sands-of-time",
      { kind: "shape_set", shape: "squiggle", target: 3 }, ["shape_bolt", "time", "evolutions"], ["shape_bolt", "time"],
      {
        conditionShort: "3 Bolt matches",
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "setRefillBias", bias: { forceShape: "squiggle", count: 1 }, scope: "matched_slots" }, { do: "time", seconds: 2 }, { do: "ascendEvolution", target: "other", amount: 1 }], when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], callout: "Bolt Overclock!" },
          { trigger: { on: "set" }, when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], effects: [{ do: "bumpEvoCounter", amount: 1 }], everyNth: 2, callout: "Chrono +1 EVO!" },
        ],
        onAscend: [
          { do: "time", seconds: 3 },
          { do: "ascendEvolution", target: "other", amount: 1 },
          { do: "addFightMult", mode: "multiply", amount: 1.25 },
        ],
      }],
  ]],
  ["time-drop", [
    ["golden-hour", "Patient Dew", "lorc/stopwatch",
      { kind: "patient_sets", minGapMs: 5000, target: 3 }, ["vitality", "time"], ["time", "streaks", "burn"],
      {
        conditionText: "Make 3 slow matches (5+ seconds)",
        conditionShort: "3 slow (5+ sec)",
        difficultyTier: 3,
        ascensionTargetStep: 2,
        anti: ["streaks", "burn"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "resetCombo", fightMultPerStep: 0.05, thenEffects: [{ do: "time", seconds: 3 }] }, { do: "quenchFires", thenEffects: [{ do: "heal", amount: 1, maxPerEvo: 2 }] }], when: [{ kind: "timeSinceLastSetAtLeast", ms: 5000 }], callout: "Patient Dew!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "patient" }], formula: { kind: "pow2" }, label: "Golden Hour" }] },
        onAscend: [{ do: "time", seconds: 3 }, { do: "addFightMult", mode: "add", amount: 0.1 }],
      }],
    ["broken-hourglass", "Sand Shrink", "lorc/shattered-glass",
      { kind: "sets_or_proc", procKind: "time", target: 3, altSetsTarget: 5 }, ["holo"], ["field_size", "time"],
      {
        conditionText: "Make 5 matches or gain time 3 times",
        conditionShort: "5 matches or 3 Time",
        ascensionTargetStep: 2,
        anti: ["field_size", "time"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "spendTime", seconds: 5, thenEffects: [{ do: "shrinkBoard", count: 1 }, { do: "convert", to: "holo", count: 1 }] }], callout: "Sand Shrink!", everyNth: 2 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "boardAtMost", n: 11 }], formula: { kind: "mul", coeff: 5 }, label: "Broken Hourglass" }] },
      }],
    ["second-spring", "Shading Dew", "lorc/flower-twirl",
      { kind: "color_set", color: "green", target: 3 }, ["shading", "vitality", "echoes"], ["shading", "color_blue", "time"],
      {
        conditionShort: "3 Blue matches",
        difficultyTier: 3,
        ascensionTargetStep: 1,
        anti: ["shading"],
        rules: [
          { trigger: { on: "weapon", kind: "time" }, effects: [{ do: "quenchShading", thenEffects: [{ do: "heal", amount: 1 }, { do: "autoSet" }] }], when: [{ kind: "shadingActive" }], callout: "Spring Dew!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "shadingActive" }], formula: { kind: "pow2" }, label: "Second Spring" }] },
        openingEffects: [{ do: "triggerShading", ms: 15000 }],
        onAscend: [{ do: "triggerShading", ms: 15000 }],
      }],
  ]],
  ["temporal-rift", [
    ["deja-vu", "Déjà Vu Trio", "delapouite/backward-time",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["number_diff", "time", "echoes"], ["echoes", "time"],
      {
        conditionShort: "Trigger 3 Echoes",
        rules: [
          { trigger: { on: "echoSet" }, effects: [{ do: "time", seconds: 2, noRiftRetrigger: true }, { do: "addFightScaling", stat: "echoDamageMult", amount: 0.15 }], callout: "Déjà Vu!", maxPerTurn: 2 },
        ],
        modifiers: { echoRefillBias: { balanced123: true }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "diff" } }], formula: { kind: "mul", coeff: 4 }, label: "Déjà Vu" }] },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.2 }],
      }],
    ["rewind-ward", "Parry Rewind", "lorc/clockwork",
      { kind: "parry_feat", mode: "any", target: 3 }, ["links", "echoes", "parries", "time"], ["parries", "links", "evolutions"],
      {
        conditionShort: "Land 3 Parries",
        difficultyTier: 3,
        rules: [
          { trigger: { on: "parry" }, effects: [{ do: "widenParryWindow", pct: 30 }, { do: "rewindLink", count: 1, fallbackCreate: true }], callout: "Rewind +30%!" },
          { trigger: { on: "parry" }, effects: [{ do: "autoSet" }], when: [{ kind: "chance", pct: 50 }], callout: "Parry Echo!" },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "wasParry" }], formula: { kind: "pow2" }, label: "Rewind Ward" }] },
        onAscend: [{ do: "link", count: 2 }],
      }],
    ["paradox-loop", "Echo Bank", "lorc/time-trap",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["board_wipe"], ["echoes"],
      {
        conditionShort: "Trigger 3 Echoes",
        tagline: "Store your next 2 Echo Matches; your next manual match unleashes them as a Board Wipe and boosts future matches by ×1.6, then ends.",
        shortVerb: "1-shot: bank 2 Echoes for a Board Wipe & ×1.6 hits",
        oneShot: true,
        anti: ["echoes"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "releaseBankedEchoes", wipeAtCount: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.6 }, { do: "endEvolution" }], when: [{ kind: "bankedEchoesAtLeast", n: 2 }], callout: "Echo Bank ×1.6!" },
        ],
        modifiers: { suppressEchoBankCount: 2 },
      }],
  ]],
  ["catalyst-prism", [
    ["ignition-catalyst", "Holo Siphon", "delapouite/prism",
      { kind: "special_cards_matched", cardTag: "holo", target: 4, perSet: true }, ["board_power", "time", "evolutions"], ["holo"],
      {
        conditionText: "Make 4 matches with a Holo card",
        conditionShort: "4 Holo matches",
        difficultyTier: 3,
        ascensionTargetStep: 4,
        anti: ["holo"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "drainHolo", count: 1, thenEffects: [{ do: "empowerSlots", amount: 3, target: "matched" }, { do: "ascendEvolution", target: "other", amount: 1 }] }], when: [{ kind: "holoOnBoardAtLeast", n: 1 }], callout: "Holo Siphon!", everyNth: 2, maxPerTurn: 1 },
          { trigger: { on: "manualSet" }, when: [{ kind: "rainbowSet" }, { kind: "holoOnBoardAtLeast", n: 1 }], effects: [{ do: "bumpEvoCounter", amount: 1 }], everyNth: 3, maxPerTurn: 1, callout: "+1 EVO!" },
        ],
        onAscend: [{ do: "convert", to: "holo", count: 1 }, { do: "scaleSlotPower", factor: 1.25, target: "all", minAdd: 1 }],
      }],
    ["prism-cannon", "Triangle Prism Beam", "skoll/laser-burst",
      { kind: "shape_set", shape: "diamond", target: 3 }, ["destruction", "shape_triangle", "holo", "evolutions"], ["prism", "shape_triangle", "evolutions"],
      {
        conditionShort: "3 Triangle matches",
        rules: [
          { trigger: { on: "rainbow" }, effects: [{ do: "laser", area: { shape: "row" } }, { do: "setRefillBias", bias: { forceShape: "diamond", makeHolo: true, count: 1 }, scope: "matched_slots" }, { do: "addFightScaling", stat: "blastMult", amount: 0.15 }], callout: "Prism Beam!", maxPerTurn: 1 },
          { trigger: { on: "set" }, effects: [{ do: "laser", area: { shape: "row" } }, { do: "setRefillBias", bias: { forceShape: "diamond", makeHolo: true, count: 1 }, scope: "matched_slots" }, { do: "addFightScaling", stat: "blastMult", amount: 0.15 }], when: [{ kind: "traitMatch", match: { shape: "diamond" } }], callout: "Triangle Beam!", maxPerTurn: 1 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "diamond" } }], formula: { kind: "pow2" }, label: "Prism Cannon" }], evoGainBonus: 1 },
        onAscend: [{ do: "convert", to: "holo", count: 2 }, { do: "addFightScaling", stat: "blastMult", multiply: 1.2 }],
      }],
    ["harmonic-convergence", "Spectrum Collapse", "delapouite/star-formation",
      { kind: "special_cards_matched", cardTag: "holo", target: 4, perSet: true }, ["board_power"], ["holo"],
      {
        conditionText: "Make 4 matches with a Holo card",
        conditionShort: "4 Holo matches",
        oneShot: true,
        anti: ["holo", "evolutions"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "drainHolo", count: "all", slotBonusEach: 5, fightMultEach: 0.3 }, { do: "endEvolution" }], when: [{ kind: "holoOnBoardAtLeast", n: 3 }], callout: "Spectrum Collapse!" },
          { trigger: { on: "manualSet" }, when: [{ kind: "holoOnBoardAtLeast", n: 3 }, { kind: "evoCounterAtLeast", n: 1 }], effects: [{ do: "spendEvoCounter", amount: "all", minRequired: 1, perSpent: { slotPowerEach: 4, slotPowerTarget: "all" } }], callout: "Spectrum Cash-In!" },
        ],
      }],
  ]],
  ["encore-mask", [
    ["second-act", "Encore Echo", "delapouite/ticket",
      { kind: "resource_action", action: "any_evolution_started", target: 3 }, ["echoes", "color_pink", "evolutions"], ["echoes", "evolutions"],
      {
        conditionText: "Trigger 3 evolutions",
        conditionShort: "3 Evolutions",
        rules: [
          { trigger: { on: "evolutionEnd", otherOnly: true }, effects: [{ do: "setRefillBias", bias: { forceColor: "purple", count: 2 }, scope: "echo_slots" }, { do: "autoSet" }], callout: "Encore Echo!", maxPerTurn: 1 },
          { trigger: { on: "evolutionAscend", otherOnly: true }, effects: [{ do: "bumpEvoCounter", amount: 1 }], maxPerTurn: 1, callout: "Encore +1 EVO!" },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Second Act" }] },
        onAscend: [{ do: "autoSet" }],
      }],
    ["curtain-of-gold", "Quick Curtain", "delapouite/theater-curtains",
      { kind: "quick_sets", withinMs: 5000, target: 8 }, ["coins", "evolutions"], ["time", "streaks", "evolutions"],
      {
        conditionShort: "8 quick (under 5s)",
        difficultyTier: 3,
        ascensionTargetStep: 5,
        anti: ["time"],
        rules: [
          { trigger: { on: "evolutionEnd", otherOnly: true }, effects: [{ do: "spendTime", seconds: 3, thenEffects: [{ do: "addFightMult", mode: "multiply", amount: 1.2 }, { do: "addFightScaling", stat: "scalingGainMult", amount: 0.1 }] }], callout: "Curtain ×1.2!", maxPerTurn: 1 },
        ],
        modifiers: { otherEvoDurationScale: 0.75, encoreFinaleCoins: 15, evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Curtain of Gold" }], evoGainBonus: 1 },
        onAscend: [{ do: "coins", amount: 15 }, { do: "addFightMult", mode: "multiply", amount: 1.2 }],
      }],
    ["standing-ovation", "Standing Ovation", "delapouite/hand-ok",
      { kind: "color_set", color: "purple", target: 3 }, ["vitality", "max_hearts"], ["color_pink", "evolutions"],
      {
        conditionShort: "3 Pink matches",
        rules: [
          { trigger: { on: "evolutionStart", otherOnly: true }, effects: [{ do: "heal", amount: 1 }], callout: "Ovation +1♥!", maxPerWave: 2 },
          { trigger: { on: "evolutionAscend", otherOnly: true }, effects: [{ do: "heal", amount: 1 }], callout: "Ovation +1♥!", maxPerWave: 2 },
          { trigger: { on: "evolutionStart", otherOnly: true }, effects: [{ do: "emptyHeart", amount: 1, fill: true, maxPerFight: 2 }], callout: "+1 Max Heart!", maxPerFight: 2 },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "evoCounterAtLeast", n: 3 }], formula: { kind: "pow3" }, label: "Standing Ovation" }] },
      }],
  ]],
  ["echo-stone", [
    ["resonance-wave", "Resonance Wave", "lorc/resonance",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["echoes", "evolutions"], ["hazards", "marks", "holo"],
      {
        conditionShort: "Trigger 3 Echoes",
        durationMs: 22000,
        rules: [
          { trigger: { on: "trapDefused" }, effects: [{ do: "addFightScaling", stat: "echoChance", amount: 20 }], callout: "Resonance +20%!" },
          { trigger: { on: "trapDefused" }, effects: [{ do: "bumpEvoCounter", amount: 1 }], maxPerTurn: 1, callout: "+1 EVO!" },
        ],
        modifiers: { echoPriority: "hazards_marks_holo" },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.25 }],
      }],
    ["lullaby-chime", "Buddy Gem", "delapouite/harp",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["echoes"], ["echoes"],
      {
        conditionShort: "Trigger 3 Echoes",
        tagline: "Echo Matches automatically charge your other evolutions, and each one triggered adds +10% Echo chance (up to +50%).",
        shortVerb: "Echoes charge other evolutions; each adds +10% Echo",
        durationMs: 22000,
        difficultyTier: 1,
        ascensionTargetStep: 4,
        rules: [
          { trigger: { on: "evolutionStart", otherOnly: true }, effects: [{ do: "addFightScaling", stat: "echoChance", amount: 10, cap: 50 }], callout: "Buddy +10%!" },
          { trigger: { on: "evolutionAscend", otherOnly: true }, effects: [{ do: "addFightScaling", stat: "echoChance", amount: 10, cap: 50 }], callout: "Buddy +10%!" },
        ],
        modifiers: { echoPriority: "evo_charge" },
        onAscend: [{ do: "ascendEvolution", target: "other", amount: 1 }, { do: "addFightMult", mode: "add", amount: 0.15 }],
      }],
    ["echo-bomb-chorus", "Red Rum", "lorc/echo-ripples",
      { kind: "color_set", color: "red", target: 3 }, ["color_orange"], ["echoes"],
      {
        conditionShort: "3 Orange matches",
        tagline: "Every card cleared by an Echo Match is replaced with an Orange card, and each Echo boosts future Echo damage by +15%.",
        shortVerb: "Echoes refill all Orange cards and add +15% Echo damage",
        rules: [
          { trigger: { on: "echoSet" }, effects: [{ do: "addFightScaling", stat: "echoDamageMult", amount: 0.15 }], callout: "Red Rum!", maxPerTurn: 1 },
        ],
        modifiers: { echoRefillBias: { forceColor: "red" } },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.2 }],
      }],
  ]],
  ["chain-reaction", [
    ["feedback-loop", "Feedback Loop", "various-artists/infinity",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["echoes"], ["echoes"],
      {
        conditionShort: "Trigger 3 Echoes",
        tagline: "Every Echo Match adds +5% Echo chance (up to +25%) and +5 bonus Echo damage for the rest of the fight.",
        shortVerb: "Each Echo adds +5% Echo chance (max +25%) & +5 damage",
        difficultyTier: 1,
        ascensionTargetStep: 5,
        isWorkhorse: true,
        modifiers: { evoLocalEchoChancePerStack: { pctPerEcho: 5, maxPct: 25, damagePerEcho: 5 } },
        onAscend: [{ do: "addFightMult", mode: "add", amount: 0.1 }],
        resetCounters: ["feedbackEchoes"],
      }],
    ["cascade-beam", "Bolt Chain", "lorc/lightning-arc",
      { kind: "shape_set", shape: "squiggle", target: 3 }, ["echoes", "shape_bolt"], ["shape_bolt", "echoes"],
      {
        conditionShort: "3 Bolt matches",
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "autoSet" }, { do: "addFightScaling", stat: "echoDamageMult", amount: 0.2 }], when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], callout: "Bolt Echo!" },
          { trigger: { on: "manualSet" }, effects: [{ do: "autoSet" }], when: [{ kind: "traitMatch", match: { shape: "squiggle" } }, { kind: "chance", pct: 50 }], callout: "Double Bolt!" },
        ],
        modifiers: { echoRefillBias: { forceShape: "squiggle", count: 1 }, evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "squiggle" } }], formula: { kind: "mul", coeff: 5 }, label: "Cascade Beam" }] },
        onAscend: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.2 }],
      }],
    ["crystal-choir", "Ground the Circuit", "lorc/crystal-wand",
      { kind: "shape_set", shape: "squiggle", exclude: true, target: 3 }, ["destruction"], ["shape_bolt", "echoes"],
      {
        conditionText: "Make 3 non-Bolt matches",
        conditionShort: "3 non-Bolt",
        durationMs: 22000,
        anti: ["shape_bolt"],
        rules: [
          { trigger: { on: "echoSet" }, effects: [{ do: "laser", area: { shape: "row" } }, { do: "addFightScaling", stat: "blastMult", amount: 0.2 }], when: [{ kind: "traitMatch", match: { noShape: "squiggle" } }], callout: "Circuit Beam!", maxPerTurn: 1 },
        ],
        modifiers: { refillBias: { banishShapes: ["squiggle"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { noShape: "squiggle" } }], formula: { kind: "mul", coeff: 4 }, label: "Crystal Choir" }] },
        onAscend: [{ do: "addFightScaling", stat: "blastMult", multiply: 1.2 }],
      }],
  ]],
  ["cascade-core", [
    ["wildfire-echo", "Wildfire Echo", "lorc/flame-spin",
      { kind: "color_set", color: "red", target: 3 }, ["color_orange", "echoes", "burn"], ["color_orange", "echoes", "burn", "color_blue"],
      {
        conditionShort: "3 Orange matches",
        anti: ["color_blue"],
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "autoSet" }], when: [{ kind: "traitMatch", match: { color: "red" } }, { kind: "chance", pct: 50 }], callout: "Wildfire Echo!" },
          { trigger: { on: "echoSet" }, effects: [{ do: "ignite", count: 2 }, { do: "addFightScaling", stat: "burnMult", amount: 0.2 }], callout: "Wildfire +20%!", maxPerTurn: 1 },
        ],
        modifiers: { refillBias: { banishColors: ["green"] }, evoDamage: [{ when: [{ kind: "traitMatch", match: { color: "red" } }], formula: { kind: "mul", coeff: 4 }, label: "Wildfire Echo" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.2 }],
      }],
    ["ember-swarm", "Number Cascade", "delapouite/burning-forest",
      { kind: "number_set", mode: "diff", target: 5 }, ["burn", "number_diff"], ["number_diff", "number_same", "echoes"],
      {
        conditionShort: "5 Ascending Matches (1-2-3)",
        ascensionTargetStep: 4,
        anti: ["number_same"],
        rules: [
          { trigger: { on: "echoSet" }, effects: [{ do: "ignite", count: 2 }, { do: "addFightScaling", stat: "burnMult", amount: 0.2 }], callout: "Ember +20%!", maxPerTurn: 1 },
        ],
        modifiers: { echoRefillBias: { balanced123: true }, refillBias: { forbidSameNumber: true }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "diff" } }], formula: { kind: "mul", coeff: 4 }, label: "Ember Swarm" }] },
        onAscend: [{ do: "addFightScaling", stat: "burnMult", multiply: 1.2 }],
      }],
    ["solar-flare-loop", "Vent the Core", "lorc/sun",
      { kind: "weapon_proc", procKind: "echo", target: 3 }, ["vitality"], ["burn", "echoes"],
      {
        conditionShort: "Trigger 3 Echoes",
        tagline: "Boost all future Echoes by ×1.5; cancel your next 2 Echo fires to heal 1 heart and add +15 permanent Echo damage each, then ends.",
        shortVerb: "1-shot: ×1.5 Echoes; stop 2 fires for +15 damage & heal",
        oneShot: true,
        anti: ["burn", "echoes"],
        modifiers: { cancelEchoIgnitions: { count: 2, bonusEchoDamage: 15, healAmount: 1 } },
        openingEffects: [{ do: "addFightScaling", stat: "echoDamageMult", multiply: 1.5 }],
      }],
  ]],
  ["connector", [
    ["living-loom", "Living Loom", "lorc/chained-heart",
      { kind: "resource_action", action: "link_created", target: 4 }, ["links", "board_power"], ["links"],
      {
        conditionShort: "Create 4 Links",
        tagline: "Every match creates 1 Link, and whenever a Link breaks, those spots gain +2 permanent Board-Slot Power.",
        shortVerb: "Every match adds 1 Link; broken Links add +2 Slot Power",
        difficultyTier: 1,
        ascensionTargetStep: 5,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "link", count: 1 }], callout: "Loom Link!" },
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "empowerSlots", amount: 2, target: "linked" }], callout: "Loom +2!", maxPerTurn: 2 },
        ],
        onAscend: [{ do: "scaleSlotPower", factor: 1.25, target: "linked", minAdd: 1 }, { do: "addFightMult", mode: "add", amount: 0.1 }],
      }],
    ["stitch-and-mend", "Stitch & Mend", "lorc/sewing-needle",
      { kind: "resource_action", action: "link_destroyed", target: 4 }, ["vitality"], ["links", "sticky"],
      {
        conditionShort: "Destroy 4 Links",
        ascensionTargetStep: 4,
        anti: ["sticky"],
        rules: [
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "heal", amount: 1 }, { do: "stripSticky", target: "linked", damageEach: 18 }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.25 }], callout: "Stitched +25%!", everyNth: 3 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "add", base: 6 }, label: "Stitch and Mend" }] },
        onAscend: [{ do: "heal", amount: 1 }, { do: "addFightScaling", stat: "linkDamageMult", multiply: 1.2 }],
      }],
    ["circuit-breaker", "Circuit Breaker", "lorc/circuitry",
      { kind: "resource_action", action: "link_destroyed", target: 4 }, ["board_wipe"], ["links"],
      {
        conditionShort: "Destroy 4 Links",
        tagline: "Snap every Link on your next match for +15 damage and +25% future match damage per Link (5+ Links wipe the board), then ends.",
        shortVerb: "1-shot: snap all Links for +15 & +25% each (5+ wipes)",
        oneShot: true,
        anti: ["links"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "snapAllLinks", damagePerLink: 15, fightMultPerLink: 0.25, wipeAtCount: 5 }, { do: "endEvolution" }], when: [{ kind: "linksAtLeast", n: 1 }], callout: "Circuit Break!" },
        ],
      }],
  ]],
  ["web-weaver", [
    ["silk-snare", "Sticky Web", "lorc/cobweb",
      { kind: "resource_action", action: "link_destroyed", target: 5 }, ["sticky", "marks"], ["links", "sticky"],
      {
        conditionShort: "Destroy 5 Links",
        ascensionTargetStep: 4,
        rules: [
          { trigger: { on: "stickyBroken" }, effects: [{ do: "addFightScaling", stat: "linkDamageMult", amount: 0.05 }], callout: "Sticky Web!", maxPerTurn: 1 },
        ],
        modifiers: { linkedRefillStickyMarked: { bounty: 8 }, evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "add", base: 5 }, label: "Silk Snare" }] },
        onAscend: [{ do: "link", count: 1 }, { do: "addFightScaling", stat: "markMult", amount: 0.1 }],
      }],
    ["web-of-echoes", "Triangle Web", "lorc/spider-web",
      { kind: "shape_set", shape: "diamond", target: 3 }, ["shape_triangle", "echoes"], ["shape_triangle", "links"],
      {
        conditionShort: "3 Triangle matches",
        rules: [
          { trigger: { on: "manualSet" }, effects: [{ do: "setRefillBias", bias: { forceShape: "diamond" }, scope: "linked_slots" }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.2 }], when: [{ kind: "cardInSet", tag: "link_triangle" }], callout: "Triangle Web!" },
          { trigger: { on: "manualSet" }, effects: [{ do: "autoSet" }], when: [{ kind: "cardInSet", tag: "link_triangle" }, { kind: "chance", pct: 50 }], callout: "Web Echo!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "traitMatch", match: { shape: "diamond" } }], formula: { kind: "mul", coeff: 5 }, label: "Web of Echoes" }] },
      }],
    ["gilded-gossamer", "Gilded Web", "lorc/gem-chain",
      { kind: "resource_action", action: "link_destroyed", target: 3 }, ["coins", "links"], ["links", "board_wipe"],
      {
        conditionShort: "Destroy 3 Links",
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "coins", amount: 4 }], callout: "+4 coins", maxPerTurn: 3 },
          { trigger: { on: "boardWipe" }, effects: [{ do: "link", count: 3 }], callout: "Gilded Web!" },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "mul", coeff: 5 }, label: "Gilded Gossamer" }] },
      }],
  ]],
  ["neural-network", [
    ["synapse-surge", "Synapse Bolts", "lorc/brain",
      { kind: "resource_action", action: "link_created", target: 4 }, ["shape_bolt", "streaks"], ["links"],
      {
        conditionShort: "Create 4 Links",
        difficultyTier: 1,
        rules: [
          { trigger: { on: "linkCreated" }, effects: [{ do: "setRefillBias", bias: { forceShape: "squiggle", count: 1 }, scope: "linked_slots" }, { do: "comboStep", amount: 1 }], callout: "Synapse!" },
          { trigger: { on: "linkCreated" }, effects: [{ do: "addFightScaling", stat: "comboStepDamage", amount: 4 }], callout: "Synapse +4!", everyNth: 2 },
        ],
        modifiers: { evoDamage: [{ formula: { kind: "mul", coeff: 4 }, label: "Synapse Surge" }] },
      }],
    ["deep-learning", "Shading Network", "lorc/processor",
      { kind: "resource_action", action: "link_created", target: 4 }, ["shading", "links", "hints"], ["shading", "links"],
      {
        conditionShort: "Create 4 Links",
        ascensionTargetStep: 3,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "link", count: 2 }, { do: "addFightScaling", stat: "linkDamageMult", amount: 0.2 }], when: [{ kind: "shadingActive" }], callout: "Shading Links!", everyNth: 2 },
          { trigger: { on: "set" }, effects: [{ do: "hint", amount: 1 }], when: [{ kind: "shadingActive" }], callout: "+1 Hint!", everyNth: 2 },
        ],
        modifiers: { evoDamage: [{ when: [{ kind: "shadingActive" }], formula: { kind: "mul", coeff: 5 }, label: "Deep Learning" }] },
        openingEffects: [{ do: "triggerShading", ms: 15000 }],
        onAscend: [{ do: "triggerShading", ms: 15000 }, { do: "link", count: 2 }],
      }],
    ["hivemind-singularity", "Compact Hivemind", "lorc/brainstorm",
      { kind: "resource_action", action: "link_destroyed", target: 5 }, ["echoes"], ["links", "field_size", "evolutions"],
      {
        conditionShort: "Destroy 5 Links",
        difficultyTier: 3,
        ascensionTargetStep: 4,
        anti: ["field_size"],
        rules: [
          { trigger: { on: "linkDestroyed" }, effects: [{ do: "autoSet" }], when: [{ kind: "boardAtMost", n: 9 }, { kind: "chance", pct: 50 }], callout: "Hivemind!", maxPerTurn: 1 },
        ],
        modifiers: { evoMultiplier: [{ when: [{ kind: "boardAtMost", n: 9 }, { kind: "cardInSet", tag: "linked" }], formula: { kind: "pow2" }, label: "Hivemind Singularity" }] },
        openingEffects: [{ do: "shrinkBoard", count: 3 }],
      }],
  ]],
  ["echo-chamber", [
    ["overclock-web", "Same-Number Chamber", "lorc/radar-sweep",
      { kind: "resource_action", action: "link_created_or_destroyed", target: 3 }, ["number_same", "board_power"], ["number_same", "links"],
      {
        conditionShort: "3 Link actions",
        modifiers: { linkedRefillSameNumber: { slotBonus: 2 }, evoDamage: [{ when: [{ kind: "traitMatch", match: { number: "same" } }], formula: { kind: "mul", coeff: 4 }, label: "Overclock Web" }] },
        onAscend: [{ do: "scaleSlotPower", factor: 1.3, target: "linked", minAdd: 2 }],
      }],
    ["acoustic-vault", "Silent Chamber", "lorc/satellite",
      { kind: "resource_action", action: "link_destroyed", target: 3 }, ["board_power", "time"], ["destruction", "links"],
      {
        conditionShort: "Destroy 3 Links",
        ascensionTargetStep: 3,
        anti: ["destruction"],
        modifiers: { blastShieldSpec: { protect: "linked", slotBonus: 1, secondsOncePerSet: 1 }, setMultPerScale: [{ scale: "activeLinks", perUnit: 0.05 }], evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "mul", coeff: 4 }, label: "Acoustic Vault" }] },
        onAscend: [{ do: "link", count: 2 }, { do: "empowerSlots", amount: 1, target: "linked" }],
      }],
    ["chrono-symphony", "Ground & Echo", "lorc/psychic-waves",
      { kind: "shape_set", shape: "squiggle", target: 3 }, ["shape_circle", "echoes", "time", "links"], ["shape_bolt"],
      {
        conditionShort: "3 Bolt matches",
        tagline: "With 3+ Bolts on board, turn all Bolts into Circles for +3s, 2 Links, 1 Echo per 3 Bolts (up to 2), and ×1.4 future matches, then ends.",
        shortVerb: "1-shot: Bolts→Circles for 2 Links, Echoes, +3s & ×1.4",
        oneShot: true,
        anti: ["shape_bolt"],
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "transformBoardCards", target: "all_of_shape", fromShape: "squiggle", toShape: "oval", echoPerDischarged: { divisor: 3, maxEchoes: 2 }, bonusSeconds: 3 }, { do: "link", count: 2 }, { do: "addFightMult", mode: "multiply", amount: 1.4 }, { do: "endEvolution" }], when: [{ kind: "traitOnBoardAtLeast", shape: "squiggle", n: 3 }], callout: "Grounded ×1.4!" },
        ],
      }],
  ]],

  // ═══ 13 New Armory Weapons (39 Evolutions) ═══════════════════════════════
  ["card-lasso", [
    ["blast-corral", "Blast Corral", "lorc/bright-explosion",
      { kind: "trick_payout", trick: "lasso", target: 3 }, ["destruction"], ["field_size", "destruction", "evolutions"],
      {
        conditionText: "Trigger Card Lasso 3 times",
        conditionShort: "3 Lasso matches",
        tagline: "Every Card Lasso blasts all caught cards inside the box and adds +5 × {evo} damage on large 12+ boards.",
        shortVerb: "Lasso blasts caught cards; +5×{evo} on 12+ boards",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        modifiers: {
          lassoBlastsCaught: true,
          evoDamage: [{ when: [{ kind: "boardAtLeast", n: 12 }], formula: { kind: "mul", coeff: 5 }, label: "Blast Corral" }],
        },
        onAscend: [{ do: "explode", area: { shape: "random", count: 2 } }],
      }],
    ["ranch-expander", "Ranch Expander", "lorc/flowers",
      { kind: "board_state", check: "board_at_least", threshold: 12, setsRequired: 3 }, ["field_size", "board_power"], ["field_size", "evolutions"],
      {
        conditionShort: "3 matches on 12+ cards",
        tagline: "Grows the board by 3 cards right away; every Card Lasso adds +2 Card Power to the board, and matches on 12+ cards add +4 × {evo}.",
        shortVerb: "Grow +3 cards; Lasso +2 Power & 12+ cards +4×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 4 }, target: "damage" },
        openingEffects: [{ do: "growBoard", count: 3 }],
        rules: [
          { trigger: { on: "trick", kind: "lasso" }, effects: [{ do: "empowerBoard", amount: 2 }], callout: "Wide Range!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "boardAtLeast", n: 12 }], formula: { kind: "mul", coeff: 4 }, label: "Ranch Expander" }],
        },
        onAscend: [{ do: "growBoard", count: 1 }],
      }],
    ["hogtie-links", "Hogtie Links", "lorc/linked-rings",
      { kind: "trick_payout", trick: "lasso", target: 4 }, ["links"], ["links", "field_size", "evolutions"],
      {
        conditionText: "Trigger Card Lasso 4 times",
        conditionShort: "4 Lasso matches",
        tagline: "Every Card Lasso links 1 pair of cards, and matches with active Links gain +6 × {evo} base damage.",
        shortVerb: "Lasso links 1 pair; Links add +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "lasso" }, effects: [{ do: "link", count: 1 }], callout: "Hogtied!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "linksAtLeast", n: 1 }], formula: { kind: "mul", coeff: 6 }, label: "Hogtie Links" }],
        },
        onAscend: [{ do: "link", count: 1 }],
      }],
  ]],

  ["bowling-ball", [
    ["split-pickup", "Split Pickup", "lorc/laser-blast",
      { kind: "trick_payout", trick: "bowling", target: 3 }, ["destruction"], ["destruction", "evolutions"],
      {
        conditionText: "Trigger Bowling Ball 3 times",
        conditionShort: "3 Bowling lines",
        tagline: "Every Bowling Ball hit fires a column laser down the lane, and every match adds +5 × {evo} damage.",
        shortVerb: "Bowling fires column laser; +5×{evo} damage",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "bowling" }, effects: [{ do: "laser", area: { shape: "matched_column" }, bonusDamage: 6 }], callout: "Split Pickup!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Split Pickup" }],
        },
        onAscend: [{ do: "addFightScaling", stat: "blastDamage", amount: 4 }],
      }],
    ["alley-inferno", "Alley Inferno", "lorc/fireball",
      { kind: "trick_payout", trick: "bowling", target: 3 }, ["burn"], ["destruction", "burn", "evolutions"],
      {
        conditionText: "Trigger Bowling Ball 3 times",
        conditionShort: "3 Bowling lines",
        tagline: "Bowling Ball ignites 2 cards down the lane on every strike or spare, and every match adds +5 × {evo} damage.",
        shortVerb: "Bowling ignites 2 cards; +5×{evo} damage",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "bowling" }, effects: [{ do: "ignite", count: 2, target: "row" }], callout: "Flame Lane!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Alley Inferno" }],
        },
        onAscend: [{ do: "addFightScaling", stat: "burnDamage", amount: 4 }],
      }],
    ["perfect-game", "Perfect Game", "lorc/trophy",
      { kind: "trick_payout", trick: "bowling", target: 6 }, ["board_wipe", "destruction"], ["destruction"],
      {
        conditionText: "Trigger Bowling Ball 6 times",
        conditionShort: "6 Bowling lines",
        tagline: "Wipes the whole board for +60 bonus damage and boosts all future matches by ×1.20, then ends.",
        shortVerb: "1-shot: Board Wipe +60 & future matches ×1.20",
        oneShot: true,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "damage", amount: 60 }, { do: "wipeBoard" }, { do: "addFightMult", mode: "multiply", amount: 1.2 }, { do: "endEvolution" }], callout: "PERFECT 300!" },
        ],
      }],
  ]],

  ["board-pendulum", [
    ["grand-clockwork", "Grand Clockwork", "lorc/clockwork",
      { kind: "trick_payout", trick: "pendulum", target: 3 }, ["time"], ["streaks", "time", "evolutions"],
      {
        conditionText: "Trigger Board Pendulum 3 times",
        conditionShort: "3 Pendulum swings",
        tagline: "Each Pendulum swing adds +2 seconds on the clock, and every match adds +5 × {evo} damage.",
        shortVerb: "Pendulum adds +2s & +5×{evo} damage",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "pendulum" }, effects: [{ do: "time", seconds: 2 }], callout: "+2s Swing!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Grand Clockwork" }],
        },
        onAscend: [{ do: "freeze", ms: 2000 }],
      }],
    ["shockwave-swing", "Shockwave Swing", "lorc/big-wave",
      { kind: "trick_payout", trick: "pendulum", target: 3 }, ["destruction", "board_power"], ["streaks", "evolutions"],
      {
        conditionText: "Trigger Board Pendulum 3 times",
        conditionShort: "3 Pendulum swings",
        tagline: "Every Pendulum swing blasts a full row, deals +10 damage, and stamps +2 permanent Board-Slot Power, plus +7 × {evo}.",
        shortVerb: "Swing blasts row, +10, +2 Slot Power & +7×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 7 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "pendulum" }, effects: [{ do: "explode", area: { shape: "row" } }, { do: "damage", amount: 10 }, { do: "empowerSlots", amount: 2, target: "matched" }], callout: "Shockwave!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 7 }, label: "Shockwave Swing" }],
        },
        onAscend: [{ do: "empowerBoard", amount: 4 }],
      }],
    ["momentum-echo", "Momentum Echo", "lorc/echo-ripples",
      { kind: "clean_streak", target: 5 }, ["echoes"], ["streaks", "echoes", "evolutions"],
      {
        conditionShort: "5 clean matches",
        tagline: "Every 2nd Pendulum swing fires a bonus Echo Match, and every match adds +5 × {evo} damage.",
        shortVerb: "Every 2nd swing triggers Echo; +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "pendulum" }, effects: [{ do: "autoSet" }], everyNth: 2, maxPerTurn: 1, callout: "Pendulum Echo!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Momentum Echo" }],
        },
        onAscend: [{ do: "comboStep", amount: 2 }],
      }],
  ]],

  ["long-shot", [
    ["horizon-beam", "Horizon Beam", "lorc/laser-precision",
      { kind: "trick_payout", trick: "long_shot", target: 3 }, ["destruction"], ["field_size", "destruction", "evolutions"],
      {
        conditionText: "Trigger Long Shot 3 times",
        conditionShort: "3 Long Shot matches",
        tagline: "Every Long Shot fires a horizontal laser across your matched row and adds +5 × {evo} damage on 12+ boards.",
        shortVerb: "Long Shot fires row laser & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "long_shot" }, effects: [{ do: "laser", area: { shape: "matched_row" }, bonusDamage: 8 }], callout: "Horizon Beam!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "boardAtLeast", n: 12 }], formula: { kind: "mul", coeff: 5 }, label: "Horizon Beam" }],
        },
        onAscend: [{ do: "addFightScaling", stat: "laserDamage", amount: 5 }],
      }],
    ["eagle-eye-scope", "Eagle-Eye Scope", "delapouite/eye-target",
      { kind: "trick_payout", trick: "long_shot", target: 3 }, ["marks", "hints"], ["field_size", "marks", "evolutions"],
      {
        conditionText: "Trigger Long Shot 3 times",
        conditionShort: "3 Long Shot matches",
        tagline: "Long Shots stamp 2 Marks on the board, every 3rd gives +1 Hint, and Marked matches add +6 × {evo} damage.",
        shortVerb: "Long Shot marks 2 cards, +1 Hint/3rd & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "long_shot" }, effects: [{ do: "markCard", count: 2 }], callout: "Scoped!" },
          { trigger: { on: "trick", kind: "long_shot" }, effects: [{ do: "hint", amount: 1 }], everyNth: 3, callout: "+1 Hint!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "mul", coeff: 6 }, label: "Eagle-Eye Scope" }],
        },
        onAscend: [{ do: "markCard", count: 2 }],
      }],
    ["deep-range-echo", "Deep-Range Echo", "lorc/radar-sweep",
      { kind: "trick_payout", trick: "long_shot", target: 4 }, ["echoes", "field_size"], ["field_size", "echoes", "evolutions"],
      {
        conditionText: "Trigger Long Shot 4 times",
        conditionShort: "4 Long Shot matches",
        tagline: "Grows the board by 2 cards and every 3rd Long Shot fires a bonus Echo Match, plus +5 × {evo} on 12+ boards.",
        shortVerb: "Grow +2; every 3rd Long Shot Echoes & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        openingEffects: [{ do: "growBoard", count: 2 }],
        rules: [
          { trigger: { on: "trick", kind: "long_shot" }, effects: [{ do: "autoSet" }], everyNth: 3, maxPerTurn: 1, callout: "Long Echo!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "boardAtLeast", n: 12 }], formula: { kind: "mul", coeff: 5 }, label: "Deep-Range Echo" }],
        },
        onAscend: [{ do: "growBoard", count: 1 }],
      }],
  ]],

  ["bingo-card", [
    ["blackout-slam", "Blackout Slam", "skoll/nuclear-bomb",
      { kind: "trick_payout", trick: "bingo", target: 4 }, ["board_wipe", "coins"], ["destruction"],
      {
        conditionText: "Complete 4 BINGO lines",
        conditionShort: "4 BINGO lines",
        tagline: "Slams a full Board Wipe for +60 damage, +15 coins, and ×1.20 future match damage, then ends.",
        shortVerb: "1-shot: Wipe +60, +15 coins & future ×1.20",
        oneShot: true,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "damage", amount: 60 }, { do: "coins", amount: 15 }, { do: "wipeBoard" }, { do: "addFightMult", mode: "multiply", amount: 1.2 }, { do: "endEvolution" }], callout: "BLACKOUT!" },
        ],
      }],
    ["inked-sockets", "Inked Sockets", "delapouite/stamper",
      { kind: "clean_streak", target: 4 }, ["board_power"], ["destruction", "board_power", "evolutions"],
      {
        conditionShort: "4 clean matches",
        tagline: "Every completed BINGO stamps +4 permanent Board-Slot Power along its line and adds +6 × {evo} damage.",
        shortVerb: "BINGO stamps +4 line Slot Power & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        modifiers: {
          bingoEmpowersLineSlots: 4,
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Inked Sockets" }],
        },
        onAscend: [{ do: "empowerSlots", amount: 2, target: "matched" }],
      }],
    ["lucky-dauber", "Lucky Dauber", "lorc/clover",
      { kind: "clean_streak", target: 4 }, ["holo", "coins"], ["destruction", "evolutions"],
      {
        conditionShort: "4 clean matches",
        tagline: "Every BINGO turns 2 cards Holo and pays +8 coins, while every match adds +5 × {evo} damage.",
        shortVerb: "BINGO mints 2 Holo +8 coins; +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "bingo" }, effects: [{ do: "convert", to: "holo", count: 2 }, { do: "coins", amount: 8 }], callout: "Jackpot Bingo!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Lucky Dauber" }],
        },
        onAscend: [{ do: "convert", to: "holo", count: 1 }],
      }],
  ]],

  ["falling-tiles", [
    ["bedrock-drop", "Bedrock Drop", "delapouite/stone-wall",
      { kind: "trick_payout", trick: "gravity", target: 3 }, ["board_power"], ["board_power", "evolutions"],
      {
        conditionText: "Drop cards with Falling Tiles 3 times",
        conditionShort: "3 Gravity drops",
        tagline: "Every card that drops onto a lower spot stamps +1 permanent Board-Slot Power there, plus +5 × {evo} damage.",
        shortVerb: "Falling cards stamp +1 Slot Power & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        modifiers: {
          fallingEmpowersLandedSlots: 1,
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Bedrock Drop" }],
        },
        onAscend: [{ do: "empowerSlots", amount: 2, target: "bottom_row" }],
      }],
    ["cascade-avalanche", "Cascade Avalanche", "lorc/stone-sphere",
      { kind: "trick_payout", trick: "gravity", target: 4 }, ["destruction", "board_power"], ["board_power", "destruction", "evolutions"],
      {
        conditionText: "Drop cards with Falling Tiles 4 times",
        conditionShort: "4 Gravity drops",
        tagline: "Every 2nd Gravity drop blasts 2 random cards to pull the board down, plus +6 × {evo} damage.",
        shortVerb: "Every 2nd drop blasts 2 cards; +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "gravity" }, effects: [{ do: "explode", area: { shape: "random", count: 2 } }], everyNth: 2, callout: "Avalanche!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Cascade Avalanche" }],
        },
        onAscend: [{ do: "multiplyCardPower", factor: 1.5, target: "all", minAdd: 2 }],
      }],
    ["sky-tower", "Sky Tower", "delapouite/stack",
      { kind: "trick_payout", trick: "gravity", target: 3 }, ["field_size", "board_power"], ["field_size", "board_power", "evolutions"],
      {
        conditionText: "Drop cards with Falling Tiles 3 times",
        conditionShort: "3 Gravity drops",
        tagline: "Grows the board by 3 cards, adds +2 Card Power to every card on Gravity drops, and adds +5 × {evo} on 12+ cards.",
        shortVerb: "Grow +3; Gravity +2 board Power & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        openingEffects: [{ do: "growBoard", count: 3 }],
        rules: [
          { trigger: { on: "trick", kind: "gravity" }, effects: [{ do: "empowerBoard", amount: 2 }], callout: "Tall Drop!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "boardAtLeast", n: 12 }], formula: { kind: "mul", coeff: 5 }, label: "Sky Tower" }],
        },
        onAscend: [{ do: "growBoard", count: 1 }],
      }],
  ]],

  ["trash-compactor", [
    ["scrap-foundry", "Scrap Foundry", "lorc/anvil",
      { kind: "trick_payout", trick: "compactor", target: 4 }, ["board_power", "coins"], ["board_wipe", "field_size", "evolutions"],
      {
        conditionText: "Crush 4 cards with Trash Compactor",
        conditionShort: "4 Compactor crushes",
        tagline: "Every Board Wipe stamps +4 permanent Board-Slot Power onto all spots and pays +10 coins, plus +6 × {evo} damage.",
        shortVerb: "Board Wipe: +4 all Slots, +10 coins & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "boardWipe" }, effects: [{ do: "empowerSlots", amount: 4, target: "all" }, { do: "coins", amount: 10 }], callout: "Scrap Foundry!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Scrap Foundry" }],
        },
        onAscend: [{ do: "empowerBoard", amount: 5 }],
      }],
    ["hydraulic-press", "Hydraulic Press", "lorc/anvil-impact",
      { kind: "board_state", check: "board_at_most", threshold: 9, setsRequired: 3 }, ["destruction", "shields"], ["field_size", "board_wipe", "evolutions"],
      {
        conditionShort: "3 matches on 9 or fewer cards",
        anti: ["field_size"],
        tagline: "Board Wipes blast 3 random cards; on 9 or fewer cards, every 3rd match grants +1 Overshield and multiplies damage by ×1.25 per {evo}.",
        shortVerb: "9 or fewer cards: Overshield/3rd & ×1.25/{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "exp", base: 1.25 }, target: "mult" },
        rules: [
          { trigger: { on: "set" }, when: [{ kind: "boardAtMost", n: 9 }], effects: [{ do: "shield", amount: 1 }], everyNth: 3, callout: "Steel Press!" },
          { trigger: { on: "boardWipe" }, effects: [{ do: "explode", area: { shape: "random", count: 3 } }], callout: "Aftershock!" },
        ],
        modifiers: {
          evoMultiplier: [{ when: [{ kind: "boardAtMost", n: 9 }], formula: { kind: "exp", base: 1.25 }, label: "Hydraulic Press" }],
        },
        onAscend: [{ do: "shield", amount: 1 }],
      }],
    ["garbage-fire", "Garbage Fire", "lorc/fire-ring",
      { kind: "trick_payout", trick: "compactor", target: 4 }, ["burn"], ["board_wipe", "burn", "evolutions"],
      {
        conditionText: "Crush 4 cards with Trash Compactor",
        conditionShort: "4 Compactor crushes",
        tagline: "Every Compactor crush ignites 2 cards, Board Wipes ignite 4 more, and every match adds +6 × {evo} damage.",
        shortVerb: "Crushes ignite 2, Wipes ignite 4; +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "compactor" }, effects: [{ do: "ignite", count: 2, target: "random" }], callout: "Scrap Fire!" },
          { trigger: { on: "boardWipe" }, effects: [{ do: "ignite", count: 4, target: "random" }], callout: "Incinerate!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Garbage Fire" }],
        },
        onAscend: [{ do: "addFightScaling", stat: "burnDamage", amount: 5 }],
      }],
  ]],

  ["giant-card", [
    ["colossus-shine", "Colossus Shine", "lorc/crystal-shine",
      { kind: "trick_payout", trick: "giant_card", target: 3 }, ["holo"], ["holo", "field_size", "evolutions"],
      {
        conditionText: "Match the Giant Card 3 times",
        conditionShort: "3 Giant Cards matched",
        tagline: "Every new Giant Card arrives Holo and matching a Holo card adds +7 × {evo} damage across the fight.",
        shortVerb: "Giant Cards arrive Holo; Holo adds +7×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 7 }, target: "damage" },
        modifiers: {
          giantCardAutoHolo: true,
          evoDamage: [{ when: [{ kind: "cardInSet", tag: "holo" }], formula: { kind: "mul", coeff: 7 }, label: "Colossus Shine" }],
        },
        onAscend: [{ do: "convert", to: "holo", count: 1 }],
      }],
    ["titan-footprint", "Titan Footprint", "delapouite/stone-pile",
      { kind: "trick_payout", trick: "giant_card", target: 3 }, ["board_power", "field_size"], ["field_size", "evolutions"],
      {
        conditionText: "Match the Giant Card 3 times",
        conditionShort: "3 Giant Cards matched",
        tagline: "Grows the board by 3 cards, stamps +3 permanent Board-Slot Power when you match a Giant Card, and adds +6 × {evo}.",
        shortVerb: "Grow +3; Giant stamps +3 Slot Power & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        openingEffects: [{ do: "growBoard", count: 3 }],
        rules: [
          { trigger: { on: "trick", kind: "giant_card" }, effects: [{ do: "empowerSlots", amount: 3, target: "matched" }], callout: "Heavy Print!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Titan Footprint" }],
        },
        onAscend: [{ do: "empowerSlots", amount: 2, target: "matched" }],
      }],
    ["giant-shatter", "Giant Shatter", "lorc/bombing-run",
      { kind: "trick_payout", trick: "giant_card", target: 5 }, ["destruction", "echoes"], ["field_size"],
      {
        conditionText: "Match the Giant Card 5 times",
        conditionShort: "5 Giant Cards matched",
        tagline: "Blasts 4 random cards, triggers a bonus Echo Match, and makes all future matches deal ×1.25 damage, then ends.",
        shortVerb: "1-shot: blast 4, Echo & future matches ×1.25",
        oneShot: true,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "explode", area: { shape: "random", count: 4 } }, { do: "autoSet" }, { do: "addFightMult", mode: "multiply", amount: 1.25 }, { do: "endEvolution" }], callout: "TITAN CRASH!" },
        ],
      }],
  ]],

  ["paint-roller", [
    ["marked-primer", "Marked Primer", "lorc/archery-target",
      { kind: "color_set", color: "any_same", target: 3 }, ["marks", "board_power"], ["marks", "color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionShort: "3 same-color matches",
        tagline: "Paint Roller also stamps 1 Mark onto every splashed card, and Marked matches add +6 × {evo} damage.",
        shortVerb: "Splashed cards get Marked; Marks add +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        modifiers: {
          paintRollerAlsoMarks: true,
          evoDamage: [{ when: [{ kind: "cardInSet", tag: "marked" }], formula: { kind: "mul", coeff: 6 }, label: "Marked Primer" }],
        },
        onAscend: [{ do: "markCard", count: 2 }],
      }],
    ["monochrome-flood", "Monochrome Flood", "delapouite/palette",
      { kind: "color_set", color: "any_same", target: 4 }, ["board_power", "echoes"], ["color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionShort: "4 same-color matches",
        tagline: "Every 3rd Paint Splash fires a bonus Echo Match, and same-color matches add +6 × {evo} damage.",
        shortVerb: "Every 3rd Paint triggers Echo; same-color +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "paint_roller" }, effects: [{ do: "autoSet" }], everyNth: 3, maxPerTurn: 1, callout: "Color Flood!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "traitMatch", match: { sameColor: true } }], formula: { kind: "mul", coeff: 6 }, label: "Monochrome Flood" }],
        },
        onAscend: [{ do: "empowerBoard", amount: 3 }],
      }],
    ["wet-varnish", "Wet Varnish", "lorc/water-splash",
      { kind: "color_set", color: "any_same", target: 3 }, ["board_power", "holo"], ["board_power", "color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionShort: "3 same-color matches",
        tagline: "Every Paint Splash turns 1 card Holo and stamps +2 permanent Board-Slot Power on matched spots, plus +5 × {evo}.",
        shortVerb: "Paint: 1 Holo, +2 Slot Power & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "paint_roller" }, effects: [{ do: "convert", to: "holo", count: 1 }, { do: "empowerSlots", amount: 2, target: "matched" }], callout: "Gloss Coat!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Wet Varnish" }],
        },
        onAscend: [{ do: "multiplyCardPower", factor: 1.5, target: "all", minAdd: 2 }],
      }],
  ]],

  ["neat-freak", [
    ["prismatic-shelf", "Rainbow Shelf", "delapouite/sparkles",
      { kind: "trick_payout", trick: "neat_freak", target: 3 }, ["holo"], ["holo", "color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionText: "Land 3 Neat Freak clusters",
        conditionShort: "3 Neat clusters",
        tagline: "Every touching Neat Cluster refills 1 Holo card, and Holo matches gain +6 × {evo} damage.",
        shortVerb: "Neat Clusters refill Holo; Holo adds +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        modifiers: {
          neatClusterAutoHolo: true,
          evoDamage: [{ when: [{ kind: "cardInSet", tag: "holo" }], formula: { kind: "mul", coeff: 6 }, label: "Rainbow Shelf" }],
        },
        onAscend: [{ do: "convert", to: "holo", count: 1 }],
      }],
    ["tidy-ledger", "Tidy Ledger", "lorc/open-book",
      { kind: "trick_payout", trick: "neat_freak", target: 3 }, ["coins", "board_power"], ["color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionText: "Land 3 Neat Freak clusters",
        conditionShort: "3 Neat clusters",
        tagline: "Every Neat Cluster pays +4 coins and stamps +2 permanent Board-Slot Power on matched spots, plus +5 × {evo}.",
        shortVerb: "Neat Cluster: +4 coins, +2 Slot Power & +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "neat_freak" }, effects: [{ do: "coins", amount: 4 }, { do: "empowerSlots", amount: 2, target: "matched" }], callout: "Tidy Ledger!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Tidy Ledger" }],
        },
        onAscend: [{ do: "coins", amount: 6 }],
      }],
    ["spotless-ward", "Spotless Ward", "lorc/checked-shield",
      { kind: "clean_streak", target: 4 }, ["shields", "hazards"], ["streaks", "evolutions"],
      {
        conditionShort: "4 clean matches",
        tagline: "Every 3rd Neat Cluster cleanses a hazard and grants +1 Overshield, and a 3+ clean streak adds +5 × {evo} damage.",
        shortVerb: "3rd Cluster cleanses + Overshield; +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "neat_freak" }, effects: [{ do: "cleanseOneHazard" }, { do: "shield", amount: 1 }], everyNth: 3, callout: "Spotless!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "cleanStreakAtLeast", n: 3 }], formula: { kind: "mul", coeff: 5 }, label: "Spotless Ward" }],
        },
        onAscend: [{ do: "shield", amount: 1 }],
      }],
  ]],

  ["polar-opposites", [
    ["magnetic-poles", "Magnetic Poles", "delapouite/yin-yang",
      { kind: "trick_payout", trick: "polar_opposites", target: 3 }, ["links"], ["color_orange", "color_blue", "color_pink", "shape_circle", "shape_triangle", "shape_bolt", "evolutions"],
      {
        conditionText: "Trigger Polar Opposites 3 times",
        conditionShort: "3 Polar Opposites",
        tagline: "True Opposites (zero colors AND shapes shared) add +100% more, every Polar Opposite links 1 pair, plus +6 × {evo}.",
        shortVerb: "True Opposite +100%; Polar links 1 pair & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "polar_opposites" }, effects: [{ do: "link", count: 1 }], callout: "Polar Link!" },
        ],
        modifiers: {
          polarTrueOppositeBonus: 100,
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Magnetic Poles" }],
        },
        onAscend: [{ do: "link", count: 1 }],
      }],
    ["spectrum-flip", "Spectrum Flip", "lorc/rainbow-star",
      { kind: "trick_payout", trick: "polar_opposites", target: 3 }, ["time", "board_power"], ["color_orange", "color_blue", "color_pink", "evolutions"],
      {
        conditionText: "Trigger Polar Opposites 3 times",
        conditionShort: "3 Polar Opposites",
        tagline: "Every Polar Opposite adds +2 seconds and stamps +2 permanent Board-Slot Power on matched spots, plus +6 × {evo}.",
        shortVerb: "Polar adds +2s, +2 Slot Power & +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "polar_opposites" }, effects: [{ do: "time", seconds: 2 }, { do: "empowerSlots", amount: 2, target: "matched" }], callout: "Polarity +2s!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Spectrum Flip" }],
        },
        onAscend: [{ do: "time", seconds: 3 }],
      }],
    ["antimatter-burst", "Antimatter Burst", "lorc/lightning-arc",
      { kind: "trick_payout", trick: "polar_opposites", target: 4 }, ["destruction", "echoes"], ["color_orange", "color_blue", "color_pink", "shape_circle", "shape_triangle", "shape_bolt"],
      {
        conditionText: "Trigger Polar Opposites 4 times",
        conditionShort: "4 Polar Opposites",
        tagline: "Fires a cross laser for +50 damage, triggers a bonus Echo Match, and boosts future matches by ×1.35, then ends.",
        shortVerb: "1-shot: cross laser +50, Echo & future ×1.35",
        oneShot: true,
        rules: [
          { trigger: { on: "set" }, effects: [{ do: "laser", area: { shape: "cross" }, bonusDamage: 12 }, { do: "damage", amount: 50 }, { do: "autoSet" }, { do: "addFightMult", mode: "multiply", amount: 1.35 }, { do: "endEvolution" }], callout: "ANTIMATTER!" },
        ],
      }],
  ]],

  ["keystone-crown", [
    ["royal-insight", "Royal Insight", "lorc/third-eye",
      { kind: "trick_payout", trick: "keystone", target: 3 }, ["hints", "time"], ["hints", "evolutions"],
      {
        conditionText: "Match a Crowned card 3 times",
        conditionShort: "3 Crowned matches",
        tagline: "Every 3rd Crowned card matched grants +1 Hint and freezes the clock for 2s, while held Hints add +5 × {evo}.",
        shortVerb: "3rd Crown: +1 Hint & 2s Freeze; Hints +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "keystone" }, effects: [{ do: "hint", amount: 1 }, { do: "freeze", ms: 2000 }], everyNth: 3, callout: "Royal Insight!" },
        ],
        modifiers: {
          evoDamage: [{ when: [{ kind: "holdingAtLeast", resource: "hints", n: 1 }], formula: { kind: "mul", coeff: 5 }, label: "Royal Insight" }],
        },
        onAscend: [{ do: "hint", amount: 1 }],
      }],
    ["crown-treasury", "Crown Treasury", "lorc/crown-coin",
      { kind: "trick_payout", trick: "keystone", target: 3 }, ["coins", "holo"], ["hints", "coins", "evolutions"],
      {
        conditionText: "Match a Crowned card 3 times",
        conditionShort: "3 Crowned matches",
        tagline: "Every Crowned card matched pays +3 coins and every 3rd turns a card Holo, plus +5 × {evo} damage.",
        shortVerb: "Crowned cards pay +3 coins & Holo/3rd; +5×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 5 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "keystone" }, effects: [{ do: "coins", amount: 3 }], callout: "Crown Tax +3!" },
          { trigger: { on: "trick", kind: "keystone" }, effects: [{ do: "convert", to: "holo", count: 1 }], everyNth: 3, callout: "Royal Holo!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 5 }, label: "Crown Treasury" }],
        },
        onAscend: [{ do: "coins", amount: 6 }],
      }],
    ["sovereign-clock", "Sovereign Clock", "lorc/crown",
      { kind: "trick_payout", trick: "keystone", target: 4 }, ["time", "echoes"], ["hints", "time", "evolutions"],
      {
        conditionText: "Match a Crowned card 4 times",
        conditionShort: "4 Crowned matches",
        tagline: "Every Crowned match adds +1.5 seconds and every 4th triggers a bonus Echo Match, plus +4 × {evo} damage.",
        shortVerb: "Crown +1.5s & Echo/4th; +4×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 4 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "keystone" }, effects: [{ do: "time", seconds: 1.5 }], callout: "Royal Tempo!" },
          { trigger: { on: "trick", kind: "keystone" }, effects: [{ do: "autoSet" }], everyNth: 4, maxPerTurn: 1, callout: "Crown Echo!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 4 }, label: "Sovereign Clock" }],
        },
        onAscend: [{ do: "time", seconds: 2 }],
      }],
  ]],

  ["golden-goose", [
    ["twin-nest", "Twin Nest", "delapouite/gold-stack",
      { kind: "trick_payout", trick: "golden_goose", target: 3 }, ["holo", "coins"], ["holo", "coins", "evolutions"],
      {
        conditionText: "Hatch 3 Golden Eggs without breaking the Egg",
        conditionShort: "3 Golden Egg hatches",
        tagline: "Every safe match without the Egg hatches 2 cards instead of 1, and Holo matches gain +6 × {evo} damage.",
        shortVerb: "Safe matches hatch 2 cards; Holo adds +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        modifiers: {
          gooseDoubleHatch: true,
          evoDamage: [{ when: [{ kind: "cardInSet", tag: "holo" }], formula: { kind: "mul", coeff: 6 }, label: "Twin Nest" }],
        },
        onAscend: [{ do: "convert", to: "holo", count: 1 }],
      }],
    ["gilded-shield", "Gilded Shield", "lorc/eye-shield",
      { kind: "trick_payout", trick: "golden_goose", target: 3 }, ["shields", "vitality"], ["holo", "coins", "evolutions"],
      {
        conditionText: "Hatch 3 Golden Eggs without breaking the Egg",
        conditionShort: "3 Golden Egg hatches",
        tagline: "Every 3rd Golden Egg hatch grants +1 Overshield and heals 1 heart, while every match adds +6 × {evo} damage.",
        shortVerb: "3rd hatch: +1 Overshield & heal 1; +6×{evo}",
        ascensionTargetStep: 4,
        evoScaling: { formula: { kind: "mul", coeff: 6 }, target: "damage" },
        rules: [
          { trigger: { on: "trick", kind: "golden_goose" }, effects: [{ do: "shield", amount: 1 }, { do: "heal", amount: 1 }], everyNth: 3, callout: "Gilded Guard!" },
        ],
        modifiers: {
          evoDamage: [{ formula: { kind: "mul", coeff: 6 }, label: "Gilded Shield" }],
        },
        onAscend: [{ do: "shield", amount: 1 }],
      }],
    ["golden-omelet", "Golden Omelet", "delapouite/fried-eggs",
      { kind: "special_cards_matched", cardTag: "holo", target: 3 }, ["holo", "coins"], ["holo", "coins"],
      {
        conditionShort: "Match 3 Holo cards",
        anti: ["holo"],
        tagline: "Drains all Holo cards on board for +30 damage and +20% future damage each, plus +12 coins, then ends.",
        shortVerb: "1-shot: drain all Holo (+30 & +20% each) +12 coins",
        oneShot: true,
        rules: [
          { trigger: { on: "set" }, when: [{ kind: "holoOnBoardAtLeast", n: 1 }], effects: [{ do: "drainHolo", count: "all", damageEach: 30, fightMultEach: 0.2 }, { do: "coins", amount: 12 }, { do: "endEvolution" }], callout: "GOLDEN OMELET!" },
        ],
      }],
  ]],
]);

export const WEAPON_EVOLUTION_MAP: ReadonlyMap<string, WeaponEvolutionDef> = new Map(
  WEAPON_EVOLUTIONS.map(e => [e.id, e]),
);

const EVOLUTIONS_BY_WEAPON: ReadonlyMap<string, readonly WeaponEvolutionDef[]> = (() => {
  const map = new Map<string, WeaponEvolutionDef[]>();
  for (const e of WEAPON_EVOLUTIONS) {
    const list = map.get(e.weaponId) ?? [];
    list.push(e);
    map.set(e.weaponId, list);
  }
  for (const list of map.values()) {
    list.sort((a, b) => a.slotIndex - b.slotIndex);
  }
  return map;
})();

/** Total count of authored per-weapon evolutions (180). */
export const EVOLUTION_COUNT = WEAPON_EVOLUTIONS.length;

/** Total count of Armory weapons with authored evolutions (60). */
export const EVOLUTION_WEAPON_COUNT = EVOLUTIONS_BY_WEAPON.size;

/** Return the 3 evolutions (`slotIndex: 0 | 1 | 2`) for an Armory weapon, in slot order. */
export const evolutionsForWeapon = (weaponId: string): readonly WeaponEvolutionDef[] =>
  EVOLUTIONS_BY_WEAPON.get(weaponId) ?? [];

/** Return the default Slot A (`slotIndex: 0`) evolution for an Armory weapon. */
export const defaultEvolutionForWeapon = (weaponId: string): WeaponEvolutionDef | undefined =>
  EVOLUTIONS_BY_WEAPON.get(weaponId)?.[0];

/** Look up a single evolution definition by ID (or undefined if not found). */
export const getWeaponEvolution = (evoId: string): WeaponEvolutionDef | undefined =>
  WEAPON_EVOLUTION_MAP.get(evoId);

/** True when `id` is one of the 180 canonical per-weapon evolution IDs. */
export const isWeaponEvolutionId = (id: string): boolean => WEAPON_EVOLUTION_MAP.has(id);

/** Ultra-concise HUD verb (<= 58 chars) with safe fallback to `tagline`. */
export const evolutionShortVerb = (def: WeaponEvolutionDef): string => def.shortVerb ?? def.tagline;

/** Player-facing CVD-safe trigger description for `def`. */
export const evolutionConditionText = (def: WeaponEvolutionDef, colorblind = false): string => {
  if (def.condition.kind === 'color_set' || def.condition.kind === 'trait_cycle') {
    return formatEvolutionConditionText(def.condition, colorblind);
  }
  return def.conditionText;
};

/** Compact CVD-safe HUD condition badge for `def` (<= 22 chars). */
export const evolutionConditionShort = (def: WeaponEvolutionDef, colorblind = false): string => {
  if (def.condition.kind === 'color_set' || (def.condition.kind === 'trait_cycle' && def.condition.attr === 'color')) {
    return formatEvolutionConditionShort(def.condition, colorblind);
  }
  return def.conditionShort ?? def.conditionText;
};
