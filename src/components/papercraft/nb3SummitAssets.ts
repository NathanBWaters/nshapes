import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

type Img = ImageSourcePropType;
export type SummitSliceSpec = NineSlicePreset;

export const NB3_SUMMIT_ASSETS = {
  hubBg: require('../../../assets/papercraft/summit-hub-bg.webp') as Img,
  hubMountains: require('../../../assets/papercraft/summit-hub-mountains.webp') as Img,
  hubStars: require('../../../assets/papercraft/summit-hub-stars.webp') as Img,
  hubTitle: require('../../../assets/papercraft/summit-hub-title.webp') as Img,
  hubCtaGold: require('../../../assets/papercraft/summit-hub-cta-gold.webp') as Img,
  ascCard: require('../../../assets/papercraft/summit-asc-card.webp') as Img,
  gearRibbon: require('../../../assets/papercraft/summit-gear-ribbon.webp') as Img,
  tabActive: require('../../../assets/papercraft/summit-tab-active.webp') as Img,
  tabInactive: require('../../../assets/papercraft/summit-tab-inactive.webp') as Img,
  ranksGold: require('../../../assets/papercraft/summit-ranks-gold.webp') as Img,
  washiStripe: require('../../../assets/papercraft/summit-washi-stripe.webp') as Img,
  canopyWoods: require('../../../assets/papercraft/summit-canopy-woods.webp') as Img,
  briefingFrame: require('../../../assets/papercraft/summit-briefing-frame.webp') as Img,
  parryCard: require('../../../assets/papercraft/summit-parry-card.webp') as Img,
  trickStrip: require('../../../assets/papercraft/summit-trick-strip.webp') as Img,
  ribbonTeal: require('../../../assets/papercraft/summit-ribbon-teal.webp') as Img,
  actRibbon: require('../../../assets/papercraft/summit-act-ribbon.webp') as Img,
  mapBg: require('../../../assets/papercraft/summit-map-bg.webp') as Img,
  mapFgLeft: require('../../../assets/papercraft/summit-map-fg-left.webp') as Img,
  mapFgRight: require('../../../assets/papercraft/summit-map-fg-right.webp') as Img,
  tileBattle: require('../../../assets/papercraft/summit-tile-battle.webp') as Img,
  tileActive: require('../../../assets/papercraft/summit-tile-active.webp') as Img,
  tileElite: require('../../../assets/papercraft/summit-tile-elite.webp') as Img,
  tileLocked: require('../../../assets/papercraft/summit-tile-locked.webp') as Img,
  tileEvent: require('../../../assets/papercraft/summit-tile-event.webp') as Img,
  tileCampfire: require('../../../assets/papercraft/summit-tile-campfire.webp') as Img,
  tileTreasure: require('../../../assets/papercraft/summit-tile-treasure.webp') as Img,
  tileShop: require('../../../assets/papercraft/summit-tile-shop.webp') as Img,
  iconSwords: require('../../../assets/papercraft/summit-icon-swords.webp') as Img,
  iconSkull: require('../../../assets/papercraft/summit-icon-skull.webp') as Img,
  iconQuestion: require('../../../assets/papercraft/summit-icon-question.webp') as Img,
  iconCampfire: require('../../../assets/papercraft/summit-icon-campfire.webp') as Img,
  iconVault: require('../../../assets/papercraft/summit-icon-vault.webp') as Img,
  iconCoin: require('../../../assets/papercraft/summit-icon-coin.webp') as Img,
} as const;

export type Nb3SummitAssetKey = keyof typeof NB3_SUMMIT_ASSETS;
export type SummitTileTone = 'battle' | 'active' | 'elite' | 'locked' | 'event' | 'campfire' | 'treasure' | 'shop';
export type SummitRoomIconKey = 'swords' | 'skull' | 'question' | 'campfire' | 'vault' | 'coin';

export const SUMMIT_TILE_ASSETS: Readonly<Record<SummitTileTone, Img>> = {
  battle: NB3_SUMMIT_ASSETS.tileBattle, active: NB3_SUMMIT_ASSETS.tileActive,
  elite: NB3_SUMMIT_ASSETS.tileElite, locked: NB3_SUMMIT_ASSETS.tileLocked,
  event: NB3_SUMMIT_ASSETS.tileEvent, campfire: NB3_SUMMIT_ASSETS.tileCampfire,
  treasure: NB3_SUMMIT_ASSETS.tileTreasure, shop: NB3_SUMMIT_ASSETS.tileShop,
};

export const SUMMIT_ROOM_ICON_ASSETS: Readonly<Record<SummitRoomIconKey, Img>> = {
  swords: NB3_SUMMIT_ASSETS.iconSwords, skull: NB3_SUMMIT_ASSETS.iconSkull,
  question: NB3_SUMMIT_ASSETS.iconQuestion, campfire: NB3_SUMMIT_ASSETS.iconCampfire,
  vault: NB3_SUMMIT_ASSETS.iconVault, coin: NB3_SUMMIT_ASSETS.iconCoin,
};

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

export const NB3_SUMMIT_SLICES = {
  hubBg: ns(26, 26, 26, 26, 14, 14, 14, 14),
  hubCtaGold: ns(27, 45, 34, 45, 11, 18, 14, 18),
  ascCard: ns(28, 34, 31, 34, 11, 14, 13, 14),
  gearRibbon: ns(17, 46, 20, 24, 7, 20, 8, 10),
  tabActive: ns(28, 30, 8, 30, 12, 14, 3, 14),
  tabInactive: ns(28, 30, 8, 30, 12, 14, 3, 14),
  ranksGold: ns(27, 40, 29, 40, 11, 16, 12, 16),
  briefingFrame: ns(46, 45, 46, 45, 24, 23, 24, 23),
  parryCard: ns(32, 80, 35, 80, 13, 32, 14, 32),
  trickStrip: ns(31, 70, 28, 70, 13, 28, 12, 28),
  ribbonTeal: ns(15, 34, 22, 40, 6, 14, 9, 17),
  actRibbon: ns(26, 70, 26, 100, 11, 28, 11, 42),
  roomTile: ns(37, 40, 40, 40, 15, 16, 16, 16),
} as const satisfies Record<string, SummitSliceSpec>;
