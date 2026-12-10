import type { ImageSourcePropType } from 'react-native';
import type { NineSliceInsets } from './NineSlicePlate';

/**
 * Nano Banana 3 (`gemini-nano-banana-3`) extracted & layered papercraft WebP assets
 * for Level Briefing (`02-level-briefing`), Weapon Belt (`03-weapon-belt`),
 * Battle HUD (`07-battle`), and Reward Theater (`08-reward-theater`).
 *
 * Every entry is a static `require(...)` so Metro bundles them cleanly across Web, iOS,
 * Android, and Jest with zero external URLs and zero runtime network fetches.
 */
export const NB3_BATTLE_UI_ASSETS = {
  // Reward Theater (08-reward-theater) — full-canvas registered 9:16 layers + 2-tier pedestal
  theaterBg: require('../../../assets/papercraft/theater-bg.webp') as ImageSourcePropType,
  theaterCurtains: require('../../../assets/papercraft/theater-curtains.webp') as ImageSourcePropType,
  theaterStars: require('../../../assets/papercraft/theater-stars.webp') as ImageSourcePropType,
  theaterPedestal: require('../../../assets/papercraft/theater-pedestal.webp') as ImageSourcePropType,

  // Briefing & Weapon Belt (02-level-briefing, 03-weapon-belt) — clipboard, sheets & cards
  briefingClipboardShell: require('../../../assets/papercraft/briefing-clipboard-shell.webp') as ImageSourcePropType,
  briefingSheetCream: require('../../../assets/papercraft/briefing-sheet-cream.webp') as ImageSourcePropType,
  briefingHeaderSage: require('../../../assets/papercraft/briefing-header-sage.webp') as ImageSourcePropType,
  briefingWeaponCard: require('../../../assets/papercraft/briefing-weapon-card.webp') as ImageSourcePropType,
  briefingWeaponCardSelected: require('../../../assets/papercraft/briefing-weapon-card-selected.webp') as ImageSourcePropType,
  briefingGoalCard: require('../../../assets/papercraft/briefing-goal-card.webp') as ImageSourcePropType,

  // Briefing & Weapon Belt — hand-torn banners, swallowtail strip & golden FIGHT CTAs
  briefingTornSky: require('../../../assets/papercraft/briefing-torn-sky.webp') as ImageSourcePropType,
  briefingTornGold: require('../../../assets/papercraft/briefing-torn-gold.webp') as ImageSourcePropType,
  briefingRulesRibbon: require('../../../assets/papercraft/briefing-rules-ribbon.webp') as ImageSourcePropType,
  briefingFightPlaque: require('../../../assets/papercraft/briefing-fight-plaque.webp') as ImageSourcePropType,
  briefingFightStapled: require('../../../assets/papercraft/briefing-fight-stapled.webp') as ImageSourcePropType,

  // Briefing & Battle — standalone papercraft chrome ornaments & buttons
  briefingTrophyPennant: require('../../../assets/papercraft/briefing-trophy-pennant.webp') as ImageSourcePropType,
  briefingTrophyMedal: require('../../../assets/papercraft/briefing-trophy-medal.webp') as ImageSourcePropType,
  briefingCloseBtn: require('../../../assets/papercraft/briefing-close-btn.webp') as ImageSourcePropType,
  battlePauseBtn: require('../../../assets/papercraft/battle-pause-btn.webp') as ImageSourcePropType,

  // Battle HUD (07-battle) — corrugated wooden tabletop apron, HP bar frame & cardstock pill
  battleStageApron: require('../../../assets/papercraft/battle-stage-apron.webp') as ImageSourcePropType,
  battleHpFrame: require('../../../assets/papercraft/battle-hp-frame.webp') as ImageSourcePropType,
  battleHudPill: require('../../../assets/papercraft/battle-hud-pill.webp') as ImageSourcePropType,
} as const;

export type Nb3BattleUiAssetKey = keyof typeof NB3_BATTLE_UI_ASSETS;

/** Measured natural pixel ratios & registered geometry from the packed NB3 Battle UI plates. */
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

export interface NineSlicePreset {
  slice: NineSliceInsets;
  edgeWidth: NineSliceInsets;
}

/** Exact verified source-pixel 9-slice insets & logical corner thicknesses for NB3 Battle UI plates. */
export const NB3_BATTLE_UI_SLICES: Readonly<{
  briefingClipboardShell: NineSlicePreset;
  briefingSheetCream: NineSlicePreset;
  briefingHeaderSage: NineSlicePreset;
  briefingWeaponCard: NineSlicePreset;
  briefingWeaponCardSelected: NineSlicePreset;
  briefingGoalCard: NineSlicePreset;
  briefingTornGold: NineSlicePreset;
  briefingRulesRibbon: NineSlicePreset;
  briefingFightPlaque: NineSlicePreset;
  briefingFightStapled: NineSlicePreset;
  battleHpFrame: NineSlicePreset;
  battleHudPill: NineSlicePreset;
}> = {
  // Outer kraft cardboard clipboard shell with subtly fanned paper pages (640×700)
  briefingClipboardShell: {
    slice: { top: 72, right: 72, bottom: 76, left: 72 },
    edgeWidth: { top: 24, right: 24, bottom: 26, left: 24 },
  },
  // Inner stitched warm cream cardstock folder sheet (640×643)
  briefingSheetCream: {
    slice: { top: 74, right: 74, bottom: 78, left: 74 },
    edgeWidth: { top: 22, right: 22, bottom: 24, left: 22 },
  },
  // Sage briefing header card — top-left inset keeps diagonal pastel-plaid washi tape 100% undistorted (680×522)
  briefingHeaderSage: {
    slice: { top: 138, right: 56, bottom: 72, left: 186 },
    edgeWidth: { top: 44, right: 18, bottom: 22, left: 58 },
  },
  // Weapon carousel cream cardstock tile (320×324)
  briefingWeaponCard: {
    slice: { top: 56, right: 56, bottom: 62, left: 56 },
    edgeWidth: { top: 16, right: 16, bottom: 18, left: 16 },
  },
  // Selected double-framed kraft/cream stitched weapon tile (320×322)
  briefingWeaponCardSelected: {
    slice: { top: 64, right: 64, bottom: 70, left: 64 },
    edgeWidth: { top: 18, right: 18, bottom: 20, left: 18 },
  },
  // Warm cream Star Goal / Lesson module paper card (512×323)
  briefingGoalCard: {
    slice: { top: 48, right: 48, bottom: 54, left: 48 },
    edgeWidth: { top: 15, right: 15, bottom: 17, left: 15 },
  },
  // Warm golden-amber hand-torn deckled banner (880×162)
  briefingTornGold: {
    slice: { top: 44, right: 58, bottom: 48, left: 58 },
    edgeWidth: { top: 14, right: 18, bottom: 15, left: 18 },
  },
  // Stitched cream swallowtail notched rule strip (880×138)
  briefingRulesRibbon: {
    slice: { top: 38, right: 92, bottom: 42, left: 92 },
    edgeWidth: { top: 11, right: 26, bottom: 12, left: 26 },
  },
  // Chamfered hexagonal golden FIGHT! plaque with flanking 4-point paper sparkles (840×226)
  briefingFightPlaque: {
    slice: { top: 56, right: 224, bottom: 62, left: 224 },
    edgeWidth: { top: 15, right: 60, bottom: 17, left: 60 },
  },
  // Wide stapled sunny-gold FIGHT! ribbon on kraft backing with silver wire staples (880×178)
  briefingFightStapled: {
    slice: { top: 46, right: 108, bottom: 52, left: 108 },
    edgeWidth: { top: 13, right: 30, bottom: 15, left: 30 },
  },
  // Recessed kraft cardboard rounded HP bar trough frame (880×103)
  battleHpFrame: {
    slice: { top: 32, right: 64, bottom: 34, left: 64 },
    edgeWidth: { top: 8, right: 15, bottom: 8, left: 15 },
  },
  // Warm cream fibrous cardstock rounded HUD capsule pill (640×117)
  battleHudPill: {
    slice: { top: 36, right: 78, bottom: 42, left: 78 },
    edgeWidth: { top: 9, right: 18, bottom: 10, left: 18 },
  },
};
