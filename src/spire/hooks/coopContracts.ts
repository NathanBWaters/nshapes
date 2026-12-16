/**
 * Re-exports authoritative Co-Op combat & WebSocket contracts for Summit hooks
 * and Jest tests so there is a single source of truth with `src/coop/` and
 * `src/adventure/types.ts`.
 */
import type { CoopClient } from '@/coop/client';

export type {
  CoopAllyStatus,
  CoopCombatGiftKind,
  CoopInboundEvent,
  CoopCombatState,
  CoopCombatCallbacks,
  CoopCombatSession,
} from '@/adventure/types';

export type {
  CoopEmoteKind,
  CoopFightSnapshot,
  CoopFighterName,
  CoopGiftKind,
  CoopNodeKind,
  CoopParryPhase,
  CoopPhase,
  CoopPlayerBuildState,
  CoopPlayerDamageBreakdown,
  CoopPlayerInfo,
  CoopRole,
  CoopRoomMode,
  CoopRoomSnapshot,
  CoopServerMessage,
  CoopShopGiftPayload,
} from '@/coop/protocol';

export type { CoopClientOptions, CoopConnectionStatus } from '@/coop/client';

/** Structural public interface of `CoopClient` for injectable test mocks. */
export type CoopClientLike = Omit<
  Pick<CoopClient, keyof CoopClient>,
  | 'createRoom'
  | 'getServerConfig'
  | 'kickPlayer'
  | 'leaveFight'
  | 'leaveLobby'
  | 'reconnectNow'
  | 'reportMovesExhausted'
  | 'returnToAdventureMap'
  | 'selectAdventureLevel'
  | 'sendTimeDelta'
  | 'syncPlayerState'
  | 'submitFightBreakdown'
> & {
  createRoom?: CoopClient['createRoom'];
  getServerConfig?: CoopClient['getServerConfig'];
  kickPlayer?: CoopClient['kickPlayer'];
  leaveFight?: CoopClient['leaveFight'];
  leaveLobby?: CoopClient['leaveLobby'];
  reconnectNow?: CoopClient['reconnectNow'];
  reportMovesExhausted?: CoopClient['reportMovesExhausted'];
  returnToAdventureMap?: CoopClient['returnToAdventureMap'];
  selectAdventureLevel?: CoopClient['selectAdventureLevel'];
  sendTimeDelta?: CoopClient['sendTimeDelta'];
  syncPlayerState?: CoopClient['syncPlayerState'];
  submitFightBreakdown?: CoopClient['submitFightBreakdown'];
};
