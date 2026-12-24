/** Evolution id (`weapon:name`) → the theme built on that weapon's voice (cached, with live AudioConfig overrides). */
import { getActiveAudioConfig } from './config';
import { evolutionTheme, type EvolutionTheme } from './voices';

const cache = new Map<string, EvolutionTheme>();

export const baseThemeOf = (evoId: string): EvolutionTheme => {
  const hit = cache.get(evoId);
  if (hit) return hit;
  const theme = evolutionTheme(evoId, evoId.split(':')[0]);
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

/** The evolution the sound studio tries things out with. */
export const SAMPLE_EVOLUTION = 'blast-powder:solo';
