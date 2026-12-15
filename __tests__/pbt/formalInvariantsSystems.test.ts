/**
 * Formal Implicit Invariants — Property-Based & Exhaustive Proofs (Subsystems 3, 4 & 5)
 *
 * Covers:
 *  - Subsystem 3 (Progression, Synergy Graph & Save Migration):
 *    INV-025: Campaign level DAG acyclicity & biome star-gate solvability
 *    INV-026: Golden Rescue Map Keys 1:1 bijection & canonical fighter roster closure
 *    INV-027: All 56 Armory weapons & all 168 evolutions reachable in Campaign + Summit
 *    INV-028: 30-Node Synergy Graph completeness, honesty & Solo/Co-Op parity
 *    INV-029: Workshop upgrade & full-respec 100% coin conservation law
 *    INV-030 (idempotence): hydrateAdventureSave(hydrateAdventureSave(s)) == hydrateAdventureSave(s)
 *    INV-033: Base64Url UTF-8 bijection & TRIOEVO1 backup code round-trip + tamper detection (PBT)
 *  - Subsystem 4 (Spire & Co-Op Protocol/Algebra):
 *    INV-034: Spire Act Map DAG integrity, reachability & zero intra-Act duplicates (PBT)
 *    INV-035: Spire Shop zero-arbitrage law across all 56 weapons × Lv1–5 (Exhaustive)
 *    INV-036: Co-Op map vote consensus & ready-barrier algebra (Exhaustive 1–4P)
 *    INV-037: Co-Op fighter/synergy allowlist parity & total message parser safety (PBT)
 *  - Subsystem 5 (Audio, Lifecycle & Motion):
 *    INV-042: All 15 fighter voices registered with distinct timbres & fundamental <= 2400 Hz
 *    INV-043: All 56 Armory weapons have distinct voices & 168 distinct evolution themes
 *    INV-045: Audio theory monotonicity, octave folding & nextGridTime bounds (PBT)
 *    INV-046: Perf watchdog cleanup idempotence
 *    INV-047 (proven core laws): volumeScale, geometricShakeKeyframes, staggerDelay, cascadeDelay (PBT)
 */
import * as fc from 'fast-check';
import { LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { BIOMES } from '@/adventure/data/biomes';
import { levelChallengesOf, levelMaxStars } from '@/adventure/data/levelChallenges';
import { MAP_KEYS, RESCUABLE_FIGHTERS } from '@/adventure/data/mapKeys';
import { FIGHTERS, FIGHTER_COMPLEXITY_ORDER } from '@/adventure/data/fighters';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/weaponEvolutions';
import { challengeBonusRewardOf, clearRewardOf, starRewards } from '@/adventure/data/rewards';
import { BOUNTIES } from '@/adventure/data/bounties';
import { UPGRADES } from '@/adventure/data/upgrades';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import {
  STARTER_EVOLUTION_ID,
  applyLevelResult,
  buyUpgrade,
  canBuyUpgrade,
  createMaxedSave,
  createNewSave,
  isLevelUnlocked,
  refundAllCamp,
  refundableCoins,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import { decodeFullSaveBackup, encodeFullSaveBackup } from '@/adventure/saveShare';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import { generateActMap } from '@/spire/engine/mapGen';
import {
  MAX_SUMMIT_WEAPONS,
  createSpireRun,
  spireWeaponSellValue,
  standaloneWeaponShopPrice,
} from '@/spire/engine/runState';
import {
  evaluateMapVoteConsensus,
  evaluateReadyBarrier,
} from '@/spire/engine/coopHelpers';
import { SPIRE_WEAPON_POOL } from '@/spire/data/encounters';
import { createInitialSpireMeta } from '@/spire/save';
import {
  COOP_FIGHTER_NAMES,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  COOP_SYNERGY_ATTR_IDS,
  parseClientMessage,
  parseServerMessage,
} from '@/coop/protocol';
import { chip, foldFreq } from '@/audio/chip';
import {
  FIGHTER_VOICE_IDS,
  FIGHTER_VOICE_META,
  isFighterVoiceId,
  playFighterVoice,
} from '@/audio/fighterVoices';
import {
  evolutionTheme,
  hasWeaponVoice,
  themeSignature,
  voiceSignature,
  weaponVoice,
} from '@/audio/voices';
import { SYNTHWAVE_SONG_IDS, getSongPack } from '@/audio/songPacks';
import { degreeToFreq, nextGridTime } from '@/audio/theory';
import {
  getPerfSnapshot,
  registerFrameLoop,
  registerInterval,
  resetPerfViolations,
} from '@/utils/perfWatchdog';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  STAGGER,
  cascadeDelay,
  geometricShakeKeyframes,
  staggerDelay,
  volumeScale,
} from '@/utils/motion';
import type { FighterCallKind, ModeName } from '@/audio/types';
import type { LevelDef } from '@/adventure/types';

// ---------------------------------------------------------------------------
// SUBSYSTEM 3: Progression, Synergy Graph & Save Migration
// ---------------------------------------------------------------------------
describe('Subsystem 3: Formal Progression, Synergy Graph & Save Migration Invariants', () => {
  it('INV-025: Campaign level DAG acyclicity, parent integrity, biome star-gate solvability & sequential reachability (Exhaustive)', () => {
    const byId = new Map(LEVELS.map(l => [l.id, l]));
    for (const lvl of LEVELS) {
      const seen = new Set<string>([lvl.id]);
      let cur: LevelDef | undefined = lvl;
      while (cur?.branchOf || cur?.forkOf) {
        const parentId = cur.branchOf ?? cur.forkOf!;
        expect(byId.has(parentId)).toBe(true);
        expect(seen.has(parentId)).toBe(false);
        seen.add(parentId);
        cur = byId.get(parentId);
      }
    }

    let cumStars = 0;
    for (const biome of BIOMES) {
      expect(cumStars).toBeGreaterThanOrEqual(biome.starGate);
      const biomeLevels = LEVELS.filter(l => l.biome === biome.id);
      for (const l of biomeLevels) cumStars += levelMaxStars(l);
    }

    // Sequential play from a fresh save unlocks every main-road level
    let save = createNewSave();
    for (const lvl of LEVELS) {
      if (!lvl.branchOf && !lvl.forkOf) {
        expect(isLevelUnlocked(save, lvl)).toBe(true);
      }
      save = applyLevelResult(save, lvl, levelMaxStars(lvl), 0, undefined, {
        cleared: true,
        completedChallengeIds: levelChallengesOf(lvl).map(c => c.id),
      }).save;
    }
  });

  it('INV-026: Golden Rescue Map Keys 1:1 bijection & canonical fighter roster closure (Exhaustive)', () => {
    const canonical = new Set(CANONICAL_FIGHTER_LIST);
    expect(FIGHTERS).toHaveLength(canonical.size);
    for (const f of FIGHTERS) {
      expect(canonical.has(f.name)).toBe(true);
    }

    const rescuable = RESCUABLE_FIGHTERS.map(f => f.name);
    expect(MAP_KEYS).toHaveLength(rescuable.length);
    const keyFighters = new Set(MAP_KEYS.map(k => k.defaultFighter));
    expect(keyFighters.size).toBe(rescuable.length);
    for (const f of rescuable) {
      expect(keyFighters.has(f)).toBe(true);
    }

    const complexitySet = new Set(FIGHTER_COMPLEXITY_ORDER);
    expect(complexitySet.size).toBe(rescuable.length);
    for (const f of rescuable) {
      expect(complexitySet.has(f)).toBe(true);
    }

    const mainIds = MAIN_LEVELS.map(l => l.id);
    for (const k of MAP_KEYS) {
      const a = mainIds.indexOf(k.afterLevel);
      const b = mainIds.indexOf(k.beforeLevel);
      expect(a).toBeGreaterThanOrEqual(0);
      expect(b).toBe(a + 1);
    }
  });

  it('INV-027: All 56 Armory weapons & all 168 evolutions reachable in Campaign + Starfall Summit (Exhaustive)', () => {
    expect(ALL_ARMORY_WEAPON_IDS).toHaveLength(56);
    expect(WEAPON_EVOLUTIONS).toHaveLength(168);

    const campaignWeapons = new Set<string>();
    const campaignEvos = new Set<string>([STARTER_EVOLUTION_ID]);
    for (const lvl of LEVELS) {
      for (const r of starRewards(lvl)) {
        for (const w of r.weapons ?? []) campaignWeapons.add(w);
        if (r.evolution) campaignEvos.add(r.evolution);
      }
      const clr = clearRewardOf(lvl);
      for (const w of clr.weapons ?? []) campaignWeapons.add(w);
      if (clr.evolution) campaignEvos.add(clr.evolution);
      const bonus = challengeBonusRewardOf(lvl);
      if (bonus) {
        for (const w of bonus.weapons ?? []) campaignWeapons.add(w);
        if (bonus.evolution) campaignEvos.add(bonus.evolution);
      }
    }
    for (const b of BOUNTIES) {
      for (const w of b.reward.weapons ?? []) campaignWeapons.add(w);
      if (b.reward.evolution) campaignEvos.add(b.reward.evolution);
    }
    const spirePool = new Set<string>(SPIRE_WEAPON_POOL);

    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      expect(armoryBaseWeapon(wid)).toBeDefined();
      expect(campaignWeapons.has(wid)).toBe(true);
      expect(spirePool.has(wid)).toBe(true);
      expect(WEAPON_EVOLUTIONS.filter(e => e.weaponId === wid)).toHaveLength(3);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      expect(campaignEvos.has(evo.id)).toBe(true);
    }
  });

  it('INV-028: 30-Node Synergy Graph completeness, honesty & Solo/Co-Op parity (Exhaustive)', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    expect(COOP_SYNERGY_ATTR_IDS).toEqual(SYNERGY_ATTR_IDS);
    const audit = auditSynergyGraph();
    expect(audit.passingNodes).toBe(audit.totalNodes);
    expect(audit.honestyIssues).toEqual([]);
  });

  it('INV-029: Workshop upgrade & full respec 100% coin conservation law (PBT)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 5000, max: 100000 }),
        fc.array(fc.constantFrom(...UPGRADES.map(u => u.id)), { minLength: 1, maxLength: 25 }),
        (startCoins, purchaseSeq) => {
          let save = {
            ...createMaxedSave(),
            coins: startCoins,
            upgrades: {},
            weaponTuning: {},
          };
          const initialBudget = save.coins + refundableCoins(save);
          for (const uid of purchaseSeq) {
            if (canBuyUpgrade(save, uid)) {
              save = buyUpgrade(save, uid);
              expect(save.coins + refundableCoins(save)).toBe(initialBudget);
            }
          }
          const refunded = refundAllCamp(save);
          expect(refunded.coins).toBe(initialBudget);
          expect(refundableCoins(refunded)).toBe(0);
        }
      ),
      { numRuns: 80, seed: 20260407 }
    );
  });

  it('INV-030 (Idempotence): hydrateAdventureSave is strictly idempotent over arbitrary partial/malformed objects (PBT)', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant({ version: 1 }),
          fc.record({
            version: fc.oneof(fc.constant(1), fc.constant(2)),
            coins: fc.oneof(fc.integer({ min: -50, max: 10000 }), fc.constant(Number.NaN)),
            selectedFighter: fc.oneof(
              fc.constantFrom(...CANONICAL_FIGHTER_LIST),
              fc.constant('Badger'),
              fc.constant('Pelican'),
              fc.constant('UnknownBeast')
            ),
            armory: fc.array(fc.constantFrom(...ALL_ARMORY_WEAPON_IDS, 'fire_starter', 'bogus-weapon'), {
              maxLength: 8,
            }),
          })
        ),
        raw => {
          const once = hydrateAdventureSave(raw);
          expect(once).not.toBeNull();
          const twice = hydrateAdventureSave(JSON.parse(JSON.stringify(once)));
          expect(twice).toEqual(once);
          expect(Number.isFinite(once!.coins)).toBe(true);
          expect(once!.coins).toBeGreaterThanOrEqual(0);
        }
      ),
      { numRuns: 100, seed: 20260408 }
    );
  });

  it('INV-033: Base64Url UTF-8 bijection & TRIOEVO1 backup code round-trip + tamper detection (PBT)', () => {
    // Valid Unicode scalar strings (excluding lone surrogates, which RFC 3629 rejects)
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 120 }), text => {
        // Strip lone surrogates so we test valid Unicode scalar values
        const scalar = text.replace(/[\uD800-\uDFFF]/g, '');
        const enc = encodeBase64Url(scalar);
        expect(enc).not.toMatch(/[+/=]/);
        expect(decodeBase64Url(enc)).toBe(scalar);
      }),
      { numRuns: 150, seed: 20260409 }
    );

    const save = createMaxedSave();
    const meta = createInitialSpireMeta();
    const code = encodeFullSaveBackup(save, meta, null);
    expect(code.startsWith('TRIOEVO1:')).toBe(true);
    const decoded = decodeFullSaveBackup(code);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.adventure.coins).toBe(save.coins);
      expect(decoded.adventure.selectedFighter).toBe(save.selectedFighter);
    }

    // Legacy pre-rebrand backup codes remain restorable
    const legacyCode = `NSHAPES1:${code.slice('TRIOEVO1:'.length)}`;
    const legacyDecoded = decodeFullSaveBackup(legacyCode);
    expect(legacyDecoded.ok).toBe(true);
    if (legacyDecoded.ok) {
      expect(legacyDecoded.adventure.coins).toBe(save.coins);
    }

    // Flipping a single payload character must fail checksum integrity
    const parts = code.split(':');
    const flipped = parts[2][0] === 'A' ? 'B' : 'A';
    const tampered = `${parts[0]}:${parts[1]}:${flipped}${parts[2].slice(1)}`;
    expect(decodeFullSaveBackup(tampered).ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// SUBSYSTEM 4: Spire & Co-Op Protocol / Algebra
// ---------------------------------------------------------------------------
describe('Subsystem 4: Formal Spire & Co-Op Protocol Invariants', () => {
  it('INV-034: Spire Act Map DAG integrity, forward edges, reachability & zero intra-Act duplicate encounters/events (PBT)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 100000 }),
        fc.constantFrom(0, 3, 6, 10),
        (act, seed, asc) => {
          const map = generateActMap(act, seed, asc);
          const byId = new Map(map.nodes.map(n => [n.id, n]));
          expect(byId.size).toBe(map.nodes.length);

          const inDeg = new Map<string, number>(map.nodes.map(n => [n.id, 0]));
          const enemies = new Set<string>();
          const events = new Set<string>();

          for (const n of map.nodes) {
            if (n.encounter) {
              expect(enemies.has(n.encounter.name)).toBe(false);
              enemies.add(n.encounter.name);
            }
            if (n.eventId) {
              expect(events.has(n.eventId)).toBe(false);
              events.add(n.eventId);
            }
            for (const nxtId of n.next) {
              const target = byId.get(nxtId);
              expect(target).toBeDefined();
              expect(target!.row).toBe(n.row + 1);
              if (n.row < map.rows - 2) {
                expect(Math.abs(target!.col - n.col)).toBeLessThanOrEqual(1);
              }
              inDeg.set(nxtId, (inDeg.get(nxtId) ?? 0) + 1);
            }
          }

          for (const n of map.nodes) {
            if (n.row > 0) expect(inDeg.get(n.id)!).toBeGreaterThanOrEqual(1);
            if (n.row < map.rows - 1) expect(n.next.length).toBeGreaterThanOrEqual(1);
          }
        }
      ),
      { numRuns: 80, seed: 20260410 }
    );
  });

  it('INV-035: Spire Shop zero-arbitrage law (sellValue < buyPrice for all 56 weapons × Lv1–5 × all scales, Exhaustive)', () => {
    const scales = [0.7, 0.85, 1.0, 1.15, 1.35, 1.6];
    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      for (let lv = 1; lv <= 5; lv++) {
        const sell = spireWeaponSellValue(wid, lv);
        for (const sc of scales) {
          for (const onSale of [false, true]) {
            const buy = standaloneWeaponShopPrice(wid, lv, sc, onSale);
            expect(sell).toBeLessThan(buy);
          }
        }
      }
    }
    const run = createSpireRun('Corgi', 7, 0);
    expect(run.weapons.length).toBeGreaterThanOrEqual(1);
    expect(run.weapons.length).toBeLessThanOrEqual(MAX_SUMMIT_WEAPONS);
  });

  it('INV-036: Co-Op map vote consensus & ready-barrier algebra (Exhaustive 1–4P)', () => {
    const reachable = ['n1', 'n2'];
    const choices: (string | null)[] = [null, 'n1', 'n2', 'unreachable'];
    for (const nPlayers of [1, 2, 3, 4]) {
      const pids = Array.from({ length: nPlayers }, (_, i) => `p${i}`);
      const total = Math.pow(choices.length, nPlayers);
      for (let mask = 0; mask < total; mask++) {
        let tmp = mask;
        const votes: Record<string, string | null> = {};
        for (let p = 0; p < nPlayers; p++) {
          votes[pids[p]] = choices[tmp % choices.length];
          tmp = Math.floor(tmp / choices.length);
        }
        const res = evaluateMapVoteConsensus(votes, pids, reachable);
        const allAgreedOnReachable =
          votes[pids[0]] !== null &&
          reachable.includes(votes[pids[0]]!) &&
          pids.every(p => votes[p] === votes[pids[0]]);
        expect(res.status === 'agreed').toBe(allAgreedOnReachable);
      }

      for (let rmask = 0; rmask < 1 << nPlayers; rmask++) {
        const readyMap: Record<string, boolean> = {};
        for (let i = 0; i < nPlayers; i++) readyMap[pids[i]] = Boolean(rmask & (1 << i));
        const rb = evaluateReadyBarrier(readyMap, pids);
        expect(rb.allReady).toBe(rmask === (1 << nPlayers) - 1);
      }
    }
  });

  it('INV-037: Co-Op allowlist parity & total wire message parser safety under arbitrary fuzz payloads (PBT)', () => {
    expect(COOP_FIGHTER_NAMES).toEqual(CANONICAL_FIGHTER_LIST);
    expect(COOP_SYNERGY_ATTR_IDS).toEqual(SYNERGY_ATTR_IDS);

    fc.assert(
      fc.property(fc.anything(), payload => {
        const c = parseClientMessage(payload);
        const s = parseServerMessage(payload);
        if (c && c.type === 'DEAL_DAMAGE') {
          expect(Number.isFinite(c.amount)).toBe(true);
          expect(c.amount).toBeGreaterThanOrEqual(0);
          expect(c.amount).toBeLessThanOrEqual(COOP_MAX_SINGLE_HIT_DAMAGE);
        }
        if (s && s.type === 'ERROR') {
          expect(typeof s.message).toBe('string');
        }
      }),
      { numRuns: 300, seed: 20260411 }
    );
  });
});

// ---------------------------------------------------------------------------
// SUBSYSTEM 5: Audio, Lifecycle & Motion
// ---------------------------------------------------------------------------
describe('Subsystem 5: Formal Audio, Lifecycle & Motion Invariants', () => {
  it('INV-042: All 15 canonical fighter voices registered with distinct timbres & <= 2400 Hz Tier B fundamental ceiling', () => {
    expect(FIGHTER_VOICE_IDS).toHaveLength(CANONICAL_FIGHTER_LIST.length);
    const sigs = new Set<string>();
    for (const f of CANONICAL_FIGHTER_LIST) {
      expect(isFighterVoiceId(f)).toBe(true);
      const m = FIGHTER_VOICE_META[f];
      const sig = `${m.primaryInst}|${m.secondary}`;
      expect(sigs.has(sig)).toBe(false);
      sigs.add(sig);
    }

    const makeParam = (init = 0) => ({
      value: init,
      setValueAtTime: () => makeParam(init),
      linearRampToValueAtTime: () => makeParam(init),
      exponentialRampToValueAtTime: () => makeParam(init),
      setTargetAtTime: () => makeParam(init),
      cancelScheduledValues: () => makeParam(init),
      cancelAndHoldAtTime: () => makeParam(init),
    });
    const makeNode = () => ({ connect: (d: unknown) => d, disconnect: () => {} });
    const mockCtx = {
      currentTime: 0,
      sampleRate: 44100,
      state: 'running',
      destination: makeNode(),
      createGain: () => ({ ...makeNode(), gain: makeParam(1) }),
      createBiquadFilter: () => ({
        ...makeNode(),
        type: 'lowpass',
        frequency: makeParam(1000),
        Q: makeParam(1),
        gain: makeParam(0),
      }),
      createOscillator: () => ({
        ...makeNode(),
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        setPeriodicWave: () => {},
        start: () => {},
        stop: () => {},
      }),
      createStereoPanner: () => ({ ...makeNode(), pan: makeParam(0) }),
      createWaveShaper: () => ({ ...makeNode(), curve: null, oversample: 'none' }),
      createDynamicsCompressor: () => ({
        ...makeNode(),
        threshold: makeParam(-24),
        knee: makeParam(30),
        ratio: makeParam(12),
        attack: makeParam(0.003),
        release: makeParam(0.25),
      }),
      createDelay: () => ({ ...makeNode(), delayTime: makeParam(0) }),
      createConvolver: () => ({ ...makeNode(), buffer: null }),
      createBuffer: (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) }),
      createBufferSource: () => ({
        ...makeNode(),
        buffer: null,
        loop: false,
        playbackRate: makeParam(1),
        start: () => {},
        stop: () => {},
      }),
      createPeriodicWave: () => ({}),
    } as unknown as AudioContext;

    const restore = chip.useContext(mockCtx);
    const origPlay = chip.play.bind(chip);
    const origTone = chip.tone.bind(chip);
    let maxFundamentalHz = 0;

    (chip as unknown as { play: typeof origPlay }).play = (p, o) => {
      if (Number.isFinite(o.freq)) maxFundamentalHz = Math.max(maxFundamentalHz, o.freq);
      if (o.slideTo !== undefined && Number.isFinite(o.slideTo)) {
        maxFundamentalHz = Math.max(maxFundamentalHz, o.slideTo);
      }
      return origPlay(p, o);
    };
    (chip as unknown as { tone: typeof origTone }).tone = o => {
      if (Number.isFinite(o.freq)) maxFundamentalHz = Math.max(maxFundamentalHz, o.freq);
      if (o.slideTo !== undefined && Number.isFinite(o.slideTo)) {
        maxFundamentalHz = Math.max(maxFundamentalHz, o.slideTo);
      }
      return origTone(o);
    };

    try {
      const modes: ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];
      const kinds: FighterCallKind[] = ['signature', 'cheer', 'hurt'];
      const packs = [null, ...SYNTHWAVE_SONG_IDS.map(id => getSongPack(id))];
      for (const fighter of FIGHTER_VOICE_IDS) {
        for (const kind of kinds) {
          for (const mode of modes) {
            for (const key of [0, 5, 11]) {
              for (const pack of packs) {
                expect(
                  playFighterVoice(fighter, kind, {
                    t: 0.1,
                    g: 0.06,
                    mode,
                    key,
                    root: 0,
                    pack,
                    barAt: 0,
                  })
                ).toBe(true);
              }
            }
          }
        }
      }
    } finally {
      (chip as unknown as { play: typeof origPlay }).play = origPlay;
      (chip as unknown as { tone: typeof origTone }).tone = origTone;
      restore();
    }

    expect(maxFundamentalHz).toBeGreaterThan(0);
    expect(maxFundamentalHz).toBeLessThanOrEqual(2400.01);
  });

  it('INV-043: All 56 Armory weapons have unique voices & 168 unique evolution themes (Exhaustive)', () => {
    const wSigs = new Set<string>();
    for (const wid of ALL_ARMORY_WEAPON_IDS) {
      expect(hasWeaponVoice(wid)).toBe(true);
      const sig = voiceSignature(weaponVoice(wid));
      expect(wSigs.has(sig)).toBe(false);
      wSigs.add(sig);
    }
    const eSigs = new Set<string>();
    for (const evo of WEAPON_EVOLUTIONS) {
      const sig = themeSignature(evolutionTheme(evo.id, evo.weaponId, evo.slotIndex));
      expect(eSigs.has(sig)).toBe(false);
      eSigs.add(sig);
    }
  });

  it('INV-045: Audio theory monotonicity, octave folding <= maxHz & nextGridTime bounds (PBT)', () => {
    const modes: ModeName[] = ['lydian', 'ionian', 'mixolydian', 'dorian', 'aeolian'];
    for (const mode of modes) {
      for (let key = 0; key < 12; key++) {
        let prev = 0;
        for (let deg = -14; deg <= 28; deg++) {
          const hz = degreeToFreq(mode, key, deg, 4);
          expect(hz).toBeGreaterThan(prev);
          prev = hz;
        }
      }
    }

    fc.assert(
      fc.property(
        fc.double({ min: 30, max: 15000, noNaN: true }),
        fc.double({ min: 200, max: 4000, noNaN: true }),
        (hz, cap) => {
          const folded = foldFreq(hz, cap);
          expect(Number.isFinite(folded)).toBe(true);
          expect(folded).toBeGreaterThan(0);
          expect(folded).toBeLessThanOrEqual(cap + 1e-9);
        }
      ),
      { numRuns: 200, seed: 20260412 }
    );

    fc.assert(
      fc.property(
        fc.double({ min: -10, max: 1000, noNaN: true }),
        fc.double({ min: 0, max: 10, noNaN: true }),
        fc.double({ min: 0.05, max: 2, noNaN: true }),
        (earliest, origin, gridDur) => {
          const t = nextGridTime(earliest, origin, gridDur);
          expect(t).toBeGreaterThanOrEqual(earliest - 1e-9);
          expect(t).toBeLessThanOrEqual(earliest + gridDur + 1e-9);
        }
      ),
      { numRuns: 150, seed: 20260413 }
    );
  });

  it('INV-046: Perf watchdog registerFrameLoop & registerInterval cleanup is strictly idempotent', () => {
    __setAppActiveForTests(true);
    resetPerfViolations();
    const before = getPerfSnapshot();
    const u1 = registerFrameLoop('pbt-loop');
    const u2 = registerFrameLoop('pbt-loop');
    const i1 = registerInterval('pbt-interval');
    // Double-dispose of u1 must not decrement u2
    u1();
    u1();
    const mid = getPerfSnapshot();
    expect(mid.activeFrameLoops).toBe(before.activeFrameLoops + 1);
    expect(mid.activeIntervals).toBe(before.activeIntervals + 1);
    u2();
    i1();
    i1();
    const after = getPerfSnapshot();
    expect(after.activeFrameLoops).toBe(before.activeFrameLoops);
    expect(after.activeIntervals).toBe(before.activeIntervals);
  });

  it('INV-047 (Core Motion Laws): volumeScale conservation, geometricShakeKeyframes decay & stagger/cascade caps (PBT)', () => {
    fc.assert(
      fc.property(fc.double({ min: 0.68, max: 1.35, noNaN: true }), y => {
        const { scaleX, scaleY } = volumeScale(y, 1.0);
        expect(scaleX * scaleY).toBeCloseTo(1, 6);
      }),
      { numRuns: 150, seed: 20260414 }
    );

    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 30, noNaN: true }),
        fc.integer({ min: 2, max: 8 }),
        (amp, count) => {
          const frames = geometricShakeKeyframes(amp, count, 0.7, -1);
          expect(frames[frames.length - 1]).toBe(0);
          for (let i = 1; i < frames.length; i++) {
            expect(Math.abs(frames[i])).toBeLessThanOrEqual(Math.abs(frames[i - 1]) + 1e-9);
          }
        }
      ),
      { numRuns: 100, seed: 20260415 }
    );

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 10, max: 120 }),
        (count, gap) => {
          for (let idx = 0; idx < count; idx++) {
            const sd = staggerDelay(idx, count, gap);
            expect(sd).toBeGreaterThanOrEqual(0);
            expect(sd).toBeLessThanOrEqual(STAGGER.cap);
          }
          const cd = cascadeDelay(count, gap, 0.84);
          expect(cd).toBeGreaterThanOrEqual(0);
          expect(cd).toBeLessThanOrEqual(STAGGER.cap);
        }
      ),
      { numRuns: 100, seed: 20260416 }
    );
  });
});
