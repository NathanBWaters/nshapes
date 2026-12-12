import type { ImageSourcePropType } from 'react-native';
import type { BiomeId } from '@/adventure/types';

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) layered papercraft WebP environment assets
 * for Worlds 2–5 Adventure Maps (`woods`, `canyon`, `peaks`, `summit`) and all 5
 * Battle Arena Stage Backdrops (`meadow`, `woods`, `canyon`, `peaks`, `summit`)
 * plus drifting cut-paper sky clouds.
 *
 * Every entry is a static `require(...)` so Metro bundles them cleanly across Web,
 * iOS, Android, and Jest with zero external URLs and zero runtime network fetches.
 */
export const NB3_ENV_ASSETS = {
  // World 2: Crash-Site Woods Adventure Map (600×1067 exact 9:16)
  mapWoodsBg: require('../../../assets/papercraft/map-woods-bg.webp') as ImageSourcePropType,
  mapWoodsFgLeft: require('../../../assets/papercraft/map-woods-fg-left.webp') as ImageSourcePropType,
  mapWoodsFgRight: require('../../../assets/papercraft/map-woods-fg-right.webp') as ImageSourcePropType,

  // World 3: S.S. Galaxy Noggin (Alien Spaceship) Adventure Map (600×1067 exact 9:16)
  mapCanyonBg: require('../../../assets/papercraft/map-canyon-bg.webp') as ImageSourcePropType,

  // World 4: Planet Noggin-9 (Alien Motherworld) Adventure Map (600×1067 exact 9:16)
  mapPeaksBg: require('../../../assets/papercraft/map-peaks-bg.webp') as ImageSourcePropType,

  // World 5: Overlord's Citadel (Alien Boss Castle) Adventure Map (600×1067 exact 9:16)
  mapSummitBg: require('../../../assets/papercraft/map-summit-bg.webp') as ImageSourcePropType,

  // Inter-world Papercraft Transit Machines (transparent RGBA die-cut stickers)
  mapTransitLaunchpad: require('../../../assets/papercraft/map-transit-launchpad.webp') as ImageSourcePropType,
  mapTransitSaucer: require('../../../assets/papercraft/map-transit-saucer.webp') as ImageSourcePropType,
  mapTransitTeleporter: require('../../../assets/papercraft/map-transit-teleporter.webp') as ImageSourcePropType,
  mapTransitCitadelGate: require('../../../assets/papercraft/map-transit-citadel-gate.webp') as ImageSourcePropType,

  // World Destruction vs. Healing & Overcutesification Pop-Up Diorama Props (transparent RGBA)
  mapPropCrater: require('../../../assets/papercraft/map-prop-crater.webp') as ImageSourcePropType,
  mapPropWreckage: require('../../../assets/papercraft/map-prop-wreckage.webp') as ImageSourcePropType,
  mapPropBloom: require('../../../assets/papercraft/map-prop-bloom.webp') as ImageSourcePropType,
  mapPropCutesify: require('../../../assets/papercraft/map-prop-cutesify.webp') as ImageSourcePropType,

  // All 5 Battle Arena Tabletop Diorama Stage Backdrops (780×335 exact 21:9, zero baked bottom lip)
  stageMeadow: require('../../../assets/papercraft/stage-meadow.webp') as ImageSourcePropType,
  stageWoods: require('../../../assets/papercraft/stage-woods.webp') as ImageSourcePropType,
  stageCanyon: require('../../../assets/papercraft/stage-canyon.webp') as ImageSourcePropType,
  stagePeaks: require('../../../assets/papercraft/stage-peaks.webp') as ImageSourcePropType,
  stageSummit: require('../../../assets/papercraft/stage-summit.webp') as ImageSourcePropType,

  // Ambient drifting cut-paper sky clouds overlays (transparent RGBA)
  stageCloudsDay: require('../../../assets/papercraft/stage-clouds-day.webp') as ImageSourcePropType,
  stageCloudsNight: require('../../../assets/papercraft/stage-clouds-night.webp') as ImageSourcePropType,
} as const;

export type Nb3EnvAssetKey = keyof typeof NB3_ENV_ASSETS;

export interface Nb3BiomeMapBundle {
  readonly bg: ImageSourcePropType;
  readonly fgLeft?: ImageSourcePropType;
  readonly fgRight?: ImageSourcePropType;
  readonly baseColor: string;
}

/** Worlds 2–5 layered NB3 map bundles keyed by BiomeId (World 1 uses `NB3_ASSETS` meadow plates). */
export const NB3_BIOME_MAP_LAYERS: Readonly<Record<Exclude<BiomeId, 'meadow'>, Nb3BiomeMapBundle>> = {
  woods: {
    bg: NB3_ENV_ASSETS.mapWoodsBg,
    fgLeft: NB3_ENV_ASSETS.mapWoodsFgLeft,
    fgRight: NB3_ENV_ASSETS.mapWoodsFgRight,
    baseColor: '#7EA886',
  },
  canyon: {
    bg: NB3_ENV_ASSETS.mapCanyonBg,
    baseColor: '#7D9DA8',
  },
  peaks: {
    bg: NB3_ENV_ASSETS.mapPeaksBg,
    baseColor: '#AEA2C8',
  },
  summit: {
    bg: NB3_ENV_ASSETS.mapSummitBg,
    baseColor: '#5B456F',
  },
};

/** Canonical Battle Arena Stage Backdrop asset map across all 5 campaign worlds. */
export const NB3_STAGE_BACKDROPS: Readonly<Record<BiomeId, ImageSourcePropType>> = {
  meadow: NB3_ENV_ASSETS.stageMeadow,
  woods: NB3_ENV_ASSETS.stageWoods,
  canyon: NB3_ENV_ASSETS.stageCanyon,
  peaks: NB3_ENV_ASSETS.stagePeaks,
  summit: NB3_ENV_ASSETS.stageSummit,
};

/** Measured natural pixel ratios from the packed NB3 environment & battle stage plates. */
export const NB3_ENV_METRICS = {
  mapTileAspect: 780 / 1387,
  stageAspect: 960 / 412,
  stageCloudsDayAspect: 960 / 191,
  stageCloudsNightAspect: 960 / 196,
} as const;
