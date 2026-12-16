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

export interface CoopCombatTimeSyncState {
  sharedTimeRemainingMs?: number;
  sharedTimeReceivedAtMs?: number;
  sharedTimeSyncSeq?: number;
}

export interface CoopCombatTimeSyncCallbacks {
  onTimeDelta?: (deltaSec: number) => void;
  onDealDamageWithWave?: (payload: { amount: number; combo: number; isRainbow?: boolean; isSet?: boolean; vfxSource?: string; waveIndex?: number }) => void;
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
  const last = trimmed.split(/\s+/).pop();
  return last && last.length <= 9 ? last : trimmed.slice(0, 8);
};

const areAllConnectedAlliesDone = (cs: CoopCombatSession['state']): boolean =>
  cs.allies?.length
    ? cs.allies.filter(a => a.connected).every(a => a.caged || Boolean(a.movesExhausted))
    : !cs.allyConnected || cs.allyCaged || Boolean(cs.allyMovesExhausted);

const hasHeartMismatch = (cs: CoopCombatSession['state'], hearts: number, maxHearts: number): boolean =>
  cs.serverLocalHearts !== undefined &&
  (cs.serverLocalHearts !== hearts || (cs.serverLocalMaxHearts !== undefined && cs.serverLocalMaxHearts !== maxHearts));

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
  effects?: boolean;
  reducedMotion?: boolean;
  onAllyImpact?: (hitKind: HitKind, damage?: number) => void;
  conductor: {
    triggerHeal: () => void;
    triggerPowerup: () => void;
  };
}

/**
 * Bidirectional 2–8P Co-Op combat synchronization for `AdventureRun`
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

  const pendingCoopParryRef = useRef<{ perfect: boolean } | null>(null);
  const pendingCoopSynergyRef = useRef<Partial<SynergyCounters>>({});
  const pendingTimeDeltaRef = useRef(0);
  const allyReactionSeqRef = useRef(0);
  const seenInboundEventIdsRef = useRef<Set<string>>(new Set());
  const lastSyncedBossHpRef = useRef<number | null>(null);
  const lastSyncedBossMaxHpRef = useRef<number | null>(null);
  const lastSyncedWaveRef = useRef(run.wave);
  const lastSyncedTimeSeqRef = useRef<number | null>(null);
  const lastDispatchedTimeSyncRef = useRef<{ targetSec: number; atMs: number } | null>(null);
  const lastSyncedSynergyRef = useRef<Partial<SynergyCounters>>({});
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;
  const prevPropLocalCagedRef = useRef(Boolean(coopSession?.state.localCaged));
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

  const notifyCoopOutbound = useCallback((action: RunAction, before: RunState, next: RunState) => {
    if (!coopSessionRef.current) return;
    let queued = false;
    if (action.type === 'MATCH' && next.parriesLanded > before.parriesLanded) {
      pendingCoopParryRef.current = {
        perfect: next.perfectParriesLanded > before.perfectParriesLanded,
      };
      queued = true;
    }
    if (
      action.type !== 'COOP_SYNC_SYNERGY' &&
      action.type !== 'COOP_SYNC_BOSS' &&
      action.type !== 'COOP_SYNC_TIME' &&
      action.type !== 'COOP_SET_CAGED' &&
      action.type !== 'COOP_FORCE_DEFEAT'
    ) {
      for (const key of Object.keys(next.synergy) as SynergyAttrId[]) {
        const delta = next.synergy[key] - before.synergy[key];
        if (delta > 0) {
          pendingCoopSynergyRef.current[key] = (pendingCoopSynergyRef.current[key] ?? 0) + delta;
          queued = true;
        }
      }
    }
    if (before.timeLeft !== null && next.timeLeft !== null) {
      if (action.type === 'TICK' && before.status === 'playing' && !before.devClockFrozen && before.timeLeft > 0) {
        const nonNatural = Math.min(before.timeLeft, action.ms / 1000) - (before.timeLeft - next.timeLeft);
        if (Math.abs(nonNatural) >= 0.005) {
          pendingTimeDeltaRef.current += nonNatural;
          if (Math.abs(pendingTimeDeltaRef.current) >= 0.5) queued = true;
        }
      } else if (action.type !== 'TICK' && action.type !== 'COOP_SYNC_TIME' && action.type !== 'COOP_FORCE_DEFEAT') {
        const deltaSec = Math.round((next.timeLeft - before.timeLeft) * 10) / 10;
        if (Math.abs(deltaSec) >= 0.25) {
          pendingTimeDeltaRef.current = Math.round((pendingTimeDeltaRef.current + deltaSec) * 10) / 10;
          queued = true;
        }
      }
    }
    if (queued) setCoopOutboundTick(t => t + 1);
  }, []);

  const pulseAllyReaction = useCallback((type: FighterAvatarReactionEvent['type'], playerId?: string) => {
    allyReactionSeqRef.current += 1;
    setAllyReactionPlayerId(playerId ?? null);
    setAllyReaction({ type, id: allyReactionSeqRef.current });
  }, []);

  const showCoopCallout = useCallback((msg: string) => {
    setCoopToast(msg);
    later(() => setCoopToast(cur => (cur === msg ? null : cur)), 3000);
  }, [later]);

  const spawnAllyVolley = useCallback((volley: CoopAllyVolley) => {
    setAllyVolleys(prev => [...prev.slice(-(MAX_CONCURRENT_ALLY_VOLLEYS - 1)), volley]);
    later(() => setAllyVolleys(cur => cur.filter(v => v.id !== volley.id)), ALLY_VOLLEY_LIFE_MS);
  }, [later]);

  // Outbound: local damage & gift charge meter
  useEffect(() => {
    if (!coopSession || coopSession.state.sharedOutcome !== 'playing') return;
    const dmgDelta = Math.round(run.totalDamage - lastReportedDmgRef.current);
    const matchDelta = run.matches - lastReportedMatchesRef.current;
    if (matchDelta > 0) {
      lastReportedMatchesRef.current = run.matches;
      const cap = coopSession.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX;
      setLocalGiftSets(c => (localGiftSetsRef.current = Math.min(cap, c + matchDelta)));
    }
    if (dmgDelta > 0) {
      lastReportedDmgRef.current += dmgDelta;
      unackedLocalDmgRef.current += dmgDelta;
      const vfxSource = pickOutboundCoopVfxSource({ fighter: run.fighter, lastSetIgnition: run.lastSetIgnition }, matchDelta);
      const dmgPayload = {
        amount: dmgDelta,
        combo: run.combo,
        isRainbow: Boolean(matchDelta > 0 && run.lastSetIgnition?.math.rainbow),
        isSet: matchDelta > 0,
        waveIndex: run.wave,
        ...(vfxSource ? { vfxSource } : {}),
      };
      const extCallbacks = coopSession.callbacks as CoopCombatSession['callbacks'] & CoopCombatTimeSyncCallbacks;
      if (extCallbacks.onDealDamageWithWave) extCallbacks.onDealDamageWithWave(dmgPayload);
      else coopSession.callbacks.onDealDamage(dmgPayload);
    }
  }, [coopSession, run.totalDamage, run.matches, run.combo, run.lastSetIgnition, run.fighter, run.wave]);

  // Outbound: parries, synergy counters & timer deltas
  useEffect(() => {
    if (!coopSession || coopSession.state.sharedOutcome !== 'playing') return;
    if (pendingCoopParryRef.current) {
      const parryOut = pendingCoopParryRef.current;
      pendingCoopParryRef.current = null;
      coopSession.callbacks.onParryLanded(parryOut);
    }
    if (Object.keys(pendingCoopSynergyRef.current).length > 0) {
      const synOut = pendingCoopSynergyRef.current;
      pendingCoopSynergyRef.current = {};
      coopSession.callbacks.onSynergyDelta(synOut);
    }
    const timeDeltaOut = Math.round(pendingTimeDeltaRef.current * 10) / 10;
    if (Math.abs(timeDeltaOut) >= 0.25) {
      pendingTimeDeltaRef.current -= timeDeltaOut;
      coopSession.callbacks.onTimeDelta?.(timeDeltaOut);
    }
  }, [coopSession, coopOutboundTick]);

  // Outbound: local hearts & Golden Cage transitions
  useEffect(() => {
    if (!coopSession || run.hearts === null || run.maxHearts === null) return;
    const cur = { hearts: run.hearts, maxHearts: run.maxHearts, caged: Boolean(run.caged) };
    const prev = lastReportedHeartRef.current;
    if (prev && prev.hearts === cur.hearts && prev.maxHearts === cur.maxHearts && prev.caged === cur.caged) return;
    lastReportedHeartRef.current = cur;
    if (prev !== null || cur.caged || cur.hearts <= 0 || hasHeartMismatch(coopSession.state, cur.hearts, cur.maxHearts)) {
      coopSession.callbacks.onHeartStateChange(cur);
    }
  }, [coopSession, run.hearts, run.maxHearts, run.caged]);

  // Outbound: untimed move exhaustion & timed clock expiry
  void inParryWindup;
  void parryCounterAvailable;
  void lastReportedCounterRef;
  useEffect(() => {
    if (!coopSession) return;
    if (run.movesLeft !== null && run.movesLeft > 0) { movesExhaustedReportedRef.current = false; return; }
    if (ended || coopSession.state.sharedOutcome !== 'playing' || run.movesLeft === null || run.movesLeft > 0 || movesExhaustedReportedRef.current) return;
    movesExhaustedReportedRef.current = true;
    coopSession.callbacks.onMovesExhausted?.(run.manualMatches);
    showCoopCallout('Out of moves! Waiting for teammates…');
  }, [coopSession, ended, run.movesLeft, run.manualMatches, showCoopCallout]);

  useEffect(() => {
    if (!coopSession) return;
    if (run.timeLeft !== null && run.timeLeft > 0) { timeoutReportedRef.current = false; return; }
    if (ended || coopSession.state.sharedOutcome !== 'playing' || run.timeLeft === null || run.timeLeft > 0 || timeoutReportedRef.current) return;
    timeoutReportedRef.current = true;
    coopSession.callbacks.onReportTimeout?.();
  }, [coopSession, ended, run.timeLeft]);

  // Terminal state watchdog (re-sends unacked 0♥ / 0 moves / 0s on reconnect & every 2s while active)
  const reconcileTerminalState = useCallback(() => {
    const session = coopSessionRef.current;
    if (!session || endedRef.current || session.state.sharedOutcome !== 'playing' || session.state.connected === false) return;
    const cs = session.state;
    const r = runRef.current;
    let reSentTerminal = false;

    if (r.hearts !== null && r.maxHearts !== null) {
      const localZeroH = Boolean(r.caged || r.hearts <= 0);
      if (localZeroH && !cs.localCaged) {
        session.callbacks.onHeartStateChange({ hearts: Math.max(0, r.hearts), maxHearts: r.maxHearts, caged: true });
        reSentTerminal = true;
      } else if (hasHeartMismatch(cs, r.hearts, r.maxHearts)) {
        session.callbacks.onHeartStateChange({ hearts: Math.max(0, r.hearts), maxHearts: r.maxHearts, caged: Boolean(r.caged) });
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
    const localDone = Boolean(r.caged) || (r.hearts !== null && r.hearts <= 0) || (r.movesLeft !== null && r.movesLeft <= 0);
    if (localDone && !reSentTerminal && areAllConnectedAlliesDone(cs)) {
      session.callbacks.onRequestSnapshot?.();
    }
  }, [runRef]);

  useEffect(() => {
    const connected = coopSession?.state.connected;
    const prev = prevConnectedRef.current;
    prevConnectedRef.current = connected;
    if (connected === true && prev === false) reconcileTerminalState();
  }, [coopSession?.state.connected, reconcileTerminalState]);

  const csState = coopSession?.state;
  const localZeroHearts = Boolean(run.caged || (run.hearts !== null && run.hearts <= 0));
  const localZeroMoves = Boolean(run.movesLeft !== null && run.movesLeft <= 0);
  const localZeroTime = Boolean(run.timeLeft !== null && run.timeLeft <= 0);
  const needsTerminalReconcile = Boolean(
    coopSession && !ended && csState?.sharedOutcome === 'playing' && csState.connected !== false &&
      (localZeroTime ||
        (localZeroHearts && !csState.localCaged) ||
        (run.hearts !== null && run.maxHearts !== null && hasHeartMismatch(csState, run.hearts, run.maxHearts)) ||
        (localZeroMoves && csState.serverLocalMovesExhausted === false) ||
        ((localZeroHearts || localZeroMoves) && areAllConnectedAlliesDone(csState))),
  );

  useEffect(() => {
    if (!needsTerminalReconcile || !appActive) return;
    const unregister = registerInterval('useCoopFightSync.reconcile');
    const id = setInterval(reconcileTerminalState, 2000);
    return () => { clearInterval(id); unregister(); };
  }, [needsTerminalReconcile, appActive, reconcileTerminalState]);

  // Outbound: flush trailing lethal damage & notify outcome once fight settles
  useEffect(() => {
    if (!coopSession || !ended || coopOutcomeReportedRef.current) return;
    coopOutcomeReportedRef.current = true;
    const remainingDmg = Math.round(run.totalDamage - lastReportedDmgRef.current);
    if (remainingDmg > 0) {
      lastReportedDmgRef.current += remainingDmg;
      unackedLocalDmgRef.current += remainingDmg;
      const extCallbacks = coopSession.callbacks as CoopCombatSession['callbacks'] & CoopCombatTimeSyncCallbacks;
      const flushPayload = { amount: remainingDmg, combo: run.combo, isSet: false, waveIndex: run.wave };
      if (extCallbacks.onDealDamageWithWave) extCallbacks.onDealDamageWithWave(flushPayload);
      else coopSession.callbacks.onDealDamage(flushPayload);
    }
    coopSession.callbacks.onCoopFightOutcome?.(isVictory || coopSession.state.sharedOutcome === 'won' ? 'won' : 'lost', run);
  }, [coopSession, ended, isVictory, run]);

  // Inbound: event pulses, boss HP, wave advances, shared timer, synergy, cage & outcome
  useEffect(() => {
    if (!coopSession) return;
    const cs = coopSession.state;
    const serverWave = typeof cs.waveIndex === 'number' && Number.isFinite(cs.waveIndex) ? Math.max(0, Math.floor(cs.waveIndex)) : null;
    const localWave = runRef.current.wave;
    const serverWaveAhead = serverWave !== null && serverWave > localWave;
    const serverWaveBehind = serverWave !== null && serverWave < localWave;

    const unseenEvents = cs.inboundEvents.filter(ev => !seenInboundEventIdsRef.current.has(ev.id));
    const batchAllyDmg = unseenEvents.reduce((acc, ev) => (ev.kind === 'ally_hit' ? acc + Math.max(1, Math.round(ev.amount)) : acc), 0);
    let reconciledBatchHp = false;
    let remainingBatchVisualDrop = 0;
    let syncedBossInPulse = false;
    let rescuedLocalInPulse = false;

    if (serverWaveAhead && serverWave !== null) {
      unackedLocalDmgRef.current = 0;
      lastSyncedWaveRef.current = serverWave;
      lastSyncedBossHpRef.current = cs.sharedBossHp;
      lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
      syncedBossInPulse = true;
      dispatchRef.current({ type: 'COOP_SYNC_BOSS', foeHp: cs.sharedBossHp, foeMaxHp: cs.sharedBossMaxHp, waveIndex: serverWave, totalWaves: cs.totalWaves });
    } else if (serverWave !== null && serverWave === localWave && lastSyncedWaveRef.current !== serverWave) {
      lastSyncedWaveRef.current = serverWave;
      lastSyncedBossHpRef.current = null;
      lastSyncedBossMaxHpRef.current = null;
    }

    const resolveAllyFighter = (playerId?: string) =>
      (playerId ? cs.allies?.find(a => a.playerId === playerId)?.fighter : undefined) ?? cs.allyFighter;

    for (const ev of unseenEvents) {
      seenInboundEventIdsRef.current.add(ev.id);
      if (seenInboundEventIdsRef.current.size > 240) {
        const first = seenInboundEventIdsRef.current.values().next().value;
        if (first !== undefined) seenInboundEventIdsRef.current.delete(first);
      }

      if (ev.kind === 'ally_hit') {
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        const dmg = Math.max(1, Math.round(ev.amount));
        const applyHp = !serverWaveAhead && !serverWaveBehind;
        if (applyHp) {
          syncedBossInPulse = true;
          if (!reconciledBatchHp) {
            reconciledBatchHp = true;
            const prevServerHp = lastSyncedBossHpRef.current;
            const serverDrop = prevServerHp !== null ? Math.max(0, prevServerHp - cs.sharedBossHp) : 0;
            unackedLocalDmgRef.current = Math.max(0, unackedLocalDmgRef.current - Math.max(0, serverDrop - batchAllyDmg));
            lastSyncedBossHpRef.current = cs.sharedBossHp;
            lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
            const initRec = cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
            remainingBatchVisualDrop = initRec > 0 ? Math.max(0, runRef.current.foeHp - initRec) : 0;
          }
        }
        const reconciledHp = cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
        const visualDrop = applyHp ? Math.min(dmg, remainingBatchVisualDrop) : 0;
        if (applyHp) {
          remainingBatchVisualDrop = Math.max(0, remainingBatchVisualDrop - visualDrop);
          onClearTaunting();
          dispatchRef.current({
            type: 'COOP_SYNC_BOSS',
            foeHp: reconciledHp,
            foeMaxHp: cs.sharedBossMaxHp,
            ...(serverWave !== null ? { waveIndex: serverWave, totalWaves: cs.totalWaves } : {}),
          });
        }
        pulseAllyReaction(ev.isBig || ev.isRainbow || dmg >= 30 ? 'ecstatic' : 'throw', ev.allyPlayerId);
        const volley: CoopAllyVolley = {
          id: ev.id,
          allyPlayerId: ev.allyPlayerId,
          allyFighter: resolveAllyFighter(ev.allyPlayerId),
          allyName: who,
          amount: dmg,
          isRainbow: Boolean(ev.isRainbow),
          isBig: Boolean(ev.isBig || ev.isRainbow || dmg >= 40),
          ...(ev.vfxSource ? { vfxSource: ev.vfxSource } : {}),
          seed: hashBeatSeed(ev.id),
        };
        const hitKind = resolveCoopAllyHitKind(resolveCoopAllyProfile(volley));
        spawnAllyVolley(volley);
        if (animateAllyVolleysRef.current && reconciledHp > 0 && !endedRef.current) {
          if (visualDrop > 0) setAllyPendingDamage(p => p + visualDrop);
          later(() => {
            if (visualDrop > 0) setAllyPendingDamage(p => Math.max(0, p - visualDrop));
            if (!endedRef.current) onAllyImpactRef.current?.(hitKind, dmg);
          }, ALLY_VOLLEY_LEAD_FLIGHT_MS);
        }
      } else if (ev.kind === 'cross_parry') {
        const who = shortCoopName(ev.allyName ?? cs.allyName);
        pulseAllyReaction('ecstatic', ev.allyPlayerId);
        spawnAllyVolley({
          id: ev.id,
          allyPlayerId: ev.allyPlayerId,
          allyFighter: resolveAllyFighter(ev.allyPlayerId),
          allyName: who,
          amount: 0,
          isBig: ev.perfect,
          parryKind: ev.perfect ? 'perfect_parry' : 'parry',
          seed: hashBeatSeed(ev.id),
        });
        showCoopCallout(ev.perfect ? `${who} PERFECT PARRY!` : `${who} PARRIED!`);
      } else if (ev.kind === 'gift_received') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        dispatchRef.current({ type: 'COOP_RECEIVE_GIFT', gift: ev.gift, fromName: who });
        pulseAllyReaction('joy', ev.allyPlayerId);
        if (ev.gift === 'heal') {
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(`${who} sent +1 ♥ HEAL!`);
        } else {
          conductor.triggerPowerup();
          showCoopCallout(ev.gift === 'wild_card' ? `${who} sent a WILD CARD!` : `${who} CLEANSED your board!`);
        }
      } else if (ev.kind === 'ally_rescued') {
        const who = shortCoopName(ev.rescuedName ?? cs.allyName);
        if (ev.isLocal) {
          const reviveHearts = Math.max(1, ev.hearts ?? COOP_REVIVE_HEARTS);
          const rescuerLabel = ev.rescuerName ? shortCoopName(ev.rescuerName) : cs.allies && cs.allies.length > 1 ? 'Your party' : shortCoopName(cs.allyName);
          rescuedLocalInPulse = true;
          dispatchRef.current({ type: 'COOP_SET_CAGED', caged: false, reviveHearts, rescuedByName: rescuerLabel });
          conductor.triggerHeal();
          void triggerHealHaptic();
          showCoopCallout(ev.reason === 'fight_won' ? `Team victory! Revived with ${reviveHearts} ♥` : `${rescuerLabel} revived you! +${reviveHearts} ♥`);
        } else {
          pulseAllyReaction('ecstatic', ev.allyPlayerId);
          showCoopCallout(ev.reason === 'fight_won' ? `${who} returned at ${Math.max(1, ev.hearts ?? COOP_REVIVE_HEARTS)} ♥!` : `${who} is back!`);
        }
      } else if (ev.kind === 'ally_emote') {
        const who = shortCoopName(ev.fromName ?? cs.allyName);
        pulseAllyReaction('joy', ev.allyPlayerId);
        showCoopCallout(`${who} ${COOP_EMOTE_LABELS[ev.emote] ?? `says "${ev.emote}"`}`);
      }
    }

    const hpChanged = lastSyncedBossHpRef.current !== cs.sharedBossHp || lastSyncedBossMaxHpRef.current !== cs.sharedBossMaxHp;
    if (!syncedBossInPulse && !serverWaveBehind && hpChanged) {
      const prevServerHp = lastSyncedBossHpRef.current;
      if (prevServerHp !== null && cs.sharedBossHp < prevServerHp) {
        unackedLocalDmgRef.current = Math.max(0, unackedLocalDmgRef.current - (prevServerHp - cs.sharedBossHp));
      }
      lastSyncedBossHpRef.current = cs.sharedBossHp;
      lastSyncedBossMaxHpRef.current = cs.sharedBossMaxHp;
      const targetHp = cs.sharedBossHp === 0 ? 0 : Math.max(1, cs.sharedBossHp - unackedLocalDmgRef.current);
      if (
        cs.sharedBossHp === 0 || cs.sharedBossMaxHp !== runRef.current.foeMaxHp ||
        targetHp < runRef.current.foeHp || (prevServerHp !== null && targetHp > runRef.current.foeHp)
      ) {
        dispatchRef.current({
          type: 'COOP_SYNC_BOSS',
          foeHp: targetHp,
          foeMaxHp: cs.sharedBossMaxHp,
          ...(serverWave !== null ? { waveIndex: serverWave, totalWaves: cs.totalWaves } : {}),
        });
      }
    }

    if (runRef.current.status === 'playing' && runRef.current.timeLeft !== null) {
      const targetTimeLeft =
        typeof cs.sharedTimeRemainingMs === 'number'
          ? Math.max(0, (cs.sharedTimeRemainingMs - (typeof cs.sharedTimeReceivedAtMs === 'number' ? Math.max(0, Date.now() - cs.sharedTimeReceivedAtMs) : 0)) / 1000)
          : typeof cs.sharedTimeLeft === 'number' ? Math.max(0, cs.sharedTimeLeft) : null;
      if (targetTimeLeft !== null) {
        const nowMs = Date.now();
        const explicitSync = typeof cs.sharedTimeSyncSeq === 'number' && cs.sharedTimeSyncSeq !== lastSyncedTimeSeqRef.current;
        const roundedTarget = Math.round(targetTimeLeft * 10) / 10;
        const prevSync = lastDispatchedTimeSyncRef.current;
        const cooldownOk = !prevSync || (nowMs - prevSync.atMs >= 1000 && Math.abs(prevSync.targetSec - roundedTarget) >= 0.5);
        if (explicitSync || (Math.abs(runRef.current.timeLeft - targetTimeLeft) >= 1.5 && cooldownOk)) {
          if (typeof cs.sharedTimeSyncSeq === 'number') lastSyncedTimeSeqRef.current = cs.sharedTimeSyncSeq;
          lastDispatchedTimeSyncRef.current = { targetSec: roundedTarget, atMs: nowMs };
          if (targetTimeLeft <= 0 && cs.sharedOutcome === 'playing') {
            coopSession.callbacks.onReportTimeout?.();
          } else {
            const timeCap = targetTimeLeft > (runRef.current.timeCap ?? 0) ? Math.ceil(targetTimeLeft) : undefined;
            dispatchRef.current({ type: 'COOP_SYNC_TIME', timeLeft: targetTimeLeft, ...(timeCap !== undefined ? { timeCap } : {}) });
          }
        }
      }
    }

    if (runRef.current.status === 'playing' && cs.sharedSynergy) {
      const nextCounters: Partial<SynergyCounters> = {};
      let hasNewSynergy = false;
      for (const [k, v] of Object.entries(cs.sharedSynergy) as [SynergyAttrId, number | undefined][]) {
        if (typeof v !== 'number' || !Number.isFinite(v)) continue;
        const rounded = Math.round(v);
        const prevSynced = lastSyncedSynergyRef.current[k] ?? 0;
        if (rounded > prevSynced) {
          lastSyncedSynergyRef.current[k] = rounded;
          if (rounded > (runRef.current.synergy[k] ?? 0)) {
            nextCounters[k] = rounded;
            hasNewSynergy = true;
          }
        }
      }
      if (hasNewSynergy) {
        dispatchRef.current({ type: 'COOP_SYNC_SYNERGY', counters: nextCounters });
      }
    }

    const prevPropCaged = prevPropLocalCagedRef.current;
    prevPropLocalCagedRef.current = cs.localCaged;
    if (cs.localCaged && !runRef.current.caged) {
      dispatchRef.current({ type: 'COOP_SET_CAGED', caged: true });
    } else if (prevPropCaged && !cs.localCaged && runRef.current.caged && !rescuedLocalInPulse) {
      dispatchRef.current({
        type: 'COOP_SET_CAGED',
        caged: false,
        reviveHearts: COOP_REVIVE_HEARTS,
        rescuedByName: cs.allies && cs.allies.length > 1 ? 'Your party' : shortCoopName(cs.allyName),
      });
      conductor.triggerHeal();
      void triggerHealHaptic();
      showCoopCallout(`Team victory! Revived with ${COOP_REVIVE_HEARTS} ♥`);
    }

    const isActiveRun = runRef.current.status === 'playing' || runRef.current.status === 'intermission';
    if (cs.sharedOutcome === 'lost' && isActiveRun) {
      dispatchRef.current({ type: 'COOP_FORCE_DEFEAT', reason: cs.sharedDefeatReason ?? 'both_caged' });
    } else if (cs.sharedOutcome === 'won') {
      if (isActiveRun) {
        const finalWaveIdx = Math.max(0, (cs.totalWaves ?? runRef.current.level.foes.length) - 1);
        dispatchRef.current({
          type: 'COOP_SYNC_BOSS',
          foeHp: 0,
          foeMaxHp: cs.sharedBossMaxHp,
          ...(finalWaveIdx > runRef.current.wave ? { waveIndex: finalWaveIdx, totalWaves: cs.totalWaves ?? runRef.current.level.foes.length } : {}),
        });
      } else if (runRef.current.status === 'lost' && !coopOutcomeReportedRef.current) {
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
  }, [coopSession, onClearTaunting, pulseAllyReaction, showCoopCallout, spawnAllyVolley, conductor, runRef, later]);

  const handleSendCoopGift = useCallback((gift: CoopCombatGiftKind, targetPlayerId?: string) => {
    const cs = coopSessionRef.current;
    if (!cs || endedRef.current || cs.state.sharedOutcome !== 'playing' || runRef.current.caged) return;
    const cap = Math.max(1, cs.state.giftChargeMax ?? COOP_GIFT_CHARGE_MAX);
    const usesExternal = cs.state.giftCharge !== undefined;
    if (usesExternal && giftAwaitingExternalResetRef.current) return;
    if ((usesExternal ? cs.state.giftCharge! : localGiftSetsRef.current) < cap) return;
    if (cs.state.allies?.length) {
      const eligible = cs.state.allies.filter(a => a.connected && !a.caged);
      if (eligible.length === 0 || (targetPlayerId && !eligible.some(a => a.playerId === targetPlayerId))) return;
    } else if (!cs.state.allyConnected || cs.state.allyCaged) {
      return;
    }
    const sendGiftFn = cs.callbacks.onSendGift as (gift: CoopCombatGiftKind, targetPlayerId?: string) => boolean | void;
    const sent = sendGiftFn(gift, targetPlayerId);
    if (sent === false) {
      showCoopCallout('Reconnecting — gift not sent yet!');
      return;
    }
    if (usesExternal) giftAwaitingExternalResetRef.current = true;
    localGiftSetsRef.current = 0;
    setLocalGiftSets(0);
    sfx('click');
    conductor.triggerPowerup();
    const targetAlly = targetPlayerId ? cs.state.allies?.find(a => a.playerId === targetPlayerId) : undefined;
    const fallbackAlly = cs.state.allies?.find(a => !a.caged && a.connected) ?? cs.state.allies?.[0];
    const who = shortCoopName(targetAlly?.name ?? fallbackAlly?.name ?? cs.state.allyName);
    showCoopCallout(
      gift === 'heal' ? `Sent +1 ♥ Heal to ${who}!` : gift === 'wild_card' ? `Sent WILD CARD to ${who}!` : `Cleansed ${who}'s board!`,
    );
  }, [conductor, showCoopCallout, runRef]);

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
