import type { CharacterName } from '@/types';
import type { WardrobeLoadout } from '@/rig/types';
import type { CoopClient } from './client';
import type { CoopPlayerHighlightStats } from './protocol';

export type CoopPartySize = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type CoopConnectionState = 'idle' | 'creating' | 'connecting' | 'connected' | 'reconnecting' | 'error';
export type CoopCombatGiftKind = 'wild_card' | 'heal' | 'cleanse';

export const clampCoopPartySize = (count: number): CoopPartySize =>
  (Number.isFinite(count) ? Math.max(1, Math.min(8, Math.round(count))) : 1) as CoopPartySize;

/** A foe has one full health bar for every climber in the party. */
export const scaleFoeHpForParty = (hp: number, partySize: CoopPartySize = 1): number =>
  partySize === 1 ? hp : Math.max(1, Math.round(hp * partySize));

export interface CoopPlayerView {
  playerId: string; role: 'host' | 'guest'; name: string; fighter: CharacterName;
  ready: boolean; connected: boolean; hearts: number; maxHearts: number; caged?: boolean;
  wardrobe?: WardrobeLoadout; highlights?: CoopPlayerHighlightStats;
}

/** A teammate as the fight screen shows them. */
export interface CoopAllyStatus {
  playerId: string; fighter: CharacterName; name: string; hearts: number; maxHearts: number;
  caged: boolean; movesExhausted?: boolean; rescueProgress: number; rescueNeeded: number; connected: boolean; combo: number;
  wardrobe?: Partial<Record<'hat' | 'eyewear' | 'neck' | 'outfit' | 'cape' | 'prop', string>> | null;
}

/** Something a teammate did, to be shown once. */
export type CoopInboundEvent =
  | { id: string; kind: 'ally_hit'; amount: number; allyPlayerId?: string; allyName?: string; isRainbow?: boolean; isBig?: boolean; vfxSource?: string }
  | { id: string; kind: 'cross_parry'; perfect: boolean; allyPlayerId?: string; allyName?: string }
  | { id: string; kind: 'gift_received'; gift: CoopCombatGiftKind; allyPlayerId?: string; fromName?: string }
  | { id: string; kind: 'ally_rescued'; allyPlayerId?: string; rescuedName?: string; rescuerName?: string; hearts?: number; reason?: 'ally_sets' | 'ally_parry' | 'fight_won'; isLocal?: boolean }
  | { id: string; kind: 'ally_emote'; emote: string; allyPlayerId?: string; fromName?: string };

export interface CoopPlayerDamageSeries {
  playerId: string; name: string; fighter: CharacterName; isLocal: boolean;
  totalDamage: number; sets: number; color: string;
}
export interface CoopDamageComparison {
  mode: 'fight' | 'climb'; durationMs: number; players: CoopPlayerDamageSeries[];
  points: { tMs: number; label: string; byPlayer: Record<string, number> }[];
}

type OptionalOnMocks =
  | 'createRoom' | 'getServerConfig' | 'kickPlayer' | 'leaveFight' | 'leaveLobby' | 'reconnectNow' | 'reportMovesExhausted'
  | 'returnToAdventureMap' | 'selectAdventureLevel' | 'sendTimeDelta' | 'syncPlayerState' | 'submitFightBreakdown';
/** What a screen needs from `CoopClient`, so a test can pass its own. */
export type CoopClientLike = Omit<Pick<CoopClient, keyof CoopClient>, OptionalOnMocks> & Partial<Pick<CoopClient, OptionalOnMocks>>;
