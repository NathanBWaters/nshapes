import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  computeSceneTimeline,
  computeVoiceIntervals,
  SYNTH_SAMPLE_RATE,
  synthesizeTrioEvoMusicAndSfx,
} from '../src/director/audioSynth';
import {
  buildDirectorPrompt,
  buildOfflineStoryboard,
  extractInteractionText,
  GEMINI_SCRIPT_ENDPOINT,
  GEMINI_SCRIPT_FALLBACK_MODEL,
  GEMINI_SCRIPT_PRIMARY_MODEL,
  generateDirectorStoryboard,
  pickMusicArrangement,
  validateAndRepairStoryboard,
} from '../src/director/geminiDirector';
import {
  alignCaptionWordsToDuration,
  base64ToBytes,
  bytesToBase64,
  createSilentWav,
  extractInteractionAudio,
  GEMINI_TRANSCRIBE_MODEL,
  GEMINI_TTS_ENDPOINT,
  GEMINI_TTS_MODEL,
  HYPE_ANALYST_RESERVE_SPEAKER,
  HYPE_ANALYST_SPEAKER,
  HYPE_ANALYST_VOICE,
  parseWavHeader,
  synthesizeDirectorVoice,
  VOCAL_TONE_STYLE_MAP,
  wrapPcmAsWav,
} from '../src/director/geminiVoice';
import type {
  AnalyzedMove,
  DirectorStoryboard,
  MatchAnalysisDossier,
} from '../src/director/storyboardSchema';
import type { Card } from '../src/types';

// ─── Rich Test Dossier Fixture (Starfall Summit Floor 97 Style) ─────────────

function makeCard(id: number): Card {
  const shapes: Card['shape'][] = ['oval', 'squiggle', 'diamond'];
  const colors: Card['color'][] = ['red', 'green', 'purple'];
  const numbers: Card['number'][] = [1, 2, 3];
  const shadings: Card['shading'][] = ['solid', 'striped', 'open'];
  return {
    id: `c-${id}`,
    shape: shapes[id % 3],
    color: colors[Math.floor(id / 3) % 3],
    number: numbers[Math.floor(id / 2) % 3],
    shading: shadings[id % 3],
    selected: false,
  };
}

function makeMove(overrides: Partial<AnalyzedMove> & { moveIndex: number; setNumber: number }): AnalyzedMove {
  const boardBefore = Array.from({ length: 12 }, (_, i) => makeCard(i));
  const chosenSlots = overrides.chosenSlots ?? [0, 4, 8];
  const chosenCards = chosenSlots.map((s) => boardBefore[s]);
  return {
    atMs: overrides.setNumber * 1200,
    boardBefore,
    boardAfter: boardBefore,
    chosenSlots,
    chosenCards,
    connections: [{ id: 'conn-1', positionA: chosenSlots[0], positionB: chosenSlots[1], createdAt: 0 }],
    slotBonus: new Array(12).fill(2),
    pickOffsetsMs: [0, 210, 430],
    spotTimeMs: 680,
    legalSetCount: 7,
    chosenDamage: 420_000_000_000,
    bestLegalDamage: 420_000_000_000,
    medianLegalDamage: 65_000_000_000,
    damageRatioVsMedian: 6.46,
    rankAmongLegalSets: 1,
    rating: 'brilliant',
    ratingTag: '!!',
    traitChecks: [
      { trait: 'shape', label: 'Shape', relation: 'all_different', values: ['Circle', 'Triangle', 'Bolt'] },
      { trait: 'color', label: 'Color', relation: 'all_different', values: ['Orange', 'Blue', 'Pink'] },
      { trait: 'number', label: 'Number', relation: 'all_different', values: ['1', '2', '3'] },
      { trait: 'shading', label: 'Shading', relation: 'all_different', values: ['Solid', 'Striped', 'Open'] },
    ],
    differentTraitCount: 4,
    isRainbow: true,
    isParry: false,
    isPerfectParry: false,
    surgeMultiplier: 3.5,
    comboCount: 18,
    triggeredEvolutions: [],
    triggeredWeapons: ['echo-stone', 'blast-powder'],
    cascadeDepth: 6,
    cascadeBeats: [
      { atMs: 0, flightMs: 120, kind: 'hit', sourceLabel: 'Rainbow Set', sourceIcon: 'lorc/spark-spirit', amount: 80_000_000_000 },
      { atMs: 110, flightMs: 120, kind: 'echo', sourceLabel: 'Echo Stone', sourceWeaponId: 'echo-stone', sourceIcon: 'lorc/crystal-shine', amount: 140_000_000_000 },
      { atMs: 220, flightMs: 140, kind: 'blast', sourceLabel: 'Blast Powder', sourceWeaponId: 'blast-powder', sourceIcon: 'lorc/bright-explosion', amount: 200_000_000_000 },
    ],
    equationSteps: [
      { label: 'BASE SET', valueText: '48B', kind: 'base', accent: 'ink' },
      { label: 'RAINBOW', valueText: '×2.5', kind: 'multiplier', accent: 'teal' },
      { label: 'SURGE', valueText: '×3.5', kind: 'multiplier', accent: 'gold' },
      { label: 'TOTAL', valueText: '420B', kind: 'total', accent: 'crimson' },
    ],
    foeHpBefore: 50_000_000_000_000,
    foeHpAfter: 49_580_000_000_000,
    foeMaxHp: 70_000_000_000_000,
    heartsBefore: 5,
    maxHearts: 5,
    directorScore: 95,
    ...overrides,
  };
}

function makeSampleDossier(): MatchAnalysisDossier {
  const moves: AnalyzedMove[] = [
    makeMove({
      moveIndex: 3,
      setNumber: 4,
      chosenDamage: 120_000_000_000,
      damageRatioVsMedian: 2.2,
      rating: 'great',
      ratingTag: '!',
      isRainbow: false,
      triggeredEvolutions: [
        { id: 'evo:echo-stone:twin-resonance', name: 'Twin Resonance', weaponId: 'echo-stone', icon: 'lorc/crystal-shine' },
      ],
      cascadeBeats: [
        { atMs: 0, flightMs: 100, kind: 'hit', sourceLabel: 'Set', sourceIcon: 'lorc/spark-spirit', amount: 40_000_000_000 },
        { atMs: 140, flightMs: 120, kind: 'evo', sourceLabel: 'Twin Resonance', sourceWeaponId: 'echo-stone', sourceIcon: 'lorc/crystal-shine', amount: 80_000_000_000 },
      ],
      directorScore: 82,
    }),
    makeMove({
      moveIndex: 14,
      setNumber: 15,
      chosenDamage: 890_000_000_000,
      damageRatioVsMedian: 3.4,
      rating: 'clutch',
      ratingTag: 'PARRY',
      isParry: true,
      isPerfectParry: true,
      cascadeBeats: [
        { atMs: 0, flightMs: 100, kind: 'parry', sourceLabel: 'Perfect Parry', sourceIcon: 'lorc/shield-reflect', amount: 500_000_000_000 },
        { atMs: 150, flightMs: 120, kind: 'laser', sourceLabel: 'Prismatic Ray', sourceWeaponId: 'prismatic-ray', sourceIcon: 'lorc/laser-blast', amount: 390_000_000_000 },
      ],
      directorScore: 91,
    }),
    makeMove({
      moveIndex: 42,
      setNumber: 43,
      chosenDamage: 2_450_000_000_000,
      damageRatioVsMedian: 6.46,
      rating: 'brilliant',
      ratingTag: '!!',
      directorScore: 99,
    }),
    makeMove({
      moveIndex: 76,
      setNumber: 77,
      chosenDamage: 3_600_000_000_000,
      damageRatioVsMedian: 4.1,
      rating: 'brilliant',
      ratingTag: '!!',
      cascadeBeats: [
        { atMs: 0, flightMs: 100, kind: 'link_burst', sourceLabel: 'Web Weaver', sourceWeaponId: 'web-weaver', sourceIcon: 'lorc/spider-web', amount: 1_400_000_000_000 },
        { atMs: 120, flightMs: 100, kind: 'ricochet', sourceLabel: 'Chaos Shard', sourceWeaponId: 'chaos-shard', sourceIcon: 'lorc/comet-spark', amount: 2_200_000_000_000 },
      ],
      directorScore: 94,
    }),
    makeMove({
      moveIndex: 107,
      setNumber: 108,
      chosenDamage: 5_280_000_000_000,
      bestLegalDamage: 5_280_000_000_000,
      medianLegalDamage: 900_000_000_000,
      damageRatioVsMedian: 5.87,
      rating: 'clincher',
      ratingTag: 'K.O.',
      foeHpBefore: 4_900_000_000_000,
      foeHpAfter: 0,
      cascadeBeats: [
        { atMs: 0, flightMs: 100, kind: 'hit', sourceLabel: 'Rainbow Set', sourceIcon: 'lorc/spark-spirit', amount: 1_000_000_000_000 },
        { atMs: 120, flightMs: 120, kind: 'echo', sourceLabel: 'Echo Stone', sourceWeaponId: 'echo-stone', sourceIcon: 'lorc/crystal-shine', amount: 1_800_000_000_000 },
        { atMs: 250, flightMs: 130, kind: 'blast', sourceLabel: 'Blast Powder', sourceWeaponId: 'blast-powder', sourceIcon: 'lorc/bright-explosion', amount: 2_480_000_000_000, isFinishingBlow: true },
      ],
      directorScore: 100,
    }),
  ];

  return {
    replayId: 'JRD97X',
    displayName: 'Jared',
    mode: 'summit',
    levelId: 'spire-floor-97',
    levelName: 'Starfall Summit Floor 97',
    biomeId: 'summit',
    fighter: 'Axolotl',
    fighterPassiveName: 'Prophetic Tide',
    fighterPassivePlain: 'Hints and streak echoes multiply every follow-up blast.',
    scalingPassiveName: 'Abyssal Resonance',
    scalingPassivePlain: 'Every evolution grows permanently stronger as the fight goes on.',
    wardrobe: { hat: 'tiny-top-hat', eyewear: 'cyber-visor' },
    foeName: 'Astral Dreadnought',
    foeIcon: 'lorc/dragon-head',
    foeTier: 4,
    foeMaxHp: 70_000_000_000_000,
    won: true,
    stars: 3,
    clearMs: 142_000,
    totalDamage: 71_400_000_000_000,
    biggestHit: 5_280_000_000_000,
    dpm: 30_169_014_084_507,
    totalSets: 108,
    manualMatchActions: 102,
    hintActions: 6,
    mistakes: 0,
    parries: 5,
    perfectParries: 3,
    evolutionsTriggered: 52,
    maxHearts: 5,
    endingHearts: 5,
    headlineScaleFactor: 1,
    recordedMeta: {
      floor: 97,
      act: 3,
      leaderboardRank: 1,
      leaderboardNote: '#1 all-time Starfall Summit damage record',
    },
    weapons: [
      {
        id: 'echo-stone',
        name: 'Echo Stone',
        icon: 'lorc/crystal-shine',
        level: 5,
        plainSummary: 'Repeats every big hit twice for compounding chain waves.',
        evolutionId: 'evo:echo-stone:twin-resonance',
        evolutionName: 'Twin Resonance',
        evolutionSummary: 'Echoes trigger every linked weapon again.',
        totalDamage: 32_100_000_000_000,
        damageSharePct: 45,
        hits: 216,
        synergyTags: ['echo', 'cascade'],
      },
      {
        id: 'blast-powder',
        name: 'Blast Powder',
        icon: 'lorc/bright-explosion',
        level: 5,
        plainSummary: 'Turns every matched Set into a massive shockwave blast.',
        evolutionId: 'evo:blast-powder:cluster-charge',
        evolutionName: 'Cluster Charge',
        evolutionSummary: 'Every blast splits into three secondary explosions.',
        totalDamage: 24_900_000_000_000,
        damageSharePct: 35,
        hits: 148,
        synergyTags: ['blast', 'cascade'],
      },
      {
        id: 'prismatic-ray',
        name: 'Prismatic Ray',
        icon: 'lorc/laser-blast',
        level: 5,
        plainSummary: 'Fires an escalating rainbow laser on all-different Sets.',
        totalDamage: 14_400_000_000_000,
        damageSharePct: 20,
        hits: 94,
        synergyTags: ['rainbow', 'cascade'],
      },
    ],
    synergyBridges: [
      {
        fromWeaponId: 'echo-stone',
        fromName: 'Echo Stone',
        toWeaponId: 'blast-powder',
        toName: 'Blast Powder',
        sharedTag: 'cascade',
        plainReason: 'Echo Stone replays every Blast Powder explosion twice in one cascade.',
      },
    ],
    buildArchetypeTitle: 'Infinite Echo Avalanche',
    buildThesis: 'Echo Stone duplicates Blast Powder and Prismatic Ray until every Rainbow Set triggers a trillion-damage wave.',
    signatureMoves: moves,
    peakMoveIndex: 107,
    clincherMoveIndex: 107,
    inflectionPoint: {
      tMs: 88_000,
      moveIndex: 42,
      label: 'Set #43 Twin Resonance Spike',
      reason: 'Double echoes stacked with a full Rainbow Set sent cumulative damage vertical.',
      cumulativeAtPoint: 18_500_000_000_000,
    },
    damageSeries: [],
    damageCurve: [],
  };
}

/** Compute RMS energy of stereo 16-bit PCM WAV samples within `[startSec, endSec]`. */
function measureWavRmsInWindow(wavBytes: Uint8Array, startSec: number, endSec: number): number {
  const info = parseWavHeader(wavBytes);
  // Find data offset
  const view = new DataView(wavBytes.buffer, wavBytes.byteOffset, wavBytes.byteLength);
  let dataOffset = 44;
  let offset = 12;
  while (offset + 8 <= wavBytes.byteLength) {
    const id = String.fromCharCode(
      wavBytes[offset],
      wavBytes[offset + 1],
      wavBytes[offset + 2],
      wavBytes[offset + 3],
    );
    const sz = view.getUint32(offset + 4, true);
    if (id === 'data') {
      dataOffset = offset + 8;
      break;
    }
    offset += 8 + sz + (sz & 1);
  }

  const blockAlign = (info.numChannels * info.bitsPerSample) / 8;
  const totalFrames = Math.floor(info.dataBytes / blockAlign);
  const f0 = Math.max(0, Math.min(totalFrames, Math.floor(startSec * info.sampleRate)));
  const f1 = Math.max(f0 + 1, Math.min(totalFrames, Math.floor(endSec * info.sampleRate)));

  let sumSq = 0;
  let count = 0;
  for (let f = f0; f < f1; f++) {
    for (let ch = 0; ch < info.numChannels; ch++) {
      const sample = view.getInt16(dataOffset + f * blockAlign + ch * 2, true) / 32768;
      sumSq += sample * sample;
      count++;
    }
  }
  return count > 0 ? Math.sqrt(sumSq / count) : 0;
}

// ─── Tests ──────────────────────────────────────────────────────────────────

describe('Director Scriptwriter (geminiDirector.ts)', () => {
  const dossier = makeSampleDossier();

  test.each([
    [30, 5, 1],
    [60, 8, 2],
    [120, 10, 4],
  ] as const)(
    'buildOfflineStoryboard(%is) produces %i scenes with %i tactical plays and verified references',
    (preset, expectedScenes, expectedTactical) => {
      const sb = buildOfflineStoryboard(dossier, preset, 60);

      expect(sb.durationPreset).toBe(preset);
      expect(sb.fps).toBe(60);
      expect(sb.width).toBe(1080);
      expect(sb.height).toBe(1920);
      expect(sb.generatedByAi).toBe(false);
      expect(sb.voicedByAi).toBe(false);
      expect(sb.narratorVoice.speaker).toBe(HYPE_ANALYST_SPEAKER);
      expect(sb.narratorVoice.prebuiltVoice).toBe(HYPE_ANALYST_VOICE);
      expect(sb.scenes).toHaveLength(expectedScenes);

      const tacticalScenes = sb.scenes.filter((s) => s.kind === 'tactical_play');
      expect(tacticalScenes).toHaveLength(expectedTactical);

      const validMoveIndices = new Set(dossier.signatureMoves.map((m) => m.moveIndex));
      const validWeaponIds = new Set(dossier.weapons.map((w) => w.id));

      for (const scene of sb.scenes) {
        expect(scene.narration.length).toBeGreaterThan(15);
        expect(scene.headline.length).toBeGreaterThan(3);
        expect(scene.kicker.length).toBeGreaterThan(2);
        // Zero raw internal weapon IDs leaked in copy
        expect(scene.narration).not.toMatch(/\b(echo-stone|blast-powder|prismatic-ray)\b/);
        if (scene.moveIndex !== undefined) {
          expect(validMoveIndices.has(scene.moveIndex)).toBe(true);
        }
        if (scene.spotlightWeaponIds) {
          for (const wid of scene.spotlightWeaponIds) {
            expect(validWeaponIds.has(wid)).toBe(true);
          }
        }
      }

      const climax = sb.scenes.find((s) => s.kind === 'climax_ko');
      expect(climax).toBeDefined();
      expect(climax?.useImpactFrame).toBe(true);
      expect(climax?.useBulletTime).toBe(true);
      expect(climax?.showEquationWaterfall).toBe(true);
      expect(climax?.moveIndex).toBe(dossier.clincherMoveIndex);
      expect(sb.totalFrames).toBe(Math.round(sb.totalDurationSec * 60));
    },
  );

  test('buildDirectorPrompt includes dossier facts, zero-roast guardrails, and exact moveIndex values', () => {
    const prompt = buildDirectorPrompt(dossier, 60);
    expect(prompt).toContain('Jared');
    expect(prompt).toContain('Axolotl');
    expect(prompt).toContain('71.4 trillion');
    expect(prompt).toContain('moveIndex=42');
    expect(prompt).toContain('moveIndex=107');
    expect(prompt).toContain('ZERO blunder roasts');
    expect(prompt).toContain('Echo Stone');
  });

  test('pickMusicArrangement picks boss/summit/biome arrangements from TrioEvo defaults', () => {
    expect(pickMusicArrangement(dossier)).toEqual({ arrangement: 'boss', bpm: 148 });
    expect(pickMusicArrangement({ ...dossier, mode: 'adventure', biomeId: 'meadow', foeTier: 1 })).toEqual({
      arrangement: 'meadow',
      bpm: 118,
    });
  });

  test('validateAndRepairStoryboard clamps out-of-range moveIndex, bad weapons, bad slots, and scrubs internal IDs', () => {
    const malformed = {
      videoTitle: 'Jared dominates with blast-powder and axolotl_prophetic_tide!',
      scenes: [
        {
          id: 'dup',
          kind: 'cold_open_hook',
          kicker: 'HOOK',
          headline: 'echo-stone madness',
          narration: 'Watch Jared use echo-stone and blast-powder for 71.4 trillion damage!',
          vocalTone: 'invalid_tone',
          emphasisWords: [],
          durationSec: 99,
        },
        {
          id: 'dup',
          kind: 'rules_micro_onboard',
          kicker: 'RULES',
          headline: 'MATCH THREE CARDS',
          narration: 'Match three cards where every trait is all same or all different.',
          vocalTone: 'crisp_explainer',
          emphasisWords: ['three cards'],
          durationSec: 0.2,
        },
        {
          id: 'bp',
          kind: 'build_blueprint',
          kicker: 'BUILD',
          headline: 'ENGINE',
          narration: 'Echo Stone multiplies Blast Powder every single turn.',
          vocalTone: 'building',
          emphasisWords: ['Echo Stone'],
          spotlightWeaponIds: ['nonexistent-sword', 'echo-stone'],
          durationSec: 8,
        },
        {
          id: 'play1',
          kind: 'tactical_play',
          kicker: 'PLAY',
          headline: 'BRILLIANT',
          narration: 'Out of seven sets Jared finds the best move on the board!',
          vocalTone: 'awe',
          emphasisWords: ['best move'],
          moveIndex: 9999,
          callout: {
            badgeText: '!! BRILLIANT',
            subText: '#1 OF 7 SETS',
            badgeStyle: 'brilliant',
            highlightSlots: [99, -3, 50],
          },
          durationSec: 9,
        },
        {
          id: 'ko',
          kind: 'climax_ko',
          kicker: 'KO',
          headline: 'FINISH',
          narration: 'Five point three trillion damage ends the boss immediately!',
          vocalTone: 'explosive',
          emphasisWords: ['trillion'],
          moveIndex: -42,
          durationSec: 7,
        },
      ],
    };

    const repaired = validateAndRepairStoryboard(malformed, dossier, 30, 60, true);
    const validMoveIndices = new Set(dossier.signatureMoves.map((m) => m.moveIndex));

    expect(repaired.videoTitle).toContain('Blast Powder');
    expect(repaired.videoTitle).not.toContain('blast-powder');
    expect(repaired.videoTitle).toContain('Axolotl Prophetic Tide');
    expect(repaired.scenes[0].narration).toContain('Echo Stone');
    expect(repaired.scenes[0].narration).toContain('Blast Powder');
    expect(repaired.scenes[0].durationSec).toBeLessThanOrEqual(24);
    expect(repaired.scenes[1].durationSec).toBeGreaterThanOrEqual(2.5);
    // Duplicate scene IDs deduplicated
    expect(new Set(repaired.scenes.map((s) => s.id)).size).toBe(repaired.scenes.length);
    // Invalid weapons filtered
    expect(repaired.scenes[2].spotlightWeaponIds).toEqual(['echo-stone']);
    // Out-of-range moveIndex clamped to valid signatureMoves
    expect(validMoveIndices.has(repaired.scenes[3].moveIndex!)).toBe(true);
    expect(validMoveIndices.has(repaired.scenes[4].moveIndex!)).toBe(true);
    // Out-of-range highlightSlots repaired back to valid slots inside boardBefore
    for (const slot of repaired.scenes[3].callout!.highlightSlots) {
      expect(slot).toBeGreaterThanOrEqual(0);
      expect(slot).toBeLessThan(12);
    }
  });

  test('generateDirectorStoryboard calls gemini-4-neon and falls back to gemini-4-hydrogen on HTTP 429', async () => {
    const calls: { url: string; model: string; key: string | null }[] = [];
    const offlineTemplate = buildOfflineStoryboard(dossier, 30, 60);

    const mockFetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(url),
        model: body.model,
        key: headers.get('x-goog-api-key'),
      });

      if (calls.length === 1) {
        return new Response('Rate limited', { status: 429 });
      }
      return new Response(
        JSON.stringify({
          steps: [
            {
              type: 'model_output',
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    videoTitle: 'Jared Hits 71.4T Damage With Zero Mistakes',
                    scenes: offlineTemplate.scenes,
                  }),
                },
              ],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const result = await generateDirectorStoryboard(dossier, {
      durationSec: 30,
      fps: 60,
      apiKey: 'test-fake-key',
      fetchImpl: mockFetch,
    });

    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual({
      url: GEMINI_SCRIPT_ENDPOINT,
      model: GEMINI_SCRIPT_PRIMARY_MODEL,
      key: 'test-fake-key',
    });
    expect(calls[1]).toEqual({
      url: GEMINI_SCRIPT_ENDPOINT,
      model: GEMINI_SCRIPT_FALLBACK_MODEL,
      key: 'test-fake-key',
    });
    expect(result.generatedByAi).toBe(true);
    expect(result.videoTitle).toBe('Jared Hits 71.4T Damage With Zero Mistakes');
    expect(result.scenes).toHaveLength(5);
  });

  test('extractInteractionText supports output_text, steps, and outputs formats', () => {
    expect(extractInteractionText({ output_text: '{"ok":true}' })).toBe('{"ok":true}');
    expect(
      extractInteractionText({
        steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"step":1}' }] }],
      }),
    ).toBe('{"step":1}');
    expect(
      extractInteractionText({
        outputs: [{ type: 'text', text: '{"out":2}' }],
      }),
    ).toBe('{"out":2}');
  });
});

describe('Hype Analyst TTS, WAV Parser & Caption Aligner (geminiVoice.ts)', () => {
  test('createSilentWav & parseWavHeader measure exact duration including WAVs with extra JUNK chunks', () => {
    const wav = createSilentWav(2.5, 24_000, 1, 16);
    const info = parseWavHeader(wav);
    expect(info.sampleRate).toBe(24_000);
    expect(info.numChannels).toBe(1);
    expect(info.bitsPerSample).toBe(16);
    expect(info.durationSec).toBeCloseTo(2.5, 3);

    // Inject a 16-byte JUNK chunk between fmt and data to verify chunk walker
    const headerFmt = wav.slice(0, 36);
    const dataChunk = wav.slice(36);
    const junk = new Uint8Array(16);
    junk.set([0x4a, 0x55, 0x4e, 0x4b, 8, 0, 0, 0]); // "JUNK" + size 8
    const combined = new Uint8Array(headerFmt.length + junk.length + dataChunk.length);
    combined.set(headerFmt, 0);
    combined.set(junk, headerFmt.length);
    combined.set(dataChunk, headerFmt.length + junk.length);
    const view = new DataView(combined.buffer);
    view.setUint32(4, combined.length - 8, true);

    const parsedWithJunk = parseWavHeader(combined);
    expect(parsedWithJunk.durationSec).toBeCloseTo(2.5, 3);
    expect(parsedWithJunk.dataBytes).toBe(info.dataBytes);

    // Base64 roundtrip
    const rt = base64ToBytes(bytesToBase64(wav));
    expect(rt.byteLength).toBe(wav.byteLength);
  });

  test('alignCaptionWordsToDuration preserves exact spelling, multi-word emphasis, monotonicity & punctuation pauses', () => {
    const narration = 'Watch Echo Stone turn three cards into 71.4 TRILLION damage!! Unbelievable.';
    const captions = alignCaptionWordsToDuration(narration, 4.2, ['Echo Stone', '71.4 TRILLION'], 0.2);

    expect(captions.map((c) => c.word)).toEqual([
      'Watch',
      'Echo',
      'Stone',
      'turn',
      'three',
      'cards',
      'into',
      '71.4',
      'TRILLION',
      'damage!!',
      'Unbelievable.',
    ]);

    // Multi-word emphasis matches BOTH Echo and Stone + numbers & !!
    expect(captions[1].emphasis).toBe(true); // Echo
    expect(captions[2].emphasis).toBe(true); // Stone
    expect(captions[7].emphasis).toBe(true); // 71.4
    expect(captions[8].emphasis).toBe(true); // TRILLION
    expect(captions[9].emphasis).toBe(true); // damage!!

    // Strictly monotonic and bounded within [0.2, 4.4]
    for (let i = 0; i < captions.length; i++) {
      expect(captions[i].startSec).toBeGreaterThanOrEqual(0.2);
      expect(captions[i].endSec).toBeLessThanOrEqual(4.4);
      expect(captions[i].endSec).toBeGreaterThan(captions[i].startSec);
      if (i > 0) {
        expect(captions[i].startSec).toBeGreaterThanOrEqual(captions[i - 1].endSec);
      }
    }

    // Sentence break after `damage!!` creates a natural pause before `Unbelievable.`
    const gapAfterBang = captions[10].startSec - captions[9].endSec;
    const gapMidPhrase = captions[5].startSec - captions[4].endSec;
    expect(gapAfterBang).toBeGreaterThan(gapMidPhrase);
  });

  test('synthesizeDirectorVoice calls gemini-3.8-flash-tts with Puck, stretches scenes so narration never cuts off, and supports outDir', async () => {
    const dossier = makeSampleDossier();
    const baseSb = buildOfflineStoryboard(dossier, 30, 60);
    // Make scene 0 artificially short so we prove scene stretching works!
    baseSb.scenes[0].durationSec = 2.0;

    // Return a 5.5-second WAV for scene 0, and 3.0-second WAV for others
    const longWavB64 = bytesToBase64(createSilentWav(5.5, 24_000, 1, 16));
    const stdPcmB64 = bytesToBase64(new Uint8Array(24_000 * 2 * 3)); // Raw L16 PCM (3.0s) to test auto-WAV-wrap!

    const requests: any[] = [];
    const mockFetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}'));
      requests.push({ url: String(url), body });

      if (body.model === GEMINI_TRANSCRIBE_MODEL) {
        return new Response(JSON.stringify({ output_text: '{"words":[]}' }), { status: 200 });
      }

      const isFirst = body.input?.[0]?.content?.[0]?.text === baseSb.scenes[0].narration;
      if (isFirst) {
        return new Response(
          JSON.stringify({
            output_audio: { data: longWavB64, mime_type: 'audio/wav' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          steps: [
            {
              type: 'model_output',
              content: [{ type: 'audio', data: stdPcmB64, mime_type: 'audio/L16;rate=24000' }],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nshapes-voice-test-'));
    try {
      const voiced = await synthesizeDirectorVoice(baseSb, {
        apiKey: 'fake-tts-key',
        fetchImpl: mockFetch,
        outDir: tmpDir,
        outputMode: 'dataUri',
        concurrency: 2,
      });

      expect(voiced.voicedByAi).toBe(true);
      expect(requests).toHaveLength(baseSb.scenes.length);

      for (const req of requests) {
        expect(req.url).toBe(GEMINI_TTS_ENDPOINT);
        expect(req.body.model).toBe(GEMINI_TTS_MODEL);
        expect(req.body.response_format).toEqual({ type: 'audio' });
        expect(req.body.generation_config.speech_config.speakers).toEqual([
          { speaker: HYPE_ANALYST_SPEAKER, voice: HYPE_ANALYST_VOICE },
          { speaker: HYPE_ANALYST_RESERVE_SPEAKER, voice: HYPE_ANALYST_VOICE },
        ]);
        const meta = req.body.input[0].content[0].annotations[0];
        expect(meta.type).toBe('speech_metadata');
        expect(meta.speaker).toBe(HYPE_ANALYST_SPEAKER);
        expect(Object.values(VOCAL_TONE_STYLE_MAP)).toContain(meta.style);
      }

      // Scene 0 was stretched beyond 5.5s + offset + breathing room!
      const s0 = voiced.scenes[0];
      expect(s0.voiceDurationSec).toBeCloseTo(5.5, 2);
      expect(s0.durationSec).toBeGreaterThanOrEqual(5.5 + (s0.voiceStartOffsetSec ?? 0) + 0.35);
      expect(s0.voiceAudioSrc?.startsWith('data:audio/wav;base64,')).toBe(true);
      expect(s0.captions && s0.captions.length).toBeGreaterThan(3);

      // Scene 1 raw PCM was cleanly wrapped into a valid RIFF/WAVE of 3.0s
      const s1WavBytes = base64ToBytes(voiced.scenes[1].voiceAudioSrc!);
      expect(parseWavHeader(s1WavBytes).durationSec).toBeCloseTo(3.0, 2);

      // Frame alignment & totalDurationSec exact
      const sumFrames = voiced.scenes.reduce((acc, sc) => acc + Math.round(sc.durationSec * voiced.fps), 0);
      expect(voiced.totalFrames).toBe(sumFrames);
      expect(voiced.totalDurationSec).toBeCloseTo(sumFrames / voiced.fps, 3);

      // Files were also saved to outDir
      const files = await fs.readdir(tmpDir);
      expect(files.filter((f) => f.endsWith('.wav'))).toHaveLength(baseSb.scenes.length);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });

  test('extractInteractionAudio handles output_audio, steps, and outputs structures', () => {
    const sampleB64 = bytesToBase64(wrapPcmAsWav(new Uint8Array(100)));
    expect(extractInteractionAudio({ output_audio: { data: sampleB64 } })?.data).toBe(sampleB64);
    expect(
      extractInteractionAudio({
        steps: [{ type: 'model_output', content: [{ type: 'audio', data: sampleB64 }] }],
      })?.data,
    ).toBe(sampleB64);
    expect(
      extractInteractionAudio({
        outputs: [{ type: 'audio', data: sampleB64 }],
      })?.data,
    ).toBe(sampleB64);
  });
});

describe('TrioEvo Procedural Music & SFX Synthesizer (audioSynth.ts)', () => {
  test('synthesizes 48 kHz 16-bit stereo music & SFX WAVs with real -9 dB sidechain ducking', async () => {
    const dossier = makeSampleDossier();
    // Create a controlled 2-scene storyboard with one long spoken window and one long unspoken window
    const base = buildOfflineStoryboard(dossier, 30, 60);
    const controlled: DirectorStoryboard = {
      ...base,
      scenes: [
        {
          ...base.scenes[2], // tactical_play
          id: 'scene-voiced',
          durationSec: 6.0,
          voiceStartOffsetSec: 0.2,
          voiceDurationSec: 2.6, // voice active [0.2 .. 2.8], music full swell [3.0 .. 5.8]!
        },
        {
          ...base.scenes[3], // climax_ko
          id: 'scene-climax',
          durationSec: 6.0,
          voiceStartOffsetSec: 0.2,
          voiceDurationSec: 2.4,
        },
      ],
      totalDurationSec: 12.0,
      totalFrames: 720,
    };

    const stems = await synthesizeTrioEvoMusicAndSfx(dossier, controlled, {
      duckDb: -9,
    });

    expect(stems.sampleRate).toBe(SYNTH_SAMPLE_RATE);
    expect(stems.musicAudioSrc.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(stems.sfxAudioSrc.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(stems.sfxCueCount).toBeGreaterThanOrEqual(8);
    expect(stems.duckingIntervals).toHaveLength(2);
    expect(computeVoiceIntervals(controlled)).toHaveLength(2);
    expect(computeSceneTimeline(controlled)).toHaveLength(2);

    // Valid 48 kHz 16-bit stereo WAV headers matching exact storyboard duration
    const musicInfo = parseWavHeader(stems.musicWavBytes);
    const sfxInfo = parseWavHeader(stems.sfxWavBytes);
    expect(musicInfo.sampleRate).toBe(48_000);
    expect(musicInfo.numChannels).toBe(2);
    expect(musicInfo.bitsPerSample).toBe(16);
    expect(musicInfo.durationSec).toBeCloseTo(12.0, 2);
    expect(sfxInfo.sampleRate).toBe(48_000);
    expect(sfxInfo.numChannels).toBe(2);
    expect(sfxInfo.durationSec).toBeCloseTo(12.0, 2);

    // Non-silent SFX stem
    const sfxRms = measureWavRmsInWindow(stems.sfxWavBytes, 0.2, 11.5);
    expect(sfxRms).toBeGreaterThan(0.01);

    // Prove automatic -9 dB sidechain ducking: music RMS during active voiceover [0.8 .. 2.6]
    // is significantly quieter (~6 to 11 dB lower) than during unvoiced swell [3.4 .. 5.4]!
    const rmsDucked = measureWavRmsInWindow(stems.musicWavBytes, 0.8, 2.6);
    const rmsUnducked = measureWavRmsInWindow(stems.musicWavBytes, 3.4, 5.4);
    expect(rmsDucked).toBeGreaterThan(0.01);
    expect(rmsUnducked).toBeGreaterThan(rmsDucked * 1.9); // >= ~5.6 dB louder unvoiced
    const measuredDiffDb = 20 * Math.log10(rmsDucked / rmsUnducked);
    expect(measuredDiffDb).toBeLessThan(-5.5);
    expect(measuredDiffDb).toBeGreaterThan(-13.5);
  });

  test('full 30s offline pipeline (script -> voice -> music+SFX) completes end-to-end cleanly with filePath outputMode', async () => {
    const dossier = makeSampleDossier();
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'nshapes-stems-test-'));
    try {
      const raw = await generateDirectorStoryboard(dossier, {
        durationSec: 30,
        fps: 60,
        offlineFallback: true,
      });
      const voiced = await synthesizeDirectorVoice(raw, {
        offlineFallback: true,
        outDir: tmpDir,
        outputMode: 'filePath',
      });
      const stems = await synthesizeTrioEvoMusicAndSfx(dossier, voiced, {
        outDir: tmpDir,
        outputMode: 'filePath',
      });

      expect(voiced.scenes).toHaveLength(5);
      expect(voiced.scenes.every((s) => Boolean(s.voiceAudioSrc?.endsWith('.wav') && s.captions?.length))).toBe(true);
      expect(stems.musicFilePath).toBe(stems.musicAudioSrc);
      expect(stems.sfxFilePath).toBe(stems.sfxAudioSrc);
      expect(parseWavHeader(stems.musicWavBytes).durationSec).toBeCloseTo(voiced.totalDurationSec, 1);
      expect(parseWavHeader(stems.sfxWavBytes).durationSec).toBeCloseTo(voiced.totalDurationSec, 1);
      // Generous CI budget so parallel Jest workers on 2-core GitHub runners never flake
      expect(stems.synthMs).toBeLessThan(15_000);

      const written = await fs.readdir(tmpDir);
      expect(written).toContain('music-bed.wav');
      expect(written).toContain('sfx-stem.wav');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
