import { scheduleCriticalPapercraftWarmup } from './nb3Preload';

export { CRAFT_ICON_NAMES, CraftIcon, type CraftIconName, type CraftIconProps } from './CraftIcons';
export { PaperSurface, type PaperElevation, type PaperSurfaceProps, type PaperSurfaceTone } from './PaperSurface';
export { CorrugatedFrame, type CorrugatedFrameProps } from './CorrugatedFrame';
export { WashiTape, type WashiTapeProps, type WashiTapeVariant } from './WashiTape';
export { TornBanner, type TornBannerProps, type TornBannerTone } from './TornBanner';
export { PaperRibbon, type PaperRibbonProps, type PaperRibbonTone } from './PaperRibbon';
export { StitchedButton, type StitchedButtonProps, type StitchedButtonSize, type StitchedButtonVariant } from './StitchedButton';
export { PaperTitle, type PaperTitleProps, type PaperTitleSegment, type PaperTitleSize } from './PaperTitle';
export { ScallopedHeader, type ScallopedHeaderProps, type ScallopedHeaderTone } from './ScallopedHeader';
export { PAPER_STICKER_BORDER_COLOR, PAPER_STICKER_SHADOW_COLOR, PaperSticker, type PaperStickerProps } from './PaperSticker';
export { PAPER_STANDEE_CREASE_COLOR, PAPER_STANDEE_RIM_COLOR, PaperStandee, type PaperStandeeProps } from './PaperStandee';
export { NineSlicePlate, type NineSliceInsets, type NineSlicePlateProps } from './NineSlicePlate';
export { NB3_ASSETS, NB3_METRICS, NB3_SLICES } from './nb3Assets';
export { NB3_ENV_ASSETS, NB3_STAGE_BACKDROPS } from './nb3EnvAssets';
export {
  ItemArtIcon, NB3_ITEM_ICONS, NB3_PASSIVE_ICONS, NB3_WEAPON_ICONS, NB3_WEAPON_ICONS_HD, PassiveArtIcon,
  WEAPON_ART_SM_MAX_PX, WeaponArtIcon, getDisplayPixelRatio, resolveWeaponArtSource, selectWeaponArtTier,
  type ItemArtIconProps, type PassiveArtIconProps, type WeaponArtIconProps, type WeaponArtTier,
} from './nb3IconAssets';
export { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from './nb3BattleUiAssets';
export { NB3_HUB_ASSETS, NB3_HUB_SLICES } from './nb3HubAssets';
export { Nb3Image, type Nb3ImageProps } from './Nb3Image';
export {
  preloadCriticalPapercraftAssets, preloadNb3Source, preloadNb3Sources, scheduleCriticalPapercraftWarmup,
} from './nb3Preload';
export {
  CorrugatedStrip, PAPER_MULTIPLY_GRAIN_ASSETS, PAPER_TEXTURE_ASSETS, PaperTextureLayer, type CorrugatedStripProps,
  type PaperTextureKey, type PaperTextureLayerProps, type PaperTextureTone,
} from '@/utils/paperTextures';

scheduleCriticalPapercraftWarmup();
