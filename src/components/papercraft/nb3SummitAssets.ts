import type { ImageSourcePropType } from 'react-native';
import type { NineSliceInsets } from './NineSlicePlate';

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) extracted & layered papercraft WebP assets
 * for all Starfall Summit screens (`04-summit-hub`, `05-summit-gear`,
 * `09-summit-briefing`, `13-summit-map`, plus Summit Header & room screens).
 *
 * Every entry is a static `require(...)` so Metro bundles them cleanly across Web, iOS,
 * Android, and Jest with zero external URLs and zero runtime network fetches.
 */
export const NB3_SUMMIT_ASSETS = {
  // 04-summit-hub layered espresso-walnut craft board & header mountain diorama
  hubBg: require('../../../assets/papercraft/summit-hub-bg.webp') as ImageSourcePropType,
  hubMountains: require('../../../assets/papercraft/summit-hub-mountains.webp') as ImageSourcePropType,
  hubStars: require('../../../assets/papercraft/summit-hub-stars.webp') as ImageSourcePropType,
  hubTitle: require('../../../assets/papercraft/summit-hub-title.webp') as ImageSourcePropType,

  // Shared Summit 9-slice buttons, cards, ribbons, tabs & washi tape
  hubCtaGold: require('../../../assets/papercraft/summit-hub-cta-gold.webp') as ImageSourcePropType,
  ascCard: require('../../../assets/papercraft/summit-asc-card.webp') as ImageSourcePropType,
  gearRibbon: require('../../../assets/papercraft/summit-gear-ribbon.webp') as ImageSourcePropType,
  tabActive: require('../../../assets/papercraft/summit-tab-active.webp') as ImageSourcePropType,
  tabInactive: require('../../../assets/papercraft/summit-tab-inactive.webp') as ImageSourcePropType,
  ranksGold: require('../../../assets/papercraft/summit-ranks-gold.webp') as ImageSourcePropType,
  washiStripe: require('../../../assets/papercraft/summit-washi-stripe.webp') as ImageSourcePropType,

  // 05-summit-gear & 09-summit-briefing forest canopy, corrugated dossier binder & briefing plates
  canopyWoods: require('../../../assets/papercraft/summit-canopy-woods.webp') as ImageSourcePropType,
  briefingFrame: require('../../../assets/papercraft/summit-briefing-frame.webp') as ImageSourcePropType,
  parryCard: require('../../../assets/papercraft/summit-parry-card.webp') as ImageSourcePropType,
  trickStrip: require('../../../assets/papercraft/summit-trick-strip.webp') as ImageSourcePropType,
  ribbonTeal: require('../../../assets/papercraft/summit-ribbon-teal.webp') as ImageSourcePropType,
  actRibbon: require('../../../assets/papercraft/summit-act-ribbon.webp') as ImageSourcePropType,

  // 13-summit-map registered 2:3 Whispering Woods cut-paper terrain & left/right foreground props
  mapBg: require('../../../assets/papercraft/summit-map-bg.webp') as ImageSourcePropType,
  mapFgLeft: require('../../../assets/papercraft/summit-map-fg-left.webp') as ImageSourcePropType,
  mapFgRight: require('../../../assets/papercraft/summit-map-fg-right.webp') as ImageSourcePropType,

  // 13-summit-map corner-notched 3D corrugated cardboard room plaque tiles
  tileBattle: require('../../../assets/papercraft/summit-tile-battle.webp') as ImageSourcePropType,
  tileActive: require('../../../assets/papercraft/summit-tile-active.webp') as ImageSourcePropType,
  tileElite: require('../../../assets/papercraft/summit-tile-elite.webp') as ImageSourcePropType,
  tileLocked: require('../../../assets/papercraft/summit-tile-locked.webp') as ImageSourcePropType,
  tileEvent: require('../../../assets/papercraft/summit-tile-event.webp') as ImageSourcePropType,
  tileCampfire: require('../../../assets/papercraft/summit-tile-campfire.webp') as ImageSourcePropType,
  tileTreasure: require('../../../assets/papercraft/summit-tile-treasure.webp') as ImageSourcePropType,
  tileShop: require('../../../assets/papercraft/summit-tile-shop.webp') as ImageSourcePropType,

  // 13-summit-map die-cut white-bordered room sticker icons
  iconSwords: require('../../../assets/papercraft/summit-icon-swords.webp') as ImageSourcePropType,
  iconSkull: require('../../../assets/papercraft/summit-icon-skull.webp') as ImageSourcePropType,
  iconQuestion: require('../../../assets/papercraft/summit-icon-question.webp') as ImageSourcePropType,
  iconCampfire: require('../../../assets/papercraft/summit-icon-campfire.webp') as ImageSourcePropType,
  iconVault: require('../../../assets/papercraft/summit-icon-vault.webp') as ImageSourcePropType,
  iconCoin: require('../../../assets/papercraft/summit-icon-coin.webp') as ImageSourcePropType,
} as const;

export type Nb3SummitAssetKey = keyof typeof NB3_SUMMIT_ASSETS;

export type SummitTileTone =
  | 'battle'
  | 'active'
  | 'elite'
  | 'locked'
  | 'event'
  | 'campfire'
  | 'treasure'
  | 'shop';

export const SUMMIT_TILE_ASSETS: Readonly<Record<SummitTileTone, ImageSourcePropType>> = {
  battle: NB3_SUMMIT_ASSETS.tileBattle,
  active: NB3_SUMMIT_ASSETS.tileActive,
  elite: NB3_SUMMIT_ASSETS.tileElite,
  locked: NB3_SUMMIT_ASSETS.tileLocked,
  event: NB3_SUMMIT_ASSETS.tileEvent,
  campfire: NB3_SUMMIT_ASSETS.tileCampfire,
  treasure: NB3_SUMMIT_ASSETS.tileTreasure,
  shop: NB3_SUMMIT_ASSETS.tileShop,
};

export type SummitRoomIconKey = 'swords' | 'skull' | 'question' | 'campfire' | 'vault' | 'coin';

export const SUMMIT_ROOM_ICON_ASSETS: Readonly<Record<SummitRoomIconKey, ImageSourcePropType>> = {
  swords: NB3_SUMMIT_ASSETS.iconSwords,
  skull: NB3_SUMMIT_ASSETS.iconSkull,
  question: NB3_SUMMIT_ASSETS.iconQuestion,
  campfire: NB3_SUMMIT_ASSETS.iconCampfire,
  vault: NB3_SUMMIT_ASSETS.iconVault,
  coin: NB3_SUMMIT_ASSETS.iconCoin,
};

/** Measured natural pixel aspect ratios of packed NB3 Summit assets. */
export const NB3_SUMMIT_METRICS = {
  hubBgAspect: 720 / 1280,
  hubMountainsAspect: 540 / 263,
  hubStarsAspect: 540 / 122,
  hubTitleAspect: 760 / 163,
  washiStripeAspect: 320 / 104,
  canopyWoodsAspect: 920 / 394,
  mapAspect: 780 / 1170,
  tileAspect: 300 / 196,
} as const;

export interface SummitSliceSpec {
  slice: NineSliceInsets;
  edgeWidth: NineSliceInsets;
}

/** Exact pixel-verified 9-slice insets & logical corner thicknesses for Summit NB3 UI plates. */
export const NB3_SUMMIT_SLICES: Readonly<{
  hubBg: SummitSliceSpec;
  hubCtaGold: SummitSliceSpec;
  ascCard: SummitSliceSpec;
  gearRibbon: SummitSliceSpec;
  tabActive: SummitSliceSpec;
  tabInactive: SummitSliceSpec;
  ranksGold: SummitSliceSpec;
  briefingFrame: SummitSliceSpec;
  parryCard: SummitSliceSpec;
  trickStrip: SummitSliceSpec;
  ribbonTeal: SummitSliceSpec;
  actRibbon: SummitSliceSpec;
  roomTile: SummitSliceSpec;
}> = {
  hubBg: {
    slice: { top: 32, right: 32, bottom: 32, left: 32 },
    edgeWidth: { top: 14, right: 14, bottom: 14, left: 14 },
  },
  hubCtaGold: {
    slice: { top: 34, right: 56, bottom: 42, left: 56 },
    edgeWidth: { top: 11, right: 18, bottom: 14, left: 18 },
  },
  ascCard: {
    slice: { top: 34, right: 42, bottom: 38, left: 42 },
    edgeWidth: { top: 11, right: 14, bottom: 13, left: 14 },
  },
  gearRibbon: {
    slice: { top: 24, right: 64, bottom: 28, left: 34 },
    edgeWidth: { top: 7, right: 20, bottom: 8, left: 10 },
  },
  tabActive: {
    slice: { top: 44, right: 48, bottom: 12, left: 48 },
    edgeWidth: { top: 12, right: 14, bottom: 3, left: 14 },
  },
  tabInactive: {
    slice: { top: 44, right: 48, bottom: 12, left: 48 },
    edgeWidth: { top: 12, right: 14, bottom: 3, left: 14 },
  },
  ranksGold: {
    slice: { top: 44, right: 64, bottom: 46, left: 64 },
    edgeWidth: { top: 11, right: 16, bottom: 12, left: 16 },
  },
  briefingFrame: {
    slice: { top: 64, right: 62, bottom: 64, left: 62 },
    edgeWidth: { top: 24, right: 23, bottom: 24, left: 23 },
  },
  parryCard: {
    slice: { top: 38, right: 96, bottom: 42, left: 96 },
    edgeWidth: { top: 13, right: 32, bottom: 14, left: 32 },
  },
  trickStrip: {
    slice: { top: 42, right: 96, bottom: 38, left: 96 },
    edgeWidth: { top: 13, right: 28, bottom: 12, left: 28 },
  },
  ribbonTeal: {
    slice: { top: 24, right: 54, bottom: 36, left: 64 },
    edgeWidth: { top: 6, right: 14, bottom: 9, left: 17 },
  },
  actRibbon: {
    slice: { top: 42, right: 112, bottom: 42, left: 160 },
    edgeWidth: { top: 11, right: 28, bottom: 11, left: 42 },
  },
  roomTile: {
    slice: { top: 48, right: 52, bottom: 52, left: 52 },
    edgeWidth: { top: 15, right: 16, bottom: 16, left: 16 },
  },
};
