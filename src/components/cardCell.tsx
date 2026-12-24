import React, { createContext, useContext, useMemo } from 'react';

type CardCell = { w: number; h: number };

/** Size of one card on the board, so its badges know how much room there is (`cardBadges.ts`). */
const CardCellContext = createContext<CardCell | null>(null);

export const CardCellProvider: React.FC<CardCell & { children?: React.ReactNode }> = ({ w, h, children }) => {
  const cell = useMemo(() => (w > 0 && h > 0 ? { w, h } : null), [w, h]);
  return <CardCellContext.Provider value={cell}>{children}</CardCellContext.Provider>;
};

export const useCardCell = (): CardCell | null => useContext(CardCellContext);
