/** Fight effects studio (/dev/fx) shots. Any single event: `fx:<event>`. */
import { studio, tapScreenAt } from '../shot-kit.mjs';

const ROWS = [
  ['fx-cascade', 'fx-cascade', 'A Set and everything it sets off, as one cascade (effects studio)'],
  ['fx-blast-cascade', 'fx-blast-cascade', 'All-Circle Set triggering Blast Powder across all 7 touching cards in a staggered domino pop cascade (effects studio)', { maxFrames: 96 }],
  ['fx-fire-cascade', 'fx-fire-cascade', 'All-Orange Set triggering Flint Spark wildfire across all 6 touching cards + Wave 2 fire-jump inside the 450/650ms budget (effects studio)', { maxFrames: 96 }],
  ['fx-hit-effects-off', 'fx-event-hit', "A Set's hit with the in-game Effects switch off: only its number shows (effects studio)", { prepare: (p, h) => h.tap('fx-reduced') }],
  ['fx-cascade-effects-off', 'fx-cascade', 'Multi-beat cascade with the in-game Effects switch off: quiet numbers read in order without slamming or piling on frame 0 (effects studio)', { prepare: (p, h) => h.tap('fx-reduced'), maxFrames: 96 }],
  ['fx-evolution', 'fx-evolution', 'Single-weapon Evolution Awakening cut-in, dismissed with a tap after 1.6 s (effects studio)', { actions: [tapScreenAt(100)], maxFrames: 220 }],
  ['fx-evolution-2', 'fx-evolution-2', 'Two simultaneous single-weapon Evolution Awakenings queued back-to-back (effects studio)', { actions: [tapScreenAt(100), tapScreenAt(200)], maxFrames: 320 }],
  ['fx-evolution-banner', 'fx-evolution-banner', 'Repeat multi-weapon non-blocking EvolutionBanner coalescing (effects studio)', { maxFrames: 160 }],
  ['fx-evo-almost', 'fx-showcase-evo-almost', 'Almost-Ready evolution anticipation pulse on GearBelt (effects studio)', { maxFrames: 72 }],
  ['dopamine-hyper-cascade', 'fx-dopamine-hyper-cascade', 'Dopamine Max 8-weapon Vampire Survivors cascade on board -> calm return (effects studio)', { maxFrames: 120 }],
  ['dopamine-glass-sword', 'fx-dopamine-glass-sword', 'Dopamine Max Glass Sword diagonal anime slice destruction & katana slash (effects studio)', { maxFrames: 80 }],
  ['dopamine-pinata', 'fx-dopamine-pinata', 'Dopamine Max Piñata swell-pop burst & rainbow confetti fountain (effects studio)', { maxFrames: 80 }],
  ['dopamine-ice-block', 'fx-dopamine-ice-block', 'Dopamine Max Ice Block hexagonal frost fracture & glacial snowflake nova (effects studio)', { maxFrames: 80 }],
  ['dopamine-off-cascade', 'fx-cascade', 'Same cascade with Dopamine Max toggled OFF for clean A/B comparison (effects studio)', { prepare: (p, h) => h.tap('fx-toggle-dopamine'), maxFrames: 120 }],
  ['tarantino-win', 'fx-tarantino-win', 'Tarantino 0.1× bullet-time battle win (+3.0s extended 4.28s hold): full-speed ninja-strike explosion snapping into 0.1× suspended particles + gold letterbox + slash through clean release (effects studio)', { maxFrames: 320 }],
  ['tarantino-boss-win', 'fx-tarantino-boss-win', 'Tarantino 0.1× Boss KO (+3.0s extended 4.48s hold): full-speed Hyper-Cascade snapping into 0.1× bullet-time + crossed double X-slash + crimson-gold shards (effects studio)', { maxFrames: 335 }],
  ['tarantino-loss', 'fx-tarantino-loss', 'Tarantino 0.1× battle loss (+3.0s extended 4.05s hold): full-speed fatal bomb eruption snapping into 0.1× noir-crimson bullet-time + crimson letterbox + slash + fatal ring (effects studio)', { maxFrames: 300 }],
  ['dopamine-edge-bounce', 'fx-dopamine-finisher-cascade', 'Dopamine Max 2× Finishing Blow cascade with 4-wall screen-edge bouncing particles and card remnants enabled (effects studio)', { prepare: (p, h) => h.tap('fx-toggle-edge-bounce'), maxFrames: 120 }],
  ['tarantino-win-bounce', 'fx-tarantino-win', 'Tarantino 0.1× Finishing Blow (2× simulated VFX damage, 4.28s hold) with 4-wall screen-edge bouncing enabled (effects studio)', { prepare: (p, h) => h.tap('fx-toggle-edge-bounce'), maxFrames: 320 }],
];

export default Object.fromEntries(ROWS.map(([id, chip, about, extra]) => [id, studio(id, chip, about, extra)]));
