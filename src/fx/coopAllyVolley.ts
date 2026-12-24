/**
 * Co-Op Stage-Only Ally Attack Particle Volleys.
 */
import type { CharacterName } from '@/types';
import { MS } from '@/utils/motion';
import type { Anchors } from './anchors';
import { foeContactEdgeOf,hashBeatSeed } from './dopamineMax/beats';
import { EVENT_DOPAMINE_PROFILES,PASSIVE_DOPAMINE_PROFILES,type HeroLook } from './dopamineMax/eventProfiles';
import type { StageAllyVolleyPayload,WeaponVfxProfile } from './dopamineMax/types';
import { WEAPON_DOPAMINE_PROFILES } from './dopamineMax/weaponProfiles';
import type { Point,Rect } from './types';

export const ALLY_VOLLEY_LEAD_FLIGHT_MS = MS.quick;
export const ALLY_VOLLEY_MAX_FLIGHT_MS = 232;
export const ALLY_VOLLEY_IMPACT_TTL_MS = MS.quick;
export const ALLY_VOLLEY_LIFE_MS = 520;
export const MAX_CONCURRENT_ALLY_VOLLEYS = 12;

const VFX_LABEL_PREFIX = 'vfx:';
const MAX_VFX_LABEL_LEN = 80;

export interface CoopAllyVolley {
  id: string;
  allyPlayerId?: string;
  allyFighter?: CharacterName;
  allyName?: string;
  amount: number;
  isRainbow?: boolean;
  isBig?: boolean;
  vfxSource?: string;
  seed: number;
}

export const encodeCoopVfxLabel = (vfxSource?: string | null): string | undefined => {
  const trimmed = typeof vfxSource === 'string' ? vfxSource.trim() : '';
  if (!trimmed) return undefined;
  const raw = trimmed.startsWith(VFX_LABEL_PREFIX) ? trimmed : `${VFX_LABEL_PREFIX}${trimmed}`;
  return raw.length <= MAX_VFX_LABEL_LEN ? raw : raw.slice(0, MAX_VFX_LABEL_LEN);
};

export const decodeCoopVfxLabel = (label?: string | null): string | undefined => {
  const trimmed = typeof label === 'string' ? label.trim() : '';
  if (!trimmed.startsWith(VFX_LABEL_PREFIX)) return undefined;
  return trimmed.slice(VFX_LABEL_PREFIX.length).trim() || undefined;
};

const FIGHTER_PRIMARY_PASSIVE: Readonly<Record<CharacterName, HeroLook>> = {
  'Orange Tabby': 'scrappy', 'Sly Fox': 'hot_streak', Panda: 'last_stand', 'Emperor Penguin': 'deep_freeze',
  Corgi: 'fetch', Axolotl: 'tidal_counter', 'Cairn Turtle': 'living_monument', 'Ember Tiger': 'crucible_blaze',
  'Plump Pig': 'chromatic_ladder', 'Bandit Raccoon': 'counterfeit_stamp', 'Crafty Platypus': 'three_shell_finale',
  'Chill Capybara': 'voltaic_storm', 'Sleepy Sloth': 'coiled_ambush', 'March Hare': 'four_four_pocket', Monkey: 'third_card_crown',
};

/** What a teammate's hit looks like: their weapon, else a rainbow, else their hero. */
export const resolveCoopAllyProfile = (volley: Pick<CoopAllyVolley, 'vfxSource' | 'isRainbow' | 'allyFighter'>): WeaponVfxProfile => {
  const weapon = volley.vfxSource?.startsWith('weapon:') ? WEAPON_DOPAMINE_PROFILES[volley.vfxSource.slice(7)] : undefined;
  if (weapon) return weapon;
  if (volley.isRainbow) return EVENT_DOPAMINE_PROFILES.rainbow;
  const look = volley.allyFighter && FIGHTER_PRIMARY_PASSIVE[volley.allyFighter];
  return look ? PASSIVE_DOPAMINE_PROFILES[look] : EVENT_DOPAMINE_PROFILES.hit;
};

export const resolveCoopAllyAnchorRect = (anchors: Anchors, allyPlayerId?: string): Rect | null =>
  (allyPlayerId ? anchors.rect(`ally:${allyPlayerId}`) : null) ?? anchors.rect('ally');

export const buildCoopAllyStagePayload = (volley: CoopAllyVolley, anchors: Anchors): StageAllyVolleyPayload | null => {
  const allyRect = resolveCoopAllyAnchorRect(anchors, volley.allyPlayerId);
  const foeRect = anchors.rect('foe');
  if (!allyRect || !foeRect) return null;

  const boardRect = anchors.rect('board');
  const isRainbow = Boolean(volley.isRainbow || volley.vfxSource === 'event:rainbow');
  const isBig = Boolean(volley.isBig || isRainbow || volley.amount >= 40);
  const origin: Point = { x: allyRect.x + allyRect.w * 0.78, y: allyRect.y + allyRect.h * 0.38 };
  const stageTopY = Math.max(8, Math.min(allyRect.y, foeRect.y) - 18);
  const stageFloorY = Math.max(allyRect.y + allyRect.h, foeRect.y + foeRect.h) + 4;
  const boardBelowStage = Boolean(boardRect && boardRect.y > stageTopY + 24 && boardRect.x < foeRect.x + foeRect.w - 4);
  const stageBottomY = Math.max(stageTopY + 24, Math.min(stageFloorY, boardBelowStage && boardRect ? boardRect.y - 12 : stageFloorY));

  return {
    id: volley.id,
    profile: resolveCoopAllyProfile(volley),
    origin,
    target: foeContactEdgeOf(foeRect),
    stageTopY,
    stageBottomY,
    count: isRainbow ? 8 : isBig ? 7 : 5,
    isRainbow,
    isBig,
    leadFlightMs: ALLY_VOLLEY_LEAD_FLIGHT_MS,
    maxFlightMs: ALLY_VOLLEY_MAX_FLIGHT_MS,
    seed: volley.seed || hashBeatSeed(volley.id),
  };
};
