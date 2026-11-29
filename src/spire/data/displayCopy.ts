/**
 * Starfall Summit — UI-layer display copy formatting.
 *
 * Keeps `src/spire/data/ascensions.ts`, `src/spire/data/events.ts`, and
 * `src/spire/engine/runState.ts` untouched (they are raw-byte Balance Era
 * watched files) while ensuring every player-facing string uses canonical
 * NShapes terminology (`Set`, `Parry`, `Stagger`, `Weapon`, `Gear`, `Coins`)
 * and exact live mechanics numbers.
 */
import { ASCENSION_DESCRIPTIONS, MAX_ASCENSION } from './ascensions';
import type { SpireEventDef } from './events';

/** Player-facing Ascension tier description with canonical terminology & accurate Elite/Boss scope. */
export const formatAscensionDescription = (level: number): string => {
  const clamped = Math.max(0, Math.min(MAX_ASCENSION, Math.floor(level)));
  if (clamped === 10) return 'Start with 25 fewer Coins.';
  if (clamped === 13) return 'Elites and Bosses gain another +15% HP.';
  if (clamped === 20) {
    return 'STARFALL APEX — final gauntlet (+12% Elite & Boss HP & faster Parries).';
  }
  return ASCENSION_DESCRIPTIONS[clamped] ?? ASCENSION_DESCRIPTIONS[0];
};

interface EventCopyOverride {
  story?: string;
  options?: Record<string, { label?: string; detail?: string }>;
}

const EVENT_COPY_OVERRIDES: Readonly<Record<string, EventCopyOverride>> = {
  cursed_anvil: {
    story:
      'Sparks leap off an abandoned star-iron anvil. One hammer blow could supercharge a weapon—if you endure the recoil.',
    options: {
      salvage: {
        detail: 'Gain +2 base damage on every Set.',
      },
    },
  },
  wandering_alchemist: {
    options: {
      elixir: {
        detail: 'Lose 1 ♥ → Draft a Level 2 weapon & gain +2 base damage on every Set.',
      },
      catalyst: {
        detail: '+3s Evolution duration & Weapon Evolutions start 1 step closer to waking up.',
      },
    },
  },
  gamblers_dice: {
    story:
      'Two star-etched dice rattle in a brass cup. A grinning fox-merchant taps the felt: “Double your Coins—or walk with pocket change.”',
  },
  ancient_library: {
    story:
      'Floating scrolls spiral around an ancient stone pedestal. Half are fighter treatises; half are forgotten Evolution blueprints.',
    options: {
      fusion: {
        label: 'Transcribe Evolution Blueprints',
        detail: '+4s Evolution duration & Weapon Evolutions start 1 step closer to waking up.',
      },
    },
  },
  bounty_camp: {
    options: {
      spar: {
        detail: '+4 base damage on every Set.',
      },
    },
  },
  prism_obelisk: {
    story:
      'Beams of orange, blue, and pink light split through a towering crystal obelisk, echoing with the rhythm of Shading Surge.',
    options: {
      prism_shard: {
        detail: 'Gain +4 base damage on every Set & +3s Evolution duration.',
      },
    },
  },
  starlight_forge: {
    options: {
      attune_cairn: {
        detail: '+3s Evolution duration & Weapon Evolutions start 1 step closer to waking up.',
      },
    },
  },
  echoing_cavern: {
    options: {
      strike: {
        detail: 'Gain +2 base damage on every Set.',
      },
    },
  },
};

/** Returns a display-polished copy of a Mystery Event with accurate numbers & plain-English terms. */
export const formatSpireEventDisplay = (event: SpireEventDef): SpireEventDef => {
  const override = EVENT_COPY_OVERRIDES[event.id];
  if (!override) return event;
  return {
    ...event,
    story: override.story ?? event.story,
    options: event.options.map(opt => {
      const optOverride = override.options?.[opt.id];
      if (!optOverride) return opt;
      return {
        ...opt,
        label: optOverride.label ?? opt.label,
        detail: optOverride.detail ?? opt.detail,
      };
    }),
  };
};

/** Normalizes Mystery Event resolution outcome text for canonical terminology & exact Heavy Hitter math (+2/+4). */
export const formatSpireEventOutcomeText = (
  eventId: string,
  rawText?: string
): string | undefined => {
  if (!rawText) return rawText;
  let text = rawText;
  switch (eventId) {
    case 'cursed_anvil':
      text = text.replace('+1 flat damage on every Set!', '+2 base damage on every Set!');
      break;
    case 'wandering_alchemist':
      text = text
        .replace('+2 Heavy Hitter base damage', '+2 base damage on every Set')
        .replace(
          '+1 evolution progress tick & +3s evolution duration!',
          'Weapon Evolutions start 1 step closer to waking up & last +3s longer!'
        );
      break;
    case 'gamblers_dice':
      text = text.replace('jackpot gold!', 'jackpot Coins!');
      break;
    case 'ancient_library':
      text = text.replace(
        '+1 evolution progress tick and +4s evolution duration!',
        'Weapon Evolutions start 1 step closer to waking up & last +4s longer!'
      );
      break;
    case 'bounty_camp':
      text = text.replace('+2 flat damage on every Set.', '+4 base damage on every Set.');
      break;
    case 'shady_peddler':
      text = text.replace('rare gold coins', 'rare Coins');
      break;
    case 'prism_obelisk':
      text = text
        .replace('+2 flat Set damage instead!', '+4 base damage on every Set instead!')
        .replace('+2 flat Set damage & +3s evolution duration.', '+4 base damage on every Set & +3s Evolution duration.');
      break;
    case 'starlight_forge':
      text = text.replace(
        '(+1 evolution progress tick & +3s evolution duration)!',
        '— Weapon Evolutions start 1 step closer to waking up & last +3s longer!'
      );
      break;
    case 'echoing_cavern':
      text = text.replace('+1 flat damage on every Set.', '+2 base damage on every Set.');
      break;
    default:
      break;
  }
  return text;
};
