/** Plain-language text for the fight replay (`FightReplay.tsx`): titles, damage math, and triggered lines. */
import { ownerOfEvent } from '../data/weaponGuide';
import { BASE_RULES, SURGE_RULES } from '../data/rules';
import { PARRY_RULES } from '../data/parry';
import { dimensionMultiplierFor, traitCountLabel } from '../engine/dimensions';
import type { FightLogCard, FightLogEntry, FightLogLine, FightLogSetMath, RunEventType } from '../types';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';

const DAMAGE: ReadonlySet<RunEventType> = new Set(['hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'pinata_break', 'cairn_shatter']);
const plural = (n: number | undefined, one: string, many = `${one}s`) => `${n ?? 0} ${n === 1 ? one : many}`;
const fmtCards = (label: string, rawText: string | undefined): string => {
  const n = rawText !== undefined && rawText.trim() !== '' ? Number(rawText) : NaN;
  return Number.isFinite(n) && n >= 0 ? `${label} · ${plural(n, 'card')}` : label;
};
const fmt = (n: number) => (Number.isInteger(n) ? `${n}` : n.toFixed(1));
const signed = (n: number) => (n >= 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);

const STATIC_LABELS: Partial<Record<RunEventType, string | null>> = {
  surge_warn: null, coins: null, mistake: null, evo_progress: null, parry_warn: null,
  pinata_break: 'Piñata broke', foe_defeated: 'Foe knocked out', time_up: 'Time ran out', moves_out: 'Out of matches',
  hot_streak: 'Hot Streak ready (+10 & ×1.35)', nine_lives: 'Nine Lives saved you', breather: 'Out of hearts: refilled (practice)',
  thick_hide: 'Thick Hide took the mistake', redeal: 'Zoomies re-dealt the board', scoop: 'Big Scoop',
  free_mistake: 'Mistake forgiven', doubled: 'Trigger doubled', double_ready: 'Next trigger will double',
  simplify_end: 'Simplify ended', dud: 'Foe made a card a dud', face_down: 'Cards turned face-down',
  countdown: 'Countdown card', bomb: 'Bomb on the board', triple: 'Armored cards', shuffle: 'Foe shuffled the board',
  attr_shift: 'Foe changed a card', card_removed: 'A card was removed', time_stolen: 'Foe stole time',
  inactivity: 'Foe punished standing still', cairn_petrify: 'Turtle Spot appeared', stamp_ready: 'Forgery Stamp recharged',
  shell_veil: 'Shell flipped face-down', storm_start: 'Voltaic Storm Tier 1 (+1 trait, 7s)',
  storm_satisfied: 'Storm survival satisfied (Safe!)', storm_backlash: 'Lightning Backlash (−1 heart)',
  viper_overextend: 'Slow Stretch: Missed 2nd match (−1 heart)',
};

const LABEL: Partial<Record<RunEventType, (l: FightLogLine) => string | null>> = {
  hit: l => l.text ?? null,
  rainbow: l => (l.text ? `${l.text} (Rainbow)` : null),
  surge_hit: l => (l.text ? `${l.text} (Trait Surge)` : null),
  surge_start: l => {
    const trait = l.text ? `${l.text} Surge!` : 'Trait Surge!';
    const stepMult = l.amount && l.amount > 1 ? l.amount : null;
    return SURGE_RULES.flatBonus > 0 || SURGE_RULES.multiplier > 1
      ? `${trait} +${SURGE_RULES.flatBonus} & ×${SURGE_RULES.multiplier}`
      : stepMult
        ? `${trait} +1 Trait (×${stepMult})`
        : `${trait} +1 Trait`;
  },
  surge_end: l => (l.text ? `${l.text} Surge ended` : 'Trait Surge ended'),
  dimension_up: l => {
    const trait = l.text ? `${l.text.charAt(0).toUpperCase()}${l.text.slice(1)}` : null;
    if (l.amount && trait) return `${traitCountLabel(l.amount)} Unlocked! +${trait} (×${dimensionMultiplierFor(l.amount).toLocaleString()})`;
    return trait ? `New Trait! +${trait}` : 'New Trait!';
  },
  blast: l => fmtCards('Explosion', l.text),
  laser: l => fmtCards('Laser', l.text),
  ricochet: l => fmtCards('Ricochet', l.text),
  link_burst: l => fmtCards('Linked cards went too', l.text),
  echo: l => fmtCards('Echo auto-matched', l.text),
  grow: l => `Board grew by ${plural(l.amount, 'card')}`,
  heal: l => `+${plural(l.amount, 'heart')}`,
  hurt: l => `−${plural(l.amount, 'heart')}`,
  wave: l => `Wave ${l.amount}`,
  regen: l => `Foe healed ${l.amount}`,
  fire: l => `${plural(l.amount, 'card')} set on fire`,
  hint: l => `+${plural(l.amount, 'hint')}`,
  time_gain: l => `+${l.amount}s on the clock`,
  combo: l => `Combo ×${l.amount}`,
  hot_streak_hit: l => `Hot Streak ×${l.amount}`,
  grudge: l => `Grudge stored (${l.amount})`,
  grudge_release: l => `Grudge released (+${l.amount} to the match)`,
  last_stand: l => (l.text ? `Last Stand: ${l.text}` : 'Last Stand (2× damage at 1 heart)'),
  power_up: l => `Weapon scaled up: ${l.text ?? 'stronger'}`,
  patience: l => `Patience (+${l.amount} to the match)`,
  freeze: l => `Frozen ${Math.round((l.amount ?? 0) / 100) / 10}s`,
  tidal_counter: l => (l.amount ? `Tidal Counter (+${l.amount})` : 'Tidal Counter wave'),
  fetch: l => (l.text ? `Fetched ${l.amount} → ${l.text}` : `Fetched ${l.amount}`),
  rule: l => l.text ?? 'Rule fired',
  charged: l => `Next match ×${l.amount}`,
  empowered: l => `Empowered ${plural(l.amount, 'card')}`,
  simplified: l => `Simplified (${l.text})`,
  pinata: l => `Piñata appeared (${l.amount})`,
  link: l => `+${plural(l.amount, 'link')}`,
  holo_spawn: l => `${plural(l.amount ?? 1, 'card')} turned Holo`,
  marked: l => `${plural(l.amount ?? 1, 'card')} marked`,
  purity: l => `Purity ×${l.amount}`,
  purity_max: l => `Max Purity ×${l.amount}`,
  evo_almost: l => (l.text ? `Almost ready: ${l.text}` : null),
  evo_charge: l => `Evolution charged (+${l.amount ?? 1})`,
  evolution_start: l => `Evolution Awakened: ${l.text ?? 'Weapon Evolution'}`,
  evolution_end: l => `${l.text ?? 'Evolution'} wore off`,
  trap_placed: l => `Foe placed a ${l.text}`,
  trap_defused: l => `Defused a ${l.text}`,
  trap_sprung: l => `A ${l.text} went off`,
  overkill: l => `Overkill ${l.amount}`,
  card_revealed: l => `${plural(l.amount ?? 1, 'hidden card')} flipped face-up`,
  parry: l => `Countered ${l.text ?? 'strike'}!`,
  perfect_parry: l => `Perfect Counter on ${l.text ?? 'strike'}! (+${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult})`,
  foe_strike: l => `Unparried ${l.text ?? 'strike'} landed`,
  cairn_chisel: l => (l.text ? `${l.text} (spot grew!)` : `Turtle Spot grew to +${l.amount ?? 20}`),
  cairn_shatter: l => (l.amount && l.amount > 0 ? `Turtle Spot shattered for +${Math.round(l.amount)} damage (gone!)` : 'Turtle Spot shattered (gone!)'),
  cairn_crumble: () => 'Turtle Spot shattered',
  ember_kindle: l => (l.text ? `Ember kindled (${l.text})` : 'Ember kindled'),
  ember_devour: l => (l.text === 'WHITE-HOT!' ? `Devoured White-Hot Ember (${plural(l.amount ?? 1, 'card')})` : `Devoured ${plural(l.amount ?? 1, 'Ember')}`),
  ember_ash: l => (l.text === 'Ash Overflow!' ? 'Ash Overflow (−1 heart)' : 'Ember burned out into Ash Dud'),
  ladder_climb: l => (l.text ? `Chromatic Ladder: ${l.text}` : `Chromatic Ladder Rung ${l.amount ?? 2}`),
  ladder_repeat: l => `Repeat Note (${l.text ?? '×0.75'})`,
  contraband: l => `Contraband Match (+${l.amount ?? 0} forged heist)`,
  felony_bust: l => (l.text ? `Felony Bust (${l.text})` : 'Felony Bust (−2 hearts)'),
  shell_match: l => (l.text ? `Shell Game blind chain (${l.text})` : 'Shell Game blind match'),
  shell_peek: l => (l.text === 'X-Ray!' ? 'X-Ray peeked all face-down shells' : l.text === 'Auto-Lift' ? 'Face-down shell auto-lifted' : 'Peeked a face-down shell'),
  shell_snap: l => (l.text ? `Shell Snap (${l.text})` : 'Face-down miss (−3s)'),
  storm_escalate: l => (l.text ? `Voltaic Storm: ${l.text}` : 'Voltaic Storm Tier 2 (+2 traits, +7s)'),
  storm_end: l => (l.text ? l.text : 'Voltaic Storm ended'),
  viper_strike: l => {
    const raw = l.text ?? '';
    if (!raw || /fang|deathstrike/i.test(raw)) {
      const step = l.amount ?? 1;
      return step === 1 ? 'Slow Stretch: Wake-Up Match #1 (3s chain)'
        : step === 2 ? 'Slow Stretch: Double Stretch (#2)'
          : step === 3 ? 'Slow Stretch: Big Swipe (#3 · ×2)'
            : step >= 4 ? `Slow Stretch: Super Swipe (#${step})`
              : `Slow Stretch: Chain Match #${step}`;
    }
    return `Slow Stretch: ${raw}`;
  },
  beat_hit: l => (l.text ? `On-Beat (${l.text})` : `On-Beat Harmony ${l.amount ?? 1}`),
  beat_miss: l => (l.text ? `Off-Beat (${l.text})` : 'Off-Beat (Harmony reset)'),
  monkey_crown: l => (l.text ? `Third-Card Crown: ${l.text}${l.amount ? ` (+${fmt(l.amount)})` : ''}` : l.amount ? `Third-Card Crown (+${fmt(l.amount)})` : 'Third-Card Crown (3×)'),
};

const humanize = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).replace(/_/g, ' ');

export interface ReplayLine { label: string; source?: string; sourceRef?: string; damage?: number; count: number }

const SET_MATH_LINE_TYPES: ReadonlySet<RunEventType> = new Set(['grudge_release', 'patience', 'hot_streak_hit']);
const isMultiplier = (l: FightLogLine) => l.type === 'rule' && (l.text?.includes('×') ?? false);

export const describeLines = (lines: FightLogLine[], held: readonly string[] = [], opts?: { excludeSetMathRules?: boolean }): ReplayLine[] => {
  const out: ReplayLine[] = [];
  const byKey = new Map<string, ReplayLine>();
  for (const l of lines) {
    if (opts?.excludeSetMathRules && ((l.type === 'rule' && l.amount !== undefined) || SET_MATH_LINE_TYPES.has(l.type))) continue;
    const label = l.type in STATIC_LABELS
      ? STATIC_LABELS[l.type]!
      : LABEL[l.type]
        ? LABEL[l.type]!(l)
        : `${humanize(l.type)}${l.amount !== undefined ? ` ${l.amount}` : ''}`;
    if (!label) continue;
    const isDamage = DAMAGE.has(l.type) && l.amount !== undefined;
    const owner = l.sourceRef ? null : ownerOfEvent(l.type, l.text, held);
    const sourceRef = l.sourceRef ?? (owner ? `weapon:${owner}` : undefined);
    const key = `${label}|${l.source ?? sourceRef ?? ''}|${isDamage}`;
    const prev = byKey.get(key);
    if (prev) {
      prev.count += 1;
      if (isDamage) prev.damage = (prev.damage ?? 0) + (l.amount ?? 0);
      continue;
    }
    const line: ReplayLine = { label, count: 1, ...(l.source ? { source: l.source } : {}), ...(sourceRef ? { sourceRef } : {}), ...(isDamage ? { damage: l.amount ?? 0 } : {}) };
    byKey.set(key, line);
    out.push(line);
  }
  const dealt = new Set(out.filter(l => l.damage !== undefined).map(l => `${l.label}|${l.source ?? ''}`));
  return out.filter(l => l.damage !== undefined || !dealt.has(`${l.label}|${l.source ?? ''}`));
};

const COLLATERAL_LABEL: Record<string, string> = {
  explosion: 'Explosion cards', laser: 'Laser cards', ricochet: 'Ricochet cards', fire: 'Burned cards', connected: 'Linked cards',
};

export interface MathRow { label: string; value: string; sub?: string; explain?: string; sourceRef?: string; total?: boolean; subtotal?: boolean }

const LEGACY_TRICK_REF: Record<string, string> = {
  'Greedy Chest': 'weapon:greedy-chest', Marker: 'weapon:magnet', Magnet: 'weapon:magnet', 'Chain Gang': 'weapon:chain-gang',
  Thorns: 'weapon:thorn-bush', Rust: 'weapon:rust', 'Tar Pit': 'weapon:tar-pit', 'Decoy found': 'weapon:decoy',
  'Short fuse': 'weapon:long-fuse', 'Hot Potato': 'weapon:hot-potato', Bounty: 'weapon:bounty-poster',
  "Devil's Bargain": 'weapon:devils-bargain', Snowball: 'weapon:snowball', Mirror: 'weapon:mirror-shard',
  'Odd one out': 'weapon:odd-one-out', 'Glass Sword': 'weapon:glass-sword', 'Album complete': 'weapon:collectors-album', Tightrope: 'weapon:tightrope',
  Lasso: 'weapon:card-lasso', Bowling: 'weapon:bowling-ball', 'STRIKE! ×5': 'weapon:bowling-ball',
  Pendulum: 'weapon:board-pendulum', 'Long Shot': 'weapon:long-shot', BINGO: 'weapon:bingo-card',
  'DOUBLE BINGO': 'weapon:bingo-card', Gravity: 'weapon:falling-tiles', 'Compactor Slam': 'weapon:trash-compactor',
  'Giant Card': 'weapon:giant-card', 'Paint Splash': 'weapon:paint-roller', 'Neat Cluster': 'weapon:neat-freak',
  'Polar Opposites': 'weapon:polar-opposites', 'Golden Egg': 'weapon:golden-goose',
};

export const loggedCardBonus = (c: FightLogCard): number => {
  if (c.bonusPoints !== undefined) return c.bonusPoints;
  let total = 0;
  for (const tag of c.tags) {
    const m = /^(?:Power|Charged|Holo)?\s*\+(\d+(?:\.\d+)?)(?:\s*dmg)?/.exec(tag);
    if (m) total += Number(m[1]);
  }
  return Math.round(total * 10) / 10;
};

export const loggedCardPoints = (c: FightLogCard): number => c.points ?? (BASE_RULES.cardBasePoints + loggedCardBonus(c));

const EXACT_TAG_NOTES: Record<string, string> = {
  Marked: 'Marked card: tagged by your belt to feed Marks synergy and Marker bonus damage.',
  Mark: 'Marked card: tagged by your belt to feed Marks synergy and Marker bonus damage.',
  Magnet: 'Marked card: matching it triggered your Marker bonus.',
  'Mark: Magnet': 'Marked card: matching it triggered your Marker bonus.',
  'Mark: Wanted': 'Wanted Mark (Bounty Poster): matching this wanted card paid out your Bounty Poster bonus and fed Mark synergies.',
  'Mark: Piñata': 'Piñata Mark: sticky piñata cracked on this hit and feeds Mark synergies.',
  'Hot Potato': 'Hot Potato: matching it scored its bonus before passing or exploding.',
  'Mark: Hot Potato': 'Hot Potato: matching it scored its bonus before passing or exploding.',
  Wild: 'Wild card: stood in for any feature needed to complete the match.',
  'On fire': 'On fire: had been scorching the board before you matched it.',
  Tar: 'Tar Pit (Sticky row): sat in the sticky tar row, taking extra hits to clear and paying bonus Tar Pit damage.',
  'Face-down': 'Was hidden face-down before this match.',
  Fused: 'Had an active fuse/countdown timer.',
  Dud: 'Dud card: corrupted board card.',
  'Giant Card': 'Giant Card: merged 4 spots into one oversized card for ×3+ match damage.',
  'Golden Egg': 'Golden Egg (Golden Goose): matching it cracked the egg for the rest of the wave.',
};

export const explainLogCard = (c: FightLogCard): { title: string; points: number; base: number; bonus: number; summary: string; notes: string[] } => {
  const bonus = loggedCardBonus(c);
  const points = loggedCardPoints(c);
  const base = Math.max(0, points - bonus);
  const title = `${c.number} ${c.color} ${c.shading} ${c.number === 1 ? c.shape : `${c.shape}s`}`;
  const notes: string[] = [];
  if (bonus > 0) {
    const holoTag = c.tags.find(t => t.startsWith('Holo'));
    const powerTag = c.tags.find(t => t.startsWith('Power '));
    const hasCharged = c.tags.some(t => t.startsWith('Charged '));
    if (holoTag) {
      const holoMultStr = holoTag.match(/×([\d.]+)/)?.[1] ?? String(1 + (BASE_RULES.holoCardMult ?? 0.2));
      notes.push(`Holo card (+${BASE_RULES.holoCardBonus} base & ×${holoMultStr} multiplier): shimmered on the board, lifting both your base damage and match multiplier.`);
    }
    if (powerTag) {
      const powerAmt = powerTag.match(/\+([\d.]+)/)?.[1] ?? String(bonus);
      notes.push(`Power card (+${powerAmt}): landed boosted on the board, adding +${powerAmt} extra base damage to this card.`);
    }
    if (!holoTag && !powerTag) {
      notes.push(hasCharged ? `Boosted card (+${bonus}): held extra damage, counting for ${points} total.` : `Boosted card (+${bonus} damage): special board boost made this card count for ${points} instead of ${base}.`);
    }
  } else {
    notes.push(`Standard card: counts for ${base} base damage toward the match.`);
  }
  for (const tag of c.tags) {
    if (tag.startsWith('Power ') || tag.startsWith('Charged ') || tag.startsWith('Holo') || /^\+\d+(?:\.\d+)?\s*dmg$/.test(tag)) continue;
    if (EXACT_TAG_NOTES[tag]) notes.push(EXACT_TAG_NOTES[tag]);
    else if (tag.startsWith('Mark ×')) notes.push(`${tag}: stacked Marks on this card — every Mark pays out Marker bonus damage and scaling.`);
    else if (tag.startsWith('Cairn ')) notes.push(`${tag}: Cairn Turtle Spot growing on the board.`);
    else if (tag.startsWith('Mark: Piñata')) notes.push(`${tag}: Piñata broke open and folded its bounty into this match.`);
    else if (tag.startsWith('Chest +') || tag.startsWith('Mark: Chest')) notes.push(`Greedy Chest (${tag}): matching this card cracked open the chest bonus.`);
    else if (tag.startsWith('Cursed') || tag.startsWith('Mark: Cursed')) notes.push('Cursed card: clearing it broke the curse and boosted this match.');
    else if (tag.startsWith('Sticky ')) notes.push(`${tag}: sticky card that takes multiple hits to clear.`);
    else if (tag.startsWith('Armored ')) notes.push(`${tag}: armored card on the board.`);
    else if (tag.startsWith('Gold +') || tag.endsWith('¢')) {
      const n = tag.replace(/^Gold\s*/, '').replace(/¢$/, '');
      notes.push(`Gold card (${n} coins): paid bonus coins when matched.`);
    }
  }
  const summary = bonus > 0 ? `Contributed ${points} damage (${base} base + ${bonus} bonus on this card).` : `Contributed ${points} base damage to the match.`;
  return { title, points, base, bonus, summary, notes };
};

export const setMathRows = (m: FightLogSetMath, ctx?: { lines?: readonly FightLogLine[]; cards?: readonly FightLogCard[]; held?: readonly string[] }): MathRow[] => {
  const rows: MathRow[] = [];
  const cardCount = m.cardCount ?? ctx?.cards?.length ?? 3;
  const baseCards = m.baseCards ?? Math.min(m.cards, cardCount * BASE_RULES.cardBasePoints);
  const perCard = cardCount > 0 ? baseCards / cardCount : BASE_RULES.cardBasePoints;
  const cardBonus = m.cardBonus ?? Math.max(0, m.cards - baseCards);
  rows.push({
    label: `${cardCount} matched cards (${fmt(perCard)} damage each)`, value: fmt(baseCards),
    explain: `You matched ${cardCount} cards (a match is always ${cardCount} cards). Every card in a match starts at ${fmt(perCard)} base damage.`,
  });
  if (cardBonus > 0) {
    let note = m.cardBonusNote;
    if (!note && ctx?.cards) {
      const boosted = ctx.cards.map(loggedCardBonus).filter(n => n > 0);
      if (boosted.length > 0) note = `${boosted.length} boosted card${boosted.length === 1 ? '' : 's'} (+${boosted.reduce((a, b) => a + b, 0)} printed on card${boosted.length === 1 ? '' : 's'})`;
    }
    rows.push({
      label: 'Bonus on those cards', value: `+${fmt(cardBonus)}`, sub: note ?? 'Power, Holo, or charged cards',
      explain: `Special cards like Power (+${BASE_RULES.powerCardBonus}) and Holo (+${BASE_RULES.holoCardBonus}) hold extra base damage right on the card itself. Adding +${fmt(cardBonus)} to ${fmt(baseCards)} gives ${fmt(m.cards)} from your 3 cards.`,
    });
  }
  const surgeInMult = (m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge'));
  const legacyPreSurge = !surgeInMult && m.surgeMultiplier && m.surgeMultiplier !== 1 ? m.surgeMultiplier : 1;
  if (legacyPreSurge !== 1) {
    rows.push({ label: 'Shading Surge', value: `×${fmt(legacyPreSurge)}`, sub: 'multiplied the matched card damage', explain: 'Shading Surge multiplied your matched-card damage before adding per-match bonuses.' });
  }
  for (const [kind, pts] of Object.entries(m.collateral)) {
    if (pts) rows.push({ label: COLLATERAL_LABEL[kind] ?? kind, value: `+${fmt(pts)}`, explain: 'Extra board cards destroyed along with your match count toward the hit.' });
  }

  if (m.flatItems && m.flatItems.length > 0) {
    let accounted = 0;
    for (const item of m.flatItems) {
      if (item.amount === 0) continue;
      accounted += item.amount;
      const notePart = item.note ? ` (${item.note})` : '';
      const inspectPart = item.sourceRef ? ' Tap below to inspect the source.' : '';
      rows.push({
        label: item.label, value: signed(item.amount), ...(item.note ? { sub: item.note } : {}), ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
        explain: item.amount < 0
          ? `${item.label} reduced base damage by ${signed(item.amount)} on this match${notePart}.${inspectPart}`
          : `${item.label} added ${signed(item.amount)} flat base damage to this match${notePart}.${inspectPart}`,
      });
    }
    const diff = Math.round((m.flatBonus - accounted) * 10) / 10;
    if (Math.abs(diff) >= 0.1) rows.push({ label: 'Other per-match bonuses', value: signed(diff), explain: 'Additional flat base damage active for this match.' });
  } else if (m.flatBonus !== 0) {
    const recovered: MathRow[] = [];
    let accounted = 0;
    if (m.synergyBonus && m.synergyBonus > 0) {
      accounted += m.synergyBonus;
      recovered.push({ label: 'Synergy Graph hooks', value: signed(m.synergyBonus), sub: 'cross-weapon Synergy scaling', sourceRef: 'bonus:synergy', explain: `Your belt's Synergy Graph hooks added +${fmt(m.synergyBonus)} base damage before multipliers.` });
    }
    for (const l of ctx?.lines ?? []) {
      if (l.type === 'rule' && l.amount !== undefined && !isMultiplier(l) && Number.isFinite(l.amount) && l.amount !== 0) {
        const clean = (l.text ?? 'Rule bonus').replace(/!$/, '');
        const owner = !l.sourceRef && ctx?.held ? ownerOfEvent(l.type, l.text, ctx.held) : null;
        const sourceRef = l.sourceRef ?? LEGACY_TRICK_REF[clean] ?? (owner ? `weapon:${owner}` : undefined);
        accounted += l.amount;
        recovered.push({ label: clean, value: signed(l.amount), ...(sourceRef ? { sourceRef } : {}), explain: `${clean} added ${signed(l.amount)} flat damage to this match before multipliers.` });
      } else if (l.type === 'grudge_release' && l.amount) {
        accounted += l.amount;
        recovered.push({ label: 'Grudge release', value: signed(l.amount), sub: 'stored mistakes released' });
      } else if (l.type === 'patience' && l.amount) {
        accounted += l.amount;
        recovered.push({ label: 'Patience', value: signed(l.amount), sub: 'slow careful match bonus' });
      }
    }
    rows.push(...recovered);
    const rem = Math.round((m.flatBonus - accounted) * 10) / 10;
    if (Math.abs(rem) >= 0.1) {
      rows.push({
        label: recovered.length > 0 ? 'Other per-match bonuses' : 'Per-match bonuses', value: signed(rem),
        explain: 'Flat per-match base damage from your weapons, Synergy hooks, active Evolutions, fighter abilities, and Workshop upgrades added before multipliers.',
      });
    }
  }

  const collateralTotal = Object.values(m.collateral).reduce((s, n) => s + (n ?? 0), 0);
  const preMult = m.baseDamageBeforeMult ?? Math.max(0, Math.round(((m.cards + collateralTotal) * legacyPreSurge + m.flatBonus) * 10) / 10);
  if ((m.multiplier !== 1 || m.extra !== 0) && (cardBonus > 0 || m.flatBonus !== 0 || collateralTotal > 0)) {
    rows.push({ label: 'Base damage subtotal', value: fmt(preMult), subtotal: true, explain: `All your card damage, Synergy hooks, and flat bonuses added together before multipliers applied (= ${fmt(preMult)}).` });
  }

  if (m.multItems && m.multItems.length > 0) {
    for (const item of m.multItems) {
      rows.push({
        label: item.label, value: `×${fmt(item.amount)}`, ...(item.note ? { sub: item.note } : {}), ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}),
        explain: `${item.label} multiplied this match by ×${fmt(item.amount)}${item.note ? ` (${item.note})` : ''}.`,
      });
    }
  } else if (m.multiplier !== 1) {
    rows.push({
      label: m.rainbow ? 'Multiplier (Rainbow bonus and others)' : 'Multiplier', value: `×${fmt(m.multiplier)}`,
      ...(m.rainbow ? { sub: 'all different colors in this match' } : {}),
      explain: m.rainbow ? 'Your Rainbow gear, Holo cards, active Evolutions, or combat multipliers amplified this match.' : 'Multiplies your matched card damage and flat base damage together.',
    });
  }

  if (m.extraItems && m.extraItems.length > 0) {
    for (const item of m.extraItems) {
      rows.push({ label: item.label, value: signed(item.amount), ...(item.note ? { sub: item.note } : {}), ...(item.sourceRef ? { sourceRef: item.sourceRef } : {}), explain: `${item.label} was added after match multipliers.` });
    }
  } else if (m.extra) {
    rows.push({ label: 'Purity & traps', value: `+${fmt(m.extra)}`, explain: 'Purity chain and trap-clearing bonus damage added to the final strike.' });
  }

  rows.push({ label: 'Match hit', value: `${m.hit}`, total: true });
  return rows;
};

export const fmtClock = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export const entryTitle = (e: FightLogEntry, setNo: number): string => {
  switch (e.kind) {
    case 'set': return `Match #${setNo}`;
    case 'mistake': return 'Mistake';
    case 'burn': return 'Cards burned';
    case 'time': return 'On the clock';
    case 'hint': return 'Hint used';
    case 'pick': return `Level-up pick: ${e.label ?? 'weapon'}`;
    case 'buy': return `Bought ${e.label ?? 'a weapon'}`;
    case 'wave': return e.wave === 0 ? 'Fight start' : `Wave ${e.wave + 1}`;
  }
};

export const entrySummary = (e: FightLogEntry, held: readonly string[] = []): string => {
  if (e.kind === 'set' && e.set) {
    const bits = [e.set.matchType ?? (e.set.rainbow ? 'Rainbow Match' : `${e.set.diffTraits} feature${e.set.diffTraits === 1 ? '' : 's'} differ`)];
    if (e.set.dimensionMultiplier && e.set.dimensionMultiplier > 1) {
      bits.push(`${e.set.effectiveDimensions ? `${traitCountLabel(e.set.effectiveDimensions)} ` : ''}×${e.set.dimensionMultiplier.toLocaleString()}`);
    } else if (e.set.surgeMultiplier && e.set.surgeMultiplier > 1) {
      bits.push(`Surge ×${fmt(e.set.surgeMultiplier)}`);
    }
    if (e.set.holoMultiplier && e.set.holoMultiplier > 1) bits.push(`Holo ×${fmt(e.set.holoMultiplier)}`);
    const evosStarted = e.lines.filter(l => l.type === 'evolution_start').map(l => l.text).filter(Boolean);
    if (evosStarted.length > 0) bits.push(`✦ ${evosStarted[0]}`);
    const triggers = describeLines(e.lines, held, { excludeSetMathRules: true }).filter(l => l.damage).map(l => l.source ?? l.label);
    if (triggers.length) bits.push([...new Set(triggers)].slice(0, 2).join(', '));
    return bits.join(' · ');
  }
  if (e.kind === 'mistake') return e.heartsDelta < 0 ? `lost ${plural(-e.heartsDelta, 'heart')}` : 'no heart lost';
  return describeLines(e.lines, held).slice(0, 2).map(l => l.source ?? l.label).join(', ');
};

export interface GearStat { fired: number; damage: number }

export const weaponOfLine = (l: FightLogLine, held: readonly string[]): string | null =>
  l.sourceRef?.startsWith('weapon:') ? l.sourceRef.slice(7) : l.sourceRef ? null : ownerOfEvent(l.type, l.text, held);

export const gearStats = (log: readonly FightLogEntry[], held: readonly string[]): Record<string, GearStat> => {
  const out: Record<string, GearStat> = {};
  for (const e of log) {
    const seen = new Set<string>();
    for (const l of e.lines) {
      const weapon = weaponOfLine(l, held);
      const ref = weapon ? `weapon:${weapon}` : l.sourceRef;
      if (!ref) continue;
      const stat = (out[ref] ??= { fired: 0, damage: 0 });
      if (!seen.has(ref)) { seen.add(ref); stat.fired += 1; }
      const amount = l.amount ?? 0;
      if (DAMAGE.has(l.type) || (l.type === 'rule' && amount > 0 && !isMultiplier(l) && Number.isFinite(amount))) stat.damage += amount;
    }
  }
  for (const stat of Object.values(out)) stat.damage = Math.round(stat.damage * 10) / 10;
  return out;
};

export const gearStatText = (stat: GearStat | undefined, totalDamage: number, kind: 'always' | 'other'): string => {
  if (!stat || stat.fired === 0) return kind === 'always' ? 'Always on: its bonus is inside your match hits.' : 'Did not fire this fight.';
  const times = `Fired ${stat.fired} ${stat.fired === 1 ? 'time' : 'times'}`;
  if (stat.damage <= 0) return `${times}.`;
  const share = totalDamage > 0 ? Math.round((stat.damage / totalDamage) * 100) : 0;
  return `${times} · ${fmt(stat.damage)} damage${share >= 1 ? ` (${share}% of the fight)` : ''}.`;
};

export const fightSummary = (o: { totalDamage: number; ms: number; sets: number; mistakes: number; setDamage: number; timeLeft?: number | null; best?: { name: string; damage: number } }): string => {
  const timerNote = typeof o.timeLeft === 'number' ? ` (${formatRemainingTimeLeft(o.timeLeft)})` : '';
  const parts = [`You dealt ${Math.round(o.totalDamage)} damage in ${fmtClock(o.ms)}${timerNote}, with ${plural(o.sets, 'match', 'matches')} and ${plural(o.mistakes, 'mistake')}.`];
  if (o.totalDamage > 0) {
    const own = Math.max(0, Math.min(100, Math.round((o.setDamage / o.totalDamage) * 100)));
    parts.push(own >= 100 ? 'All of it came from your matches.' : `${own}% came from your matches and ${100 - own}% from what they triggered.`);
  }
  if (o.best && o.best.damage > 0) parts.push(`${o.best.name} did the most: ${fmt(o.best.damage)} damage.`);
  return parts.join(' ');
};
