/** What a present in the Shop costs the one who gives it, and brings the one who gets it. */
export const LAB_GIFT_COINS = 15;

/** The coins of a gift travel in its label ("+15¢ & +1 ♥ Care Package"), because that is what the server lets through. */
export const giftCoins = (label?: string): number => {
  const said = /\+(\d+)¢/.exec(label ?? '');
  return said ? Math.max(5, Number(said[1])) : LAB_GIFT_COINS;
};
