/**
 * Plays scripts (fx/script.ts): mounts each beat when its time comes, tells
 * the HUD when it lands, and says whether anything is still playing, which is
 * what stops the fight clock while a cascade runs.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Card, WeaponRarity } from '@/types';
import type { SynergyAttrId } from '../types';
import type { Anchors } from './anchors';
import { resolveCardExitMorph } from './cardMorphs';
import { fxMs } from './clock';
import {
  dominantBeatForSlot,
  profileForBeat,
  resolveBeatWeaponArtwork,
  type WeaponVfxProfile,
} from './dopamineMax';
import { FX_BUDGET, scriptDamage } from './script';
import type { Beat, Script, Segment } from './types';
import { GHOST_BREAK_MS, type GhostBreak } from './visuals';

/** A ghost stays mounted this much longer than it takes to break */
const GHOST_SLACK_MS = FX_BUDGET.ghostSlackMs;
/** An ambient effect of one kind plays at most this often */
const AMBIENT_GAP_MS = 900;
/** How long the small banner stays up when effects are off */
const BANNER_MS = 2700;
/** One frame of the screen */
const FRAME_MS = 16;
/** The longest the stage waits for the band's next note ( band caps at 32 ms) */
const MAX_SLIP_MS = 60;

export interface LiveGhost {
  key: string;
  beat: string;
  slot: number;
  card: Card;
  broken: boolean;
  how: GhostBreak;
  color: string;
  /** Position among the ghosts of its beat */
  order: number;
  /** How long it takes to break (a thrown card: its whole flight, so it arrives as its beat lands) */
  ms: number;
  /** Optional 15-node Synergy Graph exit morph glyph shown inside the existing break budget */
  morphSynergy?: SynergyAttrId | null;
  /** Optional Dopamine Max visual identity driving bespoke physical card destruction */
  dopamineProfile?: WeaponVfxProfile | null;
  /** Canonical weapon name for rendering the weapon's own `<WeaponArtwork>` SVG on the card */
  weaponName?: string | null;
  /** Weapon rarity trim forwarded to `<WeaponArtwork>` (`'legendary'` on active evolutions) */
  weaponRarity?: WeaponRarity;
  /** Effective damage dealt by the dominant effect taking charge of this card (scales launch distance) */
  damage?: number;
  /** True when part of a battle-winning finishing blow (simulates 2× damage for extra launch weight) */
  finishingBlow?: boolean;
  /** True when a higher-damage weapon/effect took visual charge of a lead Set's card slot */
  dominantOverride?: boolean;
}

export interface FightFxOptions {
  anchors: Anchors;
  /** Effects are off: evolutions show a small banner instead of the cut-in */
  reduced?: boolean;
  /**
   * A stretch of beats starts now (the band plays its sounds). It may return how
   * much later than planned its sounds will be heard (ms, the wait for the band's
   * next note): every landing waits as long, so the picture lands on the sound.
   */
  onSegment?: (segment: Extract<Segment, { kind: 'beats' }>) => number | null | void;
  /** A beat reached its target: the HUD reacts */
  onLand?: (beat: Beat) => void;
}

export interface FightFx {
  play: (script: Script) => void;
  /** Cancel all active timers, beats, ghosts, and overlays (used by Highlight Replay stepping/replays). */
  reset?: () => void;
  /** Something is still playing, or a cut-in is waiting for a tap: the fight clock stands still */
  busy: boolean;
  /** Damage of beats that have not landed yet: the HP bar shows it as still there */
  pendingDamage: number;
  beats: Beat[];
  ghosts: LiveGhost[];
  /** Recipe ids of the evolution cut-in on screen; `key` changes with every new one */
  cutIn: { recipes: string[]; key: number } | null;
  dismissCutIn: () => void;
  /** Effects off: recipe ids of the evolution banner on screen */
  banner: { recipes: string[]; key: number } | null;
}

/** How a beat's covering card transitions: Set cards fly, beams vaporise, face-down reveals flip up, the rest shatter. */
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
    return () => {
      dead.current = true;
      all.forEach(clearTimeout);
      all.clear();
    };
  }, []);

  const later = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timers.current.delete(t);
      if (!dead.current) fn();
    }, fxMs(ms));
    timers.current.add(t);
  }, []);

  const showNextCutIn = useCallback(() => {
    const next = cutQueue.current[0];
    setCutIn(next ? { recipes: next.recipes, key: ++seq.current } : null);
  }, []);

  const dismissCutIn = useCallback(() => {
    const shown = cutQueue.current.shift();
    shown?.done();
    showNextCutIn();
  }, [showNextCutIn]);

  const land = useCallback((beat: Beat) => {
    const { anchors, onLand } = opts.current;
    if (beat.damage > 0) setPending(p => Math.max(0, p - beat.damage));
    // The impact is drawn on this commit, together with the HP bar and the HUD's reaction: one event, one frame
    setBeats(l => l.map(b => (b.key === beat.key ? { ...b, landed: true } : b)));
    if (!beat.quiet) {
      if (beat.flies && beat.row.to) anchors.bump(beat.row.to);
      beat.row.bump?.forEach(anchors.bump);
    }
    onLand?.(beat);
  }, []);

  /** Plays a stretch of beats; returns how much later than planned they land (ms) */
  const playBeats = useCallback((segment: Extract<Segment, { kind: 'beats' }>): number => {
    const late = Number(opts.current.onSegment?.(segment));
    const slip = Number.isFinite(late) ? Math.max(0, Math.min(MAX_SLIP_MS, late)) : 0;
    for (const planned of segment.beats) {
      // The Set's own cards still leave at once (they answer the tap); they just fly a little longer.
      // Everything else, the text-only beats of effects-off included, simply waits for its sound.
      const beat: Beat = slip === 0
        ? planned
        : planned.lead && !planned.quiet
          ? { ...planned, land: planned.land + slip, cue: planned.cue + slip, life: planned.life + slip }
          : { ...planned, at: planned.at + slip, land: planned.land + slip, cue: planned.cue + slip };
      if (beat.row.ambient) {
        // The same warning again within a second: once is enough
        const now = Date.now();
        if (now - (lastAmbient.current.get(beat.event.type) ?? 0) < fxMs(AMBIENT_GAP_MS)) continue;
        lastAmbient.current.set(beat.event.type, now);
      }
      later(() => {
        setBeats(l => [...l, beat]);
        if (beat.source && !beat.quiet) opts.current.anchors.bump(beat.source.anchor);
        if (beat.ghosts.some(Boolean)) {
          const how = ghostBreakOf(beat);
          // A thrown card flies for exactly as long as its beat takes to land
          // (one frame less: its flight starts on the commit after this one, the impact is drawn on the landing's own commit)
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

    // The engine has already dealt the next cards: cover them with what was there until each beat arrives
    const covers: LiveGhost[] = [];
    for (const b of all) {
      if (b.quiet) continue;
      const sourceWeaponId = b.source?.ref.startsWith('weapon:')
        ? b.source.ref.slice('weapon:'.length)
        : null;
      const dopamineProfile = profileForBeat(b);
      b.ghosts.forEach((card, i) => {
        const how = ghostBreakOf(b);
        const slot = b.slots[i];
        if (card) {
          // Whichever interacting effect deals the MOST damage on this slot takes visual charge of the card,
          // except in-place face-down flip reveals which always play cleanly on their surviving slot.
          const dominant = how === 'flip' ? b : (dominantBeatForSlot(all, slot) ?? b);
          const dominantProfile = dominant.key === b.key ? dopamineProfile : profileForBeat(dominant);
          const dominantArtwork = how === 'flip' ? null : resolveBeatWeaponArtwork(dominant);
          const dominantOverride =
            how !== 'flip' &&
            b.lead &&
            dominant.key !== b.key &&
            !dominant.lead &&
            dominant.damage > b.damage;
          covers.push({
            key: `${b.key}:${slot}`,
            beat: b.key,
            slot,
            card,
            broken: false,
            how,
            color: dominant.row.color,
            order: i,
            ms: GHOST_BREAK_MS[how],
            morphSynergy: resolveCardExitMorph(b.event, card, sourceWeaponId),
            dopamineProfile: dominantProfile,
            weaponName: dominantArtwork?.weaponName ?? null,
            weaponRarity: dominantArtwork?.weaponRarity,
            damage: dominant.damage,
            finishingBlow: Boolean(b.finishingBlow || dominant.finishingBlow),
            dominantOverride,
          });
        }
      });
    }
    if (covers.length) setGhosts(g => [...g, ...covers]);

    const reduced = !!opts.current.reduced;
    const holdsClock = !reduced && script.segments.some(s => s.kind === 'cutIn' || (s.kind === 'beats' && s.total > 0));
    if (holdsClock) setHolds(h => h + 1);
    opts.current.anchors.measure();

    // Segments play one after another on timers (no promises: a cut-in simply holds the chain until it is dismissed)
    const run = (index: number) => {
      if (dead.current) return;
      const segment = script.segments[index];
      if (!segment) {
        if (holdsClock) setHolds(h => Math.max(0, h - 1));
        return;
      }
      const next = () => run(index + 1);
      if (segment.kind === 'banner') {
        const key = ++seq.current;
        setBanner({ recipes: segment.recipes, key });
        later(() => setBanner(b => (b?.key === key ? null : b)), BANNER_MS);
        next();
        return;
      }
      if (segment.kind === 'cutIn') {
        if (reduced) {
          const key = ++seq.current;
          setBanner({ recipes: segment.recipes, key });
          later(() => setBanner(b => (b?.key === key ? null : b)), BANNER_MS);
          next();
          return;
        }
        cutQueue.current.push({ recipes: segment.recipes, done: next });
        if (cutQueue.current.length === 1) showNextCutIn();
        return;
      }
      const slip = playBeats(segment);
      if (segment.total > 0) later(next, segment.total + slip);
      else next();
    };
    run(0);
  }, [later, playBeats, showNextCutIn]);

  const reset = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current.clear();
    cutQueue.current = [];
    lastAmbient.current.clear();
    setBeats([]);
    setGhosts([]);
    setHolds(0);
    setPending(0);
    setCutIn(null);
    setBanner(null);
  }, []);

  return useMemo(
    () => ({ play, reset, busy: holds > 0, pendingDamage, beats, ghosts, cutIn, dismissCutIn, banner }),
    [play, reset, holds, pendingDamage, beats, ghosts, cutIn, dismissCutIn, banner]
  );
};
