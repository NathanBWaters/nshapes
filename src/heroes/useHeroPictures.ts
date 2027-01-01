/** Is a hero's picture here yet? In a browser its painted pieces come over the line, and until they do a hero is two floating eyes. */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { resolveRigCharacterId } from '@/rig/mannequin';
import type { CharacterName } from '@/types';
import { prefetchImageSources } from '@/utils/imagePreload';
import { HERO_KITS } from './heroKits.generated';

/** On a very slow line: better half a hero than none. */
const LONGEST_WAIT_MS = 4000;
const here = new Set<CharacterName>();

export const useHeroPictures = (hero: CharacterName): boolean => {
  const known = Platform.OS !== 'web' || here.has(hero);
  const [came, setCame] = useState<CharacterName | null>(null);
  useEffect(() => {
    if (known) return;
    let gone = false;
    const show = () => { here.add(hero); if (!gone) setCame(hero); };
    const id = resolveRigCharacterId(hero);
    const late = setTimeout(show, LONGEST_WAIT_MS);
    void prefetchImageSources(id ? Object.values(HERO_KITS[id]).flatMap(piece => [piece.src, piece.rim]) : []).then(show, show);
    return () => { gone = true; clearTimeout(late); };
  }, [hero, known]);
  return known || came === hero;
};
