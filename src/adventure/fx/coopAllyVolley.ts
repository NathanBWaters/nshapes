/**
 * Co-Op Stage-Only Ally Attack Particle Volleys.
 *
 * When remote teammates land matches or parries on their own independent boards,
 * we NEVER pollute the local player's board, camera, haptics, or hero reactions.
 * Instead, a compact stream of corresponding particles (matched to the ally's
 * weapon, evolution, rainbow match, parry, or fighter signature) arcs cleanly
 * from that ally's character at the top stage directly into the enemy's contact
 * edge, dropping the shared Boss HP bar on the exact arrival frame.
 */
import type { CharacterName } from '@/types';
import type { HitKind } from '@/utils/motion';
import { MS } from '@/utils/motion';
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

/** Lead particle arrival time (ms) across the top stage corridor (~11-12 frames at 60 fps). */
export const ALLY_VOLLEY_LEAD_FLIGHT_MS = MS.quick; // 180 ms
/** Trailing particles arrive smoothly within +52 ms of the lead particle. */
export const ALLY_VOLLEY_MAX_FLIGHT_MS = 232;
/** Compact cut-paper contact spark burst lifetime at the foe edge (ms). */
export const ALLY_VOLLEY_IMPACT_TTL_MS = MS.quick; // 180 ms
/** Total React mount lifetime for an ally volley entry before cleanup (ms). */
export const ALLY_VOLLEY_LIFE_MS = 520;
/** Cap concurrent active ally volleys for 4P-8P squads so the stage stays crystal clear. */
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
  /** Dominant VFX token (`weapon:<id>`, `evo:<id>`, `passive:<id>`, `event:<type>`). */
  vfxSource?: string;
  /** Optional cross-parry cue for subtle ally parry sparks from their character. */
  parryKind?: 'parry' | 'perfect_parry';
  seed: number;
}

/**
 * Encode a dominant combat VFX token into `DEAL_DAMAGE.label` (`<= 80` chars) so
 * existing Co-Op room workers broadcast it verbatim with zero backend migration.
 */
export const encodeCoopVfxLabel = (vfxSource?: string | null): string | undefined => {
  if (!vfxSource || typeof vfxSource !== 'string') return undefined;
  const trimmed = vfxSource.trim();
  if (!trimmed) return undefined;
  const raw = trimmed.startsWith(VFX_LABEL_PREFIX) ? trimmed : `${VFX_LABEL_PREFIX}${trimmed}`;
  return raw.length <= MAX_VFX_LABEL_LEN ? raw : raw.slice(0, MAX_VFX_LABEL_LEN);
};

/** Decode an encoded `vfx:<token>` string received on `BOSS_DAMAGED.label`. */
export const decodeCoopVfxLabel = (label?: string | null): string | undefined => {
  if (!label || typeof label !== 'string') return undefined;
  const trimmed = label.trim();
  if (!trimmed.startsWith(VFX_LABEL_PREFIX)) return undefined;
  const token = trimmed.slice(VFX_LABEL_PREFIX.length).trim();
  return token.length > 0 ? token : undefined;
};

/** Normalize a `SetFollowUpItem.sourceRef` (e.g. `w0:blast-powder#1`, `weapon:snowball`, `evo:...`) into a clean VFX token. */
const normalizeFollowUpRef = (ref?: string | null): string | undefined => {
  if (!ref) return undefined;
  const base = ref.split('#')[0]?.trim();
  if (!base) return undefined;
  if (base.startsWith('evo:') || base.startsWith('weapon:') || base.startsWith('passive:')) {
    return base;
  }
  if (base.startsWith('node:')) {
    return `passive:${base.slice(5)}`;
  }
  const held = /^w\d+:(.+)$/.exec(base);
  if (held && held[1]) {
    return `weapon:${held[1]}`;
  }
  return undefined;
};

/**
 * Pick the single most representative VFX source token for an outbound local Co-Op
 * damage packet so teammates see matching weapon/rainbow/parry/fighter particles
 * streaking from your character at the top stage.
 */
export const pickOutboundCoopVfxSource = (
  run: Pick<RunState, 'lastSetIgnition' | 'fighter'>,
  matchDelta: number
): string | undefined => {
  const ignition = matchDelta > 0 ? run.lastSetIgnition : null;
  if (ignition) {
    // 1. Highest-damage weapon/evolution follow-up proc from this Set
    if (ignition.followUps && ignition.followUps.length > 0) {
      let bestToken: string | undefined;
      let bestAmt = -1;
      for (const item of ignition.followUps) {
        const token = item.causedByEvoId
          ? `evo:${item.causedByEvoId}`
          : normalizeFollowUpRef(item.sourceRef);
        if (!token) continue;
        const amt = Number.isFinite(item.amount) ? item.amount : 0;
        if (amt > bestAmt) {
          bestAmt = amt;
          bestToken = token;
        }
      }
      if (bestToken) return bestToken;
    }

    // 2. Rainbow match prism burst
    if (ignition.math.rainbow) {
      return 'event:rainbow';
    }

    // 3. Parry / Perfect Parry counter match
    if (ignition.parryKind === 'perfect') return 'event:perfect_parry';
    if (ignition.parryKind === 'parry') return 'event:parry';

    // 4. First contributing weapon on the GearBelt
    if (ignition.beltBadges) {
      for (const weaponId of Object.keys(ignition.beltBadges)) {
        if (weaponId in WEAPON_DOPAMINE_PROFILES) {
          return `weapon:${weaponId}`;
        }
      }
    }
  }
  return undefined;
};

/** Preferred offensive/signature passive profile for each fighter when no weapon token was sent. */
const FIGHTER_PRIMARY_PASSIVE_PREF: Readonly<Partial<Record<CharacterName, string>>> = {
  'Orange Tabby': 'scrappy',
  'Sly Fox': 'hot_streak',
  Panda: 'grudge',
  'Emperor Penguin': 'deep_freeze',
  Corgi: 'fetch',
  Axolotl: 'tidal_counter',
  'Cairn Turtle': 'living_monument',
  'Ember Tiger': 'crucible_blaze',
  'Plump Pig': 'chromatic_ladder',
  'Bandit Raccoon': 'counterfeit_stamp',
  'Crafty Platypus': 'three_shell_finale',
  'Chill Capybara': 'voltaic_storm',
  'Sleepy Sloth': 'coiled_ambush',
  'March Hare': 'four_four_pocket',
  Monkey: 'third_card_crown',
};

const syntheticEvent = (type: RunEventType, source?: string): RunEvent => ({
  id: 0,
  type,
  ...(source ? { source } : {}),
});

/**
 * Resolve the exact handcrafted Dopamine Max `WeaponVfxProfile` (palette + particle shapes)
 * for an inbound Co-Op ally volley.
 */
export const resolveCoopAllyProfile = (
  volley: Pick<CoopAllyVolley, 'vfxSource' | 'isRainbow' | 'parryKind' | 'allyFighter'>
): WeaponVfxProfile => {
  if (volley.parryKind) {
    return EVENT_DOPAMINE_PROFILES[volley.parryKind];
  }

  const raw = volley.vfxSource?.trim();
  if (raw) {
    if (raw.startsWith('evo:')) {
      const evoId = raw.slice(4);
      if (evoId) {
        return resolveBeatDopamineProfile({
          event: syntheticEvent('hit', raw),
          sourceEvoId: evoId,
        });
      }
    } else if (raw.startsWith('weapon:')) {
      const weaponId = raw.slice(7);
      if (weaponId && weaponId in WEAPON_DOPAMINE_PROFILES) {
        return WEAPON_DOPAMINE_PROFILES[weaponId];
      }
    } else if (raw.startsWith('passive:') || raw.startsWith('node:')) {
      const passiveId = raw.slice(raw.indexOf(':') + 1);
      if (passiveId) {
        if (passiveId in PASSIVE_DOPAMINE_PROFILES) {
          return PASSIVE_DOPAMINE_PROFILES[passiveId];
        }
        return resolveBeatDopamineProfile({
          event: syntheticEvent('hit', `node:${passiveId}`),
          sourcePassiveId: passiveId,
        });
      }
    } else if (raw.startsWith('event:')) {
      const evType = raw.slice(6) as RunEventType;
      if (evType in EVENT_DOPAMINE_PROFILES) {
        return EVENT_DOPAMINE_PROFILES[evType];
      }
    } else if (raw in WEAPON_DOPAMINE_PROFILES) {
      return WEAPON_DOPAMINE_PROFILES[raw];
    }
  }

  if (volley.isRainbow) {
    return EVENT_DOPAMINE_PROFILES.rainbow;
  }

  if (volley.allyFighter) {
    const preferred = FIGHTER_PRIMARY_PASSIVE_PREF[volley.allyFighter];
    if (preferred && preferred in PASSIVE_DOPAMINE_PROFILES) {
      return PASSIVE_DOPAMINE_PROFILES[preferred];
    }
    const fighterDef = FIGHTERS.find(f => f.name === volley.allyFighter);
    const passiveId = fighterDef?.passives[0];
    if (passiveId && passiveId in PASSIVE_DOPAMINE_PROFILES) {
      return PASSIVE_DOPAMINE_PROFILES[passiveId];
    }
  }

  return EVENT_DOPAMINE_PROFILES.hit;
};

/** Map a resolved ally VFX profile to the enemy's subtle pain pose kind (`throw` | `blast` | `zap`). */
export const resolveCoopAllyHitKind = (profile: WeaponVfxProfile): HitKind => {
  switch (profile.signature) {
    case 'prism-beam':
    case 'sky-lightning':
    case 'ricochet-bolt':
      return 'zap';
    case 'blast-crater':
    case 'inferno-wave':
    case 'pinata-burst':
      return 'blast';
    default:
      return 'throw';
  }
};

/**
 * Resolve the screen rect of the attacking ally's character at the top stage.
 * NEVER falls back to board slots or `boardRect` — if the ally anchor is not
 * mounted yet, returns `null` cleanly.
 */
export const resolveCoopAllyAnchorRect = (
  anchors: Anchors,
  allyPlayerId?: string
): Rect | null => {
  if (allyPlayerId) {
    const specific = anchors.rect(`ally:${allyPlayerId}`);
    if (specific) return specific;
  }
  return anchors.rect('ally');
};

/**
 * Translate a `CoopAllyVolley` into a strictly stage-clamped `StageAllyVolleyPayload`
 * flying from that ally's avatar chest (`origin`) to the enemy's contact edge (`target`),
 * guaranteed never to dip into the weapon belt, formula bar, or card board.
 */
export const buildCoopAllyStagePayload = (
  volley: CoopAllyVolley,
  anchors: Anchors
): StageAllyVolleyPayload | null => {
  const allyRect = resolveCoopAllyAnchorRect(anchors, volley.allyPlayerId);
  const foeRect = anchors.rect('foe');
  if (!allyRect || !foeRect) return null;

  const boardRect = anchors.rect('board');
  const profile = resolveCoopAllyProfile(volley);
  const isRainbow = Boolean(volley.isRainbow || volley.vfxSource === 'event:rainbow');
  const isBig = Boolean(volley.isBig || isRainbow || volley.amount >= 40 || volley.parryKind === 'perfect_parry');

  const origin: Point = {
    x: allyRect.x + allyRect.w * 0.78,
    y: allyRect.y + allyRect.h * 0.38,
  };
  const target: Point = foeContactEdgeOf(foeRect);

  const rawTopY = Math.min(allyRect.y, foeRect.y) - 18;
  const stageTopY = Math.max(8, rawTopY);
  const stageFloorY = Math.max(allyRect.y + allyRect.h, foeRect.y + foeRect.h) + 4;
  // Strictly clamp above the board's top edge whenever the board sits below the stage (portrait),
  // while keeping stageFloorY intact when the board docks to the right rail (landscape).
  const boardBelowStage = Boolean(
    boardRect &&
      boardRect.y > stageTopY + 24 &&
      boardRect.x < foeRect.x + foeRect.w - 4
  );
  const boardSafeBottomY = boardBelowStage && boardRect ? boardRect.y - 12 : stageFloorY;
  const stageBottomY = Math.max(stageTopY + 24, Math.min(stageFloorY, boardSafeBottomY));

  const count = volley.parryKind
    ? 5
    : isRainbow
      ? 8
      : isBig
        ? 7
        : 5;

  return {
    id: volley.id,
    profile,
    origin,
    target,
    stageTopY,
    stageBottomY,
    count,
    isRainbow,
    isBig,
    leadFlightMs: ALLY_VOLLEY_LEAD_FLIGHT_MS,
    maxFlightMs: ALLY_VOLLEY_MAX_FLIGHT_MS,
    seed: volley.seed || hashBeatSeed(volley.id),
  };
};
