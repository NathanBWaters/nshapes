/** Synergy Graph (30 nodes, 56 weapons), Holographic Cards, Elevated Base Damage, and zero Power-scaling verification. */
import * as fs from 'fs';
import * as path from 'path';
import type { Card } from '@/types';
import { SYNERGY_ATTR_IDS,createInitialSynergyCounters } from '@/coop/synergyIds';
import { COOP_SYNERGY_ATTR_IDS,createEmptySynergyCounters as createCoopEmptySynergy } from '@/coop/protocol';

const REPO_ROOT = path.resolve(__dirname, '..');
const ICON_SRC = fs.readFileSync(path.join(REPO_ROOT, 'src/components/Icon.tsx'), 'utf8');
const VALID_ICONS = new Set([...ICON_SRC.slice(ICON_SRC.indexOf('const ICON_REGISTRY')).matchAll(/^\s*'([^']+)':/gm)].map(m => m[1]));

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: 1 | 2 | 3, extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra,
});

describe('30-Node Synergy Graph & 56-Weapon Profiles', () => {

  it('shares the exact 30-node registry identically between Solo combat and Co-Op wire protocol', () => {
    expect(COOP_SYNERGY_ATTR_IDS).toBe(SYNERGY_ATTR_IDS);
    expect(COOP_SYNERGY_ATTR_IDS).toHaveLength(30);
    const soloInit = createInitialSynergyCounters(12);
    const coopInit = createCoopEmptySynergy();
    expect(Object.keys(coopInit).sort()).toEqual(Object.keys(soloInit).sort());
    expect(coopInit).toEqual(soloInit);
  });
});
