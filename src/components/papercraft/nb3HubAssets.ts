import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

export type { NineSlicePreset };
type Img = ImageSourcePropType;

export const NB3_HUB_ASSETS = {
  lbHeaderGold: require('../../../assets/papercraft/hub-lb-header-gold.webp') as Img,
  lbFooterRiveted: require('../../../assets/papercraft/hub-lb-footer-riveted.webp') as Img,
  lbCodeTape: require('../../../assets/papercraft/hub-lb-code-tape.webp') as Img,
  lbTrophy: require('../../../assets/papercraft/hub-lb-trophy.webp') as Img,
  lbMedal1: require('../../../assets/papercraft/hub-lb-medal-1.webp') as Img,
  lbMedal2: require('../../../assets/papercraft/hub-lb-medal-2.webp') as Img,
  lbMedal3: require('../../../assets/papercraft/hub-lb-medal-3.webp') as Img,
  wardrobeShadowboxFrame: require('../../../assets/papercraft/hub-wardrobe-shadowbox-frame.webp') as Img,
  wardrobeStageArctic: require('../../../assets/papercraft/hub-wardrobe-stage-arctic.webp') as Img,
  wardrobeStageBoutique: require('../../../assets/papercraft/hub-wardrobe-stage-boutique.webp') as Img,
  wardrobeHeaderGold: require('../../../assets/papercraft/hub-wardrobe-header-gold.webp') as Img,
  wardrobeSwatchTray: require('../../../assets/papercraft/hub-wardrobe-swatch-tray.webp') as Img,
  campAwningBackdrop: require('../../../assets/papercraft/hub-camp-awning-backdrop.webp') as Img,
  campCorkboardBg: require('../../../assets/papercraft/hub-camp-corkboard-bg.webp') as Img,
  workbenchHeader: require('../../../assets/papercraft/hub-workbench-header.webp') as Img,
  brassPin: require('../../../assets/papercraft/hub-brass-pin.webp') as Img,
  cardCream: require('../../../assets/papercraft/hub-card-cream.webp') as Img,
  cardEquipped: require('../../../assets/papercraft/hub-card-equipped.webp') as Img,
  cardLocked: require('../../../assets/papercraft/hub-card-locked.webp') as Img,
  pillGold: require('../../../assets/papercraft/hub-pill-gold.webp') as Img,
  pillTeal: require('../../../assets/papercraft/hub-pill-teal.webp') as Img,
  tabGold: require('../../../assets/papercraft/hub-tab-gold.webp') as Img,
  tabDark: require('../../../assets/papercraft/hub-tab-dark.webp') as Img,
  ribbonNewRed: require('../../../assets/papercraft/hub-ribbon-new-red.webp') as Img,
} as const;

export type Nb3HubAssetKey = keyof typeof NB3_HUB_ASSETS;

export const NB3_HUB_METRICS = {
  wardrobeShadowboxAspect: 1,
  wardrobeShadowboxWindow: { leftPct: 15.1, rightPct: 15.1, topPct: 17.4, bottomPct: 17.1 },
  wardrobeBoutiqueInsetPct: 11.5,
  campAwningAspect: 960 / 540,
  campCorkboardAspect: 600 / 800,
  lbHeaderAspect: 960 / 160,
  lbFooterAspect: 960 / 199,
  ribbonNewAspect: 360 / 138,
  brassPinAspect: 65 / 72,
} as const;

export const NB3_HUB_SLICES = {
  lbHeaderGold: ns(34, 45, 39, 45, 15, 18, 17, 18),
  lbFooterRiveted: ns(44, 55, 46, 55, 18, 22, 19, 22),
  lbCodeTape: ns(18, 60, 19, 60, 8, 24, 8, 24),
  wardrobeHeaderGold: ns(30, 38, 33, 38, 12, 16, 14, 16),
  wardrobeSwatchTray: ns(22, 57, 25, 57, 9, 24, 10, 24),
  workbenchHeader: ns(44, 48, 45, 48, 18, 20, 18, 20),
  cardCream: ns(30, 30, 33, 30, 12, 12, 13, 12),
  cardEquipped: ns(29, 29, 32, 29, 12, 12, 13, 12),
  cardLocked: ns(29, 29, 32, 29, 12, 12, 13, 12),
  pillGold: ns(23, 31, 25, 31, 9, 13, 10, 13),
  pillTeal: ns(23, 31, 25, 31, 9, 13, 10, 13),
  tabGold: ns(25, 45, 10, 45, 11, 18, 4, 18),
  tabDark: ns(25, 45, 10, 45, 11, 18, 4, 18),
  ribbonNewRed: ns(12, 28, 14, 34, 5, 10, 6, 13),
} as const satisfies Record<string, NineSlicePreset>;
