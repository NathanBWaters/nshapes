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
  homeCardFreeplay: require('../../../assets/papercraft/home-card-freeplay.webp') as Img,
  homePillRoguelike: require('../../../assets/papercraft/home-pill-roguelike.webp') as Img,
  homeTileTrophy: require('../../../assets/papercraft/home-tile-trophy.webp') as Img,
  homeTileBook: require('../../../assets/papercraft/home-tile-book.webp') as Img,
  homeTileJester: require('../../../assets/papercraft/home-tile-jester.webp') as Img,
  homeTileGear: require('../../../assets/papercraft/home-tile-gear.webp') as Img,
  homeIconSwords: require('../../../assets/papercraft/home-icon-swords.webp') as Img,
  homeIconSummit: require('../../../assets/papercraft/home-icon-summit.webp') as Img,
  homeIconTarget: require('../../../assets/papercraft/home-icon-target.webp') as Img,
  mapMeadowFullBg: require('../../../assets/papercraft/map-meadow-full-bg.webp') as Img,
  mapMeadowFgLeft: require('../../../assets/papercraft/map-meadow-fg-left.webp') as Img,
  mapMeadowFgRight: require('../../../assets/papercraft/map-meadow-fg-right.webp') as Img,
  mapPedestalCream: require('../../../assets/papercraft/map-pedestal-cream.webp') as Img,
  mapPedestalGold: require('../../../assets/papercraft/map-pedestal-gold.webp') as Img,
  mapPedestalLocked: require('../../../assets/papercraft/map-pedestal-locked.webp') as Img,
  mapPlayBtnGold: require('../../../assets/papercraft/map-play-btn-gold.webp') as Img,
  mapCoachNote: require('../../../assets/papercraft/map-coach-note.webp') as Img,
  mapRibbonNew: require('../../../assets/papercraft/map-ribbon-new.webp') as Img,
  mapIconChest: require('../../../assets/papercraft/map-icon-chest.webp') as Img,
  mapIconGuide: require('../../../assets/papercraft/map-icon-guide.webp') as Img,
  mapIconCampfire: require('../../../assets/papercraft/map-icon-campfire.webp') as Img,
  mapIconKey: require('../../../assets/papercraft/map-icon-key.webp') as Img,
  mapIconStar: require('../../../assets/papercraft/map-icon-star.webp') as Img,
  mapIconStarEmpty: require('../../../assets/papercraft/map-icon-star-empty.webp') as Img,
  mapIconBack: require('../../../assets/papercraft/map-icon-back.webp') as Img,
  mapIconQuestion: require('../../../assets/papercraft/map-icon-question.webp') as Img,
  mapIconCoins: require('../../../assets/papercraft/map-icon-coins.webp') as Img,
  mapIconLock: require('../../../assets/papercraft/map-icon-lock.webp') as Img,
} as const;

export type Nb3AssetKey = keyof typeof NB3_ASSETS;

export const NB3_METRICS = {
  homeBgAspect: 768 / 1365,
  homeTitleAspect: 960 / 271,
  homeRibbonAspect: 960 / 162,
  homeShadowboxAspect: 960 / 548,
  shadowboxWindow: { leftPct: 7.5, rightPct: 7.5, topPct: 12.2, bottomPct: 37.2 },
  shadowboxPlaque: { leftPct: 6.2, rightPct: 6.2, topPct: 62.6, bottomPct: 4.5 },
  meadowFullBgAspect: 780 / 1687,
  meadowFgAspect: 780 / 1040,
  pedestalCreamAspect: 320 / 188,
  pedestalGoldAspect: 320 / 170,
  mapRibbonNewAspect: 360 / 97,
} as const;

export const NB3_SLICES = {
  homeCardSummit: ns(44, 81, 49, 70, 18, 34, 20, 28),
  homeCardFreeplay: ns(39, 50, 43, 50, 16, 20, 18, 20),
  homePillRoguelike: ns(18, 20, 19, 20, 7, 9, 8, 9),
  mapPlayBtnGold: ns(32, 42, 36, 42, 13, 17, 15, 17),
  mapCoachNote: ns(39, 70, 42, 42, 16, 28, 17, 17),
} as const satisfies Record<string, NineSlicePreset>;
