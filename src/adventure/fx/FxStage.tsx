/** Fight effects stage overlay driven by catalog rows & anchor rects. */
import React, { memo, useCallback, useMemo, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useDopamineMaxEnabled, useEdgeBounceEnabled } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, MS, STAGGER } from '@/utils/motion';
import type { Anchors } from './anchors';
import { BIG_HIT_ACCENT, FX_COLOR } from './catalog';
import { buildCoopAllyStagePayload, type CoopAllyVolley } from './coopAllyVolley';
import { CoopAllyVolleyOverlay } from './CoopAllyVolleyOverlay';
import { DopamineMaxLayer, isFoeOrSourBeat, type StageAllyVolleyPayload } from './dopamineMax';
import { CARD_FLIP_MIDPOINT_MS } from './script';
import type { AnchorName, Beat, HitTier, Point, Rect } from './types';
import type { FightFx, FightFxStageSnapshot } from './useFightFx';
import {
  Banner, Beam, BEAM_TIMING, CardMorphPop, centerOf, Comet, Explosion, explosionSlotBudgets,
  Flames, Flash, FlipSparkles, Ghost, ghostBendOf, Puff, Ring, Sparkles, Stamp, Starburst,
  Sweep, SwishRibbon, Tag, Ticks, unitOf,
} from './visuals';

const MAX_ORBS = 3, ORB_GAP_MS = 45;
const RAINBOW = ['#C93B36', '#F2C744', '#246960', '#1E73B8', '#8E62B8'];
interface Size { w: number; h: number }

const aligned = (rects: Rect[], axis: 'x' | 'y'): boolean =>
  rects.length >= 2 && rects.every(r => Math.abs(r[axis] - rects[0][axis]) < (axis === 'x' ? r.w : r.h) / 2);

export const impactEdgeOf = (r: Rect): Point => ({ x: r.x + r.w * 0.16, y: r.y + r.h * 0.46 });
export const leadStarburstSize = (targetRect: Rect, tier: HitTier): number =>
  Math.max(34, Math.min(128, Math.round(targetRect.w * (0.72 + tier * 0.14))));

const labelPoint = (to: AnchorName, r: Rect, lane: number, lead: boolean, maxX = 0): Point => {
  if (to === 'hearts' || to === 'fighter') return { x: r.x + r.w * 0.5 + 10, y: Math.max(12, r.y - 18 - (lane % 2) * 18) };
  if (to === 'coins') return { x: Math.max(48, r.x - 28 - (lane % 3) * 44), y: r.y + r.h * 0.52 };
  if (to !== 'foe') return { x: r.x + r.w / 2, y: r.y + r.h + 13 + (lane % 3) * 18 };
  if (lead) { const rawX = r.x + r.w + 30; return { x: maxX > 0 ? Math.min(maxX - 48, rawX) : rawX, y: r.y + r.h * 0.38 }; }
  return { x: Math.max(82, r.x - 104), y: r.y + 18 + (Math.max(0, lane - 1) % 4) * 24 };
};

export const leadParts = (label: string): { word: string | null; number: string; unit: string | null } => {
  const trimmed = label.trim();
  const dmgMatch = /^(?:(.+?)\s+)?(\d[\d.,KMB]*)\s+DMG$/i.exec(trimmed);
  if (dmgMatch) return { word: dmgMatch[1]?.trim() || null, number: dmgMatch[2], unit: 'DMG' };
  const numTail = /^(.+?)\s+(\d[\d.,KMB]*)$/.exec(trimmed);
  return numTail ? { word: numTail[1], number: numTail[2], unit: null } : { word: null, number: trimmed, unit: null };
};

const quietLabelPoint = (foe: Rect | null, middle: Rect, rank: number, lead: boolean, maxX: number): Point => {
  if (!foe) return { x: middle.x + 20, y: middle.y + rank * 26 };
  if (lead) return labelPoint('foe', foe, 0, true, maxX);
  const col = Math.floor(rank / 4);
  const row = rank % 4;
  return {
    x: Math.max(76, foe.x - 104 - col * 92),
    y: Math.max(16, foe.y + 14 + row * 28),
  };
};

const BeatView: React.FC<{
  beat: Beat; anchors: Anchors; size: Size; hideWeaponNameTags?: boolean; suppressKoBanner?: boolean; dopamineActive?: boolean;
}> = memo(({ beat, anchors, size, hideWeaponNameTags, suppressKoBanner, dopamineActive }) => {
  const { row } = beat;
  const bigTier = beat.bigTier ?? beat.tier, bigAccent = BIG_HIT_ACCENT[bigTier];
  const rectsOf = (slots: number[]) => slots.map(i => anchors.rect(`slot:${i}`)).filter((r): r is Rect => !!r);
  const middle: Rect = { x: size.w / 2 - 20, y: Math.min(120, size.h * 0.2), w: 40, h: 40 };
  const color = beat.sour ? FX_COLOR.sour : row.color;
  const labelColor = beat.sour ? FX_COLOR.sour : row.labelColor ?? row.color;

  const renderLeadStamp = (at: Point, labelText: string, delay?: number, isQuiet?: boolean) => {
    const parts = leadParts(labelText);
    return <Stamp at={at} text={parts.number} unit={parts.unit ?? undefined} topWord={parts.word ?? undefined} topWordColor={bigAccent.wordColor ?? labelColor} color={labelColor} tier={beat.tier} bigTier={bigTier} delay={delay} lead quiet={isQuiet} sour={beat.sour} maxX={size.w} />;
  };

  if (beat.quiet) {
    const quietDelay = beat.lead ? 0 : Math.min(240, beat.lane * STAGGER.card);
    if (row.board === 'flip') {
      const flippedRects = rectsOf(beat.slots);
      const at = flippedRects[0] ? { x: flippedRects[0].x + flippedRects[0].w / 2, y: Math.max(18, flippedRects[0].y + 8) } : { x: middle.x + 20, y: middle.y + beat.lane * 26 };
      return (
        <>
          {flippedRects.map((r, i) => <Flash key={`${beat.key}-rf-${i}`} rect={r} color="#FFE875" ms={ACCESSIBLE.fadeMs * 2} />)}
          {beat.label && <Stamp at={at} text={beat.label} color={labelColor} tier={beat.tier} bigTier={bigTier} delay={quietDelay} sticker lead={false} quiet sour={false} maxX={size.w} />}
        </>
      );
    }
    if (!beat.label) return null;
    const foe = anchors.rect('foe');
    const at = quietLabelPoint(foe, middle, beat.lane, beat.lead, size.w);
    return beat.lead && foe
      ? renderLeadStamp(at, beat.label, 0, true)
      : <Stamp at={at} text={beat.label} color={labelColor} tier={beat.tier} bigTier={bigTier} delay={quietDelay} sticker={!beat.lead} lead={false} quiet sour={beat.sour} maxX={size.w} />;
  }

  const cards = rectsOf(beat.slots), board = anchors.rect('board'), fighter = anchors.rect('fighter');
  const sample = cards[0] ?? anchors.rect('slot:0'), unit = sample ? unitOf(sample) : 90, flight = beat.land - beat.at;
  const sourceRect = beat.source ? anchors.rect(beat.source.anchor) : null;
  const fromRect = row.from && row.from !== 'set' ? anchors.rect(row.from) : null;
  const inbound = row.to === 'board', boardFx = beat.sour && row.board === 'sparkle' ? 'puff' : row.board;
  const places = cards.length ? cards : row.board && fromRect ? [fromRect] : [];
  const boardDelay = inbound ? flight : 0, thrown = beat.lead && beat.ghosts.some(Boolean);
  const targetRect = !beat.flies ? null : inbound ? cards[0] ?? board : row.to ? anchors.rect(row.to) : null;
  const end = targetRect ? centerOf(targetRect) : null;
  const impactAt = targetRect && row.to === 'foe' ? impactEdgeOf(targetRect) : end;
  const launch = rectsOf(beat.launch);
  const starts: Point[] = !end ? [] : inbound ? [centerOf(fromRect ?? middle)] : launch.length ? launch.slice(0, MAX_ORBS).map(centerOf) : [centerOf(sourceRect ?? fromRect ?? fighter ?? middle)];
  const orbSize = Math.max(12, Math.min(20, unit * 0.2)) * (beat.lead ? 1.5 : 1) + beat.tier * 4;

  const label = beat.label, lands = !!end && !inbound;
  const labelDelay = boardFx === 'flip' ? CARD_FLIP_MIDPOINT_MS : lands ? 0 : inbound ? flight + 60 : 70;
  const chip = row.bump?.map(a => anchors.rect(a)).find(Boolean) ?? sourceRect ?? fromRect;
  const labelAt: Point =
    end && targetRect && row.to && !inbound ? labelPoint(row.to, targetRect, beat.lane, beat.lead, size.w)
    : boardFx === 'flip' && places.length ? { x: places[0].x + places[0].w / 2, y: Math.max(18, places[0].y + 8) }
    : places.length ? { x: places[0].x + places[0].w / 2, y: places[0].y + places[0].h * 0.34 + (beat.lane % 3) * 20 }
    : row.sweep && board ? { x: board.x + board.w / 2, y: board.y + board.h * 0.3 + (beat.lane % 3) * 30 }
    : row.aura && fighter ? { x: fighter.x + fighter.w + 6, y: fighter.y + 14 + (beat.lane % 3) * 18 }
    : chip ? labelPoint('board', chip, beat.lane, false)
    : board ? { x: board.x + board.w / 2, y: board.y + 18 + (beat.lane % 3) * 22 } : { x: middle.x + 20, y: middle.y };
  const besideFighter = !(end && targetRect && row.to && !inbound) && !places.length && !(row.sweep && board) && !!row.aura && !!fighter;

  const lines: { from: Point; to: Point; delay: number }[] = [];
  if (row.board === 'beam' && cards.length) {
    const pad = unit * 0.12;
    if (aligned(cards, 'y')) { const y = cards[0].y + cards[0].h / 2; lines.push({ from: { x: Math.min(...cards.map(r => r.x)) - pad, y }, to: { x: Math.max(...cards.map(r => r.x + r.w)) + pad, y }, delay: 0 }); }
    else if (aligned(cards, 'x')) { const x = cards[0].x + cards[0].w / 2; lines.push({ from: { x, y: Math.min(...cards.map(r => r.y)) - pad }, to: { x, y: Math.max(...cards.map(r => r.y + r.h)) + pad }, delay: 0 }); }
    else { const origin = centerOf(sourceRect ?? fighter ?? middle); cards.forEach((r, i) => lines.push({ from: origin, to: centerOf(r), delay: i * 50 })); }
  } else if (row.board === 'zap' && cards.length) {
    const pts = cards.map(centerOf);
    if (pts.length === 1 && sourceRect) pts.unshift(centerOf(sourceRect));
    for (let i = 1; i < pts.length; i++) lines.push({ from: pts[i - 1], to: pts[i], delay: (i - 1) * 70 });
  }
  const laser = row.board === 'beam', thickness = laser ? Math.max(10, unit * 0.2) : Math.max(7, unit * 0.08);
  const dopamineOwnsFoeFollowUp = dopamineActive && row.to === 'foe' && !beat.lead && !isFoeOrSourBeat(beat);
  const isCounterExplosion = beat.event.type === 'parry' || beat.event.type === 'perfect_parry';
  const counterBarRect = isCounterExplosion ? anchors.rect('counterBar') : null;
  const counterBarCenter = counterBarRect ? centerOf(counterBarRect) : null;

  return (
    <>
      {row.sweep && board && <Sweep rect={board} kind={row.sweep} ms={isCounterExplosion ? MS.quick : undefined} />}
      {isCounterExplosion && counterBarRect && counterBarCenter && (
        <>
          <Ring at={counterBarCenter} size={Math.min(size.w * 0.78, Math.max(120, counterBarRect.w * 0.92))} color={beat.event.type === 'perfect_parry' ? '#FDE047' : '#5EEAD4'} width={beat.event.type === 'perfect_parry' ? 5 : 4} ms={320} />
          <Ring at={counterBarCenter} size={Math.min(size.w * 1.05, Math.max(160, counterBarRect.w * 1.2))} color={color} delay={48} width={3.5} ms={360} />
          {end && <Beam from={counterBarCenter} to={end} delay={0} thickness={beat.event.type === 'perfect_parry' ? 14 : 10} color={color} core hold={140} />}
        </>
      )}
      {!dopamineActive && places.map((r, i) => {
        const hasGhosts = beat.ghosts.some(Boolean), burstLeadMs = boardFx === 'burst' && hasGhosts ? 56 : 0;
        const slotOffset = (boardFx === 'burst' || boardFx === 'flame') && beat.slotDelays?.[i] !== undefined ? beat.slotDelays[i] : i * (burstLeadMs > 0 ? 24 : 45);
        const delay = boardDelay + burstLeadMs + slotOffset, key = `${beat.key}-${i}`;
        if (boardFx === 'burst') return <Explosion key={key} rect={r} color={color} delay={delay} {...explosionSlotBudgets(places.length, i)} />;
        if (boardFx === 'beam') return <Flash key={key} rect={r} color={color} delay={60 + i * 30} />;
        if (boardFx === 'zap') return <Ring key={key} at={centerOf(r)} size={unitOf(r) * 0.9} color={color} delay={i * 70 + 40} />;
        if (boardFx === 'flame') return <React.Fragment key={key}>{!hasGhosts && <CardMorphPop rect={r} synergy="burn" delay={delay} />}<Flames rect={r} color={color} delay={delay} /></React.Fragment>;
        if (boardFx === 'sparkle') return <Sparkles key={key} rect={r} color={color} delay={delay} />;
        if (boardFx === 'puff') return <Puff key={key} rect={r} color={color} delay={delay} />;
        if (boardFx === 'ring' && !thrown) return <React.Fragment key={key}><Ring at={centerOf(r)} size={unitOf(r) * 1.25} color={color} delay={delay} width={4} /><Ring at={centerOf(r)} size={unitOf(r) * 1.7} color={color} delay={delay + 90} /></React.Fragment>;
        return null;
      })}
      {boardFx === 'flip' && places.map((r, i) => {
        const revealDelay = CARD_FLIP_MIDPOINT_MS + i * 32;
        return (
          <React.Fragment key={`${beat.key}-flip-${i}`}>
            <Ring at={centerOf(r)} size={unitOf(r) * 1.28} color="#F5B800" delay={revealDelay} width={4} ms={340} />
            <Ring at={centerOf(r)} size={unitOf(r) * 1.72} color="#FFE46B" delay={revealDelay + 55} width={3} ms={380} />
            <FlipSparkles rect={r} color="#FFDE00" delay={revealDelay} testID="fx-flip-sparkle" />
          </React.Fragment>
        );
      })}
      {!dopamineActive && lines.map((l, i) => (
        <React.Fragment key={`${beat.key}-l${i}`}>
          <Beam from={l.from} to={l.to} delay={l.delay} thickness={thickness} color={color} core={laser} hold={laser ? BEAM_TIMING.defaultHoldMs : BEAM_TIMING.zapHoldMs} />
          <Ticks at={l.to} size={Math.max(24, thickness * 2.8)} color={color} delay={l.delay + (laser ? BEAM_TIMING.endpointSparkDelayMs : BEAM_TIMING.zapGrowMs - 8)} ms={BEAM_TIMING.endpointSparkMs} tier={beat.tier} testID="fx-beam-spark" />
        </React.Fragment>
      ))}
      {row.aura && fighter && (
        <>
          <Ring at={centerOf(fighter)} size={fighter.w * 1.5} color={color} width={4} ms={380} />
          <Ring at={centerOf(fighter)} size={fighter.w * 2.2} color={color} delay={110} ms={420} />
        </>
      )}
      {end && !thrown && !(dopamineActive && (row.to === 'foe' || row.to === 'coins') && !isFoeOrSourBeat(beat)) && starts.map((from, i) => (
        <Comet key={`${beat.key}-o${i}`} from={from} to={end} delay={i * ORB_GAP_MS} ms={Math.max(ORB_GAP_MS, flight - i * ORB_GAP_MS)} size={orbSize} color={row.orb === 'rainbow' ? RAINBOW[(i * 2) % RAINBOW.length] : color} bend={(i % 2 ? 1 : -1) * (12 + i * 7)} />
      ))}
      {lands && beat.landed && impactAt && (
        <>
          {beat.lead && beat.damage > 0 && targetRect && <Starburst at={labelAt} size={leadStarburstSize(targetRect, beat.tier)} color={color} ms={860} bigTier={bigTier} testID="fx-lead-starburst" />}
          {!(beat.lead && beat.damage > 0) && !dopamineOwnsFoeFollowUp && <Ring at={end} size={36 + beat.tier * 14} color={bigAccent.ringColor ?? color} width={3} />}
          {beat.lead && beat.damage > 0 && bigTier >= 4 && bigAccent.outerRingColor && <Ring at={end} delay={36} size={64 + beat.tier * 16 + (bigTier >= 5 ? 18 : 8)} color={bigAccent.outerRingColor} width={4} testID="fx-big-tier-ring" />}
          {beat.damage > 0 && !dopamineOwnsFoeFollowUp && <Ticks at={beat.lead ? labelAt : impactAt} size={48 + beat.tier * 14 + (beat.lead ? 22 : 0)} color={bigAccent.ringColor ?? color} tier={beat.tier} />}
        </>
      )}
      {beat.source && beat.named && sourceRect && !(hideWeaponNameTags && beat.source.anchor.startsWith('weapon:')) && (
        <Tag at={{ x: sourceRect.x + sourceRect.w / 2, y: sourceRect.y + sourceRect.h + 3 + (beat.step % 3) * 16 }} text={beat.source.name} maxX={size.w} />
      )}
      {lands && !beat.landed ? null : label && row.banner && board ? (
        <>
          {!(suppressKoBanner && beat.event.type === 'foe_defeated') && <Banner rect={board} text={label} color={color} delay={labelDelay} />}
          {places[0] && <Sparkles rect={places[0]} color="#FFDE00" delay={labelDelay + 80} />}
        </>
      ) : label && beat.lead && end && targetRect ? renderLeadStamp(labelAt, label, labelDelay)
        : label ? <Stamp at={labelAt} text={label} color={labelColor} tier={beat.tier} bigTier={bigTier} delay={labelDelay} sticker={!beat.lead} sour={beat.sour} fromLeft={besideFighter} maxX={size.w} /> : null}
    </>
  );
});
BeatView.displayName = 'BeatView';

const NOOP_SUBSCRIBE = () => () => {};
const EMPTY_STAGE: FightFxStageSnapshot = { beats: [], ghosts: [] };

export const FxStage: React.FC<{
  fx: FightFx; allyVolleys?: readonly CoopAllyVolley[]; anchors: Anchors; size: Size;
  hideWeaponNameTags?: boolean; suppressKoBanner?: boolean; effects?: boolean; dopamineMax?: boolean; edgeBounce?: boolean;
}> = memo(function FxStage({ fx, allyVolleys = [], anchors, size, hideWeaponNameTags, suppressKoBanner, effects = true, dopamineMax, edgeBounce }) {
  const appActive = useAppActive(), reducedMotion = useReducedMotion(), dopaminePref = useDopamineMaxEnabled(), edgeBouncePref = useEdgeBounceEnabled();
  const hasExternalStore = Boolean(fx.subscribeStage && fx.getStageSnapshot);
  // Avoid reading `fx.beats`/`fx.ghosts` getters when an external store is wired, so parent screens stay unsubscribed!
  const fallbackBeats = hasExternalStore ? EMPTY_STAGE.beats : fx.beats;
  const fallbackGhosts = hasExternalStore ? EMPTY_STAGE.ghosts : fx.ghosts;
  const fallbackStage = useMemo<FightFxStageSnapshot>(
    () => (hasExternalStore ? EMPTY_STAGE : { beats: fallbackBeats, ghosts: fallbackGhosts }),
    [hasExternalStore, fallbackBeats, fallbackGhosts],
  );
  const getFallbackStage = useCallback(() => fallbackStage, [fallbackStage]);
  const stage = useSyncExternalStore(
    fx.subscribeStage ?? NOOP_SUBSCRIBE,
    fx.getStageSnapshot ?? getFallbackStage,
    fx.getStageSnapshot ?? getFallbackStage,
  );
  const { beats, ghosts } = stage;

  const showSwishes = effects && !reducedMotion;
  const dopamineActive = (dopamineMax ?? dopaminePref) && effects && !reducedMotion;
  const effectiveEdgeBounce = (edgeBounce ?? edgeBouncePref) && dopamineActive;
  const useCanvasAllyVolleys = Platform.OS === 'web' && dopamineActive;
  const resolvedAllyVolleys = useMemo<StageAllyVolleyPayload[]>(() => allyVolleys.map(v => buildCoopAllyStagePayload(v, anchors)).filter((p): p is StageAllyVolleyPayload => !!p), [allyVolleys, anchors]);
  const foeRect = anchors.rect('foe');
  const foeImpact = useMemo(() => (foeRect ? impactEdgeOf(foeRect) : null), [foeRect]);

  if (!appActive) return <View style={st.stage} pointerEvents="none" testID="fx-stage" />;
  return (
    <View style={st.stage} pointerEvents="box-none" testID="fx-stage">
      {showSwishes && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {ghosts.map(g => {
            if (g.how !== 'throw' || !g.broken || (dopamineActive && g.dominantOverride)) return null;
            const rect = anchors.rect(`slot:${g.slot}`);
            if (!rect || !foeImpact) return null;
            const from = centerOf(rect);
            return <SwishRibbon key={`swish-${g.key}`} from={from} to={foeImpact} bend={ghostBendOf(Math.hypot(foeImpact.x - from.x, foeImpact.y - from.y) || 1, g.order)} color={g.color} ms={g.ms} />;
          })}
        </View>
      )}
      {ghosts.map(g => {
        const rect = anchors.rect(`slot:${g.slot}`);
        return rect ? <Ghost key={g.key} rect={rect} card={g.card} broken={g.broken} how={g.how} ms={g.ms} color={g.color} to={g.how === 'throw' ? foeImpact : null} order={g.order} morphSynergy={g.morphSynergy} dopamineMax={dopamineActive} dopamineProfile={g.dopamineProfile} weaponName={g.weaponName} weaponRarity={g.weaponRarity} damage={g.damage} isFinishingBlow={g.finishingBlow} edgeBounce={effectiveEdgeBounce} stageSize={size} dominantOverride={g.dominantOverride} suppressEmbeddedIcon={dopamineActive} /> : null;
      })}
      {dopamineActive && <DopamineMaxLayer beats={beats} allyVolleys={useCanvasAllyVolleys ? resolvedAllyVolleys : undefined} anchors={anchors} width={size.w} height={size.h} active={dopamineActive} reduced={Boolean(reducedMotion || !effects)} edgeBounce={effectiveEdgeBounce} />}
      {!useCanvasAllyVolleys && resolvedAllyVolleys.length > 0 && <CoopAllyVolleyOverlay volleys={resolvedAllyVolleys} mode={!effects || reducedMotion ? 'reduced' : 'classic'} />}
      <View style={[StyleSheet.absoluteFill, st.beatsOverlay]} pointerEvents="none">
        {beats.map(b => <BeatView key={b.key} beat={b} anchors={anchors} size={size} hideWeaponNameTags={hideWeaponNameTags} suppressKoBanner={suppressKoBanner} dopamineActive={dopamineActive} />)}
      </View>
    </View>
  );
});

const st = StyleSheet.create({ stage: { ...StyleSheet.absoluteFillObject, zIndex: 240 }, beatsOverlay: { zIndex: 24 } });
