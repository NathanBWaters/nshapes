import type { PlayerStats } from '@/types';
import { ROUND_REQUIREMENTS, getEndlessRoundRequirement } from '@/utils/gameConfig';

interface RoundRequirement {
  targetScore: number;
  time: number;
}

export const getRunRoundRequirement = (round: number): RoundRequirement => {
  if (round > ROUND_REQUIREMENTS.length) {
    return getEndlessRoundRequirement(round);
  }
  return ROUND_REQUIREMENTS.find(r => r.round === round) || { targetScore: 3, time: 60 };
};

export const getMaxRoundTime = (round: number, totalStats: PlayerStats): number =>
  getRunRoundRequirement(round).time + (totalStats.startingTime || 0);
