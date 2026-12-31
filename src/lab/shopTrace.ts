/**
 * Pure Summit Peak Shop & Treasure Chest Trace Helpers (`src/lab/shopTrace.ts`).
 *
 * Captures a compact, strictly bounded, chronological trace of every Shop & Chest visit
 * (exact three-card rolls, prices, affordability, belt-block status, buys, Blood Shop hearts,
 * Black Market gifts, Buy & Fuse, belt Fuses, Evolutions, locks, rerolls, heals, skips)
 * so we can debug any full Summit run end-to-end and analyze item pick vs. skip rates
 * on TrioEvo's single wide `fight_ended` event (zero extra PostHog events).
 */
import type {
  LabRarity,
  LabShopActionRecord,
  LabShopChestLog,
  LabShopOfferKind,
  LabShopRollOfferSnapshot,
  LabShopRollSnapshot,
  LabShopVisitLog,
} from './types';

export const MAX_SHOP_TRACE_ROLLS = 16;
export const MAX_SHOP_TRACE_ACTIONS = 64;
export const MAX_SHOP_TRACE_OFFERED_IDS = 32;
export const MAX_SHOP_TRACE_BOUGHT_IDS = 24;
export const MAX_SHOP_TRACE_LOCKED_IDS = 8;

const pushUniqueCapped = (list: string[], id: string, cap: number): void => {
  if (id && !list.includes(id) && list.length < cap) {
    list.push(id);
  }
};

export const cloneShopVisitLog = (log: LabShopVisitLog | null | undefined): LabShopVisitLog | null => {
  if (!log) return null;
  return {
    ...log,
    ...(log.chest
      ? {
          chest: {
            ...log.chest,
            choices: log.chest.choices.map(c => ({ ...c })),
          },
        }
      : {}),
    rolls: log.rolls.map(r => ({
      ...r,
      offers: r.offers.map(o => ({ ...o })),
    })),
    actions: log.actions.map(a =>
      a.type === 'chest_claim' || a.type === 'chest_skip'
        ? { ...a, choices: [...a.choices] }
        : { ...a }
    ),
    offeredIds: [...log.offeredIds],
    affordableIds: [...log.affordableIds],
    boughtIds: [...log.boughtIds],
    skippedIds: [...log.skippedIds],
    skippedAffordableIds: [...log.skippedAffordableIds],
    lockedOutIds: [...log.lockedOutIds],
  };
};

export const createShopVisitLog = (params: {
  forFloor: number;
  coinsIn: number;
  heartsIn: number;
  maxHeartsIn: number;
  beltIn: number;
  beltMax: number;
  chestChoices?: { id: string; kind: LabShopOfferKind; rarity: LabRarity }[];
}): LabShopVisitLog => ({
  forFloor: params.forFloor,
  coinsIn: Math.max(0, Math.round(params.coinsIn)),
  coinsOut: Math.max(0, Math.round(params.coinsIn)),
  heartsIn: Math.max(0, Math.round(params.heartsIn)),
  heartsOut: Math.max(0, Math.round(params.heartsIn)),
  maxHeartsIn: Math.max(1, Math.round(params.maxHeartsIn)),
  maxHeartsOut: Math.max(1, Math.round(params.maxHeartsIn)),
  beltIn: Math.max(0, Math.round(params.beltIn)),
  beltMax: Math.max(1, Math.round(params.beltMax)),
  ...(params.chestChoices && params.chestChoices.length > 0
    ? {
        chest: {
          choices: params.chestChoices.slice(0, 6).map(c => ({ ...c })),
          pickedId: null,
        } satisfies LabShopChestLog,
      }
    : {}),
  rolls: [],
  actions: [],
  offeredIds: [],
  affordableIds: [],
  boughtIds: [],
  skippedIds: [],
  skippedAffordableIds: [],
  lockedOutIds: [],
  healed: false,
});

export const appendShopRollToLog = (
  log: LabShopVisitLog,
  roll: number,
  coins: number,
  offers: LabShopRollOfferSnapshot[]
): LabShopVisitLog => {
  const next = cloneShopVisitLog(log)!;
  next.coinsOut = Math.max(0, Math.round(coins));
  const cleanOffers = offers.slice(0, 8).map(o => ({ ...o }));
  if (next.rolls.length < MAX_SHOP_TRACE_ROLLS) {
    next.rolls.push({ roll, coins: Math.max(0, Math.round(coins)), offers: cleanOffers });
  } else {
    next.truncatedRolls = (next.truncatedRolls ?? 0) + 1;
  }
  for (const o of cleanOffers) {
    pushUniqueCapped(next.offeredIds, o.id, MAX_SHOP_TRACE_OFFERED_IDS);
    if (o.affordable) {
      pushUniqueCapped(next.affordableIds, o.id, MAX_SHOP_TRACE_OFFERED_IDS);
    }
  }
  return next;
};

/**
 * Re-checks affordability on remaining unsold offers in the latest roll after a mid-shop
 * price drop (e.g. Coupon Clip / Abyssal Hook) or freed belt slot (e.g. Fusion).
 */
export const refreshLatestRollAffordability = (
  log: LabShopVisitLog,
  updates: readonly { id: string; price: number; affordable: boolean; beltBlocked?: boolean }[]
): LabShopVisitLog => {
  const next = cloneShopVisitLog(log)!;
  const lastRoll = next.rolls[next.rolls.length - 1];
  for (const u of updates) {
    if (u.affordable) {
      pushUniqueCapped(next.affordableIds, u.id, MAX_SHOP_TRACE_OFFERED_IDS);
    }
    if (lastRoll) {
      const target = lastRoll.offers.find(o => o.id === u.id);
      if (target) {
        if (u.affordable) {
          target.affordable = true;
          delete target.beltBlocked;
        }
        if (u.price < target.price) {
          target.price = u.price;
        }
      }
    }
  }
  return next;
};

export const appendShopActionToLog = (
  log: LabShopVisitLog,
  action: LabShopActionRecord,
  after?: { coins?: number; hearts?: number; maxHearts?: number; healed?: boolean }
): LabShopVisitLog => {
  const next = cloneShopVisitLog(log)!;
  if (next.actions.length < MAX_SHOP_TRACE_ACTIONS) {
    next.actions.push(
      action.type === 'chest_claim' || action.type === 'chest_skip'
        ? { ...action, choices: [...action.choices] }
        : { ...action }
    );
  } else {
    next.truncatedActions = (next.truncatedActions ?? 0) + 1;
  }

  if (action.type === 'buy' || action.type === 'buy_fuse') {
    if (next.boughtIds.length < MAX_SHOP_TRACE_BOUGHT_IDS) {
      next.boughtIds.push(action.itemId);
    }
  } else if (action.type === 'chest_claim') {
    if (!next.chest) {
      next.chest = {
        choices: action.choices.slice(0, 6).map(id => ({ id, kind: action.kind, rarity: 1 })),
        pickedId: action.itemId,
      };
    } else {
      next.chest.pickedId = action.itemId;
      delete next.chest.skippedCoins;
    }
  } else if (action.type === 'chest_skip') {
    if (!next.chest) {
      next.chest = {
        choices: action.choices.slice(0, 6).map(id => ({ id, kind: 'relic', rarity: 1 })),
        pickedId: null,
        skippedCoins: action.coins,
      };
    } else {
      next.chest.pickedId = null;
      next.chest.skippedCoins = action.coins;
    }
  } else if (action.type === 'heal') {
    next.healed = true;
  }

  if (after?.coins !== undefined) next.coinsOut = Math.max(0, Math.round(after.coins));
  if (after?.hearts !== undefined) next.heartsOut = Math.max(0, Math.round(after.hearts));
  if (after?.maxHearts !== undefined) next.maxHeartsOut = Math.max(1, Math.round(after.maxHearts));
  if (after?.healed) next.healed = true;
  return next;
};

/**
 * Computes derived flat summaries (`offeredIds`, `affordableIds`, `boughtIds`, `skippedIds`,
 * `skippedAffordableIds`, `lockedOutIds`) so PostHog HogQL and CLI analyzers can query
 * pick/skip rates directly without nested JSON gymnastics.
 */
export const finalizeShopVisitLog = (
  log: LabShopVisitLog,
  after: {
    coinsOut: number;
    heartsOut: number;
    maxHeartsOut: number;
    lockedOutIds: readonly string[];
    leftInShop?: boolean;
  }
): LabShopVisitLog => {
  const next = cloneShopVisitLog(log)!;
  next.coinsOut = Math.max(0, Math.round(after.coinsOut));
  next.heartsOut = Math.max(0, Math.round(after.heartsOut));
  next.maxHeartsOut = Math.max(1, Math.round(after.maxHeartsOut));

  const offeredIds: string[] = [];
  const affordableIds: string[] = [];
  for (const id of next.offeredIds) pushUniqueCapped(offeredIds, id, MAX_SHOP_TRACE_OFFERED_IDS);
  for (const id of next.affordableIds) pushUniqueCapped(affordableIds, id, MAX_SHOP_TRACE_OFFERED_IDS);
  for (const r of next.rolls) {
    for (const o of r.offers) {
      pushUniqueCapped(offeredIds, o.id, MAX_SHOP_TRACE_OFFERED_IDS);
      if (o.affordable) pushUniqueCapped(affordableIds, o.id, MAX_SHOP_TRACE_OFFERED_IDS);
    }
  }

  const boughtIds = next.boughtIds.slice(0, MAX_SHOP_TRACE_BOUGHT_IDS);
  const boughtSet = new Set(boughtIds);

  const lockedOutIds: string[] = [];
  for (const id of after.lockedOutIds) {
    pushUniqueCapped(lockedOutIds, id, MAX_SHOP_TRACE_LOCKED_IDS);
  }
  const lockedSet = new Set(lockedOutIds);

  const skippedIds = offeredIds
    .filter(id => !boughtSet.has(id) && !lockedSet.has(id))
    .slice(0, MAX_SHOP_TRACE_OFFERED_IDS);
  const skippedAffordableIds = affordableIds
    .filter(id => !boughtSet.has(id) && !lockedSet.has(id))
    .slice(0, MAX_SHOP_TRACE_OFFERED_IDS);

  next.offeredIds = offeredIds;
  next.affordableIds = affordableIds;
  next.boughtIds = boughtIds;
  next.lockedOutIds = lockedOutIds;
  next.skippedIds = skippedIds;
  next.skippedAffordableIds = skippedAffordableIds;
  if (after.leftInShop !== undefined) {
    next.leftInShop = after.leftInShop;
  } else {
    delete next.leftInShop;
  }
  return next;
};

/** Pretty-prints a single Shop/Chest visit trace for CLI dossiers (`scripts/fetch-game.ts`). */
export const formatShopVisitLines = (log: LabShopVisitLog, heading?: string): string[] => {
  const lines: string[] = [];
  const title =
    heading ??
    `Shop before Floor ${log.forFloor}${log.leftInShop ? ' [LEFT IN SHOP]' : ''}`;
  lines.push(
    `${title} | Coins ${log.coinsIn}¢ -> ${log.coinsOut}¢ | Hearts ${log.heartsIn}/${log.maxHeartsIn} -> ${log.heartsOut}/${log.maxHeartsOut} | Belt ${log.beltIn}/${log.beltMax}${log.healed ? ' | HEALED' : ''}`
  );

  if (log.chest) {
    const opts = log.chest.choices.map(c => `${c.id}(T${c.rarity})`).join(', ');
    const res = log.chest.pickedId
      ? `CLAIMED ${log.chest.pickedId}`
      : `SKIPPED (+${log.chest.skippedCoins ?? 0}¢)`;
    lines.push(`  Chest: [${opts}] -> ${res}`);
  }

  const boughtByRoll = new Map<string, string>();
  const lockedSet = new Set(log.lockedOutIds);
  for (const act of log.actions) {
    if (act.type === 'buy') {
      boughtByRoll.set(`${act.roll}:${act.itemId}`, `BOUGHT:${act.pay}`);
    } else if (act.type === 'buy_fuse') {
      boughtByRoll.set(`${act.roll}:${act.itemId}`, `BUY+FUSE:${act.unionId}`);
    }
  }
  const boughtAny = new Set(log.boughtIds);

  for (const r of log.rolls) {
    const label = r.roll === 0 ? 'Roll 0' : `Reroll ${r.roll}`;
    const cards = r.offers.map(o => {
      const outcome =
        boughtByRoll.get(`${r.roll}:${o.id}`) ??
        (boughtAny.has(o.id)
          ? 'BOUGHT'
          : lockedSet.has(o.id)
            ? 'LOCKED'
            : o.beltBlocked
              ? 'BELT-FULL'
              : o.affordable
                ? 'PASSED'
                : 'TOO-COSTLY');
      const flags = [
        o.carried ? 'carry' : '',
        o.sig ? 'sig' : '',
        o.gift ? 'gift' : '',
        o.fit ? 'fit' : '',
      ]
        .filter(Boolean)
        .join(',');
      const priceLabel = o.gift ? '0¢' : `${o.price}¢`;
      return `${o.id}(${o.kind[0].toUpperCase()}·T${o.rarity}·${priceLabel}${flags ? `·${flags}` : ''})[${outcome}]`;
    });
    lines.push(`  ${label} (${r.coins}¢): ${cards.join(' | ')}`);
  }
  if (log.truncatedRolls) {
    lines.push(`  ... +${log.truncatedRolls} more reroll(s) truncated`);
  }

  if (log.actions.length > 0) {
    const summary = log.actions.map(a => {
      switch (a.type) {
        case 'chest_claim': return `chest:${a.itemId}`;
        case 'chest_skip': return `chest:skip(+${a.coins}¢)`;
        case 'buy': return `buy:${a.itemId}(${a.pay === 'heart' ? '-1max♥' : `${a.price}¢`})`;
        case 'buy_fuse': return `buy+fuse:${a.itemId}+${a.partnerId}->${a.unionId}(${a.pay === 'heart' ? '-1max♥+' : `${a.price}+`}${a.fuseFee}¢)`;
        case 'fuse': return `fuse:${a.weaponA}+${a.weaponB}->${a.unionId}(${a.fee}¢)`;
        case 'evolve': return `evo:${a.weaponId}:${a.branch}`;
        case 'lock': return `lock:${a.itemId}`;
        case 'unlock': return `unlock:${a.itemId}`;
        case 'reroll': return `reroll(${a.free ? 'free' : `${a.cost}¢`})`;
        case 'free_reroll_gift': return 'gift_reroll';
        case 'heal': return `heal(${a.cost}¢->${a.heartsAfter}♥)`;
        case 'reorder': return `reorder(${a.from}->${a.to})`;
        case 'forge_slot': return `forge_slot(#${a.slot},${a.cost}¢)`;
        case 'forge_link': return `forge_link(${a.cost}¢)`;
      }
    });
    lines.push(`  Actions: ${summary.join(' -> ')}${log.truncatedActions ? ` (+${log.truncatedActions} more)` : ''}`);
  } else {
    lines.push('  Actions: (none)');
  }

  if (log.skippedAffordableIds.length > 0) {
    lines.push(`  Passed while affordable: ${log.skippedAffordableIds.join(', ')}`);
  }
  return lines;
};
