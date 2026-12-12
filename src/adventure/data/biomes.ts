import type { BiomeDef, BiomeId } from '../types';

export const BIOMES: BiomeDef[] = [
  {
    id: 'meadow',
    name: 'Sunny Meadow',
    subtitle: 'Earth · Touchdown Crater Zone',
    starGate: 0,
    colors: {
      sky: '#E8F6E3',
      skyTop: '#DCF0D8',
      skyHorizon: '#F4F7E8',
      ground: '#B9E2A6',
      hillFar: '#CCE4BF',
      hillNear: '#B4D9A2',
      path: '#FFFFFF',
      accent: '#16AA98',
      ink: '#2F5D3A',
    },
    music: 'meadow',
    decor: ['lorc/flowers', 'lorc/clover', 'delapouite/sunflower'],
    skyIcon: { icon: 'lorc/sun', color: '#F5B800' },
  },
  {
    id: 'woods',
    name: 'Crash-Site Woods',
    subtitle: 'Earth · Climb to the Boarding Saucer',
    starGate: 10,
    colors: {
      sky: '#DCEBDD',
      skyTop: '#C9DFCE',
      skyHorizon: '#E8F1E6',
      ground: '#7FB38A',
      hillFar: '#A9CCB2',
      hillNear: '#85B391',
      path: '#F4EFEA',
      accent: '#2E7D4F',
      ink: '#1E3B27',
    },
    music: 'woods',
    decor: ['lorc/pine-tree', 'delapouite/bamboo', 'lorc/cobweb'],
    skyIcon: { icon: 'lorc/fluffy-cloud', color: '#FFFFFF' },
  },
  {
    id: 'canyon',
    name: 'S.S. Galaxy Noggin',
    subtitle: 'Aboard the Alien Spaceship',
    starGate: 24,
    colors: {
      sky: '#DCEBF2',
      skyTop: '#C5DDE8',
      skyHorizon: '#EBF4F8',
      ground: '#7EA5B8',
      hillFar: '#9BB9C9',
      hillNear: '#779CB0',
      path: '#FFF6E8',
      accent: '#1FA39A',
      ink: '#1D3C4D',
    },
    music: 'canyon',
    decor: ['lorc/campfire', 'delapouite/stone-pile', 'lorc/fireball'],
    skyIcon: { icon: 'delapouite/falling-star', color: '#38BDF8' },
  },
  {
    id: 'peaks',
    name: 'Planet Noggin-9',
    subtitle: 'The Alien Motherworld',
    starGate: 46,
    colors: {
      sky: '#EBE3FA',
      skyTop: '#DDD0F5',
      skyHorizon: '#F4EFFD',
      ground: '#B19BE0',
      hillFar: '#C8B8EA',
      hillNear: '#A78ED9',
      path: '#FFFBF2',
      accent: '#9333EA',
      ink: '#3B1E66',
    },
    music: 'peaks',
    decor: ['lorc/snowflake-1', 'lorc/pine-tree', 'lorc/crystal-shine'],
    skyIcon: { icon: 'lorc/crystal-shine', color: '#A855F7' },
  },
  {
    id: 'summit',
    name: 'Overlord’s Citadel',
    subtitle: 'The Alien Boss Castle',
    starGate: 76,
    colors: {
      sky: '#E6DCF7',
      skyTop: '#CEC0E8',
      skyHorizon: '#F2ECFA',
      ground: '#8C74B8',
      hillFar: '#A690CC',
      hillNear: '#836AAE',
      path: '#FFF9E8',
      accent: '#F5B82E',
      ink: '#2A164F',
    },
    music: 'summit',
    decor: ['lorc/mountaintop', 'delapouite/falling-star', 'lorc/comet-spark'],
    skyIcon: { icon: 'delapouite/falling-star', color: '#F5B82E' },
  },
];

export const getBiome = (id: BiomeId): BiomeDef => {
  const b = BIOMES.find(x => x.id === id);
  if (!b) throw new Error(`Unknown biome ${id}`);
  return b;
};

/** "World 2" style number of a region, in map order. */
export const worldNumber = (id: BiomeId): number => BIOMES.findIndex(b => b.id === id) + 1;
