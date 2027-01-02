/**
 * Who was who on this climb: every climber gets one title and one line of what they did, on the summit screen and on
 * the group photo. A title is earned by the thing you did most of, next to a good climb (`good`), so a team of four
 * reads as four different people and one player still gets a name for the way they played.
 */
import type { IconName } from '@/components/Icon';
import type { WardrobeLoadout } from '@/rig/types';
import type { CharacterName } from '@/types';
import type { LabRunState } from './types';

export type CrewStats = Partial<LabRunState['stats']> & { coinsEarned?: number };

export interface CrewClimber {
  id: string;
  name: string;
  hero: CharacterName;
  isLocal: boolean;
  color: string;
  wardrobe?: WardrobeLoadout;
  stats: CrewStats;
}

export interface CrewStory extends CrewClimber {
  titleId: string;
  title: string;
  icon: IconName;
  accent: string;
  line: string;
}

interface Title {
  id: string;
  title: string;
  icon: IconName;
  accent: string;
  /** About 1 for a climb that is good at this, 2 for a wild one, 0 when it does not fit. */
  score: (s: CrewStats, team: readonly CrewStats[]) => number;
  line: (s: CrewStats, team: readonly CrewStats[]) => string;
}

const n = (v: number | undefined): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0);
const num = (v: number | undefined): string => Math.round(n(v)).toLocaleString('en-US');
const count = (v: number | undefined, one: string, many = `${one}s`): string => `${num(v)} ${Math.round(n(v)) === 1 ? one : many}`;
const damageShare = (s: CrewStats, team: readonly CrewStats[]): number =>
  n(s.totalDamage) / Math.max(1, team.reduce((sum, t) => sum + n(t.totalDamage), 0));
/** `good` is what the best quarter of climbs reach (bot climbs with every hero, 2026-12-24). */
const upTo = (v: number | undefined, good: number): number => Math.min(2.5, n(v) / good);

const TITLES: readonly Title[] = [
  { id: 'heavy', title: 'Heavy Lifter', icon: 'lorc/fist', accent: '#9A3412', score: (s, team) => (team.length > 1 ? damageShare(s, team) * team.length * 0.95 : 0), line: (s, team) => `Did ${Math.round(damageShare(s, team) * 100)}% of the team's damage` },
  { id: 'big-hit', title: 'Big Hitter', icon: 'lorc/fireball', accent: '#B91C1C', score: s => upTo(s.biggestChainDamage, 2100), line: s => (s.bestSet ? `One Match hit ${s.bestSet.foe} for ${num(s.bestSet.damage)}` : `One Match did ${num(s.biggestChainDamage)} damage`) },
  { id: 'blast', title: 'The Bomber', icon: 'lorc/bright-explosion', accent: '#C2410C', score: s => upTo(s.totalBlasts, 41), line: s => `Triggered ${count(s.totalBlasts, 'Blast')}` },
  { id: 'laser', title: 'Laser Show', icon: 'lorc/laser-blast', accent: '#0284C7', score: s => upTo(s.totalLasers, 37), line: s => `Fired ${count(s.totalLasers, 'Laser')}` },
  { id: 'bounce', title: 'Trick Shot', icon: 'lorc/bouncing-sword', accent: '#4F46E5', score: s => upTo(s.totalRicochets, 16), line: s => `Hit with ${count(s.totalRicochets, 'Bounce')}` },
  { id: 'echo', title: 'Double Trouble', icon: 'lorc/echo-ripples', accent: '#6D28D9', score: s => upTo(s.totalEchoes, 10), line: s => `Made ${count(s.totalEchoes, 'Match', 'Matches')} hit twice with Echo` },
  { id: 'link', title: 'Chain Master', icon: 'lorc/linked-rings', accent: '#0F766E', score: s => upTo(s.totalLinksSnapped, 23), line: s => `Popped ${count(s.totalLinksSnapped, 'Link')}` },
  { id: 'crit', title: 'Lucky Star', icon: 'lorc/clover', accent: '#15803D', score: s => upTo(s.totalCrits, 43), line: s => `Landed ${count(s.totalCrits, 'Crit')}` },
  { id: 'heal', title: 'The Healer', icon: 'skoll/hearts', accent: '#BE123C', score: s => upTo(s.totalHeals, 4), line: s => `Won back ${count(s.totalHeals, 'heart')}` },
  { id: 'coins', title: 'Moneybags', icon: 'lorc/crown-coin', accent: '#A16207', score: s => upTo(s.coinsEarned, 1000), line: s => `Earned ${count(s.coinsEarned, 'coin')}` },
  { id: 'chest', title: 'Treasure Hunter', icon: 'delapouite/mimic-chest', accent: '#92400E', score: s => (n(s.chestsOpened) >= 3 ? upTo(s.chestsOpened, 4.5) : 0), line: s => `Found ${count(s.chestsOpened, 'treasure chest')}` },
  { id: 'fast', title: 'Quick Paws', icon: 'lorc/power-lightning', accent: '#CA8A04', score: s => (n(s.fastestFindMs) > 0 ? Math.min(1.8, 1500 / n(s.fastestFindMs)) : 0), line: s => `Found a Match in ${(n(s.fastestFindMs) / 1000).toFixed(1)} seconds` },
  { id: 'clean', title: 'Never Wrong', icon: 'lorc/checked-shield', accent: '#15803D', score: s => (s.mistakes === 0 && n(s.totalMatches) >= 15 ? 1.15 : 0), line: s => `${count(s.totalMatches, 'Match', 'Matches')} and not one mistake` },
  { id: 'brave', title: 'Brave Guesser', icon: 'lorc/drama-masks', accent: '#C026D3', score: s => (n(s.mistakes) >= 6 ? upTo(s.mistakes, 8) : 0), line: s => `Guessed wrong ${num(s.mistakes)} times and kept climbing` },
];

const CLIMBER: Title = { id: 'climber', title: 'Mountain Goat', icon: 'lorc/mountaintop', accent: '#334155', score: () => 0.2, line: s => `Climbed ${count(s.floorsCleared, 'floor')} and found ${count(s.totalMatches, 'Match', 'Matches')}` };

/** One title each, no title twice: the clearest match goes first. */
export function crewStories(crew: readonly CrewClimber[]): CrewStory[] {
  const team = crew.map(c => c.stats);
  const wants = crew.flatMap((c, i) => TITLES.map(t => ({ i, t, score: t.score(c.stats, team) }))).filter(w => w.score > 0.2).sort((a, b) => b.score - a.score || a.i - b.i);
  const got = new Map<number, Title>(), taken = new Set<string>();
  for (const { i, t } of wants) {
    if (got.has(i) || taken.has(t.id)) continue;
    got.set(i, t);
    taken.add(t.id);
  }
  return crew.map((c, i) => {
    const t = got.get(i) ?? CLIMBER;
    return { ...c, titleId: t.id, title: t.title, icon: t.icon, accent: t.accent, line: t.line(c.stats, team) };
  });
}
