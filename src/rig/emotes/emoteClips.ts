import { EmoteDef } from '../types';

/* -------------------------------------------------------------------------- */
/* 8 Free Reusable Front-Facing Mochi Emotes (Phase 3 Disney-12 + Sakurai)    */
/*                                                                            */
/* Crafted for the unified front-facing Mashimaro/mochi plush mannequin:      */
/* - Grounded `hips` pivot (`y = 90.5`) enables bold volume-preserving squash */
/*   (`scaleX * scaleY ≈ 1.0`) while feet stay firmly planted on `groundY`.   */
/* - True Disney overlapping action via sparse per-bone keyframes:            */
/*     1) `hips` + `legs` drive the beat at `t`                               */
/*     2) `torso` + `arms` follow through at `t + 0.04`                       */
/*     3) `head` counter-tilts & nods at `t + 0.07`                           */
/*     4) `hatBounce`, `neckSway`, `ears`, `capeSway`, `tail`, `prop` trail   */
/*        at `t + 0.11..0.12` (delayed hat hover & `'bounceOut'` plop!)       */
/* - Sakurai Frame-1 responsiveness: opening strikes & crouches use `'snap'`  */
/*   at `t = 0.08..0.10` (zero sluggish dead-air `'anticipate'` startup!).    */
/* - Prop-to-face clearance invariant: whenever `armFront.rot < 0`, pair with */
/*   outward `armFront.tx >= +2.6..+4.2` and counter-rotating `prop.rot`      */
/*   (`+30°..+64°`) so tall held props clear wide `52–60u` mochi cheeks!      */
/* -------------------------------------------------------------------------- */

export const EMOTES: readonly EmoteDef[] = [
  /* 1. VICTORY BOOGIE (Looping Curved U-Arc Waddle & Foot-Tap Dance!) ------ */
  {
    id: 'victory_boogie',
    name: 'Victory Boogie',
    tagline: 'Waddle side-to-side like you just cleared Starfall Summit!',
    icon: 'delapouite/party-popper',
    durationMs: 1250,
    loop: true,
    defaultEmotion: 'ecstatic_joy',
    free: true,
    keyframes: [
      {
        // Beat 1 (t=0.00): Grounded left down-squish; staggered bones carry seamless wrap values!
        t: 0,
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: -4.0, ty: 2.6, rot: -8, scaleX: 1.18, scaleY: 0.84 },
          legBack: { ty: 0, rot: 10 },
          legFront: { ty: -3.4, rot: -16 },
          torso: { rot: -4 },
          armBack: { tx: -1.6, ty: -0.4, rot: 36 },
          armFront: { tx: 1.8, ty: 0.2, rot: 6 },
          head: { rot: 4 },
          earBack: { rot: -6 },
          earFront: { rot: 5 },
          hatBounce: { ty: -1.0, rot: -4 },
          neckSway: { ty: -0.4, rot: -8 },
          capeSway: { rot: 8 },
          tail: { rot: -14 },
          prop: { rot: 12 },
        },
      },
      {
        // +0.04 torso/arms lag settling into left squish
        t: 0.04,
        easing: 'easeOut',
        bones: {
          torso: { rot: -8 },
          armBack: { tx: -1.8, ty: -0.6, rot: 46 },
          armFront: { tx: 1.4, ty: 0.6, rot: 18 },
        },
      },
      {
        // +0.07 lagged head bob
        t: 0.07,
        easing: 'easeOut',
        bones: {
          head: { rot: 9 },
        },
      },
      {
        // +0.11 delayed secondary settle (hat compresses late, bandana & cape trail)
        t: 0.11,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: 14 },
          earFront: { rot: 10 },
          hatBounce: { ty: 1.2, rot: -10 },
          neckSway: { ty: 0.9, rot: -16 },
          capeSway: { rot: -12 },
          tail: { rot: -26 },
          prop: { rot: 8 },
        },
      },
      {
        // Beat 2 (t=0.24): Curved U-arc airborne center hop (kept cleanly inside top headroom!)
        t: 0.24,
        easing: 'arcHold',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 0, ty: -6.4, rot: 3, scaleX: 0.89, scaleY: 1.14 },
          legBack: { ty: -2.6, rot: 16 },
          legFront: { ty: -2.6, rot: -16 },
        },
      },
      {
        t: 0.28,
        easing: 'pop',
        bones: {
          torso: { rot: 4 },
          armBack: { tx: -2.8, ty: -1.4, rot: 58 },
          armFront: { tx: 3.4, ty: -1.4, rot: -38 },
        },
      },
      {
        t: 0.31,
        easing: 'pop',
        bones: {
          head: { rot: -7 },
        },
      },
      {
        t: 0.35,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -18 },
          earFront: { rot: 16 },
          hatBounce: { ty: -3.4, rot: 9 },
          neckSway: { ty: -1.4, rot: 18 },
          capeSway: { rot: 26 },
          tail: { rot: 24 },
          prop: { rot: 46 },
        },
      },
      {
        // Beat 3 (t=0.50): Grounded right down-squish w/ crisp bounceOut landing & left foot lift!
        t: 0.5,
        easing: 'bounceOut',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: 4.0, ty: 2.6, rot: 8, scaleX: 1.18, scaleY: 0.84 },
          legBack: { ty: -3.4, rot: 16 },
          legFront: { ty: 0, rot: -10 },
        },
      },
      {
        t: 0.54,
        easing: 'easeOut',
        bones: {
          torso: { rot: 8 },
          armBack: { tx: -0.8, ty: 0.6, rot: -16 },
          armFront: { tx: 2.8, ty: -0.8, rot: -28 },
        },
      },
      {
        t: 0.57,
        easing: 'easeOut',
        bones: {
          head: { rot: -9 },
        },
      },
      {
        t: 0.61,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: 10 },
          earFront: { rot: 14 },
          hatBounce: { ty: 1.2, rot: 10 },
          neckSway: { ty: 0.9, rot: 16 },
          capeSway: { rot: -12 },
          tail: { rot: 28 },
          prop: { rot: 34 },
        },
      },
      {
        // Beat 4 (t=0.74): Second joyful airborne U-arc hop!
        t: 0.74,
        easing: 'arcHold',
        emotion: 'silly_blep',
        bones: {
          hips: { tx: 0, ty: -6.0, rot: -3, scaleX: 0.9, scaleY: 1.13 },
          legBack: { ty: -2.4, rot: -16 },
          legFront: { ty: -2.4, rot: 16 },
        },
      },
      {
        t: 0.78,
        easing: 'pop',
        bones: {
          torso: { rot: -4 },
          armBack: { tx: -2.6, ty: -1.2, rot: 54 },
          armFront: { tx: 3.4, ty: -1.2, rot: -36 },
        },
      },
      {
        t: 0.81,
        easing: 'pop',
        bones: {
          head: { rot: 7 },
        },
      },
      {
        t: 0.85,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -16 },
          earFront: { rot: 14 },
          hatBounce: { ty: -3.2, rot: -9 },
          neckSway: { ty: -1.3, rot: -18 },
          capeSway: { rot: 24 },
          tail: { rot: -22 },
          prop: { rot: 44 },
        },
      },
      {
        // Exact seamless loop-seam match with t=0 across all 14 bones!
        t: 1,
        easing: 'bounceOut',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: -4.0, ty: 2.6, rot: -8, scaleX: 1.18, scaleY: 0.84 },
          legBack: { ty: 0, rot: 10 },
          legFront: { ty: -3.4, rot: -16 },
          torso: { rot: -4 },
          armBack: { tx: -1.6, ty: -0.4, rot: 36 },
          armFront: { tx: 1.8, ty: 0.2, rot: 6 },
          head: { rot: 4 },
          earBack: { rot: -6 },
          earFront: { rot: 5 },
          hatBounce: { ty: -1.0, rot: -4 },
          neckSway: { ty: -0.4, rot: -8 },
          capeSway: { rot: 8 },
          tail: { rot: -14 },
          prop: { rot: 12 },
        },
      },
    ],
  },

  /* 2. COOL SHADES FLEX (Frame-1 Dip -> Lean-Back Hold -> Beat 2 Swagger Pop!) */
  {
    id: 'cool_shades_flex',
    name: 'Cool Shades Flex',
    tagline: 'Tilt the chin, flash a smirk, own the tabletop.',
    icon: 'lorc/spectacles',
    durationMs: 1200,
    loop: false,
    defaultEmotion: 'cool_shades',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0, scaleX: 1, scaleY: 1 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Beat 1A (t=0.08): Frame-1 Sakurai snap compression dip!
        t: 0.08,
        easing: 'snap',
        emotion: 'focused',
        bones: {
          hips: { tx: 1.2, ty: 3.4, rot: 4, scaleX: 1.18, scaleY: 0.84 },
          legBack: { ty: 0, rot: -4 },
          legFront: { ty: 0, rot: 4 },
        },
      },
      {
        t: 0.12,
        easing: 'easeOut',
        bones: {
          torso: { rot: 6, scaleX: 1.03, scaleY: 0.96 },
          armBack: { tx: 0, ty: 0.6, rot: -12 },
          armFront: { tx: 0.6, ty: 0.6, rot: 14 },
          head: { rot: 7 },
          earBack: { rot: 10 },
          earFront: { rot: 6 },
          hatBounce: { ty: 1.0, rot: 6 },
          neckSway: { ty: 0.6, rot: 8 },
          capeSway: { rot: -8 },
          tail: { rot: -16 },
          prop: { rot: 4 },
        },
      },
      {
        // Beat 1B (t=0.22..0.36): Crisp 10-frame Swagger Lean-Back Moving Hold!
        t: 0.22,
        easing: 'pop',
        emotion: 'cool_shades',
        bones: {
          hips: { tx: -3.2, ty: -2.8, rot: -8, scaleX: 0.93, scaleY: 1.08 },
          legBack: { ty: 0, rot: -6 },
          legFront: { ty: -2.6, rot: 14 },
        },
      },
      {
        t: 0.26,
        easing: 'pop',
        bones: {
          torso: { rot: -9, scaleX: 1.06, scaleY: 1.03 },
          armBack: { tx: -2.0, ty: 0.4, rot: 22 },
          armFront: { tx: 3.2, ty: -2.6, rot: -42 },
          prop: { rot: 54 },
        },
      },
      {
        t: 0.3,
        easing: 'pop',
        bones: {
          head: { rot: -11 },
          earBack: { rot: -14 },
          earFront: { rot: -6 },
          hatBounce: { ty: -2.8, rot: -11 },
          neckSway: { ty: -0.9, rot: 14 },
          capeSway: { rot: 22 },
          tail: { rot: 24 },
        },
      },
      {
        // Brief moving hold softening before Beat 2 burst!
        t: 0.38,
        easing: 'easeInOut',
        emotion: 'cool_shades',
        bones: {
          hips: { tx: -2.6, ty: -1.4, rot: -6, scaleX: 0.97, scaleY: 1.04 },
          torso: { rot: -7, scaleX: 1.08, scaleY: 1.04 },
          head: { rot: -5 },
          armBack: { tx: -1.6, ty: 0.2, rot: 18 },
          armFront: { tx: 3.0, ty: -1.8, rot: -36 },
          legFront: { ty: -1.2, rot: 8 },
          hatBounce: { ty: -0.4, rot: -6 },
          neckSway: { ty: 0.2, rot: 6 },
          capeSway: { rot: 12 },
          tail: { rot: 14 },
          prop: { rot: 46 },
        },
      },
      {
        // Beat 2 (t=0.50..0.72): Crisp Opposite Hip-Pop + Chin-Nod + Chest Swagger + Cape Whip!
        t: 0.5,
        easing: 'pop',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 3.4, ty: -4.4, rot: 8, scaleX: 1.05, scaleY: 1.08 },
          legBack: { ty: -3.0, rot: -16 },
          legFront: { ty: 0, rot: 6 },
        },
      },
      {
        t: 0.54,
        easing: 'pop',
        bones: {
          torso: { rot: 8, scaleX: 1.14, scaleY: 1.08 },
          armBack: { tx: -3.2, ty: -1.6, rot: 54 },
          armFront: { tx: 3.4, ty: -0.6, rot: -18 },
          prop: { rot: 28 },
        },
      },
      {
        t: 0.58,
        easing: 'pop',
        bones: {
          head: { rot: 10 },
          earBack: { rot: 12 },
          earFront: { rot: -14 },
          hatBounce: { ty: -3.6, rot: 12 },
          neckSway: { ty: -1.2, rot: -18 },
          capeSway: { rot: -26 },
          tail: { rot: -26 },
        },
      },
      {
        // Cool chin-nod accent inside Beat 2!
        t: 0.7,
        easing: 'snapBack',
        emotion: 'cool_shades',
        bones: {
          hips: { tx: 2.2, ty: -1.6, rot: 4, scaleX: 1.03, scaleY: 1.02 },
          torso: { rot: 4, scaleX: 1.07, scaleY: 1.03 },
          head: { rot: -8 },
          armBack: { tx: -2.4, ty: -1.0, rot: 38 },
          armFront: { tx: 2.8, ty: -1.4, rot: -30 },
          legBack: { ty: -1.0, rot: -8 },
          legFront: { ty: 0, rot: 4 },
          hatBounce: { ty: -1.4, rot: -6 },
          neckSway: { ty: -0.4, rot: 10 },
          capeSway: { rot: 14 },
          tail: { rot: 18 },
          prop: { rot: 38 },
        },
      },
      {
        // Grounded snap-bounce landing cushion!
        t: 0.84,
        easing: 'snap',
        bones: {
          hips: { tx: 0, ty: 2.4, rot: -1, scaleX: 1.14, scaleY: 0.88 },
          torso: { rot: -1, scaleX: 1.02, scaleY: 0.98 },
          armBack: { tx: -0.4, ty: 0.2, rot: 6 },
          armFront: { tx: 0.8, ty: 0.2, rot: -6 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          prop: { rot: 8 },
        },
      },
      {
        t: 1,
        easing: 'bounceOut',
        emotion: 'cool_shades',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0, scaleX: 1, scaleY: 1 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 3. HAPPY ZOOMIES SPIN (3-Beat Parabolic Airborne Cartoon Zoomie Arc!) -- */
  {
    id: 'happy_zoomies_spin',
    name: 'Happy Zoomies Spin',
    tagline: 'Pure unfiltered airborne mochi zoomies!',
    icon: 'lorc/star-swirl',
    durationMs: 1200,
    loop: false,
    defaultEmotion: 'ecstatic_joy',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'focused',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Beat 1 (t=0.09): Frame-1 Sakurai pancake crouch loading the spring!
        t: 0.09,
        easing: 'snap',
        emotion: 'focused',
        bones: {
          hips: { tx: -3.0, ty: 4.6, rot: -7, scaleX: 1.24, scaleY: 0.78 },
          legBack: { ty: 0, rot: -12 },
          legFront: { ty: 0, rot: 12 },
        },
      },
      {
        t: 0.13,
        easing: 'easeOut',
        bones: {
          torso: { rot: -8 },
          armBack: { tx: -1.0, ty: 0.8, rot: -20 },
          armFront: { tx: 1.2, ty: 0.8, rot: 22 },
          head: { rot: 8 },
        },
      },
      {
        t: 0.16,
        easing: 'easeOut',
        bones: {
          earBack: { rot: 18 },
          earFront: { rot: 14 },
          hatBounce: { ty: 1.8, rot: -8 },
          neckSway: { ty: 1.0, rot: -10 },
          capeSway: { rot: -10 },
          tail: { rot: -26 },
          prop: { rot: 6 },
        },
      },
      {
        // Beat 2A (t=0.28): Sweeping parabolic airborne takeoff left-up (framed safely inside top margin!)
        t: 0.28,
        easing: 'arcHold',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: -5.4, ty: -7.4, rot: -15, scaleX: 0.83, scaleY: 1.2 },
          legBack: { ty: -4.2, rot: 24 },
          legFront: { ty: -1.6, rot: -18 },
        },
      },
      {
        t: 0.32,
        easing: 'pop',
        bones: {
          torso: { rot: -12 },
          armBack: { tx: -3.4, ty: -1.6, rot: 62 },
          armFront: { tx: 3.8, ty: -1.6, rot: -42 },
        },
      },
      {
        t: 0.35,
        easing: 'easeOut',
        bones: {
          head: { rot: -10 },
          earBack: { rot: -22 },
          earFront: { rot: -16 },
          hatBounce: { ty: -4.2, rot: -14 },
          neckSway: { ty: -1.6, rot: -20 },
          capeSway: { rot: 28 },
          tail: { rot: 30 },
          prop: { rot: 54 },
        },
      },
      {
        // Beat 2B (t=0.44): Floating cartoon zoomie apex soaring left -> right with midair foot kicks!
        t: 0.44,
        easing: 'arcHold',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: 1.4, ty: -8.6, rot: 5, scaleX: 0.9, scaleY: 1.14 },
          legBack: { ty: -1.8, rot: -24 },
          legFront: { ty: -4.4, rot: 26 },
        },
      },
      {
        t: 0.48,
        easing: 'easeInOut',
        bones: {
          torso: { rot: 6 },
          armBack: { tx: -3.6, ty: -1.8, rot: 66 },
          armFront: { tx: 4.0, ty: -1.8, rot: -44 },
        },
      },
      {
        t: 0.51,
        easing: 'easeOut',
        bones: {
          head: { rot: 9 },
          earBack: { rot: -18 },
          earFront: { rot: 18 },
          hatBounce: { ty: -4.8, rot: 12 },
          neckSway: { ty: -1.8, rot: 24 },
          capeSway: { rot: 34 },
          tail: { rot: -28 },
          prop: { rot: 58 },
        },
      },
      {
        // Beat 2C (t=0.59): Right-flank sweeping arc descent with another playful kick!
        t: 0.59,
        easing: 'easeIn',
        emotion: 'silly_blep',
        bones: {
          hips: { tx: 5.4, ty: -5.8, rot: 16, scaleX: 0.85, scaleY: 1.18 },
          legBack: { ty: -3.8, rot: 22 },
          legFront: { ty: -2.0, rot: -18 },
          torso: { rot: 12 },
          armBack: { tx: -2.6, ty: -1.0, rot: 48 },
          armFront: { tx: 3.4, ty: -1.0, rot: -32 },
          head: { rot: 8 },
          prop: { rot: 42 },
        },
      },
      {
        // Beat 3A (t=0.72): HEAVY MOCHI PANCAKE SPLAT on landing — hat STILL floating overhead!
        t: 0.72,
        easing: 'snap',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: 2.0, ty: 4.8, rot: 4, scaleX: 1.25, scaleY: 0.77 },
          legBack: { ty: 0, rot: -10 },
          legFront: { ty: 0, rot: 10 },
          hatBounce: { ty: -4.4, rot: -10 },
          capeSway: { rot: 26 },
        },
      },
      {
        t: 0.76,
        easing: 'easeOut',
        bones: {
          torso: { rot: 7 },
          armBack: { tx: -1.8, ty: 0.4, rot: 20 },
          armFront: { tx: 2.4, ty: 0.4, rot: -18 },
          head: { rot: 9 },
        },
      },
      {
        // Beat 3B (t=0.84): Elastic upward rebound while hat plops onto crown with crisp bounceOut!
        t: 0.84,
        easing: 'pop',
        bones: {
          hips: { tx: 0, ty: -2.0, rot: -2, scaleX: 0.94, scaleY: 1.07 },
          torso: { rot: -2 },
          head: { rot: -3 },
          armBack: { tx: -1.0, ty: -0.2, rot: 14 },
          armFront: { tx: 1.6, ty: -0.2, rot: -12 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          prop: { rot: 16 },
        },
      },
      {
        t: 0.87,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: 16 },
          earFront: { rot: -14 },
          hatBounce: { ty: 1.4, rot: 10 },
          neckSway: { ty: 1.2, rot: -16 },
          capeSway: { rot: -10 },
          tail: { rot: 28 },
        },
      },
      {
        t: 1,
        easing: 'easeOut',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 4. COUNTER STANCE (Frame-1 Brace -> Coiled Hold -> 1-Beat Parry Lunge!) - */
  {
    id: 'counter_stance',
    name: 'Counter Stance',
    tagline: 'Brace tight, then snap into a Golden Parry strike!',
    icon: 'lorc/sword-clash',
    durationMs: 1250,
    loop: false,
    defaultEmotion: 'focused',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'focused',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Frame-1 Sakurai snap defensive crouch!
        t: 0.08,
        easing: 'snap',
        emotion: 'shield_block',
        bones: {
          hips: { tx: -4.6, ty: 4.4, rot: -10, scaleX: 1.2, scaleY: 0.82 },
          legBack: { ty: 0, rot: -16 },
          legFront: { ty: 0, rot: 16 },
        },
      },
      {
        t: 0.12,
        easing: 'snap',
        bones: {
          torso: { rot: -10 },
          armBack: { tx: -1.6, ty: -0.6, rot: -18 },
          armFront: { tx: 2.6, ty: -1.0, rot: -28 },
          head: { rot: 11 },
          prop: { rot: 40 },
        },
      },
      {
        t: 0.16,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -18 },
          earFront: { rot: -12 },
          hatBounce: { ty: 1.0, rot: -10 },
          neckSway: { ty: 0.6, rot: -12 },
          capeSway: { rot: -12 },
          tail: { rot: -24 },
        },
      },
      {
        // Coiled trembling moving hold storing tension right before release!
        t: 0.27,
        easing: 'easeInOut',
        emotion: 'focused',
        bones: {
          hips: { tx: -5.2, ty: 5.0, rot: -12, scaleX: 1.22, scaleY: 0.8 },
          torso: { rot: -12 },
          head: { rot: 14 },
          armBack: { tx: -1.8, ty: -0.8, rot: -24 },
          armFront: { tx: 2.8, ty: -1.2, rot: -34 },
          legBack: { ty: 0, rot: -18 },
          legFront: { ty: 0, rot: 18 },
          earBack: { rot: -22 },
          earFront: { rot: -14 },
          hatBounce: { ty: 1.2, rot: -12 },
          neckSway: { ty: 0.8, rot: -14 },
          capeSway: { rot: -16 },
          tail: { rot: -28 },
          prop: { rot: 46 },
        },
      },
      {
        // EXPLOSIVE 1-BEAT FORWARD PARRY LUNGE (cleanly inside safe frame bounds!)
        t: 0.36,
        easing: 'snap',
        emotion: 'counter_parry',
        bones: {
          hips: { tx: 6.0, ty: -3.4, rot: 14, scaleX: 0.87, scaleY: 1.16 },
          legBack: { ty: -3.2, rot: 24 },
          legFront: { ty: 0, rot: -18 },
        },
      },
      {
        t: 0.4,
        easing: 'snap',
        bones: {
          torso: { rot: 15 },
          armBack: { tx: -3.2, ty: -1.0, rot: 56 },
          armFront: { tx: 4.0, ty: -1.4, rot: -30 },
          prop: { rot: 48 },
        },
      },
      {
        t: 0.43,
        easing: 'pop',
        bones: {
          head: { rot: -11 },
        },
      },
      {
        // Whipping cape, bandana & airborne hat lag behind the strike!
        t: 0.47,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -24 },
          earFront: { rot: -16 },
          hatBounce: { ty: -3.6, rot: -16 },
          neckSway: { ty: -1.2, rot: 24 },
          capeSway: { rot: 34 },
          tail: { rot: 34 },
        },
      },
      {
        // Long heroic aftermath recovery (64% follow-through: t=0.36 -> 1.00!)
        t: 0.68,
        easing: 'easeOut',
        emotion: 'counter_parry',
        bones: {
          hips: { tx: 4.8, ty: -1.0, rot: 8, scaleX: 0.96, scaleY: 1.04 },
          torso: { rot: 9 },
          head: { rot: -7 },
          armBack: { tx: -2.0, ty: -0.4, rot: 34 },
          armFront: { tx: 3.0, ty: -0.8, rot: -22 },
          legBack: { ty: 0, rot: 12 },
          legFront: { ty: 0, rot: -10 },
          earBack: { rot: -14 },
          earFront: { rot: -8 },
          hatBounce: { ty: -0.8, rot: 8 },
          neckSway: { ty: 0.2, rot: 10 },
          capeSway: { rot: 16 },
          tail: { rot: 18 },
          prop: { rot: 34 },
        },
      },
      {
        t: 0.88,
        easing: 'bounceOut',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
        },
      },
      {
        t: 1,
        easing: 'easeOut',
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 5. MUSCLE FLEX (Asymmetric Pump #1 -> Mega Double-Bicep Chest Puff #2!) - */
  {
    id: 'muscle_flex',
    name: 'Muscle Flex',
    tagline: 'Puff up that mochi chest and flex those mighty paws!',
    icon: 'lorc/fist',
    durationMs: 1350,
    loop: false,
    defaultEmotion: 'confident',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0, scaleX: 1, scaleY: 1 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Frame-1 deep crouch gather
        t: 0.09,
        easing: 'snap',
        emotion: 'focused',
        bones: {
          hips: { tx: 0, ty: 4.2, rot: 0, scaleX: 1.2, scaleY: 0.82 },
          legBack: { ty: 0, rot: -8 },
          legFront: { ty: 0, rot: 8 },
        },
      },
      {
        t: 0.13,
        easing: 'easeOut',
        bones: {
          torso: { rot: 4, scaleX: 0.94, scaleY: 0.92 },
          armBack: { tx: 0.8, ty: 0.8, rot: -18 },
          armFront: { tx: -0.6, ty: 0.8, rot: 18 },
          head: { rot: 6 },
          earBack: { rot: 12 },
          earFront: { rot: 8 },
          hatBounce: { ty: 1.2, rot: 6 },
          neckSway: { ty: 0.8, rot: 6 },
          capeSway: { rot: -8 },
          tail: { rot: -16 },
          prop: { rot: 4 },
        },
      },
      {
        // Pump #1: Asymmetric Left-High Hero Pose!
        t: 0.28,
        easing: 'pop',
        emotion: 'fired_up',
        bones: {
          hips: { tx: -2.4, ty: -3.4, rot: -6, scaleX: 1.06, scaleY: 1.08 },
          legBack: { ty: 0, rot: -8 },
          legFront: { ty: -2.2, rot: 10 },
        },
      },
      {
        t: 0.32,
        easing: 'pop',
        bones: {
          torso: { rot: -7, scaleX: 1.12, scaleY: 1.08 },
          armBack: { tx: -3.8, ty: -2.2, rot: 62 },
          armFront: { tx: 3.4, ty: -0.8, rot: -26 },
          prop: { rot: 36 },
        },
      },
      {
        t: 0.36,
        easing: 'pop',
        bones: {
          head: { rot: -9 },
        },
      },
      {
        t: 0.4,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -18 },
          earFront: { rot: 14 },
          hatBounce: { ty: -3.4, rot: -10 },
          neckSway: { ty: -1.0, rot: 14 },
          capeSway: { rot: 22 },
          tail: { rot: 24 },
        },
      },
      {
        // Quick re-gather squish before the mega double-bicep finale!
        t: 0.5,
        easing: 'snap',
        emotion: 'confident',
        bones: {
          hips: { tx: -0.4, ty: 2.6, rot: -2, scaleX: 1.15, scaleY: 0.87 },
          torso: { rot: -2, scaleX: 1.02, scaleY: 0.96 },
          head: { rot: 2 },
          armBack: { tx: -1.8, ty: 0.2, rot: 28 },
          armFront: { tx: 2.4, ty: 0.2, rot: -20 },
          legFront: { ty: 0, rot: 4 },
          hatBounce: { ty: 0.6, rot: -2 },
          neckSway: { ty: 0.5, rot: -4 },
          capeSway: { rot: 4 },
          tail: { rot: 8 },
          prop: { rot: 26 },
        },
      },
      {
        // Pump #2: MEGA DOUBLE-BICEP CHEST PUFF!
        t: 0.66,
        easing: 'pop',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 1.6, ty: -4.2, rot: 4, scaleX: 1.1, scaleY: 1.09 },
          legBack: { ty: -1.8, rot: 10 },
          legFront: { ty: -1.8, rot: -10 },
        },
      },
      {
        t: 0.7,
        easing: 'pop',
        bones: {
          torso: { rot: -9, scaleX: 1.18, scaleY: 1.12 },
          armBack: { tx: -4.2, ty: -2.4, rot: 66 },
          armFront: { tx: 4.2, ty: -2.4, rot: -48 },
          prop: { rot: 60 },
        },
      },
      {
        t: 0.74,
        easing: 'pop',
        bones: {
          head: { rot: -10 },
          earBack: { rot: -24 },
          earFront: { rot: 20 },
        },
      },
      {
        t: 0.78,
        easing: 'easeOut',
        bones: {
          hatBounce: { ty: -3.8, rot: 12 },
          neckSway: { ty: -1.4, rot: -18 },
          capeSway: { rot: 30 },
          tail: { rot: 32 },
        },
      },
      {
        t: 0.92,
        easing: 'bounceOut',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0, scaleX: 1, scaleY: 1 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
        },
      },
      {
        t: 1,
        easing: 'easeOut',
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0, scaleX: 1, scaleY: 1 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 6. DRAMATIC OOPS (Violent Slip-Arc -> Midair Hat Hover -> Plop & Blush Pop-Up!) */
  {
    id: 'dramatic_oops',
    name: 'Dramatic Oops',
    tagline: 'Whoa-whoa-WHOA—totally meant to do that!',
    icon: 'lorc/uncertainty',
    durationMs: 1200,
    loop: false,
    defaultEmotion: 'mistake_oops',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Beat 1 (t=0.07): Jaunty overconfident step forward right onto a banana peel!
        t: 0.07,
        easing: 'snap',
        emotion: 'confident',
        bones: {
          hips: { tx: 3.0, ty: -1.6, rot: 6, scaleX: 0.95, scaleY: 1.05 },
          torso: { rot: 6 },
          head: { rot: -5 },
          armBack: { tx: -1.0, ty: 0, rot: 16 },
          armFront: { tx: 1.8, ty: 0, rot: -16 },
          legFront: { ty: -2.8, rot: -16 },
          tail: { rot: 14 },
          hatBounce: { ty: -1.0, rot: 5 },
          neckSway: { ty: -0.4, rot: 6 },
          prop: { rot: 20 },
        },
      },
      {
        // Beat 2 (t=0.22): WHOA!! Violent slip-arc sending paws & feet airborne!
        t: 0.22,
        easing: 'snap',
        emotion: 'mistake_oops',
        bones: {
          hips: { tx: -5.4, ty: -4.2, rot: -20, scaleX: 0.87, scaleY: 1.15 },
          legBack: { ty: -3.2, rot: -24 },
          legFront: { ty: -4.8, rot: -40 },
        },
      },
      {
        t: 0.26,
        easing: 'pop',
        bones: {
          torso: { rot: -16 },
          armBack: { tx: -3.6, ty: -1.8, rot: 72 },
          armFront: { tx: 3.8, ty: -1.6, rot: -44 },
          prop: { rot: 62 },
        },
      },
      {
        t: 0.3,
        easing: 'pop',
        bones: {
          head: { rot: -15 },
          earBack: { rot: 24 },
          earFront: { rot: -22 },
          hatBounce: { ty: -6.0, rot: -22 },
          neckSway: { ty: -2.0, rot: 26 },
          capeSway: { rot: 34 },
          tail: { rot: -36 },
        },
      },
      {
        // Beat 3 (t=0.45): Counter-wobble splat catching balance while hat is STILL falling!
        t: 0.45,
        easing: 'snap',
        emotion: 'urgent_sweat',
        bones: {
          hips: { tx: 4.0, ty: 4.2, rot: 15, scaleX: 1.22, scaleY: 0.8 },
          legBack: { ty: 0, rot: 18 },
          legFront: { ty: 0, rot: 10 },
          hatBounce: { ty: -3.8, rot: 14 },
        },
      },
      {
        t: 0.49,
        easing: 'easeOut',
        bones: {
          torso: { rot: 14 },
          armBack: { tx: -1.2, ty: 0.6, rot: -26 },
          armFront: { tx: 1.8, ty: 0.6, rot: 32 },
          head: { rot: 12 },
          prop: { rot: 16 },
        },
      },
      {
        // Beat 4 (t=0.56): Delayed hat plop-down onto crown with crisp bounceOut!
        t: 0.56,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: -18 },
          earFront: { rot: 20 },
          hatBounce: { ty: 1.2, rot: -8 },
          neckSway: { ty: 1.0, rot: -18 },
          capeSway: { rot: -16 },
          tail: { rot: 32 },
        },
      },
      {
        // Beat 5A (t=0.67): Snappy upright sheepish pop-up & blush wave ("totally meant to do that!")
        t: 0.67,
        easing: 'pop',
        emotion: 'pet_blush',
        bones: {
          hips: { tx: -1.8, ty: -1.6, rot: -6, scaleX: 0.96, scaleY: 1.05 },
          torso: { rot: -6 },
          head: { rot: 12 },
          armBack: { tx: -0.8, ty: 0, rot: 14 },
          armFront: { tx: 2.8, ty: -1.2, rot: -28 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: -1.4, rot: -8 },
          earBack: { rot: 14 },
          earFront: { rot: 10 },
          hatBounce: { ty: -1.6, rot: 6 },
          neckSway: { ty: -0.4, rot: 10 },
          capeSway: { rot: 10 },
          tail: { rot: -18 },
          prop: { rot: 36 },
        },
      },
      {
        // Beat 5B (t=0.80): Adorable opposite blush-wiggle & silly blep grin!
        t: 0.8,
        easing: 'easeInOut',
        emotion: 'silly_blep',
        bones: {
          hips: { tx: 1.8, ty: 1.8, rot: 5, scaleX: 1.09, scaleY: 0.92 },
          torso: { rot: 5 },
          head: { rot: -10 },
          armBack: { tx: -1.4, ty: -0.4, rot: 26 },
          armFront: { tx: 2.4, ty: -0.6, rot: -20 },
          legBack: { ty: -1.2, rot: 8 },
          legFront: { ty: 0, rot: 0 },
          earBack: { rot: -10 },
          earFront: { rot: 14 },
          hatBounce: { ty: 0.8, rot: -6 },
          neckSway: { ty: 0.4, rot: -10 },
          capeSway: { rot: -8 },
          tail: { rot: 22 },
          prop: { rot: 26 },
        },
      },
      {
        t: 1,
        easing: 'bounceOut',
        emotion: 'silly_blep',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 7. HERO BOW (Grand Sweep -> Deep Curved Bow & Moving Hold -> Proud Pop!) */
  {
    id: 'hero_bow',
    name: 'Hero Bow',
    tagline: 'Thank you, thank you — hold the applause.',
    icon: 'lorc/crown',
    durationMs: 1350,
    loop: false,
    defaultEmotion: 'victory_proud',
    free: true,
    keyframes: [
      {
        t: 0,
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { ty: 0, rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
      {
        // Grand proud sweeping arm flourish!
        t: 0.16,
        easing: 'snap',
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: -3.2, rot: -3, scaleX: 0.9, scaleY: 1.12 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: -1.4, rot: -6 },
        },
      },
      {
        t: 0.2,
        easing: 'pop',
        bones: {
          torso: { rot: -5 },
          armBack: { tx: -3.2, ty: -1.0, rot: 48 },
          armFront: { tx: 3.6, ty: -1.0, rot: -36 },
          prop: { rot: 46 },
        },
      },
      {
        t: 0.24,
        easing: 'easeOut',
        bones: {
          head: { ty: -0.6, rot: -8 },
          earBack: { rot: -12 },
          earFront: { rot: -6 },
          hatBounce: { ty: -2.4, rot: -7 },
          neckSway: { ty: -0.6, rot: -10 },
          capeSway: { rot: 18 },
          tail: { rot: 18 },
        },
      },
      {
        // Deep gracious curved bow!
        t: 0.44,
        easing: 'easeInOut',
        emotion: 'grace_relief',
        bones: {
          hips: { tx: 1.4, ty: 4.4, rot: 8, scaleX: 1.14, scaleY: 0.87 },
          legBack: { ty: 0, rot: -8 },
          legFront: { ty: 0, rot: 10 },
        },
      },
      {
        t: 0.48,
        easing: 'easeInOut',
        bones: {
          torso: { rot: 18 },
          armBack: { tx: -1.0, ty: 0.6, rot: -24 },
          armFront: { tx: 2.2, ty: 0.8, rot: 32 },
          prop: { rot: 18 },
        },
      },
      {
        t: 0.52,
        easing: 'easeOut',
        bones: {
          head: { ty: 2.8, rot: 18 },
        },
      },
      {
        // Flowing cape & bandana sweep gracefully over the bow!
        t: 0.56,
        easing: 'easeOut',
        bones: {
          earBack: { rot: 14 },
          earFront: { rot: 18 },
          hatBounce: { ty: -1.2, rot: 15 },
          neckSway: { ty: 1.0, rot: 22 },
          capeSway: { rot: 32 },
          tail: { rot: 28 },
        },
      },
      {
        // Poised Disney Moving Hold deepening gently at the bottom of the bow
        t: 0.68,
        easing: 'easeInOut',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 1.6, ty: 4.6, rot: 9, scaleX: 1.15, scaleY: 0.86 },
          torso: { rot: 19 },
          head: { ty: 3.0, rot: 19 },
          armBack: { tx: -1.0, ty: 0.8, rot: -26 },
          armFront: { tx: 2.4, ty: 1.0, rot: 34 },
          earBack: { rot: 12 },
          earFront: { rot: 16 },
          hatBounce: { ty: -0.4, rot: 12 },
          neckSway: { ty: 0.8, rot: 16 },
          capeSway: { rot: 22 },
          tail: { rot: 22 },
          prop: { rot: 14 },
        },
      },
      {
        // Snappy proud pop-up with lagged head & hat bounce!
        t: 0.84,
        easing: 'pop',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 0, ty: -2.6, rot: -3, scaleX: 0.93, scaleY: 1.09 },
          torso: { rot: -4 },
          armBack: { tx: -1.8, ty: -0.4, rot: 22 },
          armFront: { tx: 2.6, ty: -0.4, rot: -22 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          prop: { rot: 28 },
        },
      },
      {
        t: 0.9,
        easing: 'easeOut',
        bones: {
          head: { ty: 0, rot: -6 },
          earBack: { rot: -10 },
          earFront: { rot: -6 },
          hatBounce: { ty: -2.6, rot: -8 },
          neckSway: { ty: -0.8, rot: -10 },
          capeSway: { rot: 10 },
          tail: { rot: 12 },
        },
      },
      {
        t: 1,
        easing: 'bounceOut',
        emotion: 'victory_proud',
        bones: {
          hips: { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 },
          torso: { rot: 0 },
          head: { ty: 0, rot: 0 },
          armBack: { tx: 0, ty: 0, rot: 0 },
          armFront: { tx: 0, ty: 0, rot: 0 },
          legBack: { ty: 0, rot: 0 },
          legFront: { ty: 0, rot: 0 },
          tail: { rot: 0 },
          earBack: { rot: 0 },
          earFront: { rot: 0 },
          hatBounce: { ty: 0, rot: 0 },
          neckSway: { ty: 0, rot: 0 },
          capeSway: { rot: 0 },
          prop: { rot: 0 },
        },
      },
    ],
  },

  /* 8. BOUNCY VIBE (Looping 130 BPM Syncopated Groove w/ Lagged Head-Bob!) - */
  {
    id: 'bouncy_vibe',
    name: 'Bouncy Vibe',
    tagline: 'Pure 130 BPM cozy mochi lobby head-bob energy.',
    icon: 'delapouite/drum',
    durationMs: 1050,
    loop: true,
    defaultEmotion: 'confident',
    free: true,
    keyframes: [
      {
        // Beat 1 (t=0.00): Grounded left squish + right foot micro-tap; exact seamless wrap!
        t: 0,
        emotion: 'confident',
        bones: {
          hips: { tx: -2.2, ty: 3.4, rot: -5, scaleX: 1.16, scaleY: 0.86 },
          legBack: { ty: 0, rot: 5 },
          legFront: { ty: -2.4, rot: -10 },
          torso: { rot: -3 },
          armBack: { tx: -1.2, ty: 0, rot: 18 },
          armFront: { tx: 1.6, ty: 0, rot: -12 },
          head: { rot: 4 },
          earBack: { rot: 6 },
          earFront: { rot: 4 },
          hatBounce: { ty: -0.6, rot: -4 },
          neckSway: { ty: -0.2, rot: -6 },
          capeSway: { rot: 6 },
          tail: { rot: -10 },
          prop: { rot: 18 },
        },
      },
      {
        t: 0.04,
        easing: 'easeOut',
        bones: {
          torso: { rot: -6 },
          armBack: { tx: -1.4, ty: 0.2, rot: 22 },
          armFront: { tx: 1.2, ty: 0.4, rot: -6 },
        },
      },
      {
        t: 0.07,
        easing: 'easeOut',
        bones: {
          head: { rot: 8 },
        },
      },
      {
        t: 0.11,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: 14 },
          earFront: { rot: 8 },
          hatBounce: { ty: 1.2, rot: -7 },
          neckSway: { ty: 0.8, rot: -12 },
          capeSway: { rot: -6 },
          tail: { rot: -20 },
          prop: { rot: 12 },
        },
      },
      {
        // Beat 2 (t=0.25): Punchy upbeat stretch pop!
        t: 0.25,
        easing: 'pop',
        emotion: 'ecstatic_joy',
        bones: {
          hips: { tx: 0, ty: -3.6, rot: 2, scaleX: 0.9, scaleY: 1.12 },
          legBack: { ty: -0.8, rot: -6 },
          legFront: { ty: -0.8, rot: 6 },
        },
      },
      {
        t: 0.29,
        easing: 'pop',
        bones: {
          torso: { rot: 3 },
          armBack: { tx: -2.4, ty: -0.8, rot: 36 },
          armFront: { tx: 2.8, ty: -0.8, rot: -28 },
        },
      },
      {
        t: 0.32,
        easing: 'pop',
        bones: {
          head: { rot: -7 },
        },
      },
      {
        t: 0.36,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -14 },
          earFront: { rot: -8 },
          hatBounce: { ty: -3.2, rot: 7 },
          neckSway: { ty: -1.2, rot: 14 },
          capeSway: { rot: 18 },
          tail: { rot: 18 },
          prop: { rot: 34 },
        },
      },
      {
        // Beat 3 (t=0.50): Grounded right squish + asymmetric shoulder dip + left foot micro-tap!
        t: 0.5,
        easing: 'bounceOut',
        emotion: 'silly_blep',
        bones: {
          hips: { tx: 2.2, ty: 3.4, rot: 5, scaleX: 1.16, scaleY: 0.86 },
          legBack: { ty: -2.4, rot: 10 },
          legFront: { ty: 0, rot: -5 },
        },
      },
      {
        t: 0.54,
        easing: 'easeOut',
        bones: {
          torso: { rot: 6 },
          armBack: { tx: -0.6, ty: 0.4, rot: -10 },
          armFront: { tx: 2.6, ty: -0.6, rot: -24 },
        },
      },
      {
        t: 0.57,
        easing: 'easeOut',
        bones: {
          head: { rot: -8 },
        },
      },
      {
        t: 0.61,
        easing: 'bounceOut',
        bones: {
          earBack: { rot: 8 },
          earFront: { rot: 14 },
          hatBounce: { ty: 1.2, rot: 7 },
          neckSway: { ty: 0.8, rot: 12 },
          capeSway: { rot: -6 },
          tail: { rot: 22 },
          prop: { rot: 30 },
        },
      },
      {
        // Beat 4 (t=0.75): Second punchy upbeat stretch pop!
        t: 0.75,
        easing: 'pop',
        emotion: 'confident',
        bones: {
          hips: { tx: 0, ty: -3.4, rot: -2, scaleX: 0.91, scaleY: 1.11 },
          legBack: { ty: -0.8, rot: 6 },
          legFront: { ty: -0.8, rot: -6 },
        },
      },
      {
        t: 0.79,
        easing: 'pop',
        bones: {
          torso: { rot: -3 },
          armBack: { tx: -2.0, ty: -0.6, rot: 28 },
          armFront: { tx: 2.6, ty: -0.6, rot: -22 },
        },
      },
      {
        t: 0.82,
        easing: 'pop',
        bones: {
          head: { rot: 7 },
        },
      },
      {
        t: 0.86,
        easing: 'easeOut',
        bones: {
          earBack: { rot: -8 },
          earFront: { rot: -15 },
          hatBounce: { ty: -3.0, rot: -7 },
          neckSway: { ty: -1.1, rot: -14 },
          capeSway: { rot: 16 },
          tail: { rot: -16 },
          prop: { rot: 28 },
        },
      },
      {
        // Exact seamless loop-seam match with t=0 across all 14 bones!
        t: 1,
        easing: 'bounceOut',
        emotion: 'confident',
        bones: {
          hips: { tx: -2.2, ty: 3.4, rot: -5, scaleX: 1.16, scaleY: 0.86 },
          legBack: { ty: 0, rot: 5 },
          legFront: { ty: -2.4, rot: -10 },
          torso: { rot: -3 },
          armBack: { tx: -1.2, ty: 0, rot: 18 },
          armFront: { tx: 1.6, ty: 0, rot: -12 },
          head: { rot: 4 },
          earBack: { rot: 6 },
          earFront: { rot: 4 },
          hatBounce: { ty: -0.6, rot: -4 },
          neckSway: { ty: -0.2, rot: -6 },
          capeSway: { rot: 6 },
          tail: { rot: -10 },
          prop: { rot: 18 },
        },
      },
    ],
  },
];

export const EMOTES_BY_ID: Readonly<Record<string, EmoteDef>> = Object.fromEntries(
  EMOTES.map((emote) => [emote.id, emote])
);
