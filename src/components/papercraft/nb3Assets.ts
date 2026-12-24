import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

type Img = ImageSourcePropType;

export const NB3_ASSETS = {
  homeBgLayer0: require('../../../assets/papercraft/home-bg-layer0.webp') as Img,
  homeBgLayer1Clouds: require('../../../assets/papercraft/home-bg-layer1-clouds.webp') as Img,
  homeBgLayer2Pines: require('../../../assets/papercraft/home-bg-layer2-pines.webp') as Img,
  homeShadowboxDiorama: require('../../../assets/papercraft/home-shadowbox-diorama.webp') as Img,
  homeShadowboxGrass: require('../../../assets/papercraft/home-shadowbox-grass.webp') as Img,
  homeShadowboxFrame: require('../../../assets/papercraft/home-shadowbox-frame.webp') as Img,
  homeTitleLogo: require('../../../assets/papercraft/home-title-logo.webp') as Img,
  homeSubtitleRibbon: require('../../../assets/papercraft/home-subtitle-ribbon.webp') as Img,
  homeCardSummit: require('../../../assets/papercraft/home-card-summit.webp') as Img,
  homeTileBook: require('../../../assets/papercraft/home-tile-book.webp') as Img,
  homeTileJester: require('../../../assets/papercraft/home-tile-jester.webp') as Img,
  homeTileGear: require('../../../assets/papercraft/home-tile-gear.webp') as Img,
  homeIconSwords: require('../../../assets/papercraft/home-icon-swords.webp') as Img,
  homeIconSummit: require('../../../assets/papercraft/home-icon-summit.webp') as Img,
  mapPlayBtnGold: require('../../../assets/papercraft/map-play-btn-gold.webp') as Img,
  mapIconGuide: require('../../../assets/papercraft/map-icon-guide.webp') as Img,
  mapIconCampfire: require('../../../assets/papercraft/map-icon-campfire.webp') as Img,
  mapIconBack: require('../../../assets/papercraft/map-icon-back.webp') as Img,
  mapIconCoins: require('../../../assets/papercraft/map-icon-coins.webp') as Img,
  mapIconLock: require('../../../assets/papercraft/map-icon-lock.webp') as Img,
} as const;

export const NB3_METRICS = {
  homeBgAspect: 768 / 1365,
  homeTitleAspect: 960 / 271,
  homeRibbonAspect: 960 / 162,
  homeShadowboxAspect: 960 / 548,
} as const;

export const NB3_SLICES = {
  homeCardSummit: ns(44, 81, 49, 70, 18, 34, 20, 28),
  mapPlayBtnGold: ns(32, 42, 36, 42, 13, 17, 15, 17),
} as const satisfies Record<string, NineSlicePreset>;
