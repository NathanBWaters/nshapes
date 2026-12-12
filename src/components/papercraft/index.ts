/**
 * TrioEvo Papercraft × Cel-Shaded Anime Component Library
 *
 * Reusable cross-platform (Web + iOS + Android + Jest) papercraft primitives
 * built over `PAPER` color tokens (`@/utils/colors`) and seamless procedural
 * craft textures (`@/utils/paperTextures`).
 */

import { scheduleCriticalPapercraftWarmup } from './nb3Preload';

export {
  CRAFT_ICON_NAMES,
  CraftIcon,
  type CraftIconName,
  type CraftIconProps,
} from './CraftIcons';

export {
  PaperSurface,
  type PaperElevation,
  type PaperSurfaceProps,
  type PaperSurfaceTone,
} from './PaperSurface';

export { CorrugatedFrame, type CorrugatedFrameProps } from './CorrugatedFrame';

export {
  CorrugatedPedestal,
  type CorrugatedPedestalProps,
  type CorrugatedPedestalVariant,
} from './CorrugatedPedestal';

export { CardboardShadowbox, type CardboardShadowboxProps } from './CardboardShadowbox';

export { ManilaTabs, type ManilaTabItem, type ManilaTabsProps } from './ManilaTabs';

export { WashiTape, type WashiTapeProps, type WashiTapeVariant } from './WashiTape';

export { TornBanner, type TornBannerProps, type TornBannerTone } from './TornBanner';

export { PaperRibbon, type PaperRibbonProps, type PaperRibbonTone } from './PaperRibbon';

export {
  StitchedButton,
  type StitchedButtonProps,
  type StitchedButtonSize,
  type StitchedButtonVariant,
} from './StitchedButton';

export {
  PaperTitle,
  type PaperTitleProps,
  type PaperTitleSegment,
  type PaperTitleSize,
} from './PaperTitle';

export {
  TheaterCurtain,
  TheaterPedestal,
  type TheaterCurtainProps,
  type TheaterPedestalProps,
} from './TheaterCurtain';

export { PaperSlider, type PaperSliderProps } from './PaperSlider';

export {
  ScallopedHeader,
  type ScallopedHeaderProps,
  type ScallopedHeaderTone,
} from './ScallopedHeader';

export {
  PAPER_STICKER_BORDER_COLOR,
  PAPER_STICKER_SHADOW_COLOR,
  PaperSticker,
  buildPaperStickerWebFilter,
  type PaperStickerProps,
} from './PaperSticker';

export {
  PAPER_STANDEE_CREASE_COLOR,
  PAPER_STANDEE_RIM_COLOR,
  PaperStandee,
  type PaperStandeeProps,
} from './PaperStandee';

export {
  NineSlicePlate,
  type NineSliceInsets,
  type NineSlicePlateProps,
} from './NineSlicePlate';

export {
  NB3_ASSETS,
  NB3_METRICS,
  NB3_SLICES,
  type Nb3AssetKey,
} from './nb3Assets';

export {
  NB3_BIOME_MAP_LAYERS,
  NB3_ENV_ASSETS,
  NB3_ENV_METRICS,
  NB3_STAGE_BACKDROPS,
  type Nb3BiomeMapBundle,
  type Nb3EnvAssetKey,
} from './nb3EnvAssets';

export {
  NB3_PASSIVE_ICONS,
  NB3_UNLOCK_ICONS,
  NB3_WEAPON_ICONS,
  NB3_WEAPON_ICONS_HD,
  PassiveArtIcon,
  WEAPON_ART_HD_MAX_PX,
  WEAPON_ART_HD_MIN_PX,
  WEAPON_ART_SM_MAX_PX,
  WeaponArtIcon,
  getDisplayPixelRatio,
  preloadWeaponArt,
  resolveWeaponArtSource,
  selectWeaponArtTier,
  type Nb3UnlockIconKey,
  type PassiveArtIconProps,
  type WeaponArtIconProps,
  type WeaponArtTier,
} from './nb3IconAssets';

export {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_METRICS,
  NB3_BATTLE_UI_SLICES,
  type Nb3BattleUiAssetKey,
} from './nb3BattleUiAssets';

export {
  NB3_SUMMIT_ASSETS,
  NB3_SUMMIT_METRICS,
  NB3_SUMMIT_SLICES,
  SUMMIT_ROOM_ICON_ASSETS,
  SUMMIT_TILE_ASSETS,
  type Nb3SummitAssetKey,
  type SummitRoomIconKey,
  type SummitSliceSpec,
  type SummitTileTone,
} from './nb3SummitAssets';

export {
  NB3_HUB_ASSETS,
  NB3_HUB_METRICS,
  NB3_HUB_SLICES,
  type Nb3HubAssetKey,
} from './nb3HubAssets';

export { Nb3Image, type Nb3ImageProps } from './Nb3Image';

export {
  preloadCriticalPapercraftAssets,
  preloadNb3Source,
  preloadNb3Sources,
  scheduleCriticalPapercraftWarmup,
} from './nb3Preload';

export {
  CorrugatedStrip,
  PAPER_MULTIPLY_GRAIN_ASSETS,
  PAPER_TEXTURE_ASSETS,
  PAPER_TEXTURE_BASE_HEX,
  PaperTextureLayer,
  type CorrugatedStripProps,
  type PaperTextureKey,
  type PaperTextureLayerProps,
  type PaperTextureTone,
} from '@/utils/paperTextures';

// Schedule a one-time post-paint idle warm-up for paper textures & shared UI chrome on Web
// so buttons, panels, and modals paint on Frame 1 with zero blank pop-in.
scheduleCriticalPapercraftWarmup();
