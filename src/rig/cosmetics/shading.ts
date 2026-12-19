/**
 * Way 3 Storybook Matte Pastel Gouache Cosmetic Shading & Shape Helpers.
 *
 * Re-exports the upgraded matte gouache `makeTone`, `makePlushOrb`, `rim`, `darken`,
 * `lighten`, `castShadow`, and socket fit builders from `../shapeDsl`, alongside
 * canonical warm storybook ink & dry-brush tokens so every cosmetic slot shares one
 * cohesive painterly finish with NB3 alien standees (`ref-01..02`).
 */
export * from '../shapeDsl';
export { STORYBOOK_INK, STORYBOOK_INK_DEEP } from '@/theme/storybookArtTokens';
export {
  MATTE_CREAM_HIGHLIGHT as STORYBOOK_MATTE_HIGHLIGHT,
  makeTone as makeMatteGouacheTone,
  makePlushOrb as makeMattePlushOrb,
  rim as matteRim,
} from '../shapeDsl';
