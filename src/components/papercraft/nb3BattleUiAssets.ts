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
  // Outer kraft cardboard clipboard shell with subtly fanned paper pages (480×525)
  briefingClipboardShell: {
    slice: { top: 54, right: 54, bottom: 57, left: 54 },
    edgeWidth: { top: 24, right: 24, bottom: 26, left: 24 },
  },
  // Inner stitched warm cream cardstock folder sheet (476×478)
  briefingSheetCream: {
    slice: { top: 55, right: 55, bottom: 58, left: 55 },
    edgeWidth: { top: 22, right: 22, bottom: 24, left: 22 },
  },
  // Sage briefing header card — top-left inset keeps diagonal pastel-plaid washi tape 100% undistorted (519×399)
  briefingHeaderSage: {
    slice: { top: 105, right: 43, bottom: 55, left: 142 },
    edgeWidth: { top: 44, right: 18, bottom: 22, left: 58 },
  },
  // Weapon carousel cream cardstock tile (229×231)
  briefingWeaponCard: {
    slice: { top: 40, right: 40, bottom: 44, left: 40 },
    edgeWidth: { top: 16, right: 16, bottom: 18, left: 16 },
  },
  // Selected double-framed kraft/cream stitched weapon tile (225×226)
  briefingWeaponCardSelected: {
    slice: { top: 45, right: 45, bottom: 49, left: 45 },
    edgeWidth: { top: 18, right: 18, bottom: 20, left: 18 },
  },
  // Warm cream Star Goal / Lesson module paper card (400×252)
  briefingGoalCard: {
    slice: { top: 37, right: 38, bottom: 42, left: 38 },
    edgeWidth: { top: 15, right: 15, bottom: 17, left: 15 },
  },
  // Warm golden-amber hand-torn deckled banner (683×126)
  briefingTornGold: {
    slice: { top: 34, right: 45, bottom: 37, left: 45 },
    edgeWidth: { top: 14, right: 18, bottom: 15, left: 18 },
  },
  // Stitched cream swallowtail notched rule strip (622×98)
  briefingRulesRibbon: {
    slice: { top: 27, right: 65, bottom: 30, left: 65 },
    edgeWidth: { top: 11, right: 26, bottom: 12, left: 26 },
  },
  // Chamfered hexagonal golden FIGHT! plaque with flanking 4-point paper sparkles (563×151)
  briefingFightPlaque: {
    slice: { top: 37, right: 150, bottom: 41, left: 150 },
    edgeWidth: { top: 15, right: 60, bottom: 17, left: 60 },
  },
  // Wide stapled sunny-gold FIGHT! ribbon on kraft backing with silver wire staples (611×124)
  briefingFightStapled: {
    slice: { top: 32, right: 75, bottom: 36, left: 75 },
    edgeWidth: { top: 13, right: 30, bottom: 15, left: 30 },
  },
  // Recessed kraft cardboard rounded HP bar trough frame (516×60)
  battleHpFrame: {
    slice: { top: 19, right: 38, bottom: 20, left: 38 },
    edgeWidth: { top: 8, right: 15, bottom: 8, left: 15 },
  },
  // Warm cream fibrous cardstock rounded HUD capsule pill (369×68)
  battleHudPill: {
    slice: { top: 21, right: 45, bottom: 24, left: 45 },
    edgeWidth: { top: 9, right: 18, bottom: 10, left: 18 },
  },
};
