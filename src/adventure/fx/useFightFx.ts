/**
 * Plays `Script` segments: schedules beats & ghost covers, fires `onLand`, and holds the fight clock while busy.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card, WeaponRarity } from '@/types';
import type { SynergyAttrId } from '../types';
import type { Anchors } from './anchors';
import { resolveCardExitMorph } from './cardMorphs';
import { fxMs } from './clock';
import { dominantBeatForSlot, profileForBeat, resolveBeatWeaponArtwork, type WeaponVfxProfile } from './dopamineMax';
import { FX_BUDGET, scriptDamage } from './script';
import type { Beat, Script, Segment } from './types';
import { GHOST_BREAK_MS, type GhostBreak } from './visuals';

const GHOST_SLACK_MS = FX_BUDGET.ghostSlackMs;
const AMBIENT_GAP_MS = 900;
const BANNER_MS = 2700;
const FRAME_MS = 16;
const MAX_SLIP_MS = 60;

export interface LiveGhost {
  key: string;
  beat: string;
  slot: number;
  card: Card;
  broken: boolean;
  how: GhostBreak;
  color: string;
  order: number;
  ms: number;
  morphSynergy?: SynergyAttrId | null;
  dopamineProfile?: WeaponVfxProfile | null;
  weaponName?: string | null;
  weaponRarity?: WeaponRarity;
  damage?: number;
  finishingBlow?: boolean;
  dominantOverride?: boolean;
}

export interface FightFxOptions {
  anchors: Anchors;
  reduced?: boolean;
  onSegment?: (segment: Extract<Segment, { kind: 'beats' }>) => number | null | void;
  onLand?: (beat: Beat) => void;
}

export interface FightFxStageSnapshot {
  beats: Beat[];
  ghosts: LiveGhost[];
}

export interface FightFx {
  play: (script: Script) => void;
  reset?: () => void;
  busy: boolean;
  pendingDamage: number;
  beats: Beat[];
  ghosts: LiveGhost[];
  cutIn: { recipes: string[]; key: number } | null;
  dismissCutIn: () => void;
  banner: { recipes: string[]; key: number } | null;
  /** External-store subscription used by `FxStage` so high-frequency beat/ghost updates never re-render the parent fight screen. */
  subscribeStage?: (listener: () => void) => () => void;
  getStageSnapshot?: () => FightFxStageSnapshot;
  /** Optional external-store subscription for `pendingDamage` so HUD HP bars can update without re-rendering the entire screen. */
  subscribePending?: (listener: () => void) => () => void;
  getPendingSnapshot?: () => number;
}

interface StageStore {
  snapshot: FightFxStageSnapshot;
  pendingDamage: number;
  beatsObserved: boolean;
  pendingObserved: boolean;
  listeners: Set<() => void>;
  pendingListeners: Set<() => void>;
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => FightFxStageSnapshot;
  subscribePending: (listener: () => void) => () => void;
  getPendingSnapshot: () => number;
  commit: (nextBeats: Beat[], nextGhosts: LiveGhost[], onHasBeatsChange: (hasBeats: boolean) => void) => void;
  commitPending: (nextPending: number, onPendingChange: (next: number) => void) => void;
}

const createStageStore = (): StageStore => {
  const store: StageStore = {
    snapshot: { beats: [], ghosts: [] },
    pendingDamage: 0,
    beatsObserved: false,
    pendingObserved: false,
    listeners: new Set(),
    pendingListeners: new Set(),
    subscribe: listener => {
      store.listeners.add(listener);
      return () => { store.listeners.delete(listener); };
    },
    getSnapshot: () => store.snapshot,
    subscribePending: listener => {
      store.pendingListeners.add(listener);
      return () => { store.pendingListeners.delete(listener); };
    },
    getPendingSnapshot: () => store.pendingDamage,
    commit: (nextBeats, nextGhosts, onHasBeatsChange) => {
      const prevHas = store.snapshot.beats.length > 0;
      const nextHas = nextBeats.length > 0;
      if (nextBeats === store.snapshot.beats && nextGhosts === store.snapshot.ghosts) return;
      store.snapshot = { beats: nextBeats, ghosts: nextGhosts };
      if (store.beatsObserved && prevHas !== nextHas) onHasBeatsChange(nextHas);
      store.listeners.forEach(fn => fn());
    },
    commitPending: (nextPending, onPendingChange) => {
      if (nextPending === store.pendingDamage) return;
      store.pendingDamage = nextPending;
      if (store.pendingObserved) onPendingChange(nextPending);
      store.pendingListeners.forEach(fn => fn());
    },
  };
  return store;
};

export const ghostBreakOf = (beat: Pick<Beat, 'lead' | 'row'>): GhostBreak =>
  beat.lead ? 'throw' : beat.row.board === 'flip' ? 'flip' : beat.row.board === 'beam' ? 'vaporise' : 'shatter';

export const useFightFx = (options: FightFxOptions): FightFx => {
  const opts = useRef(options);
  opts.current = options;
  const [stageStore] = useState(createStageStore);
  const [hasBeats, setHasBeats] = useState(false);
  const [holds, setHolds] = useState(0);
  const [pendingDamageState, setPendingState] = useState(0);
  const [cutIn, setCutIn] = useState<FightFx['cutIn']>(null);
  const [banner, setBanner] = useState<FightFx['banner']>(null);

  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const dead = useRef(false);
  const seq = useRef(0);
  const cutQueue = useRef<{ recipes: string[]; done: () => void }[]>([]);
  const lastAmbient = useRef(new Map<string, number>());

  useEffect(() => {
    dead.current = false;
    const all = timers.current;
    return () => { dead.current = true; all.forEach(clearTimeout); all.clear(); };
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => { timers.current.delete(t); if (!dead.current) fn(); }, fxMs(ms));
    timers.current.add(t);
  }, []);

  const showNextCutIn = useCallback(() => {
    const next = cutQueue.current[0];
    setCutIn(next ? { recipes: next.recipes, key: ++seq.current } : null);
  }, []);

  const dismissCutIn = useCallback(() => {
    cutQueue.current.shift()?.done();
    showNextCutIn();
  }, [showNextCutIn]);

  const showTimedBanner = useCallback((recipes: string[]) => {
    const key = ++seq.current;
    setBanner({ recipes, key });
    later(() => setBanner(b => (b?.key === key ? null : b)), BANNER_MS);
  }, [later]);

  const land = useCallback((beat: Beat) => {
    const { anchors, onLand } = opts.current;
    if (beat.damage > 0) {
      stageStore.commitPending(Math.max(0, stageStore.pendingDamage - beat.damage), setPendingState);
    }
    const cur = stageStore.snapshot;
    let changed = false;
    const nextBeats = cur.beats.map(b => {
      if (b.key !== beat.key || b.landed) return b;
      changed = true;
      return { ...b, landed: true };
    });
    if (changed) stageStore.commit(nextBeats, cur.ghosts, setHasBeats);
    if (!beat.quiet) {
      if (beat.flies && beat.row.to) anchors.bump(beat.row.to);
      beat.row.bump?.forEach(anchors.bump);
    }
    onLand?.(beat);
  }, [stageStore]);

  const playBeats = useCallback((segment: Extract<Segment, { kind: 'beats' }>): number => {
    const late = Number(opts.current.onSegment?.(segment));
    const slip = Number.isFinite(late) ? Math.max(0, Math.min(MAX_SLIP_MS, late)) : 0;
    for (const planned of segment.beats) {
      const beat: Beat = slip === 0
        ? planned
        : planned.lead && !planned.quiet
          ? { ...planned, land: planned.land + slip, cue: planned.cue + slip, life: planned.life + slip }
          : { ...planned, at: planned.at + slip, land: planned.land + slip, cue: planned.cue + slip };
      if (beat.row.ambient) {
        const now = Date.now();
        if (now - (lastAmbient.current.get(beat.event.type) ?? 0) < fxMs(AMBIENT_GAP_MS)) continue;
        lastAmbient.current.set(beat.event.type, now);
      }
      later(() => {
        const cur = stageStore.snapshot;
        const nextBeats = [...cur.beats, beat];
        let nextGhosts = cur.ghosts;
        if (beat.source && !beat.quiet) opts.current.anchors.bump(beat.source.anchor);
        if (beat.ghosts.some(Boolean)) {
          const how = ghostBreakOf(beat);
          const ms = how === 'throw' ? Math.max(1, beat.land - beat.at - FRAME_MS) : GHOST_BREAK_MS[how];
          const delays = beat.slotDelays;
          const isStaggered = Boolean(delays && delays.some(d => d > 0));
          if (isStaggered && delays) {
            const immediateKeys = new Set<string>();
            beat.ghosts.forEach((card, i) => {
              if (!card) return;
              const slot = beat.slots[i];
              if (slot === undefined) return;
              const ghostKey = `${beat.key}:${slot}`;
              const d = Math.max(0, delays[i] ?? 0);
              if (d === 0) {
                immediateKeys.add(ghostKey);
              } else {
                later(() => {
                  const snap = stageStore.snapshot;
                  let changed = false;
                  const updated = snap.ghosts.map(x => {
                    if (x.key !== ghostKey || x.broken) return x;
                    changed = true;
                    return { ...x, broken: true, ms };
                  });
                  if (changed) stageStore.commit(snap.beats, updated, setHasBeats);
                }, d);
              }
              later(() => {
                const snap = stageStore.snapshot;
                const filtered = snap.ghosts.filter(x => x.key !== ghostKey);
                if (filtered.length !== snap.ghosts.length) stageStore.commit(snap.beats, filtered, setHasBeats);
              }, d + ms + GHOST_SLACK_MS);
            });
            if (immediateKeys.size > 0) {
              nextGhosts = cur.ghosts.map(x => (immediateKeys.has(x.key) ? { ...x, broken: true, ms } : x));
            }
          } else {
            nextGhosts = cur.ghosts.map(x => (x.beat === beat.key ? { ...x, broken: true, ms } : x));
            later(() => {
              const snap = stageStore.snapshot;
              const filtered = snap.ghosts.filter(x => x.beat !== beat.key);
              if (filtered.length !== snap.ghosts.length) stageStore.commit(snap.beats, filtered, setHasBeats);
            }, ms + GHOST_SLACK_MS);
          }
        }
        stageStore.commit(nextBeats, nextGhosts, setHasBeats);
      }, beat.at);
      later(() => land(beat), beat.land);
      later(() => {
        const snap = stageStore.snapshot;
        const filtered = snap.beats.filter(b => b.key !== beat.key);
        if (filtered.length !== snap.beats.length) stageStore.commit(filtered, snap.ghosts, setHasBeats);
      }, beat.at + beat.life);
    }
    return slip;
  }, [later, land, stageStore]);

  const play = useCallback((script: Script) => {
    const all = script.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    const damage = scriptDamage(script);
    if (damage > 0) {
      stageStore.commitPending(stageStore.pendingDamage + damage, setPendingState);
    }

    const covers: LiveGhost[] = [];
    for (const b of all) {
      if (b.quiet) continue;
      const sourceWeaponId = b.source?.ref.startsWith('weapon:') ? b.source.ref.slice(7) : null;
      const dopamineProfile = profileForBeat(b);
      const how = ghostBreakOf(b);
      b.ghosts.forEach((card, i) => {
        if (!card) return;
        const slot = b.slots[i];
        const dominant = how === 'flip' ? b : (dominantBeatForSlot(all, slot) ?? b);
        const dominantArtwork = how === 'flip' ? null : resolveBeatWeaponArtwork(dominant);
        covers.push({
          key: `${b.key}:${slot}`, beat: b.key, slot, card, broken: false, how,
          color: dominant.row.color, order: i, ms: GHOST_BREAK_MS[how],
          morphSynergy: resolveCardExitMorph(b.event, card, sourceWeaponId),
          dopamineProfile: dominant.key === b.key ? dopamineProfile : profileForBeat(dominant),
          weaponName: dominantArtwork?.weaponName ?? null, weaponRarity: dominantArtwork?.weaponRarity,
          damage: dominant.damage, finishingBlow: Boolean(b.finishingBlow || dominant.finishingBlow),
          dominantOverride: how !== 'flip' && b.lead && dominant.key !== b.key && !dominant.lead && dominant.damage > b.damage,
        });
      });
    }
    if (covers.length) {
      const cur = stageStore.snapshot;
      stageStore.commit(cur.beats, [...cur.ghosts, ...covers], setHasBeats);
    }

    const reduced = !!opts.current.reduced;
    const holdsClock = !reduced && script.segments.some(s => s.kind === 'cutIn' || (s.kind === 'beats' && s.total > 0));
    if (holdsClock) setHolds(h => h + 1);
    opts.current.anchors.measure();

    const run = (index: number) => {
      if (dead.current) return;
      const segment = script.segments[index];
      if (!segment) { if (holdsClock) setHolds(h => Math.max(0, h - 1)); return; }
      const next = () => run(index + 1);
      if (segment.kind === 'banner' || (segment.kind === 'cutIn' && reduced)) { showTimedBanner(segment.recipes); next(); return; }
      if (segment.kind === 'cutIn') {
        cutQueue.current.push({ recipes: segment.recipes, done: next });
        if (cutQueue.current.length === 1) showNextCutIn();
        return;
      }
      const slip = playBeats(segment);
      if (segment.total > 0) later(next, segment.total + slip);
      else next();
    };
    run(0);
  }, [later, playBeats, showNextCutIn, showTimedBanner, stageStore]);

  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout); timers.current.clear();
    cutQueue.current = []; lastAmbient.current.clear();
    stageStore.commit([], [], setHasBeats);
    stageStore.commitPending(0, setPendingState);
    setHolds(0); setCutIn(null); setBanner(null);
  }, [stageStore]);

  return useMemo(() => {
    void hasBeats;
    void pendingDamageState;
    return {
      play,
      reset,
      busy: holds > 0,
      get pendingDamage() {
        stageStore.pendingObserved = true;
        return stageStore.pendingDamage;
      },
      get beats() {
        stageStore.beatsObserved = true;
        return stageStore.snapshot.beats;
      },
      get ghosts() {
        return stageStore.snapshot.ghosts;
      },
      cutIn,
      dismissCutIn,
      banner,
      subscribeStage: stageStore.subscribe,
      getStageSnapshot: stageStore.getSnapshot,
      subscribePending: stageStore.subscribePending,
      getPendingSnapshot: stageStore.getPendingSnapshot,
    };
  }, [play, reset, holds, pendingDamageState, hasBeats, cutIn, dismissCutIn, banner, stageStore]);
};
