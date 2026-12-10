/**
 * One non-weapon damage source, explained.
 *
 * Shared card matching `WeaponExplainer.tsx`'s exact visual craft for every
 * non-weapon entry in `BattleDamageStory` (Adventure `LevelResults` and
 * Starfall Summit `SpireRewardScreen` / `SpireEndScreen`) and `FightReplay`:
 * Per-Weapon Timed Evolutions, Synergy Hooks, Holo Cards, Set-Parry Counters,
 * Shading Surge, Rainbow Strike, Purity Chain, Trap Defusal, Skill Tree Nodes,
 * Fighter Passives, Workshop Upgrades, Matched Sets, and Board FX.
 *
 * GUARDRAIL: Weapons MUST NEVER use this component — every weapon description
 * UI goes exclusively through `WeaponExplainer.tsx`.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { PaperSurface } from '@/components/papercraft';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import { FIGHTERS } from '../data/fighters';
import { PARRY_RULES } from '../data/parry';
import { PASSIVES } from '../data/passives';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { SYNERGY_ATTR_META } from '../data/synergy';
import { UPGRADES } from '../data/upgrades';
import type { DamageSourceKind } from '../engine/damageStory';
import { EVOLUTION_CHASSIS, getScalingPassive, getSkillNode } from '../engine/sources';
import type { PassiveId, SynergyAttrId } from '../types';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import { INK, TONE } from './ui';
import { EvoRichText } from './EvoRichText';

export interface DamageSourceDetailRow {
  icon: IconName;
  title: string;
  color: string;
  text: string;
}

export interface ResolvedDamageSourceCopy {
  title: string;
  icon: IconName;
  categoryLabel: string;
  categoryColor: string;
  subtitle: string;
  what: string;
  details: DamageSourceDetailRow[];
}

export interface DamageSourceExplainerProps {
  /** Canonical non-weapon source id (`evo:<id>`, `node:<id>`, `passive:<id>`, `upgrade:<id>`, `bonus:*`, `synergy:*`, `set:*`, `fx:*`) */
  sourceId: string;
  /** Display name fallback (or override when canonical data is absent) */
  name?: string;
  /** Optional kind hint used for unknown/custom fallback ids */
  kind?: DamageSourceKind;
  /** Icon fallback */
  icon?: IconName;
  /** Accent color from chart/series (tints the 44x44 icon medallion and share bar) */
  accentColor?: string;
  /** Optional gold badge pill on the right of the title (e.g. "MVP", "32% DMG") */
  badge?: string;
  /** Optional subtitle override */
  subtitle?: string;
  /** Optional fallback plain-English description */
  description?: string;
  /** After a fight/climb: what it did, in words, and its share of the damage (0..1) for the bar */
  result?: { text: string; share?: number };
  /** Uppercase label above the result strip ("THIS FIGHT" or "THIS CLIMB") */
  scopeLabel?: string;
  /** Start with the collapsible "more" drawer open */
  defaultOpen?: boolean;
  testID?: string;
}

const CATEGORY_COLORS = {
  evolution: '#7C3AED',
  synergy: '#0F766E',
  holo: '#7C3AED',
  parry: '#B91C1C',
  surge: '#BE185D',
  dimension: '#4338CA',
  skill: '#1D4ED8',
  passive: '#0F766E',
  upgrade: '#0369A1',
  sets: INK,
  cardBonus: '#C2410C',
  bonus: '#475569',
} as const;

const isHex6 = (c?: string): c is string => Boolean(c && /^#[0-9a-fA-F]{6}$/.test(c));

/** Resolve canonical title, category, plain-English description, and expandable details for any non-weapon source id. */
export const resolveDamageSourceCopy = (opts: {
  sourceId: string;
  name?: string;
  kind?: DamageSourceKind;
  icon?: IconName;
  subtitle?: string;
  description?: string;
}): ResolvedDamageSourceCopy => {
  const { sourceId, name, kind, icon, subtitle, description } = opts;
  const colon = sourceId.indexOf(':');
  const prefix = colon >= 0 ? sourceId.slice(0, colon) : sourceId;
  const rawId = colon >= 0 ? sourceId.slice(colon + 1) : '';

  // 1. Per-Weapon Evolution (`evo:<weaponId>:<slug>`)
  if (prefix === 'evo') {
    const evo = getWeaponEvolution(rawId);
    const parentWeapon = evo ? getArmoryWeapon(evo.weaponId) : undefined;
    const lifecycle = evo ? resolveEvolutionLifecycle(evo) : 'permanent';
    const secs = evo ? Math.round(evo.durationMs / 1000) : 18;
    const universalNote =
      lifecycle === 'one_shot'
        ? 'One-Shot finisher — unleashes once and ends immediately on trigger.'
        : lifecycle === 'permanent'
          ? 'Permanent — stays active all fight and powers up again each time you re-trigger it.'
          : `Lasts ${secs}s.`;
    const details: DamageSourceDetailRow[] = [];
    if (parentWeapon) {
      details.push({
        icon: parentWeapon.icon as IconName,
        title: 'Weapon',
        color: CATEGORY_COLORS.evolution,
        text: `${parentWeapon.name} — pick 1 of 3 evolutions in your Weapon Belt or Gear before battle.`,
      });
    }
    if (evo?.conditionText) {
      const cdSec = Math.round((evo.cooldownMs ?? EVOLUTION_CHASSIS.defaultCooldownMs) / 1000);
      details.push({
        icon: 'lorc/archery-target',
        title: 'How to trigger',
        color: TONE.upside,
        text:
          lifecycle === 'permanent'
            ? `${evo.conditionText} (hit it again after awakening to boost its Tier).`
            : `${evo.conditionText} (re-triggerable after a ${cdSec}s cooldown).`,
      });
    }
    if (evo && evo.synergyTags.length > 0) {
      const tagLabels = evo.synergyTags.map(t => SYNERGY_ATTR_META[t]?.label ?? t).join(' · ');
      details.push({
        icon: 'delapouite/sparkles',
        title: 'Synergy tags',
        color: CATEGORY_COLORS.synergy,
        text: tagLabels,
      });
    }
    const lifecycleSubtitle =
      lifecycle === 'permanent'
        ? 'Permanent Evolution'
        : lifecycle === 'one_shot'
          ? 'One-Shot Evolution'
          : `${secs}s Evolution`;
    return {
      title: evo?.name ?? name ?? rawId,
      icon: (evo?.icon as IconName | undefined) ?? icon ?? 'lorc/crystal-shine',
      categoryLabel: 'EVOLUTION',
      categoryColor: evo?.accent ?? CATEGORY_COLORS.evolution,
      subtitle: subtitle ?? (parentWeapon ? `${parentWeapon.name} · ${lifecycleSubtitle}` : 'Weapon Evolution'),
      what: evo ? `${evo.tagline} ${universalNote}` : (description ?? universalNote),
      details,
    };
  }

  // 2. Synergy Graph Hooks (`synergy:<attr>` or `bonus:synergy`)
  if (prefix === 'synergy' || sourceId === 'bonus:synergy') {
    const attrMeta = rawId && rawId in SYNERGY_ATTR_META ? SYNERGY_ATTR_META[rawId as SynergyAttrId] : undefined;
    return {
      title: attrMeta ? `${attrMeta.label} Synergy` : (name ?? 'Synergy Hooks'),
      icon: attrMeta?.icon ?? icon ?? 'delapouite/sparkles',
      categoryLabel: 'SYNERGY',
      categoryColor: attrMeta?.color ?? CATEGORY_COLORS.synergy,
      subtitle: subtitle ?? 'Synergy Graph Scaling',
      what: attrMeta
        ? `${attrMeta.description} Weapons sharing ${attrMeta.label} feed each other's base damage all fight long.`
        : 'Base damage added by your belt weapons feeding off live Synergy Graph counters (Burn, Blast, Links, Holo, Echoes, Streaks, and more).',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to build it',
          color: CATEGORY_COLORS.synergy,
          text: 'Pair Producer weapons (▲) with Consumer weapons (◆) that share a Synergy tag so every action scales your whole belt.',
        },
      ],
    };
  }

  // 3. Holo Cards (`bonus:holo` / `set:holo`)
  if (sourceId === 'bonus:holo' || sourceId === 'set:holo') {
    const holoPct = Math.round(BASE_RULES.holoCardMult * 100);
    return {
      title: name ?? 'Holo Shine',
      icon: icon ?? 'delapouite/sparkles',
      categoryLabel: 'HOLO',
      categoryColor: CATEGORY_COLORS.holo,
      subtitle: subtitle ?? 'Holo Card Bonus',
      what: `Each Holo card matched adds +${BASE_RULES.holoCardBonus} base damage and +${holoPct}% additive match multiplier (×1.2 / ×1.4 / ×1.6 for 1 / 2 / 3 Holo cards).`,
      details: [
        {
          icon: 'delapouite/sparkles',
          title: 'How to spawn more',
          color: CATEGORY_COLORS.holo,
          text: 'Weapons like Field Stone, Catalyst Prism, Ice Block, and several Weapon Evolutions convert board cards into Holo.',
        },
      ],
    };
  }

  // 4. Skill Tree Node (`node:<id>`)
  if (prefix === 'node') {
    const node = getSkillNode(rawId);
    const details: DamageSourceDetailRow[] = [];
    if (node) {
      details.push({
        icon: 'lorc/tree-branch',
        title: 'Skill tree',
        color: CATEGORY_COLORS.skill,
        text: `${node.fighter} skill node (${node.cost}★). Always active once learned.`,
      });
      if (node.roots.length > 0) {
        const rootNames = node.roots
          .map(pid => PASSIVES[pid]?.name)
          .filter(Boolean)
          .join(' & ');
        if (rootNames) {
          details.push({
            icon: 'lorc/spark-spirit',
            title: 'Grows from',
            color: CATEGORY_COLORS.passive,
            text: `Branches directly off ${rootNames}.`,
          });
        }
      }
      if (node.requires?.starsEarned) {
        details.push({
          icon: 'lorc/flat-star',
          title: 'Big Upgrade',
          color: '#B45309',
          text: `Special upgrade unlocked once you earn ${node.requires.starsEarned} campaign stars.`,
        });
      }
    }
    return {
      title: node?.name ?? name ?? rawId,
      icon: (node?.icon as IconName | undefined) ?? icon ?? 'lorc/spark-spirit',
      categoryLabel: 'SKILL NODE',
      categoryColor: CATEGORY_COLORS.skill,
      subtitle: subtitle ?? (node ? `${node.fighter} · Skill Tree` : 'Skill Tree'),
      what: node?.text ?? description ?? 'A passive skill node unlocked on your fighter skill tree.',
      details,
    };
  }

  // 5. Fighter Passive (`passive:<id>`)
  if (prefix === 'passive') {
    const pid = rawId as PassiveId;
    const passive = PASSIVES[pid];
    const owner = FIGHTERS.find(f => f.passives.includes(pid));
    const details: DamageSourceDetailRow[] = [];
    if (owner) {
      details.push({
        icon: owner.icon,
        title: owner.name,
        color: CATEGORY_COLORS.passive,
        text: owner.blurb,
      });
    }
    details.push({
      icon: 'lorc/tree-branch',
      title: 'How to grow it',
      color: CATEGORY_COLORS.skill,
      text: "Always on from the first second of every battle. Strengthen it through nodes on this fighter's Skill Tree.",
    });
    return {
      title: passive?.name ?? name ?? rawId,
      icon: (passive?.icon as IconName | undefined) ?? icon ?? 'lorc/spark-spirit',
      categoryLabel: 'PASSIVE',
      categoryColor: CATEGORY_COLORS.passive,
      subtitle: subtitle ?? (owner ? `${owner.name} Passive` : 'Fighter Passive'),
      what: passive?.text ?? description ?? 'Signature passive ability always active for this fighter.',
      details,
    };
  }

  // 5b. Late-Game Exclusive Scaling Passive (`scaling_passive:<id>`)
  if (prefix === 'scaling_passive') {
    const sp = getScalingPassive(rawId);
    const owner = sp ? FIGHTERS.find(f => f.name === sp.fighter) : undefined;
    const details: DamageSourceDetailRow[] = [];
    if (owner) {
      details.push({
        icon: owner.icon,
        title: owner.name,
        color: sp?.accent ?? CATEGORY_COLORS.passive,
        text: owner.blurb,
      });
    }
    if (sp && sp.synergyTags.length > 0) {
      const tagLabels = sp.synergyTags.map(t => SYNERGY_ATTR_META[t]?.label ?? t).join(' · ');
      details.push({
        icon: 'delapouite/sparkles',
        title: 'Synergy tags',
        color: CATEGORY_COLORS.synergy,
        text: tagLabels,
      });
    }
    details.push({
      icon: 'lorc/tree-branch',
      title: 'How to equip',
      color: CATEGORY_COLORS.skill,
      text: 'Exclusive late-game fighter passive unlocked off the sealed capstone on this fighter’s Skill Tree (or drafted after Act 2 in Starfall Summit).',
    });
    return {
      title: sp?.name ?? name ?? rawId,
      icon: (sp?.icon as IconName | undefined) ?? icon ?? 'lorc/spark-spirit',
      categoryLabel: 'PASSIVE',
      categoryColor: sp?.accent ?? CATEGORY_COLORS.passive,
      subtitle: subtitle ?? (sp ? `${sp.fighter} · Exclusive Passive` : 'Exclusive Passive'),
      what: sp?.tagline ?? description ?? 'Exclusive late-game passive that scales throughout the battle.',
      details,
    };
  }

  // 5c. Starfall Summit Climb Blessings (`summit:resonance`, `summit:slot_mastery`, etc.)
  if (prefix === 'summit') {
    if (rawId === 'resonance') {
      return {
        title: name ?? 'Summit Resonance',
        icon: icon ?? 'lorc/crystal-shine',
        categoryLabel: 'SUMMIT',
        categoryColor: '#7C3AED',
        subtitle: subtitle ?? 'Starfall Summit Blessing',
        what: 'Starfall Summit Resonance ramps up over your first 6 matches each floor, multiplying every match hit once your climb engine is warm.',
        details: [
          {
            icon: 'delapouite/sparkles',
            title: 'How to build it',
            color: '#7C3AED',
            text: 'Stack Resonance across Starfall Summit floors to scale late-climb battles alongside your weapons and evolutions.',
          },
        ],
      };
    }
    if (rawId === 'slot_mastery') {
      return {
        title: name ?? 'Summit Slot Mastery',
        icon: icon ?? 'lorc/anvil-impact',
        categoryLabel: 'SUMMIT',
        categoryColor: '#B45309',
        subtitle: subtitle ?? 'Starfall Summit Mastery',
        what: 'Permanent Board-Slot Power forged through Starfall Summit Slot Mastery, empowering matched board sockets across refills.',
        details: [
          {
            icon: 'lorc/anvil-impact',
            title: 'Why it lasts',
            color: '#B45309',
            text: 'Board-Slot Power stays anchored to board sockets even after new cards deal in, feeding every match multiplier.',
          },
        ],
      };
    }
    return {
      title: name ?? 'Starfall Summit',
      icon: icon ?? 'lorc/crystal-shine',
      categoryLabel: 'SUMMIT',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Starfall Summit Bonus',
      what: description ?? 'Run-wide climb blessing earned while ascending Starfall Summit.',
      details: [],
    };
  }

  // 6. Workshop / Run Upgrade (`upgrade:<id>`)
  if (prefix === 'upgrade') {
    const upgrade = UPGRADES.find(u => u.id === rawId);
    const details: DamageSourceDetailRow[] = [];
    if (upgrade) {
      details.push(
        {
          icon: 'lorc/gear-hammer',
          title: 'Tiers',
          color: CATEGORY_COLORS.upgrade,
          text: upgrade.costs.map((_, i) => `Tier ${i + 1}: ${upgrade.description(i + 1)}`).join(' · '),
        },
        {
          icon: 'lorc/light-bulb',
          title: 'Always active',
          color: TONE.upside,
          text: 'Boosts every fight automatically once unlocked in the Camp Workshop or bought during a run.',
        }
      );
    }
    return {
      title: upgrade?.id === 'charm_belt' ? 'Weapon Belt' : (upgrade?.name ?? name ?? rawId),
      icon: (upgrade?.icon as IconName | undefined) ?? icon ?? 'lorc/gear-hammer',
      categoryLabel: 'UPGRADE',
      categoryColor: CATEGORY_COLORS.upgrade,
      subtitle: subtitle ?? 'Workshop Upgrade',
      what: upgrade
        ? `${upgrade.description(1)} per tier — a permanent upgrade that boosts every fight.`
        : (description ?? 'Permanent upgrade that boosts every fight.'),
      details,
    };
  }

  // 8. Combat Mechanics & Special Sources
  if (sourceId === 'bonus:parry') {
    const perfectWin = (PARRY_RULES.perfectWindowMs / 1000).toFixed(1).replace(/\.0$/, '');
    const perfectStagger = Math.round(PARRY_RULES.perfectStaggerMs / 1000);
    return {
      title: name ?? 'Parry Counter',
      icon: icon ?? 'lorc/sword-clash',
      categoryLabel: 'PARRY',
      categoryColor: CATEGORY_COLORS.parry,
      subtitle: subtitle ?? 'Combat Mechanic',
      what: `Matching the foe's telegraphed Counter Match interrupts their attack, adds +${PARRY_RULES.counterParryFlat} base & ×${PARRY_RULES.counterParryMult} (or +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult} in the golden Perfect Parry window), and Staggers the foe (+${PARRY_RULES.staggerFlatBonus} & ×${PARRY_RULES.staggerDamageMult}).`,
      details: [
        {
          icon: 'lorc/stopwatch',
          title: 'Perfect Parry',
          color: '#B45309',
          text: `Land the Counter Match inside the final ${perfectWin}s golden window for +${PARRY_RULES.perfectParryFlat} base, ×${PARRY_RULES.perfectParryMult}, +${PARRY_RULES.perfectParryCoins}¢, and an ${perfectStagger}s Stagger.`,
        },
        {
          icon: 'lorc/sword-clash',
          title: 'Stagger window',
          color: CATEGORY_COLORS.parry,
          text: `While Staggered, follow-up matches gain +${PARRY_RULES.staggerFlatBonus} base & ×${PARRY_RULES.staggerDamageMult} and stack cleanly with Rainbow, Evolutions, Holo, and Shading Surge.`,
        },
      ],
    };
  }

  if (sourceId === 'bonus:dimension') {
    return {
      title: name ?? 'Dimension Bonus',
      icon: icon ?? 'lorc/cubes',
      categoryLabel: 'DIMENSIONS',
      categoryColor: CATEGORY_COLORS.dimension,
      subtitle: subtitle ?? '×10 Per Active Feature',
      what: 'Every active card feature multiplies ALL your damage by ×10 — 1D = ×1, 2D = ×10, 3D = ×100, 4D = ×1,000, and 5D = ×10,000.',
      details: [
        {
          icon: 'delapouite/upgrade',
          title: 'Escalation',
          color: CATEGORY_COLORS.dimension,
          text: 'Enemies begin with fewer active features and unlock more over time, after enough moves, or early when you clear a Fast-Track goal.',
        },
        {
          icon: 'lorc/spectacle-lenses',
          title: 'Clarity, Surge & Storm',
          color: CATEGORY_COLORS.surge,
          text: 'Clarity Lens simplifies a feature (÷10 damage for easier matching), while Trait Surge and Voltaic Storm add an extra feature for an instant ×10 jump.',
        },
      ],
    };
  }

  if (sourceId === 'bonus:surge') {
    const calmSec = Math.round(SURGE_RULES.calmMs / 1000);
    const surgeSec = Math.round(SURGE_RULES.surgeMs / 1000);
    const warnSec = Math.round(SURGE_RULES.warnMs / 1000);
    return {
      title: name ?? 'Trait Surge',
      icon: icon ?? 'lorc/power-lightning',
      categoryLabel: 'SURGE',
      categoryColor: CATEGORY_COLORS.surge,
      subtitle: subtitle ?? 'Combat Mechanic',
      what: `Every ${calmSec} seconds, Trait Surge temporarily unlocks an extra card feature (such as Shading, Number, Shape, or Color) for ${surgeSec} seconds — adding +1 Dimension for a pure ×10 damage boost on every match.`,
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to play it',
          color: CATEGORY_COLORS.surge,
          text: `Watch for the ${warnSec}-second heads-up warning. Stack a Rainbow Match, Holo card, Parry, or active Weapon Evolution inside Trait Surge to multiply that ×10 burst even further.`,
        },
      ],
    };
  }

  if (sourceId === 'bonus:rainbow') {
    return {
      title: name ?? 'Rainbow Match',
      icon: icon ?? 'lorc/rainbow-star',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Combat Mechanic',
      what: 'Matches where all 3 cards have different colors trigger Rainbow bonuses, Prism synergy, and multipliers.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to spot it',
          color: '#7C3AED',
          text: 'Pick three cards with three different colors. Pairs strongly with Rainbow Charm, Catalyst Prism, and Clarity Lens.',
        },
      ],
    };
  }

  if (sourceId === 'bonus:all_unique') {
    return {
      title: name ?? 'All Unique Match',
      icon: icon ?? 'lorc/rainbow-star',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Combat Mechanic',
      what: 'Matches where every active feature differs across all 3 cards score peak Prism synergy, Purity escalation, and bonus multipliers.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to spot it',
          color: '#7C3AED',
          text: 'Pick three cards that share zero features — different shapes, colors, and numbers (plus different shadings when active).',
        },
      ],
    };
  }

  if (sourceId === 'bonus:marks') {
    return {
      title: name ?? 'Mark Amplification',
      icon: icon ?? 'lorc/archery-target',
      categoryLabel: 'BONUS',
      categoryColor: '#DC2626',
      subtitle: subtitle ?? 'Fight-Long Mark Scaling',
      what: 'Permanent fight-long multiplier applied whenever a match includes any Marked card (Magnet, Wanted, Piñata, Chest, Hot Potato, or lifted Curse).',
      details: [
        {
          icon: 'lorc/archery-target',
          title: 'How to trigger it',
          color: '#DC2626',
          text: 'Include at least one Marked card in your 3-card match to cash in your full Mark Amplification multiplier.',
        },
      ],
    };
  }

  if (sourceId === 'bonus:purity') {
    return {
      title: name ?? 'Purity Chain',
      icon: icon ?? 'lorc/crystal-shine',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.passive,
      subtitle: subtitle ?? 'Combat Mechanic',
      what: 'Escalating across diversity tiers (1 different trait → 2 different → All Unique) builds a Purity streak that folds escalating flat base damage into your match before multipliers.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to chain it',
          color: CATEGORY_COLORS.passive,
          text: 'Step up your match diversity in consecutive moves so the escalating base damage gets multiplied by Rainbow, Holo, Evolutions, Parry, and Shading Surge.',
        },
      ],
    };
  }

  if (sourceId === 'bonus:traps') {
    return {
      title: name ?? 'Trap Defusal',
      icon: icon ?? 'lorc/checked-shield',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.passive,
      subtitle: subtitle ?? 'Combat Mechanic',
      what: 'Defusing Time Bombs or Snares folds bonus damage straight into BASE before multipliers — Time Bombs hurl at the foe (up to +24 Clutch base under 5s) and feed Hazards synergy.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How to play it',
          color: CATEGORY_COLORS.passive,
          text: 'Clear Time Bombs safely, or dare a Hot (<8s) or Clutch (<5s) defusal to convert enemy hazards into huge multiplied base damage and Hazards stacks.',
        },
      ],
    };
  }

  if (sourceId === 'set:cards') {
    const perCard = BASE_RULES.cardBasePoints;
    return {
      title: name ?? 'Matched Cards',
      icon: icon ?? 'lorc/crossed-swords',
      categoryLabel: 'MATCHES',
      categoryColor: CATEGORY_COLORS.sets,
      subtitle: subtitle ?? 'Core Damage',
      what: `Base damage from every valid 3-card match you made (${perCard} per card = ${perCard * 3} per match), summed with card bonuses, Synergy hooks, and flat bonuses before multipliers apply.`,
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'How match math works',
          color: CATEGORY_COLORS.sets,
          text: `Every matched card starts at ${perCard} base damage (${perCard * 3} per match). Power cards, Holo cards, Synergy hooks, and active Evolutions stack into this base before match multipliers fire.`,
        },
      ],
    };
  }

  if (sourceId === 'set:card_bonus' || sourceId === 'bonus:card_power') {
    return {
      title: name ?? (sourceId === 'bonus:card_power' ? 'Card Power' : 'Power & Holo Cards'),
      icon: icon ?? 'lorc/flat-star',
      categoryLabel: 'CARDS',
      categoryColor: CATEGORY_COLORS.cardBonus,
      subtitle: subtitle ?? 'Board Card Bonus',
      what: `Extra base damage stored on Power cards (+${BASE_RULES.powerCardBonus}), Holo cards (+${BASE_RULES.holoCardBonus} & ×1.2), War Drum boosts, and bonus cards — added into your match before multipliers.`,
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Why it hits hard',
          color: CATEGORY_COLORS.cardBonus,
          text: 'Bonus damage printed on a card counts as base match damage, so Holo, Active Evolutions, Rainbow, Parry, and Shading Surge multipliers amplify it directly.',
        },
      ],
    };
  }

  // 9. Board FX & Follow-up Effects (`fx:*`)
  if (sourceId === 'fx:burn') {
    return {
      title: name ?? 'Burn Damage',
      icon: icon ?? 'lorc/candle-flame',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.cardBonus,
      subtitle: subtitle ?? 'Board Effect',
      what: 'Burning cards scorch the foe immediately as they burst and chain during match resolution, dealing burn damage boosted by that match’s multipliers and feeding Burn synergy.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Tip',
          color: CATEGORY_COLORS.cardBonus,
          text: 'Every fire wave resolves immediately as part of the match that lit it — stack match multipliers like Holo, Rainbow, or Parry to amplify the entire chain burn.',
        },
      ],
    };
  }

  if (sourceId === 'fx:blast') {
    return {
      title: name ?? 'Explosions',
      icon: icon ?? 'lorc/bright-explosion',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.parry,
      subtitle: subtitle ?? 'Board Effect',
      what: "Explosions shatter neighboring cards around your match, folding every destroyed card's base damage into your hit and feeding Blast synergy.",
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Tip',
          color: CATEGORY_COLORS.parry,
          text: 'Matches near the center of the board touch more neighboring cards and produce bigger blasts.',
        },
      ],
    };
  }

  if (sourceId === 'fx:laser') {
    return {
      title: name ?? 'Laser Beams',
      icon: icon ?? 'lorc/lightning-arc',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.skill,
      subtitle: subtitle ?? 'Board Effect',
      what: 'Laser beams sweep across an entire row or column, clearing every card in their path for bonus damage.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Tip',
          color: CATEGORY_COLORS.skill,
          text: 'Growing the board adds more cards to every row and column laser sweep.',
        },
      ],
    };
  }

  if (sourceId === 'fx:ricochet') {
    return {
      title: name ?? 'Ricochets',
      icon: icon ?? 'lorc/bouncing-sword',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Board Effect',
      what: 'Ricochet shards bounce randomly across the board, shattering extra cards and chaining bonus hits into the foe.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Tip',
          color: '#7C3AED',
          text: 'Each bounce can trigger another bounce and feed extra damage and Blast synergy directly into your combos.',
        },
      ],
    };
  }

  if (sourceId === 'fx:link') {
    return {
      title: name ?? 'Linked Cards',
      icon: icon ?? 'lorc/lightning-branches',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.passive,
      subtitle: subtitle ?? 'Board Effect',
      what: 'Linked cards are tethered in pairs — matching or destroying one pulls its partner down with it for bonus damage and Links synergy.',
      details: [
        {
          icon: 'lorc/light-bulb',
          title: 'Tip',
          color: CATEGORY_COLORS.passive,
          text: 'Look for matching link rings on cards; clearing one side triggers its tethered partner for free.',
        },
      ],
    };
  }

  if (sourceId === 'fx:board_wipe') {
    return {
      title: name ?? 'Board Wipe',
      icon: icon ?? 'lorc/bright-explosion',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.parry,
      subtitle: subtitle ?? 'Board Effect',
      what: 'Sweeping every card on the board deals massive bonus damage and feeds Board Wipe synergy hooks across your belt.',
      details: [],
    };
  }

  if (sourceId === 'fx:triggered') {
    return {
      title: name ?? 'Triggered Effects',
      icon: icon ?? 'lorc/bright-explosion',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.bonus,
      subtitle: subtitle ?? 'Combat Effect',
      what: 'Follow-up damage triggered immediately after your matches by active combat rules, board effects, and item procs.',
      details: [],
    };
  }

  // 9. Named generic combat bonuses & clean fallback
  if (sourceId === 'bonus:board_power') {
    return {
      title: name ?? 'Board-Slot Power',
      icon: icon ?? 'lorc/anvil-impact',
      categoryLabel: 'SLOT POWER',
      categoryColor: '#B45309',
      subtitle: subtitle ?? 'Permanent Board Slot Bonus',
      what: 'Permanent base damage forged directly onto specific board positions. Unlike temporary Card Power, Board-Slot Power persists across card refills all fight long and gets multiplied by every match multiplier.',
      details: [
        {
          icon: 'lorc/anvil-impact',
          title: 'How to grow it',
          color: '#B45309',
          text: 'Make matches across glowing forged slots repeatedly to cash in their permanent bonus every time new cards deal into them.',
        },
      ],
    };
  }

  if (sourceId === 'bonus:battle_scaling') {
    return {
      title: name ?? 'Battle Scaling',
      icon: icon ?? 'lorc/anvil-impact',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.cardBonus,
      subtitle: subtitle ?? 'Fight-Long Scaling',
      what: 'Permanent flat base damage forged into your matches for the remainder of this battle. Stacks into BASE before multipliers apply.',
      details: [],
    };
  }

  if (sourceId === 'bonus:time_surge') {
    return {
      title: name ?? 'Time Surge',
      icon: icon ?? 'lorc/stopwatch',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.skill,
      subtitle: subtitle ?? 'Untimed Conversion',
      what: 'On untimed levels, bonus time effects convert cleanly into flat base damage on your next match so Time weapons stay strong everywhere.',
      details: [],
    };
  }

  if (sourceId === 'bonus:clock_slow') {
    return {
      title: name ?? 'Clock Slow',
      icon: icon ?? 'lorc/stopwatch',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.skill,
      subtitle: subtitle ?? 'Untimed Conversion',
      what: 'On untimed levels, clock-slow modifiers convert into bonus base damage (+10% per 10% slow) folded into your match before multipliers.',
      details: [],
    };
  }

  if (sourceId === 'bonus:number_lock') {
    return {
      title: name ?? 'Number Lock',
      icon: icon ?? 'lorc/crystal-shine',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.synergy,
      subtitle: subtitle ?? 'Fight-Long Scaling',
      what: 'Permanent bonus base damage applied whenever all three matched cards share the same number.',
      details: [],
    };
  }

  if (sourceId === 'bonus:flat') {
    return {
      title: name ?? 'Match Bonuses',
      icon: icon ?? 'lorc/spark-spirit',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.bonus,
      subtitle: subtitle ?? 'Combat Bonus',
      what: 'Flat bonus damage added directly into your matches before match multipliers apply.',
      details: [],
    };
  }

  if (sourceId === 'bonus:mult') {
    return {
      title: name ?? 'Match Multipliers',
      icon: icon ?? 'lorc/power-lightning',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Combat Multiplier',
      what: 'Combined multiplier bonuses (Holo, Active Evolutions, Rainbow, Parry, Shading Surge) that amplify your matched cards and flat match damage together.',
      details: [],
    };
  }

  if (sourceId === 'bonus:next_set_boost') {
    return {
      title: name ?? 'Next-Match Boost',
      icon: icon ?? 'lorc/power-lightning',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Saved Multiplier',
      what: 'A stored next-match multiplier charged up by an earlier skill, weapon, or Evolution trigger and cashed in on your next match.',
      details: [],
    };
  }

  if (sourceId === 'bonus:pinata') {
    return {
      title: name ?? 'Piñata',
      icon: icon ?? 'delapouite/pinata',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.cardBonus,
      subtitle: subtitle ?? 'Marked Bounty Card',
      what: 'Cracking a Sticky Piñata card cashes out its stored bounty damage — folded straight into your match before multipliers or bursting on shatter.',
      details: [],
    };
  }

  if (sourceId === 'bonus:slow_start') {
    return {
      title: name ?? 'Slow Start',
      icon: icon ?? 'lorc/stopwatch',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.passive,
      subtitle: subtitle ?? 'Early-Fight Tradeoff',
      what: 'An early-match multiplier drawback carried by high-upside late-game passives on your opening matches before their engine scales.',
      details: [],
    };
  }

  if (sourceId === 'bonus:echo') {
    return {
      title: name ?? 'Echo Match',
      icon: icon ?? 'lorc/crystal-shine',
      categoryLabel: 'BONUS',
      categoryColor: '#7C3AED',
      subtitle: subtitle ?? 'Automatic Follow-Up Match',
      what: 'An automatic Echo Match fired off the board right after your manual match, inheriting active multipliers and Echo amplification.',
      details: [],
    };
  }

  if (sourceId.startsWith('bonus:') && sourceId.endsWith('_weakness')) {
    return {
      title: name ?? 'Foe Weakness',
      icon: icon ?? 'lorc/sword-clash',
      categoryLabel: 'BONUS',
      categoryColor: CATEGORY_COLORS.parry,
      subtitle: subtitle ?? 'Foe Vulnerability',
      what: "Bonus vulnerability damage dealt when you exploit this foe's weakness.",
      details: [],
    };
  }

  // Generic fallback keyed off `kind`
  const fallbackCategory =
    kind === 'evolution'
      ? { label: 'EVOLUTION', color: CATEGORY_COLORS.evolution, sub: 'Weapon Evolution' }
      : kind === 'skill'
        ? { label: 'SKILL NODE', color: CATEGORY_COLORS.skill, sub: 'Skill Tree' }
        : kind === 'passive'
          ? { label: 'PASSIVE', color: CATEGORY_COLORS.passive, sub: 'Fighter Passive' }
          : kind === 'set'
            ? { label: 'MATCHES', color: CATEGORY_COLORS.sets, sub: 'Core Damage' }
            : { label: 'BONUS', color: CATEGORY_COLORS.bonus, sub: 'Combat Mechanic' };

  return {
    title: name ?? (rawId || sourceId),
    icon: icon ?? 'lorc/spark-spirit',
    categoryLabel: fallbackCategory.label,
    categoryColor: fallbackCategory.color,
    subtitle: subtitle ?? fallbackCategory.sub,
    what: description ?? 'Bonus damage contributed during combat alongside your matches and gear.',
    details: [],
  };
};

const DamageSourceExplainer: React.FC<DamageSourceExplainerProps> = ({
  sourceId,
  name,
  kind,
  icon,
  accentColor,
  badge,
  subtitle,
  description,
  result,
  scopeLabel = 'THIS FIGHT',
  defaultOpen = false,
  testID,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const info = resolveDamageSourceCopy({ sourceId, name, kind, icon, subtitle, description });
  const hasMore = info.details.length > 0;

  const medallionBorder = accentColor ?? info.categoryColor;
  const medallionBg = isHex6(medallionBorder) ? `${medallionBorder}1F` : COLORS.paperBeige;
  const barColor = accentColor ?? '#eb6834';

  return (
    <PaperSurface
      tone="cream"
      stitched
      stitchInset={4}
      radius={RADIUS.module}
      elevation="sm"
      borderColor={PAPER.kraftRim}
      style={st.cardOuter}
      contentStyle={st.card}
      testID={testID ?? `damage-source-explainer-${sourceId}`}
    >
      <TouchableOpacity
        disabled={!hasMore}
        onPress={() => setOpen(o => !o)}
        activeOpacity={0.85}
        accessibilityRole={hasMore ? 'button' : undefined}
        accessibilityState={hasMore ? { expanded: open } : undefined}
        accessibilityLabel={hasMore ? `${info.title}: ${open ? 'hide' : 'show'} more` : info.title}
        testID={`damage-source-toggle-${sourceId}`}
      >
        <View style={st.head}>
          <View
            style={[
              st.medallion,
              {
                backgroundColor: medallionBg,
                borderColor: medallionBorder,
              },
            ]}
          >
            <Icon name={info.icon} size={24} color={info.categoryColor} />
          </View>
          <View style={st.titleBlock}>
            <View style={st.nameRow}>
              <Text style={st.name} numberOfLines={1}>
                {info.title}
              </Text>
              {badge && <Text style={st.badge}>{badge}</Text>}
            </View>
            <View style={st.tags}>
              <View style={[st.kind, { backgroundColor: info.categoryColor }]}>
                <Text style={st.kindText}>{info.categoryLabel}</Text>
              </View>
              {!!info.subtitle && (
                <Text style={st.subtitle} numberOfLines={1}>
                  {info.subtitle}
                </Text>
              )}
            </View>
          </View>
          {hasMore && (
            <View style={st.caretPill}>
              <Text style={st.caret}>{open ? '▲' : '▼'}</Text>
            </View>
          )}
        </View>

        <EvoRichText text={info.what} style={st.what} testID={`damage-source-what-${sourceId}`} />

        {result && (
          <View style={st.result} testID={`damage-source-result-${sourceId}`}>
            <Text style={st.resultLabel}>{scopeLabel}</Text>
            <Text style={st.resultText}>{result.text}</Text>
            {result.share !== undefined && result.share > 0 && (
              <View style={st.track}>
                <View
                  style={[
                    st.bar,
                    {
                      width: `${Math.max(3, Math.min(100, result.share * 100))}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>
            )}
          </View>
        )}
      </TouchableOpacity>

      {open && hasMore && (
        <View style={st.more} testID={`damage-source-more-${sourceId}`}>
          {info.details.map((row, idx) => (
            <DetailRow key={`${row.title}-${idx}`} icon={row.icon} title={row.title} color={row.color}>
              {row.text}
            </DetailRow>
          ))}
        </View>
      )}
    </PaperSurface>
  );
};

const DetailRow: React.FC<{
  icon: IconName;
  title: string;
  color: string;
  children: React.ReactNode;
}> = ({ icon, title, color, children }) => (
  <View style={st.row}>
    <View style={[st.mark, { borderColor: color }]}>
      <Icon name={icon} size={16} color={color} />
    </View>
    <Text style={st.rowText}>
      <Text style={st.rowTitle}>{title}: </Text>
      {children}
    </Text>
  </View>
);

const st = StyleSheet.create({
  cardOuter: {
    width: '100%',
    maxWidth: '100%',
  },
  card: {
    padding: 12,
    gap: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  medallion: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  name: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  badge: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    backgroundColor: PAPER.gold,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
    flexShrink: 0,
  },
  tags: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  kind: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    flexShrink: 0,
  },
  kindText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: COLORS.canvasWhite,
  },
  subtitle: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  caretPill: {
    width: 24,
    height: 24,
    borderRadius: 7,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: '#D4C3A8',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  caret: {
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    opacity: 0.72,
  },
  what: {
    fontFamily: BODY_FONT,
    fontSize: 14.5,
    lineHeight: 20.5,
    color: INK,
    marginTop: 8,
    flexShrink: 1,
  },
  result: {
    marginTop: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    padding: 9,
    gap: 3,
  },
  resultLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.3,
    color: PAPER.inkSoft,
  },
  resultText: {
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    fontWeight: '700',
    color: INK,
    flexShrink: 1,
  },
  track: {
    height: 7,
    borderRadius: 999,
    backgroundColor: PAPER.creamMuted,
    borderWidth: 0.75,
    borderColor: '#D6C5AA',
    overflow: 'hidden',
    marginTop: 3,
  },
  bar: {
    height: 7,
    borderRadius: 999,
    backgroundColor: '#eb6834',
  },
  more: {
    gap: 10,
    borderTopWidth: 1.2,
    borderStyle: 'dashed',
    borderTopColor: PAPER.kraftDark,
    paddingTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    minWidth: 0,
  },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.stickerWhite,
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  rowText: {
    flex: 1,
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    lineHeight: 19.5,
    color: INK,
  },
  rowTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
  },
});

export default DamageSourceExplainer;
