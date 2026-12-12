/**
 * The stage: a layer over the whole fight that draws what is playing.
 *
 * It only reads the catalog row of each beat and the anchors' positions, so a
 * new event type or a new HUD part needs no change here. Everything is sized
 * from the cards on the board, so it scales with the screen.
 */
import React, { memo, useMemo } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useDopamineMaxEnabled, useEdgeBounceEnabled } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, MS } from '@/utils/motion';
import type { Anchors } from './anchors';
import { BIG_HIT_ACCENT, FX_COLOR } from './catalog';
import { buildCoopAllyStagePayload, type CoopAllyVolley } from './coopAllyVolley';
import { CoopAllyVolleyOverlay } from './CoopAllyVolleyOverlay';
import { DopamineMaxLayer, isFoeOrSourBeat, type StageAllyVolleyPayload } from './dopamineMax';
import { CARD_FLIP_MIDPOINT_MS } from './script';
import type { AnchorName, Beat, HitTier, Point, Rect } from './types';
import type { FightFx } from './useFightFx';
import {
  Banner,
  Beam,
  BEAM_TIMING,
  CardMorphPop,
  centerOf,
  Comet,
  Explosion,
  explosionSlotBudgets,
  Flames,
  Flash,
  FlipSparkles,
  Ghost,
  ghostBendOf,
  Puff,
  Ring,
  Sparkles,
  Stamp,
  Starburst,
  Sweep,
  SwishRibbon,
  Tag,
  Ticks,
  unitOf,
} from './visuals';

/** Most orbs one beat sends, however many cards it touched */
const MAX_ORBS = 3;
/** Each orb leaves this long after the one before (and they all arrive together) */
const ORB_GAP_MS = 45;
const RAINBOW = ['#C93B36', '#F2C744', '#246960', '#1E73B8', '#8E62B8'];

interface Size { w: number; h: number }

/** Cards on the same line (within half a card of each other on that axis) */
const aligned = (rects: Rect[], axis: 'x' | 'y'): boolean =>
  rects.length >= 2 && rects.every(r => Math.abs(r[axis] - rects[0][axis]) < (axis === 'x' ? r.w : r.h) / 2);

/**
 * Contact edge where thrown Set cards hit the foe: keeps impact sparks
 * at the true hitbox/hurtbox intersection so the foe's face stays unobstructed.
 */
export const impactEdgeOf = (r: Rect): Point => ({
  x: r.x + r.w * 0.16,
  y: r.y + r.h * 0.46,
});

/**
 * Proportional lead starburst diameter clamped to `[34..128]` px:
 * scales with target width so compact foes are never engulfed by an oversized blob.
 */
export const leadStarburstSize = (targetRect: Rect, tier: HitTier): number =>
  Math.max(34, Math.min(128, Math.round(targetRect.w * (0.72 + tier * 0.14))));

/**
 * Where the words pop for something that landed on this part of the HUD.
 * The foe stands at the right of the battle stage: the Set's own number sits
 * on it, and the rest fan out to its left in two columns. Elsewhere they
 * stack under the chip.
 */
const labelPoint = (to: AnchorName, r: Rect, lane: number, lead: boolean, maxX = 0): Point => {
  // Keep hero / hearts / shield stamps cleanly ABOVE the stage chips so they NEVER collide into the weapon belt!
  if (to === 'hearts' || to === 'fighter' || to === 'graces') {
    return { x: r.x + r.w * 0.5 + 10, y: Math.max(12, r.y - 18 - (lane % 2) * 18) };
  }
  // Float coin gain stamps (`+3¢` / `+1¢`) cleanly LEFT of the coin pill along the open corrugated apron (never overlapping TraitChecks!)
  if (to === 'coins') {
    return { x: Math.max(48, r.x - 28 - (lane % 3) * 44), y: r.y + r.h * 0.52 };
  }
  if (to !== 'foe') return { x: r.x + r.w / 2, y: r.y + r.h + 13 + (lane % 3) * 18 };
  // Offset lead damage stamp (`-10`) cleanly inside the open right stage pocket clear of Sunny Gecko's cheek AND x = maxX (`t1_out_04.jpg`)
  if (lead) {
    const rawX = r.x + r.w + 30;
    const x = maxX > 0 ? Math.min(maxX - 48, rawX) : rawX;
    return { x, y: r.y + r.h * 0.38 };
  }
  // Non-lead foe labels stack cleanly in one vertical column to the left of the foe so follow-up
  // pills (`BLAST +18`, `LASER +12`, `RICOCHET +9`) stay clear of even Tier-3 MEGA starbursts.
  const n = Math.max(0, lane - 1);
  return { x: Math.max(82, r.x - 104), y: r.y + 18 + (n % 4) * 24 };
};

/**
 * Split a lead damage callout (`"14 DMG"`, `"MEGA 60 DMG"`, `"RAINBOW 18 DMG"`,
 * `"MEGA SURGE 260 DMG"`) into the big positive number (`"14"`), compact unit (`"DMG"`),
 * and optional header badge (`"MEGA"`, `"RAINBOW"`). All parts ride inside one unified
 * `Stamp` over the golden starburst so nothing overlaps and no minus sign ever appears.
 */
export const leadParts = (label: string): { word: string | null; number: string; unit: string | null } => {
  const trimmed = label.trim();
  const dmgMatch = /^(?:(.+?)\s+)?(\d[\d.,KMB]*)\s+DMG$/i.exec(trimmed);
  if (dmgMatch) {
    const prefix = dmgMatch[1]?.trim() ?? '';
    return {
      word: prefix || null,
      number: dmgMatch[2],
      unit: 'DMG',
    };
  }
  const numTail = /^(.+?)\s+(\d[\d.,KMB]*)$/.exec(trimmed);
  if (numTail) {
    return { word: numTail[1], number: numTail[2], unit: null };
  }
  return { word: null, number: trimmed, unit: null };
};

const BeatView: React.FC<{ beat: Beat; anchors: Anchors; size: Size; hideWeaponNameTags?: boolean; suppressKoBanner?: boolean; dopamineActive?: boolean }> = React.memo(({ beat, anchors, size, hideWeaponNameTags, suppressKoBanner, dopamineActive }) => {
  const { row } = beat;
  const bigTier = beat.bigTier ?? beat.tier;
  const bigAccent = BIG_HIT_ACCENT[bigTier];
  const rectsOf = (slots: number[]) => slots.map(i => anchors.rect(`slot:${i}`)).filter((r): r is Rect => !!r);
  const middle: Rect = { x: size.w / 2 - 20, y: Math.min(120, size.h * 0.2), w: 40, h: 40 };
  const color = beat.sour ? FX_COLOR.sour : row.color;
  const labelColor = beat.sour ? FX_COLOR.sour : row.labelColor ?? row.color;

  if (beat.quiet) {
    if (row.board === 'flip') {
      const flippedRects = rectsOf(beat.slots);
      const first = flippedRects[0];
      const at = first
        ? { x: first.x + first.w / 2, y: Math.max(18, first.y + 8) }
        : { x: middle.x + 20, y: middle.y + beat.lane * 20 };
      return (
        <>
          {flippedRects.map((r, i) => (
            <Flash key={`${beat.key}-rf-${i}`} rect={r} color="#FFE875" ms={ACCESSIBLE.fadeMs * 2} />
          ))}
          {beat.label && (
            <Stamp
              at={at}
              text={beat.label}
              color={labelColor}
              tier={beat.tier}
              bigTier={bigTier}
              sticker
              lead={false}
              sour={false}
              maxX={size.w}
            />
          )}
        </>
      );
    }
    const foe = anchors.rect('foe');
    const at = foe ? labelPoint('foe', foe, beat.lane, beat.lead, size.w) : { x: middle.x + 20, y: middle.y + beat.lane * 20 };
    if (!beat.label) return null;
    if (beat.lead && foe) {
      const parts = leadParts(beat.label);
      return (
        <Stamp
          at={at}
          text={parts.number}
          unit={parts.unit ?? undefined}
          topWord={parts.word ?? undefined}
          topWordColor={bigAccent.wordColor ?? labelColor}
          color={labelColor}
          tier={beat.tier}
          bigTier={bigTier}
          lead
          sour={beat.sour}
          maxX={size.w}
        />
      );
    }
    return <Stamp at={at} text={beat.label} color={labelColor} tier={beat.tier} bigTier={bigTier} sticker={!beat.lead} lead={false} sour={beat.sour} maxX={size.w} />;
  }

  const cards = rectsOf(beat.slots);
  const board = anchors.rect('board');
  const fighter = anchors.rect('fighter');
  const sample = cards[0] ?? anchors.rect('slot:0');
  const unit = sample ? unitOf(sample) : 90;
  const flight = beat.land - beat.at;
  const sourceRect = beat.source ? anchors.rect(beat.source.anchor) : null;
  const fromRect = row.from && row.from !== 'set' ? anchors.rect(row.from) : null;
  /** The foe's moves fly TO the board; everything else flies from it */
  const inbound = row.to === 'board';

  // Bad news does not twinkle
  const boardFx = beat.sour && row.board === 'sparkle' ? 'puff' : row.board;
  // Where the board effect plays: on its cards, or on the place the row starts from (the foe healing, the foe going down)
  const places = cards.length ? cards : row.board && fromRect ? [fromRect] : [];
  const boardDelay = inbound ? flight : 0;
  /** The Set's own cards are thrown at the foe: they are the projectile, so nothing else flies or rings with them */
  const thrown = beat.lead && beat.ghosts.some(Boolean);

  // What flies, from where, to where
  const targetRect = !beat.flies ? null : inbound ? cards[0] ?? board : row.to ? anchors.rect(row.to) : null;
  const end = targetRect ? centerOf(targetRect) : null;
  const impactAt = targetRect && row.to === 'foe' ? impactEdgeOf(targetRect) : end;
  const launch = rectsOf(beat.launch);
  const starts: Point[] = !end
    ? []
    : inbound
      ? [centerOf(fromRect ?? middle)]
      : launch.length
        ? launch.slice(0, MAX_ORBS).map(centerOf)
        : [centerOf(sourceRect ?? fromRect ?? fighter ?? middle)];
  // The Set's own hit is the one to feel: its orbs are bigger than anything it sets off
  const orbSize = Math.max(12, Math.min(20, unit * 0.2)) * (beat.lead ? 1.5 : 1) + beat.tier * 4;

  // Where the words go. Only the Set's own number is bare; everything else is a tag, so it reads over whatever is under it.
  const label = beat.label;
  const sticker = !beat.lead;
  let labelAt: Point;
  if (end && targetRect && row.to && !inbound) labelAt = labelPoint(row.to, targetRect, beat.lane, beat.lead, size.w);
  else if (boardFx === 'flip' && places.length) labelAt = { x: places[0].x + places[0].w / 2, y: Math.max(18, places[0].y + 8) };
  else if (places.length) labelAt = { x: places[0].x + places[0].w / 2, y: places[0].y + places[0].h * 0.34 + (beat.lane % 3) * 20 };
  else if (row.sweep && board) labelAt = { x: board.x + board.w / 2, y: board.y + board.h * 0.3 + (beat.lane % 3) * 30 };
  // (the fighter stands at the left of the battle stage: their words start beside them)
  else if (row.aura && fighter) labelAt = { x: fighter.x + fighter.w + 6, y: fighter.y + 14 + (beat.lane % 3) * 18 };
  else {
    const chip = row.bump?.map(a => anchors.rect(a)).find(Boolean) ?? sourceRect ?? fromRect;
    // nowhere of its own: the top of the board
    labelAt = chip ? labelPoint('board', chip, beat.lane, false) : board ? { x: board.x + board.w / 2, y: board.y + 18 + (beat.lane % 3) * 22 } : { x: middle.x + 20, y: middle.y };
  }
  // What lands on a HUD target is drawn when its beat lands (`landed`), on the same commit as the HP bar and the HUD
  const lands = !!end && !inbound;
  const labelDelay = boardFx === 'flip' ? CARD_FLIP_MIDPOINT_MS : lands ? 0 : inbound ? flight + 60 : 70;
  const besideFighter = !(end && targetRect && row.to && !inbound) && !places.length && !(row.sweep && board) && !!row.aura && !!fighter;

  // Lines: a laser along a row or column, or from whoever fired to each card; a bolt from card to card
  const lines: { from: Point; to: Point; delay: number }[] = [];
  if (row.board === 'beam' && cards.length) {
    const pad = unit * 0.12;
    if (aligned(cards, 'y')) {
      const y = cards[0].y + cards[0].h / 2;
      lines.push({ from: { x: Math.min(...cards.map(r => r.x)) - pad, y }, to: { x: Math.max(...cards.map(r => r.x + r.w)) + pad, y }, delay: 0 });
    } else if (aligned(cards, 'x')) {
      const x = cards[0].x + cards[0].w / 2;
      lines.push({ from: { x, y: Math.min(...cards.map(r => r.y)) - pad }, to: { x, y: Math.max(...cards.map(r => r.y + r.h)) + pad }, delay: 0 });
    } else {
      const origin = centerOf(sourceRect ?? fighter ?? middle);
      cards.forEach((r, i) => lines.push({ from: origin, to: centerOf(r), delay: i * 50 }));
    }
  }
  if (row.board === 'zap' && cards.length) {
    const points = cards.map(centerOf);
    if (points.length === 1 && sourceRect) points.unshift(centerOf(sourceRect));
    for (let i = 1; i < points.length; i++) lines.push({ from: points[i - 1], to: points[i], delay: (i - 1) * 70 });
  }
  const laser = row.board === 'beam';
  const thickness = laser ? Math.max(10, unit * 0.2) : Math.max(7, unit * 0.08);

  return (
    <>
      {row.sweep && board && (
        <Sweep
          rect={board}
          kind={row.sweep}
          ms={beat.event.type === 'parry' || beat.event.type === 'perfect_parry' ? MS.quick : undefined}
        />
      )}

      {!dopamineActive && places.map((r, i) => {
        const hasGhosts = beat.ghosts.some(Boolean);
        // Give breaking bomb-morph cards 56 ms of Disney bomb silhouette before Flash -> Fireball detonates seamlessly out of the bomb
        const burstLeadMs = boardFx === 'burst' && hasGhosts ? 56 : 0;
        const delay = boardDelay + burstLeadMs + i * (burstLeadMs > 0 ? 24 : 45);
        const key = `${beat.key}-${i}`;
        switch (boardFx) {
          case 'burst': {
            // 4-stage Flash → Fireball → Black Smoke → Embers capped <= 24 particles across all slots
            const { cloudBudget, emberBudget } = explosionSlotBudgets(places.length, i);
            return (
              <Explosion
                key={key}
                rect={r}
                color={color}
                delay={delay}
                cloudBudget={cloudBudget}
                emberBudget={emberBudget}
              />
            );
          }
          case 'beam':
            return <Flash key={key} rect={r} color={color} delay={60 + i * 30} />;
          case 'zap':
            return <Ring key={key} at={centerOf(r)} size={unitOf(r) * 0.9} color={color} delay={i * 70 + 40} />;
          case 'flame':
            return (
              <React.Fragment key={key}>
                {!hasGhosts && <CardMorphPop rect={r} synergy="burn" delay={delay} />}
                <Flames rect={r} color={color} delay={delay} />
              </React.Fragment>
            );
          case 'sparkle':
            return <Sparkles key={key} rect={r} color={color} delay={delay} />;
          case 'puff':
            return <Puff key={key} rect={r} color={color} delay={delay} />;
          case 'ring':
            return thrown ? null : (
              <React.Fragment key={key}>
                <Ring at={centerOf(r)} size={unitOf(r) * 1.25} color={color} delay={delay} width={4} />
                <Ring at={centerOf(r)} size={unitOf(r) * 1.7} color={color} delay={delay + 90} />
              </React.Fragment>
            );
          default:
            return null;
        }
      })}

      {boardFx === 'flip' && places.map((r, i) => {
        const revealDelay = CARD_FLIP_MIDPOINT_MS + i * 32;
        const key = `${beat.key}-flip-${i}`;
        return (
          <React.Fragment key={key}>
            <Ring at={centerOf(r)} size={unitOf(r) * 1.28} color="#F5B800" delay={revealDelay} width={4} ms={340} />
            <Ring at={centerOf(r)} size={unitOf(r) * 1.72} color="#FFE46B" delay={revealDelay + 55} width={3} ms={380} />
            <FlipSparkles rect={r} color="#FFDE00" delay={revealDelay} testID="fx-flip-sparkle" />
          </React.Fragment>
        );
      })}

      {!dopamineActive && lines.map((l, i) => (
        <React.Fragment key={`${beat.key}-l${i}`}>
          <Beam
            from={l.from}
            to={l.to}
            delay={l.delay}
            thickness={thickness}
            color={color}
            core={laser}
            hold={laser ? BEAM_TIMING.defaultHoldMs : BEAM_TIMING.zapHoldMs}
          />
          {/* Crisp ink-outlined endpoint contact sparks synced to beam/zap arrival */}
          <Ticks
            at={l.to}
            size={Math.max(24, thickness * 2.8)}
            color={color}
            delay={l.delay + (laser ? BEAM_TIMING.endpointSparkDelayMs : BEAM_TIMING.zapGrowMs - 8)}
            ms={BEAM_TIMING.endpointSparkMs}
            tier={beat.tier}
            testID="fx-beam-spark"
          />
        </React.Fragment>
      ))}

      {row.aura && fighter && (
        <>
          <Ring at={centerOf(fighter)} size={fighter.w * 1.5} color={color} width={4} ms={380} />
          <Ring at={centerOf(fighter)} size={fighter.w * 2.2} color={color} delay={110} ms={420} />
        </>
      )}

      {/* Under Dopamine Max, foe/coin beats render board-contained Canvas2D bursts so zero orbs float over TraitChecks or the Formula Bar */}
      {end && !thrown && !(dopamineActive && (row.to === 'foe' || row.to === 'coins') && !isFoeOrSourBeat(beat)) && starts.map((from, i) => (
        <Comet
          key={`${beat.key}-o${i}`}
          from={from}
          to={end}
          delay={i * ORB_GAP_MS}
          // (a later orb flies faster: they all arrive together, on the beat's landing)
          ms={Math.max(ORB_GAP_MS, flight - i * ORB_GAP_MS)}
          size={orbSize}
          color={row.orb === 'rainbow' ? RAINBOW[(i * 2) % RAINBOW.length] : color}
          bend={(i % 2 ? 1 : -1) * (12 + i * 7)}
        />
      ))}
      {lands && beat.landed && impactAt && (
        <>
          {/* Proportional contracting Starburst behind `-10` to the foe's right so the recoiling face stays 100% unobstructed */}
          {beat.lead && beat.damage > 0 && targetRect && (
            <Starburst
              at={labelAt}
              size={leadStarburstSize(targetRect, beat.tier)}
              color={color}
              ms={860}
              bigTier={bigTier}
              testID="fx-lead-starburst"
            />
          )}
          {/* Under Dopamine Max or lead damage hits, layered cut-paper Starburst + Ticks own the foe impact without a wireframe circle */}
          {!(beat.lead && beat.damage > 0) && !(dopamineActive && row.to === 'foe' && !beat.lead && !isFoeOrSourBeat(beat)) && (
            <Ring
              at={end}
              size={36 + beat.tier * 14}
              color={bigAccent.ringColor ?? color}
              width={3}
            />
          )}
          {/* Parallel double shockwave for ULTRA (500+) & STARFALL/COSMIC (5K+) hits — 0 ms added to FX_BUDGET */}
          {beat.lead && beat.damage > 0 && bigTier >= 4 && bigAccent.outerRingColor && (
            <Ring
              at={end}
              delay={36}
              size={64 + beat.tier * 16 + (bigTier >= 5 ? 18 : 8)}
              color={bigAccent.outerRingColor}
              width={4}
              testID="fx-big-tier-ring"
            />
          )}
          {beat.damage > 0 && !(dopamineActive && row.to === 'foe' && !beat.lead && !isFoeOrSourBeat(beat)) && (
            <Ticks at={beat.lead ? labelAt : impactAt} size={48 + beat.tier * 14 + (beat.lead ? 22 : 0)} color={bigAccent.ringColor ?? color} tier={beat.tier} />
          )}
        </>
      )}

      {beat.source && beat.named && sourceRect && !(hideWeaponNameTags && beat.source.anchor.startsWith('weapon:')) && (
        // Three rows, by step, so the names of sources that fire one after another do not land on each other
        <Tag at={{ x: sourceRect.x + sourceRect.w / 2, y: sourceRect.y + sourceRect.h + 3 + (beat.step % 3) * 16 }} text={beat.source.name} maxX={size.w} />
      )}
      {lands && !beat.landed ? null : label && row.banner && board ? (
        <>
          {!(suppressKoBanner && beat.event.type === 'foe_defeated') && (
            <Banner rect={board} text={label} color={color} delay={labelDelay} />
          )}
          {places[0] && <Sparkles rect={places[0]} color="#FFDE00" delay={labelDelay + 80} />}
        </>
      ) : label && beat.lead && end && targetRect ? (() => {
        const parts = leadParts(label);
        return (
          <Stamp
            at={labelAt}
            text={parts.number}
            unit={parts.unit ?? undefined}
            topWord={parts.word ?? undefined}
            topWordColor={bigAccent.wordColor ?? labelColor}
            color={labelColor}
            tier={beat.tier}
            bigTier={bigTier}
            delay={labelDelay}
            sour={beat.sour}
            lead
            maxX={size.w}
          />
        );
      })() : label ? (
        <Stamp at={labelAt} text={label} color={labelColor} tier={beat.tier} bigTier={bigTier} delay={labelDelay} sticker={sticker} sour={beat.sour} fromLeft={besideFighter} maxX={size.w} />
      ) : null}
    </>
  );
});
BeatView.displayName = 'BeatView';

/** Everything that is playing right now, drawn over the fight. Taps pass through, except on unbroken covering ghosts. */
export const FxStage: React.FC<{
  fx: FightFx;
  /** Optional Co-Op stage-only ally attack volleys arcing from ally avatars at the top to the enemy. */
  allyVolleys?: readonly CoopAllyVolley[];
  anchors: Anchors;
  size: Size;
  hideWeaponNameTags?: boolean;
  suppressKoBanner?: boolean;
  effects?: boolean;
  /** Optional explicit override for Dopamine Max mode (defaults to `DopamineMaxStorage`). */
  dopamineMax?: boolean;
  /** Optional explicit override for screen-edge particle & card-remnant bouncing (defaults to `EdgeBounceStorage`). */
  edgeBounce?: boolean;
}> = memo(function FxStage({ fx, allyVolleys = [], anchors, size, hideWeaponNameTags, suppressKoBanner, effects = true, dopamineMax, edgeBounce }) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const dopaminePref = useDopamineMaxEnabled();
  const edgeBouncePref = useEdgeBounceEnabled();
  const showSwishes = effects && !reducedMotion;
  const dopamineActive = (dopamineMax ?? dopaminePref) && effects && !reducedMotion;
  const effectiveEdgeBounce = (edgeBounce ?? edgeBouncePref) && dopamineActive;
  const useCanvasAllyVolleys = Platform.OS === 'web' && dopamineActive;
  const resolvedAllyVolleys = useMemo<StageAllyVolleyPayload[]>(() => {
    if (allyVolleys.length === 0) return [];
    const out: StageAllyVolleyPayload[] = [];
    for (let i = 0; i < allyVolleys.length; i++) {
      const payload = buildCoopAllyStagePayload(allyVolleys[i], anchors);
      if (payload) out.push(payload);
    }
    return out;
  }, [allyVolleys, anchors]);

  if (!appActive) {
    return <View style={st.stage} pointerEvents="none" testID="fx-stage" />;
  }

  return (
    <View style={st.stage} pointerEvents="box-none" testID="fx-stage">
      {/* Curved color-matched swish ribbons behind flying thrown cards */}
      {showSwishes && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {fx.ghosts.map(g => {
            if (g.how !== 'throw' || !g.broken || (dopamineActive && g.dominantOverride)) return null;
            const rect = anchors.rect(`slot:${g.slot}`);
            const foe = anchors.rect('foe');
            if (!rect || !foe) return null;
            const from = centerOf(rect);
            const to = impactEdgeOf(foe);
            const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
            return (
              <SwishRibbon
                key={`swish-${g.key}`}
                from={from}
                to={to}
                bend={ghostBendOf(len, g.order)}
                color={g.color}
                ms={g.ms}
              />
            );
          })}
        </View>
      )}
      {fx.ghosts.map(g => {
        const rect = anchors.rect(`slot:${g.slot}`);
        // A thrown card flies at the foe's left impact edge
        const foe = g.how === 'throw' ? anchors.rect('foe') : null;
        return rect ? (
          <Ghost
            key={g.key}
            rect={rect}
            card={g.card}
            broken={g.broken}
            how={g.how}
            ms={g.ms}
            color={g.color}
            to={foe ? impactEdgeOf(foe) : null}
            order={g.order}
            morphSynergy={g.morphSynergy}
            dopamineMax={dopamineActive}
            dopamineProfile={g.dopamineProfile}
            weaponName={g.weaponName}
            weaponRarity={g.weaponRarity}
            damage={g.damage}
            isFinishingBlow={g.finishingBlow}
            edgeBounce={effectiveEdgeBounce}
            stageSize={size}
            dominantOverride={g.dominantOverride}
            suppressEmbeddedIcon={dopamineActive}
          />
        ) : null;
      })}
      {dopamineActive && (
        <DopamineMaxLayer
          beats={fx.beats}
          allyVolleys={useCanvasAllyVolleys ? resolvedAllyVolleys : undefined}
          anchors={anchors}
          width={size.w}
          height={size.h}
          active={dopamineActive}
          reduced={Boolean(reducedMotion || !effects)}
          edgeBounce={effectiveEdgeBounce}
        />
      )}
      {!useCanvasAllyVolleys && resolvedAllyVolleys.length > 0 && (
        <CoopAllyVolleyOverlay
          volleys={resolvedAllyVolleys}
          mode={!effects || reducedMotion ? 'reduced' : 'classic'}
        />
      )}
      <View style={[StyleSheet.absoluteFill, st.beatsOverlay]} pointerEvents="none">
        {fx.beats.map(b => (
          <BeatView
            key={b.key}
            beat={b}
            anchors={anchors}
            size={size}
            hideWeaponNameTags={hideWeaponNameTags}
            suppressKoBanner={suppressKoBanner}
            dopamineActive={dopamineActive}
          />
        ))}
      </View>
    </View>
  );
});

const st = StyleSheet.create({
  stage: { ...StyleSheet.absoluteFillObject, zIndex: 240 },
  beatsOverlay: { zIndex: 24 },
});
