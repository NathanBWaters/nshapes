import { test, expect } from '@playwright/test';

test.describe('Audio Studio & Settings Volume Controls E2E', () => {
  test('Settings volume sliders, full 6-tab Audio Studio, live playback, save persistence, and JSON round-trip', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 45000 });

    // 1. Open Settings and verify inline volume sliders
    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();
    await expect(page.getByTestId('options-volume-sliders')).toBeVisible();
    await expect(page.getByTestId('options-vol-master')).toBeVisible();
    await expect(page.getByTestId('options-vol-music')).toBeVisible();
    await expect(page.getByTestId('options-vol-sfx')).toBeVisible();
    await expect(page.getByTestId('options-vol-ambience')).toBeVisible();

    // Decrement Master volume directly in Settings
    await page.getByTestId('options-vol-master-dec').click();
    await expect(page.getByTestId('options-vol-master-value')).toHaveText('95%');

    // 2. Launch the comprehensive Audio Studio & Mixer modal from Settings
    await page.getByTestId('options-audio-studio').click();
    await expect(page.getByTestId('audio-studio-sheet')).toBeVisible();
    await expect(page.getByTestId('audio-studio-root')).toBeVisible();

    // Verify no horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // 3. Start live playback, test 1-click K-weighted LUFS Auto-Balance, Monitor Mode & A/B Compare
    await page.getByTestId('studio-start').click();
    await page.getByTestId('studio-autobalance-profile-arcade').click();
    await page.getByTestId('studio-autobalance-run').click();
    await expect(page.getByTestId('studio-autobalance-report')).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId('studio-autobalance-report')).toContainText('AUTO-BALANCE COMPLETE');
    await page.getByTestId('studio-monitor-phone').click();
    await page.getByTestId('studio-monitor-flat').click();
    await page.getByTestId('studio-ab-compare').click();
    await expect(page.getByTestId('studio-ab-compare')).toContainText('FACTORY');
    await page.getByTestId('studio-ab-compare').click();
    await expect(page.getByTestId('studio-ab-compare')).toContainText('CUSTOM');

    // Statuses tab
    await page.getByTestId('studio-tab-stage').click();
    await expect(page.getByTestId('studio-mix')).toBeVisible();
    await page.getByTestId('studio-status-heartbeat').click();

    // Switch world biome in TransportDock (Classic Worlds tab removed)
    await page.getByTestId('studio-world-meadow').click();
    await expect(page.getByTestId('studio-tab-worlds')).toHaveCount(0);

    // Weapons tab
    await page.getByTestId('studio-tab-weapons').click();
    await expect(page.getByTestId('studio-weapon-blast-powder')).toBeVisible();

    // Cues tab
    await page.getByTestId('studio-tab-cues').click();
    await expect(page.getByTestId('studio-cue-parry')).toBeVisible();
    await page.getByTestId('studio-cue-parry').click();

    // Synth tab
    await page.getByTestId('studio-tab-synth').click();
    await expect(page.getByTestId('studio-key-C4')).toBeVisible();
    await page.getByTestId('studio-key-C4').click();

    // JSON / Save tab: save, copy JSON, and import partial JSON
    await page.getByTestId('studio-tab-json').click();
    await page.getByTestId('studio-save-config').click();
    await expect(page.getByTestId('studio-save-feedback')).toBeVisible();

    await page.getByTestId('studio-copy-json').click();
    await expect(page.getByTestId('studio-json-preview')).toBeVisible();
    const exportedJson = await page.getByTestId('studio-json-preview').inputValue();
    expect(exportedJson).toContain('"schemaVersion": 1');

    await page.getByTestId('studio-import-input').fill(JSON.stringify({ volumes: { ambience: 0.4 } }));
    await page.getByTestId('studio-import-apply-save').click();
    await expect(page.getByTestId('studio-import-status')).toContainText('Imported partial JSON');

    // Stop playback & close studio
    await page.getByTestId('studio-start').click();
    await page.getByTestId('studio-close').click();
    await expect(page.getByTestId('audio-studio-sheet')).toBeHidden();

    // 4. Reload browser and confirm saved config persisted cleanly
    await page.reload();
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('options-vol-ambience-value')).toHaveText('40%');

    expect(errors).toEqual([]);
  });

  test('/dev/sound mounts unified Audio Studio cleanly with zero overflow on mobile viewport', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/sound');
    await expect(page.getByTestId('audio-studio-root')).toBeVisible({ timeout: 45000 });
    await expect(page.getByTestId('studio-transport-dock')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Switch through Weapons and JSON tabs on narrow mobile screen
    await page.getByTestId('studio-tab-weapons').click();
    await expect(page.getByTestId('studio-weapons-search')).toBeVisible();
    await page.getByTestId('studio-tab-json').click();
    await expect(page.getByTestId('studio-copy-json')).toBeVisible();

    expect(errors).toEqual([]);
  });

  const ALL_SONG_IDS = [
    'cloudline-drift',
    'velvet-guillotine',
    'redline-interceptor',
    'sunset-boulevard',
    'orbital-drift',
  ] as const;

  const SYNTHWAVE_IDS = [
    'velvet-guillotine',
    'cloudline-drift',
    'redline-interceptor',
    'sunset-boulevard',
    'orbital-drift',
  ] as const;

  test('Settings Sheet Soundtrack Picker, Dynamic Pitch Shift & Overworld Snare toggles + screenshot', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/');
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 45000 });

    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();
    await expect(page.getByTestId('settings-soundtrack-section')).toBeVisible();

    // Verify all 5 songs render in the Settings Soundtrack picker (zero classic)
    for (const id of ALL_SONG_IDS) {
      await expect(page.getByTestId(`settings-song-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('settings-song-classic')).toHaveCount(0);

    // Switch songs cleanly
    await page.getByTestId('settings-song-velvet-guillotine').click();
    const activeAfterClick = await page.evaluate(() => {
      const api = (window as unknown as { __trioevoAudio?: { AudioConfigStore: { getDraft: () => { soundtrack: { activeSong: string } } } } }).__trioevoAudio;
      return api?.AudioConfigStore.getDraft().soundtrack.activeSong;
    });
    expect(activeAfterClick).toBe('velvet-guillotine');

    // Toggle Dynamic Pitch Shifts (default OFF -> ON) and Overworld Light Snare (default ON -> OFF -> ON)
    const pitchToggle = page.getByTestId('settings-toggle-pitch-shift');
    const snareToggle = page.getByTestId('settings-toggle-overworld-snare');
    await pitchToggle.scrollIntoViewIfNeeded();
    await expect(pitchToggle).toContainText('OFF');
    await pitchToggle.click();
    await expect(pitchToggle).toContainText('ON');

    await snareToggle.scrollIntoViewIfNeeded();
    await expect(snareToggle).toContainText('ON');
    await snareToggle.click();
    await expect(snareToggle).toContainText('OFF');
    await snareToggle.click();
    await expect(snareToggle).toContainText('ON');

    // Scroll Soundtrack picker + toggles neatly into frame and capture verification screenshot
    await page.getByTestId('settings-soundtrack-section').scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await page.screenshot({
      path: testInfo.outputPath('shot-settings-soundtrack.png'),
    });

    expect(errors).toEqual([]);
  });

  test('In-Game Adventure Map Song Switcher modal switches track & updates pill + screenshot', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/dev/adventure?save=maxed');
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('map-song-switcher')).toBeVisible({ timeout: 10000 });

    // Open the in-game soundtrack modal
    await page.getByTestId('map-song-switcher').click();
    await expect(page.getByTestId('song-switcher-modal')).toBeVisible({ timeout: 10000 });

    for (const id of ALL_SONG_IDS) {
      await expect(page.getByTestId(`song-option-${id}`)).toBeVisible();
    }
    await expect(page.getByTestId('song-option-classic')).toHaveCount(0);
    await expect(page.getByTestId('song-toggle-pitch-shift')).toBeVisible();
    await expect(page.getByTestId('song-toggle-overworld-snare')).toBeVisible();

    await page.waitForTimeout(300);
    await page.screenshot({
      path: testInfo.outputPath('shot-map-song-switcher.png'),
    });

    // Switch to Redline Interceptor and verify pill updates cleanly
    await page.getByTestId('song-option-redline-interceptor').click();
    await page.getByTestId('song-switcher-close').click();
    await expect(page.getByTestId('song-switcher-modal')).toBeHidden();
    await expect(page.getByTestId('map-song-switcher')).toContainText('Redline Interceptor');

    expect(errors).toEqual([]);
  });

  test('Before Battle (LevelPreview) enters spicy intro phase at same BPM and updates repeating weapon loadout live', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/dev/adventure?save=maxed');
    await expect(page.getByTestId('map-play-next')).toBeVisible({ timeout: 20000 });

    const readBandState = () =>
      page.evaluate(() => {
        const api = (window as unknown as {
          __trioevoAudio?: {
            band: {
              battlePhase: string;
              currentMix: { tempo: number; weapons: string[]; battlePhase: string };
            };
          };
        }).__trioevoAudio;
        return api
          ? {
              battlePhase: api.band.battlePhase,
              tempo: api.band.currentMix.tempo,
              weapons: [...api.band.currentMix.weapons],
            }
          : null;
      });

    // Calm Overworld on Adventure Map
    const onMap = await readBandState();
    expect(onMap?.battlePhase).toBe('overworld');
    expect(onMap?.weapons).toEqual([]);

    // Enter Before Battle (`LevelPreview`) -> immediately enters 'intro' spice at exact same tempo (1.0) + equipped weapons
    await page.getByTestId('map-play-next').click();
    await expect(page.getByTestId('preview-sheet-root')).toBeVisible({ timeout: 10000 });

    await expect.poll(async () => (await readBandState())?.battlePhase).toBe('intro');
    const onPreview = await readBandState();
    expect(onPreview?.tempo).toBe(1);
    expect((onPreview?.weapons.length ?? 0)).toBeGreaterThan(0);

    // Open Weapon Belt tab and change weapons -> band.currentMix.weapons updates live!
    await page.getByTestId('preview-tab-loadout').click();
    await expect(page.getByTestId('preview-loadout-pane')).toBeVisible({ timeout: 10000 });

    const initialWeapons = onPreview!.weapons;
    const firstEquipped = initialWeapons[0];
    // Focus first equipped weapon and unequip it -> removed from live repeating ensemble
    await page.getByTestId(`charm-${firstEquipped}`).click();
    await expect(page.getByTestId('preview-equip-btn')).toBeVisible();
    await page.getByTestId('preview-equip-btn').click();
    await expect.poll(async () => (await readBandState())?.weapons.includes(firstEquipped)).toBe(false);

    // Re-equip a different weapon (blast-powder if not already equipped, else firstEquipped which is already selected) -> added live!
    const targetToAdd = initialWeapons.includes('blast-powder') ? firstEquipped : 'blast-powder';
    if (targetToAdd !== firstEquipped) {
      await page.getByTestId(`charm-${targetToAdd}`).click();
    }
    await page.getByTestId('preview-equip-btn').click();
    await expect.poll(async () => (await readBandState())?.weapons.includes(targetToAdd)).toBe(true);

    // Close Before Battle -> returns smoothly to calm Overworld with zero weapons
    await page.getByTestId('preview-close').click();
    await expect.poll(async () => (await readBandState())?.battlePhase).toBe('overworld');
    expect((await readBandState())?.weapons).toEqual([]);

    expect(errors).toEqual([]);
  });

  test('Audio Studio 5-Song Transport, Synthwave Controls & 2-Evo Dueling Solos + screenshot', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto('/dev/sound');
    await expect(page.getByTestId('audio-studio-root')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('studio-song-strip')).toBeVisible();

    // Switch across all 5 tracks in TransportDock (zero classic)
    for (const id of ALL_SONG_IDS) {
      const chip = page.getByTestId(`studio-song-${id}`);
      await expect(chip).toBeVisible();
      await chip.click();
    }
    await expect(page.getByTestId('studio-song-classic')).toHaveCount(0);
    // Select Redline Interceptor for twin-lead shred duel showcase
    await page.getByTestId('studio-song-redline-interceptor').click();

    // Verify MixerTab Synthwave controls
    const mixerPitch = page.getByTestId('mixer-toggle-pitch-shift');
    const mixerSnare = page.getByTestId('mixer-toggle-overworld-snare');
    await expect(mixerPitch).toBeVisible();
    await expect(mixerSnare).toBeVisible();
    await mixerPitch.click();
    await mixerPitch.click();
    await mixerSnare.click();
    await mixerSnare.click();

    // Stage tab: verify 3-stage phase buttons & 2-Evo Dueling Solos scenario
    await page.getByTestId('studio-tab-stage').click();
    await expect(page.getByTestId('studio-mix')).toBeVisible();

    await page.getByTestId('stage-phase-overworld').click();
    await expect(page.getByTestId('studio-mix')).toContainText('OVERWORLD · Beats 2&4');

    await page.getByTestId('stage-phase-intro').click();
    await expect(page.getByTestId('studio-mix')).toContainText('INTRO · Beats 1&3');

    await page.getByTestId('stage-phase-battle').click();
    await expect(page.getByTestId('studio-mix')).toContainText('BATTLE · 4-on-Floor');

    // Trigger 2-Evo Dueling Solos scenario (auto-starts live scheduler)
    await page.getByTestId('scenario-duel-solos').click();
    await expect(page.getByTestId('studio-mix')).toContainText('BATTLE · 4-on-Floor');
    await expect(page.getByTestId('studio-mix')).toContainText(/Duel: duel-(call-a|call-b|trade|climax)/, {
      timeout: 5000,
    });

    await page.waitForTimeout(300);
    await page.screenshot({
      path: testInfo.outputPath('shot-studio-dueling-solos.png'),
    });

    // Stop playback cleanly
    await page.getByTestId('studio-start').click();
    expect(errors).toEqual([]);
  });

  test('Chromium Web Audio offline LUFS, headroom & energy-progression audit across all 5 synthwave songs', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/dev/sound');
    await expect(page.getByTestId('audio-studio-root')).toBeVisible({ timeout: 20000 });

    type StageKey = 'overworld' | 'intro' | 'battle' | 'duel';
    interface AuditRow {
      song: string;
      stage: StageKey;
      bpm: number;
      bars: number;
      peak: number;
      peakDb: number;
      rmsDb: number;
      lufs: number;
      presenceLufs: number;
      harshnessDb: number;
      crestDb: number;
      stereoDiffDb: number;
      nonFiniteCount: number;
    }

    const rows = await page.evaluate(async (): Promise<AuditRow[]> => {
      const api = (window as unknown as {
        __trioevoAudio: {
          AudioConfigStore: { reset: () => void };
          SONG_CATALOG: Record<string, { bpm: number }>;
          renderOffline: (opts: Record<string, unknown>) => Promise<AudioBuffer | null>;
          measureAudioLoudness: (
            channels: Float32Array[],
            sr: number,
            opts?: { shortSignal?: boolean }
          ) => {
            lufs: number;
            presenceLufs: number;
            harshnessDb: number;
            effectiveLufs: number;
            peakDb: number;
            crestDb: number;
          };
        };
      }).__trioevoAudio;

      api.AudioConfigStore.reset();

      const NO_ALERTS = {
        cursed: 0,
        potatoSoon: false,
        fuseHot: 0,
        thornSoon: false,
        glassLow: false,
        bombSoon: false,
      };

      const songs = [
        'velvet-guillotine',
        'cloudline-drift',
        'redline-interceptor',
        'sunset-boulevard',
        'orbital-drift',
      ];

      const makeBaseMood = (over: Record<string, unknown>) => ({
        arrangement: 'meadow',
        boss: false,
        status: 'playing',
        paused: false,
        hearts: 4,
        maxHearts: 4,
        timeLeft: 120,
        timeTotal: 120,
        foeHp: 1,
        wave: 0,
        waves: 2,
        combo: 0,
        hotStreak: false,
        evolutions: [],
        evolutionEndsMs: Infinity,
        idleMs: 0,
        frozen: false,
        weapons: [],
        alerts: NO_ALERTS,
        battlePhase: 'overworld',
        weaponLevels: {},
        passives: [],
        boonCount: 0,
        ...over,
      });

      const stages: { key: StageKey; bars: number; mood: Record<string, unknown> }[] = [
        {
          key: 'overworld',
          bars: 4,
          mood: makeBaseMood({
            arrangement: 'map',
            battlePhase: 'overworld',
            weapons: [],
          }),
        },
        {
          key: 'intro',
          bars: 4,
          mood: makeBaseMood({
            arrangement: 'meadow',
            battlePhase: 'intro',
            weapons: ['blast-powder', 'prismatic-ray'],
            weaponLevels: { 'blast-powder': 1, 'prismatic-ray': 1 },
          }),
        },
        {
          key: 'battle',
          bars: 4,
          mood: makeBaseMood({
            arrangement: 'meadow',
            battlePhase: 'battle',
            foeHp: 0.45,
            combo: 4,
            weapons: ['blast-powder', 'prismatic-ray', 'amplifier-coil'],
            weaponLevels: { 'blast-powder': 3, 'prismatic-ray': 3, 'amplifier-coil': 3 },
            passives: ['grudge', 'patience'],
          }),
        },
        {
          key: 'duel',
          bars: 8,
          mood: makeBaseMood({
            arrangement: 'boss',
            boss: true,
            battlePhase: 'battle',
            foeHp: 0.25,
            combo: 8,
            hotStreak: true,
            weapons: ['blast-powder', 'prismatic-ray', 'amplifier-coil', 'rainbow-charm'],
            weaponLevels: {
              'blast-powder': 4,
              'prismatic-ray': 4,
              'amplifier-coil': 4,
              'rainbow-charm': 4,
            },
            passives: ['hotStreak', 'grudge', 'patience'],
            boonCount: 3,
            evolutions: ['blast-powder:cluster-charge', 'prismatic-ray:sweep-beam'],
            evolutionEndsMs: 30000,
          }),
        },
      ];

      const sr = 44100;
      const results: AuditRow[] = [];

      for (const song of songs) {
        const bpm = api.SONG_CATALOG[song]?.bpm ?? 118;
        for (const st of stages) {
          const seconds = (st.bars * 4 * 60) / bpm;
          const buf = await api.renderOffline({
            song,
            sampleRate: sr,
            channels: 2,
            script: {
              seconds,
              events: [{ at: 0, mood: st.mood }],
            },
          });
          if (!buf) throw new Error(`OfflineAudioContext returned null for ${song}/${st.key}`);

          const ch0 = buf.getChannelData(0);
          const ch1 = buf.numberOfChannels > 1 ? buf.getChannelData(1) : ch0;

          let peak = 0;
          let nonFiniteCount = 0;
          for (let i = 0; i < buf.length; i++) {
            const l = ch0[i];
            const r = ch1[i];
            if (!Number.isFinite(l) || !Number.isFinite(r)) {
              nonFiniteCount += 1;
              continue;
            }
            const a = Math.max(Math.abs(l), Math.abs(r));
            if (a > peak) peak = a;
          }

          // Slice active musical passage (skip 0.05s pre-roll & 2.5s reverb tail) for exact integrated LUFS & RMS
          const startIdx = Math.min(buf.length - 1, Math.floor(0.05 * sr));
          const endIdx = Math.min(buf.length, Math.floor((0.05 + seconds) * sr));
          const actL = ch0.subarray(startIdx, endIdx);
          const actR = ch1.subarray(startIdx, endIdx);

          let sumSq = 0;
          let diffSq = 0;
          for (let i = 0; i < actL.length; i++) {
            sumSq += actL[i] * actL[i] + actR[i] * actR[i];
            const d = (actL[i] - actR[i]) * 0.5;
            diffSq += d * d;
          }
          const rms = Math.sqrt(sumSq / Math.max(1, actL.length * 2));
          const sideRms = Math.sqrt(diffSq / Math.max(1, actL.length));
          const rmsDb = rms > 1e-8 ? Math.round(20 * Math.log10(rms) * 100) / 100 : -100;
          const stereoDiffDb = sideRms > 1e-8 ? Math.round(20 * Math.log10(sideRms) * 100) / 100 : -100;

          const metrics = api.measureAudioLoudness([actL, actR], sr);
          results.push({
            song,
            stage: st.key,
            bpm,
            bars: st.bars,
            peak: Math.round(peak * 10000) / 10000,
            peakDb: peak > 1e-8 ? Math.round(20 * Math.log10(peak) * 100) / 100 : -100,
            rmsDb,
            lufs: metrics.lufs,
            presenceLufs: metrics.presenceLufs,
            harshnessDb: metrics.harshnessDb,
            crestDb: metrics.crestDb,
            stereoDiffDb,
            nonFiniteCount,
          });
        }
      }
      return results;
    });

    // Print clear studio audit table
    const header =
      '\n| Song | Stage | BPM | Peak | Peak dBFS | RMS dBFS | K-LUFS | Pres LUFS | Crest dB | Side dB |\n' +
      '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|';
    const lines = rows.map(
      (r) =>
        `| ${r.song} | ${r.stage} | ${r.bpm} | ${r.peak.toFixed(4)} | ${r.peakDb.toFixed(2)} | ${r.rmsDb.toFixed(2)} | ${r.lufs.toFixed(2)} | ${r.presenceLufs.toFixed(2)} | ${r.crestDb.toFixed(2)} | ${r.stereoDiffDb.toFixed(2)} |`
    );
    console.log([header, ...lines].join('\n'));

    expect(rows).toHaveLength(20);
    for (const r of rows) {
      expect(r.nonFiniteCount, `${r.song}/${r.stage} non-finite samples`).toBe(0);
      expect(r.peak, `${r.song}/${r.stage} non-silent peak`).toBeGreaterThan(0.05);
      expect(r.peak, `${r.song}/${r.stage} zero hard clipping`).toBeLessThanOrEqual(0.97);
      expect(r.lufs, `${r.song}/${r.stage} finite loudness`).toBeGreaterThan(-40);
    }

    // Check clear musical escalation & sibling loudness balance across all 5 synthwave songs
    const byKey = new Map(rows.map((r) => [`${r.song}:${r.stage}`, r]));
    const owLufs: number[] = [];
    const battleLufs: number[] = [];
    const duelLufs: number[] = [];

    for (const song of SYNTHWAVE_IDS) {
      const ow = byKey.get(`${song}:overworld`)!;
      const intro = byKey.get(`${song}:intro`)!;
      const battle = byKey.get(`${song}:battle`)!;
      const duel = byKey.get(`${song}:duel`)!;

      owLufs.push(ow.lufs);
      battleLufs.push(battle.lufs);
      duelLufs.push(duel.lufs);

      // Clear energy progression:
      //   - Intro sits cleanly between Overworld and Battle (closer to Overworld than Battle!)
      //   - Battle & 2-Evo Duel jump dramatically above Intro and Overworld!
      expect(battle.lufs, `${song} battle > overworld`).toBeGreaterThan(ow.lufs + 2.5);
      expect(duel.lufs, `${song} duel > overworld`).toBeGreaterThan(ow.lufs + 3.0);
      expect(intro.lufs, `${song} intro >= overworld`).toBeGreaterThanOrEqual(ow.lufs + 0.3);
      expect(
        battle.lufs - intro.lufs,
        `${song} battle-over-intro lift > intro-over-overworld lift`
      ).toBeGreaterThan(intro.lufs - ow.lufs);

      // Stereo separation on 2-Evo dueling solos
      expect(duel.stereoDiffDb, `${song} duel stereo side energy`).toBeGreaterThan(-38);

      // Studio loudness targets: ~ -24 to -16 LUFS in overworld, ~ -16 to -10 LUFS in battle
      expect(ow.lufs, `${song} overworld LUFS pocket`).toBeGreaterThanOrEqual(-25.5);
      expect(ow.lufs, `${song} overworld LUFS pocket`).toBeLessThanOrEqual(-15.5);
      expect(battle.lufs, `${song} battle LUFS pocket`).toBeGreaterThanOrEqual(-16.5);
      expect(battle.lufs, `${song} battle LUFS pocket`).toBeLessThanOrEqual(-9.5);
      expect(duel.lufs, `${song} duel LUFS pocket`).toBeGreaterThanOrEqual(-15.5);
      expect(duel.lufs, `${song} duel LUFS pocket`).toBeLessThanOrEqual(-8.5);
    }

    // Sibling consistency: no >4 dB outlier between any two synthwave songs at the same stage
    const spread = (arr: number[]) => Math.max(...arr) - Math.min(...arr);
    expect(spread(owLufs), 'overworld sibling LUFS spread <= 4 dB').toBeLessThanOrEqual(4.0);
    expect(spread(battleLufs), 'battle sibling LUFS spread <= 4 dB').toBeLessThanOrEqual(4.0);
    expect(spread(duelLufs), 'duel sibling LUFS spread <= 4 dB').toBeLessThanOrEqual(4.0);

    // Real Web Audio offline verification of per-song adaptive SFX (card taps + Set match payouts + Free Play match)
    const sfxRows = await page.evaluate(async () => {
      const api = (window as unknown as {
        __trioevoAudio?: {
          AudioConfigStore: { reset: () => void; setActiveSong: (id: string, opts?: { persist?: boolean }) => void };
          renderOffline: (opts: {
            song?: string;
            script?: { seconds: number; events: { at: number; run?: (b: { select: (n: number) => void; payout: (o: { combo: number; tier: number; rainbow?: boolean }) => void }) => void }[] };
            sfxReel?: string[];
            sampleRate?: number;
            channels?: number;
          }) => Promise<AudioBuffer | null>;
          measureAudioLoudness: (channels: Float32Array[], sr: number) => { lufs: number; presenceLufs: number };
        };
      }).__trioevoAudio;
      if (!api) throw new Error('window.__trioevoAudio missing');
      const songs = ['cloudline-drift', 'velvet-guillotine', 'redline-interceptor', 'sunset-boulevard', 'orbital-drift'];
      const out: { song: string; peak: number; lufs: number; presenceLufs: number; nonFinite: number }[] = [];
      for (const song of songs) {
        api.AudioConfigStore.reset();
        api.AudioConfigStore.setActiveSong(song, { persist: false });
        const buf = await api.renderOffline({
          song,
          script: {
            seconds: 1.6,
            events: [
              { at: 0.05, run: (b) => b.select(1) },
              { at: 0.25, run: (b) => b.select(2) },
              { at: 0.45, run: (b) => b.select(3) },
              { at: 0.65, run: (b) => b.payout({ combo: 4, tier: 2, rainbow: false }) },
            ],
          },
          sfxReel: ['click', 'match'],
          sampleRate: 44100,
          channels: 2,
        });
        if (!buf) throw new Error(`renderOffline SFX returned null for ${song}`);
        const l = buf.getChannelData(0);
        const r = buf.getChannelData(1);
        let peak = 0;
        let nonFinite = 0;
        for (let i = 0; i < l.length; i++) {
          const a = Math.abs(l[i]);
          const b = Math.abs(r[i]);
          if (!Number.isFinite(a) || !Number.isFinite(b)) nonFinite += 1;
          else if (a > peak) peak = a;
          if (b > peak) peak = b;
        }
        const m = api.measureAudioLoudness([l, r], 44100);
        out.push({ song, peak: Math.round(peak * 10000) / 10000, lufs: m.lufs, presenceLufs: m.presenceLufs, nonFinite });
      }
      return out;
    });

    for (const r of sfxRows) {
      expect(r.nonFinite, `${r.song} SFX non-finite`).toBe(0);
      expect(r.peak, `${r.song} SFX non-silent`).toBeGreaterThan(0.05);
      expect(r.peak, `${r.song} SFX zero hard clipping`).toBeLessThanOrEqual(0.97);
      expect(r.lufs, `${r.song} SFX audible LUFS`).toBeGreaterThan(-35);
    }

    expect(errors).toEqual([]);
  });
});
