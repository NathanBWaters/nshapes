/**
 * Everything in Summit Peak that can be rated: weapons and what they become, items, heroes and their passives.
 * Pure TypeScript with zero RN imports, so the in-app deck and the Node CLI share one list.
 */
import type { IconName } from '@/components/Icon';
import type { CharacterName } from '@/types';
import { LAB_FIGHTER_PASSIVES, LAB_RARITY_MAP, LAB_RELICS, LAB_WEAPONS } from '@/lab/catalog';
import { feedbackItemKey, type FeedbackTargetType, type ItemFeedbackTargetType } from './protocol';

export interface FeedbackCatalogItem {
  key: string; targetType: ItemFeedbackTargetType; targetId: string;
  name: string; subtitle: string; copyText: string; icon: IconName;
  /** The Summit weapon or item to draw, when there is one. */
  lab?: { kind: 'weapon' | 'relic'; id: string; evolved?: boolean };
  /** The hero to draw, for a hero or their passive. */
  hero?: CharacterName;
  parentId?: string; searchHaystack: string;
}

type Draft = Omit<FeedbackCatalogItem, 'key' | 'searchHaystack'>;

const evoId = (weaponId: string): string => `${weaponId}-evolved`;

const buildCatalog = (): readonly FeedbackCatalogItem[] => {
  const drafts: Draft[] = [
    ...LAB_WEAPONS.map((w): Draft => ({
      targetType: 'weapon', targetId: w.id, name: w.name, subtitle: `${LAB_RARITY_MAP[w.rarity].label} weapon`,
      copyText: w.summary, icon: w.icon, lab: { kind: 'weapon', id: w.id },
    })),
    ...LAB_WEAPONS.map((w): Draft => ({
      targetType: 'evolution', targetId: evoId(w.id), name: w.evoName, subtitle: `${w.name}, evolved`,
      copyText: w.evoSummary, icon: w.icon, lab: { kind: 'weapon', id: w.id, evolved: true }, parentId: w.id,
    })),
    ...LAB_RELICS.map((r): Draft => ({
      targetType: 'passive', targetId: r.id, name: r.name,
      subtitle: `${LAB_RARITY_MAP[r.rarity].label} item${r.signatureOf ? ` · made for ${r.signatureOf}` : ''}`,
      copyText: r.summary, icon: r.icon, lab: { kind: 'relic', id: r.id },
    })),
    ...LAB_FIGHTER_PASSIVES.map((p): Draft => ({
      targetType: 'fighter', targetId: p.fighter, name: p.fighter, subtitle: p.title,
      copyText: p.summary, icon: p.icon, hero: p.fighter,
    })),
  ];
  return drafts.map(d => ({
    ...d, key: feedbackItemKey(d.targetType, d.targetId),
    searchHaystack: `${d.name} ${d.targetId} ${d.subtitle} ${d.copyText}`.toLowerCase(),
  }));
};

let cached: { items: readonly FeedbackCatalogItem[]; byKey: ReadonlyMap<string, FeedbackCatalogItem> } | null = null;
const catalog = () => {
  if (!cached) {
    const items = buildCatalog();
    cached = { items, byKey: new Map(items.map(item => [item.key, item])) };
  }
  return cached;
};

export const getFeedbackCatalog = (): readonly FeedbackCatalogItem[] => catalog().items;

export const lookupFeedbackItem = (targetType: FeedbackTargetType, targetId: string): FeedbackCatalogItem | undefined =>
  catalog().byKey.get(feedbackItemKey(targetType, targetId));

/** The words on the card today, saved with a rating so a later change can be told apart. */
export const getCurrentCopySnapshot = (targetType: FeedbackTargetType, targetId: string): string =>
  lookupFeedbackItem(targetType, targetId)?.copyText ?? '';

/** An item and what is rated on the same page: a weapon comes with what it becomes. */
export const relatedItemsForFeedbackTarget = (targetType: FeedbackTargetType, targetId: string): FeedbackCatalogItem[] => {
  const item = lookupFeedbackItem(targetType, targetId);
  const base = item?.parentId ? lookupFeedbackItem('weapon', item.parentId) : item;
  if (!base) return [];
  const evolved = base.targetType === 'weapon' ? lookupFeedbackItem('evolution', evoId(base.targetId)) : undefined;
  return evolved ? [base, evolved] : [base];
};
