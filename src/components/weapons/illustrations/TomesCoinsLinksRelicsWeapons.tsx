import { STROKE } from '@/components/illustration/primitives';
import { COLORS } from '@/utils/colors';
import { WeaponRelic, relic } from '../types';

const Y = COLORS.actionYellow;
const T = COLORS.logicTeal;
const W = '#FFFFFF';

const NEURAL_EDGES: readonly (readonly [number, number, number, number])[] = [
  [50, 50, 24, 28], [50, 50, 76, 28], [50, 50, 20, 64], [50, 50, 80, 64],
  [50, 50, 50, 16], [50, 50, 50, 84], [24, 28, 50, 16], [76, 28, 50, 16],
  [20, 64, 50, 84], [80, 64, 50, 84],
];

export const TOMES_COINS_LINKS_RELICS_WEAPON_RELICS: Record<string, WeaponRelic> = {
  'Arcane Codex': relic('tome', () => {
    const pages = 'M 16 47 C 28 43, 41 46, 50 53 C 59 46, 72 43, 84 47 L 81 76 C 70 72, 59 74, 50 81 C 41 74, 30 72, 19 76 Z';
    return [
      ['p', 'M 10 52 L 46 58 L 54 58 L 90 52 L 86 83 L 54 88 L 46 88 L 14 83 Z', '#7E22CE', 3.3],
      ['pg', '10,52 21,54 20,63 11,61', Y, 2.2], ['pg', '90,52 79,54 80,63 89,61', Y, 2.2],
      ['p', pages, '#FAF5FF', 3],
      ['p', 'M 50 53 C 59 46, 72 43, 84 47 L 81 76 C 70 72, 59 74, 50 81 Z', '#EDE9FE'],
      ['p', pages, 'none', 3],
      ['l', 50, 53, 50, 81, STROKE, 2.6, { strokeLinecap: 'butt' }],
      ['oc', 50, 29, 18, '#C084FC', 5.5, 2.6],
      ['pg', '50,11 55,24 68,29 55,34 50,47 45,34 32,29 45,24', Y, 2.6],
      ['c', 50, 29, 4, W],
    ];
  }),

  "Fortune's Favor": relic('coin', (t) => [
    ['c', 50, 52, 35, '#F59E0B', 3.4], ['c', 50, 52, 27, Y, 2.8],
    ['pg', '33,63 31,42 43,50 50,36 57,50 69,42 67,63', '#F59E0B', 2.9],
    ['c', 50, 56, 3, t.gem, 1.8],
    ['pg', '78,12 81,20 89,23 81,26 78,34 75,26 67,23 75,20', W, 2.2],
    ['p', 'M 23 38 C 27 29, 34 23, 43 21', 'none', 3.2, { stroke: W }],
  ]),

  "Fortune's Blessing": relic('coin', () => [
    ['oe', 50, 17, 22, 6.5, Y, 6.5, 3],
    ['p', 'M 30 50 L 7 32 C 7 46, 13 55, 22 57 C 13 61, 17 72, 31 67 Z', W, 3.1],
    ['p', 'M 70 50 L 93 32 C 93 46, 87 55, 78 57 C 87 61, 83 72, 69 67 Z', W, 3.1],
    ['c', 50, 57, 25, '#F59E0B', 3.3], ['c', 50, 57, 19, Y, 2.6],
    ['pg', '50,42 54,53 65,57 54,61 50,72 46,61 35,57 46,53', W, 2.2],
  ]),

  'Link Stone': relic('connector', (t) => [
    ['p', 'M 50 86 C 28 72, 18 55, 20 40 C 22 27, 34 22, 44 29 L 50 35 L 56 29 C 66 22, 78 27, 80 40 C 82 55, 72 72, 50 86 Z', '#FB7185', 3.4],
    ['p', 'M 50 83 C 67 70, 76 55, 77 42 L 50 54 Z', '#E11D48'],
    ['ol', 21, 43, 76, 63, '#94A3B8', 9, 4, { strokeDasharray: '7 5' }],
    ['ol', 79, 43, 24, 63, '#94A3B8', 9, 4, { strokeDasharray: '7 5' }],
    ['c', 50, 53, 6, t.metalHighlight, 2.6],
  ]),

  'Revenge Linker': relic('connector', () => [
    ['p', 'M 46 84 C 26 71, 16 55, 18 40 C 20 28, 31 23, 41 30 L 47 36 L 42 48 L 48 59 L 42 71 Z', '#E11D48', 3.3],
    ['p', 'M 54 84 C 74 71, 84 55, 82 40 C 80 28, 69 23, 59 30 L 53 36 L 49 47 L 56 58 L 50 70 Z', '#9F1239', 3.3],
    ['ol', 33, 45, 67, 42, '#C084FC', 6.5, 3.2],
    ['ol', 35, 60, 65, 63, '#C084FC', 6.5, 3.2],
    ['pg', '50,18 45,35 53,35 47,53', 'none', 3, { stroke: Y, strokeLinecap: 'round' }],
  ]),

  'Web Spinner': relic('connector', () => [
    ['g', { stroke: STROKE, strokeWidth: 3.2, strokeLinecap: 'round' }, [
      ['l', 50, 12, 50, 88], ['l', 12, 50, 88, 50], ['l', 23, 23, 77, 77], ['l', 77, 23, 23, 77],
    ]],
    ['pg', '50,16 74,26 84,50 74,74 50,84 26,74 16,50 26,26', '#E0F2FE', 2.9, { fillOpacity: 0.35 }],
    ['pg', '50,31 63,37 69,50 63,63 50,69 37,63 31,50 37,37', 'none', 2.6, { stroke: '#0284C7' }],
    ['c', 50, 50, 6, '#38BDF8', 2.5], ['c', 74, 26, 4, W, 2], ['c', 26, 74, 3.8, '#BAE6FD', 2],
  ]),

  'Echo Chamber': relic('connector', () => [
    ['oc', 39, 50, 24, '#F59E0B', 11, 5.2], ['oc', 61, 50, 24, T, 11, 5.2],
    ['op', 'M 50 29 A 24 24 0 0 1 63 50', '#F59E0B', 11, 5.2, { strokeLinecap: 'butt' }],
    ['c', 50, 50, 5, W, 2.4],
  ]),

  'Neural Network': relic('connector', () => [
    ['g', { stroke: STROKE, strokeWidth: 6, strokeLinecap: 'round' }, NEURAL_EDGES.map(([x1, y1, x2, y2]) => ['l', x1, y1, x2, y2] as const)],
    ['g', { stroke: '#22D3EE', strokeWidth: 2.8, strokeLinecap: 'round' }, NEURAL_EDGES.map(([x1, y1, x2, y2]) => ['l', x1, y1, x2, y2] as const)],
    ['c', 50, 16, 7, '#EC4899', 2.8], ['c', 24, 28, 7, '#22D3EE', 2.8], ['c', 76, 28, 7, '#22D3EE', 2.8],
    ['c', 20, 64, 7, '#EC4899', 2.8], ['c', 80, 64, 7, '#EC4899', 2.8], ['c', 50, 84, 7, '#22D3EE', 2.8],
    ['c', 50, 50, 12, '#A855F7', 3.2], ['c', 50, 50, 5.5, W],
  ]),

  'Desperate Measures': relic('explosive', () => [
    ['p', 'M 24 46 C 24 23, 36 14, 50 14 C 64 14, 76 23, 76 46 C 76 57, 70 63, 64 66 L 64 79 L 36 79 L 36 66 C 30 63, 24 57, 24 46 Z', '#FFF7ED', 3.4],
    ['l', 45, 70, 45, 79, STROKE, 2.6, { strokeLinecap: 'butt' }], ['l', 55, 70, 55, 79, STROKE, 2.6, { strokeLinecap: 'butt' }],
    ['c', 39, 47, 7.5, STROKE], ['c', 61, 47, 7.5, STROKE], ['c', 61, 47, 4, '#EF4444'],
    ['pg', '50,53 46,62 54,62', STROKE],
    ['p', 'M 55 15 L 49 28 L 57 32 L 51 42', 'none', 3.2, { stroke: '#EF4444' }],
    ['p', 'M 39 54 L 39 85', 'none', 3.4, { stroke: Y }],
    ['p', 'M 27 89 Q 39 79 51 89 Z', Y, 2.4],
  ]),

  'Soul Harvest': relic('laser', (t) => [
    ['r', 19, 14, 62, 72, '#18181B', 3.4, 6], ['r', 19, 14, 11, 72, '#27272A', 3, 4],
    ['pg', '81,14 69,14 81,26', t.metal, 2.2], ['pg', '81,86 69,86 81,74', t.metal, 2.2],
    ['p', 'M 57 27 A 18 18 0 1 0 57 73 A 14 14 0 1 1 57 27 Z', '#E2E8F0', 2.6],
    ['c', 57, 50, 10, '#E11D48', 2.8], ['c', 55, 47, 3.5, '#FDA4AF'],
  ]),

  'Life Link': relic('vitality', () => [
    ['op', 'M 50 34 C 53 20, 65 15, 74 20', '#F59E0B', 5.5, 2.6, { strokeDasharray: '3 2.5' }],
    ['pg', '76,9 79,16 86,19 79,22 76,29 73,22 66,19 73,16', Y, 2.2],
    ['p', 'M 50 88 C 28 74, 18 57, 20 42 C 22 29, 34 25, 44 32 L 50 38 L 56 32 C 66 25, 78 29, 80 42 C 82 57, 72 74, 50 88 Z', '#E11D48', 3.4],
    ['op', 'M 26 48 L 43 54 L 50 38 M 43 54 L 54 65 L 75 52 M 54 65 L 50 86', Y, 5.5, 2.8],
    ['c', 43, 54, 3.5, W],
  ]),
};
