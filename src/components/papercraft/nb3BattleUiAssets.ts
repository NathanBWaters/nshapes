import type { ImageSourcePropType } from 'react-native';
import { ns, type NineSlicePreset } from './NineSlicePlate';

export type { NineSlicePreset };
type Img = ImageSourcePropType;

export const NB3_BATTLE_UI_ASSETS = {
  theaterBg: require('../../../assets/papercraft/theater-bg.webp') as Img,
  theaterCurtains: require('../../../assets/papercraft/theater-curtains.webp') as Img,
  theaterStars: require('../../../assets/papercraft/theater-stars.webp') as Img,
  theaterPedestal: require('../../../assets/papercraft/theater-pedestal.webp') as Img,
  briefingClipboardShell: require('../../../assets/papercraft/briefing-clipboard-shell.webp') as Img,
  briefingSheetCream: require('../../../assets/papercraft/briefing-sheet-cream.webp') as Img,
  briefingHeaderSage: require('../../../assets/papercraft/briefing-header-sage.webp') as Img,
  briefingWeaponCard: require('../../../assets/papercraft/briefing-weapon-card.webp') as Img,
  briefingWeaponCardSelected: require('../../../assets/papercraft/briefing-weapon-card-selected.webp') as Img,
  briefingGoalCard: require('../../../assets/papercraft/briefing-goal-card.webp') as Img,
  briefingTornSky: require('../../../assets/papercraft/briefing-torn-sky.webp') as Img,
  briefingTornGold: require('../../../assets/papercraft/briefing-torn-gold.webp') as Img,
  briefingRulesRibbon: require('../../../assets/papercraft/briefing-rules-ribbon.webp') as Img,
  briefingFightPlaque: require('../../../assets/papercraft/briefing-fight-plaque.webp') as Img,
  briefingFightStapled: require('../../../assets/papercraft/briefing-fight-stapled.webp') as Img,
  briefingTrophyPennant: require('../../../assets/papercraft/briefing-trophy-pennant.webp') as Img,
  briefingTrophyMedal: require('../../../assets/papercraft/briefing-trophy-medal.webp') as Img,
  briefingCloseBtn: require('../../../assets/papercraft/briefing-close-btn.webp') as Img,
  battlePauseBtn: require('../../../assets/papercraft/battle-pause-btn.webp') as Img,
  battleStageApron: require('../../../assets/papercraft/battle-stage-apron.webp') as Img,
  battleHpFrame: require('../../../assets/papercraft/battle-hp-frame.webp') as Img,
  battleHudPill: require('../../../assets/papercraft/battle-hud-pill.webp') as Img,
} as const;

export type Nb3BattleUiAssetKey = keyof typeof NB3_BATTLE_UI_ASSETS;

export const NB3_BATTLE_UI_METRICS = {
  theaterBgAspect: 768 / 1365,
  theaterCurtainsHeightPct: 56.5,
  theaterPedestalAspect: 640 / 247,
  briefingTrophyPennantAspect: 150 / 192,
  briefingTrophyMedalAspect: 189 / 192,
  briefingFightPlaqueAspect: 840 / 226,
  briefingFightStapledAspect: 880 / 178,
  battleStageApronAspect: 960 / 240,
} as const;

export const NB3_BATTLE_UI_SLICES = {
  briefingClipboardShell: ns(54, 54, 57, 54, 24, 24, 26, 24),
  briefingSheetCream: ns(55, 55, 58, 55, 22, 22, 24, 22),
  briefingHeaderSage: ns(105, 43, 55, 142, 44, 18, 22, 58),
  briefingWeaponCard: ns(40, 40, 44, 40, 16, 16, 18, 16),
  briefingWeaponCardSelected: ns(45, 45, 49, 45, 18, 18, 20, 18),
  briefingGoalCard: ns(37, 38, 42, 38, 15, 15, 17, 15),
  briefingTornGold: ns(34, 45, 37, 45, 14, 18, 15, 18),
  briefingRulesRibbon: ns(27, 65, 30, 65, 11, 26, 12, 26),
  briefingFightPlaque: ns(37, 150, 41, 150, 15, 60, 17, 60),
  briefingFightStapled: ns(32, 75, 36, 75, 13, 30, 15, 30),
  battleHpFrame: ns(19, 38, 20, 38, 8, 15, 8, 15),
  battleHudPill: ns(21, 45, 24, 45, 9, 18, 10, 18),
} as const satisfies Record<string, NineSlicePreset>;
