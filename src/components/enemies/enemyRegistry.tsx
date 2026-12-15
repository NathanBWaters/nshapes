import React from 'react';
import { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { CreatureScaleTier, RigLayer, RigLayerStack } from '@/components/creatures/RigLayers';
import {
  BlinkStage,
  CreatureJointPivots,
  CreaturePartStyles,
  DEFAULT_CREATURE_PIVOTS,
  GazeOffset,
} from '@/components/creatures/types';
import { COLORS } from '@/utils/colors';
import { getAlienRosterEntry } from '@/utils/alienRoster';
import {
  EnemyExpression,
  EnemyHealthState,
  EnemyMotionClass,
  EnemyPersonalityProfile,
  EnemySpeciesClass,
  EnemyTier,
  TIER_AURA_COLORS,
  buildEnemyPersonality,
} from '@/utils/enemyAnimations';
import type { MassClass } from '@/utils/motion';
import { EnemyEyes } from './EnemyEyes';

export interface EnemyRigProps<V extends string = never> extends CreaturePartStyles {
  variant?: V;
  expression: EnemyExpression;
  healthState: EnemyHealthState;
  blinkStage?: BlinkStage;
  gazeOffset?: GazeOffset;
  facing?: 'front' | 'left';
  scaleTier?: CreatureScaleTier;
  silhouette?: boolean;
}

const WINGED_PIVOTS: CreatureJointPivots = {
  head: { x: 50, y: 40 }, leftEar: { x: 24, y: 54 }, rightEar: { x: 76, y: 54 },
  tail: { x: 50, y: 78 }, paws: { x: 50, y: 80 },
};
const PINCER_PIVOTS: CreatureJointPivots = {
  head: { x: 50, y: 56 }, leftEar: { x: 24, y: 58 }, rightEar: { x: 76, y: 58 },
  tail: { x: 56, y: 38 }, paws: { x: 50, y: 82 },
};
const BOSS_34_PIVOTS: CreatureJointPivots = {
  head: { x: 42, y: 38 }, leftEar: { x: 32, y: 48 }, rightEar: { x: 64, y: 48 },
  tail: { x: 72, y: 74 }, paws: { x: 44, y: 80 },
};

interface EnemyTraits {
  pivots?: CreatureJointPivots;
  motionClass?: EnemyMotionClass;
  speciesClass?: EnemySpeciesClass;
  isBoss?: boolean;
  defaultTier?: EnemyTier;
  naturallySleepy?: boolean;
}

const STD: EnemyTraits = {};
const FAST: EnemyTraits = { motionClass: 'fast' };
const HEAVY: EnemyTraits = { motionClass: 'heavy' };
const SLEEPY: EnemyTraits = { naturallySleepy: true };
const WINGED: EnemyTraits = { pivots: WINGED_PIVOTS, speciesClass: 'winged' };
const WINGED_FAST: EnemyTraits = { ...WINGED, ...FAST };
const PINCER: EnemyTraits = { pivots: PINCER_PIVOTS, speciesClass: 'pincer' };
const boss = (defaultTier: EnemyTier, extra: EnemyTraits = {}): EnemyTraits => ({
  ...HEAVY, speciesClass: 'boss', isBoss: true, defaultTier, pivots: BOSS_34_PIVOTS, ...extra,
});
const BOSS3 = boss(3);
const BOSS4 = boss(4);

const ENEMY_TRAIT_GROUPS: readonly [EnemyTraits, readonly string[]][] = [
  [FAST, ['Junk Rat', 'Sneaky Mouse', 'Whisker Trickster', 'Greedy Squirrel', 'Nutkin', 'Punishing Ermine', 'Chihuahua', 'Swarming Ants', 'Scout Ant', 'Soldier Ant', 'Queen Ant']],
  [SLEEPY, ['Dozy Bunny', 'Lazy Sloth', 'Lazy Tapir']],
  [HEAVY, ['Charging Boar', 'Bully Boar', 'Armored Tusks', 'Polar Guardian', 'Raging Bear', 'One-Eyed Terror']],
  [WINGED, ['Thieving Raven', 'Magpie', 'Night Owl', 'Circling Vulture', 'Diving Hawk', 'Hunting Eagle', 'Wicked Imp']],
  [WINGED_FAST, ['Wild Goose', 'Shadow Bat', 'Prism Moth', 'Swift Bee', 'Bumble Bomber']],
  [PINCER, ['Stinging Scorpion', 'Wet Crab']],
  [BOSS3, ['Dusty Mammoth', 'Mammoth', 'Iron Shell', 'Stone Sentinel']],
  [BOSS4, ["Kraken's Grasp", 'The Reaper', 'World Eater', 'All the Brains', 'Chrono-Architect Zero']],
  [{ speciesClass: 'boss', isBoss: true, defaultTier: 3, pivots: BOSS_34_PIVOTS }, ['Hyena Boss']],
  [boss(4, { speciesClass: 'winged' }), ['Ancient Dragon']],
  [boss(4, { speciesClass: 'hydra' }), ['The Hydra']],
  [STD, [
    'Snow Hare', 'Rabbit', 'Spiny Hedgehog', 'Prickle', 'Merciless Porcupine', 'Old Quillback',
    'Burrowing Mole', 'Golden Mole', 'Hoarding Beaver', 'Busy Beaver', 'Masked Bandit',
    'Stalking Wolf', 'Prowling Direwolf', 'Cackling Hyena', 'Pickpocket Hyena', 'Haggling Hyena',
    'Fierce Wolverine', 'Ravenous Tapir', 'Feral Fangs', 'Savage Claws',
    'Foggy Frog', 'Cinder Toad', 'Thicket Spider', 'Bramble Frog', 'Clover Frog', 'Sunny Gecko',
    'Ticking Viper', 'Venomous Cobra', 'Snake', 'Shifting Chameleon', 'Trap Weaver',
    'Lurking Shark', 'Jellyfish', 'Abyssal Octopus', 'Nightmare Squid', 'Goblin Saboteur', 'Creeping Shadow',
    'Sparring Foe', 'Training Dummy', 'Dummy',
  ]],
];

const ENEMY_TRAITS: Record<string, EnemyTraits> = {};
for (const [traits, names] of ENEMY_TRAIT_GROUPS) {
  for (const name of names) ENEMY_TRAITS[name] = traits;
}

export const ALL_CUSTOM_ENEMY_RIG_NAMES: readonly string[] = Object.keys(ENEMY_TRAITS);

export function hasEnemyCreature(enemyName: string): boolean {
  if (Object.prototype.hasOwnProperty.call(ENEMY_TRAITS, enemyName)) return true;
  const legacyKey = getAlienRosterEntry(enemyName)?.legacyKey;
  return Boolean(legacyKey && Object.prototype.hasOwnProperty.call(ENEMY_TRAITS, legacyKey));
}

function getEnemyTraits(enemyName: string): EnemyTraits {
  if (Object.prototype.hasOwnProperty.call(ENEMY_TRAITS, enemyName)) return ENEMY_TRAITS[enemyName];
  const legacyKey = getAlienRosterEntry(enemyName)?.legacyKey;
  if (legacyKey && Object.prototype.hasOwnProperty.call(ENEMY_TRAITS, legacyKey)) return ENEMY_TRAITS[legacyKey];
  return STD;
}

export function getEnemyRigPivots(enemyName: string): CreatureJointPivots {
  return getEnemyTraits(enemyName).pivots ?? DEFAULT_CREATURE_PIVOTS;
}

export function isNaturallySleepyEnemy(enemyName?: string | null): boolean {
  return !!enemyName && getEnemyTraits(enemyName).naturallySleepy === true;
}

export function getEnemyDefaultTier(enemyName?: string | null): EnemyTier {
  return enemyName ? (getEnemyTraits(enemyName).defaultTier ?? 1) : 1;
}

export function isBossEnemy(enemyName?: string | null): boolean {
  return !!enemyName && getEnemyTraits(enemyName).isBoss === true;
}

export function getEnemySpeciesClass(enemyName?: string | null): EnemySpeciesClass {
  if (!enemyName) return 'standard';
  const entry = getEnemyTraits(enemyName);
  return entry.speciesClass ?? (entry.isBoss ? 'boss' : 'standard');
}

export function getEnemyMassClass(enemyName?: string | null, scaleTier?: CreatureScaleTier): MassClass {
  const entry = enemyName ? getEnemyTraits(enemyName) : STD;
  if (scaleTier === 'boss' || entry.isBoss) return 'boss';
  if (entry.motionClass === 'heavy') return 'heavy';
  return entry.motionClass === 'fast' ? 'nimble' : 'standard';
}

export function getEnemyPersonality(enemyName?: string | null, tier?: number): EnemyPersonalityProfile {
  const name = enemyName || 'Sparring Foe';
  const { motionClass, naturallySleepy, speciesClass, isBoss, defaultTier } = getEnemyTraits(name);
  const resolved = tier ?? defaultTier ?? 1;
  const safeTier = (resolved >= 1 && resolved <= 4 ? resolved : 1) as EnemyTier;
  return buildEnemyPersonality({ name, tier: safeTier, motionClass, speciesClass, isBoss, naturallySleepy });
}

/** Minimal neutral papercraft standee fallback shell when an alien WebP pack is unavailable. */
export const EnemyCreatureRig: React.FC<EnemyRigProps & { enemyName: string }> = ({
  enemyName,
  expression,
  blinkStage,
  gazeOffset,
  scaleTier,
  silhouette = false,
  bodyStyle,
  headStyle,
}) => {
  const traits = getEnemyTraits(enemyName);
  const tier = traits.defaultTier ?? (scaleTier === 'boss' ? 4 : scaleTier === 'elite' ? 2 : 1);
  const isBoss = scaleTier === 'boss' || traits.isBoss === true;
  const accent = TIER_AURA_COLORS[tier];
  const ink = COLORS.slateCharcoal;
  const gradId = `enemy-shell-${tier}`;
  const sw = isBoss ? 3.2 : 2.8;

  return (
    <RigLayerStack>
      <RigLayer part="body" style={bodyStyle} skipAutoLighting>
        {!silhouette && (
          <Defs>
            <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#E6F4EC" />
              <Stop offset="100%" stopColor="#94C8B4" />
            </LinearGradient>
          </Defs>
        )}
        <G>
          <Rect x={isBoss ? 22 : 26} y={isBoss ? 50 : 54} width={isBoss ? 56 : 48} height={isBoss ? 34 : 30} rx={14} fill={silhouette ? '#121212' : `url(#${gradId})`} stroke={ink} strokeWidth={sw} />
          {!silhouette && <Path d={isBoss ? 'M 34 68 H 66' : 'M 38 70 H 62'} stroke={accent} strokeWidth={3.5} strokeLinecap="round" fill="none" />}
        </G>
      </RigLayer>
      <RigLayer part="head" style={headStyle} skipAutoLighting>
        <G>
          <Path d="M 50 22 L 50 12" stroke={ink} strokeWidth={3} strokeLinecap="round" fill="none" />
          <Circle cx={50} cy={11} r={isBoss ? 5.2 : 4} fill={silhouette ? '#121212' : accent} stroke={ink} strokeWidth={2.4} />
          <Ellipse cx={50} cy={40} rx={isBoss ? 27 : 23} ry={isBoss ? 21 : 18} fill={silhouette ? '#121212' : '#CFEAD9'} stroke={ink} strokeWidth={sw} />
          <EnemyEyes expression={expression} blinkStage={blinkStage} gazeOffset={gazeOffset} y={40} leftX={40} rightX={60} radius={4.4} irisColor={accent} />
        </G>
      </RigLayer>
    </RigLayerStack>
  );
};
