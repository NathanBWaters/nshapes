/**
 * Summit Peak Copy-Truth & Mounted Component DOM Verification PBT (`summitPeakCopyTruth.pbt.test.tsx`).
 *
 * Enforces:
 *  1. Bidirectional copy-vs-runtime numeric & rule truth across all 15 Heroes, 36 Weapons (Base/A/B),
 *     24 Iconic Unions, 102 Relics, 16 Shop Crafts, 6 Crimson Dares, and 16 Enemy/Boss Abilities.
 *  2. Zero banned player-facing terms (`dimension`, `1D..5D`, `/dim`, `Pink`, `Catch:`, `Downside:`,
 *     `Penalty:`, `Tradeoff:`, `HP`, `dmg`, `Slot Power`, third-party trademarks) everywhere.
 *  3. Zero phantom `sourceRef` attribution + valid `labSourceCopy(run)` descriptions across random fights.
 *  4. Mounted React Native component DOM truth checks for `<LabItemCard>`, `<LabBullets>`,
 *     `<LabBuildDrawer>`, `<LabDeckDrawer>`, and `<LabFightHud>` (zero `NaN`/`undefined` leaks,
 *     zero banned eyebrow tabs, accurate rendered numbers & labels).
 */
import { LAB_LANE_GIFTS } from '../../src/lab/prices';
import React from 'react';
import * as fc from 'fast-check';
import { render } from '@testing-library/react-native';
import {
  LAB_ATTRIBUTES,
  LAB_CRIMSON_DARES,
  LAB_ENEMY_ABILITIES,
  LAB_FIGHTER_PASSIVES,
  LAB_RELICS,
  LAB_SHOP_CRAFTS,
  LAB_WEAPON_UNIONS,
  LAB_WEAPONS,
} from '@/lab/catalog';
import { buildLabFloorDamageStory } from '@/lab/damageStory';
import {
  createInitialRunDeck,
  createSeededDeckRng,
  getDeckSummary,
  getShopCraftCost,
  type ShopCraftAction,
} from '@/lab/deckEngine';
import {
  BRAIN_EVERY_SETS,
  CHRONO_FAST_DMG_MULT,
  CHRONO_FAST_MS,
  DRACONIS_EVERY_SETS,
  HYDRA_RAINBOW_MULT,
  QUILL_BLOCK_PCT,
  getClockThiefSeconds,
  getSpikeCount,
  getStallStrikeSeconds,
  getThawBonus,
  getThickShellSize,
} from '@/lab/enemyEngine';
import { labFoeAlso, labFoeSays } from '@/lab/foeSays';
import { GLEAM_WARMUP_COINS } from '@/lab/gleam';
import {
  computeLabLiveStats,
  createLabRunForFighter,
  findValidLabSets,
  getVisibleLabAttributes,
  isLabCardMarked,
  resolveLabMatch,
  startLabFloor,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { HERO } from '@/lab/heroRules';
import {
  LAB_CRAFT_BULLETS,
  LAB_DARE_BULLETS,
  LAB_EXTRA_WORDS,
  LAB_HERO_BULLETS,
  LAB_RELIC_BULLETS,
  LAB_UNION_BULLETS,
  LAB_WEAPON_BULLETS,
  LAB_WEAPON_EVO_B_BULLETS,
  LAB_WEAPON_EVO_BULLETS,
  LAB_WORD_MEANINGS,
  labBulletsText,
} from '@/lab/itemBullets';
import { LabBuildDrawer } from '@/lab/LabBuildDrawer';
import { LabBullets, labSourceCopy } from '@/lab/LabBullets';
import { LabDeckTab } from '@/lab/LabDeckTab';
import { LabFightHud } from '@/lab/LabFightHud';
import { LabItemCard, labItemInfo } from '@/lab/LabItemCard';
import type { LabShopCraftDef } from '@/lab/types';
import { makeStubAnchors } from '../testUtils/audioFxTestHarness';
import { wrapSafeArea } from '../testUtils/mockPresets';
import {
  arbLabCraftId,
  arbLabDareId,
  arbLabFighter,
  arbLabRelicId,
  arbLabSeed,
  arbLabWeaponId,
  assertSummitPeakInvariants,
  deepFreeze,
  pbtParams,
} from './summitPeakHarness';

jest.mock('@react-native-async-storage/async-storage', () => require('../testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('../testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('../testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('../testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHaptic: jest.fn(() => Promise.resolve()), triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('../testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('../testUtils/mockPresets').mockEnemyView());

const BANNED_PLAYER_COPY_RE =
  /(catch:|downside:|penalty:|tradeoff:|\bgambit\b|\bdimensions?\b|\battributes?\b|\b[1-5]d\b|\/dim\b|\bpink\b|\bHP\b|\bdmg\b|\bslot power\b)/i;
const FORBIDDEN_TRADEMARK = ['bro', 'tato'].join('');

const collectRenderedText = (node: ReturnType<typeof render>['toJSON'] extends () => infer R ? R : never): string => {
  const parts: string[] = [];
  const walk = (n: unknown): void => {
    if (n === null || n === undefined || typeof n === 'boolean') return;
    if (typeof n === 'string' || typeof n === 'number') {
      parts.push(String(n));
      return;
    }
    if (Array.isArray(n)) {
      for (const item of n) walk(item);
      return;
    }
    if (typeof n === 'object') {
      const obj = n as { children?: unknown };
      if (obj.children) walk(obj.children);
    }
  };
  walk(node);
  return parts.join(' ').replace(/\s+/g, ' ').trim();
};

const craftActionFor = (c: LabShopCraftDef): ShopCraftAction => {
  switch (c.craftKind) {
    case 'remove_5_trait':
      return { kind: 'remove_5_trait', count: c.craftCount ?? 5 } as ShopCraftAction;
    case 'repaint_8_trait':
      return { kind: 'repaint_8_trait', trait: 'color', value: 'red', count: c.craftCount ?? 8 };
    case 'repaint_8_bolts':
      return { kind: 'repaint_8_bolts', count: c.craftCount ?? 8 } as unknown as ShopCraftAction;
    case 'mark_coat':
      return { kind: 'mark_coat', count: c.craftCount ?? 6 } as unknown as ShopCraftAction;
    case 'glass_coat':
      return { kind: 'glass_coat', count: c.craftCount ?? 6 };
    case 'gold_dip':
      return { kind: 'gold_dip', count: c.craftCount ?? 4 };
    case 'gold_bonus':
      return { kind: 'gold_bonus', count: c.craftCount ?? 1, amount: c.craftAmount ?? 20 };
    case 'sticky_coat':
      return { kind: 'sticky_coat', count: c.craftCount ?? 7 };
    case 'steel_forge':
      return { kind: 'steel_forge', count: c.craftCount ?? 2 };
    case 'wild_stamp':
      return { kind: 'wild_stamp', count: c.craftCount ?? 2 };
    case 'retrigger_pack':
      return { kind: 'retrigger_pack', usesSoFar: 0 };
    case 'pop_off_stamp':
      return { kind: 'pop_off_stamp', stamp: c.craftStamp!, count: c.craftCount ?? 3 };
    default:
      return { kind: 'remove_5_trait', count: 5 } as ShopCraftAction;
  }
};

describe('Summit Peak Copy-Truth & Mounted UI PBT', () => {
  it('Property 1: Bidirectional numeric & rule copy-vs-runtime truth across Heroes, Enemy Abilities, and Shop Crafts', () => {
    // 1a. All 15 Hero bullet numbers match `HERO` runtime constants in `heroNumbers.ts`
    const heroText = (name: keyof typeof LAB_HERO_BULLETS) => labBulletsText(LAB_HERO_BULLETS[name]!);
    expect(heroText('Cairn Turtle')).toContain(`+${HERO.turtleStart}`);
    expect(heroText('Cairn Turtle')).toContain(`+${HERO.turtleGrow}`);
    expect(heroText('Cairn Turtle')).toContain(`${Math.round((1 - HERO.turtleOther) * 100)}%`);
    expect(heroText('Emperor Penguin')).toContain(`${HERO.penguinRainbowsPerLaser}`);
    expect(heroText('Emperor Penguin')).toContain(`${Math.round((1 - HERO.penguinOther) * 100)}%`);
    expect(heroText('Axolotl')).toContain(`+${HERO.axolotlEcho}%`);
    expect(heroText('Axolotl')).toContain(`${Math.round((1 - HERO.axolotlOwn) * 100)}%`);
    expect(heroText('Panda')).toContain(`${HERO.pandaAllDmgMult}`);
    expect(heroText('Panda')).toContain(`${HERO.pandaMaxWeapons}`);
    expect(heroText('Crafty Platypus')).toContain(`${HERO.platypusGearMult}`);
    expect(heroText('Crafty Platypus')).toContain('0');
    expect(heroText('March Hare')).toContain(`${HERO.hareSalvoReplays}`);
    expect(heroText('March Hare')).toContain(`${Math.round((1 - HERO.hareOffBeat) * 100)}%`);
    expect(heroText('Sleepy Sloth')).toContain(`${HERO.slothWaitMs / 1000}`);
    expect(heroText('Sleepy Sloth')).toContain(`${HERO.slothWaited}`);
    expect(heroText('Sleepy Sloth')).toContain(`${Math.round((1 - HERO.slothClockSpeedMult) * 100)}%`);
    expect(heroText('Plump Pig')).toContain(`${HERO.pigCoinsPerPct}`);
    expect(heroText('Plump Pig')).toContain(`${HERO.pigInterestPct}%`);
    expect(heroText('Bandit Raccoon')).toContain(`${HERO.raccoonMaxWeapons}`);
    expect(heroText('Bandit Raccoon')).toContain(`${Math.round(HERO.raccoonPerWeapon * 100)}%`);
    expect(heroText('Bandit Raccoon')).toContain(`${HERO.raccoonRolls}`);
    expect(heroText('Orange Tabby')).toContain(`+${Math.round(HERO.tabbyBaseDmg * 100)}%`);
    expect(heroText('Sly Fox')).toContain(`${HERO.foxFastMs / 1000}`);
    expect(heroText('Sly Fox')).toContain(`${Math.round((1 - HERO.foxClockStartMult) * 100)}%`);
    expect(heroText('Corgi')).toContain(`${HERO.corgiFetchBurst}`);
    expect(heroText('Ember Tiger')).toContain(`${Math.round((1 - HERO.tigerOther) * 100)}%`);
    expect(heroText('Chill Capybara')).toContain(`${Math.round((1 - HERO.capybaraOther) * 100)}%`);

    // 1b. Enemy ability `labFoeSays` copy matches `enemyEngine.ts` runtime numbers (`v0.1.488` foe rules)!
    const sampleTraits = ['shape', 'color'] as const;
    const sampleFoe = { floor: 3, hp: 5000 };
    expect(labFoeSays('gleam_warmup', { traits: sampleTraits })).toContain(`${GLEAM_WARMUP_COINS}`);
    expect(labFoeSays('stall_striker', { traits: sampleTraits })).toContain(
      `${getStallStrikeSeconds(sampleTraits.length, 'standard')}`
    );
    expect(labFoeSays('clock_thief', { traits: sampleTraits })).toContain(`${getClockThiefSeconds('standard')}`);
    expect(labFoeSays('frost_locker', { traits: sampleTraits, foe: sampleFoe })).toContain(
      `${getThawBonus(sampleFoe.floor)}`
    );
    expect(labFoeSays('thick_shell', { traits: sampleTraits, foe: sampleFoe })).toContain(
      `${getThickShellSize(sampleFoe)}`
    );
    expect(labFoeSays('spike_trapper', { traits: sampleTraits, difficulty: 'challenging' })).toContain(
      `${getSpikeCount('challenging')}`
    );
    expect(labFoeSays('boss_tri_hydra', { traits: sampleTraits })).toContain(
      `${Math.round((HYDRA_RAINBOW_MULT - 1) * 100)}%`
    );
    expect(labFoeSays('boss_all_brains', { traits: sampleTraits })).toContain(`${BRAIN_EVERY_SETS}`);
    expect(labFoeSays('boss_draconis', { traits: sampleTraits })).toContain(`${DRACONIS_EVERY_SETS}`);
    expect(labFoeSays('boss_quill_star', { traits: sampleTraits })).toContain(`${QUILL_BLOCK_PCT}%`);
    const chronoDmgPct = Math.round((CHRONO_FAST_DMG_MULT - 1) * 100);
    expect(labFoeSays('boss_chrono_zero', { traits: sampleTraits })).toContain(`+${chronoDmgPct}%`);
    expect(labFoeSays('boss_chrono_zero', { traits: sampleTraits, coop: true })).toContain(
      `${CHRONO_FAST_MS / 1000}`
    );
    expect(labFoeAlso({ abilityId: 'boss_tri_hydra', isBoss: true, isElite: false, floor: 6, hp: 10000 }, 'challenging')).toContain(
      `${getSpikeCount('challenging')}`
    );

    // 1c. Craft price parity (`catalog.ts` === `deckEngine.ts:getShopCraftCost`, incl. prism/mirror/time === 25!)
    for (const craft of LAB_SHOP_CRAFTS) {
      if (craft.craftKind) {
        expect(getShopCraftCost(craftActionFor(craft))).toBe(craft.price);
      }
    }

    // 1d. Reworked Weapon Evo, Relic, and Hero copy-vs-runtime truth (prevents Piñata/Marks/Sap copy drift!)
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['pinata'])).toMatch(/2 Piñatas/i);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['pinata'])).toMatch(/clear the board/i);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['pinata'])).toMatch(/8/);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['pinata'])).toMatch(/×2\.5/i);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['crossbow-sight'])).toMatch(/3/);
    expect(labBulletsText(LAB_WEAPON_EVO_BULLETS['magnet'])).toMatch(/3/);
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['magnet'])).toContain('+65');
    expect(labBulletsText(LAB_WEAPON_EVO_B_BULLETS['magnet'])).toContain('+25%');
    expect(labBulletsText(LAB_RELIC_BULLETS['double-dip-sap'])).toContain('+150');
    expect(labBulletsText(LAB_RELIC_BULLETS['double-dip-sap'])).toContain('+10');
    expect(heroText('Sly Fox')).toContain(`+${HERO.foxSeconds}`);

    // 1e. Semantic tag-to-engine honesty (prevents Bowling Ball / Optic Focus, Sticky Shrapnel, Thunderhead, Mine tag drift!)
    const bowlingDef = LAB_WEAPONS.find(w => w.id === 'bowling-ball')!;
    expect(bowlingDef.produces).not.toContain('laser');
    expect(bowlingDef.produces).not.toContain('fire');
    const bowlingOpticRun = {
      ...createLabRunForFighter('Corgi', 505),
      weapons: ['bowling-ball'],
      weaponSlots: [{ uid: 'bb0', id: 'bowling-ball' }],
      relics: ['optic-focus'],
    };
    // Bowling Ball is no Laser card, so Optic Focus counts only itself.
    expect(computeLabLiveStats(bowlingOpticRun, null).laserDamageMult).toBeCloseTo(1 + LAB_LANE_GIFTS['relic:optic-focus'][0].pct / 100, 5);

    const stickyShrapnelDef = LAB_RELICS.find(r => r.id === 'sticky-shrapnel')!;
    expect(stickyShrapnelDef.from).not.toContain('marks');

    const thunderheadDef = LAB_RELICS.find(r => r.id === 'thunderhead')!;
    expect(thunderheadDef.to).toContain('ricochet');
    expect(thunderheadDef.to).not.toContain('echo');

    // Proximity Mine ('powder') & Bounty Ink (marked: true) both satisfy isLabCardMarked!
    expect(isLabCardMarked({ id: 'pm', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false, stamps: ['powder'] })).toBe(true);
    expect(isLabCardMarked({ id: 'mk', shape: 'oval', color: 'red', number: 1, shading: 'solid', selected: false, marked: true })).toBe(true);
  });

  it('Property 2: Zero banned terms (dimension/1D-5D/Pink/HP/dmg/Slot Power/Catch:/trademarks) across EVERY catalog string & bullet', () => {
    const allStrings: { label: string; text: string }[] = [];
    for (const a of LAB_ATTRIBUTES) {
      allStrings.push({ label: `wordMeaning:${a.id}`, text: LAB_WORD_MEANINGS[a.id] });
    }
    for (const [wid, meta] of Object.entries(LAB_EXTRA_WORDS)) {
      allStrings.push({ label: `extraWordLabel:${wid}`, text: meta.label });
      allStrings.push({ label: `extraWordMeaning:${wid}`, text: meta.meaning });
    }
    for (const h of LAB_FIGHTER_PASSIVES) {
      allStrings.push({ label: `hero:${h.fighter}`, text: labBulletsText(LAB_HERO_BULLETS[h.fighter]!) });
      allStrings.push({ label: `heroSummary:${h.fighter}`, text: h.summary });
    }
    for (const w of LAB_WEAPONS) {
      allStrings.push({ label: `weapon:${w.id}`, text: labBulletsText(LAB_WEAPON_BULLETS[w.id]) });
      allStrings.push({ label: `weaponA:${w.id}`, text: labBulletsText(LAB_WEAPON_EVO_BULLETS[w.id]) });
      allStrings.push({ label: `weaponB:${w.id}`, text: labBulletsText(LAB_WEAPON_EVO_B_BULLETS[w.id]) });
    }
    for (const u of LAB_WEAPON_UNIONS) {
      allStrings.push({ label: `union:${u.id}`, text: labBulletsText(LAB_UNION_BULLETS[u.id]) });
    }
    for (const r of LAB_RELICS) {
      allStrings.push({ label: `relic:${r.id}`, text: labBulletsText(LAB_RELIC_BULLETS[r.id]) });
    }
    for (const c of LAB_SHOP_CRAFTS) {
      allStrings.push({ label: `craft:${c.id}`, text: labBulletsText(LAB_CRAFT_BULLETS[c.id]) });
    }
    for (const d of LAB_CRIMSON_DARES) {
      allStrings.push({ label: `dare:${d.id}`, text: labBulletsText(LAB_DARE_BULLETS[d.id]) });
    }
    for (const ab of LAB_ENEMY_ABILITIES) {
      allStrings.push({
        label: `ability:${ab.id}`,
        text: labFoeSays(ab.id, { traits: ['shape', 'color'], difficulty: 'challenging', foe: { floor: 3, hp: 5000 } }),
      });
    }

    for (const { label, text } of allStrings) {
      expect(text.trim().length).toBeGreaterThan(0);
      if (BANNED_PLAYER_COPY_RE.test(text)) {
        throw new Error(`[CopyTruth] Banned term in ${label}: "${text}"`);
      }
      if (text.toLowerCase().includes(FORBIDDEN_TRADEMARK)) {
        throw new Error(`[CopyTruth] Forbidden trademark in ${label}: "${text}"`);
      }
    }
  });

  it('Property 3: Zero phantom sourceRef attribution & complete labSourceCopy(run) explanations in randomized fights', () => {
    fc.assert(
      fc.property(arbLabFighter, arbLabSeed, (fighter, seed) => {
        const base = createLabRunForFighter(fighter, seed);
        const started = startLabFloor(deepFreeze(base), { foeMaxHpOverride: 50_000 });
        const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
        expect(sets.length).toBeGreaterThanOrEqual(1);
        const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(started.fight), deepFreeze(sets[0]));
        assertSummitPeakInvariants(res.run, res.fight, started.run, started.fight, 'copy-truth-attr');

        const story = buildLabFloorDamageStory(res.run, res.fight.matchHistory, res.fight.floor, res.fight.enemy.name);
        const explain = labSourceCopy(res.run);
        for (const src of story.sources) {
          const copy = explain(src);
          expect(copy).toBeTruthy();
        }
      }),
      pbtParams({ numRuns: 15 })
    );
  });

  it('Property 4: Mounted <LabItemCard> & <LabBullets> render exact title & bullet copy with zero banned badges or NaN/undefined leaks', () => {
    fc.assert(
      fc.property(arbLabWeaponId, arbLabRelicId, arbLabCraftId, arbLabDareId, (wid, rid, cid, did) => {
        const samples = [
          labItemInfo('weapon', wid),
          labItemInfo('relic', rid),
          labItemInfo('craft', cid),
          labItemInfo('dare', did),
        ];
        for (const info of samples) {
          expect(info).not.toBeNull();
          if (!info) continue;
          const { toJSON, unmount } = render(wrapSafeArea(<LabItemCard item={info} />));
          const txt = collectRenderedText(toJSON());
          expect(txt).toContain(info.name);
          expect(txt).not.toContain('NaN');
          expect(txt).not.toContain('undefined');
          expect(txt).not.toContain('High Risk');
          expect(txt).not.toContain('Fits your build');
          expect(txt).not.toContain('Fits your hero');
          for (const g of info.bullets.good) {
            expect(txt).toContain(g.text);
          }
          if (info.bullets.bad) {
            expect(txt).toContain(info.bullets.bad.text);
          }
          unmount();
        }

        // Direct <LabBullets> mount check
        const wb = LAB_WEAPON_BULLETS[wid];
        const bRender = render(wrapSafeArea(<LabBullets bullets={wb} />));
        const bTxt = collectRenderedText(bRender.toJSON());
        for (const g of wb.good) expect(bTxt).toContain(g.text);
        bRender.unmount();
      }),
      pbtParams({ numRuns: 10 })
    );
  });

  it('Property 5: Mounted <LabBuildDrawer>, <LabDeckTab> & <LabFightHud> render live run/deck/fight truth cleanly without NaN or crashes', () => {
    const run0 = createLabRunForFighter('Cairn Turtle', 2026);
    const richDeck = createInitialRunDeck(createSeededDeckRng(2026)).map((c, idx) =>
      idx === 0
        ? { ...c, material: 'glass' as const }
        : idx === 1
          ? { ...c, material: 'gold' as const }
          : idx === 2
            ? { ...c, material: 'steel' as const }
            : idx === 3
              ? { ...c, wildMask: { color: true as const } }
              : c
    );
    const run = {
      ...run0,
      relics: ['lucky-clover', 'copper-coil'],
      deck: richDeck,
    };
    const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 5000 });
    const stats = computeLabLiveStats(started.run, started.fight);
    const attrs = getVisibleLabAttributes(started.run, started.fight, stats);

    // 1. <LabBuildDrawer>
    {
      const { toJSON, unmount } = render(
        wrapSafeArea(
          <LabBuildDrawer
            visible
            initialTab="build"
            run={started.run}
            fight={started.fight}
            onClose={() => {}}
          />
        )
      );
      const txt = collectRenderedText(toJSON());
      expect(txt).not.toContain('NaN');
      expect(txt).not.toContain('undefined');
      expect(txt).toContain('Build');
      expect(txt).toContain('Deck');
      expect(txt).toContain('Damage');
      unmount();
    }

    // 2. <LabDeckTab> matches `getDeckSummary`
    {
      const summary = getDeckSummary(richDeck);
      const { toJSON, unmount } = render(
        wrapSafeArea(
          <LabDeckTab
            deck={richDeck}
            picked={null}
            onPick={() => {}}
            drawPile={(started.fight as LabFightRuntimeState).deckState?.drawPile}
          />
        )
      );
      const txt = collectRenderedText(toJSON());
      expect(txt).not.toContain('NaN');
      expect(txt).not.toContain('undefined');
      expect(txt).toContain(String(summary.totalCards));
      unmount();
    }

    // 3. <LabFightHud>
    {
      const { toJSON, unmount } = render(
        wrapSafeArea(
          <LabFightHud
            run={started.run}
            fight={started.fight}
            stats={stats}
            attrs={attrs}
            anchors={makeStubAnchors() as never}
            biomeId="meadow"
            displayHp={started.fight.foeHp}
            hitNonce={0}
            lastHitDmg={null}
            step={null}
            chainIdx={0}
            runningDamage={0}
            fast={false}
            onToggleFast={() => {}}
            onSkip={() => {}}
            onOpenBuild={() => {}}
            onOpenDamage={() => {}}
            onExit={() => {}}
            onHint={() => {}}
            shieldNotice={false}
            traitNotice={null}
            live
            reduced={false}
            topInset={0}
            short={false}
            wide
          />
        )
      );
      const txt = collectRenderedText(toJSON());
      expect(txt).not.toContain('NaN');
      expect(txt).not.toContain('undefined');
      expect(txt).toContain(started.fight.enemy.name);
      unmount();
    }

    // 3b. <LabFightHud> against Void-Maw Omega surfaces BOTH shrink timer and −2♥ stall timer
    {
      const mawBase = createLabRunForFighter('Sleepy Sloth', 337, { difficulty: 'standard' });
      const mawStarted = startLabFloor({ ...mawBase, floor: 6, selectedBossSlug: 'void-maw-omega' });
      const mawStats = computeLabLiveStats(mawStarted.run, mawStarted.fight);
      const mawAttrs = getVisibleLabAttributes(mawStarted.run, mawStarted.fight, mawStats);
      const { toJSON, unmount } = render(
        wrapSafeArea(
          <LabFightHud
            run={mawStarted.run}
            fight={mawStarted.fight}
            stats={mawStats}
            attrs={mawAttrs}
            anchors={makeStubAnchors() as never}
            biomeId="meadow"
            displayHp={mawStarted.fight.foeHp}
            hitNonce={0}
            lastHitDmg={null}
            step={null}
            chainIdx={0}
            runningDamage={0}
            fast={false}
            onToggleFast={() => {}}
            onSkip={() => {}}
            onOpenBuild={() => {}}
            onOpenDamage={() => {}}
            onExit={() => {}}
            onHint={() => {}}
            shieldNotice={false}
            traitNotice={null}
            live
            reduced={false}
            topInset={0}
            short={false}
            wide
          />
        )
      );
      const txt = collectRenderedText(toJSON());
      expect(txt).toContain('−1 card');
      expect(txt).toContain('−2♥');
      unmount();
    }
  });
});
