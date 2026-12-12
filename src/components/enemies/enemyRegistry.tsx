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

/**
 * Props for the minimal enemy placeholder shell rendered by `EnemyAvatar`
 * while new papercraft alien standee assets/renderers drop in.
 */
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
  head: { x: 50, y: 40 },
  leftEar: { x: 24, y: 54 },
  rightEar: { x: 76, y: 54 },
  tail: { x: 50, y: 78 },
  paws: { x: 50, y: 80 },
};

const PINCER_PIVOTS: CreatureJointPivots = {
  head: { x: 50, y: 56 },
  leftEar: { x: 24, y: 58 },
  rightEar: { x: 76, y: 58 },
  tail: { x: 56, y: 38 },
  paws: { x: 50, y: 82 },
};

const BOSS_34_PIVOTS: CreatureJointPivots = {
  head: { x: 42, y: 38 },
  leftEar: { x: 32, y: 48 },
  rightEar: { x: 64, y: 48 },
  tail: { x: 72, y: 74 },
  paws: { x: 44, y: 80 },
};

interface EnemyTraits {
  /** Joint pivots when the anatomy differs from the default silhouette */
  pivots?: CreatureJointPivots;
  /** Nimble critter or lumbering heavyweight; omit for an average build */
  motionClass?: EnemyMotionClass;
  /** Species-class acting behavior (`winged`, `hydra`, `pincer`, `boss`) */
  speciesClass?: EnemySpeciesClass;
  /** Intrinsic boss flag so boss kinematics & scale apply even when invoked by name */
  isBoss?: boolean;
  /** Canonical tier when caller only passes an enemy name string */
  defaultTier?: EnemyTier;
  /** Snoozes when left idle at full health */
  naturallySleepy?: boolean;
}

const FAST: EnemyTraits = { motionClass: 'fast' };
const HEAVY: EnemyTraits = { motionClass: 'heavy' };
const WINGED: EnemyTraits = { pivots: WINGED_PIVOTS, speciesClass: 'winged' };
const PINCER: EnemyTraits = { pivots: PINCER_PIVOTS, speciesClass: 'pincer' };

/**
 * Enemy motion & tier metadata table covering every Tier 1–4 enemy, Adventure foe,
 * legacy name, and sparring dummy. Legacy animal vector rigs have been removed so
 * papercraft alien standees can replace the visual layer cleanly.
 */
const ENEMY_TRAITS: Record<string, EnemyTraits> = {
  'Junk Rat': FAST,
  'Sneaky Mouse': FAST,
  'Whisker Trickster': FAST,
  'Greedy Squirrel': FAST,
  'Nutkin': FAST,
  'Dozy Bunny': { naturallySleepy: true },
  'Snow Hare': {},
  'Rabbit': {},
  'Spiny Hedgehog': {},
  'Prickle': {},
  'Merciless Porcupine': {},
  'Old Quillback': {},
  'Burrowing Mole': {},
  'Golden Mole': {},
  'Hoarding Beaver': {},
  'Busy Beaver': {},
  'Punishing Ermine': FAST,
  'Masked Bandit': {},
  'Lazy Sloth': { naturallySleepy: true },
  'Chihuahua': FAST,

  'Stalking Wolf': {},
  'Prowling Direwolf': {},
  'Cackling Hyena': {},
  'Pickpocket Hyena': {},
  'Haggling Hyena': {},
  'Hyena Boss': {
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 3,
    pivots: BOSS_34_PIVOTS,
  },
  'Charging Boar': HEAVY,
  'Bully Boar': HEAVY,
  'Armored Tusks': HEAVY,
  'Polar Guardian': HEAVY,
  'Raging Bear': HEAVY,
  'Fierce Wolverine': {},
  'Ravenous Tapir': {},
  'Lazy Tapir': { naturallySleepy: true },
  'Dusty Mammoth': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 3,
    pivots: BOSS_34_PIVOTS,
  },
  'Mammoth': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 3,
    pivots: BOSS_34_PIVOTS,
  },
  'Feral Fangs': {},
  'Savage Claws': {},

  'Thieving Raven': WINGED,
  'Magpie': WINGED,
  'Night Owl': WINGED,
  'Wild Goose': { ...WINGED, ...FAST },
  'Circling Vulture': WINGED,
  'Diving Hawk': WINGED,
  'Hunting Eagle': WINGED,
  'Shadow Bat': { ...WINGED, ...FAST },
  'Prism Moth': { ...WINGED, ...FAST },
  'Swift Bee': { ...WINGED, ...FAST },

  'Foggy Frog': {},
  'Cinder Toad': {},
  'Bumble Bomber': { ...WINGED, ...FAST },
  'Thicket Spider': {},
  'Bramble Frog': {},
  'Clover Frog': {},
  'Sunny Gecko': {},
  'Iron Shell': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 3,
    pivots: BOSS_34_PIVOTS,
  },
  'Ticking Viper': {},
  'Venomous Cobra': {},
  'Snake': {},
  'Shifting Chameleon': {},
  'Stinging Scorpion': PINCER,
  'Trap Weaver': {},
  'Swarming Ants': FAST,
  'Scout Ant': FAST,
  'Soldier Ant': FAST,
  'Queen Ant': FAST,

  'Wet Crab': PINCER,
  'Lurking Shark': {},
  'Jellyfish': {},
  'Abyssal Octopus': {},
  'Nightmare Squid': {},
  'Goblin Saboteur': {},
  'Wicked Imp': WINGED,
  'Creeping Shadow': {},
  'One-Eyed Terror': HEAVY,
  'Stone Sentinel': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 3,
    pivots: BOSS_34_PIVOTS,
  },
  'Ancient Dragon': {
    ...HEAVY,
    speciesClass: 'winged',
    isBoss: true,
    defaultTier: 4,
    pivots: BOSS_34_PIVOTS,
  },
  'The Hydra': {
    ...HEAVY,
    speciesClass: 'hydra',
    isBoss: true,
    defaultTier: 4,
    pivots: BOSS_34_PIVOTS,
  },
  "Kraken's Grasp": {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 4,
    pivots: BOSS_34_PIVOTS,
  },
  'The Reaper': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 4,
    pivots: BOSS_34_PIVOTS,
  },
  'World Eater': {
    ...HEAVY,
    speciesClass: 'boss',
    isBoss: true,
    defaultTier: 4,
    pivots: BOSS_34_PIVOTS,
  },
  'Sparring Foe': {},
  'Training Dummy': {},
  'Dummy': {},
};

const DEFAULT_TRAITS: EnemyTraits = {};

export const ALL_CUSTOM_ENEMY_RIG_NAMES: readonly string[] = Object.keys(ENEMY_TRAITS);

export function hasEnemyCreature(enemyName: string): boolean {
  return Object.prototype.hasOwnProperty.call(ENEMY_TRAITS, enemyName);
}

function getEnemyTraits(enemyName: string): EnemyTraits {
  return hasEnemyCreature(enemyName) ? ENEMY_TRAITS[enemyName] : DEFAULT_TRAITS;
}

export function getEnemyRigPivots(enemyName: string): CreatureJointPivots {
  return getEnemyTraits(enemyName).pivots ?? DEFAULT_CREATURE_PIVOTS;
}

/** Whether this enemy snoozes when left idle at full health. */
export function isNaturallySleepyEnemy(enemyName?: string | null): boolean {
  return !!enemyName && getEnemyTraits(enemyName).naturallySleepy === true;
}

/** Canonical tier for an enemy when caller only supplies a string name. */
export function getEnemyDefaultTier(enemyName?: string | null): EnemyTier {
  if (!enemyName) return 1;
  return getEnemyTraits(enemyName).defaultTier ?? 1;
}

/** Whether this enemy is an iconic Chapter Boss or Tier-4 Boss. */
export function isBossEnemy(enemyName?: string | null): boolean {
  return !!enemyName && getEnemyTraits(enemyName).isBoss === true;
}

/** Species-class acting archetype (`winged`, `hydra`, `pincer`, `boss`, or `standard`). */
export function getEnemySpeciesClass(enemyName?: string | null): EnemySpeciesClass {
  if (!enemyName) return 'standard';
  const entry = getEnemyTraits(enemyName);
  return entry.speciesClass ?? (entry.isBoss ? 'boss' : 'standard');
}

/** Resolves `MASS_CLASS` physical inertia weight from enemy build and scale tier. */
export function getEnemyMassClass(
  enemyName?: string | null,
  scaleTier?: CreatureScaleTier
): MassClass {
  const entry = enemyName ? getEnemyTraits(enemyName) : DEFAULT_TRAITS;
  if (scaleTier === 'boss' || entry.isBoss) return 'boss';
  if (entry.motionClass === 'heavy') return 'heavy';
  if (entry.motionClass === 'fast') return 'nimble';
  return 'standard';
}

/**
 * Deterministic personality & motion physics for every enemy in NShapes.
 * The aura colour follows the tier the caller supplies (or canonical default tier when omitted).
 */
export function getEnemyPersonality(enemyName?: string | null, tier?: number): EnemyPersonalityProfile {
  const name = enemyName || 'Sparring Foe';
  const { motionClass, naturallySleepy, speciesClass, isBoss, defaultTier } = getEnemyTraits(name);
  const resolved = tier ?? defaultTier ?? 1;
  const safeTier = (resolved >= 1 && resolved <= 4 ? resolved : 1) as EnemyTier;
  return buildEnemyPersonality({
    name,
    tier: safeTier,
    motionClass,
    speciesClass,
    isBoss,
    naturallySleepy,
  });
}

/**
 * Minimal neutral papercraft standee fallback shell rendered by `EnemyAvatar`
 * until the new papercraft alien standee renderer mounts for each enemy.
 */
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
          {/* Minimal neutral standee torso */}
          <Rect
            x={isBoss ? 22 : 26}
            y={isBoss ? 50 : 54}
            width={isBoss ? 56 : 48}
            height={isBoss ? 34 : 30}
            rx={14}
            fill={silhouette ? '#121212' : `url(#${gradId})`}
            stroke={ink}
            strokeWidth={isBoss ? 3.2 : 2.8}
          />
          {!silhouette && (
            <Path
              d={isBoss ? 'M 34 68 H 66' : 'M 38 70 H 62'}
              stroke={accent}
              strokeWidth={3.5}
              strokeLinecap="round"
              fill="none"
            />
          )}
        </G>
      </RigLayer>

      <RigLayer part="head" style={headStyle} skipAutoLighting>
        <G>
          {/* Minimal antenna + domed silhouette */}
          <Path
            d="M 50 22 L 50 12"
            stroke={ink}
            strokeWidth={3}
            strokeLinecap="round"
            fill="none"
          />
          <Circle
            cx={50}
            cy={11}
            r={isBoss ? 5.2 : 4}
            fill={silhouette ? '#121212' : accent}
            stroke={ink}
            strokeWidth={2.4}
          />
          <Ellipse
            cx={50}
            cy={40}
            rx={isBoss ? 27 : 23}
            ry={isBoss ? 21 : 18}
            fill={silhouette ? '#121212' : '#CFEAD9'}
            stroke={ink}
            strokeWidth={isBoss ? 3.2 : 2.8}
          />
          <EnemyEyes
            expression={expression}
            blinkStage={blinkStage}
            gazeOffset={gazeOffset}
            y={40}
            leftX={40}
            rightX={60}
            radius={4.4}
            irisColor={accent}
          />
        </G>
      </RigLayer>
    </RigLayerStack>
  );
};
