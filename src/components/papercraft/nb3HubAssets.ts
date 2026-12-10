import type { ImageSourcePropType } from 'react-native';
import type { NineSliceInsets } from './NineSlicePlate';

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) extracted & layered papercraft WebP assets
 * for Hub, Social Leaderboards (`06-leaderboards`), Style Wardrobe (`10-style-wardrobe`),
 * Camp (`12-camp`), BountyBoard, SkillTree, and CritterGallery.
 *
 * Every entry is a static `require(...)` so Metro bundles them cleanly across Web, iOS,
 * Android, and Jest with zero external URLs and zero runtime network fetches.
 */
export const NB3_HUB_ASSETS = {
  // 06-leaderboards plates, trophy crest & podium medals
  lbHeaderGold: require('../../../assets/papercraft/hub-lb-header-gold.webp') as ImageSourcePropType,
  lbFooterRiveted: require('../../../assets/papercraft/hub-lb-footer-riveted.webp') as ImageSourcePropType,
  lbCodeTape: require('../../../assets/papercraft/hub-lb-code-tape.webp') as ImageSourcePropType,
  lbTrophy: require('../../../assets/papercraft/hub-lb-trophy.webp') as ImageSourcePropType,
  lbMedal1: require('../../../assets/papercraft/hub-lb-medal-1.webp') as ImageSourcePropType,
  lbMedal2: require('../../../assets/papercraft/hub-lb-medal-2.webp') as ImageSourcePropType,
  lbMedal3: require('../../../assets/papercraft/hub-lb-medal-3.webp') as ImageSourcePropType,

  // 10-style-wardrobe shadowbox stage layers, header & wooden swatch tray
  wardrobeShadowboxFrame: require('../../../assets/papercraft/hub-wardrobe-shadowbox-frame.webp') as ImageSourcePropType,
  wardrobeStageArctic: require('../../../assets/papercraft/hub-wardrobe-stage-arctic.webp') as ImageSourcePropType,
  wardrobeStageBoutique: require('../../../assets/papercraft/hub-wardrobe-stage-boutique.webp') as ImageSourcePropType,
  wardrobeHeaderGold: require('../../../assets/papercraft/hub-wardrobe-header-gold.webp') as ImageSourcePropType,
  wardrobeSwatchTray: require('../../../assets/papercraft/hub-wardrobe-swatch-tray.webp') as ImageSourcePropType,

  // 12-camp tent/awning diorama, kraft corkboard backdrop & wooden workbench header
  campAwningBackdrop: require('../../../assets/papercraft/hub-camp-awning-backdrop.webp') as ImageSourcePropType,
  campCorkboardBg: require('../../../assets/papercraft/hub-camp-corkboard-bg.webp') as ImageSourcePropType,
  workbenchHeader: require('../../../assets/papercraft/hub-workbench-header.webp') as ImageSourcePropType,
  brassPin: require('../../../assets/papercraft/hub-brass-pin.webp') as ImageSourcePropType,

  // Shared tactile 9-slice papercraft cards, folder tabs, ribbons & action pills
  cardCream: require('../../../assets/papercraft/hub-card-cream.webp') as ImageSourcePropType,
  cardEquipped: require('../../../assets/papercraft/hub-card-equipped.webp') as ImageSourcePropType,
  cardLocked: require('../../../assets/papercraft/hub-card-locked.webp') as ImageSourcePropType,
  pillGold: require('../../../assets/papercraft/hub-pill-gold.webp') as ImageSourcePropType,
  pillTeal: require('../../../assets/papercraft/hub-pill-teal.webp') as ImageSourcePropType,
  tabGold: require('../../../assets/papercraft/hub-tab-gold.webp') as ImageSourcePropType,
  tabDark: require('../../../assets/papercraft/hub-tab-dark.webp') as ImageSourcePropType,
  ribbonNewRed: require('../../../assets/papercraft/hub-ribbon-new-red.webp') as ImageSourcePropType,
} as const;

export type Nb3HubAssetKey = keyof typeof NB3_HUB_ASSETS;

/** Measured natural pixel ratios & registered geometry from the packed NB3 Hub plates. */
export const NB3_HUB_METRICS = {
  wardrobeShadowboxAspect: 1,
  /** Open transparent interior window inside `hub-wardrobe-shadowbox-frame.webp` (normalized 0..100%) */
  wardrobeShadowboxWindow: {
    leftPct: 15.1,
    rightPct: 15.1,
    topPct: 17.4,
    bottomPct: 17.1,
  },
  /** Inset % for standalone interior dioramas (e.g. boutique dressing room) so curtains & rug sit cleanly inside the window */
  wardrobeBoutiqueInsetPct: 11.5,
  campAwningAspect: 960 / 540,
  campCorkboardAspect: 600 / 800,
  lbHeaderAspect: 960 / 160,
  lbFooterAspect: 960 / 199,
  ribbonNewAspect: 360 / 138,
  brassPinAspect: 65 / 72,
} as const;

export interface NineSlicePreset {
  slice: NineSliceInsets;
  edgeWidth: NineSliceInsets;
}

/** Exact source-pixel 9-slice insets & logical edge thicknesses for NB3 Hub UI plates. */
export const NB3_HUB_SLICES: Readonly<{
  lbHeaderGold: NineSlicePreset;
  lbFooterRiveted: NineSlicePreset;
  lbCodeTape: NineSlicePreset;
  wardrobeHeaderGold: NineSlicePreset;
  wardrobeSwatchTray: NineSlicePreset;
  workbenchHeader: NineSlicePreset;
  cardCream: NineSlicePreset;
  cardEquipped: NineSlicePreset;
  cardLocked: NineSlicePreset;
  pillGold: NineSlicePreset;
  pillTeal: NineSlicePreset;
  tabGold: NineSlicePreset;
  tabDark: NineSlicePreset;
  ribbonNewRed: NineSlicePreset;
}> = {
  // Keeps left/right rounded corners crisp while scaling the scalloped gold bottom cleanly
  lbHeaderGold: {
    slice: { top: 42, right: 56, bottom: 48, left: 56 },
    edgeWidth: { top: 15, right: 18, bottom: 17, left: 18 },
  },
  // Keeps all 4 glossy brass corner rivets strictly inside the unstretched corners
  lbFooterRiveted: {
    slice: { top: 62, right: 78, bottom: 66, left: 78 },
    edgeWidth: { top: 18, right: 22, bottom: 19, left: 22 },
  },
  // Keeps both translucent diagonal masking-tape strips unstretched at left & right ends
  lbCodeTape: {
    slice: { top: 34, right: 112, bottom: 36, left: 112 },
    edgeWidth: { top: 8, right: 24, bottom: 8, left: 24 },
  },
  wardrobeHeaderGold: {
    slice: { top: 44, right: 56, bottom: 48, left: 56 },
    edgeWidth: { top: 12, right: 16, bottom: 14, left: 16 },
  },
  // Keeps both brass wooden end-pegs crisp while the recessed swatch tray scales smoothly
  wardrobeSwatchTray: {
    slice: { top: 34, right: 86, bottom: 38, left: 86 },
    edgeWidth: { top: 9, right: 24, bottom: 10, left: 24 },
  },
  // Keeps all 4 brass corner tacks & wooden frame rim crisp across any header width
  workbenchHeader: {
    slice: { top: 76, right: 84, bottom: 78, left: 84 },
    edgeWidth: { top: 18, right: 20, bottom: 18, left: 20 },
  },
  cardCream: {
    slice: { top: 48, right: 48, bottom: 52, left: 48 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
  },
  cardEquipped: {
    slice: { top: 38, right: 38, bottom: 42, left: 38 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
  },
  cardLocked: {
    slice: { top: 38, right: 38, bottom: 42, left: 38 },
    edgeWidth: { top: 12, right: 12, bottom: 13, left: 12 },
  },
  pillGold: {
    slice: { top: 36, right: 50, bottom: 40, left: 50 },
    edgeWidth: { top: 9, right: 13, bottom: 10, left: 13 },
  },
  pillTeal: {
    slice: { top: 36, right: 50, bottom: 40, left: 50 },
    edgeWidth: { top: 9, right: 13, bottom: 10, left: 13 },
  },
  // Preserves curved manila folder shoulders on left & right, flat stitched bottom edge
  tabGold: {
    slice: { top: 40, right: 72, bottom: 16, left: 72 },
    edgeWidth: { top: 11, right: 18, bottom: 4, left: 18 },
  },
  tabDark: {
    slice: { top: 40, right: 72, bottom: 16, left: 72 },
    edgeWidth: { top: 11, right: 18, bottom: 4, left: 18 },
  },
  // Preserves V-notch swallowtail on left and folded wrap corner on right
  ribbonNewRed: {
    slice: { top: 26, right: 58, bottom: 30, left: 72 },
    edgeWidth: { top: 5, right: 10, bottom: 6, left: 13 },
  },
};
