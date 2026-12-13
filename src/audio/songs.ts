/**
 * Songs are text. One theme melody, many arrangements.
 * Derives canonical melodies & arrangements from FACTORY_AUDIO_CONFIG to stay single-source.
 */
import { FACTORY_AUDIO_CONFIG, getActiveAudioConfig, type ArrangementConfig, type MelodiesConfig } from './config';
import type { Arrangement, ArrangementStyle } from './types';

export type { Arrangement, ArrangementStyle };

const bars = (text: string): string[] => text.trim().split(/\s+/).filter((t) => t !== '|');

const toArrangement = (c: ArrangementConfig): Arrangement => ({
  bpm: c.bpm, leadDuty: c.leadDuty, leadOctave: c.leadOctave, leadVibrato: c.leadVibrato, leadVol: c.leadVol,
  bass: [...c.bass], bassOctave: c.bassOctave, drums: [...c.drums],
  arp: c.arp, arpDuty: c.arpDuty, useB: c.useB, sectionB: c.sectionB, style: c.style,
});

const melodyCache = new Map<string, { raw: string; tokens: string[] }>();

/** Parse a melody string from live AudioConfig (padded/truncated cleanly to `expectedLen` steps). */
export const getActiveMelody = (key: keyof MelodiesConfig): string[] => {
  const raw = getActiveAudioConfig().melodies[key];
  const expected = key === 'introPickup' ? 16 : 128;
  const hit = melodyCache.get(key);
  if (hit && hit.raw === raw) return hit.tokens;
  const parsed = bars(raw);
  const tokens: string[] = new Array(expected);
  for (let i = 0; i < expected; i++) tokens[i] = parsed[i] ?? '.';
  melodyCache.set(key, { raw, tokens });
  return tokens;
};

const arrangementCache = new WeakMap<object, Arrangement & { enabled: boolean }>();

/** Resolve live arrangement parameters from AudioConfig (cached per config object). */
export const getActiveArrangement = (name: string): Arrangement & { enabled: boolean } => {
  const cfgArr = getActiveAudioConfig().arrangements[name];
  if (cfgArr) {
    const hit = arrangementCache.get(cfgArr);
    if (hit) return hit;
    const built: Arrangement & { enabled: boolean } = { ...toArrangement(cfgArr), enabled: cfgArr.enabled };
    arrangementCache.set(cfgArr, built);
    return built;
  }
  const base = ARRANGEMENTS[name] ?? ARRANGEMENTS.map;
  return { ...base, enabled: true };
};

export const INTRO_PICKUP = bars(FACTORY_AUDIO_CONFIG.melodies.introPickup);
export const THEME = bars(FACTORY_AUDIO_CONFIG.melodies.theme);
export const THEME_B = bars(FACTORY_AUDIO_CONFIG.melodies.themeB);
export const THEME_BATTLE_B = bars(FACTORY_AUDIO_CONFIG.melodies.themeBattleB);

export const ARRANGEMENTS: Record<string, Arrangement> = Object.fromEntries(
  Object.entries(FACTORY_AUDIO_CONFIG.arrangements).map(([name, cfg]) => [name, toArrangement(cfg)])
);
