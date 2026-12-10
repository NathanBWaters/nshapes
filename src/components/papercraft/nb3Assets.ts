import type { ImageSourcePropType } from 'react-native';
import type { NineSliceInsets } from './NineSlicePlate';

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) extracted & layered papercraft WebP assets
 * for Main Menu (`01-home`) and World 1 Sunny Meadow Adventure Map (`11-adventure-map`).
 *
 * Every entry is a static `require(...)` so Metro bundles them cleanly across Web, iOS,
 * Android, and Jest with zero external URLs and zero runtime network fetches.
 */
export const NB3_ASSETS = {
  // Main Menu full-canvas 9:16 registered layers (768×1365)
  homeBgLayer0: require('../../../assets/papercraft/home-bg-layer0.webp') as ImageSourcePropType,
  homeBgLayer1Clouds: require('../../../assets/papercraft/home-bg-layer1-clouds.webp') as ImageSourcePropType,
  homeBgLayer2Pines: require('../../../assets/papercraft/home-bg-layer2-pines.webp') as ImageSourcePropType,

  // Main Menu registered 3D Shadowbox + CONTINUE assembly (960×548, aspect 1.7518)
  homeShadowboxDiorama: require('../../../assets/papercraft/home-shadowbox-diorama.webp') as ImageSourcePropType,
  homeShadowboxGrass: require('../../../assets/papercraft/home-shadowbox-grass.webp') as ImageSourcePropType,
  homeShadowboxFrame: require('../../../assets/papercraft/home-shadowbox-frame.webp') as ImageSourcePropType,

  // Main Menu standalone plates & wordmark
  homeTitleLogo: require('../../../assets/papercraft/home-title-logo.webp') as ImageSourcePropType,
  homeSubtitleRibbon: require('../../../assets/papercraft/home-subtitle-ribbon.webp') as ImageSourcePropType,
  homeCardSummit: require('../../../assets/papercraft/home-card-summit.webp') as ImageSourcePropType,
  homeCardFreeplay: require('../../../assets/papercraft/home-card-freeplay.webp') as ImageSourcePropType,
  homePillRoguelike: require('../../../assets/papercraft/home-pill-roguelike.webp') as ImageSourcePropType,

  // Main Menu top utility tiles & mode medallions
  homeTileTrophy: require('../../../assets/papercraft/home-tile-trophy.webp') as ImageSourcePropType,
  homeTileBook: require('../../../assets/papercraft/home-tile-book.webp') as ImageSourcePropType,
  homeTileJester: require('../../../assets/papercraft/home-tile-jester.webp') as ImageSourcePropType,
  homeTileGear: require('../../../assets/papercraft/home-tile-gear.webp') as ImageSourcePropType,
  homeIconSwords: require('../../../assets/papercraft/home-icon-swords.webp') as ImageSourcePropType,
  homeIconSummit: require('../../../assets/papercraft/home-icon-summit.webp') as ImageSourcePropType,
  homeIconTarget: require('../../../assets/papercraft/home-icon-target.webp') as ImageSourcePropType,

  // World 1 Sunny Meadow Map terrain & bottom-anchored registered foliage layers
  mapMeadowFullBg: require('../../../assets/papercraft/map-meadow-full-bg.webp') as ImageSourcePropType,
  mapMeadowFgLeft: require('../../../assets/papercraft/map-meadow-fg-left.webp') as ImageSourcePropType,
  mapMeadowFgRight: require('../../../assets/papercraft/map-meadow-fg-right.webp') as ImageSourcePropType,

  // World 1 Map corrugated pedestals, plates & die-cut sticker icons
  mapPedestalCream: require('../../../assets/papercraft/map-pedestal-cream.webp') as ImageSourcePropType,
  mapPedestalGold: require('../../../assets/papercraft/map-pedestal-gold.webp') as ImageSourcePropType,
  mapPedestalLocked: require('../../../assets/papercraft/map-pedestal-locked.webp') as ImageSourcePropType,
  mapPlayBtnGold: require('../../../assets/papercraft/map-play-btn-gold.webp') as ImageSourcePropType,
  mapCoachNote: require('../../../assets/papercraft/map-coach-note.webp') as ImageSourcePropType,
  mapRibbonNew: require('../../../assets/papercraft/map-ribbon-new.webp') as ImageSourcePropType,
  mapIconChest: require('../../../assets/papercraft/map-icon-chest.webp') as ImageSourcePropType,
  mapIconGuide: require('../../../assets/papercraft/map-icon-guide.webp') as ImageSourcePropType,
  mapIconCampfire: require('../../../assets/papercraft/map-icon-campfire.webp') as ImageSourcePropType,
  mapIconKey: require('../../../assets/papercraft/map-icon-key.webp') as ImageSourcePropType,
  mapIconStar: require('../../../assets/papercraft/map-icon-star.webp') as ImageSourcePropType,
  mapIconStarEmpty: require('../../../assets/papercraft/map-icon-star-empty.webp') as ImageSourcePropType,
  mapIconBack: require('../../../assets/papercraft/map-icon-back.webp') as ImageSourcePropType,
  mapIconQuestion: require('../../../assets/papercraft/map-icon-question.webp') as ImageSourcePropType,
  mapIconCoins: require('../../../assets/papercraft/map-icon-coins.webp') as ImageSourcePropType,
  mapIconLock: require('../../../assets/papercraft/map-icon-lock.webp') as ImageSourcePropType,
} as const;

export type Nb3AssetKey = keyof typeof NB3_ASSETS;

/** Measured natural pixel ratios & registered geometry from the packed NB3 plates. */
export const NB3_METRICS = {
  homeBgAspect: 768 / 1365,
  homeTitleAspect: 960 / 271,
  homeRibbonAspect: 960 / 162,
  homeShadowboxAspect: 960 / 548,
  /** Open interior window inside `home-shadowbox-frame.webp` (normalized 0..1) */
  shadowboxWindow: {
    leftPct: 7.5,
    rightPct: 7.5,
    topPct: 12.2,
    bottomPct: 37.2,
  },
  /** Integrated stitched gold CONTINUE plaque inside `home-shadowbox-frame.webp` (normalized 0..1) */
  shadowboxPlaque: {
    leftPct: 6.2,
    rightPct: 6.2,
    topPct: 62.6,
    bottomPct: 4.5,
  },
  meadowFullBgAspect: 780 / 1687,
  meadowFgAspect: 780 / 1040,
  pedestalCreamAspect: 320 / 188,
  pedestalGoldAspect: 320 / 170,
  mapRibbonNewAspect: 360 / 97,
} as const;

/** Exact source-pixel 9-slice insets & logical corner thicknesses for NB3 UI plates. */
export const NB3_SLICES: Readonly<{
  homeCardSummit: { slice: NineSliceInsets; edgeWidth: NineSliceInsets };
  homeCardFreeplay: { slice: NineSliceInsets; edgeWidth: NineSliceInsets };
  homePillRoguelike: { slice: NineSliceInsets; edgeWidth: NineSliceInsets };
  mapPlayBtnGold: { slice: NineSliceInsets; edgeWidth: NineSliceInsets };
  mapCoachNote: { slice: NineSliceInsets; edgeWidth: NineSliceInsets };
}> = {
  // Right inset preserves the two gold 4-point sparkles cleanly; left inset preserves bottom-left corner sparkle
  homeCardSummit: {
    slice: { top: 44, right: 81, bottom: 49, left: 70 },
    edgeWidth: { top: 18, right: 34, bottom: 20, left: 28 },
  },
  homeCardFreeplay: {
    slice: { top: 39, right: 50, bottom: 43, left: 50 },
    edgeWidth: { top: 16, right: 20, bottom: 18, left: 20 },
  },
  homePillRoguelike: {
    slice: { top: 18, right: 20, bottom: 19, left: 20 },
    edgeWidth: { top: 7, right: 9, bottom: 8, left: 9 },
  },
  mapPlayBtnGold: {
    slice: { top: 32, right: 42, bottom: 36, left: 42 },
    edgeWidth: { top: 13, right: 17, bottom: 15, left: 17 },
  },
  // Left inset preserves the folded speech pointer; right inset preserves both translucent washi tape strips
  mapCoachNote: {
    slice: { top: 39, right: 70, bottom: 42, left: 42 },
    edgeWidth: { top: 16, right: 28, bottom: 17, left: 17 },
  },
};
