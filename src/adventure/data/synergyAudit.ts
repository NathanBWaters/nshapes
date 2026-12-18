/**
 * Shared 30-Node Synergy Graph Analytics & Mechanical-Honesty Auditor.
 * Pure module consumed by `scripts/validate-synergies.ts`, `/dev/synergy`,
 * `scripts/generate-synergy-explorer.ts`, and `__tests__/adventureSynergy.test.ts`.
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
  expectedNodes: 30,
  minBridges: 8,
  minDistinctWeapons: 6,
  minEnablers: 4,
  minPayoffs: 4,
  minAnti: 2,
  maxWorkhorses: 10,
  maxTaglineChars: 155,
  minConditionTarget: 3,
} as const;

// ─── Exhaustive Engine-Primitive -> SynergyAttrId Lookup Tables ─────────────

type Tags = readonly SynergyAttrId[];
const add = (out: Set<SynergyAttrId>, ...tags: SynergyAttrId[]) => {
  for (const t of tags) out.add(t);
};
const addMapped = (out: Set<SynergyAttrId>, map: Readonly<Record<string, Tags>>, key?: string) => {
  if (!key) return;
  const tags = map[key];
  if (tags) for (const t of tags) out.add(t);
};

const colorNode = (c: Color): SynergyAttrId =>
  c === 'red' ? 'color_orange' : c === 'green' ? 'color_blue' : 'color_purple';

const shapeNode = (s: Shape): SynergyAttrId =>
  s === 'oval' ? 'shape_circle' : s === 'diamond' ? 'shape_triangle' : 'shape_bolt';

const WEAPON_TRIGGER_MAP: Record<WeaponTriggerKind, Tags> = {
  explosion: ['destruction'],
  laser: ['destruction'],
  ricochet: ['destruction'],
  fire: ['burn'],
  echo: ['echoes'],
  heal: ['vitality'],
  coin: ['coins'],
  time: ['time'],
  hint: ['hints'],
  growth: ['field_size'],
};

const TRICK_KIND_MAP: Record<TrickKind, Tags> = {
  magnet: ['marks'],
  bounty: ['marks'],
  mirror: ['board_power'],
  odd: ['prism'],
  album: ['prism'],
  decoy: ['prism'],
  wild: ['prism', 'holo', 'board_power'],
  twin: ['destruction'],
  fog: ['hazards', 'board_power', 'holo'],
  curse: ['hazards', 'marks'],
  chain: ['sticky', 'links'],
  thorn: ['hazards', 'vitality'],
  rust: ['coins', 'hazards', 'board_power'],
  tar: ['sticky', 'hazards'],
  fuse: ['burn', 'hazards'],
  ice: ['holo', 'hazards', 'board_power', 'time'],
  chest: ['marks', 'coins'],
  tightrope: ['streaks'],
  potato: ['marks', 'burn'],
  lasso: ['field_size'],
  bowling: ['destruction', 'field_size'],
  pendulum: ['streaks', 'destruction'],
  long_shot: ['field_size'],
  bingo: ['destruction'],
  gravity: ['board_power'],
  compactor: ['board_wipe', 'destruction', 'field_size'],
  giant_card: ['field_size'],
  paint_roller: ['board_power', 'color_orange', 'color_blue', 'color_purple'],
  neat_freak: ['color_orange', 'color_blue', 'color_purple'],
  polar_opposites: ['color_orange', 'color_blue', 'color_purple', 'shape_circle', 'shape_triangle', 'shape_bolt'],
  keystone: ['hints'],
  golden_goose: ['holo', 'coins'],
};

const SCALE_MAP: Record<Scale, Tags> = {
  missingHeart: ['vitality', 'max_hearts'],
  shields: ['shields'],
  cardsAbove12: ['field_size'],
  slotsBelow12: ['field_size'],
  maxHearts: ['max_hearts'],
  coinsDiv5: ['coins'],
  coinsDiv10: ['coins'],
  orangeOnBoard: ['color_orange'],
  banishedColors: ['prism', 'color_orange', 'color_blue', 'color_purple'],
  tightropeStreak: ['streaks'],
  cairnTier: ['board_power'],
  harmony: ['streaks'],
  heldHints: ['hints'],
  cleanStreak: ['streaks'],
  activeEvos: ['time', 'evolutions'],
  totalEvoTiers: ['time', 'evolutions'],
  ownEvoTier: ['time', 'evolutions'],
  evoCounter: ['evolutions'],
  evoCounterSq: ['evolutions'],
  evoCounterCube: ['evolutions'],
  evoCounterPow2: ['evolutions'],
  evoCounterPow3: ['evolutions'],
  totalSlotPower: ['board_power'],
  holoOnBoard: ['holo'],
  activeLinks: ['links'],
  markedOnBoard: ['marks'],
  stickyOnBoard: ['sticky'],
  hazardsOnBoard: ['hazards'],
  trapsDefused: ['hazards'],
  parriesLanded: ['parries'],
  boardWipes: ['board_wipe'],
  cardsBurned: ['burn'],
  echoesFired: ['echoes'],
  totalBlasts: ['destruction'],
  overheals: ['vitality'],
  coinsEarned: ['coins'],
  setsPlayed: [],
  manualSets: [],
  totalGrowthStacks: [],
};

const EVO_COUNTER_KEY_MAP: Record<string, Tags> = {
  supernova123: ['number_diff'],
  feedbackEchoes: ['echoes'],
  bankedEchoes: ['echoes'],
  bankedSouls: ['vitality'],
  suppressedEchoIgnitions: ['echoes', 'burn'],
  tightropeStreak: ['streaks'],
};

const TRIGGER_MAP: Record<string, Tags> = {
  echoSet: ['echoes'],
  firstSetOfWave: ['streaks'],
  everyNthSet: ['streaks'],
  setsWithin: ['streaks'],
  comboStep: ['streaks'],
  offRopeSet: ['streaks'],
  glassReforged: ['streaks'],
  viperStrike: ['streaks'],
  rally: ['streaks', 'shape_bolt'],
  rainbow: ['prism'],
  clarity: ['prism'],
  albumComplete: ['prism'],
  ladderClimb: ['prism'],
  healed: ['vitality'],
  overheal: ['vitality'],
  healBlocked: ['vitality'],
  hurt: ['vitality'],
  nineLives: ['vitality'],
  shieldBlocked: ['shields'],
  shieldGained: ['shields'],
  idle: ['time'],
  trapDefused: ['hazards'],
  fogFlipped: ['hazards'],
  bonusCardMatched: ['board_power', 'coins', 'holo'],
  markedMatched: ['marks'],
  parry: ['parries'],
  parrySkipped: ['parries'],
  stickyBurned: ['sticky', 'burn'],
  hintUsed: ['hints'],
  hintGained: ['hints'],
  cardBurned: ['burn'],
  emberDevoured: ['burn'],
  linkCreated: ['links'],
  linkDestroyed: ['links'],
  boardWipe: ['board_wipe'],
  fieldGrew: ['field_size'],
  coinsEarnedMilestone: ['coins'],
  chestUnopenedSet: ['coins'],
  laserHitHolo: ['destruction', 'holo'],
  singleChainedMatched: ['sticky', 'links'],
  cairnChiseled: ['board_power'],
  cairnShattered: ['board_power'],
  blindShellMatched: ['holo', 'board_power'],
  stormChanged: ['shape_bolt', 'shading'],
  onBeat: ['streaks', 'time'],
  evolutionStart: ['time', 'evolutions'],
  evolutionAscend: ['time', 'evolutions'],
  evolutionEnd: ['time', 'evolutions'],
};

const CONDITION_MAP: Record<string, Tags> = {
  rainbowSet: ['prism'],
  diffCount: ['prism'],
  ladderRungAtLeast: ['prism'],
  pureColorOrShapeSet: ['prism'],
  comboAtLeast: ['streaks'],
  snowballAtLeast: ['streaks'],
  tightropeStreakAtLeast: ['streaks'],
  onRallyTrigger: ['streaks'],
  blindChainAtLeast: ['streaks'],
  viperCoilAtLeast: ['streaks'],
  viperStep: ['streaks'],
  cleanStreakAtLeast: ['streaks'],
  heartsAtMost: ['vitality'],
  heartsAtLeast: ['vitality'],
  heartsAbove: ['vitality'],
  missingHeartsAtLeast: ['vitality'],
  heartsFull: ['vitality'],
  hasShield: ['shields'],
  fullHpAndShield: ['vitality', 'shields'],
  frozen: ['time'],
  timeSinceLastSetAtLeast: ['time'],
  patient: ['time', 'streaks'],
  timeSinceLastSetAtMost: ['time', 'streaks'],
  harmonyAtLeast: ['streaks', 'time'],
  wasParry: ['parries'],
  boardAtLeast: ['field_size'],
  boardAtMost: ['field_size'],
  setInTarRow: ['sticky', 'hazards'],
  shadingActive: ['shading'],
  linksAtLeast: ['links'],
  slotPowerAtLeast: ['board_power'],
  holoOnBoardAtLeast: ['holo'],
  hotFusesOnBoardAtLeast: ['burn', 'hazards'],
  frozenIceOnBoard: ['hazards', 'holo'],
  bankedEchoesAtLeast: ['echoes'],
  hintedSet: ['hints'],
  evolutionActive: ['time', 'evolutions'],
  evoAscensionAtLeast: ['time', 'evolutions'],
  activeEvosAtLeast: ['time', 'evolutions'],
  evoCounterAtLeast: ['evolutions'],
  evoCounterAtMost: ['evolutions'],
  cairnInSet: ['board_power'],
  emberInSet: ['burn'],
  veiledInSetAtLeast: ['board_power', 'streaks'],
  stormTierAtLeast: ['shape_bolt', 'shading'],
};

const CARD_IN_SET_TAG_MAP: Record<string, Tags> = {
  marked: ['marks'],
  wanted: ['marks'],
  pinata: ['sticky', 'marks'],
  tar_orange: ['sticky', 'hazards', 'color_orange'],
  link_triangle: ['links', 'shape_triangle'],
  hot_fuse_final_2s: ['burn', 'hazards', 'time'],
  thorn_final_3s: ['hazards', 'vitality', 'time'],
  fog_within_4s: ['hazards', 'streaks', 'time'],
  wild: ['holo'],
  holo: ['holo'],
  linked: ['links'],
};

const FIGHT_SCALING_MAP: Record<string, Tags> = {
  rallyDamage: ['streaks', 'shape_bolt'],
  echoChance: ['echoes'],
  cascadeEchoDamage: ['echoes'],
  echoDamageMult: ['echoes'],
  burnDamage: ['burn'],
  burnMult: ['burn'],
  laserDamage: ['destruction'],
  blastDamage: ['destruction'],
  blastMult: ['destruction'],
  ricochetDamage: ['destruction'],
  magnetDamage: ['marks'],
  markMult: ['marks'],
  sameNumberDamage: ['number_same'],
  glassDamage: ['streaks'],
  comboStepDamage: ['streaks'],
  snowballStepBonus: ['streaks'],
  bargainDamage: ['vitality', 'max_hearts'],
  thornDamage: ['hazards', 'vitality'],
  decoyDamage: ['prism'],
  wildChance: ['prism'],
  fuseDamage: ['burn', 'hazards'],
  iceDamage: ['holo', 'hazards'],
  linkDamageMult: ['links'],
  maxHints: ['hints'],
  hintBridgeChance: ['hints'],
  holoMultBonus: ['holo'],
  slotPowerGainBonus: ['board_power'],
  slotPaintScale: ['board_power'],
  slotPowerMult: ['board_power'],
  cardPowerBonus: ['board_power'],
  refillCardPowerBonus: ['board_power'],
  cardPowerMult: ['board_power'],
};

const EFFECT_BASE_MAP: Record<string, Tags> = {
  markCard: ['marks'],
  purgeMarks: ['marks'],
  shield: ['shields'],
  forfeitShield: ['shields'],
  spendTime: ['time'],
  cleanse: ['board_wipe', 'hazards'],
  explode: ['destruction'],
  laser: ['destruction'],
  ricochet: ['destruction'],
  ignite: ['burn'],
  igniteEmbers: ['burn'],
  freezeEmbers: ['burn', 'time'],
  heal: ['vitality'],
  coins: ['coins'],
  time: ['time'],
  freeze: ['time'],
  extendEvolutions: ['time', 'evolutions'],
  ascendEvolution: ['time', 'evolutions'],
  endEvolution: ['time', 'evolutions'],
  chargeEvolutions: ['time', 'evolutions'],
  damageEvo: ['evolutions'],
  bumpEvoCounter: ['evolutions'],
  spendEvoCounter: ['evolutions'],
  suppressEvolution: ['evolutions'],
  hint: ['hints'],
  growBoard: ['field_size'],
  shrinkBoard: ['field_size'],
  empowerBoard: ['board_power'],
  empowerSlots: ['board_power'],
  drainSlotPower: ['board_power'],
  scaleSlotPower: ['board_power'],
  multiplyCardPower: ['board_power'],
  wipeBoard: ['board_wipe', 'destruction'],
  makeSticky: ['sticky'],
  stripSticky: ['sticky'],
  quenchFires: ['burn'],
  snapAllLinks: ['links'],
  drainHolo: ['holo'],
  spendCoins: ['coins'],
  forfeitHints: ['hints'],
  cutMaxHearts: ['max_hearts'],
  sacrificeHeart: ['vitality'],
  triggerShading: ['shading'],
  quenchShading: ['shading'],
  upgradeParryToPerfect: ['parries'],
  widenParryWindow: ['parries'],
  releaseBankedEchoes: ['echoes'],
  resetCombo: ['streaks'],
  resetSnowball: ['streaks'],
  addSnowball: ['streaks'],
  comboStep: ['streaks'],
  shatterGlass: ['streaks'],
  shatterColor: ['destruction'],
  shatterRusted: ['coins', 'hazards'],
  detonateFuses: ['burn', 'hazards'],
  defuseFuses: ['burn', 'hazards'],
  unlockAllCurses: ['hazards', 'marks'],
  sproutThorns: ['hazards', 'vitality'],
  duplicateCards: ['destruction'],
  spawnChests: ['marks', 'coins'],
  passHotPotato: ['marks', 'burn'],
  cleanseOneHazard: ['hazards'],
  rewindLink: ['links'],
  link: ['links'],
  linkMatchedSlots: ['links'],
  sacrificeDecoy: ['prism'],
  goldenBlastAdjacent: ['coins', 'destruction'],
  bankSoul: ['vitality'],
  doubleNext: ['echoes'],
  refireLeftWeapon: ['echoes'],
  autoSet: ['echoes'],
  resetAlbum: ['prism'],
  simplify: ['prism'],
  redeal: ['board_wipe'],
  emptyHeart: ['max_hearts'],
  advanceTricks: ['time', 'hazards'],
  chiselCairns: ['board_power'],
  revealShells: ['hints', 'board_power'],
  extendStorm: ['shape_bolt', 'time'],
  extendViperChain: ['streaks', 'time'],
  addHarmony: ['streaks', 'time'],
};

const MODIFIER_FLAG_MAP: readonly (readonly [keyof Modifiers, Tags])[] = [
  ['evoGainBonus', ['evolutions']],
  ['suppressOtherEvos', ['evolutions']],
  ['holoMultBonus', ['holo']],
  ['holoChance', ['holo']],
  ['fogHolo', ['holo']],
  ['slotPowerGainBonus', ['board_power']],
  ['mirrorSlotBonus', ['board_power']],
  ['mirrorDepth', ['board_power']],
  ['mirrorDamage', ['board_power']],
  ['fogBonus', ['board_power', 'hazards']],
  ['evoChargeSpeedBonus', ['time', 'evolutions']],
  ['overchargeTargetReduction', ['time', 'evolutions']],
  ['blastMult', ['destruction']],
  ['twinChance', ['destruction']],
  ['twinDamage', ['destruction']],
  ['burnMult', ['burn']],
  ['suppressFire', ['burn']],
  ['echoDamageMult', ['echoes']],
  ['suppressEchoBankCount', ['echoes']],
  ['evoLocalEchoChancePerStack', ['echoes']],
  ['encoreDamage', ['echoes', 'evolutions']],
  ['rainbowMultiplierBonus', ['prism']],
  ['doubleClarityChance', ['prism']],
  ['oddOneOutDamage', ['prism']],
  ['albumDamage', ['prism']],
  ['decoyChance', ['prism']],
  ['decoyDamage', ['prism']],
  ['wildChance', ['prism', 'holo', 'board_power']],
  ['wildMax', ['prism', 'holo', 'board_power']],
  ['evolutionDurationMs', ['time']],
  ['otherEvoDurationScale', ['time']],
  ['clockSlowPct', ['time']],
  ['encoreFinaleCoins', ['coins']],
  ['coinPercent', ['coins']],
  ['markedCardBonusCoins', ['coins', 'marks']],
  ['maxHearts', ['max_hearts']],
  ['startingShields', ['shields']],
  ['freeMistakes', ['shields']],
  ['unbreakableGlass', ['streaks']],
  ['rallyEveryN', ['streaks']],
  ['snowballStep', ['streaks']],
  ['snowballMax', ['streaks']],
  ['glassDamage', ['streaks']],
  ['glassWindowMs', ['streaks']],
  ['glassSpares', ['streaks']],
  ['tightropeDamage', ['streaks']],
  ['offRopeBonus', ['streaks']],
  ['ricochetCircleBonus', ['destruction', 'shape_circle']],
  ['ricochetCompactRebounce', ['destruction', 'field_size']],
  ['suppressEchoesWhileFrozen', ['echoes', 'hazards', 'holo']],
  ['mirrorSymmetricAxis', ['board_power', 'holo']],
  ['stickyProtectsSnowball', ['sticky', 'streaks']],
  ['upgradeParryToPerfect', ['parries']],
  ['blockHealing', ['vitality']],
  ['missingHeartDamage', ['vitality', 'max_hearts']],
  ['understudyCopyBothWhenCompact', ['echoes', 'field_size']],
  ['understudyDoubleLeftInShading', ['echoes', 'shading']],
  ['curseFlipPink', ['hazards', 'marks', 'color_purple']],
  ['wildCountsAsRainbow', ['prism', 'holo']],
  ['chainSameNumberLock', ['sticky', 'links', 'number_same']],
  ['clarityLockSameNumber', ['prism', 'number_same', 'number_diff']],
  ['wildsArriveSticky', ['prism', 'sticky', 'coins']],
  ['chestCompactMode', ['marks', 'coins', 'field_size', 'vitality']],
  ['chestWipeDoubleAndRespawn', ['marks', 'coins', 'board_wipe']],
  ['twinAutoLink', ['destruction', 'links']],
  ['fogFlipBlue', ['hazards', 'color_blue']],
  ['linkedRefillStickyMarked', ['links', 'sticky', 'marks']],
  ['banishStampedAlbumColors', ['prism', 'color_orange', 'color_blue', 'color_purple']],
  ['hintHeldDamage', ['hints']],
  ['magnetMarks', ['marks']],
  ['magnetDamage', ['marks']],
  ['bountyCards', ['marks']],
  ['bountyDamage', ['marks']],
  ['chestStart', ['marks', 'coins']],
  ['chestGrowth', ['marks', 'coins']],
  ['potatoDamage', ['marks', 'burn']],
  ['potatoFasterMs', ['marks', 'burn']],
  ['keepLinks', ['links']],
  ['linkDamageBonusPct', ['links']],
  ['chainDamage', ['links', 'sticky']],
  ['fuseChance', ['burn', 'hazards']],
  ['fuseDamage', ['burn', 'hazards']],
  ['fuseHotMs', ['burn']],
  ['iceSetsLess', ['holo', 'hazards', 'board_power', 'time']],
  ['frozenDamage', ['holo', 'hazards', 'board_power', 'time']],
  ['curseChance', ['hazards', 'marks']],
  ['curseMultiplierBonus', ['hazards', 'marks']],
  ['curseFlatDamage', ['hazards', 'marks']],
  ['rustSetsLess', ['coins', 'hazards', 'board_power']],
  ['rustGold', ['coins', 'hazards', 'board_power']],
  ['tarRows', ['sticky', 'hazards']],
  ['tarDamage', ['sticky', 'hazards']],
  ['fogChance', ['hazards']],
  ['thornChance', ['hazards', 'vitality']],
  ['thornDamage', ['hazards', 'vitality']],
  ['lassoPerCard', ['field_size']],
  ['lassoBlastsCaught', ['destruction']],
  ['bowlingDamage', ['destruction', 'field_size']],
  ['pendulumDamage', ['streaks', 'destruction']],
  ['longShotBasePct', ['field_size']],
  ['longShotPerCardPct', ['field_size']],
  ['bingoDamage', ['destruction']],
  ['bingoEmpowersLineSlots', ['board_power']],
  ['fallingPower', ['board_power']],
  ['fallingEmpowersLandedSlots', ['board_power']],
  ['compactorCrushDamage', ['board_wipe', 'destruction', 'field_size']],
  ['compactorSlamDamage', ['board_wipe', 'destruction']],
  ['giantCardMult', ['field_size']],
  ['giantCardBonusMult', ['field_size']],
  ['giantCardAutoHolo', ['holo']],
  ['paintPower', ['board_power', 'color_orange', 'color_blue', 'color_purple']],
  ['paintRollerAlsoMarks', ['marks']],
  ['neatClusterPct', ['color_orange', 'color_blue', 'color_purple']],
  ['neatClusterAutoHolo', ['holo']],
  ['polarMultPct', ['color_orange', 'color_blue', 'color_purple', 'shape_circle', 'shape_triangle', 'shape_bolt']],
  ['polarTrueOppositeBonus', ['color_orange', 'color_blue', 'color_purple', 'shape_circle', 'shape_triangle', 'shape_bolt']],
  ['keystoneCrowns', ['hints']],
  ['gooseHoloChance', ['holo', 'coins']],
  ['gooseGoldCoins', ['coins']],
  ['gooseDoubleHatch', ['holo', 'coins']],
];

const RESOURCE_ACTION_MAP: Record<string, Tags> = {
  hint_used_or_gained: ['hints'],
  hinted_set: ['hints'],
  unhinted_set: ['hints'],
  non_marked_set: ['marks'],
  shield_gained: ['shields'],
  shield_blocked: ['shields'],
  healed: ['vitality'],
  hurt: ['vitality'],
  heart_lost_or_spent: ['vitality'],
  any_evolution_started: ['time', 'evolutions'],
  link_created: ['links'],
  link_destroyed: ['links'],
  link_created_or_destroyed: ['links'],
  sticky_broken: ['sticky'],
  pinata_broken: ['sticky', 'marks'],
  double_triggered: ['echoes'],
};

const SPECIAL_EFFECT_MAP: Record<string, Tags> = {
  explosive: ['destruction'],
  laser: ['destruction'],
  ricochet: ['destruction'],
  boardGrowth: ['field_size'],
  fire: ['burn'],
  sympatheticFlames: ['burn'],
  healing: ['vitality'],
  hintGain: ['hints'],
  coinGain: ['coins'],
  timeGain: ['time'],
  echo: ['echoes'],
  chainReaction: ['echoes'],
  connector: ['links'],
  webWeaver: ['links'],
  neuralNetwork: ['links'],
  revengeLinker: ['links', 'destruction', 'hazards', 'vitality'],
  echoChamber: ['links', 'time'],
};

const BRIDGE_TRIGGER_MAP: Record<string, Tags> = {
  onExplosion: ['destruction'],
  onDestruction: ['destruction'],
  onEcho: ['echoes'],
  onTimeGain: ['time'],
  onCoinGain: ['coins'],
  onHealthLoss: ['vitality'],
};

const BRIDGE_EFFECT_MAP: Record<string, Tags> = {
  heal: ['vitality'],
  fireCard: ['burn'],
  explosion: ['destruction'],
  triggerLaser: ['destruction'],
  gainHint: ['hints'],
  gainCoin: ['coins'],
  triggerEcho: ['echoes'],
};

const addRefillBias = (out: Set<SynergyAttrId>, bias?: RefillBiasSpec) => {
  if (!bias) return;
  if (bias.forceColor) out.add(colorNode(bias.forceColor));
  if (bias.forceShape) out.add(shapeNode(bias.forceShape));
  if (bias.forceNumber !== undefined) out.add('number_same');
  if (bias.balanced123) out.add('number_diff');
  if (bias.triColorHolo) add(out, 'prism', 'holo', 'color_orange', 'color_blue', 'color_purple');
  if (bias.makeHolo) out.add('holo');
  for (const c of bias.banishColors ?? []) out.add(colorNode(c));
  for (const s of bias.banishShapes ?? []) out.add(shapeNode(s));
  if (bias.forbid123 || bias.forbidSameNumber) add(out, 'number_diff', 'number_same');
};

const addTraitPredicate = (out: Set<SynergyAttrId>, p: TraitPredicate) => {
  if ('color' in p) out.add(colorNode(p.color));
  else if ('noColor' in p) out.add(colorNode(p.noColor));
  else if ('shape' in p) out.add(shapeNode(p.shape));
  else if ('noShape' in p) out.add(shapeNode(p.noShape));
  else if ('number' in p) out.add(p.number === 'same' ? 'number_same' : 'number_diff');
  else if ('allDiffShape' in p || 'sameColor' in p || 'fourFeatureRainbow' in p) out.add('prism');
};

const addTrigger = (out: Set<SynergyAttrId>, t: Trigger) => {
  addMapped(out, TRIGGER_MAP, t.on);
  if (t.on === 'weapon') addMapped(out, WEAPON_TRIGGER_MAP, t.kind);
  else if (t.on === 'trick') addMapped(out, TRICK_KIND_MAP, t.kind);
  else if (t.on === 'stickyBroken') {
    out.add('sticky');
    if (t.bountyOnly) out.add('marks');
  }
};

const addCondition = (out: Set<SynergyAttrId>, c: Condition) => {
  addMapped(out, CONDITION_MAP, c.kind);
  switch (c.kind) {
    case 'chance':
      addMapped(out, EVO_COUNTER_KEY_MAP, c.bonusPerStack?.counter);
      break;
    case 'holdingZero':
    case 'holdingAtLeast':
      out.add(c.resource === 'hints' ? 'hints' : 'coins');
      break;
    case 'cardInSet':
      addMapped(out, CARD_IN_SET_TAG_MAP, c.tag);
      break;
    case 'traitOnBoardAtLeast':
      if (c.color) out.add(colorNode(c.color));
      if (c.shape) out.add(shapeNode(c.shape));
      break;
    case 'traitMatch':
      addTraitPredicate(out, c.match);
      break;
    case 'focalCardTagged':
      out.add(
        c.tag === 'holo' ? 'holo' : c.tag === 'marked' ? 'marks' : c.tag === 'sticky' ? 'sticky' : c.tag === 'hazard' ? 'hazards' : 'board_power'
      );
      break;
    case 'synergyAtLeast':
      out.add(c.attr);
      break;
  }
};

const addEffect = (out: Set<SynergyAttrId>, e: Effect) => {
  addMapped(out, EFFECT_BASE_MAP, e.do);
  if ('thenEffects' in e && e.thenEffects) {
    for (const sub of e.thenEffects) addEffect(out, sub);
  }
  switch (e.do) {
    case 'damage':
      if (e.per) addMapped(out, SCALE_MAP, e.per);
      addMapped(out, EVO_COUNTER_KEY_MAP, e.evoCounterKey);
      break;
    case 'convert':
      out.add(e.to === 'power' ? 'board_power' : e.to === 'gold' ? 'coins' : 'holo');
      break;
    case 'purgeMarks':
      if (e.claimWanted) out.add('coins');
      break;
    case 'coins':
      if (e.per) addMapped(out, SCALE_MAP, e.per);
      break;
    case 'drainSlotPower':
      if (e.coinMult) out.add('coins');
      break;
    case 'empowerSlots':
    case 'scaleSlotPower':
      if (e.target === 'tar_row') out.add('sticky');
      if (e.target === 'linked' || e.target === 'single_linked') out.add('links');
      break;
    case 'makeSticky':
      if (e.bounty || e.asPinata || e.alsoMark) out.add('marks');
      if (e.holoOnCrack) out.add('holo');
      if (e.target === 'hinted') out.add('hints');
      if (e.target === 'wilds') out.add('prism');
      if (e.target === 'chained_partner') out.add('links');
      break;
    case 'stripSticky':
      if (e.igniteRow) add(out, 'burn', 'destruction');
      if (e.target === 'linked') out.add('links');
      if (e.target === 'tar_row') out.add('hazards');
      if (e.target === 'burned') out.add('burn');
      break;
    case 'snapAllLinks':
    case 'releaseBankedEchoes':
      if (e.wipeAtCount) out.add('board_wipe');
      break;
    case 'drainHolo':
      if (e.slotBonusEach) out.add('board_power');
      if (e.firePerpLaser) out.add('destruction');
      break;
    case 'forfeitHints':
      if (e.echoPerSpent) out.add('echoes');
      break;
    case 'cutMaxHearts':
      if (e.healToFull) out.add('vitality');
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
      if (e.makeWild || e.target === 'decoy_pairs') out.add('prism');
      if (e.makeMarked || e.target === 'new_magnet') out.add('marks');
      if (e.echoPerDischarged) out.add('echoes');
      if (e.bonusSeconds) out.add('time');
      if (e.target === 'flipped_fog') out.add('hazards');
      break;
    case 'addFightScaling':
      addMapped(out, FIGHT_SCALING_MAP, e.stat);
      break;
    case 'addFightMult':
      if (e.per) addMapped(out, SCALE_MAP, e.per);
      if (e.synergy) out.add(e.synergy);
      addMapped(out, EVO_COUNTER_KEY_MAP, e.evoCounterKey);
      break;
    case 'multiplyCardPower':
      if (e.target === 'holo' || e.target === 'sticky') out.add(e.target);
      else if (e.target === 'marked') out.add('marks');
      break;
    case 'spendEvoCounter':
      if (e.perSpent?.slotPowerEach) out.add('board_power');
      if (e.perSpent?.coinsEach) out.add('coins');
      if (e.perSpent?.holoEach) out.add('holo');
      if (e.perSpent?.shieldEvery) out.add('shields');
      if (e.perSpent?.healEvery) out.add('vitality');
      break;
    case 'resetSnowball':
    case 'shatterRusted':
    case 'detonateFuses':
      if (e.triggerWipe) out.add('board_wipe');
      break;
    case 'shatterGlass':
      if (e.blastArea) out.add('destruction');
      break;
    case 'shatterColor':
      if (e.wipeThreshold) out.add('board_wipe');
      break;
    case 'defuseFuses':
      if (e.healIfAny) out.add('vitality');
      if (e.hintIfAny) out.add('hints');
      break;
    case 'duplicateCards':
      if (e.makeSticky) out.add('sticky');
      if (e.bounty) out.add('marks');
      break;
    case 'passHotPotato':
      if (e.empowerSlot) out.add('board_power');
      break;
    case 'cleanseOneHazard':
      if (e.empowerLinkedSlot) add(out, 'links', 'board_power');
      if (e.fallbackLinks) out.add('links');
      break;
    case 'linkMatchedSlots':
      if (e.oldToNewMagnet) out.add('marks');
      break;
    case 'sacrificeDecoy':
      if (e.blastRowDamage) out.add('destruction');
      break;
    case 'bankSoul':
      if (e.maxHeartOnce) out.add('max_hearts');
      break;
    case 'addEvoCounter':
      if (e.key === 'supernova123') out.add('number_diff');
      if (e.key === 'feedbackEchoes' || e.key === 'bankedEchoes') out.add('echoes');
      if (e.key === 'bankedSouls') out.add('vitality');
      break;
    case 'autoSet':
      if (e.priority === 'same_number') out.add('number_same');
      if (e.priority === 'hazards_marks_holo') add(out, 'hazards', 'marks', 'holo');
      break;
    case 'emptyHeart':
      if (e.fill) out.add('vitality');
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
  for (const cd of m.conditionalDamage ?? []) for (const c of cd.when) addCondition(out, c);
  for (const cm of m.conditionalMultiplier ?? []) for (const c of cm.when) addCondition(out, c);
  for (const sds of m.setDamagePerScale ?? []) {
    addMapped(out, SCALE_MAP, sds.scale);
    for (const c of sds.when ?? []) addCondition(out, c);
  }
  for (const sms of m.setMultPerScale ?? []) {
    addMapped(out, SCALE_MAP, sms.scale);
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
  for (const [key, tags] of MODIFIER_FLAG_MAP) {
    if (m[key]) for (const t of tags) out.add(t);
  }
  if (m.dullLasers) {
    out.add('destruction');
    if (m.dullLasers.markCards) out.add('marks');
    if (m.dullLasers.cardPowerBonus) out.add('board_power');
  }
  if (m.blastShieldSpec) {
    out.add('destruction');
    const p = m.blastShieldSpec.protect;
    if (p === 'rusting') add(out, 'coins', 'hazards');
    else if (p === 'marked_and_holo') add(out, 'marks', 'holo');
    else if (p === 'holos') out.add('holo');
    else if (p === 'linked') out.add('links');
    if (m.blastShieldSpec.slotBonus) out.add('board_power');
    if (m.blastShieldSpec.secondsOncePerSet) out.add('time');
  }
  if (m.interceptBoardWipe) {
    out.add('board_wipe');
    const mode = m.interceptBoardWipe.mode;
    if (mode === 'ricochet_storm') add(out, 'destruction', 'board_power');
    else if (mode === 'anchor_links') add(out, 'links', 'board_power');
    else if (mode === 'wild_anchor') out.add('prism');
    else if (mode === 'time_anchor') out.add('time');
  }
  addRefillBias(out, m.refillBias);
  if (m.echoRefillBias) {
    out.add('echoes');
    addRefillBias(out, m.echoRefillBias);
  }
  if (m.echoPriority) {
    out.add('echoes');
    if (m.echoPriority === 'same_number') out.add('number_same');
    if (m.echoPriority === 'hazards_marks_holo') add(out, 'hazards', 'marks', 'holo');
  }
  if (m.cancelEchoIgnitions) {
    add(out, 'echoes', 'burn');
    if (m.cancelEchoIgnitions.healAmount) out.add('vitality');
  }
  if (m.matchLockedCursesWithHeart) {
    add(out, 'hazards', 'marks', 'vitality');
    if (m.matchLockedCursesWithHeart.shieldOnce) out.add('shields');
  }
  if (m.linkedRefillSameNumber) {
    add(out, 'links', 'number_same');
    if (m.linkedRefillSameNumber.slotBonus) out.add('board_power');
  }
};

const addEvoCondition = (out: Set<SynergyAttrId>, cond: EvolutionCondition) => {
  switch (cond.kind) {
    case 'color_set':
      out.add(cond.color !== 'any_same' ? colorNode(cond.color) : 'prism');
      break;
    case 'shape_set':
      out.add(cond.shape === 'all_diff' || cond.shape === 'any_same' ? 'prism' : shapeNode(cond.shape));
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
      if (cond.procKind !== 'own') addMapped(out, WEAPON_TRIGGER_MAP, cond.procKind);
      break;
    case 'trick_payout':
      if (cond.trick !== 'any') addMapped(out, TRICK_KIND_MAP, cond.trick);
      break;
    case 'resource_action':
      addMapped(out, RESOURCE_ACTION_MAP, cond.action);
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
      add(out, 'time', 'streaks');
      break;
    case 'board_geometry':
      if (cond.geometry === 'same_row') out.add('streaks');
      else if (cond.geometry === 'reused_slot') out.add('board_power');
      else if (cond.geometry === 'linked_slot') out.add('links');
      break;
    case 'board_state':
      if (cond.check === 'board_at_least' || cond.check === 'board_at_most') out.add('field_size');
      else if (cond.check === 'hearts_full' || cond.check === 'hearts_low') out.add('vitality');
      else if (cond.check === 'has_shield') out.add('shields');
      break;
    case 'special_cards_matched':
      if (cond.cardTag === 'boosted') add(out, 'board_power', 'coins');
      else if (cond.cardTag === 'holo') out.add('holo');
      else if (cond.cardTag === 'marked') out.add('marks');
      else if (cond.cardTag === 'wild') out.add('prism');
      else if (cond.cardTag === 'chained') add(out, 'sticky', 'links');
      break;
    case 'understudy_mirror':
      out.add('echoes');
      break;
    case 'sets_or_proc':
      addMapped(out, WEAPON_TRIGGER_MAP, cond.procKind);
      break;
  }
};

const IMPERATIVE_WEAPON_MECHANICS: Readonly<Record<string, Tags>> = {
  'blast-powder': ['shape_circle'],
  'flint-spark': ['color_orange'],
  'glass-sword': ['parries', 'prism'],
  understudy: ['echoes'],
  'encore-mask': ['time'],
  'rally-horn': ['shape_bolt'],
};

/** Infer every SynergyAttrId mechanically backed by a base Armory weapon (Lv 1..Lv 5 + growth). */
export const inferBaseWeaponMechanicalNodes = (weaponId: string): Set<SynergyAttrId> => {
  const out = new Set<SynergyAttrId>(IMPERATIVE_WEAPON_MECHANICS[weaponId] ?? []);
  const base = armoryBaseWeapon(weaponId) as AdventureWeapon | undefined;
  if (!base) return out;

  for (const w of [base, buildWeapon(base, { level: MAX_WEAPON_LEVEL, tuning: {} }) as AdventureWeapon]) {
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
    if (eff.boardGrowthChance || eff.fieldSize) out.add('field_size');
    if (eff.startingConnections || eff.connectionChance || eff.echoTimeBonusPerLink) out.add('links');

    addMapped(out, SPECIAL_EFFECT_MAP, w.specialEffect);
    addMapped(out, BRIDGE_TRIGGER_MAP, w.bridgeEffect?.trigger);
    addMapped(out, BRIDGE_EFFECT_MAP, w.bridgeEffect?.effect);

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
): { own: Set<SynergyAttrId>; withParent: Set<SynergyAttrId> } => {
  const own = new Set<SynergyAttrId>();
  addEvoCondition(own, evo.condition);
  for (const e of evo.openingEffects ?? []) addEffect(own, e);
  for (const e of evo.onAscend ?? []) addEffect(own, e);
  for (const r of evo.source.rules ?? []) addRule(own, r);
  addModifiers(own, evo.source.modifiers);
  return { own, withParent: new Set<SynergyAttrId>([...own, ...inferBaseWeaponMechanicalNodes(evo.weaponId)]) };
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

const makeRolesLookup = (
  enables: readonly SynergyAttrId[],
  payoffs: readonly SynergyAttrId[],
  anti: readonly SynergyAttrId[]
) => (node: SynergyAttrId): SynergyEdgeRole[] => {
  const roles: SynergyEdgeRole[] = [];
  if (enables.includes(node)) roles.push('enabler');
  if (payoffs.includes(node)) roles.push('payoff');
  if (anti.includes(node)) roles.push('anti');
  return roles;
};

export const auditSynergyGraph = (): SynergyGraphAuditResult => {
  const scoreBuilders = new Map<
    SynergyAttrId,
    { bridges: number; weapons: Set<string>; enablers: number; payoffs: number; anti: number; connected: Set<SynergyAttrId> }
  >();
  const itemsByNode = {} as Record<SynergyAttrId, GraphBridgeItem[]>;

  for (const id of SYNERGY_ATTR_IDS) {
    scoreBuilders.set(id, { bridges: 0, weapons: new Set(), enablers: 0, payoffs: 0, anti: 0, connected: new Set() });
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
      if (item.kind === 'evolution' && paSet.has(tag) && anSet.has(tag)) {
        honestyIssues.push({
          kind: item.kind,
          id: item.id,
          weaponId: item.weaponId,
          tag,
          reason: `Contradictory metadata: '${tag}' is listed in both payoffs and anti`,
        });
      }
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
        for (const other of touched) if (other !== tag) s.connected.add(other);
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
    registerItem(
      {
        kind: 'weapon',
        id: weaponId,
        weaponId,
        name: base?.name ?? weaponId,
        tagline: base?.description,
        enables: p.enables,
        payoffs: p.payoffs,
        anti: p.anti,
        rolesForNode: makeRolesLookup(p.enables, p.payoffs, p.anti),
      },
      inferBaseWeaponMechanicalNodes(weaponId)
    );
  }

  let workhorseCount = 0;
  for (const evo of WEAPON_EVOLUTIONS) {
    if (evo.isWorkhorse) workhorseCount += 1;
    const enables = evo.enables ?? [];
    const payoffs = evo.payoffs ?? [];
    const anti = evo.anti ?? [];
    registerItem(
      {
        kind: 'evolution',
        id: evo.id,
        weaponId: evo.weaponId,
        name: evo.name,
        tagline: evo.tagline,
        slotIndex: evo.slotIndex,
        enables,
        payoffs,
        anti,
        rolesForNode: makeRolesLookup(enables, payoffs, anti),
      },
      inferEvolutionMechanicalNodes(evo).withParent
    );
  }

  const scorecards = {} as Record<SynergyAttrId, NodeScorecard>;
  let passingNodes = 0;
  const L = SYNERGY_LINT_LIMITS;
  for (const id of SYNERGY_ATTR_IDS) {
    const s = scoreBuilders.get(id)!;
    const failReasons: string[] = [];
    if (s.bridges < L.minBridges) failReasons.push(`bridges ${s.bridges}<${L.minBridges}`);
    if (s.weapons.size < L.minDistinctWeapons) failReasons.push(`weapons ${s.weapons.size}<${L.minDistinctWeapons}`);
    if (s.enablers < L.minEnablers) failReasons.push(`enablers ${s.enablers}<${L.minEnablers}`);
    if (s.payoffs < L.minPayoffs) failReasons.push(`payoffs ${s.payoffs}<${L.minPayoffs}`);
    if (s.anti < L.minAnti) failReasons.push(`anti ${s.anti}<${L.minAnti}`);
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

  return {
    scorecards,
    passingNodes,
    totalNodes: SYNERGY_ATTR_IDS.length,
    totalWeapons: ALL_ARMORY_WEAPON_IDS.length,
    totalEvolutions: WEAPON_EVOLUTIONS.length,
    workhorseCount,
    edges: [...edgeMap.values()].sort((x, y) => y.weight - x.weight || x.a.localeCompare(y.a)),
    itemsByNode,
    honestyIssues,
  };
};
