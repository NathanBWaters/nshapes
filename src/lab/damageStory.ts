/**
 * Summit Peak → Shared `<BattleDamageStory>` Adapter (`src/lab/damageStory.ts`).
 *
 * Pure, deterministic data transform that converts Summit Peak's `LabMatchRecord[]`
 * (for a single floor) or `LabFloorDamageEntry[]` (for a full climb) into TrioEvo's
 * canonical `DamageStory` contract so Summit Peak reuses the animated
 * stacked-area SVG damage graph and ranked weapon/source breakdown bars directly.
 */
import type { IconName } from '@/components/Icon';
import {
  STORY_PALETTE,
  type CrescendoBeat,
  type DamageSourceKind,
  type DamageSourceSummary,
  type DamageStory,
  type DamageTimelinePoint,
} from '@/components/damageStory/story';
import type { CoopPlayerDamageBreakdown } from '@/coop/protocol';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_WEAPON_MAP } from './catalog';
import { creditsOf, dealtBy, seatRef } from './credit';
import { getLabWeaponLevel, LAB_VOICE_MAP } from './engine';
import { resolveLabItemArt } from './itemArt';
import { LAB_RELIC_BULLETS, labBulletsText, labHeroBullets, labWeaponBullets } from './itemBullets';
import type { LabBullets, LabFightState, LabFloorDamageEntry, LabMatchRecord, LabRunState } from './types';
import { whoIs } from './story';

interface SourceMeta {
  id: string;
  name: string;
  kind: DamageSourceKind;
  weaponId?: string;
  artWeaponId?: string;
  itemArtId?: string;
  passiveArtId?: string;
  icon: IconName;
  accent?: string;
}

const resolveWeaponEvoBranch = (run: LabRunState, wid: string): 'A' | 'B' | undefined => {
  if (run.evolvedBranches?.[wid]) return run.evolvedBranches[wid];
  const slot = run.weaponSlots?.find(s => s.id === wid && s.evolvedBranch);
  if (slot?.evolvedBranch) return slot.evolvedBranch;
  return run.evolvedWeapons.includes(wid) ? 'A' : undefined;
};

const resolveLabSourceMeta = (sourceRef: string, run: LabRunState): SourceMeta => {
  if (sourceRef === 'board') {
    return {
      id: 'set:cards',
      name: 'Your Matches',
      kind: 'set',
      icon: 'lorc/crossed-swords',
      accent: '#B45309',
    };
  }
  if (sourceRef.startsWith('weapon:')) {
    const wid = sourceRef.slice(7);
    const w = LAB_WEAPON_MAP.get(wid);
    const branch = resolveWeaponEvoBranch(run, wid);
    const displayName = w ? (branch === 'B' ? w.evolutionB.name : branch === 'A' ? w.evolutionA.name : w.name) : wid;
    const fallbackIcon = w?.icon ?? 'lorc/crossed-swords';
    const art = resolveLabItemArt('weapon', wid, fallbackIcon);
    return {
      id: `lab_weapon:${wid}`,
      name: displayName,
      kind: 'weapon',
      weaponId: LAB_VOICE_MAP[wid] ?? wid,
      ...(art.kind === 'weapon' ? { artWeaponId: art.id } : null),
      ...(art.kind === 'item' ? { itemArtId: art.id } : null),
      ...(art.kind === 'passive' ? { passiveArtId: art.id } : null),
      icon: art.kind === 'icon' ? art.name : fallbackIcon,
      accent: w?.accent,
    };
  }
  if (sourceRef.startsWith('relic:')) {
    const rid = sourceRef.slice(6);
    const r = LAB_RELIC_MAP.get(rid);
    const fallbackIcon = r?.icon ?? 'lorc/gems';
    const art = resolveLabItemArt('relic', rid, fallbackIcon, r?.artId);
    return {
      id: `lab_relic:${rid}`,
      name: r?.name ?? rid,
      kind: 'passive',
      ...(art.kind === 'weapon' ? { artWeaponId: art.id } : null),
      ...(art.kind === 'item' ? { itemArtId: art.id } : null),
      ...(art.kind === 'passive' ? { passiveArtId: art.id } : null),
      icon: art.kind === 'icon' ? art.name : fallbackIcon,
      accent: r?.accent,
    };
  }
  if (sourceRef.startsWith('fighter:')) {
    const fp = getLabFighterPassive(run.fighter);
    return {
      id: `lab_fighter:${fp.id}`,
      name: `${run.fighter} · ${fp.title}`,
      kind: 'passive',
      icon: fp.icon,
      accent: fp.accent,
    };
  }
  const card = sourceRef.startsWith('card:') ? whoIs(sourceRef) : null;
  if (card) return { id: `lab_${sourceRef}`, name: card.name, kind: 'bonus', icon: card.icon, accent: card.accent };
  return {
    id: `bonus:${sourceRef}`,
    name: sourceRef,
    kind: 'bonus',
    icon: 'lorc/spark-spirit',
  };
};

const fmtMatchClock = (ms: number, matchNum: number): string => {
  if (ms > 0) {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  return `#${matchNum}`;
};

/**
 * Build a floor-level `DamageStory` from Summit Peak's chronological `LabMatchRecord[]`
 * so `<BattleDamageStory>` renders the animated cumulative stacked-area SVG chart +
 * ranked weapon/relic/passive bars right inside the Breakdown drawer.
 */
export const buildLabFloorDamageStory = (
  run: LabRunState,
  matchHistory: readonly LabMatchRecord[],
  floorNumber?: number | null,
  enemyName?: string | null,
  sourceDamage?: Readonly<Record<string, number>> | null,
  opts?: { credited?: boolean }
): DamageStory => {
  const positiveSourceDamage: Record<string, number> = {};
  let sourceDamageTotal = 0;
  if (sourceDamage) {
    for (const [ref, amt] of Object.entries(sourceDamage)) {
      if (typeof amt === 'number' && Number.isFinite(amt) && amt > 0) {
        const seated = seatRef(run, ref);
        positiveSourceDamage[seated] = (positiveSourceDamage[seated] ?? 0) + amt;
        sourceDamageTotal += amt;
      }
    }
  }

  if (matchHistory.length === 0 && sourceDamageTotal <= 0) {
    return {
      totalDamage: 0,
      durationMs: 0,
      xAxisMode: 'time',
      sources: [],
      chartSources: [],
      points: [],
      headline: 'Find a 3-card Match to start building your Damage Graph.',
      crescendoBeats: [],
    };
  }

  const metaById = new Map<string, SourceMeta>();
  const totalsById = new Map<string, { total: number; hits: number; biggestHit: number }>();
  const rawMatchByRef: Record<string, number> = {};
  const creditedMatchByRef: Record<string, number> = {};
  const stepDeltas: Record<string, number>[] = [{}];
  const points: DamageTimelinePoint[] = [
    { tMs: 0, label: 'Start', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
  ];

  let runningTotal = 0;
  let lastElapsedMs = 0;

  for (let i = 0; i < matchHistory.length; i++) {
    const rec = matchHistory[i];
    const deltaBySource: Record<string, number> = {};
    for (const step of rec.steps) {
      if (step.damageDelta > 0) {
        const rawSeated = seatRef(run, step.sourceRef);
        rawMatchByRef[rawSeated] = (rawMatchByRef[rawSeated] ?? 0) + step.damageDelta;
      }
      for (const { ref, damage } of creditsOf(step)) {
        const seated = seatRef(run, ref);
        creditedMatchByRef[seated] = (creditedMatchByRef[seated] ?? 0) + damage;
        const meta = resolveLabSourceMeta(seated, run);
        if (!metaById.has(meta.id)) metaById.set(meta.id, meta);
        deltaBySource[meta.id] = (deltaBySource[meta.id] ?? 0) + damage;
        const prev = totalsById.get(meta.id) ?? { total: 0, hits: 0, biggestHit: 0 };
        prev.total += damage;
        prev.hits += 1;
        prev.biggestHit = Math.max(prev.biggestHit, damage);
        totalsById.set(meta.id, prev);
      }
    }

    const stepDmg = Object.values(deltaBySource).reduce((s, v) => s + v, 0);
    runningTotal += stepDmg;
    const tMs = rec.elapsedMs && rec.elapsedMs > lastElapsedMs ? rec.elapsedMs : lastElapsedMs + 4000;
    lastElapsedMs = tMs;

    let peakSourceId: string | null = null;
    let peakAmt = -1;
    for (const [id, amt] of Object.entries(deltaBySource)) {
      if (amt > peakAmt) {
        peakAmt = amt;
        peakSourceId = id;
      }
    }

    const peakMeta = peakSourceId ? metaById.get(peakSourceId) : undefined;
    stepDeltas.push(deltaBySource);
    points.push({
      tMs,
      label: `#${rec.matchNum}`,
      totalCumulative: runningTotal,
      stepDamage: stepDmg,
      peakSourceId,
      callout: rec.foeDefeated
        ? `Knockout! Match ${rec.matchNum} dealt ${stepDmg} damage!`
        : peakMeta && stepDmg >= 60
          ? `${peakMeta.name} spiked +${Math.round(peakAmt)}!`
          : undefined,
    });
  }

  // Reconcile reactive non-match damage (mistake/tick Phoenix Feather wipes, reactive Money Cannon, or compacted history).
  // Prefer the credited `dealtBy` baseline first so reactive/compacted owner surplus never double-counts helper credit,
  // while preserving backward compatibility if an external caller passes raw `fight.sourceDamage`.
  const nonMatchTotal = sourceDamageTotal - runningTotal;
  if (nonMatchTotal > 0.5) {
    const fitsBaseline = (baseline: Record<string, number>): boolean => {
      for (const [ref, amt] of Object.entries(baseline)) {
        if ((positiveSourceDamage[ref] ?? 0) + 0.5 < amt) return false;
      }
      return true;
    };
    const baseline =
      matchHistory.length === 0
        ? {}
        : opts?.credited === true
          ? creditedMatchByRef
          : opts?.credited === false
            ? rawMatchByRef
            : fitsBaseline(creditedMatchByRef)
              ? creditedMatchByRef
              : fitsBaseline(rawMatchByRef)
                ? rawMatchByRef
                : creditedMatchByRef;
    const reactiveDeltaBySource: Record<string, number> = {};
    let reactiveStepDmg = 0;
    for (const [ref, totalAmt] of Object.entries(positiveSourceDamage)) {
      const surplus = Math.round((totalAmt - (baseline[ref] ?? 0)) * 100) / 100;
      if (surplus <= 0) continue;
      const meta = resolveLabSourceMeta(ref, run);
      if (!metaById.has(meta.id)) metaById.set(meta.id, meta);
      reactiveDeltaBySource[meta.id] = (reactiveDeltaBySource[meta.id] ?? 0) + surplus;
      reactiveStepDmg += surplus;
      const prev = totalsById.get(meta.id) ?? { total: 0, hits: 0, biggestHit: 0 };
      prev.total += surplus;
      prev.hits += 1;
      prev.biggestHit = Math.max(prev.biggestHit, surplus);
      totalsById.set(meta.id, prev);
    }
    if (reactiveStepDmg > 0) {
      runningTotal += reactiveStepDmg;
      lastElapsedMs += 4000;
      let peakSourceId: string | null = null;
      let peakAmt = -1;
      for (const [id, amt] of Object.entries(reactiveDeltaBySource)) {
        if (amt > peakAmt) {
          peakAmt = amt;
          peakSourceId = id;
        }
      }
      const peakMeta = peakSourceId ? metaById.get(peakSourceId) : undefined;
      stepDeltas.push(reactiveDeltaBySource);
      points.push({
        tMs: lastElapsedMs,
        label: 'Reactive',
        totalCumulative: runningTotal,
        stepDamage: reactiveStepDmg,
        peakSourceId,
        callout: peakMeta
          ? `${peakMeta.name} dealt +${Math.round(peakAmt)}!`
          : `Reactive hit dealt +${Math.round(reactiveStepDmg)}!`,
      });
    }
  }

  const orderedEntries = [...totalsById.entries()].sort((a, b) => b[1].total - a[1].total);
  const sources: DamageSourceSummary[] = orderedEntries.map(([id, agg], idx) => {
    const meta = metaById.get(id)!;
    const cumulative: number[] = [];
    let acc = 0;
    for (const delta of stepDeltas) {
      acc += delta[id] ?? 0;
      cumulative.push(acc);
    }
    return {
      id: meta.id,
      name: meta.name,
      kind: meta.kind,
      weaponId: meta.weaponId,
      ...(meta.artWeaponId ? { artWeaponId: meta.artWeaponId } : null),
      ...(meta.itemArtId ? { itemArtId: meta.itemArtId } : null),
      ...(meta.passiveArtId ? { passiveArtId: meta.passiveArtId } : null),
      icon: meta.icon,
      color: STORY_PALETTE[idx % STORY_PALETTE.length],
      totalDamage: agg.total,
      share: runningTotal > 0 ? agg.total / runningTotal : 0,
      hits: agg.hits,
      biggestHit: agg.biggestHit,
      cumulative,
    };
  });

  const chartSources = sources.slice(0, 5);
  const sourcesById = new Map(sources.map(s => [s.id, s]));

  // Pick up to 5 evenly spaced crescendo peak beats for the animated sweep
  const totalSpan = Math.max(1, points.length - 1);
  const peakCandidates = points
    .map((pt, idx) => ({ idx, dmg: pt.stepDamage, peakId: pt.peakSourceId, callout: pt.callout }))
    .filter(c => c.idx > 0 && c.dmg > 0)
    .sort((a, b) => b.dmg - a.dmg)
    .slice(0, 5)
    .sort((a, b) => a.idx - b.idx);

  const crescendoBeats: CrescendoBeat[] = peakCandidates.map(c => {
    const src = (c.peakId && sourcesById.get(c.peakId)) || sources[0];
    const audioWeaponId = src?.id.startsWith('lab_weapon:')
      ? (LAB_VOICE_MAP[src.id.slice(11)] ?? src.id.slice(11))
      : undefined;
    return {
      progress: Math.max(0.08, Math.min(0.95, c.idx / totalSpan)),
      pointIndex: c.idx,
      sourceId: src?.id ?? 'set:cards',
      weaponId: audioWeaponId,
      color: src?.color ?? STORY_PALETTE[0],
      damage: c.dmg,
      label: c.callout ?? `${src?.name ?? 'Match'} · +${Math.round(c.dmg)} damage`,
    };
  });

  const mvp = sources[0];
  const mvpPct = mvp ? Math.max(1, Math.round(mvp.share * 100)) : 0;
  const floorPrefix = floorNumber ? `Floor ${floorNumber}${enemyName ? ` (${enemyName})` : ''}: ` : '';
  const headline = mvp
    ? `${mvp.name} did the most: ${mvpPct}% of your damage.`
    : `${floorPrefix}${Math.round(runningTotal).toLocaleString()} total damage across ${matchHistory.length} matches.`;

  return {
    totalDamage: runningTotal,
    durationMs: lastElapsedMs || matchHistory.length * 4000,
    xAxisMode: 'time',
    sources,
    chartSources,
    points,
    headline,
    crescendoBeats,
  };
};

/**
 * Build a multi-floor full-climb `DamageStory` (`xAxisMode: 'floors'`) for the
 * Summit Peak Victory & Defeat screens so players watch how each weapon scaled
 * across Floor 1 → Boss → Endless!
 */
export const buildLabClimbDamageStory = (
  run: LabRunState,
  activeFight?: LabFightState | null
): DamageStory => {
  const entries: LabFloorDamageEntry[] = [...(run.floorDamageHistory ?? [])];
  if (
    activeFight &&
    activeFight.damageDealt > 0 &&
    !entries.some(e => e.floor === activeFight.floor)
  ) {
    entries.push({
      floor: activeFight.floor,
      foeName: activeFight.enemy.name,
      totalDamage: activeFight.damageDealt,
      bySource: dealtBy(run, activeFight),
    });
  }
  if (entries.length <= 1) {
    const useActiveFight = Boolean(
      activeFight && (activeFight.matchHistory.length > 0 || activeFight.damageDealt > 0)
    );
    const history = useActiveFight ? activeFight!.matchHistory : run.lastFloorHistory;
    const singleSourceDamage = useActiveFight
      ? dealtBy(run, activeFight!)
      : (entries[0]?.bySource ?? run.lastFloorSourceDamage);
    return buildLabFloorDamageStory(
      run,
      history,
      useActiveFight ? activeFight!.floor : run.lastFloorNumber,
      useActiveFight ? activeFight!.enemy.name : run.lastFloorEnemyName,
      singleSourceDamage,
      { credited: true }
    );
  }

  const metaById = new Map<string, SourceMeta>();
  const totalsById = new Map<string, { total: number; hits: number; biggestHit: number }>();
  const stepDeltas: Record<string, number>[] = [{}];
  const points: DamageTimelinePoint[] = [
    { tMs: 0, label: 'Start', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
  ];

  let runningTotal = 0;
  for (const entry of entries) {
    const deltaBySource: Record<string, number> = {};
    for (const [sourceRef, amt] of Object.entries(entry.bySource)) {
      if (!Number.isFinite(amt) || amt <= 0) continue;
      const meta = resolveLabSourceMeta(sourceRef, run);
      if (!metaById.has(meta.id)) metaById.set(meta.id, meta);
      deltaBySource[meta.id] = (deltaBySource[meta.id] ?? 0) + amt;
      const prev = totalsById.get(meta.id) ?? { total: 0, hits: 0, biggestHit: 0 };
      prev.total += amt;
      prev.hits += 1;
      prev.biggestHit = Math.max(prev.biggestHit, amt);
      totalsById.set(meta.id, prev);
    }
    const stepDmg = Object.values(deltaBySource).reduce((s, v) => s + v, 0);
    runningTotal += stepDmg;
    let peakId: string | null = null;
    let peakAmt = -1;
    for (const [id, amt] of Object.entries(deltaBySource)) {
      if (amt > peakAmt) {
        peakAmt = amt;
        peakId = id;
      }
    }
    stepDeltas.push(deltaBySource);
    points.push({
      tMs: entry.floor,
      label: `F${entry.floor}`,
      totalCumulative: runningTotal,
      stepDamage: stepDmg,
      peakSourceId: peakId,
      callout: `Floor ${entry.floor} (${entry.foeName}): ${Math.round(stepDmg).toLocaleString()} damage`,
    });
  }

  const orderedEntries = [...totalsById.entries()].sort((a, b) => b[1].total - a[1].total);
  const sources: DamageSourceSummary[] = orderedEntries.map(([id, agg], idx) => {
    const meta = metaById.get(id)!;
    const cumulative: number[] = [];
    let acc = 0;
    for (const delta of stepDeltas) {
      acc += delta[id] ?? 0;
      cumulative.push(acc);
    }
    return {
      id: meta.id,
      name: meta.name,
      kind: meta.kind,
      weaponId: meta.weaponId,
      ...(meta.artWeaponId ? { artWeaponId: meta.artWeaponId } : null),
      ...(meta.itemArtId ? { itemArtId: meta.itemArtId } : null),
      ...(meta.passiveArtId ? { passiveArtId: meta.passiveArtId } : null),
      icon: meta.icon,
      color: STORY_PALETTE[idx % STORY_PALETTE.length],
      totalDamage: agg.total,
      share: runningTotal > 0 ? agg.total / runningTotal : 0,
      hits: agg.hits,
      biggestHit: agg.biggestHit,
      cumulative,
    };
  });

  const mvp = sources[0];
  const mvpPct = mvp ? Math.max(1, Math.round(mvp.share * 100)) : 0;
  const headline = mvp
    ? `${mvp.name} did the most: ${mvpPct}% of your damage.`
    : `${Math.round(runningTotal).toLocaleString()} total damage across ${entries.length} floors.`;

  return {
    totalDamage: runningTotal,
    durationMs: entries.length,
    xAxisMode: 'floors',
    sources,
    chartSources: sources.slice(0, 5),
    points,
    headline,
    crescendoBeats: [],
  };
};

/** Serialize Summit Peak floor damage for Co-Op `<CoopDamageComparisonCard>`! */
export const buildLabCoopDamageBreakdown = (
  run: LabRunState,
  fight: Pick<LabFightState, 'matchHistory' | 'floor' | 'enemy'> & Partial<Pick<LabFightState, 'sourceDamage'>>
): CoopPlayerDamageBreakdown => {
  const creditedSourceDamage = fight.sourceDamage
    ? dealtBy(run, { sourceDamage: fight.sourceDamage, matchHistory: fight.matchHistory })
    : undefined;
  const story = buildLabFloorDamageStory(
    run,
    fight.matchHistory,
    fight.floor,
    fight.enemy.name,
    creditedSourceDamage,
    { credited: true }
  );
  return {
    totalDamage: Math.round(story.totalDamage),
    durationMs: Math.round(story.durationMs),
    xAxisMode: story.xAxisMode,
    headline: story.headline,
    sources: story.sources.map(s => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      weaponId: s.weaponId,
      icon: s.icon,
      color: s.color,
      totalDamage: Math.round(s.totalDamage),
      share: s.share,
      hits: s.hits,
      biggestHit: Math.round(s.biggestHit),
      cumulative: s.cumulative.map(v => Math.round(v)),
    })),
    points: story.points.map(p => ({
      tMs: Math.round(p.tMs),
      label: p.label,
      totalCumulative: Math.round(p.totalCumulative),
      stepDamage: Math.round(p.stepDamage),
      peakSourceId: p.peakSourceId,
      ...(p.callout ? { callout: p.callout } : {}),
    })),
    crescendoBeats: story.crescendoBeats.map(b => ({
      progress: b.progress,
      pointIndex: b.pointIndex,
      sourceId: b.sourceId,
      weaponId: b.weaponId,
      color: b.color,
      damage: Math.round(b.damage),
      label: b.label,
    })),
  };
};

const said = (bullets: LabBullets = { good: [] }) => ({ bullets, description: labBulletsText(bullets) });

/** Helper to look up plain-English description for a `lab_weapon:*`, `lab_relic:*`, or `lab_fighter:*` source ID. */
export const describeLabDamageSource = (
  sourceId: string,
  run: LabRunState
): { title: string; subtitle: string; description: string; bullets: LabBullets } | null => {
  if (sourceId === 'set:cards') {
    return {
      title: 'Your Matches',
      subtitle: 'Every Match',
      ...said({ good: [{ icon: 'hit', text: 'Your cards with Holo and their spots' }] }),
    };
  }
  if (sourceId.startsWith('lab_weapon:')) {
    const wid = sourceId.slice(11);
    const w = LAB_WEAPON_MAP.get(wid);
    if (!w) return null;
    const branch = resolveWeaponEvoBranch(run, wid);
    const evolved = Boolean(branch);
    const lv = getLabWeaponLevel(run, wid);
    const title = branch === 'B' ? w.evolutionB.name : branch === 'A' ? w.evolutionA.name : w.name;
    return {
      title,
      subtitle: evolved ? `Lv ${lv} · Evolved from ${w.name}` : `Lv ${lv} Weapon`,
      ...said(labWeaponBullets(wid, evolved, branch, lv)),
    };
  }
  if (sourceId.startsWith('lab_relic:')) {
    const rid = sourceId.slice(10);
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) return null;
    const stacks = run.relics.filter(id => id === rid).length;
    return {
      title: r.name,
      subtitle: stacks > 1 ? `Item ×${stacks}` : 'Item',
      ...said(LAB_RELIC_BULLETS[rid]),
    };
  }
  if (sourceId.startsWith('lab_fighter:')) {
    const fp = getLabFighterPassive(run.fighter);
    return {
      title: `${run.fighter} · ${fp.title}`,
      subtitle: 'Hero',
      ...said(labHeroBullets(run.fighter)),
    };
  }
  if (sourceId.startsWith('lab_card:')) {
    const card = whoIs(sourceId.slice(4));
    return card?.does ? { title: card.name, subtitle: 'Your cards', ...said({ good: [{ icon: 'hit', text: card.does }] }) } : null;
  }
  return null;
};

// Keep `fmtMatchClock` exported for tests/recaps
export { fmtMatchClock };
