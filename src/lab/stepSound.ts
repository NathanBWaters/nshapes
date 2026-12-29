/** What each step of a Set sounds like: one cue for one meaning, so a heart, a second and a coin can be told apart with closed eyes. */
import type { CueName } from '@/audio/types';
import { landsOf } from './story';
import type { ChainStep } from './types';

export interface StepCue { cue: CueName; amount?: number; pops?: true }

const CUE: Record<ChainStep['sound'], (step: ChainStep) => CueName | null> = {
  match: () => null,
  blast: () => 'blast',
  fire: () => 'fire',
  laser: () => 'laser',
  ricochet: () => 'ricochet',
  link: s => (s.damageDelta > 0 ? 'linksSnapped' : 'link'),
  coin: () => 'coins',
  rainbow: () => 'rainbow',
  clarity: () => 'clarity',
  shield: () => 'shield',
  drum: () => 'warDrum',
  // The same bell twice: it happens again.
  echo: () => 'doubled',
  holo: () => 'twinkle',
  luck: () => 'twinkle',
  anvil: () => 'parry',
  // The hero calls out (`band.fighterCall`).
  fighter: () => null,
  heal: () => 'heal',
  time: () => 'timeGain',
  pinata: () => 'pinata',
  pinataBreak: () => 'pinataBreak',
  grow: () => 'boonGain',
  stamp: () => 'armed',
  free: () => 'charged',
  // The number's own ladder is the sound of a multiplier.
  boost: () => null,
  price: () => 'sour',
  crit: s => (s.isSuperCrit ? 'perfectParry' : 'parry'),
};

export const stepCues = (step: ChainStep, isLast: boolean): StepCue[] => {
  const cue = CUE[step.sound](step);
  const cues: StepCue[] = cue ? [{ cue, ...(cue === 'coins' ? { amount: Math.max(2, step.coinsDelta || 4) } : {}), ...(cue === 'blast' || cue === 'fire' ? { pops: true as const } : {}) }] : [];
  // A hit that was built up in beats is heard when it lands. The last one of a Set has the big slam.
  if (step.kind === 'boost' && landsOf(step) > 0 && !isLast) cues.push({ cue: 'multSlam', amount: 0 });
  return cues;
};
