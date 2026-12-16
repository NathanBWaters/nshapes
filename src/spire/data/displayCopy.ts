/**
 * Starfall Summit — UI-layer display copy formatting.
 *
 * Keeps `src/spire/data/ascensions.ts`, `src/spire/data/events.ts`, and
 * `src/spire/engine/runState.ts` untouched (they are raw-byte Balance Era
 * watched files) while ensuring every player-facing string uses canonical
 * TrioEvo terminology (`Set`, `Parry`, `Counter`, `Weapon`, `Gear`, `Coins`)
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
    return 'STARFALL APEX — final gauntlet (+15% Elite & Boss HP & faster Parries).';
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
        detail: 'Gain +2 base damage on every match.',
      },
    },
  },
  wandering_alchemist: {
    options: {
      elixir: {
        detail: 'Lose 1\u00A0♥ → Draft a Level 2 weapon & gain +2 base damage on every match.',
      },
      catalyst: {
        detail: '+1 Evolution Lab (Permanent Evolutions power up faster) & +1 opening Board-Slot Power.',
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
        detail: '+1 Evolution Lab (Permanent Evolutions power up faster) & +10% Summit Resonance damage.',
      },
    },
  },
  bounty_camp: {
    options: {
      spar: {
        detail: '+4 base damage on every match.',
      },
    },
  },
  prism_obelisk: {
    story:
      'Beams of orange, blue, and pink light split through a towering crystal obelisk, echoing with the rhythm of Shading Surge.',
    options: {
      prism_shard: {
        detail: 'Gain +4 base damage on every match, +1 opening Board-Slot Power & +1 Evolution Lab (Evolutions power up faster).',
      },
    },
  },
  starlight_forge: {
    options: {
      channel: {
        detail: 'Pay 40 Coins → Upgrade a chosen weapon by +1 Level & gain +1 opening Board-Slot Power.',
      },
      attune_cairn: {
        detail: '+1 Evolution Lab (Permanent Evolutions power up faster) & +1 opening Board-Slot Power.',
      },
    },
  },
  echoing_cavern: {
    options: {
      strike: {
        detail: 'Gain +2 base damage on every match.',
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
      text = text
        .replace('+2 flat damage on every match!', '+2 base damage on every match!')
        .replace('+1 flat damage on every match!', '+2 base damage on every match!')
        .replace('+1 flat damage on every Set!', '+2 base damage on every match!');
      break;
    case 'wandering_alchemist':
      text = text
        .replace('+2 Heavy Hitter base damage', '+2 base damage on every match')
        .replace('+5s evolution duration!', 'Permanent Evolutions power up faster!');
      break;
    case 'gamblers_dice':
      text = text.replace('jackpot gold!', 'jackpot Coins!');
      break;
    case 'ancient_library':
      text = text.replace('+6s evolution duration!', 'Permanent Evolutions power up faster!');
      break;
    case 'bounty_camp':
      text = text
        .replace('+4 flat damage on every match.', '+4 base damage on every match.')
        .replace('+2 flat damage on every match.', '+4 base damage on every match.')
        .replace('+2 flat damage on every Set.', '+4 base damage on every match.');
      break;
    case 'shady_peddler':
      text = text.replace('rare gold coins', 'rare Coins');
      break;
    case 'prism_obelisk':
      text = text
        .replace('+4 flat match damage instead!', '+4 base damage on every match instead!')
        .replace('+2 flat match damage instead!', '+4 base damage on every match instead!')
        .replace('+2 flat Set damage instead!', '+4 base damage on every match instead!')
        .replace('+4 flat match damage, +1 opening Board-Slot Power & +1 Evolution Lab!', '+4 base damage on every match, +1 opening Board-Slot Power & +1 Evolution Lab!')
        .replace('+4 flat match damage, +1 opening Board-Slot Power & +3s evolution boost.', '+4 base damage on every match, +1 opening Board-Slot Power & +1 Evolution Lab!')
        .replace('+2 flat match damage & +3s evolution duration.', '+4 base damage on every match & +1 Evolution Lab!')
        .replace('+2 flat Set damage & +3s evolution duration.', '+4 base damage on every match & +1 Evolution Lab!');
      break;
    case 'starlight_forge':
      text = text.replace(
        '(+5s evolution duration)!',
        '— Permanent Evolutions power up faster!'
      );
      break;
    case 'echoing_cavern':
      text = text
        .replace('+2 flat damage on every match.', '+2 base damage on every match.')
        .replace('+1 flat damage on every match.', '+2 base damage on every match.')
        .replace('+1 flat damage on every Set.', '+2 base damage on every match.');
      break;
    default:
      break;
  }
  return text.replace(/\bEvos\b/g, 'Evolutions');
};
