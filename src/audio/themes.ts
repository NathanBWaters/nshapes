/** Evolution id → its weapon-anchored evolution theme, from the 192-evolution catalog (cached, with live AudioConfig overrides). */
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { getActiveAudioConfig } from './config';
import { evolutionTheme, type EvolutionTheme, type EvolutionVariantIndex } from './voices';

const cache = new Map<string, EvolutionTheme>();

export const baseThemeOf = (evoId: string): EvolutionTheme => {
  const hit = cache.get(evoId);
  if (hit) return hit;
  const evo = getWeaponEvolution(evoId);
  const weaponId = evo?.weaponId ?? (evoId.includes(':') ? evoId.slice(0, evoId.indexOf(':')) : evoId);
  const variantIndex: EvolutionVariantIndex = evo?.slotIndex ?? 0;
  const theme = evolutionTheme(evoId, weaponId, variantIndex);
  cache.set(evoId, theme);
  return theme;
};

export const themeOf = (evoId: string): EvolutionTheme => {
  const base = baseThemeOf(evoId);
  const ov = getActiveAudioConfig().evolutions.overrides[evoId];
  if (!ov) return base;
  return {
    ...base,
    lift: ov.lift ?? base.lift,
    brighten: ov.brighten ?? base.brighten,
    groove: ov.groove ?? base.groove,
    fanfare: ov.fanfare && ov.fanfare.length > 0 ? ov.fanfare : base.fanfare,
    insts: [ov.leadInst ?? base.insts[0], ov.companionInst ?? base.insts[1]],
  };
};

export const EVOLUTION_IDS: string[] = WEAPON_EVOLUTIONS.map(e => e.id);
/** Back-compat alias kept for console debug helpers (`src/audio/index.ts`). */
export const RECIPE_IDS: string[] = EVOLUTION_IDS;
