import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

export type { NineSlicePreset };
type Img = ImageSourcePropType;

export const NB3_HUB_ASSETS = {
  wardrobeShadowboxFrame: require('../../../assets/papercraft/hub-wardrobe-shadowbox-frame.webp') as Img,
  wardrobeStageArctic: require('../../../assets/papercraft/hub-wardrobe-stage-arctic.webp') as Img,
  wardrobeStageBoutique: require('../../../assets/papercraft/hub-wardrobe-stage-boutique.webp') as Img,
  wardrobeHeaderGold: require('../../../assets/papercraft/hub-wardrobe-header-gold.webp') as Img,
  wardrobeSwatchTray: require('../../../assets/papercraft/hub-wardrobe-swatch-tray.webp') as Img,
  campAwningBackdrop: require('../../../assets/papercraft/hub-camp-awning-backdrop.webp') as Img,
  cardEquipped: require('../../../assets/papercraft/hub-card-equipped.webp') as Img,
  cardLocked: require('../../../assets/papercraft/hub-card-locked.webp') as Img,
  cardCream: require('../../../assets/papercraft/hub-card-cream.webp') as Img,
  pillGold: require('../../../assets/papercraft/hub-pill-gold.webp') as Img,
  pillTeal: require('../../../assets/papercraft/hub-pill-teal.webp') as Img,
  tabGold: require('../../../assets/papercraft/hub-tab-gold.webp') as Img,
  tabDark: require('../../../assets/papercraft/hub-tab-dark.webp') as Img,
  /** The back wall and the sign of the Shop. */
  stallPlanks: require('../../../assets/papercraft/battle-stage-apron.webp') as Img,
  stallSign: require('../../../assets/papercraft/hub-workbench-header.webp') as Img,
  ribbonNewRed: require('../../../assets/papercraft/hub-ribbon-new-red.webp') as Img,
} as const;

export const NB3_HUB_SLICES = {
  wardrobeHeaderGold: ns(30, 38, 33, 38, 12, 16, 14, 16),
  wardrobeSwatchTray: ns(22, 57, 25, 57, 9, 24, 10, 24),
  cardEquipped: ns(29, 29, 32, 29, 12, 12, 13, 12),
  cardLocked: ns(29, 29, 32, 29, 12, 12, 13, 12),
  cardCream: ns(30, 30, 33, 30, 12, 12, 13, 12),
  pillGold: ns(23, 31, 25, 31, 9, 13, 10, 13),
  pillTeal: ns(23, 31, 25, 31, 9, 13, 10, 13),
  tabGold: ns(25, 45, 10, 45, 11, 18, 4, 18),
  tabDark: ns(25, 45, 10, 45, 11, 18, 4, 18),
  stallSign: ns(36, 40, 40, 40, 13, 14, 14, 14),
  ribbonNewRed: ns(12, 28, 14, 34, 5, 10, 6, 13),
} as const satisfies Record<string, NineSlicePreset>;
