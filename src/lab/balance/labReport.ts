/** The balance report: what is measured, in the order somebody (or an agent) who wants to change something needs it. */
import {
  clearRate,
  economyOf,
  heroTable,
  lateFights,
  scoreOf,
  summarizeFights,
  type ChoiceRow,
  type FightSummary,
  type Goal,
  type HeroRow,
  type HeroTrial,
  type LabClimbRow,
  type MoneyRow,
} from './goals';
import { labDifficulty } from '../difficulty';
import type { LabDifficultyId } from '../types';
import type { RealFight } from './realFights';
import type { ItemVerdict, ItemWorth } from './shopExperiment';
import { geoMean, median, quantile, share, type Estimate } from './stats';
import { PLAY_STYLES } from './styles';

interface FloorRow extends FightSummary {
  floor: number;
}

interface StyleRow {
  style: string;
  label: string;
  difficulty: string;
  clear: Estimate;
  fights: FightSummary;
  floors: FloorRow[];
  money: MoneyRow[];
}

interface RealRow {
  floor: number;
  fights: number;
  players: number;
  won: number;
  power: number;
  powerToday: number;
  simPower: number;
}

export interface LabReport {
  version: string;
  era: string;
  size: string;
  seconds: number;
  score: number;
  goals: Goal[];
  styles: StyleRow[];
  heroes: HeroRow[];
  items: ItemWorth[];
  trialClimbs: number;
  choice: { floor: number; median: number; p90: number }[];
  real: { note: string; since: string; rows: RealRow[] }[];
}

export interface LabReportInput {
  version: string;
  era: string;
  size: string;
  seconds: number;
  goals: Goal[];
  climbs: readonly LabClimbRow[];
  items: ItemWorth[];
  trialClimbs: number;
  choices: readonly ChoiceRow[];
  heroTrials: readonly HeroTrial[];
  real: readonly RealFight[];
  realNote: string;
}

const FLOORS = [1, 2, 3, 4, 5, 6];
const tidy = (x: number): number => Math.round(x * 1000) / 1000;
/** Rounds every number in the report, so that two of them differ only where something changed. */
const tidyAll = <T,>(value: T): T => JSON.parse(JSON.stringify(value, (_k, v) => (typeof v === 'number' ? tidy(v) : v)));

/** Real fights by the versions people were on: each patch is its own game. */
const realGroups = (fights: readonly RealFight[], climbs: readonly LabClimbRow[], note: string): LabReport['real'] => {
  const typical = climbs.filter(c => c.style === 'typical' && c.difficulty === 'standard').flatMap(c => c.floors);
  const versions = [...new Set(fights.map(f => f.version))].sort((a, b) => b - a);
  const edges = [500, 492, 484].filter(v => versions.some(x => x >= v));
  let until = Infinity;
  return edges
    .map(from => {
      const group = fights.filter(f => f.version >= from && f.version < until && f.first && f.difficulty === 'standard');
      const since = until === Infinity ? `v0.1.${from} and later` : `v0.1.${from} to v0.1.${until - 1}`;
      until = from;
      const rows = FLOORS.map(floor => {
        const mine = group.filter(f => f.floor === floor);
        return {
          floor,
          fights: mine.length,
          players: new Set(mine.map(f => f.player)).size,
          won: share(mine.filter(f => f.won).length, mine.length).value,
          power: geoMean(mine.map(f => f.power)).value,
          powerToday: geoMean(mine.map(f => f.powerToday)).value,
          simPower: geoMean(typical.filter(f => f.floor === floor).map(f => f.power)).value,
        };
      }).filter(r => r.fights > 0);
      return { note, since, rows };
    })
    .filter(g => g.rows.length > 0);
};

export const buildLabReport = (input: LabReportInput): LabReport => {
  const { climbs, items } = input;
  const styles: StyleRow[] = [];
  for (const difficulty of ['relaxed', 'standard', 'challenging', 'big_brain']) {
    for (const style of PLAY_STYLES) {
      const mine = climbs.filter(c => c.difficulty === difficulty && c.style === style.id);
      if (mine.length === 0) continue;
      const fights = mine.flatMap(c => c.floors);
      styles.push({
        style: style.id,
        label: style.label,
        difficulty,
        clear: clearRate(mine),
        fights: summarizeFights(lateFights(mine)),
        floors: FLOORS.map(floor => ({ floor, ...summarizeFights(fights.filter(f => f.floor === floor)) })),
        money: economyOf(mine),
      });
    }
  }
  return tidyAll({
    version: input.version,
    era: input.era,
    size: input.size,
    seconds: input.seconds,
    score: scoreOf(input.goals),
    goals: input.goals,
    styles,
    heroes: heroTable(climbs.filter(c => c.difficulty === 'standard' && (c.style === 'typical' || c.style === 'planner')), input.heroTrials),
    items: [...items].sort((a, b) => b.off - a.off),
    trialClimbs: input.trialClimbs,
    choice: FLOORS.map(floor => input.choices.filter(c => c.floor === floor).map(c => c.ratio))
      .map((ratios, i) => ({ floor: i + 1, median: median(ratios), p90: quantile(ratios, 0.9) }))
      .filter(c => c.median > 0),
    real: realGroups(input.real, climbs, input.realNote),
  });
};

const MARK = { good: '✅', close: '🟡', off: '❌' } as const;
const pct = (x: number): string => `${Math.round(100 * x)}%`;
const signed = (x: number): string => `${x >= 0 ? '+' : '−'}${Math.abs(Math.round(100 * x))}%`;
const spread = (e: Estimate): string => `${pct(e.value)} (${pct(e.low)}–${pct(e.high)})`;
const table = (head: readonly string[], rows: readonly (readonly (string | number)[])[]): string[] => [
  `| ${head.join(' | ')} |`,
  `|${head.map((_, i) => (i === 0 ? '---' : '---:')).join('|')}|`,
  ...rows.map(r => `| ${r.join(' | ')} |`),
];

const VERDICT_NOTES: Record<Exclude<ItemVerdict, 'fine' | 'unsure'>, string> = {
  'auto-buy': 'Worth buying whatever you play, so there is nothing to decide. Give them a price that hurts the wrong build, or make them ask for something.',
  runaway: 'One of these wins the climb by itself.',
  dead: 'You could not tell whether you own one, even in the build they are for.',
  hurts: 'Make you weaker, even where they fit best. A bug, or a card nobody should buy.',
  'pays elsewhere': 'Give hearts, coins, Rolls or Luck, which this measure does not see: judge them by hand.',
  'asks for a feat': 'Pay for Sets made in a certain order. The simulated player never aims for one, so this says nothing about them.',
  'needs a build': 'Worth a lot in the right build and nothing in the wrong one. This is what a good card looks like.',
};

const itemRow = (i: ItemWorth): (string | number)[] => [
  i.name,
  `${signed(i.off)} ±${Math.round(196 * i.offErr)}`,
  `${signed(i.fit)} ±${Math.round(196 * i.fitErr)}`,
  '★'.repeat(i.rarity),
  i.price || '–',
  i.hasPrice ? 'yes' : '',
  i.fights,
];
const ITEM_HEAD = ['Item', 'Wrong build', 'Right build', 'Rarity', 'Coins', 'Red line', 'Fights'];

const goalRows = (report: LabReport, previous?: LabReport): string[][] =>
  report.goals.map(g => {
    const before = previous?.goals.find(p => p.id === g.id);
    const was = before && Math.abs(before.value - g.value) >= 0.005 ? `${MARK[before.verdict]} ${before.now}` : '';
    return [`${MARK[g.verdict]} ${g.title}`, g.now, g.target, was];
  });

const styleRows = (rows: readonly StyleRow[]): (string | number)[][] =>
  rows.map(s => [
    s.label,
    spread(s.clear),
    s.fights.power.value.toFixed(2),
    pct(s.fights.clockLeft),
    pct(s.fights.blowouts.value),
    ...s.floors.map(f => (f.won.n > 0 ? `${pct(f.won.value)} · ${pct(f.clockLeft)}` : '–')),
  ]);
const STYLE_HEAD = ['Player', 'Clears', 'Power', 'Clock left', 'Blowouts', ...FLOORS.map(f => `F${f} won · left`)];

export const reportToMarkdown = (report: LabReport, previous?: LabReport): string => {
  const standard = report.styles.filter(s => s.difficulty === 'standard');
  const lines: string[] = [
    '# Balance lab',
    '',
    `v${report.version}, era ${report.era}. **${report.score} of 100.** Written by \`npm run balance -- --write\`; what it measures and why: [the design](../plans/2026-12-30-balance-lab-design.md).`,
    '',
    '**Power** is the share of the foe\'s health taken over the share of the clock used: 1 is a win on the last second, 1.25 a win with 20% of the clock left. **A blowout** is a win with 70% or more left. Numbers in brackets are the range the true value is in, 19 times out of 20.',
    '',
    '## Goals',
    '',
    ...table(['Goal', 'Now', 'Target', 'Last report'], goalRows(report, previous)),
  ];
  if (standard.length > 0) {
    lines.push(
      '',
      '## Kinds of player (Standard)',
      '',
      'Everybody here is measured from real players ([how close they are](player-fit.md)). **Typical** is the person in the middle; the expert and the newcomer are two real people, with their own speed, slips and shopping.',
      '',
      ...table(STYLE_HEAD, styleRows(standard)),
      '',
      '## Money (Standard)',
      '',
      'At the start of each floor: coins earned so far · coins still in hand · weapons and items owned. The usual climb.',
      '',
      ...table(['Player', ...FLOORS.map(f => `F${f}`)], standard.map(s => [s.label, ...FLOORS.map(f => {
        const m = s.money.find(x => x.floor === f);
        return m ? `${m.earned} · ${m.purse} · ${m.cards}` : '–';
      })]))
    );
    const others = report.styles.filter(s => s.difficulty !== 'standard');
    if (others.length > 0) {
      lines.push('', '## Relaxed, Challenging and Big Brain', '', ...table(['Difficulty', ...STYLE_HEAD], others.map(s => [labDifficulty(s.difficulty as LabDifficultyId).name, ...styleRows([s])[0]])));
    }
    lines.push(
      '',
      '## Heroes (Standard, typical and planning players)',
      '',
      ...table(
        ['Hero', 'Power, floors 3–6', 'Clears', 'Clock left'],
        report.heroes.map(h => [h.hero, `${h.power.value.toFixed(2)} (${h.power.low.toFixed(2)}–${h.power.high.toFixed(2)})`, spread(h.clear), pct(h.clockLeft)])
      )
    );
  }
  if (report.choice.length > 0) {
    lines.push(
      '',
      '## Does it matter which Set you play?',
      '',
      'How much harder the best Set on the board hits than an average one, for a player with a planned build.',
      '',
      ...table(['Floor', 'Usual board', 'One board in ten'], report.choice.map(c => [`F${c.floor}`, `×${c.median.toFixed(2)}`, `×${c.p90.toFixed(2)}`]))
    );
  }
  if (report.items.length > 0) {
    lines.push(
      '',
      '## Items',
      '',
      `What one copy does to power, from ${report.trialClimbs} climbs that bought at random and never stopped. "Wrong build" shares few traits with the item, "right build" many.`
    );
    for (const verdict of ['auto-buy', 'runaway', 'hurts', 'dead', 'pays elsewhere', 'asks for a feat', 'needs a build'] as const) {
      const mine = report.items.filter(i => i.verdict === verdict);
      if (mine.length === 0) continue;
      lines.push('', `### ${verdict[0].toUpperCase()}${verdict.slice(1)} (${mine.length})`, '', VERDICT_NOTES[verdict], '', ...table(ITEM_HEAD, mine.map(itemRow)));
    }
    const rest = report.items.filter(i => i.verdict === 'fine' || i.verdict === 'unsure');
    lines.push('', `### Fine, or too rare to say (${rest.length})`, '', ...table(ITEM_HEAD, rest.map(itemRow)));
  }
  if (report.real.length > 0) {
    lines.push(
      '',
      '## Real players',
      '',
      `First tries on Standard, alone (${report.real[0].note}). "Then" is against the foe they met, "today" the same damage per second against today's foe. Heroes and items changed between versions too, so compare "today" with the simulator only for the newest group. Nothing is corrected for: how close the simulated player is to real ones is measured apart from this, on the versions they played (\`npm run balance:fit-player\`, docs/balance/player-fit.md).`
    );
    for (const group of report.real) {
      lines.push(
        '',
        `### ${group.since}`,
        '',
        ...table(
          ['Floor', 'Fights', 'Players', 'Won', 'Power then', 'Power today', 'Simulated typical player'],
          group.rows.map(r => [`F${r.floor}`, r.fights, r.players, pct(r.won), r.power.toFixed(2), r.powerToday.toFixed(2), r.simPower.toFixed(2)])
        )
      );
    }
  }
  return `${lines.join('\n')}\n`;
};

/** What fits on one screen: enough to know what to do next. */
export const reportToSummary = (report: LabReport, previous?: LabReport): string => {
  const lines = [
    `Balance lab · v${report.version} · ${report.score}/100${previous ? ` (last report ${previous.score})` : ''} · ${report.seconds}s`,
    '',
    ...report.goals.map(g => {
      const before = previous?.goals.find(p => p.id === g.id);
      return `${MARK[g.verdict]} ${g.title}: ${g.now}  [want ${g.target}]${before ? `  was: ${before.now}` : ''}`;
    }),
  ];
  const styles = report.styles;
  if (styles.length > 0) {
    lines.push('', 'Player               clears  power  left  | per floor: won/clock left');
    for (const s of styles) {
      const name = s.difficulty === 'standard' ? s.label : `${s.label} (${labDifficulty(s.difficulty as LabDifficultyId).name})`;
      lines.push(
        `${name.padEnd(26)} ${pct(s.clear.value).padStart(4)}  ${s.fights.power.value.toFixed(2)}  ${pct(s.fights.clockLeft).padStart(4)}  | ${s.floors.map(f => (f.won.n ? `${pct(f.won.value)}/${pct(f.clockLeft)}` : '–').padEnd(9)).join(' ')} spread ${s.fights.spread.toFixed(2)}`
      );
    }
    lines.push('', `Heroes by power: ${report.heroes.map(h => `${h.hero} ${h.power.value.toFixed(2)}/${pct(h.clear.value)}`).join(', ')}`);
  }
  if (report.choice.length > 0) lines.push('', `Best Set over an average one: ${report.choice.map(c => `F${c.floor} ×${c.median.toFixed(2)}`).join('  ')}`);
  for (const verdict of ['auto-buy', 'runaway', 'hurts', 'dead', 'pays elsewhere', 'asks for a feat', 'needs a build'] as const) {
    const mine = report.items.filter(i => i.verdict === verdict);
    if (mine.length > 0) {
      lines.push('', `${verdict} (${mine.length}): ${mine.slice(0, 40).map(i => `${i.name} ${signed(i.off)}/${signed(i.fit)}`).join(', ')}`);
    }
  }
  return lines.join('\n');
};
