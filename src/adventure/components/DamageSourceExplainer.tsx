/**
 * One non-weapon damage source, explained (matches `WeaponExplainer.tsx` visual craft).
 * GUARDRAIL: Weapons NEVER use this component — weapons go exclusively through `WeaponExplainer.tsx`.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { PARRY_RULES } from '../data/parry';
import { PASSIVES } from '../data/passives';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { SYNERGY_ATTR_META } from '../data/synergy';
import { UPGRADES } from '../data/upgrades';
import type { DamageSourceKind } from '../engine/damageStory';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import type { PassiveId, SynergyAttrId } from '../types';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { RotatingCaret } from './armoryHudShared';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';
import { EvoRichText } from './EvoRichText';
import { CreamPanel } from './battleShared';

export interface DamageSourceDetailRow { icon: IconName; weaponId?: string; title: string; color: string; text: string }

export interface ResolvedDamageSourceCopy {
  title: string; icon: IconName; passiveId?: string; categoryLabel: string;
  categoryColor: string; subtitle: string; what: string; details: DamageSourceDetailRow[];
}

export interface DamageSourceExplainerProps {
  sourceId: string; name?: string; kind?: DamageSourceKind; icon?: IconName; accentColor?: string;
  badge?: string; subtitle?: string; description?: string;
  /** Drawn in place of the description (Summit Peak's bullets). */
  body?: React.ReactNode;
  result?: { text: string; share?: number };
  scopeLabel?: string; defaultOpen?: boolean; testID?: string;
}

const C = {
  evolution: '#7C3AED', synergy: '#0F766E', holo: '#7C3AED', parry: '#B91C1C', surge: '#BE185D',
  dimension: '#4338CA', skill: '#1D4ED8', passive: '#0F766E', upgrade: '#0369A1', sets: INK,
  cardBonus: '#C2410C', bonus: '#475569',
} as const;

const isHex6 = (c?: string): c is string => Boolean(c && /^#[0-9a-fA-F]{6}$/.test(c));

type StaticSpec = Omit<ResolvedDamageSourceCopy, 'passiveId'>;
const tip = (color: string, text: string, title = 'Tip', icon: IconName = 'lorc/light-bulb', weaponId?: string): DamageSourceDetailRow =>
  ({ icon, ...(weaponId ? { weaponId } : {}), title, color, text });

const PERFECT_WIN = (PARRY_RULES.perfectWindowMs / 1000).toFixed(1).replace(/\.0$/, '');
const HOLO_PCT = Math.round(BASE_RULES.holoCardMult * 100);
const CALM_SEC = Math.round(SURGE_RULES.calmMs / 1000);
const SURGE_SEC = Math.round(SURGE_RULES.surgeMs / 1000);
const WARN_SEC = Math.round(SURGE_RULES.warnMs / 1000);
const PER_CARD = BASE_RULES.cardBasePoints;

const STATIC_SOURCES: Readonly<Record<string, StaticSpec>> = {
  'bonus:holo': {
    title: 'Holo Shine', icon: 'delapouite/sparkles', categoryLabel: 'HOLO', categoryColor: C.holo, subtitle: 'Holo Card Bonus',
    what: `Each Holo card matched adds +${BASE_RULES.holoCardBonus} match damage and +${HOLO_PCT}% match multiplier (×1.2 / ×1.4 / ×1.6 for 1 / 2 / 3 Holo cards).`,
    details: [tip(C.holo, 'Weapons like Field Stone, Catalyst Prism, Ice Block, and several Weapon Evolutions convert board cards into Holo.', 'How to spawn more', 'delapouite/sparkles')],
  },
  'summit:resonance': {
    title: 'Summit Resonance', icon: 'lorc/crystal-shine', categoryLabel: 'SUMMIT', categoryColor: '#7C3AED', subtitle: 'Starfall Summit Blessing',
    what: 'Starfall Summit Resonance ramps up over your first 6 Sets each floor, multiplying every Set hit once your climb engine is warm.',
    details: [tip('#7C3AED', 'Stack Resonance across Starfall Summit floors to scale late-climb battles alongside your weapons and Evolutions.', 'How to build it', 'delapouite/sparkles')],
  },
  'summit:slot_mastery': {
    title: 'Summit Slot Mastery', icon: 'lorc/anvil-impact', categoryLabel: 'SUMMIT', categoryColor: '#B45309', subtitle: 'Starfall Summit Mastery',
    what: 'Permanent Board-Slot Power forged through Starfall Summit Slot Mastery, empowering matched board sockets across refills.',
    details: [tip('#B45309', 'Board-Slot Power stays anchored to board sockets even after new cards deal in, feeding every Set multiplier.', 'Why it lasts', 'lorc/anvil-impact')],
  },
  'bonus:parry': {
    title: 'Parry Counter', icon: 'lorc/sword-clash', categoryLabel: 'COUNTER', categoryColor: C.parry, subtitle: 'Combat Mechanic',
    what: `Matching the foe's telegraphed Counter Set shatters their attack and explodes for +${PARRY_RULES.anyParryFlat} damage & ×${PARRY_RULES.anyParryMult} (any Set), +${PARRY_RULES.counterParryFlat} & ×${PARRY_RULES.counterParryMult} (specific counter), or +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult} in the golden Perfect Counter zone.`,
    details: [
      tip('#B45309', `Land the Counter Set inside the ${PERFECT_WIN}s glowing gold zone for an instant +${PARRY_RULES.perfectParryFlat} damage, ×${PARRY_RULES.perfectParryMult} explosion, and +${PARRY_RULES.perfectParryCoins} coins.`, 'Perfect Counter', 'lorc/stopwatch'),
      tip(C.parry, `Counter explosions multiply cleanly with Rainbow, Evolutions, Holo, Board-Slot Power, and Trait Surge for huge single-hit bursts.`, 'Stacks with everything', 'lorc/sword-clash'),
    ],
  },
  'bonus:dimension': {
    title: 'Active Traits Bonus', icon: 'lorc/cubes', categoryLabel: 'TRAITS', categoryColor: C.dimension, subtitle: '×2 · ×2.5 · ×5 · ×6 Per Trait',
    what: 'Each added card trait ramps up ALL your damage: 1 Trait = ×1, 2 Traits = ×2, 3 Traits = ×5, 4 Traits = ×25, and 5 Traits = ×150.',
    details: [
      tip(C.dimension, 'Enemies begin with fewer active traits and unlock more over time, after enough moves, or early when you clear a Fast-Track goal.', 'Escalation', 'delapouite/upgrade'),
      tip(C.surge, 'Clarity Lens simplifies a trait while keeping your full trait multiplier. Trait Surge and Voltaic Storm add +1 trait (×5 on the 4th trait!), while Hinted matches score 1 trait tier lower.', 'Clarity, Surge & Hints', 'lorc/spectacle-lenses'),
    ],
  },
  'bonus:surge': {
    title: 'Trait Surge', icon: 'lorc/power-lightning', categoryLabel: 'SURGE', categoryColor: C.surge, subtitle: 'Combat Mechanic',
    what: `Every ${CALM_SEC} seconds, Trait Surge temporarily unlocks an extra card trait (such as Shading, Number, Shape, or Color) for ${SURGE_SEC} seconds — adding +1 Trait for up to a ×5 damage jump on the 4th trait!`,
    details: [tip(C.surge, `Watch for the ${WARN_SEC}-second heads-up warning. Stack a Rainbow Set, Holo card, Parry, or active Weapon Evolution inside Trait Surge to multiply that extra-trait burst even further.`, 'How to play it')],
  },
  'bonus:rainbow': {
    title: 'Rainbow Set', icon: 'lorc/rainbow-star', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Combat Mechanic',
    what: 'Sets where all 3 cards have different colors trigger Rainbow bonuses, Prism synergy, and multipliers.',
    details: [tip('#7C3AED', 'Pick three cards with three different colors. Pairs strongly with Rainbow Charm, Catalyst Prism, and Clarity Lens.', 'How to spot it')],
  },
  'bonus:all_unique': {
    title: 'All Unique Set', icon: 'lorc/rainbow-star', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Combat Mechanic',
    what: 'Sets where every active feature differs across all 3 cards score peak Prism synergy, Purity escalation, and bonus multipliers.',
    details: [tip('#7C3AED', 'Pick three cards that share zero features — different shapes, colors, and numbers (plus different shadings when active).', 'How to spot it')],
  },
  'bonus:marks': {
    title: 'Mark Amplification', icon: 'lorc/archery-target', categoryLabel: 'BONUS', categoryColor: '#DC2626', subtitle: 'Fight-Long Mark Scaling',
    what: 'Permanent fight-long multiplier applied whenever a Set includes any Marked card (Marker, Wanted, Piñata, Chest, Hot Potato, or lifted Curse).',
    details: [tip('#DC2626', 'Include at least one Marked card in your 3-card Set to cash in your full Mark Amplification multiplier.', 'How to trigger it', 'lorc/archery-target')],
  },
  'bonus:purity': {
    title: 'Purity Chain', icon: 'lorc/crystal-shine', categoryLabel: 'BONUS', categoryColor: C.passive, subtitle: 'Combat Mechanic',
    what: 'Escalating across variety tiers (1 different trait → 2 different → All Unique) builds a Purity streak that folds extra match damage into your Set before multipliers.',
    details: [tip(C.passive, 'Step up your Set variety in consecutive moves so the extra match damage gets multiplied by Rainbow, Holo, Evolutions, Parry, and Trait Surge.', 'How to chain it')],
  },
  'bonus:traps': {
    title: 'Trap Defusal', icon: 'lorc/checked-shield', categoryLabel: 'BONUS', categoryColor: C.passive, subtitle: 'Combat Mechanic',
    what: 'Defusing Time Bombs or Snares adds bonus damage straight into your Set before multipliers — Time Bombs hurl at the foe (up to +24 Clutch damage under 5s) and fuel Hazards combos.',
    details: [tip(C.passive, 'Clear Time Bombs safely, or dare a Hot (<8s) or Clutch (<5s) defusal to convert enemy hazards into huge multiplied damage and Hazards combos.', 'How to play it')],
  },
  'set:cards': {
    title: 'Matched Cards', icon: 'lorc/crossed-swords', categoryLabel: 'SETS', categoryColor: C.sets, subtitle: 'Core Damage',
    what: `Core damage from every valid 3-card Set you made (${PER_CARD} per card = ${PER_CARD * 3} per Set), added together with card bonuses, weapon synergies, and flat bonuses before multipliers apply.`,
    details: [tip(C.sets, `Every matched card starts at ${PER_CARD} damage (${PER_CARD * 3} per Set). Power cards, Holo cards, weapon synergies, and active Evolutions stack into this total before multipliers fire.`, 'How Set damage works')],
  },
  'set:card_bonus': {
    title: 'Power & Holo Cards', icon: 'lorc/flat-star', categoryLabel: 'CARDS', categoryColor: C.cardBonus, subtitle: 'Board Card Bonus',
    what: `Extra match damage stored on Power cards (+${BASE_RULES.powerCardBonus}), Holo cards (+${BASE_RULES.holoCardBonus} & ×1.2), War Drum boosts, and bonus cards — added into your Set before multipliers.`,
    details: [tip(C.cardBonus, 'Bonus damage printed on a card counts as match damage, so Holo, Active Evolutions, Rainbow, Parry, and Trait Surge multipliers amplify it directly.', 'Why it hits hard')],
  },
  'fx:burn': {
    title: 'Burn Damage', icon: 'lorc/candle-flame', categoryLabel: 'BONUS', categoryColor: C.cardBonus, subtitle: 'Board Effect',
    what: 'Burning cards scorch the foe immediately as they burst and chain during Set resolution, dealing burn damage boosted by that Set’s multipliers and fueling Burn combos.',
    details: [tip(C.cardBonus, 'Every fire wave resolves immediately as part of the Set that lit it — stack multipliers like Holo, Rainbow, or Parry to amplify the entire chain burn.')],
  },
  'fx:blast': {
    title: 'Explosions', icon: 'lorc/bright-explosion', categoryLabel: 'BONUS', categoryColor: C.parry, subtitle: 'Board Effect',
    what: "Explosions shatter neighboring cards around your Set, folding every destroyed card's damage into your hit and fueling Blast combos.",
    details: [tip(C.parry, 'Sets near the center of the board touch more neighboring cards and produce bigger blasts.')],
  },
  'fx:laser': {
    title: 'Laser Beams', icon: 'lorc/lightning-arc', categoryLabel: 'BONUS', categoryColor: C.skill, subtitle: 'Board Effect',
    what: 'Laser beams sweep across an entire row or column, clearing every card in their path for bonus damage.',
    details: [tip(C.skill, 'Growing the board adds more cards to every row and column laser sweep.')],
  },
  'fx:ricochet': {
    title: 'Ricochets', icon: 'lorc/bouncing-sword', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Board Effect',
    what: 'Ricochet shards bounce randomly across the board, shattering extra cards and chaining bonus hits into the foe.',
    details: [tip('#7C3AED', 'Each bounce can trigger another bounce and feed extra damage and Blast combos directly into your hits.')],
  },
  'fx:link': {
    title: 'Linked Cards', icon: 'lorc/lightning-branches', categoryLabel: 'BONUS', categoryColor: C.passive, subtitle: 'Board Effect',
    what: 'Linked cards are tethered in pairs — matching or destroying one pulls its partner down with it for bonus damage and Links combos.',
    details: [tip(C.passive, 'Look for matching link rings on cards; clearing one side triggers its tethered partner for free.')],
  },
  'fx:board_wipe': { title: 'Board Wipe', icon: 'lorc/bright-explosion', categoryLabel: 'BONUS', categoryColor: C.parry, subtitle: 'Board Effect', what: 'Sweeping every card on the board deals massive bonus damage and triggers Board Wipe combos across your belt.', details: [] },
  'fx:triggered': { title: 'Triggered Effects', icon: 'lorc/bright-explosion', categoryLabel: 'BONUS', categoryColor: C.bonus, subtitle: 'Combat Effect', what: 'Follow-up damage triggered immediately after your Sets by active combat rules, board effects, and weapon triggers.', details: [] },
  'bonus:board_power': {
    title: 'Board-Slot Power', icon: 'lorc/anvil-impact', categoryLabel: 'SLOT POWER', categoryColor: '#B45309', subtitle: 'Permanent Board Slot Bonus',
    what: 'Permanent match damage forged directly onto specific board positions. Unlike temporary Card Power, Board-Slot Power persists across card refills all fight long and gets multiplied by every Set multiplier.',
    details: [tip('#B45309', 'Make Sets across glowing forged slots repeatedly to cash in their permanent bonus every time new cards deal into them.', 'How to grow it', 'lorc/anvil-impact')],
  },
  'bonus:battle_scaling': { title: 'Battle Scaling', icon: 'lorc/anvil-impact', categoryLabel: 'BONUS', categoryColor: C.cardBonus, subtitle: 'Fight-Long Scaling', what: 'Permanent extra match damage forged into your Sets for the remainder of this battle, added before multipliers apply.', details: [] },
  'bonus:time_surge': { title: 'Time Surge', icon: 'lorc/stopwatch', categoryLabel: 'BONUS', categoryColor: C.skill, subtitle: 'Untimed Conversion', what: 'On untimed levels, bonus time effects convert cleanly into extra match damage on your next Set so Time weapons stay strong everywhere.', details: [] },
  'bonus:clock_slow': { title: 'Clock Slow', icon: 'lorc/stopwatch', categoryLabel: 'BONUS', categoryColor: C.skill, subtitle: 'Untimed Conversion', what: 'On untimed levels, clock-slow modifiers convert into bonus match damage (+10% per 10% slow) folded into your Set before multipliers.', details: [] },
  'bonus:number_lock': { title: 'Number Lock', icon: 'lorc/crystal-shine', categoryLabel: 'BONUS', categoryColor: C.synergy, subtitle: 'Fight-Long Scaling', what: 'Permanent bonus match damage applied whenever all three matched cards share the same number.', details: [] },
  'bonus:flat': { title: 'Set Bonuses', icon: 'lorc/spark-spirit', categoryLabel: 'BONUS', categoryColor: C.bonus, subtitle: 'Combat Bonus', what: 'Extra match damage added directly into your Sets before multipliers apply.', details: [] },
  'bonus:mult': { title: 'Set Multipliers', icon: 'lorc/power-lightning', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Combat Multiplier', what: 'Combined multiplier bonuses (Holo, Active Evolutions, Rainbow, Parry, Trait Surge) that amplify your matched cards and bonus damage together.', details: [] },
  'bonus:next_set_boost': { title: 'Next-Set Boost', icon: 'lorc/power-lightning', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Saved Multiplier', what: 'A stored next-Set multiplier charged up by an earlier passive, weapon, or Evolution trigger and cashed in on your next Set.', details: [] },
  'bonus:pinata': { title: 'Piñata', icon: 'delapouite/pinata', categoryLabel: 'BONUS', categoryColor: C.cardBonus, subtitle: 'Marked Bounty Card', what: 'Cracking a Sticky Piñata card cashes out its stored bounty damage — folded straight into your Set before multipliers or bursting on shatter.', details: [] },
  'bonus:slow_start': { title: 'Slow Start', icon: 'lorc/stopwatch', categoryLabel: 'BONUS', categoryColor: C.passive, subtitle: 'Early-Fight Tradeoff', what: 'An early-Set multiplier drawback carried by high-upside late-game passives on your opening Sets before their engine scales.', details: [] },
  'bonus:echo': { title: 'Echo Set', icon: 'lorc/crystal-shine', categoryLabel: 'BONUS', categoryColor: '#7C3AED', subtitle: 'Automatic Follow-Up Set', what: 'An automatic Echo Set fired off the board right after your manual Set, inheriting active multipliers and Echo amplification.', details: [] },
};

const FALLBACK_BY_KIND: Record<string, { label: string; color: string; sub: string }> = {
  evolution: { label: 'EVOLUTION', color: C.evolution, sub: 'Weapon Evolution' },
  skill: { label: 'BONUS', color: C.skill, sub: 'Combat Bonus' },
  passive: { label: 'PASSIVE', color: C.passive, sub: 'Fighter Passive' },
  set: { label: 'MATCHES', color: C.sets, sub: 'Core Damage' },
};

/** Resolve canonical title, category, plain-English description, and expandable details for any non-weapon source id. */
export const resolveDamageSourceCopy = (opts: {
  sourceId: string; name?: string; kind?: DamageSourceKind; icon?: IconName; subtitle?: string; description?: string;
}): ResolvedDamageSourceCopy => {
  const { sourceId, name, kind, icon, subtitle, description } = opts;
  const colon = sourceId.indexOf(':');
  const prefix = colon >= 0 ? sourceId.slice(0, colon) : sourceId;
  const rawId = colon >= 0 ? sourceId.slice(colon + 1) : '';

  if (prefix === 'evo') {
    const evo = getWeaponEvolution(rawId);
    const parentWeapon = evo ? getArmoryWeapon(evo.weaponId) : undefined;
    const lifecycle = evo ? resolveEvolutionLifecycle(evo) : 'permanent';
    const secs = evo ? Math.round(evo.durationMs / 1000) : 18;
    const universalNote = lifecycle === 'one_shot'
      ? 'One-Shot finisher — unleashes once and ends immediately on trigger.'
      : lifecycle === 'permanent'
        ? 'Permanent — stays active all fight and powers up again each time you re-trigger it.'
        : `Lasts ${secs}s.`;
    const details: DamageSourceDetailRow[] = [];
    if (parentWeapon) details.push(tip(C.evolution, `${parentWeapon.name} — pick 1 of 3 evolutions in your Weapon Belt or Gear before battle.`, 'Weapon', parentWeapon.icon as IconName, parentWeapon.id));
    if (evo?.conditionText) {
      const cdSec = Math.round((evo.cooldownMs ?? EVOLUTION_CHASSIS.defaultCooldownMs) / 1000);
      details.push(tip(TONE.upside, lifecycle === 'permanent' ? `${evo.conditionText} (hit it again after awakening to boost its Tier).` : `${evo.conditionText} (re-triggerable after a ${cdSec}s cooldown).`, 'How to trigger', 'lorc/archery-target'));
    }
    if (evo && evo.synergyTags.length > 0) details.push(tip(C.synergy, evo.synergyTags.map(t => SYNERGY_ATTR_META[t]?.label ?? t).join(' · '), 'Synergy tags', 'delapouite/sparkles'));
    const lifecycleSubtitle = lifecycle === 'permanent' ? 'Permanent Evolution' : lifecycle === 'one_shot' ? 'One-Shot Evolution' : `${secs}s Evolution`;
    return {
      title: evo?.name ?? name ?? rawId,
      icon: (evo?.icon as IconName | undefined) ?? icon ?? 'lorc/crystal-shine',
      categoryLabel: 'EVOLUTION',
      categoryColor: evo?.accent ?? C.evolution,
      subtitle: subtitle ?? (parentWeapon ? `${parentWeapon.name} · ${lifecycleSubtitle}` : 'Weapon Evolution'),
      what: evo ? `${evo.tagline} ${universalNote}` : (description ?? universalNote),
      details,
    };
  }

  if (prefix === 'synergy' || sourceId === 'bonus:synergy') {
    const attrMeta = rawId && rawId in SYNERGY_ATTR_META ? SYNERGY_ATTR_META[rawId as SynergyAttrId] : undefined;
    return {
      title: attrMeta ? `${attrMeta.label} Synergy` : (name ?? 'Weapon Synergies'),
      icon: attrMeta?.icon ?? icon ?? 'delapouite/sparkles',
      categoryLabel: 'SYNERGY',
      categoryColor: attrMeta?.color ?? C.synergy,
      subtitle: subtitle ?? 'Belt Synergy Bonus',
      what: attrMeta
        ? `${attrMeta.description} Weapons sharing ${attrMeta.label} boost each other's match damage all fight long.`
        : 'Extra match damage added by belt weapons teaming up through shared combo tags (Burn, Blast, Links, Holo, Echoes, Streaks, and more).',
      details: [tip(C.synergy, 'Pair weapons that share a Synergy tag so every trigger powers up the rest of your belt.', 'How to build it')],
    };
  }

  if (prefix === 'node') {
    return { title: name ?? rawId, icon: icon ?? 'lorc/spark-spirit', categoryLabel: 'SKILL', categoryColor: C.skill, subtitle: subtitle ?? 'Fighter Skill', what: description ?? 'Legacy fighter skill from a previous fight replay.', details: [] };
  }

  if (prefix === 'passive') {
    const pid = rawId as PassiveId;
    const passive = PASSIVES[pid];
    const owner = passive ? FIGHTERS.find(f => f.passives.includes(pid)) : undefined;
    const legacyName = rawId === 'grudge' ? 'Grudge' : rawId === 'thick_hide' ? 'Thick Hide' : undefined;
    const legacyWhat =
      rawId === 'grudge'
        ? 'Legacy Panda passive from a previous fight replay.'
        : rawId === 'thick_hide'
          ? 'Legacy Panda Overshield passive from a previous fight replay.'
          : undefined;
    return {
      title: passive?.name ?? legacyName ?? name ?? rawId,
      icon: (passive?.icon as IconName | undefined) ?? icon ?? 'lorc/spark-spirit',
      passiveId: rawId,
      categoryLabel: 'PASSIVE',
      categoryColor: C.passive,
      subtitle: subtitle ?? (owner ? `${owner.name} Passive` : 'Fighter Passive'),
      what: passive?.text ?? legacyWhat ?? description ?? 'Signature passive ability always active for this fighter.',
      details: owner ? [tip(C.passive, owner.blurb, owner.name, owner.icon)] : [],
    };
  }

  // Legacy replay Scaling Passive (exact line kept for scripts/pbt-mutation-check.ts Mutant 10)
  if (prefix === 'scaling_passive') {
    return { title: name ?? rawId, icon: icon ?? 'lorc/spark-spirit', categoryLabel: 'PASSIVE', categoryColor: C.passive, subtitle: subtitle ?? 'Fighter Passive', what: description ?? 'Legacy fighter passive from a previous fight replay.', details: [] };
  }

  if (prefix === 'upgrade') {
    const upgrade = UPGRADES.find(u => u.id === rawId);
    return {
      title: upgrade?.id === 'charm_belt' ? 'Weapon Belt' : (upgrade?.name ?? name ?? rawId),
      icon: (upgrade?.icon as IconName | undefined) ?? icon ?? 'lorc/gear-hammer',
      categoryLabel: 'UPGRADE',
      categoryColor: C.upgrade,
      subtitle: subtitle ?? 'Workshop Upgrade',
      what: upgrade ? `${upgrade.description(1)} per tier — a permanent upgrade that boosts every fight.` : (description ?? 'Permanent upgrade that boosts every fight.'),
      details: upgrade ? [
        tip(C.upgrade, upgrade.costs.map((_, i) => `Tier ${i + 1}: ${upgrade.description(i + 1)}`).join(' · '), 'Tiers', 'lorc/gear-hammer'),
        tip(TONE.upside, 'Boosts every fight automatically once unlocked in the Camp Workshop or bought during a run.', 'Always active'),
      ] : [],
    };
  }

  const staticKey = sourceId === 'set:holo' ? 'bonus:holo' : sourceId === 'bonus:card_power' ? 'set:card_bonus' : sourceId;
  const spec = STATIC_SOURCES[staticKey];
  if (spec) {
    const defaultTitle = sourceId === 'bonus:card_power' ? 'Card Power' : spec.title;
    return { ...spec, title: name ?? defaultTitle, icon: icon ?? spec.icon, subtitle: subtitle ?? spec.subtitle };
  }

  if (prefix === 'summit') {
    return { title: name ?? 'Starfall Summit', icon: icon ?? 'lorc/crystal-shine', categoryLabel: 'SUMMIT', categoryColor: '#7C3AED', subtitle: subtitle ?? 'Starfall Summit Bonus', what: description ?? 'Run-wide climb blessing earned while ascending Starfall Summit.', details: [] };
  }

  if (sourceId.startsWith('bonus:') && sourceId.endsWith('_weakness')) {
    return { title: name ?? 'Foe Weakness', icon: icon ?? 'lorc/sword-clash', categoryLabel: 'BONUS', categoryColor: C.parry, subtitle: subtitle ?? 'Foe Vulnerability', what: "Bonus vulnerability damage dealt when you exploit this foe's weakness.", details: [] };
  }

  const fb = (kind && FALLBACK_BY_KIND[kind]) || { label: 'BONUS', color: C.bonus, sub: 'Combat Mechanic' };
  return { title: name ?? (rawId || sourceId), icon: icon ?? 'lorc/spark-spirit', categoryLabel: fb.label, categoryColor: fb.color, subtitle: subtitle ?? fb.sub, what: description ?? 'Bonus damage contributed during combat alongside your matches and gear.', details: [] };
};

const DamageSourceExplainer: React.FC<DamageSourceExplainerProps> = ({
  sourceId, name, kind, icon, accentColor, badge, subtitle, description, body, result, scopeLabel = 'THIS FIGHT', defaultOpen = false, testID,
}) => {
  const textScale = useTextScale();
  const [open, setOpen] = useState(defaultOpen);
  const info = resolveDamageSourceCopy({ sourceId, name, kind, icon, subtitle, description });
  const hasMore = info.details.length > 0;
  const medallionBorder = accentColor ?? info.categoryColor;
  const medallionBg = isHex6(medallionBorder) ? `${medallionBorder}1F` : COLORS.paperBeige;
  const barColor = accentColor ?? '#eb6834';

  return (
    <CreamPanel borderColor={PAPER.kraftRim} style={st.cardOuter} contentStyle={st.card} testID={testID ?? `damage-source-explainer-${sourceId}`}>
      <TactilePressable
        disabled={!hasMore}
        onPress={() => setOpen(o => !o)}
        translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole={hasMore ? 'button' : undefined}
        accessibilityState={hasMore ? { expanded: open } : undefined}
        accessibilityLabel={hasMore ? `${info.title}: ${open ? 'hide' : 'show'} more` : info.title}
        testID={`damage-source-toggle-${sourceId}`}
      >
        <View style={st.head}>
          <View style={[st.medallion, { backgroundColor: medallionBg, borderColor: medallionBorder }]}>
            {info.passiveId ? <PassiveArtIcon passiveId={info.passiveId} fallbackIcon={info.icon} size={30} color={info.categoryColor} /> : <Icon name={info.icon} size={28} color={info.categoryColor} />}
          </View>
          <View style={st.titleBlock}>
            <View style={st.nameRow}>
              <Text style={[st.name, { fontSize: scaleText(16, textScale) }]} numberOfLines={1}>{info.title}</Text>
              {badge && <Text style={[st.badge, { fontSize: scaleText(11, textScale) }]}>{badge}</Text>}
            </View>
            <View style={st.tags}>
              <View style={[st.kind, { backgroundColor: info.categoryColor }]}><Text style={[st.kindText, { fontSize: scaleText(11, textScale) }]}>{info.categoryLabel}</Text></View>
              {!!info.subtitle && <Text style={[st.subtitle, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{info.subtitle}</Text>}
            </View>
          </View>
          {hasMore && <View style={st.caretPill}><RotatingCaret open={open} size={11} color={INK} /></View>}
        </View>

        {body ? <View style={st.body}>{body}</View> : <EvoRichText text={info.what} style={[st.what, { fontSize: scaleText(14.5, textScale), lineHeight: Math.round(scaleText(14.5, textScale) * 1.42) }]} testID={`damage-source-what-${sourceId}`} />}

        {result && (
          <View style={st.result} testID={`damage-source-result-${sourceId}`}>
            <Text style={[st.resultLabel, { fontSize: scaleText(11, textScale) }]}>{scopeLabel}</Text>
            <Text style={[st.resultText, { fontSize: scaleText(13.5, textScale) }]}>{result.text}</Text>
            {result.share !== undefined && result.share > 0 && (
              <View style={st.track}>
                <View style={[st.bar, { width: `${Math.max(3, Math.min(100, result.share * 100))}%`, backgroundColor: barColor }]} />
              </View>
            )}
          </View>
        )}
      </TactilePressable>

      <AnimatedDisclosure visible={open && hasMore} travelY={6}>
        <View style={st.more} testID={`damage-source-more-${sourceId}`}>
          {info.details.map((row, idx) => (
            <View key={`${row.title}-${idx}`} style={st.row}>
              <View style={[st.mark, { borderColor: row.color }]}>
                {row.weaponId ? <WeaponArtIcon weaponId={row.weaponId} fallbackIcon={row.icon} size={18} /> : <Icon name={row.icon} size={16} color={row.color} />}
              </View>
              <Text style={[st.rowText, { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.44) }]}><Text style={st.rowTitle}>{row.title}: </Text>{row.text}</Text>
            </View>
          ))}
        </View>
      </AnimatedDisclosure>
    </CreamPanel>
  );
};

const st = StyleSheet.create({
  cardOuter: { width: '100%', maxWidth: '100%' },
  card: { padding: 12, gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  medallion: { width: 44, height: 44, borderRadius: 11, borderWidth: 2, borderBottomWidth: 3, alignItems: 'center', justifyContent: 'center', flexShrink: 0, ...PAPER_SHADOW.sm },
  titleBlock: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK },
  badge: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: PAPER.goldEdge, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden', flexShrink: 0 },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  kind: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, flexShrink: 0 },
  kindText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: COLORS.canvasWhite },
  subtitle: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  caretPill: { width: 24, height: 24, borderRadius: 7, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#D4C3A8', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  caret: { fontSize: 11, fontWeight: '900', color: INK, opacity: 0.72 },
  body: { marginTop: 10 },
  what: { fontFamily: BODY_FONT, fontSize: 14.5, lineHeight: 20.5, color: INK, marginTop: 8, flexShrink: 1 },
  result: { marginTop: 8, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.2, borderStyle: 'dashed', borderColor: PAPER.kraftDark, padding: 9, gap: 3 },
  resultLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: PAPER.inkSoft },
  resultText: { fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '700', color: INK, flexShrink: 1 },
  track: { height: 7, borderRadius: 999, backgroundColor: PAPER.creamMuted, borderWidth: 0.75, borderColor: '#D6C5AA', overflow: 'hidden', marginTop: 3 },
  bar: { height: 7, borderRadius: 999, backgroundColor: '#eb6834' },
  more: { gap: 10, borderTopWidth: 1.2, borderStyle: 'dashed', borderTopColor: PAPER.kraftDark, paddingTop: 10 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, minWidth: 0 },
  mark: { width: 28, height: 28, borderRadius: 8, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.stickerWhite, flexShrink: 0, ...PAPER_SHADOW.sm },
  rowText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 13.5, lineHeight: 19.5, color: INK },
  rowTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900' },
});

export default DamageSourceExplainer;
