/**
 * Co-Op Stage-Only Ally Attack Particle Volleys.
 */
import type { CharacterName } from '@/types';
import { MS, type HitKind } from '@/utils/motion';
import { FIGHTERS } from '../data/fighters';
import type { RunEvent, RunEventType, RunState } from '../types';
import type { Anchors } from './anchors';
import {
  EVENT_DOPAMINE_PROFILES,
  foeContactEdgeOf,
  hashBeatSeed,
  PASSIVE_DOPAMINE_PROFILES,
  resolveBeatDopamineProfile,
  WEAPON_DOPAMINE_PROFILES,
  type StageAllyVolleyPayload,
  type WeaponVfxProfile,
} from './dopamineMax';
import type { Point, Rect } from './types';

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
  parryKind?: 'parry' | 'perfect_parry';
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

const normalizeFollowUpRef = (ref?: string | null): string | undefined => {
  const base = ref?.split('#')[0]?.trim();
  if (!base) return undefined;
  if (base.startsWith('evo:') || base.startsWith('weapon:') || base.startsWith('passive:')) return base;
  if (base.startsWith('node:')) return `passive:${base.slice(5)}`;
  const held = /^w\d+:(.+)$/.exec(base);
  return held?.[1] ? `weapon:${held[1]}` : undefined;
};

export const pickOutboundCoopVfxSource = (run: Pick<RunState, 'lastSetIgnition' | 'fighter'>, matchDelta: number): string | undefined => {
  const ignition = matchDelta > 0 ? run.lastSetIgnition : null;
  if (!ignition) return undefined;
  if (ignition.followUps?.length) {
    let bestToken: string | undefined;
    let bestAmt = -1;
    for (const item of ignition.followUps) {
      const token = item.causedByEvoId ? `evo:${item.causedByEvoId}` : normalizeFollowUpRef(item.sourceRef);
      const amt = Number.isFinite(item.amount) ? item.amount : 0;
      if (token && amt > bestAmt) { bestAmt = amt; bestToken = token; }
    }
    if (bestToken) return bestToken;
  }
  if (ignition.math.rainbow) return 'event:rainbow';
  if (ignition.parryKind === 'perfect') return 'event:perfect_parry';
  if (ignition.parryKind === 'parry') return 'event:parry';
  const badgeWeapon = Object.keys(ignition.beltBadges ?? {}).find(id => id in WEAPON_DOPAMINE_PROFILES);
  return badgeWeapon ? `weapon:${badgeWeapon}` : undefined;
};

const FIGHTER_PRIMARY_PASSIVE_PREF: Readonly<Partial<Record<CharacterName, string>>> = {
  'Orange Tabby': 'scrappy', 'Sly Fox': 'hot_streak', Panda: 'last_stand', 'Emperor Penguin': 'deep_freeze',
  Corgi: 'fetch', Axolotl: 'tidal_counter', 'Cairn Turtle': 'living_monument', 'Ember Tiger': 'crucible_blaze',
  'Plump Pig': 'chromatic_ladder', 'Bandit Raccoon': 'counterfeit_stamp', 'Crafty Platypus': 'three_shell_finale',
  'Chill Capybara': 'voltaic_storm', 'Sleepy Sloth': 'coiled_ambush', 'March Hare': 'four_four_pocket', Monkey: 'third_card_crown',
};

const syntheticEvent = (type: RunEventType, source?: string): RunEvent => ({ id: 0, type, ...(source ? { source } : {}) });

export const resolveCoopAllyProfile = (
  volley: Pick<CoopAllyVolley, 'vfxSource' | 'isRainbow' | 'parryKind' | 'allyFighter'>
): WeaponVfxProfile => {
  if (volley.parryKind) return EVENT_DOPAMINE_PROFILES[volley.parryKind];
  const raw = volley.vfxSource?.trim();
  if (raw) {
    if (raw.startsWith('evo:') && raw.length > 4) return resolveBeatDopamineProfile({ event: syntheticEvent('hit', raw), sourceEvoId: raw.slice(4) });
    if (raw.startsWith('weapon:')) { const id = raw.slice(7); if (id in WEAPON_DOPAMINE_PROFILES) return WEAPON_DOPAMINE_PROFILES[id]; }
    if (raw.startsWith('passive:') || raw.startsWith('node:')) {
      const id = raw.slice(raw.indexOf(':') + 1);
      if (id) return id in PASSIVE_DOPAMINE_PROFILES ? PASSIVE_DOPAMINE_PROFILES[id] : resolveBeatDopamineProfile({ event: syntheticEvent('hit', `node:${id}`), sourcePassiveId: id });
    }
    if (raw.startsWith('event:')) { const evType = raw.slice(6) as RunEventType; if (evType in EVENT_DOPAMINE_PROFILES) return EVENT_DOPAMINE_PROFILES[evType]; }
    if (raw in WEAPON_DOPAMINE_PROFILES) return WEAPON_DOPAMINE_PROFILES[raw];
  }
  if (volley.isRainbow) return EVENT_DOPAMINE_PROFILES.rainbow;
  if (volley.allyFighter) {
    const pid = FIGHTER_PRIMARY_PASSIVE_PREF[volley.allyFighter] ?? FIGHTERS.find(f => f.name === volley.allyFighter)?.passives[0];
    if (pid && pid in PASSIVE_DOPAMINE_PROFILES) return PASSIVE_DOPAMINE_PROFILES[pid];
  }
  return EVENT_DOPAMINE_PROFILES.hit;
};

const ZAP_SIGS = new Set(['prism-beam', 'sky-lightning', 'ricochet-bolt']);
const BLAST_SIGS = new Set(['blast-crater', 'inferno-wave', 'pinata-burst']);

export const resolveCoopAllyHitKind = (profile: WeaponVfxProfile): HitKind =>
  ZAP_SIGS.has(profile.signature) ? 'zap' : BLAST_SIGS.has(profile.signature) ? 'blast' : 'throw';

export const resolveCoopAllyAnchorRect = (anchors: Anchors, allyPlayerId?: string): Rect | null =>
  (allyPlayerId ? anchors.rect(`ally:${allyPlayerId}`) : null) ?? anchors.rect('ally');

export const buildCoopAllyStagePayload = (volley: CoopAllyVolley, anchors: Anchors): StageAllyVolleyPayload | null => {
  const allyRect = resolveCoopAllyAnchorRect(anchors, volley.allyPlayerId);
  const foeRect = anchors.rect('foe');
  if (!allyRect || !foeRect) return null;

  const boardRect = anchors.rect('board');
  const isRainbow = Boolean(volley.isRainbow || volley.vfxSource === 'event:rainbow');
  const isBig = Boolean(volley.isBig || isRainbow || volley.amount >= 40 || volley.parryKind === 'perfect_parry');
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
    count: volley.parryKind ? 5 : isRainbow ? 8 : isBig ? 7 : 5,
    isRainbow,
    isBig,
    leadFlightMs: ALLY_VOLLEY_LEAD_FLIGHT_MS,
    maxFlightMs: ALLY_VOLLEY_MAX_FLIGHT_MS,
    seed: volley.seed || hashBeatSeed(volley.id),
  };
};
