/**
 * Shared 30-Node Synergy Graph Analytics & Mechanical-Honesty Auditor.
 *
 * Pure module consumed by:
 *  - CI guardrail CLI (`scripts/validate-synergies.ts`)
 *  - Live `/dev/synergy` Studio (`app/dev/synergy.tsx`)
 *  - Standalone HTML generator (`scripts/generate-synergy-explorer.ts`)
 *  - Unit tests (`__tests__/adventureSynergy.test.ts`)
 */
import type { Color, Shape } from '@/types';
import type {
  AdventureWeapon,
  EvolutionCondition,
  SynergyAttrId,
  SynergyEdgeRole,
  WeaponEvolutionDef,
  WeaponSynergyProfile,
} from '../types';
import type {
  Condition,
  Effect,
  Modifiers,
  RefillBiasSpec,
  Rule,
  Scale,
  TraitPredicate,
  Trigger,
  TrickKind,
  WeaponTriggerKind,
} from '../rules/types';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon, weaponRuleSource } from './armory';
import { SYNERGY_ATTR_IDS } from './synergyIds';
import { WEAPON_SYNERGY_PROFILES } from './synergy';
import { WEAPON_EVOLUTIONS } from './weaponEvolutions';
import { WEAPON_GROWTH } from './weaponGrowth';
import { buildWeapon, MAX_WEAPON_LEVEL } from './weaponStats';

export const SYNERGY_LINT_LIMITS = {
  expectedNodes: 31,
  minBridges: 8,
  minDistinctWeapons: 6,
  minEnablers: 4,
  minPayoffs: 4,
  minAnti: 2,
  maxWorkhorses: 10,
  maxTaglineChars: 155,
  minConditionTarget: 3,
} as const;

// ─── Exhaustive Engine-Primitive -> SynergyAttrId Extractor ─────────────────

const colorNode = (c: Color): SynergyAttrId =>
  c === 'red' ? 'color_orange' : c === 'green' ? 'color_blue' : 'color_pink';

const shapeNode = (s: Shape): SynergyAttrId =>
  s === 'oval' ? 'shape_circle' : s === 'diamond' ? 'shape_triangle' : 'shape_bolt';

const addWeaponTriggerKind = (out: Set<SynergyAttrId>, kind: WeaponTriggerKind) => {
  switch (kind) {
    case 'explosion':
    case 'laser':
    case 'ricochet':
      out.add('destruction');
      break;
    case 'fire':
      out.add('burn');
      break;
    case 'echo':
      out.add('echoes');
      break;
    case 'heal':
      out.add('vitality');
      break;
    case 'coin':
      out.add('coins');
      break;
    case 'time':
      out.add('time');
      break;
    case 'hint':
      out.add('hints');
      break;
    case 'grace':
      out.add('graces');
      break;
    case 'growth':
      out.add('field_size');
      break;
  }
};

const addTrickKind = (out: Set<SynergyAttrId>, trick: TrickKind) => {
  switch (trick) {
    case 'magnet':
    case 'bounty':
      out.add('marks');
      break;
    case 'mirror':
      out.add('board_power');
      break;
    case 'odd':
    case 'album':
    case 'decoy':
      out.add('prism');
      break;
    case 'wild':
      out.add('prism');
      out.add('holo');
      out.add('board_power');
      break;
    case 'twin':
      out.add('destruction');
      break;
    case 'fog':
      out.add('hazards');
      out.add('board_power');
      out.add('holo');
      break;
    case 'curse':
      out.add('hazards');
      out.add('marks');
      break;
    case 'chain':
      out.add('sticky');
      out.add('links');
      break;
    case 'thorn':
      out.add('hazards');
      out.add('vitality');
      break;
    case 'rust':
      out.add('coins');
      out.add('hazards');
      out.add('board_power');
      break;
    case 'tar':
      out.add('sticky');
      out.add('hazards');
      break;
    case 'fuse':
      out.add('burn');
      out.add('hazards');
      break;
    case 'ice':
      out.add('holo');
      out.add('hazards');
      out.add('board_power');
      out.add('time');
      break;
    case 'chest':
      out.add('marks');
      out.add('coins');
      break;
    case 'tightrope':
      out.add('streaks');
      break;
    case 'potato':
      out.add('marks');
      out.add('burn');
      break;
  }
};

const addScale = (out: Set<SynergyAttrId>, scale: Scale) => {
  switch (scale) {
    case 'grace':
      out.add('graces');
      break;
    case 'missingHeart':
      out.add('vitality');
      out.add('max_hearts');
      break;
    case 'shields':
      out.add('shields');
      break;
    case 'cardsAbove12':
    case 'slotsBelow12':
      out.add('field_size');
      break;
    case 'maxHearts':
      out.add('max_hearts');
      break;
    case 'coinsDiv5':
    case 'coinsDiv10':
      out.add('coins');
      break;
    case 'orangeOnBoard':
      out.add('color_orange');
      break;
    case 'banishedColors':
      out.add('prism');
      out.add('color_orange');
      out.add('color_blue');
      out.add('color_pink');
      break;
    case 'tightropeStreak':
      out.add('streaks');
      break;
    case 'grudgeReleased':
      out.add('vitality');
      out.add('shields');
      break;
    case 'cairnTier':
      out.add('sticky');
      out.add('marks');
      break;
    case 'harmony':
      out.add('streaks');
      break;
    case 'heldHints':
      out.add('hints');
      break;
    case 'cleanStreak':
      out.add('streaks');
      break;
    case 'activeEvos':
    case 'totalEvoTiers':
    case 'ownEvoTier':
      out.add('time');
      out.add('evolutions');
      break;
    case 'evoCounter':
    case 'evoCounterSq':
    case 'evoCounterCube':
    case 'evoCounterPow2':
    case 'evoCounterPow3':
      out.add('evolutions');
      break;
    case 'totalSlotPower':
      out.add('board_power');
      break;
    case 'holoOnBoard':
      out.add('holo');
      break;
    case 'activeLinks':
      out.add('links');
      break;
    case 'markedOnBoard':
      out.add('marks');
      break;
    case 'stickyOnBoard':
      out.add('sticky');
      break;
    case 'hazardsOnBoard':
    case 'trapsDefused':
      out.add('hazards');
      break;
    case 'parriesLanded':
      out.add('parries');
      break;
    case 'boardWipes':
      out.add('board_wipe');
      break;
    case 'cardsBurned':
      out.add('burn');
      break;
    case 'echoesFired':
      out.add('echoes');
      break;
    case 'totalBlasts':
      out.add('destruction');
      break;
    case 'overheals':
      out.add('vitality');
      break;
    case 'coinsEarned':
      out.add('coins');
      break;
    case 'setsPlayed':
    case 'manualSets':
    case 'totalGrowthStacks':
      break;
  }
};

const addRefillBias = (out: Set<SynergyAttrId>, bias?: RefillBiasSpec) => {
  if (!bias) return;
  if (bias.forceColor) out.add(colorNode(bias.forceColor));
  if (bias.forceShape) out.add(shapeNode(bias.forceShape));
  if (bias.forceNumber !== undefined) out.add('number_same');
  if (bias.balanced123) out.add('number_diff');
  if (bias.triColorHolo) {
    out.add('prism');
    out.add('holo');
    out.add('color_orange');
    out.add('color_blue');
    out.add('color_pink');
  }
  if (bias.makeHolo) out.add('holo');
  for (const c of bias.banishColors ?? []) out.add(colorNode(c));
  for (const s of bias.banishShapes ?? []) out.add(shapeNode(s));
  if (bias.forbid123) {
    out.add('number_diff');
    out.add('number_same');
  }
  if (bias.forbidSameNumber) {
    out.add('number_same');
    out.add('number_diff');
  }
};

const addTraitPredicate = (out: Set<SynergyAttrId>, p: TraitPredicate) => {
  if ('color' in p) out.add(colorNode(p.color));
  else if ('noColor' in p) out.add(colorNode(p.noColor));
  else if ('shape' in p) out.add(shapeNode(p.shape));
  else if ('noShape' in p) out.add(shapeNode(p.noShape));
  else if ('allDiffShape' in p) out.add('prism');
  else if ('number' in p) out.add(p.number === 'same' ? 'number_same' : 'number_diff');
  else if ('sameColor' in p) out.add('prism');
  else if ('fourFeatureRainbow' in p) out.add('prism');
};

const addTrigger = (out: Set<SynergyAttrId>, t: Trigger) => {
  switch (t.on) {
    case 'echoSet':
      out.add('echoes');
      break;
    case 'firstSetOfWave':
    case 'everyNthSet':
    case 'setsWithin':
    case 'comboStep':
    case 'offRopeSet':
    case 'glassReforged':
      out.add('streaks');
      break;
    case 'rally':
      out.add('streaks');
      out.add('shape_bolt');
      break;
    case 'rainbow':
    case 'clarity':
    case 'albumComplete':
      out.add('prism');
      break;
    case 'healed':
    case 'overheal':
    case 'healBlocked':
    case 'hurt':
    case 'nineLives':
      out.add('vitality');
      break;
    case 'shieldBlocked':
    case 'shieldGained':
      out.add('shields');
      break;
    case 'weapon':
      addWeaponTriggerKind(out, t.kind);
      break;
    case 'trick':
      addTrickKind(out, t.kind);
      break;
    case 'idle':
      out.add('time');
      break;
    case 'trapDefused':
    case 'fogFlipped':
      out.add('hazards');
      break;
    case 'bonusCardMatched':
      out.add('board_power');
      out.add('coins');
      out.add('holo');
      break;
    case 'markedMatched':
      out.add('marks');
      break;
    case 'parry':
    case 'parrySkipped':
      out.add('parries');
      break;
    case 'stickyBroken':
      out.add('sticky');
      if (t.bountyOnly) out.add('marks');
      break;
    case 'stickyBurned':
      out.add('sticky');
      out.add('burn');
      break;
    case 'hintUsed':
    case 'hintGained':
      out.add('hints');
      break;
    case 'graceUsed':
    case 'graceGained':
    case 'graceForfeited':
      out.add('graces');
      break;
    case 'cardBurned':
      out.add('burn');
      break;
    case 'linkCreated':
    case 'linkDestroyed':
      out.add('links');
      break;
    case 'boardWipe':
      out.add('board_wipe');
      break;
    case 'fieldGrew':
      out.add('field_size');
      break;
    case 'coinsEarnedMilestone':
    case 'chestUnopenedSet':
      out.add('coins');
      break;
    case 'laserHitHolo':
      out.add('destruction');
      out.add('holo');
      break;
    case 'singleChainedMatched':
      out.add('sticky');
      out.add('links');
      break;
    case 'grudgeRelease':
      out.add('vitality');
      out.add('shields');
      break;
    case 'cairnChiseled':
    case 'cairnShattered':
      out.add('sticky');
      out.add('marks');
      break;
    case 'emberDevoured':
      out.add('burn');
      break;
    case 'ladderClimb':
      out.add('prism');
      break;
    case 'contrabandSet':
      out.add('graces');
      break;
    case 'blindShellMatched':
      out.add('holo');
      out.add('board_power');
      break;
    case 'stormChanged':
      out.add('shape_bolt');
      out.add('shading');
      break;
    case 'viperStrike':
      out.add('streaks');
      break;
    case 'onBeat':
      out.add('streaks');
      out.add('time');
      break;
    case 'evolutionStart':
    case 'evolutionAscend':
    case 'evolutionEnd':
      out.add('time');
      out.add('evolutions');
      break;
    case 'set':
    case 'manualSet':
    case 'mistake':
    case 'fightStart':
    case 'waveStart':
      break;
  }
};

const addCondition = (out: Set<SynergyAttrId>, c: Condition) => {
  switch (c.kind) {
    case 'chance':
      if (c.bonusPerStack?.counter === 'supernova123') out.add('number_diff');
      else if (c.bonusPerStack?.counter === 'feedbackEchoes' || c.bonusPerStack?.counter === 'bankedEchoes') {
        out.add('echoes');
      } else if (c.bonusPerStack?.counter === 'bankedSouls') out.add('vitality');
      else if (c.bonusPerStack?.counter === 'tightropeStreak') out.add('streaks');
      break;
    case 'rainbowSet':
    case 'diffCount':
      out.add('prism');
      break;
    case 'comboAtLeast':
    case 'snowballAtLeast':
    case 'tightropeStreakAtLeast':
    case 'onRallyTrigger':
      out.add('streaks');
      break;
    case 'heartsAtMost':
    case 'heartsAtLeast':
    case 'heartsAbove':
    case 'missingHeartsAtLeast':
    case 'heartsFull':
      out.add('vitality');
      break;
    case 'hasShield':
      out.add('shields');
      break;
    case 'fullHpAndShield':
      out.add('vitality');
      out.add('shields');
      break;
    case 'frozen':
    case 'timeSinceLastSetAtLeast':
    case 'patient':
    case 'timeSinceLastSetAtMost':
      out.add('time');
      if (c.kind === 'patient' || c.kind === 'timeSinceLastSetAtMost') out.add('streaks');
      break;
    case 'foeStaggered':
      out.add('parries');
      break;
    case 'boardAtLeast':
    case 'boardAtMost':
      out.add('field_size');
      break;
    case 'holdingZero':
    case 'holdingAtLeast':
      out.add(c.resource === 'graces' ? 'graces' : c.resource === 'hints' ? 'hints' : 'coins');
      break;
    case 'setInTarRow':
      out.add('sticky');
      out.add('hazards');
      break;
    case 'cardInSet':
      if (c.tag === 'marked' || c.tag === 'wanted') out.add('marks');
      else if (c.tag === 'pinata') {
        out.add('sticky');
        out.add('marks');
      } else if (c.tag === 'tar_orange') {
        out.add('sticky');
        out.add('hazards');
        out.add('color_orange');
      } else if (c.tag === 'link_triangle') {
        out.add('links');
        out.add('shape_triangle');
      } else if (c.tag === 'hot_fuse_final_2s') {
        out.add('burn');
        out.add('hazards');
        out.add('time');
      } else if (c.tag === 'thorn_final_3s') {
        out.add('hazards');
        out.add('vitality');
        out.add('time');
      } else if (c.tag === 'fog_within_4s') {
        out.add('hazards');
        out.add('streaks');
        out.add('time');
      }
      break;
    case 'shadingActive':
      out.add('shading');
      break;
    case 'linksAtLeast':
      out.add('links');
      break;
    case 'slotPowerAtLeast':
      out.add('board_power');
      break;
    case 'holoOnBoardAtLeast':
      out.add('holo');
      break;
    case 'traitOnBoardAtLeast':
      if (c.color) out.add(colorNode(c.color));
      if (c.shape) out.add(shapeNode(c.shape));
      break;
    case 'hotFusesOnBoardAtLeast':
      out.add('burn');
      out.add('hazards');
      break;
    case 'frozenIceOnBoard':
      out.add('hazards');
      out.add('holo');
      break;
    case 'bankedEchoesAtLeast':
      out.add('echoes');
      break;
    case 'traitMatch':
      addTraitPredicate(out, c.match);
      break;
    case 'hintedSet':
      out.add('hints');
      break;
    case 'evolutionActive':
      out.add('time');
      out.add('evolutions');
      break;
    case 'cairnInSet':
      out.add('sticky');
      out.add('marks');
      break;
    case 'emberInSet':
      out.add('burn');
      break;
    case 'ladderRungAtLeast':
    case 'pureColorOrShapeSet':
      out.add('prism');
      break;
    case 'contrabandSet':
      out.add('graces');
      break;
    case 'focalCardTagged':
      if (c.tag === 'holo') out.add('holo');
      else if (c.tag === 'marked') out.add('marks');
      else if (c.tag === 'sticky') out.add('sticky');
      else if (c.tag === 'hazard') out.add('hazards');
      else out.add('board_power');
      break;
    case 'blindChainAtLeast':
      out.add('streaks');
      break;
    case 'veiledInSetAtLeast':
      out.add('board_power');
      out.add('streaks');
      break;
    case 'stormTierAtLeast':
      out.add('shape_bolt');
      out.add('shading');
      break;
    case 'viperCoilAtLeast':
    case 'viperStep':
      out.add('streaks');
      break;
    case 'harmonyAtLeast':
      out.add('streaks');
      out.add('time');
      break;
    case 'synergyAtLeast':
      out.add(c.attr);
      break;
    case 'cleanStreakAtLeast':
      out.add('streaks');
      break;
    case 'evoAscensionAtLeast':
    case 'activeEvosAtLeast':
      out.add('time');
      out.add('evolutions');
      break;
    case 'evoCounterAtLeast':
    case 'evoCounterAtMost':
      out.add('evolutions');
      break;
    case 'setsPlayedAtLeast':
    case 'fightMultAtLeast':
    case 'firstMistakeSinceSet':
    case 'setInSingleRow':
    case 'manualSetOnly':
    case 'weaponTriggeredThisSet':
      break;
  }
};

const addEffect = (out: Set<SynergyAttrId>, e: Effect) => {
  switch (e.do) {
    case 'damage':
      if (e.per) addScale(out, e.per);
      if (e.evoCounterKey === 'supernova123') out.add('number_diff');
      else if (e.evoCounterKey === 'feedbackEchoes' || e.evoCounterKey === 'bankedEchoes') out.add('echoes');
      else if (e.evoCounterKey === 'bankedSouls') out.add('vitality');
      else if (e.evoCounterKey === 'suppressedEchoIgnitions') {
        out.add('echoes');
        out.add('burn');
      } else if (e.evoCounterKey === 'tightropeStreak') out.add('streaks');
      break;
    case 'convert':
      out.add(e.to === 'power' ? 'board_power' : e.to === 'gold' ? 'coins' : 'holo');
      break;
    case 'markCard':
      out.add('marks');
      break;
    case 'purgeMarks':
      out.add('marks');
      if (e.claimWanted) out.add('coins');
      break;
    case 'shield':
      out.add('shields');
      break;
    case 'forfeitShield':
      out.add('shields');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'spendTime':
      out.add('time');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'cleanse':
      out.add('board_wipe');
      out.add('hazards');
      break;
    case 'explode':
    case 'laser':
    case 'ricochet':
      out.add('destruction');
      break;
    case 'ignite':
      out.add('burn');
      break;
    case 'heal':
      out.add('vitality');
      break;
    case 'coins':
      out.add('coins');
      if (e.per) addScale(out, e.per);
      break;
    case 'time':
    case 'freeze':
      out.add('time');
      break;
    case 'extendEvolutions':
      out.add('time');
      out.add('evolutions');
      break;
    case 'hint':
      out.add('hints');
      break;
    case 'grace':
      out.add('graces');
      break;
    case 'growBoard':
    case 'shrinkBoard':
      out.add('field_size');
      break;
    case 'empowerBoard':
    case 'empowerSlots':
    case 'drainSlotPower':
      out.add('board_power');
      if (e.do === 'drainSlotPower' && e.coinMult) out.add('coins');
      if (e.do === 'empowerSlots' && e.target === 'tar_row') out.add('sticky');
      if (e.do === 'empowerSlots' && (e.target === 'linked' || e.target === 'single_linked')) out.add('links');
      break;
    case 'wipeBoard':
      out.add('board_wipe');
      out.add('destruction');
      break;
    case 'makeSticky':
      out.add('sticky');
      if (e.bounty || e.asPinata || e.alsoMark) out.add('marks');
      if (e.holoOnCrack) out.add('holo');
      if (e.target === 'hinted') out.add('hints');
      if (e.target === 'wilds') out.add('prism');
      if (e.target === 'chained_partner') out.add('links');
      break;
    case 'stripSticky':
      out.add('sticky');
      if (e.igniteRow) {
        out.add('burn');
        out.add('destruction');
      }
      if (e.target === 'linked') out.add('links');
      if (e.target === 'tar_row') out.add('hazards');
      if (e.target === 'burned') out.add('burn');
      break;
    case 'quenchFires':
      out.add('burn');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'snapAllLinks':
      out.add('links');
      if (e.wipeAtCount) out.add('board_wipe');
      break;
    case 'drainHolo':
      out.add('holo');
      if (e.slotBonusEach) out.add('board_power');
      if (e.firePerpLaser) out.add('destruction');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'spendCoins':
      out.add('coins');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'forfeitGrace':
      out.add('graces');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'forfeitHints':
      out.add('hints');
      if (e.echoPerSpent) out.add('echoes');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'cutMaxHearts':
      out.add('max_hearts');
      if (e.healToFull) out.add('vitality');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'sacrificeHeart':
      out.add('vitality');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'triggerShading':
      out.add('shading');
      break;
    case 'quenchShading':
      out.add('shading');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'setRefillBias':
      addRefillBias(out, e.bias);
      if (e.scope === 'echo_slots') out.add('echoes');
      if (e.scope === 'burned_slots') out.add('burn');
      if (e.scope === 'linked_slots') out.add('links');
      break;
    case 'transformBoardCards':
      if (e.fromShape) out.add(shapeNode(e.fromShape));
      if (e.toShape) out.add(shapeNode(e.toShape));
      if (e.toColor) out.add(colorNode(e.toColor));
      if (e.makeHolo) out.add('holo');
      if (e.makeWild) out.add('prism');
      if (e.makeMarked) out.add('marks');
      if (e.echoPerDischarged) out.add('echoes');
      if (e.bonusSeconds) out.add('time');
      if (e.target === 'flipped_fog') out.add('hazards');
      if (e.target === 'decoy_pairs') out.add('prism');
      if (e.target === 'new_magnet') out.add('marks');
      break;
    case 'upgradeParryToPerfect':
    case 'widenParryWindow':
    case 'extendStagger':
      out.add('parries');
      break;
    case 'releaseBankedEchoes':
      out.add('echoes');
      if (e.wipeAtCount) out.add('board_wipe');
      break;
    case 'addFightScaling':
      switch (e.stat) {
        case 'rallyDamage':
          out.add('streaks');
          out.add('shape_bolt');
          break;
        case 'echoChance':
        case 'cascadeEchoDamage':
          out.add('echoes');
          break;
        case 'burnDamage':
          out.add('burn');
          break;
        case 'laserDamage':
        case 'blastDamage':
          out.add('destruction');
          break;
        case 'magnetDamage':
          out.add('marks');
          break;
        case 'sameNumberDamage':
          out.add('number_same');
          break;
        case 'glassDamage':
          out.add('streaks');
          break;
        case 'bargainDamage':
          out.add('vitality');
          out.add('max_hearts');
          break;
        case 'thornDamage':
          out.add('hazards');
          out.add('vitality');
          break;
        case 'decoyDamage':
        case 'wildChance':
          out.add('prism');
          break;
        case 'fuseDamage':
          out.add('burn');
          out.add('hazards');
          break;
        case 'iceDamage':
          out.add('holo');
          out.add('hazards');
          break;
        case 'linkDamageMult':
          out.add('links');
          break;
        case 'maxHints':
        case 'hintBridgeChance':
          out.add('hints');
          break;
        case 'holoMultBonus':
          out.add('holo');
          break;
        case 'slotPowerGainBonus':
        case 'slotPaintScale':
        case 'slotPowerMult':
        case 'cardPowerBonus':
        case 'refillCardPowerBonus':
        case 'cardPowerMult':
          out.add('board_power');
          break;
        case 'burnMult':
          out.add('burn');
          break;
        case 'blastMult':
        case 'ricochetDamage':
          out.add('destruction');
          break;
        case 'echoDamageMult':
          out.add('echoes');
          break;
        case 'markMult':
          out.add('marks');
          break;
        case 'comboStepDamage':
        case 'snowballStepBonus':
          out.add('streaks');
          break;
        case 'baseDamage':
        case 'scalingGainMult':
          break;
      }
      break;
    case 'addFightMult':
      if (e.per) addScale(out, e.per);
      if (e.synergy) out.add(e.synergy);
      if (e.evoCounterKey === 'supernova123') out.add('number_diff');
      else if (e.evoCounterKey === 'feedbackEchoes' || e.evoCounterKey === 'bankedEchoes') out.add('echoes');
      else if (e.evoCounterKey === 'bankedSouls') out.add('vitality');
      else if (e.evoCounterKey === 'suppressedEchoIgnitions') {
        out.add('echoes');
        out.add('burn');
      } else if (e.evoCounterKey === 'tightropeStreak') out.add('streaks');
      break;
    case 'scaleSlotPower':
      out.add('board_power');
      if (e.target === 'tar_row') out.add('sticky');
      if (e.target === 'linked' || e.target === 'single_linked') out.add('links');
      break;
    case 'multiplyCardPower':
      out.add('board_power');
      if (e.target === 'holo') out.add('holo');
      else if (e.target === 'marked') out.add('marks');
      else if (e.target === 'sticky') out.add('sticky');
      break;
    case 'ascendEvolution':
      out.add('time');
      out.add('evolutions');
      break;
    case 'damageEvo':
    case 'bumpEvoCounter':
      out.add('evolutions');
      break;
    case 'spendEvoCounter':
      out.add('evolutions');
      if (e.perSpent?.slotPowerEach) out.add('board_power');
      if (e.perSpent?.coinsEach) out.add('coins');
      if (e.perSpent?.holoEach) out.add('holo');
      if (e.perSpent?.shieldEvery) out.add('shields');
      if (e.perSpent?.healEvery) out.add('vitality');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'suppressEvolution':
      out.add('evolutions');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'resetCombo':
      out.add('streaks');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'resetSnowball':
      out.add('streaks');
      if (e.triggerWipe) out.add('board_wipe');
      break;
    case 'addSnowball':
    case 'comboStep':
      out.add('streaks');
      break;
    case 'shatterGlass':
      out.add('streaks');
      if (e.blastArea) out.add('destruction');
      break;
    case 'shatterColor':
      out.add('destruction');
      if (e.wipeThreshold) out.add('board_wipe');
      break;
    case 'shatterRusted':
      out.add('coins');
      out.add('hazards');
      if (e.triggerWipe) out.add('board_wipe');
      break;
    case 'detonateFuses':
      out.add('burn');
      out.add('hazards');
      if (e.triggerWipe) out.add('board_wipe');
      break;
    case 'defuseFuses':
      out.add('burn');
      out.add('hazards');
      if (e.healIfAny) out.add('vitality');
      if (e.hintIfAny) out.add('hints');
      break;
    case 'unlockAllCurses':
      out.add('hazards');
      out.add('marks');
      break;
    case 'sproutThorns':
      out.add('hazards');
      out.add('vitality');
      break;
    case 'duplicateCards':
      out.add('destruction');
      if (e.makeSticky) out.add('sticky');
      if (e.bounty) out.add('marks');
      break;
    case 'spawnChests':
      out.add('marks');
      out.add('coins');
      break;
    case 'passHotPotato':
      out.add('marks');
      out.add('burn');
      if (e.empowerSlot) out.add('board_power');
      break;
    case 'cleanseOneHazard':
      out.add('hazards');
      if (e.empowerLinkedSlot) {
        out.add('links');
        out.add('board_power');
      }
      if (e.fallbackLinks) out.add('links');
      break;
    case 'rewindLink':
    case 'link':
      out.add('links');
      break;
    case 'linkMatchedSlots':
      out.add('links');
      if (e.oldToNewMagnet) out.add('marks');
      break;
    case 'sacrificeDecoy':
      out.add('prism');
      if (e.blastRowDamage) out.add('destruction');
      for (const sub of e.thenEffects ?? []) addEffect(out, sub);
      break;
    case 'goldenBlastAdjacent':
      out.add('coins');
      out.add('destruction');
      break;
    case 'bankSoul':
      out.add('vitality');
      if (e.maxHeartOnce) out.add('max_hearts');
      break;
    case 'addEvoCounter':
      if (e.key === 'supernova123') out.add('number_diff');
      if (e.key === 'feedbackEchoes' || e.key === 'bankedEchoes') out.add('echoes');
      if (e.key === 'bankedSouls') out.add('vitality');
      break;
    case 'doubleNext':
    case 'refireLeftWeapon':
    case 'autoSet':
      out.add('echoes');
      if (e.do === 'autoSet' && e.priority === 'same_number') out.add('number_same');
      if (e.do === 'autoSet' && e.priority === 'hazards_marks_holo') {
        out.add('hazards');
        out.add('marks');
        out.add('holo');
      }
      break;
    case 'resetAlbum':
    case 'simplify':
      out.add('prism');
      break;
    case 'redeal':
      out.add('board_wipe');
      break;
    case 'emptyHeart':
      out.add('max_hearts');
      if (e.fill) out.add('vitality');
      break;
    case 'advanceTricks':
      out.add('time');
      out.add('hazards');
      break;
    case 'endEvolution':
    case 'chargeEvolutions':
      out.add('time');
      out.add('evolutions');
      break;
    case 'chiselCairns':
      out.add('sticky');
      out.add('marks');
      break;
    case 'igniteEmbers':
      out.add('burn');
      break;
    case 'freezeEmbers':
      out.add('burn');
      out.add('time');
      break;
    case 'revealShells':
      out.add('hints');
      out.add('board_power');
      break;
    case 'extendStorm':
      out.add('shape_bolt');
      out.add('time');
      break;
    case 'extendViperChain':
      out.add('streaks');
      out.add('time');
      break;
    case 'addHarmony':
      out.add('streaks');
      out.add('time');
      break;
    case 'rechargeStamp':
      out.add('graces');
      break;
    case 'advanceScoop':
    case 'nextSetMultiplier':
      break;
  }
};

const addRule = (out: Set<SynergyAttrId>, r: Rule) => {
  addTrigger(out, r.trigger);
  for (const c of r.when ?? []) addCondition(out, c);
  for (const e of r.effects) addEffect(out, e);
};

const addModifiers = (out: Set<SynergyAttrId>, m?: Modifiers) => {
  if (!m) return;
  for (const cd of m.conditionalDamage ?? []) {
    for (const c of cd.when) addCondition(out, c);
  }
  for (const cm of m.conditionalMultiplier ?? []) {
    for (const c of cm.when) addCondition(out, c);
  }
  for (const sds of m.setDamagePerScale ?? []) {
    addScale(out, sds.scale);
    for (const c of sds.when ?? []) addCondition(out, c);
  }
  for (const sms of m.setMultPerScale ?? []) {
    addScale(out, sms.scale);
    for (const c of sms.when ?? []) addCondition(out, c);
  }
  for (const ed of m.evoDamage ?? []) {
    out.add('evolutions');
    for (const c of ed.when ?? []) addCondition(out, c);
  }
  for (const em of m.evoMultiplier ?? []) {
    out.add('evolutions');
    for (const c of em.when ?? []) addCondition(out, c);
  }
  if (m.evoGainBonus || m.suppressOtherEvos) out.add('evolutions');
  if (m.holoMultBonus) out.add('holo');
  if (m.slotPowerGainBonus || m.mirrorSlotBonus) out.add('board_power');
  if (m.evoChargeSpeedBonus || m.overchargeTargetReduction) {
    out.add('time');
    out.add('evolutions');
  }
  if (m.blastMult) out.add('destruction');
  if (m.burnMult) out.add('burn');
  if (m.echoDamageMult) out.add('echoes');
  if (m.rainbowMultiplierBonus) out.add('prism');
  if (m.holoChance) out.add('holo');
  if (m.evolutionDurationMs || m.otherEvoDurationScale || m.clockSlowPct) out.add('time');
  if (m.encoreFinaleCoins || m.coinPercent || m.markedCardBonusCoins) out.add('coins');
  if (m.markedCardBonusCoins) out.add('marks');
  if (m.maxHearts) out.add('max_hearts');
  if (m.startingShields || m.freeMistakes) out.add('shields');
  if (
    m.unbreakableGlass ||
    m.rallyEveryN ||
    m.snowballStep ||
    m.snowballMax ||
    m.glassDamage ||
    m.glassWindowMs ||
    m.glassSpares ||
    m.tightropeDamage ||
    m.offRopeBonus
  ) {
    out.add('streaks');
  }
  if (m.suppressFire) out.add('burn');
  if (m.dullLasers) {
    out.add('destruction');
    if (m.dullLasers.markCards) out.add('marks');
    if (m.dullLasers.cardPowerBonus) out.add('board_power');
  }
  if (m.blastShieldSpec) {
    out.add('destruction');
    if (m.blastShieldSpec.protect === 'rusting') {
      out.add('coins');
      out.add('hazards');
    } else if (m.blastShieldSpec.protect === 'marked_and_holo') {
      out.add('marks');
      out.add('holo');
    } else if (m.blastShieldSpec.protect === 'holos') out.add('holo');
    else if (m.blastShieldSpec.protect === 'linked') out.add('links');
    if (m.blastShieldSpec.slotBonus) out.add('board_power');
    if (m.blastShieldSpec.graceEveryNth) out.add('graces');
    if (m.blastShieldSpec.secondsOncePerSet) out.add('time');
  }
  if (m.ricochetCircleBonus) {
    out.add('destruction');
    out.add('shape_circle');
  }
  if (m.ricochetCompactRebounce) {
    out.add('destruction');
    out.add('field_size');
  }
  if (m.interceptBoardWipe) {
    out.add('board_wipe');
    if (m.interceptBoardWipe.mode === 'ricochet_storm') {
      out.add('destruction');
      out.add('board_power');
    } else if (m.interceptBoardWipe.mode === 'anchor_links') {
      out.add('links');
      out.add('board_power');
    } else if (m.interceptBoardWipe.mode === 'wild_anchor') out.add('prism');
    else if (m.interceptBoardWipe.mode === 'time_anchor') out.add('time');
  }
  addRefillBias(out, m.refillBias);
  if (m.echoRefillBias) {
    out.add('echoes');
    addRefillBias(out, m.echoRefillBias);
  }
  if (m.echoPriority) {
    out.add('echoes');
    if (m.echoPriority === 'same_number') out.add('number_same');
    if (m.echoPriority === 'hazards_marks_holo') {
      out.add('hazards');
      out.add('marks');
      out.add('holo');
    }
  }
  if (m.suppressEchoesWhileFrozen) {
    out.add('echoes');
    out.add('hazards');
    out.add('holo');
  }
  if (m.suppressEchoBankCount) out.add('echoes');
  if (m.cancelEchoIgnitions) {
    out.add('echoes');
    out.add('burn');
    if (m.cancelEchoIgnitions.healAmount) out.add('vitality');
  }
  if (m.mirrorSymmetricAxis) {
    out.add('board_power');
    out.add('holo');
  }
  if (m.stickyProtectsSnowball) {
    out.add('sticky');
    out.add('streaks');
  }
  if (m.upgradeParryToPerfect) out.add('parries');
  if (m.blockHealing || m.missingHeartDamage) out.add('vitality');
  if (m.missingHeartDamage) out.add('max_hearts');
  if (m.understudyCopyBothWhenCompact) {
    out.add('echoes');
    out.add('field_size');
  }
  if (m.understudyDoubleLeftInShading) {
    out.add('echoes');
    out.add('shading');
  }
  if (m.matchLockedCursesWithHeart) {
    out.add('hazards');
    out.add('marks');
    out.add('vitality');
    if (m.matchLockedCursesWithHeart.graceOnce) out.add('graces');
  }
  if (m.curseFlipPink) {
    out.add('hazards');
    out.add('marks');
    out.add('color_pink');
  }
  if (m.wildCountsAsRainbow) {
    out.add('prism');
    out.add('holo');
  }
  if (m.chainSameNumberLock) {
    out.add('sticky');
    out.add('links');
    out.add('number_same');
  }
  if (m.clarityLockSameNumber) {
    out.add('prism');
    out.add('number_same');
    out.add('number_diff');
  }
  if (m.wildsArriveSticky) {
    out.add('prism');
    out.add('sticky');
    out.add('coins');
  }
  if (m.chestCompactMode) {
    out.add('marks');
    out.add('coins');
    out.add('field_size');
    out.add('vitality');
  }
  if (m.chestWipeDoubleAndRespawn) {
    out.add('marks');
    out.add('coins');
    out.add('board_wipe');
  }
  if (m.twinAutoLink) {
    out.add('destruction');
    out.add('links');
  }
  if (m.fogFlipBlue) {
    out.add('hazards');
    out.add('color_blue');
  }
  if (m.linkedRefillStickyMarked) {
    out.add('links');
    out.add('sticky');
    out.add('marks');
  }
  if (m.linkedRefillSameNumber) {
    out.add('links');
    out.add('number_same');
    if (m.linkedRefillSameNumber.slotBonus) out.add('board_power');
  }
  if (m.banishStampedAlbumColors) {
    out.add('prism');
    out.add('color_orange');
    out.add('color_blue');
    out.add('color_pink');
  }
  if (m.evoLocalEchoChancePerStack || m.encoreDamage) out.add('echoes');
  if (m.encoreDamage) out.add('evolutions');
  if (m.hintHeldDamage) out.add('hints');
  if (
    m.doubleClarityChance ||
    m.oddOneOutDamage ||
    m.albumDamage ||
    m.wildChance ||
    m.wildMax ||
    m.decoyChance ||
    m.decoyDamage
  ) {
    out.add('prism');
  }
  if (m.wildChance || m.wildMax) {
    out.add('holo');
    out.add('board_power');
  }
  if (
    m.magnetMarks ||
    m.magnetDamage ||
    m.bountyCards ||
    m.bountyDamage ||
    m.chestStart ||
    m.chestGrowth ||
    m.potatoDamage ||
    m.potatoFasterMs
  ) {
    out.add('marks');
  }
  if (m.keepLinks || m.chainDamage) out.add('links');
  if (m.mirrorDepth || m.mirrorDamage) out.add('board_power');
  if (m.potatoDamage || m.potatoFasterMs || m.fuseChance || m.fuseDamage || m.fuseHotMs) out.add('burn');
  if (m.iceSetsLess || m.frozenDamage) {
    out.add('holo');
    out.add('hazards');
    out.add('board_power');
    out.add('time');
  }
  if (m.curseChance || m.curseMultiplierBonus || m.curseFlatDamage) {
    out.add('hazards');
    out.add('marks');
  }
  if (m.rustSetsLess || m.rustGold) {
    out.add('coins');
    out.add('hazards');
    out.add('board_power');
  }
  if (m.tarRows || m.tarDamage || m.chainDamage) out.add('sticky');
  if (
    m.tarRows ||
    m.tarDamage ||
    m.fuseChance ||
    m.fuseDamage ||
    m.fogChance ||
    m.fogBonus ||
    m.thornChance ||
    m.thornDamage
  ) {
    out.add('hazards');
  }
  if (m.fogBonus) out.add('board_power');
  if (m.fogHolo) out.add('holo');
  if (m.thornChance || m.thornDamage) out.add('vitality');
  if (m.twinChance || m.twinDamage) out.add('destruction');
  if (m.chestStart || m.chestGrowth) out.add('coins');
};

const addEvoCondition = (out: Set<SynergyAttrId>, cond: EvolutionCondition) => {
  switch (cond.kind) {
    case 'color_set':
      if (cond.color !== 'any_same') out.add(colorNode(cond.color));
      else out.add('prism');
      break;
    case 'shape_set':
      if (cond.shape === 'all_diff' || cond.shape === 'any_same') out.add('prism');
      else out.add(shapeNode(cond.shape));
      break;
    case 'number_set':
      out.add(cond.mode === 'same' ? 'number_same' : 'number_diff');
      break;
    case 'exact_diff_traits':
    case 'rainbow_set':
    case 'trait_cycle':
      out.add('prism');
      break;
    case 'synergy_delta':
      out.add(cond.attr);
      break;
    case 'weapon_proc':
      if (cond.procKind !== 'own') addWeaponTriggerKind(out, cond.procKind);
      break;
    case 'trick_payout':
      if (cond.trick !== 'any') addTrickKind(out, cond.trick);
      break;
    case 'resource_action':
      switch (cond.action) {
        case 'hint_used_or_gained':
        case 'hinted_set':
        case 'unhinted_set':
          out.add('hints');
          break;
        case 'non_marked_set':
          out.add('marks');
          break;
        case 'grace_gained':
          out.add('graces');
          break;
        case 'shield_gained':
        case 'shield_blocked':
          out.add('shields');
          break;
        case 'healed':
        case 'hurt':
        case 'heart_lost_or_spent':
          out.add('vitality');
          break;
        case 'any_evolution_started':
          out.add('time');
          out.add('evolutions');
          break;
        case 'link_created':
        case 'link_destroyed':
        case 'link_created_or_destroyed':
          out.add('links');
          break;
        case 'sticky_broken':
          out.add('sticky');
          break;
        case 'pinata_broken':
          out.add('sticky');
          out.add('marks');
          break;
        case 'double_triggered':
          out.add('echoes');
          break;
      }
      break;
    case 'parry_feat':
      out.add('parries');
      if (cond.mode === 'parry_or_rainbow') out.add('prism');
      if (cond.mode === 'full_hearts') out.add('vitality');
      break;
    case 'hazard_feat':
      out.add('hazards');
      if (cond.hazardKind === 'thorn') out.add('vitality');
      break;
    case 'quick_sets':
    case 'combo_reach':
    case 'clean_streak':
    case 'snowball_reach':
      out.add('streaks');
      break;
    case 'patient_sets':
      out.add('time');
      out.add('streaks');
      break;
    case 'board_geometry':
      if (cond.geometry === 'same_row') out.add('streaks');
      else if (cond.geometry === 'reused_slot') out.add('board_power');
      else if (cond.geometry === 'linked_slot') out.add('links');
      break;
    case 'board_state':
      if (cond.check === 'board_at_least' || cond.check === 'board_at_most') out.add('field_size');
      else if (cond.check === 'graces_held_at_least') out.add('graces');
      else if (cond.check === 'hearts_full') out.add('vitality');
      else if (cond.check === 'has_shield') out.add('shields');
      break;
    case 'special_cards_matched':
      if (cond.cardTag === 'boosted') {
        out.add('board_power');
        out.add('coins');
      } else if (cond.cardTag === 'holo') out.add('holo');
      else if (cond.cardTag === 'marked') out.add('marks');
      else if (cond.cardTag === 'wild') out.add('prism');
      else if (cond.cardTag === 'chained') {
        out.add('sticky');
        out.add('links');
      }
      break;
    case 'understudy_mirror':
      out.add('echoes');
      break;
    case 'sets_or_proc':
      addWeaponTriggerKind(out, cond.procKind);
      break;
  }
};

/**
 * Minimal explicit list of truly imperative base-weapon mechanics wired in `engine/run.ts`
 * or `engine/parry.ts` rather than declarative `effects` / `modifiers` / `rules`.
 */
const IMPERATIVE_WEAPON_MECHANICS: Readonly<Record<string, readonly SynergyAttrId[]>> = {
  'glass-sword': ['parries', 'prism'], // reforges on Parry or Rainbow Set in run.ts / parry.ts
  understudy: ['echoes'], // mirrors left neighbor weapon in sources.ts / loadout.ts
  'encore-mask': ['time'], // fires finale on evolution expiration in evolutions.ts
  'rally-horn': ['shape_bolt'], // permanent +8 Rally scaling on all-Bolt Sets in run.ts
};

/** Infer every SynergyAttrId mechanically backed by a base Armory weapon (Lv 1..Lv 5 + growth). */
export const inferBaseWeaponMechanicalNodes = (weaponId: string): Set<SynergyAttrId> => {
  const out = new Set<SynergyAttrId>(IMPERATIVE_WEAPON_MECHANICS[weaponId] ?? []);
  const base = armoryBaseWeapon(weaponId) as AdventureWeapon | undefined;
  if (!base) return out;

  const variants = [base, buildWeapon(base, { level: MAX_WEAPON_LEVEL, tuning: {} }) as AdventureWeapon];
  for (const w of variants) {
    const eff = w.effects ?? {};
    if (eff.explosionChance || eff.laserChance || eff.ricochetChance || eff.explosionDamage || eff.laserDamage || eff.ricochetDamage) {
      out.add('destruction');
    }
    if (eff.fireSpreadChance || eff.burnDamage) out.add('burn');
    if (eff.echoChance) out.add('echoes');
    if (eff.healingChance || eff.health) out.add('vitality');
    if (eff.maxHealth) out.add('max_hearts');
    if (eff.coinGainChance) out.add('coins');
    if (eff.timeGainChance || eff.timeGainAmount || eff.startingTime || eff.echoTimeBonusPerLink) out.add('time');
    if (eff.hintGainChance || eff.hints || eff.maxHints) out.add('hints');
    if (eff.graceGainChance || eff.graces || eff.maxGraces) out.add('graces');
    if (eff.boardGrowthChance || eff.fieldSize) out.add('field_size');
    if (eff.startingConnections || eff.connectionChance || eff.echoTimeBonusPerLink) out.add('links');

    switch (w.specialEffect) {
      case 'explosive':
      case 'laser':
      case 'ricochet':
        out.add('destruction');
        break;
      case 'boardGrowth':
        out.add('field_size');
        break;
      case 'fire':
      case 'sympatheticFlames':
        out.add('burn');
        break;
      case 'graceGain':
        out.add('graces');
        break;
      case 'healing':
        out.add('vitality');
        break;
      case 'hintGain':
        out.add('hints');
        break;
      case 'coinGain':
        out.add('coins');
        break;
      case 'timeGain':
        out.add('time');
        break;
      case 'echo':
      case 'chainReaction':
        out.add('echoes');
        break;
      case 'connector':
      case 'webWeaver':
      case 'neuralNetwork':
        out.add('links');
        break;
      case 'revengeLinker':
        out.add('links');
        out.add('destruction');
        out.add('hazards');
        out.add('vitality');
        break;
      case 'echoChamber':
        out.add('links');
        out.add('time');
        break;
      default:
        break;
    }

    switch (w.bridgeEffect?.trigger) {
      case 'onExplosion':
      case 'onDestruction':
        out.add('destruction');
        break;
      case 'onEcho':
        out.add('echoes');
        break;
      case 'onGraceUse':
        out.add('graces');
        break;
      case 'onTimeGain':
        out.add('time');
        break;
      case 'onCoinGain':
        out.add('coins');
        break;
      case 'onHealthLoss':
        out.add('vitality');
        break;
    }

    switch (w.bridgeEffect?.effect) {
      case 'heal':
        out.add('vitality');
        break;
      case 'fireCard':
        out.add('burn');
        break;
      case 'explosion':
      case 'triggerLaser':
        out.add('destruction');
        break;
      case 'gainGrace':
        out.add('graces');
        break;
      case 'gainHint':
        out.add('hints');
        break;
      case 'gainCoin':
        out.add('coins');
        break;
      case 'triggerEcho':
        out.add('echoes');
        break;
    }

    const src = weaponRuleSource(w);
    for (const r of src.rules ?? []) addRule(out, r);
    addModifiers(out, src.modifiers);
  }

  for (const g of WEAPON_GROWTH[weaponId] ?? []) {
    if (g.watch.on === 'set') {
      if (g.watch.test === 'allCircle') out.add('shape_circle');
      else if (g.watch.test === 'allDiffColor' || g.watch.test === 'rainbow') out.add('prism');
      else if (g.watch.test === 'fullHearts' || g.watch.test === 'lowHearts') out.add('vitality');
      else if (g.watch.test === 'hinted' || g.watch.test === 'unhintedHoard') out.add('hints');
    }
    addModifiers(out, g.mods);
    if (g.now) addEffect(out, g.now);
    if (g.proc) addEffect(out, g.proc.effect);
  }
  return out;
};

/** Infer every SynergyAttrId mechanically backed by an evolution (its own condition/rules/modifiers + parent weapon). */
export const inferEvolutionMechanicalNodes = (
  evo: WeaponEvolutionDef
): {
  own: Set<SynergyAttrId>;
  withParent: Set<SynergyAttrId>;
} => {
  const own = new Set<SynergyAttrId>();
  addEvoCondition(own, evo.condition);
  for (const e of evo.openingEffects ?? []) addEffect(own, e);
  for (const e of evo.onAscend ?? []) addEffect(own, e);
  for (const r of evo.source.rules ?? []) addRule(own, r);
  addModifiers(own, evo.source.modifiers);

  const parent = inferBaseWeaponMechanicalNodes(evo.weaponId);
  const withParent = new Set<SynergyAttrId>([...own, ...parent]);
  return { own, withParent };
};

// ─── Graph Topology & Scorecard Computation ─────────────────────────────────

export interface NodeScorecard {
  id: SynergyAttrId;
  bridges: number;
  distinctWeapons: number;
  weaponIds: string[];
  enablers: number;
  payoffs: number;
  anti: number;
  connectedNodes: SynergyAttrId[];
  pass: boolean;
  failReasons: string[];
}

export interface GraphBridgeItem {
  kind: 'weapon' | 'evolution';
  id: string;
  weaponId: string;
  name: string;
  tagline?: string;
  slotIndex?: 0 | 1 | 2;
  enables: readonly SynergyAttrId[];
  payoffs: readonly SynergyAttrId[];
  anti: readonly SynergyAttrId[];
  rolesForNode: (node: SynergyAttrId) => SynergyEdgeRole[];
}

export interface GraphEdgeSummary {
  a: SynergyAttrId;
  b: SynergyAttrId;
  weight: number;
  items: GraphBridgeItem[];
}

export interface MechanicalHonestyIssue {
  kind: 'weapon' | 'evolution';
  id: string;
  weaponId: string;
  tag: SynergyAttrId;
  reason: string;
}

export interface SynergyGraphAuditResult {
  scorecards: Record<SynergyAttrId, NodeScorecard>;
  passingNodes: number;
  totalNodes: number;
  totalWeapons: number;
  totalEvolutions: number;
  workhorseCount: number;
  edges: GraphEdgeSummary[];
  itemsByNode: Record<SynergyAttrId, GraphBridgeItem[]>;
  honestyIssues: MechanicalHonestyIssue[];
}

export const auditSynergyGraph = (): SynergyGraphAuditResult => {
  const scoreBuilders = new Map<
    SynergyAttrId,
    {
      bridges: number;
      weapons: Set<string>;
      enablers: number;
      payoffs: number;
      anti: number;
      connected: Set<SynergyAttrId>;
    }
  >();
  const itemsByNode = {} as Record<SynergyAttrId, GraphBridgeItem[]>;

  for (const id of SYNERGY_ATTR_IDS) {
    scoreBuilders.set(id, {
      bridges: 0,
      weapons: new Set<string>(),
      enablers: 0,
      payoffs: 0,
      anti: 0,
      connected: new Set<SynergyAttrId>(),
    });
    itemsByNode[id] = [];
  }

  const edgeMap = new Map<string, GraphEdgeSummary>();
  const honestyIssues: MechanicalHonestyIssue[] = [];

  const registerItem = (item: GraphBridgeItem, backedNodes: ReadonlySet<SynergyAttrId>) => {
    const enSet = new Set(item.enables);
    const paSet = new Set(item.payoffs);
    const anSet = new Set(item.anti);
    const touched = [...new Set<SynergyAttrId>([...enSet, ...paSet, ...anSet])];

    for (const tag of touched) {
      if (!backedNodes.has(tag)) {
        honestyIssues.push({
          kind: item.kind,
          id: item.id,
          weaponId: item.weaponId,
          tag,
          reason: `Declares '${tag}' but no mechanical rule/modifier/condition signal backs it`,
        });
      }
      itemsByNode[tag]?.push(item);
      const s = scoreBuilders.get(tag);
      if (!s) continue;
      if (touched.length >= 2) {
        s.bridges += 1;
        s.weapons.add(item.weaponId);
        for (const other of touched) {
          if (other !== tag) s.connected.add(other);
        }
      }
      if (enSet.has(tag)) s.enablers += 1;
      if (paSet.has(tag)) s.payoffs += 1;
      if (anSet.has(tag)) s.anti += 1;
    }

    for (let i = 0; i < touched.length; i++) {
      for (let j = i + 1; j < touched.length; j++) {
        const [a, b] = touched[i] < touched[j] ? [touched[i], touched[j]] : [touched[j], touched[i]];
        const key = `${a}|${b}`;
        let edge = edgeMap.get(key);
        if (!edge) {
          edge = { a, b, weight: 0, items: [] };
          edgeMap.set(key, edge);
        }
        edge.weight += 1;
        edge.items.push(item);
      }
    }
  };

  for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
    const p: WeaponSynergyProfile | undefined = WEAPON_SYNERGY_PROFILES[weaponId];
    if (!p) continue;
    const base = armoryBaseWeapon(weaponId);
    const backed = inferBaseWeaponMechanicalNodes(weaponId);
    const item: GraphBridgeItem = {
      kind: 'weapon',
      id: weaponId,
      weaponId,
      name: base?.name ?? weaponId,
      tagline: base?.description,
      enables: p.enables,
      payoffs: p.payoffs,
      anti: p.anti,
      rolesForNode: (node: SynergyAttrId) => {
        const roles: SynergyEdgeRole[] = [];
        if (p.enables.includes(node)) roles.push('enabler');
        if (p.payoffs.includes(node)) roles.push('payoff');
        if (p.anti.includes(node)) roles.push('anti');
        return roles;
      },
    };
    registerItem(item, backed);
  }

  let workhorseCount = 0;
  for (const evo of WEAPON_EVOLUTIONS) {
    if (evo.isWorkhorse) workhorseCount += 1;
    const { withParent } = inferEvolutionMechanicalNodes(evo);
    const enables = evo.enables ?? [];
    const payoffs = evo.payoffs ?? [];
    const anti = evo.anti ?? [];
    const item: GraphBridgeItem = {
      kind: 'evolution',
      id: evo.id,
      weaponId: evo.weaponId,
      name: evo.name,
      tagline: evo.tagline,
      slotIndex: evo.slotIndex,
      enables,
      payoffs,
      anti,
      rolesForNode: (node: SynergyAttrId) => {
        const roles: SynergyEdgeRole[] = [];
        if (enables.includes(node)) roles.push('enabler');
        if (payoffs.includes(node)) roles.push('payoff');
        if (anti.includes(node)) roles.push('anti');
        return roles;
      },
    };
    registerItem(item, withParent);
  }

  const scorecards = {} as Record<SynergyAttrId, NodeScorecard>;
  let passingNodes = 0;
  for (const id of SYNERGY_ATTR_IDS) {
    const s = scoreBuilders.get(id)!;
    const failReasons: string[] = [];
    if (s.bridges < SYNERGY_LINT_LIMITS.minBridges) {
      failReasons.push(`bridges ${s.bridges}<${SYNERGY_LINT_LIMITS.minBridges}`);
    }
    if (s.weapons.size < SYNERGY_LINT_LIMITS.minDistinctWeapons) {
      failReasons.push(`weapons ${s.weapons.size}<${SYNERGY_LINT_LIMITS.minDistinctWeapons}`);
    }
    if (s.enablers < SYNERGY_LINT_LIMITS.minEnablers) {
      failReasons.push(`enablers ${s.enablers}<${SYNERGY_LINT_LIMITS.minEnablers}`);
    }
    if (s.payoffs < SYNERGY_LINT_LIMITS.minPayoffs) {
      failReasons.push(`payoffs ${s.payoffs}<${SYNERGY_LINT_LIMITS.minPayoffs}`);
    }
    if (s.anti < SYNERGY_LINT_LIMITS.minAnti) {
      failReasons.push(`anti ${s.anti}<${SYNERGY_LINT_LIMITS.minAnti}`);
    }
    const pass = failReasons.length === 0;
    if (pass) passingNodes += 1;
    scorecards[id] = {
      id,
      bridges: s.bridges,
      distinctWeapons: s.weapons.size,
      weaponIds: [...s.weapons].sort(),
      enablers: s.enablers,
      payoffs: s.payoffs,
      anti: s.anti,
      connectedNodes: [...s.connected],
      pass,
      failReasons,
    };
  }

  const edges = [...edgeMap.values()].sort((x, y) => y.weight - x.weight || x.a.localeCompare(y.a));

  return {
    scorecards,
    passingNodes,
    totalNodes: SYNERGY_ATTR_IDS.length,
    totalWeapons: ALL_ARMORY_WEAPON_IDS.length,
    totalEvolutions: WEAPON_EVOLUTIONS.length,
    workhorseCount,
    edges,
    itemsByNode,
    honestyIssues,
  };
};
