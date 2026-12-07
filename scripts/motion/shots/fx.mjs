/** Fight effects on the stand-in fight screen of the effects studio (/dev/fx). Any single event: `fx:<event>`. */
import { studio, tapScreenAt } from '../shot-kit.mjs';

export default {
  'fx-cascade': studio('fx-cascade', 'fx-cascade', 'A Set and everything it sets off, as one cascade (effects studio)'),
  'fx-fire-cascade': studio('fx-fire-cascade', 'fx-fire-cascade', 'A Set igniting a 2-wave synchronous Fire burn cascade inside the 450/650ms budget (effects studio)'),
  'fx-hit-effects-off': studio('fx-hit-effects-off', 'fx-event-hit', "A Set's hit with the in-game Effects switch off: only its number shows (effects studio)", {
    prepare: (page, h) => h.tap('fx-reduced'),
  }),
  'fx-evolution': studio('fx-evolution', 'fx-evolution', 'Single-weapon Evolution Awakening cut-in, dismissed with a tap after 1.6 s (effects studio)', {
    actions: [tapScreenAt(100)],
    maxFrames: 220,
  }),
  'fx-evolution-2': studio('fx-evolution-2', 'fx-evolution-2', 'Two simultaneous single-weapon Evolution Awakenings queued back-to-back (effects studio)', {
    actions: [tapScreenAt(100), tapScreenAt(200)],
    maxFrames: 320,
  }),
  'fx-evolution-banner': studio('fx-evolution-banner', 'fx-evolution-banner', 'Repeat multi-weapon non-blocking EvolutionBanner coalescing (effects studio)', {
    maxFrames: 160,
  }),
  'fx-evo-almost': studio('fx-evo-almost', 'fx-showcase-evo-almost', 'Almost-Ready evolution anticipation pulse on GearBelt (effects studio)', {
    maxFrames: 72,
  }),
  'dopamine-hyper-cascade': studio('dopamine-hyper-cascade', 'fx-dopamine-hyper-cascade', 'Dopamine Max 8-weapon Vampire Survivors cascade on board -> calm return (effects studio)', {
    maxFrames: 120,
  }),
  'dopamine-glass-sword': studio('dopamine-glass-sword', 'fx-dopamine-glass-sword', 'Dopamine Max Glass Sword diagonal anime slice destruction & katana slash (effects studio)', {
    maxFrames: 80,
  }),
  'dopamine-pinata': studio('dopamine-pinata', 'fx-dopamine-pinata', 'Dopamine Max Piñata swell-pop burst & rainbow confetti fountain (effects studio)', {
    maxFrames: 80,
  }),
  'dopamine-ice-block': studio('dopamine-ice-block', 'fx-dopamine-ice-block', 'Dopamine Max Ice Block hexagonal frost fracture & glacial snowflake nova (effects studio)', {
    maxFrames: 80,
  }),
  'dopamine-off-cascade': studio('dopamine-off-cascade', 'fx-cascade', 'Same cascade with Dopamine Max toggled OFF for clean A/B comparison (effects studio)', {
    prepare: (page, h) => h.tap('fx-toggle-dopamine'),
    maxFrames: 120,
  }),
  'tarantino-win': studio('tarantino-win', 'fx-tarantino-win', 'Tarantino 0.1× bullet-time battle win (+3.0s extended 4.28s hold): full-speed ninja-strike explosion snapping into 0.1× suspended particles + gold letterbox + slash through clean release (effects studio)', {
    maxFrames: 320,
  }),
  'tarantino-boss-win': studio('tarantino-boss-win', 'fx-tarantino-boss-win', 'Tarantino 0.1× Boss KO (+3.0s extended 4.48s hold): full-speed Hyper-Cascade snapping into 0.1× bullet-time + crossed double X-slash + crimson-gold shards (effects studio)', {
    maxFrames: 335,
  }),
  'tarantino-loss': studio('tarantino-loss', 'fx-tarantino-loss', 'Tarantino 0.1× battle loss (+3.0s extended 4.05s hold): full-speed fatal bomb eruption snapping into 0.1× noir-crimson bullet-time + crimson letterbox + slash + fatal ring (effects studio)', {
    maxFrames: 300,
  }),
  'dopamine-edge-bounce': studio('dopamine-edge-bounce', 'fx-dopamine-finisher-cascade', 'Dopamine Max 2× Finishing Blow cascade with 4-wall screen-edge bouncing particles and card remnants enabled (effects studio)', {
    prepare: (page, h) => h.tap('fx-toggle-edge-bounce'),
    maxFrames: 120,
  }),
  'tarantino-win-bounce': studio('tarantino-win-bounce', 'fx-tarantino-win', 'Tarantino 0.1× Finishing Blow (2× simulated VFX damage, 4.28s hold) with 4-wall screen-edge bouncing enabled (effects studio)', {
    prepare: (page, h) => h.tap('fx-toggle-edge-bounce'),
    maxFrames: 320,
  }),
};
