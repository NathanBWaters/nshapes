/** Save backup codes survive any text. */
import * as path from 'path';
import type { Card } from '@/types';
import { decodeBase64Url,encodeBase64Url } from '@/utils/codec';

import { storage } from '@/utils/storage';

const REPO_ROOT = path.resolve(__dirname, '..');
const SHAPES = ['oval', 'diamond', 'squiggle'] as const;
const COLORS = ['red', 'green', 'purple'] as const;
const mkCard = (
  id: string, shape: Card['shape'], color: Card['color'], number: Card['number'],
  shading: Card['shading'] = 'solid', background: Card['background'] = 'white', extra: Partial<Card> = {},
): Card => ({ id, shape, color, number, shading, background, selected: false, ...extra });

describe('[TP-18] save backup codes, version > 1 fallback & transactional evolution sync', () => {
  const mem = new Map<string, string>();
  let warnSpy: jest.SpyInstance;
  beforeEach(() => {
    mem.clear();
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(storage, 'getString').mockImplementation((k: string) => mem.get(k));
    jest.spyOn(storage, 'set').mockImplementation((k: string, v: string | number | boolean | ArrayBuffer) => { mem.set(k, String(v)); });
    jest.spyOn(storage, 'remove').mockImplementation((k: string) => mem.delete(k));
  });
  afterEach(() => { warnSpy.mockRestore(); jest.restoreAllMocks(); });

  it('base64url codec handles ASCII and multi-byte UTF-8 (emoji & accents) cleanly', () => {
    const sample = 'Piñata 🔥 Orange Tabby ★ 1-10 — Starfall Summit ✦';
    const encoded = encodeBase64Url(sample);
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeBase64Url(encoded)).toBe(sample);
  });
});
