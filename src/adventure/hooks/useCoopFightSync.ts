import { useCallback, useEffect, useRef, useState } from 'react';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { COOP_REVIVE_HEARTS } from '@/coop/protocol';
import { useAppActive } from '@/hooks/useAppActive';
import { triggerHealHaptic } from '@/utils/haptics';
import type { HitKind } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { sfx } from '@/audio';
import {
  ALLY_VOLLEY_LEAD_FLIGHT_MS,
  ALLY_VOLLEY_LIFE_MS,
  MAX_CONCURRENT_ALLY_VOLLEYS,
  pickOutboundCoopVfxSource,
  resolveCoopAllyHitKind,
  resolveCoopAllyProfile,
  type CoopAllyVolley,
} from '../fx/coopAllyVolley';
import { hashBeatSeed } from '../fx/dopamineMax';
import type {
  CoopCombatGiftKind,
  CoopCombatSession,
  RunAction,
  RunState,
  SynergyAttrId,
  SynergyCounters,
} from '../types';

/** Extended shared-timer sync fields (additive so types.ts stays conflict-free). */
export interface CoopCombatTimeSyncState {
  sharedTimeRemainingMs?: number;
  sharedTimeReceivedAtMs?: number;
  sharedTimeSyncSeq?: number;
}

export interface CoopCombatTimeSyncCallbacks {
  onTimeDelta?: (deltaSec: number) => void;
}

export const COOP_GIFT_CHARGE_MAX = 3;

const COOP_EMOTE_LABELS: Readonly<Record<string, string>> = {
  cheer: 'cheers you on!',
  nice: 'says NICE MATCH!',
  parry: 'calls PARRY READY!',
  help: 'needs backup!',
  gift: 'sent a gift!',
  ready: 'is ready!',
};

const shortCoopName = (raw?: string): string => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return 'Ally';
  if (trimmed.length <= 8) return trimmed;
  const parts = trimmed.split(/\s+/);
  const last = parts[parts.length - 1];
  return last && last.length <= 9 ? last : trimmed.slice(0, 8);
};

export interface UseCoopFightSyncOptions {
  coopSession: CoopCombatSession | undefined;
  run: RunState;
  runRef: React.MutableRefObject<RunState>;
  ended: boolean;
  isVictory: boolean;
  inParryWindup: boolean;
  parryCounterAvailable: boolean;
  dispatch: (action: RunAction) => void;
  later: (fn: () => void, ms: number) => void;
  onClearTaunting: () => void;
  /** Adventure Effects switch (when false, ally volleys skip travel and drop Boss HP immediately). */
  effects?: boolean;
  /** System Reduced Motion preference (when true, ally volleys show a stationary contact pulse). */
  reducedMotion?: boolean;
  /** Called on the exact frame an ally particle volley hits the enemy (subtle enemy flinch only). */
  onAllyImpact?: (hitKind: HitKind, damage?: number) => void;
  conductor: {
    triggerHeal: () => void;
    triggerPowerup: () => void;
  };
}

/**
 * Bidirectional 2P Co-Op combat synchronization for `AdventureRun`
 * (damage/gift charge, parries, synergy counters, HP/cage state, and inbound boss/event reconciliation).
 */
export const useCoopFightSync = ({
  coopSession,
  run,
  runRef,
  ended,
  isVictory,
  inParryWindup,
  parryCounterAvailable,
  dispatch,
  later,
  onClearTaunting,
  effects = true,
  reducedMotion = false,
  onAllyImpact,
  conductor,
}: UseCoopFightSyncOptions) => {
  const [localGiftSets, setLocalGiftSets] = useState(0);
  const localGiftSetsRef = useRef(0);
  const giftAwaitingExternalResetRef = useRef(false);
  const endedRef = useRef(ended);
  endedRef.current = ended;

  useEffect(() => {
    const cap = Math.max(1, coopSession?.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX);
    if (coopSession?.state.giftCharge === undefined || coopSession.state.giftCharge < cap) {
      giftAwaitingExternalResetRef.current = false;
    }
  }, [coopSession?.state.giftCharge, coopSession?.state.giftChargeMax]);
  const [allyReaction, setAllyReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [allyReactionPlayerId, setAllyReactionPlayerId] = useState<string | null>(null);
  const [allyVolleys, setAllyVolleys] = useState<CoopAllyVolley[]>([]);
  const [allyPendingDamage, setAllyPendingDamage] = useState(0);
  const [coopToast, setCoopToast] = useState<string | null>(null);
  const [coopOutboundTick, setCoopOutboundTick] = useState(0);
  const onAllyImpactRef = useRef(onAllyImpact);
  onAllyImpactRef.current = onAllyImpact;
  const animateAllyVolleysRef = useRef(effects && !reducedMotion);
  animateAllyVolleysRef.current = effects && !reducedMotion;

  const pendingCoopParryRef = useRef<{ perfect: boolean; staggerMs: number } | null>(null);
  const pendingCoopSynergyRef = useRef<Partial<SynergyCounters>>({});
  const pendingTimeDeltaRef = useRef<number>(0);
  const allyReactionSeqRef = useRef(0);
  const seenInboundEventIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedBossHpRef = useRef<number | null>(null);
  const lastSyncedBossMaxHpRef = useRef<number | null>(null);
  const lastSyncedWaveRef = useRef<number>(run.wave);
  const lastSyncedTimeSeqRef = useRef<number | null>(null);
  const lastDispatchedTimeSyncRef = useRef<{ targetSec: number; atMs: number } | null>(null);
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const prevPropLocalCagedRef = useRef<boolean>(Boolean(coopSession?.state.localCaged));
  const lastReportedDmgRef = useRef(run.totalDamage);
  const unackedLocalDmgRef = useRef(0);
  const lastReportedMatchesRef = useRef(run.matches);
  const lastReportedHeartRef = useRef<{ hearts: number; maxHearts: number; caged: boolean } | null>(null);
  const lastReportedCounterRef = useRef<boolean | null>(null);
  const movesExhaustedReportedRef = useRef(false);
  const timeoutReportedRef = useRef(false);
  const prevConnectedRef = useRef<boolean | undefined>(coopSession?.state.connected);
  const coopOutcomeReportedRef = useRef(false);
  const appActive = useAppActive();

  const coopSessionRef = useRef(coopSession);
  coopSessionRef.current = coopSession;

  const notifyCoopOutbound = useCallback(
    (action: RunAction, before: RunState, next: RunState) => {
      if (!coopSessionRef.current) return;
      let queuedOutbound = false;
      if (action.type === 'MATCH' && next.parriesLanded > before.parriesLanded) {
        const perfect = next.perfectParriesLanded > before.perfectParriesLanded;
        const staggerMs = next.parry?.phase === 'staggered' ? next.parry.msLeft : 0;
        pendingCoopParryRef.current = { perfect, staggerMs };
        queuedOutbound = true;
      }
      if (action.type !== 'COOP_SYNC_SYNERGY' && action.type !== 'COOP_SYNC_BOSS') {
        for (const key of Object.keys(next.synergy) as SynergyAttrId[]) {
          const delta = next.synergy[key] - before.synergy[key];
          if (delta > 0) {
            pendingCoopSynergyRef.current[key] = (pendingCoopSynergyRef.current[key] ?? 0) + delta;
            queuedOutbound = true;
          }
        }
      }
      // Shared battle timer:
      //  - Non-TICK actions: propagate explicit timer gains/penalties (weapons/skills/penalties).
      //  - TICK actions: propagate non-natural deltas (Time-Penalty unparried strikes, Deep Freeze
      //    pause savings, and clockSlowPct slowdowns) so wall-clock COOP_SYNC_TIME never erases them!
      if (
        action.type === 'TICK' &&
        before.status === 'playing' &&
        !before.devClockFrozen &&
        before.timeLeft !== null &&
        next.timeLeft !== null &&
        before.timeLeft > 0
      ) {
        const naturalDropSec = Math.min(before.timeLeft, action.ms / 1000);
        const actualDropSec = before.timeLeft - next.timeLeft;
        const nonNaturalDeltaSec = naturalDropSec - actualDropSec;
        if (Math.abs(nonNaturalDeltaSec) >= 0.005) {
          pendingTimeDeltaRef.current += nonNaturalDeltaSec;
          if (Math.abs(pendingTimeDeltaRef.current) >= 0.5) {
            queuedOutbound = true;
          }
        }
      } else if (
        action.type !== 'TICK' &&
        action.type !== 'COOP_SYNC_TIME' &&
        action.type !== 'COOP_FORCE_DEFEAT' &&
        before.timeLeft !== null &&
        next.timeLeft !== null
      ) {
        const deltaSec = Math.round((next.timeLeft - before.timeLeft) * 10) / 10;
        if (Math.abs(deltaSec) >= 0.25) {
          pendingTimeDeltaRef.current = Math.round((pendingTimeDeltaRef.current + deltaSec) * 10) / 10;
          queuedOutbound = true;
        }
      }
      if (queuedOutbound) setCoopOutboundTick(t => t + 1);
    },
    []
  );

  const pulseAllyReaction = useCallback(
    (type: FighterAvatarReactionEvent['type'], playerId?: string) => {
      allyReactionSeqRef.current += 1;
      setAllyReactionPlayerId(playerId ?? null);
      setAllyReaction({ type, id: allyReactionSeqRef.current });
    },
    []
  );

  const showCoopCallout = useCallback(
    (msg: string) => {
      setCoopToast(msg);
      later(() => setCoopToast(cur => (cur === msg ? null : cur)), 3000);
    },
    [later]
  );

  // Outbound: local damage & local gift charge meter
  useEffect(() => {
    if (!coopSession || coopSession.state.sharedOutcome !== 'playing') return;
    const dmgDelta = Math.round(run.totalDamage - lastReportedDmgRef.current);
    const matchDelta = run.matches - lastReportedMatchesRef.current;
    if (matchDelta > 0) {
      lastReportedMatchesRef.current = run.matches;
      const cap = coopSession.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX;
      setLocalGiftSets(c => {
        const next = Math.min(cap, c + matchDelta);
        localGiftSetsRef.current = next;
        return next;
      });
    }
    if (dmgDelta > 0) {
      lastReportedDmgRef.current += dmgDelta;
      unackedLocalDmgRef.current += dmgDelta;
      const vfxSource = pickOutboundCoopVfxSource(
        { fighter: run.fighter, lastSetIgnition: run.lastSetIgnition },
        matchDelta
      );
      coopSession.callbacks.onDealDamage({
        amount: dmgDelta,
        combo: run.combo,
        isRainbow: Boolean(matchDelta > 0 && run.lastSetIgnition?.math.rainbow),
        isSet: matchDelta > 0,
        ...(vfxSource ? { vfxSource } : {}),
      });
    }
  }, [coopSession, run.totalDamage, run.matches, run.combo, run.lastSetIgnition, run.fighter]);

  // Outbound: local Parry / Perfect Parry and Synergy counter increments
  useEffect(() => {
    if (!coopSession || coopSession.state.sharedOutcome !== 'playing') return;
    const parryOut = pendingCoopParryRef.current;
    if (parryOut) {
      pendingCoopParryRef.current = null;
      coopSession.callbacks.onParryLanded(parryOut);
    }
    const synOut = pendingCoopSynergyRef.current;
    if (Object.keys(synOut).length > 0) {
      pendingCoopSynergyRef.current = {};
      coopSession.callbacks.onSynergyDelta(synOut);
    }
    const timeDeltaOut = Math.round(pendingTimeDeltaRef.current * 10) / 10;
    if (Math.abs(timeDeltaOut) >= 0.25) {
      pendingTimeDeltaRef.current -= timeDeltaOut;
      coopSession.callbacks.onTimeDelta?.(timeDeltaOut);
    }
  }, [coopSession, coopOutboundTick]);

  // Outbound: local hearts & Golden Cage state transitions (including initial mismatch sync with server)
  useEffect(() => {
    if (!coopSession || run.hearts === null || run.maxHearts === null) return;
    const cur = {
      hearts: run.hearts,
      maxHearts: run.maxHearts,
      caged: Boolean(run.caged),
    };
    const prev = lastReportedHeartRef.current;
    if (prev && prev.hearts === cur.hearts && prev.maxHearts === cur.maxHearts && prev.caged === cur.caged) {
      return;
    }
    lastReportedHeartRef.current = cur;
    const cs = coopSession.state;
    const initialMismatch =
      prev === null &&
      (cur.caged ||
        cur.hearts <= 0 ||
        (cs.serverLocalHearts !== undefined &&
          (cs.serverLocalHearts !== cur.hearts ||
            (cs.serverLocalMaxHearts !== undefined && cs.serverLocalMaxHearts !== cur.maxHearts))));
    if (prev !== null || initialMismatch) {
      coopSession.callbacks.onHeartStateChange(cur);
    }
  }, [coopSession, run.hearts, run.maxHearts, run.caged]);

  // Outbound: board counter availability during Parry wind-up
  useEffect(() => {
    if (!coopSession || ended || coopSession.state.sharedOutcome !== 'playing') return;
    if (!inParryWindup) {
      lastReportedCounterRef.current = null;
      return;
    }
    if (lastReportedCounterRef.current !== parryCounterAvailable) {
      lastReportedCounterRef.current = parryCounterAvailable;
      coopSession.callbacks.onBoardCounterStatus(parryCounterAvailable);
    }
  }, [coopSession, ended, inParryWindup, parryCounterAvailable]);

  // Outbound: untimed move-limited Adventure Co-Op exhaustion (wait for teammates without ending solo)
  useEffect(() => {
    if (!coopSession) return;
    if (run.movesLeft !== null && run.movesLeft > 0) {
      movesExhaustedReportedRef.current = false;
      return;
    }
    if (
      ended ||
      coopSession.state.sharedOutcome !== 'playing' ||
      run.movesLeft === null ||
      run.movesLeft > 0 ||
      movesExhaustedReportedRef.current
    ) {
      return;
    }
    movesExhaustedReportedRef.current = true;
    coopSession.callbacks.onMovesExhausted?.(run.manualMatches);
    showCoopCallout('Out of moves! Waiting for teammates…');
  }, [coopSession, ended, run.movesLeft, run.manualMatches, showCoopCallout]);

  // Outbound: timed Co-Op clock expiry (ask server to authoritatively settle FIGHT_ENDED or TIME_SYNC)
  useEffect(() => {
    if (!coopSession) return;
    if (run.timeLeft !== null && run.timeLeft > 0) {
      timeoutReportedRef.current = false;
      return;
    }
    if (
      ended ||
      coopSession.state.sharedOutcome !== 'playing' ||
      run.timeLeft === null ||
      run.timeLeft > 0 ||
      timeoutReportedRef.current
    ) {
      return;
    }
    timeoutReportedRef.current = true;
    coopSession.callbacks.onReportTimeout?.();
  }, [coopSession, ended, run.timeLeft]);

  // Reconciliation: retry unacked terminal local states (caged/0♥, 0 moves, 0s clock) on reconnect
  // and on a guarded 2s watchdog so a brief socket blip or 15s grace expiry can NEVER strand a fight.
  const reconcileTerminalState = useCallback(() => {
    const session = coopSessionRef.current;
    if (!session || endedRef.current || session.state.sharedOutcome !== 'playing') return;
    if (session.state.connected === false) return;
    const cs = session.state;
    const r = runRef.current;
    let reSentTerminal = false;

    if (r.hearts !== null && r.maxHearts !== null) {
      const localZeroHearts = Boolean(r.caged || r.hearts <= 0);
      if (localZeroHearts && !cs.localCaged) {
        session.callbacks.onHeartStateChange({
          hearts: Math.max(0, r.hearts),
          maxHearts: r.maxHearts,
          caged: true,
        });
        reSentTerminal = true;
      } else if (
        cs.serverLocalHearts !== undefined &&
        (cs.serverLocalHearts !== r.hearts ||
          (cs.serverLocalMaxHearts !== undefined && cs.serverLocalMaxHearts !== r.maxHearts))
      ) {
        session.callbacks.onHeartStateChange({
          hearts: Math.max(0, r.hearts),
          maxHearts: r.maxHearts,
          caged: Boolean(r.caged),
        });
      }
    }

    if (r.movesLeft !== null && r.movesLeft <= 0 && cs.serverLocalMovesExhausted === false) {
      session.callbacks.onMovesExhausted?.(r.manualMatches);
      reSentTerminal = true;
    }

    if (r.timeLeft !== null && r.timeLeft <= 0) {
      session.callbacks.onReportTimeout?.();
      reSentTerminal = true;
    }

    const localDone =
      Boolean(r.caged) ||
      (r.hearts !== null && r.hearts <= 0) ||
      (r.movesLeft !== null && r.movesLeft <= 0);
    if (localDone && !reSentTerminal) {
      const alliesDone =
        cs.allies && cs.allies.length > 0
          ? cs.allies.filter(a => a.connected).every(a => a.caged || Boolean(a.movesExhausted))
          : !cs.allyConnected || cs.allyCaged || Boolean(cs.allyMovesExhausted);
      if (alliesDone) {
        session.callbacks.onRequestSnapshot?.();
      }
    }
  }, [runRef]);

  useEffect(() => {
    const connected = coopSession?.state.connected;
    const prev = prevConnectedRef.current;
    prevConnectedRef.current = connected;
    if (connected === true && prev === false) {
      reconcileTerminalState();
    }
  }, [coopSession?.state.connected, reconcileTerminalState]);

  const csState = coopSession?.state;
  const localZeroHearts = Boolean(run.caged || (run.hearts !== null && run.hearts <= 0));
  const localZeroMoves = Boolean(run.movesLeft !== null && run.movesLeft <= 0);
  const localZeroTime = Boolean(run.timeLeft !== null && run.timeLeft <= 0);
  const heartUnacked = Boolean(
    csState &&
      ((localZeroHearts && !csState.localCaged) ||
        (csState.serverLocalHearts !== undefined &&
          run.hearts !== null &&
          (csState.serverLocalHearts !== run.hearts ||
            (csState.serverLocalMaxHearts !== undefined &&
              run.maxHearts !== null &&
              csState.serverLocalMaxHearts !== run.maxHearts))))
  );
  const movesUnacked = Boolean(csState && localZeroMoves && csState.serverLocalMovesExhausted === false);
  const allConnectedDoneLocally = Boolean(
    csState &&
      (localZeroHearts || localZeroMoves) &&
      (csState.allies && csState.allies.length > 0
        ? csState.allies.filter(a => a.connected).every(a => a.caged || Boolean(a.movesExhausted))
        : !csState.allyConnected || csState.allyCaged || Boolean(csState.allyMovesExhausted))
  );
  const needsTerminalReconcile = Boolean(
    coopSession &&
      !ended &&
      csState?.sharedOutcome === 'playing' &&
      csState.connected !== false &&
      (heartUnacked || movesUnacked || localZeroTime || allConnectedDoneLocally)
  );

  useEffect(() => {
    if (!needsTerminalReconcile || !appActive) return;
    const unregister = registerInterval('useCoopFightSync.reconcile');
    const id = setInterval(reconcileTerminalState, 2000);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [needsTerminalReconcile, appActive, reconcileTerminalState]);

  // Outbound: notify co-op session once when fight settles (flush any trailing lethal damage first!)
  useEffect(() => {
    if (!coopSession || !ended || coopOutcomeReportedRef.current) return;
    coopOutcomeReportedRef.current = true;
    const remainingDmg = Math.round(run.totalDamage - lastReportedDmgRef.current);
    if (remainingDmg > 0) {
      lastReportedDmgRef.current += remainingDmg;
      unackedLocalDmgRef.current += remainingDmg;
      coopSession.callbacks.onDealDamage({
        amount: remainingDmg,
        combo: run.combo,
        isSet: false,
      });
    }
    const effectiveVictory = isVictory || coopSession.state.sharedOutcome === 'won';
    coopSession.callbacks.onCoopFightOutcome?.(effectiveVictory ? 'won' : 'lost', run);
  }, [coopSession, ended, isVictory, run]);

  // Inbound: consume authoritative event pulses, boss HP, wave advances, parry state, shared synergy, cage & outcome
  useEffect(() => {
    if (!coopSession) return;
    const cs = coopSession.state;
    const serverWave =
      typeof cs.waveIndex === 'number' && Number.isFinite(cs.waveIndex)
        ? Math.max(0, Math.floor(cs.waveIndex))
        : null;
    const localWave = runRef.current.wave;
    const serverWaveAhead = serverWave !== null && serverWave > localWave;
    const serverWaveBehind = serverWave !== null && serverWave < localWave;

    // Pre-scan unseen events in this render batch so multi-ally `ally_hit` pulses reconcile
    // `unackedLocalDmgRef` against the total batch ally damage once instead of over-subtracting per event.
    const unseenEvents = cs.inboundEvents.filter(ev => !seenInboundEventIdsRef.current.has(ev.id));
    let batchAllyDmg = 0;
    for (const ev of unseenEvents) {
      if (ev.kind === 'ally_hit') {
        batchAllyDmg += Math.max(1, Math.round(ev.amount));
      }
    }
    let reconciledBatchHp = false;
    let remainingBatchVisualDrop = 0;
    let syncedBossInPulse = false;
    let rescuedLocalInPulse = false;

    // Authoritative multi-wave advancement (e.g., 3-Head Hydra): advance local wave cleanly before applying HP!
    if (serverWaveAhead && serverWave !== null) {
      unackedLocalDmgRef.current = 0;
      lastSyncedWaveRef.current = serverWave;
      lastSyncedBossHpRef.current = cs.sharedBossHp;
      lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
      syncedBossInPulse = true;
      dispatchRef.current({
        type: 'COOP_SYNC_BOSS',
        foeHp: cs.sharedBossHp,
        foeMaxHp: cs.sharedBossMaxHp,
        waveIndex: serverWave,
        totalWaves: cs.totalWaves,
      });
    } else if (serverWave !== null && serverWave === localWave && lastSyncedWaveRef.current !== serverWave) {
      // Server caught up to a local wave transition: reset baseline HP refs for the new wave
      lastSyncedWaveRef.current = serverWave;
      lastSyncedBossHpRef.current = null;
      lastSyncedBossMaxHpRef.current = null;
    }

    for (const ev of unseenEvents) {
      seenInboundEventIdsRef.current.add(ev.id);
      if (seenInboundEventIdsRef.current.size > 240) {
        const first = seenInboundEventIdsRef.current.values().next().value;
        if (first !== undefined) seenInboundEventIdsRef.current.delete(first);
      }

      if (ev.kind === 'ally_hit') {
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        const dmg = Math.max(1, Math.round(ev.amount));
        const applyHpForPulse = !serverWaveAhead && !serverWaveBehind;
        if (applyHpForPulse) {
          syncedBossInPulse = true;
          if (!reconciledBatchHp) {
            reconciledBatchHp = true;
            const prevServerHp = lastSyncedBossHpRef.current;
            const serverDrop = prevServerHp !== null ? Math.max(0, prevServerHp - cs.sharedBossHp) : 0;
            const localAck = Math.max(0, serverDrop - batchAllyDmg);
            unackedLocalDmgRef.current = Math.max(0, unackedLocalDmgRef.current - localAck);
            lastSyncedBossHpRef.current = cs.sharedBossHp;
            lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
            const initialReconciled =
              cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
            remainingBatchVisualDrop =
              initialReconciled > 0 ? Math.max(0, runRef.current.foeHp - initialReconciled) : 0;
          }
        }
        const reconciledHp =
          cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
        const visualDropForEvent = applyHpForPulse ? Math.min(dmg, remainingBatchVisualDrop) : 0;
        if (applyHpForPulse) {
          remainingBatchVisualDrop = Math.max(0, remainingBatchVisualDrop - visualDropForEvent);
          onClearTaunting();
          // Sync authoritative Boss HP WITHOUT emitting local board events (`allyHit` omitted):
          // remote teammate matches NEVER explode on your board, shake your camera, or cheer your hero.
          dispatchRef.current({
            type: 'COOP_SYNC_BOSS',
            foeHp: reconciledHp,
            foeMaxHp: cs.sharedBossMaxHp,
            ...(serverWave !== null ? { waveIndex: serverWave, totalWaves: cs.totalWaves } : {}),
          });
        }
        pulseAllyReaction(ev.isBig || ev.isRainbow || dmg >= 30 ? 'ecstatic' : 'throw', ev.allyPlayerId);
        const allyFighter =
          (ev.allyPlayerId ? cs.allies?.find(a => a.playerId === ev.allyPlayerId)?.fighter : undefined) ??
          cs.allyFighter;
        const volley: CoopAllyVolley = {
          id: ev.id,
          allyPlayerId: ev.allyPlayerId,
          allyFighter,
          allyName: who,
          amount: dmg,
          isRainbow: Boolean(ev.isRainbow),
          isBig: Boolean(ev.isBig || ev.isRainbow || dmg >= 40),
          ...(ev.vfxSource ? { vfxSource: ev.vfxSource } : {}),
          seed: hashBeatSeed(ev.id),
        };
        const hitKind = resolveCoopAllyHitKind(resolveCoopAllyProfile(volley));
        setAllyVolleys(prev => [...prev.slice(-(MAX_CONCURRENT_ALLY_VOLLEYS - 1)), volley]);
        later(() => {
          setAllyVolleys(cur => cur.filter(v => v.id !== volley.id));
        }, ALLY_VOLLEY_LIFE_MS);

        if (animateAllyVolleysRef.current && reconciledHp > 0 && !endedRef.current) {
          if (visualDropForEvent > 0) {
            setAllyPendingDamage(p => p + visualDropForEvent);
          }
          later(() => {
            if (visualDropForEvent > 0) {
              setAllyPendingDamage(p => Math.max(0, p - visualDropForEvent));
            }
            if (!endedRef.current) {
              onAllyImpactRef.current?.(hitKind, dmg);
            }
          }, ALLY_VOLLEY_LEAD_FLIGHT_MS);
        }
      } else if (ev.kind === 'cross_parry') {
        // Counters are strictly player-specific: an ally landing a parry NEVER clears,
        // staggers, or alters the local player's enemy counter state! Show celebration & stage sparks only.
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        pulseAllyReaction('ecstatic', ev.allyPlayerId);
        const allyFighter =
          (ev.allyPlayerId ? cs.allies?.find(a => a.playerId === ev.allyPlayerId)?.fighter : undefined) ??
          cs.allyFighter;
        const volley: CoopAllyVolley = {
          id: ev.id,
          allyPlayerId: ev.allyPlayerId,
          allyFighter,
          allyName: who,
          amount: 0,
          isBig: ev.perfect,
          parryKind: ev.perfect ? 'perfect_parry' : 'parry',
          seed: hashBeatSeed(ev.id),
        };
        setAllyVolleys(prev => [...prev.slice(-(MAX_CONCURRENT_ALLY_VOLLEYS - 1)), volley]);
        later(() => {
          setAllyVolleys(cur => cur.filter(v => v.id !== volley.id));
        }, ALLY_VOLLEY_LIFE_MS);
        showCoopCallout(ev.perfect ? `${who} PERFECT PARRY!` : `${who} PARRIED!`);
      } else if (ev.kind === 'gift_received') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        dispatchRef.current({ type: 'COOP_RECEIVE_GIFT', gift: ev.gift, fromName: who });
        pulseAllyReaction('joy', ev.allyPlayerId);
        if (ev.gift === 'heal') {
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(`${who} sent +1 ♥ HEAL!`);
        } else if (ev.gift === 'wild_card') {
          conductor.triggerPowerup();
          showCoopCallout(`${who} sent a WILD CARD!`);
        } else {
          conductor.triggerPowerup();
          showCoopCallout(`${who} CLEANSED your board!`);
        }
      } else if (ev.kind === 'ally_rescued') {
        const who = shortCoopName(ev.rescuedName ?? cs.allyName);
        if (ev.isLocal) {
          const reviveHearts = Math.max(1, ev.hearts ?? COOP_REVIVE_HEARTS);
          const rescuerLabel = ev.rescuerName
            ? shortCoopName(ev.rescuerName)
            : cs.allies && cs.allies.length > 1
              ? 'Your party'
              : shortCoopName(cs.allyName);
          rescuedLocalInPulse = true;
          dispatchRef.current({
            type: 'COOP_SET_CAGED',
            caged: false,
            reviveHearts,
            rescuedByName: rescuerLabel,
          });
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(
            ev.reason === 'fight_won'
              ? `Team victory! Revived with ${reviveHearts} ♥`
              : `${rescuerLabel} revived you! +${reviveHearts} ♥`
          );
        } else {
          pulseAllyReaction('ecstatic', ev.allyPlayerId);
          showCoopCallout(
            ev.reason === 'fight_won'
              ? `${who} returned at ${Math.max(1, ev.hearts ?? COOP_REVIVE_HEARTS)} ♥!`
              : `${who} is back!`
          );
        }
      } else if (ev.kind === 'ally_emote') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        const phrase = COOP_EMOTE_LABELS[ev.emote] ?? `says "${ev.emote}"`;
        pulseAllyReaction('joy', ev.allyPlayerId);
        showCoopCallout(`${who} ${phrase}`);
      }
    }

    const hpChangedFromServer =
      lastSyncedBossHpRef.current !== cs.sharedBossHp ||
      lastSyncedBossMaxHpRef.current !== cs.sharedBossMaxHp;

    if (!syncedBossInPulse && !serverWaveBehind && hpChangedFromServer) {
      const prevServerHp = lastSyncedBossHpRef.current;
      const isInitialSync = prevServerHp === null;
      if (prevServerHp !== null && cs.sharedBossHp < prevServerHp) {
        unackedLocalDmgRef.current = Math.max(0, unackedLocalDmgRef.current - (prevServerHp - cs.sharedBossHp));
      }
      lastSyncedBossHpRef.current = cs.sharedBossHp;
      lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
      const targetHp =
        cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
      const upwardGap = targetHp - runRef.current.foeHp;
      const shouldApplyHp =
        cs.sharedBossHp === 0 ||
        cs.sharedBossMaxHp !== runRef.current.foeMaxHp ||
        targetHp < runRef.current.foeHp ||
        (!isInitialSync && hpChangedFromServer && upwardGap > 0);
      if (shouldApplyHp) {
        dispatchRef.current({
          type: 'COOP_SYNC_BOSS',
          foeHp: targetHp,
          foeMaxHp: cs.sharedBossMaxHp,
          ...(serverWave !== null ? { waveIndex: serverWave, totalWaves: cs.totalWaves } : {}),
        });
      }
    }

    // Shared battle timer reconciliation (keeps all climbers locked to the same room clock)
    if (runRef.current.status === 'playing' && runRef.current.timeLeft !== null) {
      let targetTimeLeft: number | null = null;
      if (typeof cs.sharedTimeRemainingMs === 'number') {
        const elapsedSinceRecv =
          typeof cs.sharedTimeReceivedAtMs === 'number'
            ? Math.max(0, Date.now() - cs.sharedTimeReceivedAtMs)
            : 0;
        targetTimeLeft = Math.max(0, (cs.sharedTimeRemainingMs - elapsedSinceRecv) / 1000);
      } else if (typeof cs.sharedTimeLeft === 'number') {
        targetTimeLeft = Math.max(0, cs.sharedTimeLeft);
      }

      if (targetTimeLeft !== null) {
        const nowMs = Date.now();
        const explicitSync =
          typeof cs.sharedTimeSyncSeq === 'number' &&
          cs.sharedTimeSyncSeq !== lastSyncedTimeSeqRef.current;
        const driftSec = Math.abs(runRef.current.timeLeft - targetTimeLeft);
        const roundedTarget = Math.round(targetTimeLeft * 10) / 10;
        const prevSync = lastDispatchedTimeSyncRef.current;
        const cooldownOk =
          !prevSync ||
          (nowMs - prevSync.atMs >= 1000 && Math.abs(prevSync.targetSec - roundedTarget) >= 0.5);
        if (explicitSync || (driftSec >= 1.5 && cooldownOk)) {
          if (typeof cs.sharedTimeSyncSeq === 'number') {
            lastSyncedTimeSeqRef.current = cs.sharedTimeSyncSeq;
          }
          lastDispatchedTimeSyncRef.current = { targetSec: roundedTarget, atMs: nowMs };
          // While the server still considers the Co-Op fight 'playing', never locally force timeLeft=0
          // via client wall-clock extrapolation; report timeout to the server and wait for FIGHT_ENDED.
          if (targetTimeLeft <= 0 && cs.sharedOutcome === 'playing') {
            coopSession?.callbacks.onReportTimeout?.();
          } else {
            const timeCap =
              targetTimeLeft > (runRef.current.timeCap ?? 0)
                ? Math.ceil(targetTimeLeft)
                : undefined;
            dispatchRef.current({
              type: 'COOP_SYNC_TIME',
              timeLeft: targetTimeLeft,
              ...(timeCap !== undefined ? { timeCap } : {}),
            });
          }
        }
      }
    }

    if (cs.sharedSynergy) {
      const hasIncrease = (Object.entries(cs.sharedSynergy) as [SynergyAttrId, number | undefined][]).some(
        ([k, v]) => typeof v === 'number' && v > (runRef.current.synergy[k] ?? 0)
      );
      if (hasIncrease) {
        dispatchRef.current({ type: 'COOP_SYNC_SYNERGY', counters: cs.sharedSynergy });
      }
    }

    const prevPropCaged = prevPropLocalCagedRef.current;
    prevPropLocalCagedRef.current = cs.localCaged;
    if (cs.localCaged && !runRef.current.caged) {
      dispatchRef.current({ type: 'COOP_SET_CAGED', caged: true });
    } else if (prevPropCaged && !cs.localCaged && runRef.current.caged && !rescuedLocalInPulse) {
      const rescuerLabel =
        cs.allies && cs.allies.length > 1 ? 'Your party' : shortCoopName(cs.allyName);
      dispatchRef.current({
        type: 'COOP_SET_CAGED',
        caged: false,
        reviveHearts: COOP_REVIVE_HEARTS,
        rescuedByName: rescuerLabel,
      });
      conductor.triggerHeal();
      void triggerHealHaptic();
      showCoopCallout(`Team victory! Revived with ${COOP_REVIVE_HEARTS} ♥`);
    }

    const isActiveRun =
      runRef.current.status === 'playing' || runRef.current.status === 'intermission';
    if (cs.sharedOutcome === 'lost' && isActiveRun) {
      dispatchRef.current({ type: 'COOP_FORCE_DEFEAT', reason: cs.sharedDefeatReason ?? 'both_caged' });
    } else if (cs.sharedOutcome === 'won') {
      if (isActiveRun) {
        const finalWaveIdx = Math.max(
          0,
          (cs.totalWaves ?? runRef.current.level.foes.length) - 1,
        );
        dispatchRef.current({
          type: 'COOP_SYNC_BOSS',
          foeHp: 0,
          foeMaxHp: cs.sharedBossMaxHp,
          ...(finalWaveIdx > runRef.current.wave
            ? { waveIndex: finalWaveIdx, totalWaves: cs.totalWaves ?? runRef.current.level.foes.length }
            : {}),
        });
      } else if (runRef.current.status === 'lost' && !coopOutcomeReportedRef.current) {
        // Authoritative victory overrides a simultaneous local timeout/KO race!
        coopOutcomeReportedRef.current = true;
        coopSession.callbacks.onCoopFightOutcome?.('won', {
          ...runRef.current,
          status: 'won',
          endReason: 'defeated',
          foeHp: 0,
          hearts: Math.max(1, runRef.current.hearts ?? 1),
        });
      }
    }
  }, [coopSession, onClearTaunting, pulseAllyReaction, showCoopCallout, conductor, runRef, later]);

  const handleSendCoopGift = useCallback(
    (gift: CoopCombatGiftKind, targetPlayerId?: string) => {
      const cs = coopSessionRef.current;
      if (!cs) return;
      if (endedRef.current || cs.state.sharedOutcome !== 'playing' || runRef.current.caged) return;
      const cap = Math.max(1, cs.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX);
      const usesExternalCharge = cs.state.giftCharge !== undefined;
      if (usesExternalCharge && giftAwaitingExternalResetRef.current) return;
      const effectiveCharge = usesExternalCharge ? cs.state.giftCharge! : localGiftSetsRef.current;
      if (effectiveCharge < cap) return;
      // Reject sending to an explicitly ineligible (caged or offline) ally, or when no eligible ally exists
      if (cs.state.allies && cs.state.allies.length > 0) {
        const eligibleAllies = cs.state.allies.filter(a => a.connected && !a.caged);
        if (eligibleAllies.length === 0) return;
        if (targetPlayerId && !eligibleAllies.some(a => a.playerId === targetPlayerId)) return;
      } else if (!cs.state.allyConnected || cs.state.allyCaged) {
        return;
      }
      if (usesExternalCharge) {
        giftAwaitingExternalResetRef.current = true;
      }
      localGiftSetsRef.current = 0;
      setLocalGiftSets(0);
      sfx('click');
      conductor.triggerPowerup();
      cs.callbacks.onSendGift(gift, targetPlayerId);
      const targetAlly = targetPlayerId
        ? cs.state.allies?.find(a => a.playerId === targetPlayerId)
        : undefined;
      const fallbackAlly =
        cs.state.allies?.find(a => !a.caged && a.connected) ?? cs.state.allies?.[0];
      const who = shortCoopName(targetAlly?.name ?? fallbackAlly?.name ?? cs.state.allyName);
      showCoopCallout(
        gift === 'heal'
          ? `Sent +1 ♥ Heal to ${who}!`
          : gift === 'wild_card'
            ? `Sent WILD CARD to ${who}!`
            : `Cleansed ${who}'s board!`
      );
    },
    [conductor, showCoopCallout, runRef]
  );

  const handleCageCheer = useCallback((emote: string) => {
    sfx('click');
    coopSessionRef.current?.callbacks.onSendEmote?.(emote);
  }, []);

  return {
    localGiftSets,
    allyReaction,
    allyReactionPlayerId,
    allyVolleys,
    allyPendingDamage,
    coopToast,
    notifyCoopOutbound,
    handleSendCoopGift,
    handleCageCheer,
  };
};
