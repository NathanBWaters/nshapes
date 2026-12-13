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
}

export const ghostBreakOf = (beat: Pick<Beat, 'lead' | 'row'>): GhostBreak =>
  beat.lead ? 'throw' : beat.row.board === 'flip' ? 'flip' : beat.row.board === 'beam' ? 'vaporise' : 'shatter';

export const useFightFx = (options: FightFxOptions): FightFx => {
  const opts = useRef(options);
  opts.current = options;
  const [beats, setBeats] = useState<Beat[]>([]);
  const [ghosts, setGhosts] = useState<LiveGhost[]>([]);
  const [holds, setHolds] = useState(0);
  const [pendingDamage, setPending] = useState(0);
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
    if (beat.damage > 0) setPending(p => Math.max(0, p - beat.damage));
    setBeats(l => l.map(b => (b.key === beat.key ? { ...b, landed: true } : b)));
    if (!beat.quiet) {
      if (beat.flies && beat.row.to) anchors.bump(beat.row.to);
      beat.row.bump?.forEach(anchors.bump);
    }
    onLand?.(beat);
  }, []);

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
        setBeats(l => [...l, beat]);
        if (beat.source && !beat.quiet) opts.current.anchors.bump(beat.source.anchor);
        if (beat.ghosts.some(Boolean)) {
          const how = ghostBreakOf(beat);
          const ms = how === 'throw' ? Math.max(1, beat.land - beat.at - FRAME_MS) : GHOST_BREAK_MS[how];
          setGhosts(g => g.map(x => (x.beat === beat.key ? { ...x, broken: true, ms } : x)));
          later(() => setGhosts(g => g.filter(x => x.beat !== beat.key)), ms + GHOST_SLACK_MS);
        }
      }, beat.at);
      later(() => land(beat), beat.land);
      later(() => setBeats(l => l.filter(b => b.key !== beat.key)), beat.at + beat.life);
    }
    return slip;
  }, [later, land]);

  const play = useCallback((script: Script) => {
    const all = script.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    const damage = scriptDamage(script);
    if (damage > 0) setPending(p => p + damage);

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
    if (covers.length) setGhosts(g => [...g, ...covers]);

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
  }, [later, playBeats, showNextCutIn, showTimedBanner]);

  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout); timers.current.clear();
    cutQueue.current = []; lastAmbient.current.clear();
    setBeats([]); setGhosts([]); setHolds(0); setPending(0); setCutIn(null); setBanner(null);
  }, []);

  return useMemo(
    () => ({ play, reset, busy: holds > 0, pendingDamage, beats, ghosts, cutIn, dismissCutIn, banner }),
    [play, reset, holds, pendingDamage, beats, ghosts, cutIn, dismissCutIn, banner]
  );
};
