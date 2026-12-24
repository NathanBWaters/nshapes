import type { ImageSourcePropType } from 'react-native';
import type { EmoteDef, RigCharacterId, RigEmotionId } from '@/rig/types';

/** The painted pieces a paper hero is pinned together from. */
export const HERO_PARTS = ['tail', 'torso', 'footL', 'footR', 'armL', 'armR', 'earL', 'earR', 'head', 'nose'] as const;
export type HeroPartKey = (typeof HERO_PARTS)[number];

export interface HeroPart {
  src: ImageSourcePropType;
  /** [x, y, width, height] in the rig's 0..100 space. */
  box: readonly [number, number, number, number];
  /** Where the piece is pinned, and the point furthest from the pin (the paw of an arm). */
  joint: readonly [number, number];
  tip: readonly [number, number];
  /** The white die-cut edge: the piece's outline, grown and filled flat, `rimPad` wider on every side. */
  rim?: ImageSourcePropType;
  rimPad?: number;
}

export type HeroKit = Partial<Record<HeroPartKey, HeroPart>> & Record<'torso' | 'head' | 'footL' | 'footR' | 'armL' | 'armR', HeroPart>;
export type HeroKitTable = Readonly<Record<RigCharacterId, HeroKit>>;

export interface EyeSpot { x: number; y: number; rx: number; ry: number; }

export type MouthKind =
  | 'cat' | 'smile' | 'smirk' | 'wavy' | 'flat' | 'frown' | 'wobble' | 'grit'
  | 'open' | 'big' | 'o' | 'yawn' | 'blep' | 'none';

export type EyeKind = 'open' | 'happy' | 'shut' | 'wince' | 'dizzy';

/** What the face does for one emotion. Lids are 0 (wide open) to 1 (closed). */
export interface Expression {
  eye: EyeKind;
  /** Added to the hero's own resting lid. */
  lid: number;
  /** Lower lid pushed up by a smile. */
  low: number;
  /** Lid and brow slant in degrees. Positive is cross, negative is worried. */
  slant: number;
  pupil: number;
  spark?: 'star' | 'heart';
  browLift: number;
  mouth: MouthKind | 'home';
  open: number;
  cheek: number;
  tear?: boolean;
}

export interface HeroFace {
  eyes: readonly [EyeSpot, EyeSpot];
  /** Iris size as a share of the eye, per eye (the platypus has one tiny pupil). */
  iris: readonly [number, number];
  irisColor: string;
  /** Resting upper lid of each eye, 0..1. */
  lid: readonly [number, number];
  lidColor: string;
  slant: number;
  /** Where the eyes look when nothing is going on. */
  gaze: readonly [number, number];
  brows?: { kind: 'dab' | 'stroke'; color: string; at: readonly [readonly [number, number, number], readonly [number, number, number]] };
  mouth: { x: number; y: number; w: number; home: MouthKind; open: number };
  cheeks: readonly [readonly [number, number], readonly [number, number]];
  cheekColor: string;
  lashes?: boolean;
  whiskers?: boolean;
  teeth?: 'fang' | 'buck';
  /** Birds and the platypus open a painted lower bill instead of a mouth. */
  billColor?: string;
}

/** How a hero carries itself. Multipliers on shared motion, so one engine plays fifteen characters. */
export interface HeroSoul {
  /** One line of who they are. Shown in the Style Store. */
  creed: string;
  /** Speed of everything they do. */
  tempo: number;
  /** Size of hops and squashes. */
  bounce: number;
  /** Spring of ears, tail, arms and hat: higher settles sooner. */
  snap: number;
  /** 0 = dead straight sway, 1 = big lazy sway. */
  sway: number;
  tailHz: number;
  tailDeg: number;
  earDeg: number;
  breathMs: number;
  /** Seconds between looks around, and between blinks. */
  lookEvery: number;
  blinkEvery: number;
  /** Seconds between signature acts. */
  actEvery: number;
  restEmotion?: RigEmotionId;
  acts: readonly EmoteDef[];
  /** This hero's own way of reacting, in place of the shared one. */
  reactions?: Partial<Record<string, EmoteDef>>;
}
