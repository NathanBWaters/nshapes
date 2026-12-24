import type { ImageSourcePropType } from 'react-native';
import type { RigCharacterId } from '@/rig/types';
import { COAT_ART } from './coats.generated';
import type { HeroFace, HeroPartKey } from './types';

/** A coat swaps the painted pieces for dyed ones; joints, edges and faces stay as they are. */
export interface Coat { name: string; swatch: string; lidColor: string; browColor?: string; art: Partial<Record<HeroPartKey, ImageSourcePropType>>; }
export type CoatTable = Readonly<Record<RigCharacterId, Readonly<Record<string, Coat>>>>;

export const coatOf = (hero: RigCharacterId, id?: string | null): Coat | null => (id ? COAT_ART[hero]?.[id] ?? null : null);
export const coatsFor = (hero: RigCharacterId): readonly (Coat & { id: string })[] => Object.entries(COAT_ART[hero]).map(([id, c]) => ({ id, ...c }));

/** The hero's face with lids and fur brows in the coat's colours. */
export const facedFor = (face: HeroFace, coat: Coat | null): HeroFace => (!coat ? face
  : { ...face, lidColor: coat.lidColor, brows: face.brows && coat.browColor ? { ...face.brows, color: coat.browColor } : face.brows });

/** Eye colours anyone can wear. */
export const IRISES = [
  { id: 'honey', name: 'Honey', color: '#D9912B' }, { id: 'moss', name: 'Moss', color: '#6F9A3E' }, { id: 'lake', name: 'Lake', color: '#3E86C2' },
  { id: 'mint', name: 'Mint', color: '#35A493' }, { id: 'violet', name: 'Violet', color: '#8A5CC0' }, { id: 'rose', name: 'Rose', color: '#D2567E' }, { id: 'storm', name: 'Storm', color: '#75818F' },
] as const;
export const irisColorOf = (id?: string | null): string | undefined => IRISES.find((i) => i.id === id)?.color;
