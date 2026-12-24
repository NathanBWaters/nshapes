import { type WeaponVfxProfile } from '@/fx/dopamineMax/types';
import { DopamineParticleEngine } from '@/fx/dopamineMax/particleEngine';
import { makeDopamineBurst,SAMPLE_DOPAMINE_SLOTS } from './testUtils/audioFxTestHarness';
import { WEAPON_DOPAMINE_PROFILES } from '@/fx/dopamineMax/weaponProfiles';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

describe('Dopamine Max 56-weapon VFX profiles', () => {

  it('guarantees ZERO choreography collisions across all 57 weapons: unique (pattern, path), unique (primary, secondary), and unique (pattern, primary)', () => {
    const allWeaponIds = Object.keys(WEAPON_DOPAMINE_PROFILES);
    expect(allWeaponIds.length).toBeGreaterThanOrEqual(57);

    const checkUnique = (label: string, keyOf: (p: WeaponVfxProfile) => string) => {
      const seen = new Map<string, string>();
      const collisions: string[] = [];
      for (const id of allWeaponIds) {
        const key = keyOf(WEAPON_DOPAMINE_PROFILES[id]);
        const prior = seen.get(key);
        if (prior) collisions.push(`${label}: ${id} collides with ${prior} (${key})`);
        else seen.set(key, id);
      }
      expect(collisions).toEqual([]);
    };

    checkUnique('pattern+path', p => `${p.particles.pattern}|${p.particles.path ?? 'default'}`);
    checkUnique('primary+secondary', p => `${p.particles.primary}|${p.particles.secondary ?? 'none'}`);
    checkUnique('pattern+primary', p => `${p.particles.pattern}|${p.particles.primary}`);
    checkUnique('fingerprint', p => `${p.destruction}|${p.signature}|${p.primaryColor.toUpperCase()}|${p.particles.primary}`);
  });

  it('simulates all 57 weapons through DopamineParticleEngine with finite trajectories, distinct motion profiles, and Calm-at-Rest settlement', () => {
    const slot = SAMPLE_DOPAMINE_SLOTS[1];
    const originY = slot.y + slot.h * 0.5;
    const allIds = Object.keys(WEAPON_DOPAMINE_PROFILES);
    const meanYs: Record<string, number> = {};

    for (let idx = 0; idx < allIds.length; idx++) {
      const id = allIds[idx];
      const profile = WEAPON_DOPAMINE_PROFILES[id];
      const engine = new DopamineParticleEngine();
      engine.setViewport(420, 740);
      engine.setEdgeBounce(true);
      engine.enqueue(makeDopamineBurst({
        id: `sim-${id}`,
        seed: 42000 + idx * 31,
        slotRects: [slot],
        sourcePoint: null,
        targetPoint: null,
        damage: 120,
        profile,
      }));
      for (let f = 0; f < 14; f++) engine.step(16.67);
      const live = engine.getParticles().filter(p => p.kind === 'burst');
      expect(live.length).toBeGreaterThan(0);
      expect(live.every(p => [p.x, p.y, p.vx, p.vy, p.rotation].every(Number.isFinite))).toBe(true);
      meanYs[id] = live.reduce((acc, p) => acc + p.y, 0) / live.length;

      for (let t = 0; t < 1600; t += 40) engine.step(40);
      expect(engine.isIdle()).toBe(true);
    }

    // Buoyant rising fire rises cleanly above origin while heavy tar/stone arcs lower
    expect(meanYs['flint-spark']).toBeLessThan(originY - 35);
    expect(meanYs['tar-pit']).toBeGreaterThan(meanYs['flint-spark'] + 45);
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
