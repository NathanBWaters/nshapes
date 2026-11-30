import { EmoteDef } from '../types';
import { EMOTES_BY_ID } from './emoteClips';

export { EMOTES, EMOTES_BY_ID } from './emoteClips';

export function getEmoteById(id?: string | null): EmoteDef | null {
  if (!id) return null;
  return EMOTES_BY_ID[id] ?? null;
}
