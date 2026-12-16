/**
 * The fight log: everything that happened in one fight, as data, for the
 * results-screen replay (components/FightReplay.tsx).
 */
import type { Card } from '@/types';
import type {
  FightLogCard,
  FightLogEntry,
  FightLogKind,
  FightLogLine,
  PassiveId,
  RunAction,
  RunEventType,
  RunState,
  SetFollowUpItem,
} from '../types';
import { PASSIVES } from '../data/passives';
import { BASE_RULES, TRICK_RULES } from '../data/rules';
import { growthModifiers } from '../data/weaponGrowth';
import { ownerOfEvent } from '../data/weaponGuide';
import type { Draft } from './fight';
import { activeWeaponEvolutions, getWeaponEvolution, modifiersOf } from './sources';
import { cardExplicitMarks, isCardWanted, type BountyState } from './cardPredicates';

const REPLACE_FOLLOW_UP_DMG: ReadonlySet<RunEventType> = new Set([
  'hit',
  'rainbow',
  'surge_hit',
  'blast',
  'laser',
  'ricochet',
  'pinata_break',
  'board_wipe',
  'links_snapped',
  'cairn_shatter',
]);

/** Clock entries and burns closer together than this become one entry. */
const MERGE_MS = 1000;

/** A practice fight has no end, so its log keeps the opening and the most recent entries. */
const PRACTICE_LOG_LIMIT = 400;

const append = (d: Draft, entry: FightLogEntry) => {
  const log = [...d.log, entry];
  d.log = d.level.rules.sandbox && log.length > PRACTICE_LOG_LIMIT ? [log[0], ...log.slice(2)] : log;
};

const cardTags = (
  c: Card,
  bounty?: BountyState | null,
  opts?: { paidPinataIds?: ReadonlySet<string>; holoMultBonus?: number; cardPowerMult?: number }
): string[] => {
  const tags: string[] = [];
  if (c.holo) {
    const holoMult =
      Math.round((1 + (BASE_RULES.holoCardMult ?? 0.2) + (opts?.holoMultBonus ?? 0)) * 100) / 100;
    tags.push(`Holo +${BASE_RULES.holoCardBonus ?? 4} ×${holoMult}`);
  }
  const scaledPower =
    Math.round((c.bonusPoints ?? 0) * Math.max(0.1, opts?.cardPowerMult ?? 1) * 10) / 10;
  if (scaledPower > 0) tags.push(`Power +${scaledPower}`);
  if ((c.bonusMoney ?? 0) > 0) tags.push(`Gold +${c.bonusMoney}`);
  const explicitMarks = cardExplicitMarks(c);
  if (explicitMarks > 1) tags.push(`Mark ×${explicitMarks}`);
  else if (c.marked) tags.push('Mark');
  if (c.magnet && !c.marked && !c.marks) tags.push('Mark: Magnet');
  if ((c.cairnTier ?? 0) > 0) {
    tags.push(`Cairn T${c.cairnTier}`);
  } else if ((c.bounty ?? 0) > 0) {
    const paid = opts?.paidPinataIds ? opts.paidPinataIds.has(c.id) : (c.health ?? 1) <= 1;
    if (paid) tags.push(`Mark: Piñata +${c.bounty}`);
    else if (!c.marked) tags.push('Mark');
  }
  if (isCardWanted(c, bounty)) tags.push('Mark: Wanted');
  if (c.chest !== undefined) tags.push(c.chest > 0 ? `Mark: Chest +${c.chest}` : 'Mark: Chest');
  if (c.doubler) tags.push(`Mark: Cursed ×${TRICK_RULES.curseMultiplier}`);
  if (c.hot) tags.push('Mark: Hot Potato');
  if (c.isWild) tags.push('Wild');
  if (c.isGiant) tags.push('Giant Card');
  if (c.goldenEgg) tags.push('Golden Egg');
  if ((c.keystoneCount ?? 0) > 0) tags.push(`Keystone (${c.keystoneCount})`);
  if (c.onFire) tags.push('On fire');
  if ((c.health ?? 1) > 1) tags.push(`Sticky ${c.health}`);
  if (c.tar !== undefined) tags.push('Tar');
  if (c.isFaceDown || c.wasOriginallyFaceDown) tags.push('Face-down');
  if (c.hasBomb || c.hasCountdown) tags.push('Fused');
  if (c.isDud) tags.push('Dud');
  return tags;
};

export const logCard = (
  c: Card,
  bounty?: BountyState | null,
  opts?: { paidPinataIds?: ReadonlySet<string>; holoMultBonus?: number; cardPowerMult?: number }
): FightLogCard => {
  const holoBonus = c.holo ? (BASE_RULES.holoCardBonus ?? 4) : 0;
  const scaledPower =
    Math.round((c.bonusPoints ?? 0) * Math.max(0.1, opts?.cardPowerMult ?? 1) * 10) / 10;
  const bonusPoints = Math.round((holoBonus + scaledPower) * 10) / 10;
  const points = Math.round(((BASE_RULES.cardBasePoints ?? 2) + bonusPoints) * 10) / 10;
  return {
    shape: c.shape,
    color: c.color,
    number: c.number,
    shading: c.shading,
    ...(c.background ? { background: c.background } : {}),
    points,
    ...(bonusPoints > 0 ? { bonusPoints } : {}),
    tags: cardTags(c, bounty, opts),
  };
};

/** Rule key (`w<slot>:<id>#i`, `evo:<evoId>#i`, `weapon:<id>`, `passive:<id>`) → display name. */
const sourceName = (d: RunState, key: string): string => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.name ?? base;
  if (base.startsWith('passive:')) return PASSIVES[base.slice(8) as PassiveId]?.name ?? base;
  if (base.startsWith('summit:')) {
    const id = base.slice(7);
    return id === 'slot_mastery' ? 'Summit Slot Mastery' : id === 'resonance' ? 'Summit Resonance' : 'Starfall Summit';
  }
  if (base.startsWith('weapon:')) {
    const wid = base.slice(7);
    return d.weapons.find(w => w.id === wid)?.name ?? wid;
  }
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return d.weapons.find(w => w.id === rightSlot[2])?.name ?? rightSlot[2];
  const slot = /^w(\d+):(.*)$/.exec(base);
  if (slot) return d.weapons[Number(slot[1])]?.name ?? slot[2];
  return base;
};

/** Rule key → canonical sourceRef ("weapon:<id>" | "node:<id>" | "evo:<evoId>" | "scaling_passive:<id>" | "passive:<id>" | "summit:*"). */
const sourceRef = (d: RunState, key: string): string => {
  const base = key.split('#')[0];
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return `weapon:${rightSlot[2]}`;
  const slot = /^w(\d+):(.*)$/.exec(base);
  return slot ? `weapon:${d.weapons[Number(slot[1])]?.id ?? slot[2]}` : base;
};

const takeLines = (d: Draft): FightLogLine[] => {
  const raw = d._lines;
  if (raw.length === 0) return [];
  const held = d.weapons.map(w => w.id);
  const lines = new Array<FightLogLine>(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const l = raw[i];
    if (l.source) {
      lines[i] = { ...l, source: sourceName(d, l.source), sourceRef: sourceRef(d, l.source) };
    } else if (l.type === 'blast' || l.type === 'laser' || l.type === 'ricochet') {
      const owner = ownerOfEvent(l.type, l.text, held);
      if (owner) {
        const ref = `weapon:${owner}`;
        lines[i] = { ...l, source: sourceName(d, ref), sourceRef: ref };
      } else {
        lines[i] = l;
      }
    } else {
      lines[i] = l;
    }
  }
  raw.length = 0;
  return lines;
};

const KIND: Partial<Record<RunAction['type'], FightLogKind>> = {
  MATCH: 'set',
  INVALID: 'mistake',
  USE_HINT: 'hint',
  NEXT_WAVE: 'wave',
};

const roundTime = (seconds: number): number => Math.round(seconds * 10) / 10;

const activeEvoIds = (s: RunState): string[] =>
  activeWeaponEvolutions(s.weaponEvolutions).map(e => e.evoId);

/** The fight's opening (start-of-fight rules, the first foe's setup) as entry 0. */
export const recordFightStart = (d: Draft) => {
  d.log = [{
    t: 0, wave: 0, kind: 'wave', damage: d.totalDamage, setDamage: 0, coins: d.coins,
    hearts: d.hearts, heartsDelta: 0, foeHp: d.foeHp, foeMaxHp: d.foeMaxHp,
    boardSize: d.board.length,
    ...(d.frozenMs > 0 ? { frozenMs: Math.round(d.frozenMs) } : {}),
    ...(d.timeLeft !== null ? { timeLeft: roundTime(d.timeLeft) } : {}),
    lines: takeLines(d),
  }];
};

/** Turn one reducer action into a log entry (or fold it into the last one). */
export const recordLog = (d: Draft, prev: RunState, action: RunAction) => {
  const kind = KIND[action.type];
  if (
    !kind &&
    d._lines.length === 0 &&
    d.totalDamage === prev.totalDamage &&
    d.coins === prev.coins &&
    (d.hearts ?? 0) === (prev.hearts ?? 0)
  ) {
    d._logSet = null;
    return;
  }
  const lines = takeLines(d);
  const delta = {
    damage: d.totalDamage - prev.totalDamage,
    coins: d.coins - prev.coins,
    heartsDelta: (d.hearts ?? 0) - (prev.hearts ?? 0),
  };
  const after = { hearts: d.hearts, foeHp: d.foeHp, foeMaxHp: d.foeMaxHp };
  const setMath = d._logSet;
  d._logSet = null;

  if (kind) {
    const paidPinataIds = action.type === 'MATCH' ? new Set(d.paidPinataIds ?? []) : new Set<string>();
    const prevMods =
      action.type === 'MATCH'
        ? modifiersOf({
            weapons: prev.weapons,
            weaponEvolutions: prev.weaponEvolutions,
            growth: growthModifiers(prev.growth ?? {}),
            boardLength: prev.board.length,
            blankEvolutionRules: prev.blankEvolutionRules,
          })
        : null;
    const holoMultBonus =
      action.type === 'MATCH'
        ? (prev.fightScaling?.holoMultBonus ?? 0) + (prevMods?.holoMultBonus ?? 0)
        : 0;
    const cardPowerMult =
      action.type === 'MATCH' ? Math.max(0.1, prev.fightScaling?.cardPowerMult ?? 1) : 1;
    const cards =
      action.type === 'MATCH' || action.type === 'INVALID'
        ? action.cards
            .slice(0, 3)
            .map(c => logCard(c, prev.gear.bounty, { paidPinataIds, holoMultBonus, cardPowerMult }))
        : undefined;
    const activeEvos = kind === 'set' ? activeEvoIds(d) : [];
    const entry: FightLogEntry = {
      t: d.elapsedMs, wave: d.wave, kind, ...delta, ...after, lines,
      setDamage: setMath?.hit ?? 0,
      ...(cards ? { cards } : {}),
      ...(setMath ? { set: setMath } : {}),
      ...(kind === 'wave' || kind === 'set' ? { boardSize: d.board.length } : {}),
      ...(kind === 'set' && prev.frozenMs > 0 ? { wasFrozen: true } : {}),
      ...(d.frozenMs > 0 ? { frozenMs: Math.round(d.frozenMs) } : {}),
      ...((kind === 'wave' || kind === 'set') && d.timeLeft !== null ? { timeLeft: roundTime(d.timeLeft) } : {}),
      ...(activeEvos.length > 0 ? { activeEvos } : {}),
    };
    append(d, entry);
    return;
  }

  if (!lines.length && !delta.damage && !delta.coins && !delta.heartsDelta) return;
  const last = d.log[d.log.length - 1];
  const foldKind: FightLogKind = action.type === 'BURN' ? 'burn' : 'time';
  const fold =
    last &&
    (action.type === 'REPLACE' ||
      (last.kind === foldKind && d.elapsedMs - last.t < MERGE_MS));
  if (fold) {
    const merged: FightLogEntry = {
      ...last,
      ...after,
      ...(last.kind === 'wave' || last.kind === 'set' ? { boardSize: d.board.length } : {}),
      ...((last.kind === 'wave' || last.kind === 'set' || last.kind === 'time') && d.timeLeft !== null
        ? { timeLeft: roundTime(d.timeLeft) }
        : {}),
      damage: last.damage + delta.damage,
      coins: last.coins + delta.coins,
      heartsDelta: last.heartsDelta + delta.heartsDelta,
      lines: [...last.lines, ...lines],
    };
    if (d.frozenMs > 0) {
      merged.frozenMs = Math.round(d.frozenMs);
    } else {
      delete merged.frozenMs;
    }
    if (last.kind === 'set') {
      const evos = activeEvoIds(d);
      if (evos.length > 0) merged.activeEvos = evos;
      if (action.type === 'REPLACE' && d.lastSetIgnition) {
        const held = d.weapons.map(w => w.id);
        const extraFollowUps: SetFollowUpItem[] = [];
        for (const line of lines) {
          const amt = line.amount ?? 0;
          if (!REPLACE_FOLLOW_UP_DMG.has(line.type) || amt <= 0) continue;
          const owner = line.sourceRef?.startsWith('weapon:')
            ? line.sourceRef.slice(7)
            : ownerOfEvent(line.type, line.text, held) ?? undefined;
          const isDestroyCountLine = line.type === 'blast' || line.type === 'laser' || line.type === 'ricochet';
          const ownerName = isDestroyCountLine && owner ? d.weapons.find(w => w.id === owner)?.name : undefined;
          const safeText = isDestroyCountLine && /^\d+$/.test(line.text ?? '') ? undefined : line.text;
          const label =
            line.source ??
            ownerName ??
            safeText ??
            (line.type === 'pinata_break'
              ? 'Piñata'
              : line.type === 'blast'
                ? 'Explosion'
                : line.type === 'laser'
                  ? 'Laser'
                  : line.type === 'ricochet'
                    ? 'Ricochet'
                    : line.type === 'board_wipe'
                      ? 'Board Wipe'
                      : line.type === 'links_snapped'
                        ? 'Linked Cards'
                        : line.type === 'cairn_shatter'
                          ? 'Turtle Spot'
                          : 'Bonus hit');
          const ref = line.sourceRef ?? (owner ? `weapon:${owner}` : undefined);
          const causedByEvoId =
            line.causedByEvoId ?? (ref?.startsWith('evo:') ? ref.slice(4) : undefined);
          extraFollowUps.push({
            label,
            amount: Math.round(amt * 10) / 10,
            ...(ref ? { sourceRef: ref } : {}),
            ...(line.scalingTier ? { scalingTier: line.scalingTier } : {}),
            ...(causedByEvoId ? { causedByEvoId } : {}),
          });
        }
        const combinedFollowUps = [...(d.lastSetIgnition.followUps ?? []), ...extraFollowUps];
        d.lastSetIgnition = {
          ...d.lastSetIgnition,
          turnDamage: merged.damage,
          ...(combinedFollowUps.length > 0 ? { followUps: combinedFollowUps } : {}),
          lethal: d.lastSetIgnition.lethal || d.foeHp <= 0,
        };
      }
    }
    d.log = [...d.log.slice(0, -1), merged];
    return;
  }
  append(d, {
    t: d.elapsedMs,
    wave: d.wave,
    kind: foldKind,
    ...delta,
    ...after,
    ...(foldKind === 'time' && d.timeLeft !== null ? { timeLeft: roundTime(d.timeLeft) } : {}),
    ...(d.frozenMs > 0 ? { frozenMs: Math.round(d.frozenMs) } : {}),
    setDamage: 0,
    lines,
  });
};
