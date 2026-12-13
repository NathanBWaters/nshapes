import type { ImageSourcePropType } from 'react-native';
import type { BiomeId } from '@/adventure/types';

type Img = ImageSourcePropType;

export const NB3_ENV_ASSETS = {
  mapWoodsBg: require('../../../assets/papercraft/map-woods-bg.webp') as Img,
  mapWoodsFgLeft: require('../../../assets/papercraft/map-woods-fg-left.webp') as Img,
  mapWoodsFgRight: require('../../../assets/papercraft/map-woods-fg-right.webp') as Img,
  mapCanyonBg: require('../../../assets/papercraft/map-canyon-bg.webp') as Img,
  mapPeaksBg: require('../../../assets/papercraft/map-peaks-bg.webp') as Img,
  mapSummitBg: require('../../../assets/papercraft/map-summit-bg.webp') as Img,
  mapTransitLaunchpad: require('../../../assets/papercraft/map-transit-launchpad.webp') as Img,
  mapTransitSaucer: require('../../../assets/papercraft/map-transit-saucer.webp') as Img,
  mapTransitTeleporter: require('../../../assets/papercraft/map-transit-teleporter.webp') as Img,
  mapTransitCitadelGate: require('../../../assets/papercraft/map-transit-citadel-gate.webp') as Img,
  stageMeadow: require('../../../assets/papercraft/stage-meadow.webp') as Img,
  stageWoods: require('../../../assets/papercraft/stage-woods.webp') as Img,
  stageCanyon: require('../../../assets/papercraft/stage-canyon.webp') as Img,
  stagePeaks: require('../../../assets/papercraft/stage-peaks.webp') as Img,
  stageSummit: require('../../../assets/papercraft/stage-summit.webp') as Img,
  stageCloudsDay: require('../../../assets/papercraft/stage-clouds-day.webp') as Img,
  stageCloudsNight: require('../../../assets/papercraft/stage-clouds-night.webp') as Img,
} as const;

export type Nb3EnvAssetKey = keyof typeof NB3_ENV_ASSETS;

export interface Nb3BiomeMapBundle {
  readonly bg: Img;
  readonly fgLeft?: Img;
  readonly fgRight?: Img;
  readonly baseColor: string;
}

export const NB3_BIOME_MAP_LAYERS: Readonly<Record<Exclude<BiomeId, 'meadow'>, Nb3BiomeMapBundle>> = {
  woods: { bg: NB3_ENV_ASSETS.mapWoodsBg, fgLeft: NB3_ENV_ASSETS.mapWoodsFgLeft, fgRight: NB3_ENV_ASSETS.mapWoodsFgRight, baseColor: '#7EA886' },
  canyon: { bg: NB3_ENV_ASSETS.mapCanyonBg, baseColor: '#7D9DA8' },
  peaks: { bg: NB3_ENV_ASSETS.mapPeaksBg, baseColor: '#AEA2C8' },
  summit: { bg: NB3_ENV_ASSETS.mapSummitBg, baseColor: '#5B456F' },
};

export const NB3_STAGE_BACKDROPS: Readonly<Record<BiomeId, Img>> = {
  meadow: NB3_ENV_ASSETS.stageMeadow,
  woods: NB3_ENV_ASSETS.stageWoods,
  canyon: NB3_ENV_ASSETS.stageCanyon,
  peaks: NB3_ENV_ASSETS.stagePeaks,
  summit: NB3_ENV_ASSETS.stageSummit,
};

export const NB3_ENV_METRICS = {
  mapTileAspect: 780 / 1387,
  stageAspect: 960 / 412,
  stageCloudsDayAspect: 960 / 191,
  stageCloudsNightAspect: 960 / 196,
} as const;
