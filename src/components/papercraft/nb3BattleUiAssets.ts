import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

export type { NineSlicePreset };
type Img = ImageSourcePropType;

export const NB3_BATTLE_UI_ASSETS = {
  briefingSheetCream: require('../../../assets/papercraft/briefing-sheet-cream.webp') as Img,
  briefingTornSky: require('../../../assets/papercraft/briefing-torn-sky.webp') as Img,
  briefingTornGold: require('../../../assets/papercraft/briefing-torn-gold.webp') as Img,
  briefingCloseBtn: require('../../../assets/papercraft/briefing-close-btn.webp') as Img,
  battleHpFrame: require('../../../assets/papercraft/battle-hp-frame.webp') as Img,
} as const;

export const NB3_BATTLE_UI_SLICES = {
  briefingSheetCream: ns(55, 55, 58, 55, 22, 22, 24, 22),
  briefingTornGold: ns(34, 45, 37, 45, 14, 18, 15, 18),
  battleHpFrame: ns(19, 38, 20, 38, 8, 15, 8, 15),
} as const satisfies Record<string, NineSlicePreset>;
