/**
 * What has happened to a card of your deck, in the game's own words: one `DeckChange` for each thing that makes it
 * different from the card you started with. The Deck page (`LabDeckTab.tsx`) counts, draws and explains them from here,
 * and what a kind of card does is said by the glossary (`itemBullets.ts`), so the Shop and the Deck never disagree.
 */
import type { IconName } from '@/components/Icon';
import type { CraftIconName } from '@/components/papercraft';
import type { Color, Shading, Shape } from '@/types';
import { cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import { DECK_COLORS, DECK_SHADINGS, DECK_SHAPES, DECK_TRAITS, getDeckSummary, type CardDna, type DeckTraitName } from './deckEngine';
import { LAB_EXTRA_WORDS, LAB_WORD_MEANINGS } from './itemBullets';
import type { LabDeckCard, LabGlossaryTermId } from './types';

export type DeckChangeId =
  | 'glass' | 'steel' | 'gold' | 'holo' | 'wild' | 'sticky' | 'replay'
  | 'oil' | 'mine' | 'mirror_splitter' | 'prism' | 'copy_mark' | 'clock' | 'mark'
  | 'power' | 'coins' | 'color' | 'shape' | 'number' | 'shading'
  | 'chrysalis' | 'added' | 'chest' | 'timed_chest' | 'spike';

export interface DeckChange {
  id: DeckChangeId;
  name: string;
  says: string;
  icon: IconName;
  /** Drawn instead of `icon` when the icons have no picture for it. */
  craft?: CraftIconName;
  color: string;
  bg: string;
  /** It can hurt you. */
  bad?: boolean;
}

const TRAIT_WORD: Readonly<Record<DeckTraitName, string>> = { color: 'color', shape: 'shape', number: 'count', shading: 'shading' };
const TRAIT_ICON: Readonly<Record<DeckTraitName, IconName>> = {
  color: 'delapouite/palette', shape: 'delapouite/triangle-target', number: 'delapouite/card-exchange', shading: 'delapouite/paint-roller',
};

/** A card of the first 81 carries what it was in its id, and keeps that id however often it is painted over. */
const BORN = new RegExp(`^deck-(${DECK_SHAPES.join('|')})-(${DECK_COLORS.join('|')})-([123])-(${DECK_SHADINGS.join('|')})$`);
export const bornAs = (card: Pick<LabDeckCard, 'id'>): CardDna | null => {
  const m = BORN.exec(card.id);
  return m ? { shape: m[1] as Shape, color: m[2] as Color, number: Number(m[3]) as 1 | 2 | 3, shading: m[4] as Shading } : null;
};

const traitWord = (card: CardDna, trait: DeckTraitName): string =>
  trait === 'color' ? cardColorLabel(card.color).toLowerCase()
    : trait === 'shape' ? formatShapeName(card.shape).toLowerCase()
      : String(card[trait]);

/** "2 striped blue triangles" */
export const deckCardName = (card: CardDna): string =>
  `${card.number} ${card.shading} ${traitWord(card, 'color')} ${formatShapeName(card.shape, card.number > 1).toLowerCase()}`;

/** A kind of card the glossary already explains. */
const known = (id: DeckChangeId, term: LabGlossaryTermId, extra?: Partial<DeckChange>): DeckChange => {
  const { label, icon, color, bg, meaning } = LAB_EXTRA_WORDS[term];
  return { id, name: label.replace(/ card$/, ''), says: meaning, icon, color, bg, ...extra };
};

/** Everything that was done to this card, what matters most first. An untouched card gives an empty list. */
export const deckCardChanges = (card: LabDeckCard): DeckChange[] => {
  const out: DeckChange[] = [];
  const born = bornAs(card);
  const has = (stamp: NonNullable<LabDeckCard['stamps']>[number]) => Boolean(card.stamps?.includes(stamp));

  if (card.isTrapSpike) out.push(known('spike', 'spike_trap', { icon: 'lorc/claw-slashes', bad: true }));
  if (card.isBombedChest) out.push({ id: 'timed_chest', name: 'Timed Chest', says: 'Match it before the fuse runs out to open a Treasure Chest. It costs 1 heart either way', icon: 'lorc/locked-chest', color: '#B42318', bg: '#FEE2E2', bad: true });
  if (card.isCursedChest) out.push({ id: 'chest', name: 'Cursed Chest', says: 'Match it to win a Treasure Chest. It costs 15 seconds', icon: 'lorc/locked-chest', color: '#B42318', bg: '#FEE2E2', bad: true });
  if (card.isChrysalis) out.push({ id: 'chrysalis', name: 'Chrysalis', says: 'Leave it alone for 3 Matches, then match it for triple damage', icon: 'lorc/floating-crystal', color: '#6D28D9', bg: '#EDE9FE' });

  if (card.material === 'glass') out.push(known('glass', 'glass'));
  if (card.material === 'steel') out.push(known('steel', 'steel'));
  if (card.material === 'gold') out.push(known('gold', 'gold'));
  if (card.holo) out.push({ id: 'holo', name: 'Holo', says: LAB_WORD_MEANINGS.holo, icon: 'delapouite/sparkles', color: '#7C3AED', bg: '#F3E8FF' });

  const wild = DECK_TRAITS.filter(t => card.wildMask?.[t]).map(t => TRAIT_WORD[t]);
  if (wild.length > 0) out.push(known('wild', 'wild', { name: `Wild ${wild.join(' and ')}`, says: `Its ${wild.join(' and ')} ${wild.length > 1 ? 'fit' : 'fits'} any Match` }));

  const replays = Math.max(card.retriggerCount ?? 0, has('retrigger') ? 1 : 0);
  if (replays > 0) out.push(known('replay', 'replay', replays > 1 ? { name: `Replay ×${replays}`, says: `Scores your Match damage ${replays} more times for free, keeping spot damage, bonuses, and Crit chances` } : undefined));
  if ((card.stickyCharges ?? 0) > 1 || has('sticky')) out.push(known('sticky', 'sticky'));
  if (has('oil')) out.push(known('oil', 'oil'));
  if (has('powder')) out.push(known('mine', 'mine'));
  if (card.isMirrorSplitter) out.push({ id: 'mirror_splitter', name: 'Mirror', says: 'Match it to fire a Mirror Laser, or bend Lasers across its column', icon: 'lorc/mirror-mirror', color: '#0369A1', bg: '#E0F2FE' });
  if (has('prism')) out.push({ id: 'prism', name: 'Prism', says: 'Match it to fire a Laser', icon: 'delapouite/prism', color: '#0369A1', bg: '#E0F2FE' });
  if (has('mirror')) out.push(known('copy_mark', 'copy_mark'));
  if (has('time_crystal')) out.push({ id: 'clock', name: 'Clock', says: 'Match it for +8 seconds', icon: 'lorc/hourglass', color: '#0E7490', bg: '#ECFEFF' });
  if (card.marked) out.push({ id: 'mark', name: 'Marked', says: 'It has a target on it. Match it for a bonus', icon: 'lorc/archery-target', color: '#B42318', bg: '#FEE2E2' });

  const power = card.bonusPoints ?? 0;
  if (power > 0) out.push({ id: 'power', name: `+${power} damage`, says: 'Every time you match it', icon: 'lorc/fist', color: '#9A3412', bg: '#FFEDD5' });
  const coins = card.bonusMoney ?? 0;
  if (coins > 0) out.push({ id: 'coins', name: `+${coins} coins`, says: 'Every time you match it', icon: 'delapouite/two-coins', color: '#854D0E', bg: '#FEF3C7' });

  if (born) {
    for (const trait of ['color', 'shape', 'number', 'shading'] as const) {
      if (born[trait] === card[trait]) continue;
      const a = trait === 'shape' ? 'a ' : '';
      out.push({
        id: trait, name: `New ${TRAIT_WORD[trait]}`, says: `It was ${a}${traitWord(born, trait)}. Now it is ${a}${traitWord(card, trait)}`,
        icon: TRAIT_ICON[trait], ...(trait === 'shape' ? { craft: 'shapes-trio' as const } : null), color: '#0F6B62', bg: '#D5F0EA',
      });
    }
  } else if (!card.isTrapSpike && !card.isChrysalis) {
    out.push({ id: 'added', name: 'New card', says: 'It joined your deck on this climb', icon: 'delapouite/card-exchange', color: '#475569', bg: '#E2E8F0' });
  }
  return out;
};

export interface ChangedDeckCard { card: LabDeckCard; changes: DeckChange[] }

const lookOrder = (a: CardDna, b: CardDna): number =>
  DECK_COLORS.indexOf(a.color) - DECK_COLORS.indexOf(b.color)
  || DECK_SHAPES.indexOf(a.shape) - DECK_SHAPES.indexOf(b.shape)
  || DECK_SHADINGS.indexOf(a.shading) - DECK_SHADINGS.indexOf(b.shading)
  || a.number - b.number;

/** The deck as the Deck page shows it: most changed first, and the untouched cards by look. Never the order they come in. */
export const sortDeckByChanges = (deck: readonly LabDeckCard[]): { changed: ChangedDeckCard[]; plain: LabDeckCard[] } => {
  const changed: ChangedDeckCard[] = [];
  const plain: LabDeckCard[] = [];
  for (const card of deck) {
    const changes = deckCardChanges(card);
    if (changes.length > 0) changed.push({ card, changes });
    else plain.push(card);
  }
  // The engine's own order of worth, for cards with as many changes. Cards worth the same go by look.
  const worth = new Map(getDeckSummary(deck).superstarIds.map((id, i) => [id, i]));
  const kindOf = ({ changes }: ChangedDeckCard) => changes.map(c => c.name).join();
  const best = new Map<string, number>();
  for (const c of changed) best.set(kindOf(c), Math.min(best.get(kindOf(c)) ?? Infinity, worth.get(c.card.id) ?? 0));
  changed.sort((a, b) =>
    b.changes.length - a.changes.length
    || (best.get(kindOf(a)) ?? 0) - (best.get(kindOf(b)) ?? 0)
    || lookOrder(a.card, b.card)
    || a.card.id.localeCompare(b.card.id));
  plain.sort((a, b) => lookOrder(a, b) || a.id.localeCompare(b.id));
  return { changed, plain };
};

/** How many cards have each change, the most common first. */
export const countDeckChanges = (changed: readonly ChangedDeckCard[]): { change: DeckChange; count: number }[] => {
  const seen = new Map<DeckChangeId, { change: DeckChange; count: number }>();
  for (const { changes } of changed) {
    for (const change of changes) {
      const row = seen.get(change.id);
      if (row) row.count += 1;
      else seen.set(change.id, { change: { ...change, name: groupName(change) }, count: 1 });
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count);
};

/** A name for all cards with this change: "+20 coins" is one card's, "Pays coins" is the kind's. */
const groupName = (change: DeckChange): string =>
  change.id === 'power' ? 'Extra damage'
    : change.id === 'coins' ? 'Pays coins'
      : change.id === 'wild' ? 'Wild'
        : change.id === 'replay' ? 'Replay'
          : change.name;
