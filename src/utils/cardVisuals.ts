/** Card SVG geometry, display vocabulary, and colour-blind safe card colours. */
import type { Background, Color, Shape } from '@/types';
import { COLORS } from './colors';

export const CARD_SVG_WIDTH = 24;
export const CARD_SVG_HEIGHT = 30;
export const CARD_STROKE_WIDTH = 1.9;
export const CARD_STRIPE_PITCH = 3.8;

export const CARD_SHAPE_GEOMETRY = {
  circle: { cx: 12, cy: 15, r: 9.4 },
  trianglePoints: '12,2.2 22,26.8 2,26.8',
  boltPoints: '14.8,1.8 12.5,11.8 22.4,9.2 9.2,28.2 11.5,18.2 1.6,20.8',
} as const;

export const SHAPE_DISPLAY_NAME: Record<Shape, string> = { oval: 'Circle', diamond: 'Triangle', squiggle: 'Bolt' };
export const SHAPE_PLURAL_NAME: Record<Shape, string> = { oval: 'Circles', diamond: 'Triangles', squiggle: 'Bolts' };

export const CARD_LIGHT_COLORS: Record<Color, string> = { red: '#DF5A00', green: '#007ED9', purple: '#940E65' };
export const CARD_DARK_COLORS: Record<Color, string> = { red: '#FFAC24', green: '#7CE4FF', purple: '#E6459E' };

export const CARD_STOCK_BACKGROUND: Record<Background, string> = {
  white: COLORS.canvasWhite,
  beige: '#E2ECF7',
  charcoal: '#383838',
};

export const CARD_STOCK_BORDER: Partial<Record<Background, string>> = { beige: '#6489B8' };

export const getCardShapeColor = (color: string, background?: Background): string => {
  const dark = background === 'charcoal';
  const palette = dark ? CARD_DARK_COLORS : CARD_LIGHT_COLORS;
  return color === 'red' || color === 'green' || color === 'purple'
    ? palette[color]
    : dark ? COLORS.canvasWhite : COLORS.slateCharcoal;
};

export const getCardStockBackground = (background?: Background): string =>
  (background && CARD_STOCK_BACKGROUND[background]) ?? CARD_STOCK_BACKGROUND.white;

export const formatShapeName = (shape: Shape, plural = false): string =>
  (plural ? SHAPE_PLURAL_NAME : SHAPE_DISPLAY_NAME)[shape];
