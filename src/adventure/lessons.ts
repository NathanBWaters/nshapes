/** Pre-fight lesson scheduling and save-adaptive evolution lesson builder. */
import type { AdventureSave, LessonPage, LevelDef, MechanicDef, WeaponEvolutionDef } from './types';
import { MAIN_LEVELS, getLevel, mainIndexOf } from './data/levels';
import { MECHANICS } from './data/mechanics';
import { getArmoryWeapon } from './data/armory';
import { defaultEvolutionForWeapon, evolutionConditionShort, evolutionConditionText, getWeaponEvolution } from './data/evolutions';
import { resolveEvolutionLifecycle } from './ui/evolutionViewModel';
import { LESSON_KEYS } from './progress';

export const evolutionsMechanicId = (): string | undefined =>
  Object.values(MECHANICS).find(m => m.enables === 'evolutions')?.id ??
  ['evolutions', 'weapon_evolutions'].find(id => !!MECHANICS[id]);

export interface LessonPlan {
  mechanic: MechanicDef;
  prelude?: LessonPage[];
  marks: string[];
}

const firstOwnedEvolution = (save: AdventureSave): WeaponEvolutionDef | undefined => {
  for (const weaponId of save.charms) {
    const equippedId = save.equippedEvolutions?.[weaponId];
    const def = equippedId ? getWeaponEvolution(equippedId) : undefined;
    if (def) return def;
  }
  for (const evoId of save.unlockedWeaponEvolutions ?? []) {
    const def = getWeaponEvolution(evoId);
    if (def) return def;
  }
  return defaultEvolutionForWeapon('blast-powder');
};

export const buildAdaptiveEvolutionMechanic = (save: AdventureSave): MechanicDef => {
  const id = evolutionsMechanicId();
  const base = id ? MECHANICS[id] : undefined;
  if (!base) throw new Error('No mechanic explains evolutions');
  const evo = firstOwnedEvolution(save);
  if (!evo) return base;
  const weapon = getArmoryWeapon(evo.weaponId);
  const weaponName = weapon?.name ?? evo.weaponId;
  const condLower = evolutionConditionText(evo).toLowerCase();
  const lifecycle = resolveEvolutionLifecycle(evo);
  const lifecycleBadge =
    lifecycle === 'permanent' ? `${evo.name} (∞)`
      : lifecycle === 'one_shot' ? `${evo.name} (1-Shot)`
        : `${evo.name} (${Math.round(evo.durationMs / 1000)}s)`;
  const effectLine =
    lifecycle === 'permanent'
      ? `Mid-fight, ${condLower} to awaken ${evo.name} permanently for the rest of the fight (re-trigger it to power up!): ${evo.tagline}`
      : lifecycle === 'one_shot'
        ? `Mid-fight, ${condLower} to unleash ${evo.name} (One-Shot finisher): ${evo.tagline}`
        : `Mid-fight, ${condLower} to awaken ${evo.name}: ${evo.tagline}`;
  return {
    ...base,
    tagline: `${evo.name} is ready on ${weaponName} — ${condLower} to evolve!`,
    body: [
      `Equip ${weaponName} on your Weapon Belt with ${evo.name} selected (each weapon has 3 Evolutions unlocked via Bounties).`,
      effectLine,
    ],
    demo: {
      type: 'icons',
      items: [
        { icon: weapon?.icon ?? 'lorc/gems', label: weaponName },
        { icon: 'lorc/archery-target', label: evolutionConditionShort(evo) },
        { icon: evo.icon, label: lifecycleBadge },
      ],
    },
  };
};

export const lessonsDueBefore = (level: LevelDef, save: AdventureSave): LessonPlan[] => {
  if (level.id === MAIN_LEVELS[0].id) return [];
  const seen = (key: string) => save.seenMechanics.includes(key);
  const evoId = evolutionsMechanicId();
  const plans: LessonPlan[] = [];
  const deferWeaponBelt = level.introduces === 'charm' && save.armory.length < 4;
  const alreadySeenIntro =
    seen(LESSON_KEYS.mechanic(level.introduces)) ||
    (level.introduces === evoId && seen(LESSON_KEYS.mechanic('weapon_evolutions')));
  const introMechanic =
    level.introduces === evoId
      ? buildAdaptiveEvolutionMechanic(save)
      : Object.prototype.hasOwnProperty.call(MECHANICS, level.introduces)
        ? MECHANICS[level.introduces]
        : undefined;
  if (!deferWeaponBelt && !alreadySeenIntro && introMechanic) {
    plans.push({ mechanic: introMechanic, marks: [LESSON_KEYS.mechanic(level.introduces)] });
  }
  if (!level.rules.noGear && level.introduces !== 'charm' && save.armory.length >= 4 && !seen(LESSON_KEYS.mechanic('charm'))) {
    plans.push({ mechanic: MECHANICS.charm, marks: [LESSON_KEYS.mechanic('charm')] });
  }
  if (
    evoId && level.introduces !== evoId &&
    mainIndexOf(level) >= mainIndexOf(getLevel('2-2')) &&
    !level.rules.noGear && (save.unlockedWeaponEvolutions?.length ?? 0) > 0 &&
    !seen(LESSON_KEYS.mechanic(evoId)) && !seen(LESSON_KEYS.mechanic('weapon_evolutions'))
  ) {
    plans.push({ mechanic: buildAdaptiveEvolutionMechanic(save), marks: [LESSON_KEYS.mechanic(evoId)] });
  }
  return plans;
};

export const taughtOnPreview = (plan: LessonPlan, level: LevelDef): boolean =>
  !plan.prelude?.length && plan.mechanic.id === level.introduces;

export const isFirstVisit = (save: AdventureSave): boolean =>
  Object.keys(save.plays).length === 0 && !save.seenMechanics.includes(LESSON_KEYS.mechanic(MAIN_LEVELS[0].introduces));
