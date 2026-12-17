import { test, expect, type Page } from '@playwright/test';

const SHOT_DIR = process.env.SWAP_SHOT_DIR || '';

async function maybeShot(page: Page, name: string): Promise<void> {
  if (!SHOT_DIR) return;
  await page.screenshot({ path: `${SHOT_DIR}/${name}.png`, fullPage: false });
}

async function assertAllTextVisible(page: Page, contextLabel: string): Promise<void> {
  const violations = await page.evaluate((label) => {
    const out: string[] = [];
    const vw = window.innerWidth;

    if (document.documentElement.scrollWidth > vw + 2) {
      out.push(`[${label}] Document horizontal overflow: scrollWidth=${document.documentElement.scrollWidth} > innerWidth=${vw}`);
    }

    const isHidden = (el: Element): boolean => {
      let cur: Element | null = el;
      while (cur && cur !== document.body) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) {
          return true;
        }
        if (cur.getAttribute('aria-hidden') === 'true') {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = (node.textContent ?? '').trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest('svg')) continue;
      if (isHidden(parent)) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width <= 0.5 || rect.height <= 0.5) continue;

      let hScroller: Element | null = null;
      const clippingAncestors: { el: Element; rect: DOMRect }[] = [];
      let anc: Element | null = parent.parentElement;
      while (anc && anc !== document.body) {
        const cs = getComputedStyle(anc);
        if (
          (cs.overflowX === 'auto' || cs.overflowX === 'scroll') &&
          anc.scrollWidth > anc.clientWidth + 2
        ) {
          hScroller = anc;
          break;
        }
        if (cs.overflowX === 'hidden' || cs.overflowX === 'clip') {
          clippingAncestors.push({ el: anc, rect: anc.getBoundingClientRect() });
        }
        anc = anc.parentElement;
      }

      if (hScroller) {
        const sr = hScroller.getBoundingClientRect();
        if (sr.left < -2 || sr.right > vw + 2) {
          out.push(
            `[${label}] Horizontal scroller overflows viewport (${Math.round(sr.left)}..${Math.round(sr.right)} vs 0..${vw}) around "${text.slice(0, 40)}"`
          );
        }
        continue;
      }

      if (rect.left < -2 || rect.right > vw + 2) {
        out.push(
          `[${label}] Text clipped off viewport (${Math.round(rect.left)}..${Math.round(rect.right)} vs 0..${vw}): "${text.slice(0, 60)}"`
        );
        continue;
      }

      const parentStyle = getComputedStyle(parent);
      const allowsEllipsis = parentStyle.textOverflow === 'ellipsis';
      if (!allowsEllipsis) {
        for (const ca of clippingAncestors) {
          if (ca.rect.width <= 1) continue;
          if (rect.left < ca.rect.left - 3 || rect.right > ca.rect.right + 3) {
            out.push(
              `[${label}] Text clipped by ancestor (${Math.round(rect.left)}..${Math.round(rect.right)} vs ${Math.round(ca.rect.left)}..${Math.round(ca.rect.right)}): "${text.slice(0, 60)}"`
            );
            break;
          }
        }
      }
    }

    return out;
  }, contextLabel);

  expect(violations, `Layout/text clipping violations in ${contextLabel}:\n${violations.join('\n')}`).toEqual([]);
}

function buildSeededWorld3AdventureSave() {
  const clearedLevels = [
    '1-1', '1-2', '1-3', '1-4', '1-5', '1-6', '1-7', '1-8', '1-9', '1-10',
    '2-1', '2-2', '2-3', '2-4', '2-5', '2-6', '2-7', '2-8', '2-9', '2-10',
    '3-1',
  ];
  const stars = Object.fromEntries(clearedLevels.map(id => [id, 2]));
  return {
    version: 1,
    coins: 650,
    lifetimeCoins: 1800,
    stars,
    clearedLevels,
    plays: Object.fromEntries(clearedLevels.map(id => [id, 1])),
    fighterLevels: {},
    unlockedFighters: ['Orange Tabby', 'Sly Fox'],
    armory: ['blast-powder', 'pinata', 'prismatic-ray', 'field-stone', 'rally-horn', 'mending-charm', 'magnet'],
    upgrades: {},
    weaponUpgrades: {},
    weaponTuning: {},
    legacyWeaponTiers: {},
    coinsUnlocked: true,
    workshopUnlocked: true,
    bountiesUnlocked: true,
    seenMechanics: [
      'attr_color', 'attr_shape', 'attr_number', 'attr_shading', 'rainbow',
      'charm', 'workshop', 'evolutions', 'bounty_board', 'weapon_swaps',
    ],
    seenCoachMarks: ['swap_first_trigger'],
    selectedFighter: 'Orange Tabby',
    charm: 'blast-powder',
    charms: ['blast-powder', 'pinata', 'prismatic-ray', 'field-stone', 'rally-horn'],
    equippedEvolutions: {
      'blast-powder': 'blast-powder:cluster-charge',
      'prismatic-ray': 'prismatic-ray:sweep-beam',
    },
    unlockedWeaponEvolutions: [
      'blast-powder:cluster-charge',
      'blast-powder:napalm-payload',
      'prismatic-ray:sweep-beam',
    ],
    unlockedCosmetics: [],
    completedBounties: [],
    bountyProgress: {},
    bountyStats: {
      totalSets: 90,
      rainbowSets: 14,
      purityChains: 6,
      threeStepPurities: 3,
      flawlessTimedWins: 2,
      maxOverkill: 120,
      evolutionsForged: 8,
      destructiveFights: 10,
      trapsDefused: 4,
      biggestHit: 180,
      parriesLanded: 12,
      fighterWins: { 'Orange Tabby': 21 },
    },
    unlockedEvolutions: [],
    discoveredEvolutions: ['blast-powder:cluster-charge'],
    legacyEvoMigrated: true,
    musicOn: false,
    effectsOn: true,
    revealedPaths: [],
    claimedMapKeys: {},
    swapsUnlocked: true,
    unlockedSwapLenses: ['lens:cadence-3rd', 'lens:marked-trigger', 'lens:evo-quicken'],
    equippedSwapLenses: {},
    summitBlueprints: [
      {
        id: 'bp:blast-powder:4242',
        weaponId: 'blast-powder',
        name: 'Summit Blast Powder',
        evoId: 'blast-powder:cluster-charge',
        swaps: [
          {
            swapId: 'swap:trigger:parry',
            weaponId: 'blast-powder',
            slot: 'base_trigger',
            source: 'blueprint',
            label: 'Counter Surge',
            powerScalePct: 200,
            payload: {
              slot: 'base_trigger',
              spec: {
                id: 'trigger:parry',
                trigger: { on: 'parry' },
                tier: 'rare',
                powerScale: 2,
                powerScalePct: 200,
                maxPerTurn: 2,
                addsSynergy: ['parries'],
                phrase: 'On Parry',
                leadIn: 'Whenever you Parry an enemy attack,',
              },
            },
          },
        ],
        provenance: {
          fighter: 'Orange Tabby',
          ascension: 0,
          actCleared: 1,
          wonClimb: true,
          seed: 4242,
          savedAt: 1734400000000,
        },
      },
    ],
    activeBlueprintId: null,
  };
}

test.describe('Weapon Swaps — Summit Swap Forge, Trophy Blueprints & Adventure Swap Lenses', () => {
  test('Summit Swap Forge (/dev/summit?room=swap_forge): Pick-1-of-3, Before→After diff, Reroll, Claim & layout checks at 375x667 and 320x568', async ({ page }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.addInitScript(() => {
      try {
        window.localStorage.setItem(
          'trioevo-storage\\spotlight_guides_v1',
          JSON.stringify({ version: 1, seenIds: [], disabledAll: true })
        );
      } catch {
        // Ignore restricted storage contexts
      }
    });

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/summit?room=swap_forge&seed=4242');

    const forge = page.getByTestId('spire-swap-forge');
    await expect(forge).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('spire-swap-offer-0')).toBeVisible();
    await expect(page.getByTestId('spire-swap-offer-1')).toBeVisible();
    await expect(page.getByTestId('spire-swap-offer-2')).toBeVisible();

    // Verify Before -> After diff content renders on offer 0
    const diff0 = page.getByTestId('spire-swap-diff-0');
    await expect(diff0).toBeVisible();
    await expect(diff0).toContainText('→');

    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'Summit Swap Forge (375x667)');
    await maybeShot(page, 'swap-forge');

    // Narrow viewport sanity check (320x568)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Summit Swap Forge (320x568)');

    // Restore 375x667, test Reroll (free first reroll -> 35 coin second reroll), then Claim offer 0 -> Celebration
    await page.setViewportSize({ width: 375, height: 667 });
    const rerollBtn = page.getByTestId('spire-swap-reroll');
    await expect(rerollBtn).toBeVisible();
    await rerollBtn.click();
    await page.waitForTimeout(250);
    await expect(page.getByTestId('spire-swap-offer-0')).toBeVisible();

    await page.getByTestId('spire-swap-pick-0').click();
    await expect(page.getByTestId('spire-swap-celebration')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Summit Swap Forge Claimed Celebration (375x667)');

    expect(pageErrors).toEqual([]);
  });

  test('Summit Victory Trophy Blueprint Vault (/dev/summit?room=victory_blueprint): Save Blueprint, Confirmation Seal & layout check', async ({ page }) => {
    test.setTimeout(60_000);
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.addInitScript(() => {
      try {
        window.localStorage.setItem(
          'trioevo-storage\\spotlight_guides_v1',
          JSON.stringify({ version: 1, seenIds: [], disabledAll: true })
        );
      } catch {
        // Ignore restricted storage contexts
      }
    });

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/summit?room=victory_blueprint&seed=4242');

    const vault = page.getByTestId('spire-blueprint-vault');
    await expect(vault).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('spire-blueprint-option-blast-powder')).toBeVisible();
    const bpDiff = page.getByTestId('spire-blueprint-diff-blast-powder');
    await expect(bpDiff).toContainText('BEFORE');
    await expect(bpDiff).toContainText('AFTER');

    await vault.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
    await page.waitForTimeout(350);
    await assertAllTextVisible(page, 'Summit Victory Blueprint Vault (375x667)');
    await maybeShot(page, 'victory-blueprint');

    // Save Blast Powder Blueprint -> Sealed confirmation
    await page.getByTestId('spire-blueprint-save-blast-powder').click();
    await expect(page.getByTestId('spire-blueprint-saved-seal')).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Summit Victory Blueprint Saved Seal (375x667)');

    expect(pageErrors).toEqual([]);
  });

  test('Adventure Camp Armory & LevelPreview: Swap Lens Tray equip/move/unequip, Summit Blueprint toggle & WeaponExplainer diff', async ({ page }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    const seededSave = buildSeededWorld3AdventureSave();
    await page.addInitScript((saveJson: string) => {
      try {
        window.localStorage.setItem('trioevo-storage\\adventure_v2_save', saveJson);
        window.localStorage.setItem(
          'trioevo-storage\\spotlight_guides_v1',
          JSON.stringify({ version: 1, seenIds: [], disabledAll: true })
        );
      } catch {
        // Ignore restricted storage contexts
      }
    }, JSON.stringify(seededSave));

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/adventure?intro=false');

    // Open Camp -> Armory tab
    const campBtn = page.getByTestId('map-dock-camp');
    await expect(campBtn).toBeVisible({ timeout: 25_000 });
    await campBtn.click();

    const armoryTab = page.getByTestId('camp-tab-armory');
    await expect(armoryTab).toBeVisible({ timeout: 10_000 });
    await armoryTab.click();

    // Verify Swap Lens Tray & 0/1 slot counter
    const tray = page.getByTestId('armory-swap-lens-tray');
    await expect(tray).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('armory-lens-slot-counter')).toContainText('0/1');

    // 1. Select Cadence Lens -> verify scope count, capitalized Piñata BEFORE pill, fixed-cadence Rally Horn, and dimmed Field Stone inline compatibility hint!
    await page.getByTestId('lens-card:cadence-3rd').click();
    await expect(page.getByTestId('lens-preview:cadence-3rd')).toBeVisible();
    await expect(page.getByTestId('lens-fit-summary')).toContainText('Fits 4 of 5 belt weapons');
    await expect(page.getByTestId('lens-target-cadence-3rd-pinata')).toContainText('Each match has a 25% chance');
    await expect(page.getByTestId('lens-target-cadence-3rd-rally-horn')).toContainText('On every 4th match, fire a Rally blast.');

    // Tap dimmed passive weapon (slot 3 = Field Stone) -> warm inline compatibility callout appears!
    await page.getByTestId('camp-slot-3').click();
    const ineligNote = page.getByTestId('lens-ineligible-note');
    await expect(ineligNote).toBeVisible();
    await expect(ineligNote).toContainText('Field Stone is a passive bonus with no match trigger to swap');
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Adventure Armory Swap Lens Tray Compatibility Hint (375x667)');
    await maybeShot(page, 'adventure-lenses-compat-hint');

    // Narrow 320x568 check with compatibility hint + Piñata diff open
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Adventure Armory Swap Lens Tray Compatibility Hint (320x568)');
    await page.setViewportSize({ width: 375, height: 667 });
    await page.waitForTimeout(200);

    // Scroll Piñata card cleanly into view and capture dedicated Piñata BEFORE pill shot
    const pinataTarget = page.getByTestId('lens-target-cadence-3rd-pinata');
    await pinataTarget.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
    await page.waitForTimeout(250);
    await maybeShot(page, 'adventure-lenses-pinata-diff');

    // Equip Cadence Lens onto Blast Powder
    const applyBlast = page.getByTestId('lens-tray-apply-cadence-3rd-blast-powder');
    await applyBlast.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
    await applyBlast.click();
    await expect(page.getByTestId('armory-lens-slot-counter')).toContainText('1/1');

    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Adventure Armory Swap Lens Tray Socketed (375x667)');
    await maybeShot(page, 'adventure-lenses');

    // 2. Dismiss WeaponExplainer sheet, then move Cadence Lens to Prismatic Ray (singleton move)
    const dismissBackdrop = page.getByTestId('camp-armory-backdrop');
    if (await dismissBackdrop.isVisible({ timeout: 1500 }).catch(() => false)) {
      await dismissBackdrop.click({ position: { x: 20, y: 120 } });
      await expect(dismissBackdrop).toBeHidden({ timeout: 5000 });
    }
    if (!(await page.getByTestId('lens-preview:cadence-3rd').isVisible().catch(() => false))) {
      await page.getByTestId('lens-card:cadence-3rd').click();
    }
    await expect(page.getByTestId('lens-preview:cadence-3rd')).toBeVisible();
    await page.getByTestId('lens-tray-apply-cadence-3rd-prismatic-ray').click();
    await expect(page.getByTestId('armory-lens-slot-counter')).toContainText('1/1');

    // 3. Dismiss WeaponExplainer sheet if opened, then unequip Cadence Lens
    if (await dismissBackdrop.isVisible({ timeout: 1500 }).catch(() => false)) {
      await dismissBackdrop.click({ position: { x: 20, y: 120 } });
      await expect(dismissBackdrop).toBeHidden({ timeout: 5000 });
    }
    if (!(await page.getByTestId('lens-preview:cadence-3rd').isVisible().catch(() => false))) {
      await page.getByTestId('lens-card:cadence-3rd').click();
    }
    await page.getByTestId('lens-tray-unequip-cadence-3rd').click();
    await expect(page.getByTestId('armory-lens-slot-counter')).toContainText('0/1');

    // 4. Inspect Blast Powder in WeaponExplainer, toggle Summit Blueprint ON -> verify inline Before→After diff, then OFF
    await page.getByTestId('camp-armory-blast-powder').click();
    const bpToggle = page.getByTestId('weapon-blueprint-toggle-blast-powder');
    await expect(bpToggle).toBeVisible({ timeout: 5000 });
    await bpToggle.click();

    const diff = page.getByTestId('weapon-swap-diff');
    await expect(diff).toBeVisible({ timeout: 5000 });
    await expect(diff).toContainText('→');
    await page.waitForTimeout(250);
    await assertAllTextVisible(page, 'Adventure WeaponExplainer Active Blueprint Diff (375x667)');
    await maybeShot(page, 'adventure-blueprint-diff');

    // Toggle Blueprint OFF
    await bpToggle.click();
    await expect(diff).toHaveCount(0);

    // 5. Return to Map & verify LevelPreview 3-2 Swap Lens Tray renders cleanly
    if (await dismissBackdrop.isVisible({ timeout: 1500 }).catch(() => false)) {
      await dismissBackdrop.click({ position: { x: 20, y: 120 } });
      await expect(dismissBackdrop).toBeHidden({ timeout: 5000 });
    }
    const backToCamp = page.getByLabel('Back to camp', { exact: true });
    if (await backToCamp.isVisible({ timeout: 2000 }).catch(() => false)) {
      await backToCamp.click();
    }
    const backToMap = page.getByLabel('Back to map', { exact: true });
    if (await backToMap.isVisible({ timeout: 3000 }).catch(() => false)) {
      await backToMap.click();
    }
    const node32 = page.getByTestId('map-node-3-2');
    await expect(node32).toBeVisible({ timeout: 10_000 });
    await node32.click({ force: true });

    // Switch to Loadout tab if LevelPreview uses tabs, or inspect tray directly
    const loadoutTab = page.getByTestId('preview-tab-loadout');
    if (await loadoutTab.isVisible({ timeout: 3000 }).catch(() => false)) {
      await loadoutTab.click();
    }
    await expect(page.getByTestId('preview-swap-lens-tray')).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(300);
    await assertAllTextVisible(page, 'Adventure LevelPreview 3-2 Swap Lens Tray (375x667)');

    expect(pageErrors).toEqual([]);
  });
});
