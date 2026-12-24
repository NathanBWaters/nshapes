import type { ImageSourcePropType } from 'react-native';
import type { BiomeId } from '@/utils/biomes';

type Img = ImageSourcePropType;

export const NB3_ENV_ASSETS = {
  stageMeadow: require('../../../assets/papercraft/stage-meadow.webp') as Img,
  stageWoods: require('../../../assets/papercraft/stage-woods.webp') as Img,
  stageCanyon: require('../../../assets/papercraft/stage-canyon.webp') as Img,
  stagePeaks: require('../../../assets/papercraft/stage-peaks.webp') as Img,
  stageSummit: require('../../../assets/papercraft/stage-summit.webp') as Img,
  stageCloudsDay: require('../../../assets/papercraft/stage-clouds-day.webp') as Img,
  stageCloudsNight: require('../../../assets/papercraft/stage-clouds-night.webp') as Img,
} as const;

export const NB3_STAGE_BACKDROPS: Readonly<Record<BiomeId, Img>> = {
  meadow: NB3_ENV_ASSETS.stageMeadow,
  woods: NB3_ENV_ASSETS.stageWoods,
  canyon: NB3_ENV_ASSETS.stageCanyon,
  peaks: NB3_ENV_ASSETS.stagePeaks,
  summit: NB3_ENV_ASSETS.stageSummit,
};
