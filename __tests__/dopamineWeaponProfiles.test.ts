import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { ALL_SCALING_PASSIVES, PASSIVES } from '@/adventure/data/passives';
import { EVENT_FX } from '@/adventure/fx/catalog';
import {
  ALL_BOARD_SIGNATURES,
  ALL_BURST_PATTERNS,
  ALL_DESTRUCTION_STYLES,
  ALL_PARTICLE_SHAPES,
  ALL_TETHER_STYLES,
  type WeaponVfxProfile,
} from '@/adventure/fx/dopamineMax/profileTypes';
import {
  DEFAULT_WEAPON_DOPAMINE_PROFILE,
  WEAPON_DOPAMINE_PROFILES,
  resolveWeaponDopamineProfile,
} from '@/adventure/fx/dopamineMax/weaponProfiles';
import {
  EVENT_DOPAMINE_PROFILES,
  PASSIVE_DOPAMINE_PROFILES,
  resolveBeatDopamineProfile,
} from '@/adventure/fx/dopamineMax/eventProfiles';
import type { PassiveId, RunEvent, RunEventType } from '@/adventure/types';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

const assertValidProfile = (label: string, profile: WeaponVfxProfile) => {
  expect(profile).toBeDefined();
  expect(HEX_COLOR_RE.test(profile.primaryColor)).toBe(true);
  expect(HEX_COLOR_RE.test(profile.secondaryColor)).toBe(true);
  expect(HEX_COLOR_RE.test(profile.coreColor)).toBe(true);
  expect(HEX_COLOR_RE.test(profile.inkColor)).toBe(true);
  expect(ALL_DESTRUCTION_STYLES).toContain(profile.destruction);
  expect(ALL_BOARD_SIGNATURES).toContain(profile.signature);
  expect(ALL_TETHER_STYLES).toContain(profile.tether);

  const p = profile.particles;
  expect(ALL_PARTICLE_SHAPES).toContain(p.primary);
  if (p.secondary) {
    expect(ALL_PARTICLE_SHAPES).toContain(p.secondary);
  }
  expect(ALL_BURST_PATTERNS).toContain(p.pattern);
  expect(p.count).toBeGreaterThan(0);
  expect(p.count).toBeLessThanOrEqual(40);
  expect(p.speedMin).toBeGreaterThanOrEqual(0);
  expect(p.speedMax).toBeGreaterThanOrEqual(p.speedMin);
  expect(p.sizeMin).toBeGreaterThan(0);
  expect(p.sizeMax).toBeGreaterThanOrEqual(p.sizeMin);
  // Calm-at-rest guarantee: every particle TTL strictly bounded <= 800 ms
  expect(p.ttlMs).toBeGreaterThan(0);
  expect(p.ttlMs).toBeLessThanOrEqual(800);
  if (p.palette) {
    expect(p.palette.length).toBeGreaterThan(0);
    for (const hex of p.palette) {
      expect({ label, hex, ok: HEX_COLOR_RE.test(hex) }).toEqual({ label, hex, ok: true });
    }
  }
};

describe('Dopamine Max 60-weapon VFX profiles', () => {
  it('provides a handcrafted profile for every single Armory weapon in ALL_ARMORY_WEAPON_IDS', () => {
    expect(ALL_ARMORY_WEAPON_IDS.length).toBeGreaterThanOrEqual(60);

    const missing = ALL_ARMORY_WEAPON_IDS.filter(id => !(id in WEAPON_DOPAMINE_PROFILES));
    expect(missing).toEqual([]);

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const profile = WEAPON_DOPAMINE_PROFILES[id];
      assertValidProfile(`weapon:${id}`, profile);
      expect(resolveWeaponDopamineProfile(id)).toBe(profile);
    }

    expect(resolveWeaponDopamineProfile(null)).toBe(DEFAULT_WEAPON_DOPAMINE_PROFILE);
    expect(resolveWeaponDopamineProfile('nonexistent-weapon')).toBe(DEFAULT_WEAPON_DOPAMINE_PROFILE);
  });

  it('actively uses all 16 CardDestructionStyles, 24 ParticleShapes, 18 BoardSignatureKinds, 6 TetherStyles, and 6 burst patterns across the Armory', () => {
    const destructions = new Set<string>();
    const primaryShapes = new Set<string>();
    const allUsedShapes = new Set<string>();
    const signatures = new Set<string>();
    const tethers = new Set<string>();
    const patterns = new Set<string>();

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const p = WEAPON_DOPAMINE_PROFILES[id];
      destructions.add(p.destruction);
      primaryShapes.add(p.particles.primary);
      allUsedShapes.add(p.particles.primary);
      if (p.particles.secondary) allUsedShapes.add(p.particles.secondary);
      signatures.add(p.signature);
      tethers.add(p.tether);
      patterns.add(p.particles.pattern);
    }

    expect([...destructions].sort()).toEqual([...ALL_DESTRUCTION_STYLES].sort());
    expect([...primaryShapes].sort()).toEqual([...ALL_PARTICLE_SHAPES].sort());
    expect([...allUsedShapes].sort()).toEqual([...ALL_PARTICLE_SHAPES].sort());
    expect([...signatures].sort()).toEqual([...ALL_BOARD_SIGNATURES].sort());
    expect([...tethers].sort()).toEqual([...ALL_TETHER_STYLES].sort());
    expect([...patterns].sort()).toEqual([...ALL_BURST_PATTERNS].sort());
  });

  it('guarantees zero duplicate (destruction, signature, primaryColor, particles.primary) fingerprints across all Armory weapons', () => {
    const seen = new Map<string, string>();
    const duplicates: string[] = [];

    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const p = WEAPON_DOPAMINE_PROFILES[id];
      const key = `${p.destruction}|${p.signature}|${p.primaryColor.toUpperCase()}|${p.particles.primary}`;
      const prior = seen.get(key);
      if (prior) {
        duplicates.push(`${id} collides with ${prior} (${key})`);
      } else {
        seen.set(key, id);
      }
    }

    expect(duplicates).toEqual([]);
  });

  it('matches signature hero weapon motifs and physics', () => {
    expect(WEAPON_DOPAMINE_PROFILES['blast-powder']).toMatchObject({
      destruction: 'shatter-blast',
      signature: 'blast-crater',
      particles: { primary: 'shard', secondary: 'smoke', pattern: 'radial' },
    });
    expect(WEAPON_DOPAMINE_PROFILES['prismatic-ray']).toMatchObject({
      destruction: 'prism-vaporise',
      signature: 'prism-beam',
      tether: 'beam',
      rainbow: true,
      particles: { primary: 'prism-tri', secondary: 'spark' },
    });
    expect(WEAPON_DOPAMINE_PROFILES['chaos-shard']).toMatchObject({
      destruction: 'pinball-ricochet',
      signature: 'ricochet-bolt',
      tether: 'lightning',
      particles: { primary: 'lightning-seg', secondary: 'spark' },
    });
    expect(WEAPON_DOPAMINE_PROFILES['flint-spark'].destruction).toBe('inferno-char');
    expect(WEAPON_DOPAMINE_PROFILES['flint-spark'].signature).toBe('inferno-wave');
    expect(WEAPON_DOPAMINE_PROFILES['flint-spark'].particles.primary).toBe('ember');
    expect(WEAPON_DOPAMINE_PROFILES['flint-spark'].particles.gravity).toBeLessThan(0);

    expect(WEAPON_DOPAMINE_PROFILES['glass-sword']).toMatchObject({
      destruction: 'slice-diagonal',
      signature: 'katana-slash',
      particles: { primary: 'shard', secondary: 'eye-glint', pattern: 'slash' },
    });
    expect(WEAPON_DOPAMINE_PROFILES.pinata).toMatchObject({
      destruction: 'pinata-confetti',
      signature: 'pinata-burst',
      particles: { primary: 'confetti', secondary: 'star4', pattern: 'fountain' },
    });
    expect(WEAPON_DOPAMINE_PROFILES['fortunes-favor']).toMatchObject({
      destruction: 'coin-mint',
      signature: 'gold-fountain',
      particles: { primary: 'coin', secondary: 'star4', pattern: 'fountain' },
    });
  });
});

describe('Dopamine Max event & passive VFX profiles', () => {
  it('covers every core fighter passive in PASSIVES with valid bounded profiles', () => {
    const passiveIds = Object.keys(PASSIVES) as PassiveId[];
    expect(passiveIds.length).toBeGreaterThanOrEqual(20);

    for (const id of passiveIds) {
      const profile = PASSIVE_DOPAMINE_PROFILES[id];
      expect(profile).toBeDefined();
      assertValidProfile(`passive:${id}`, profile);
    }
  });

  it('covers every RunEventType in EVENT_FX and resolves cleanly via resolveBeatDopamineProfile', () => {
    const allEventTypes = Object.keys(EVENT_FX) as RunEventType[];
    expect(allEventTypes.length).toBeGreaterThan(50);

    for (let i = 0; i < allEventTypes.length; i += 1) {
      const type = allEventTypes[i];
      const entry = EVENT_DOPAMINE_PROFILES[type];
      expect(entry).toBeDefined();
      assertValidProfile(`event:${type}`, entry);

      const resolved = resolveBeatDopamineProfile({ event: { id: i + 1, type } });
      assertValidProfile(`resolved:${type}`, resolved);
      expect(resolved).toBe(entry);
    }
  });

  it('resolves weapon, passive, scaling passive, and evolution sources cleanly', () => {
    // Direct weapon source
    const swordBeat = resolveBeatDopamineProfile({
      event: { id: 1, type: 'rule', text: 'Glass Sword' },
      sourceWeaponId: 'glass-sword',
    });
    expect(swordBeat).toBe(WEAPON_DOPAMINE_PROFILES['glass-sword']);

    // Parsed weapon source from RunEvent.source
    const parsedWeaponBeat = resolveBeatDopamineProfile({
      event: { id: 2, type: 'hit', source: 'w1:rally-horn#0' },
    });
    expect(parsedWeaponBeat).toBe(WEAPON_DOPAMINE_PROFILES['rally-horn']);

    // Direct passive source
    const freezeBeat = resolveBeatDopamineProfile({
      event: { id: 3, type: 'rule' },
      sourcePassiveId: 'deep_freeze',
    });
    expect(freezeBeat).toBe(PASSIVE_DOPAMINE_PROFILES.deep_freeze);

    // Late-game scaling passive source
    const scalingId = ALL_SCALING_PASSIVES[0].id;
    const scalingBeat = resolveBeatDopamineProfile({
      event: { id: 4, type: 'rule' },
      sourcePassiveId: scalingId,
    });
    assertValidProfile(`scaling:${scalingId}`, scalingBeat);
    expect(scalingBeat.icon).toBe(ALL_SCALING_PASSIVES[0].icon);

    // Evolution ignition & combat proc
    const sampleEvo = WEAPON_EVOLUTIONS[0];
    const evoStart = resolveBeatDopamineProfile({
      event: { id: 5, type: 'evolution_start' },
      sourceEvoId: sampleEvo.id,
      sourceWeaponId: sampleEvo.weaponId,
    });
    assertValidProfile(`evoStart:${sampleEvo.id}`, evoStart);
    expect(evoStart.icon).toBe(sampleEvo.icon);
    expect(evoStart.rainbow).toBe(true);

    const evoProc = resolveBeatDopamineProfile({
      event: { id: 6, type: 'blast' },
      sourceEvoId: sampleEvo.id,
    });
    assertValidProfile(`evoProc:${sampleEvo.id}`, evoProc);
    expect(evoProc.destruction).toBe(WEAPON_DOPAMINE_PROFILES[sampleEvo.weaponId].destruction);
    expect(evoProc.signature).toBe(WEAPON_DOPAMINE_PROFILES[sampleEvo.weaponId].signature);
    expect(evoProc.icon).toBe(sampleEvo.icon);
  });

  it('preserves unmistakable friend-vs-foe polarity and global climax identities', () => {
    const foeEvents: RunEventType[] = ['dud', 'bomb', 'face_down', 'foe_strike', 'hurt', 'shuffle', 'trap_placed'];
    for (const type of foeEvents) {
      const event: RunEvent = { id: 100, type };
      const profile = resolveBeatDopamineProfile({ event, sourceWeaponId: 'fortunes-favor' });
      expect(profile).toBe(EVENT_DOPAMINE_PROFILES[type]);
      // Villain palettes stay in dark obsidian ink & crimson/obsidian mood
      expect(profile.inkColor).toBe('#14080E');
    }

    expect(resolveBeatDopamineProfile({ event: { id: 101, type: 'rainbow' } }).rainbow).toBe(true);
    expect(resolveBeatDopamineProfile({ event: { id: 102, type: 'perfect_parry' } }).signature).toBe('orbit-cross');
    expect(resolveBeatDopamineProfile({ event: { id: 103, type: 'board_wipe' } }).signature).toBe('blast-crater');
    expect(resolveBeatDopamineProfile({ event: { id: 104, type: 'foe_defeated' } }).rainbow).toBe(true);
  });
});
