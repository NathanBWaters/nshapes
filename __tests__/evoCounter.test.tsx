import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import {
  buildEvoGrowthPreview,
  evalEvoFormula,
  EVO_TOKEN,
  formatEvoLiveValue,
  stripEvoTokensForA11y,
} from '@/adventure/data/evoScaling';
import { EVO_COUNTER_PASS } from '@/adventure/data/evoCounterPass';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { SYNERGY_ATTR_IDS, SYNERGY_FILTER_GROUPS } from '@/adventure/data/synergy';
import { auditSynergyGraph } from '@/adventure/data/synergyAudit';
import { runReducer } from '@/adventure/engine/run';
import { igniteWeaponEvolution, ascendWeaponEvolution } from '@/adventure/engine/evolutions';
import { begin, finish } from '@/adventure/engine/fight';
import { applyEffect } from '@/adventure/rules/engine';
import { startFight, testLevel } from './testUtils/adventureFight';
import { EvoHudPill } from '@/components/EvoBadge';
import { EvoCounterExplainerProvider, useEvoCounterExplainer } from '@/adventure/components/EvoCounterExplainer';
import { EvoRichText } from '@/adventure/components/EvoRichText';
import type { RunState } from '@/adventure/types';

const NOOP_HOOKS = { autoSet: () => false, burnPending: () => 0 };

const startEvoFight = (opts: {
  weapons: string[];
  equippedEvolutions: Record<string, string>;
  hp?: number;
  isCoop?: boolean;
}): RunState => {
  const evoIds = Object.values(opts.equippedEvolutions);
  const base = startFight({
    save: {
      selectedFighter: 'Axolotl',
      armory: opts.weapons,
      charms: opts.weapons,
      unlockedWeaponEvolutions: evoIds,
      equippedEvolutions: opts.equippedEvolutions,
    },
    level: testLevel({
      foes: [{ name: 'Evo Dummy', hp: opts.hp ?? 1_000_000 }],
      rules: { attributes: ['color', 'shape', 'number'], boardSize: 12, timer: 180, hearts: 5 },
    }),
    features: ['hearts', 'gear', 'coins', 'hints', 'rainbow', 'purity', 'evolutions'],
  });
  return opts.isCoop ? { ...base, isCoop: true } : base;
};

describe('Shared Evolution Counter (`EVO`) System', () => {
  describe('4-tier formula engine & formatting', () => {
    it('evaluates additive, linear, squared, cubed, and exponential tiers cleanly with zero-safety on multipliers', () => {
      expect(evalEvoFormula({ kind: 'add', base: 6 }, 0, 'damage')).toBe(6);
      expect(evalEvoFormula({ kind: 'add', base: 6 }, 5, 'damage')).toBe(11);
      expect(evalEvoFormula({ kind: 'mul', coeff: 4 }, 0, 'damage')).toBe(0);
      expect(evalEvoFormula({ kind: 'mul', coeff: 4 }, 5, 'damage')).toBe(20);
      expect(evalEvoFormula({ kind: 'pow2' }, 5, 'damage')).toBe(25);
      expect(evalEvoFormula({ kind: 'pow3' }, 5, 'damage')).toBe(125);
      expect(evalEvoFormula({ kind: 'exp', base: 2 }, 5, 'mult')).toBe(32);
      expect(evalEvoFormula({ kind: 'exp', base: 2 }, 10, 'mult')).toBe(1024);
      expect(evalEvoFormula({ kind: 'exp', base: 3 }, 5, 'mult')).toBe(243);
      expect(evalEvoFormula({ kind: 'exp', base: 3 }, 10, 'mult')).toBe(59049);

      // Multipliers never collapse to 0 when evoCounter is 0
      expect(evalEvoFormula({ kind: 'mul', coeff: 1 }, 0, 'mult')).toBe(1);
      expect(evalEvoFormula({ kind: 'pow2' }, 0, 'mult')).toBe(1);
      expect(evalEvoFormula({ kind: 'pow3' }, 0, 'mult')).toBe(1);
      expect(evalEvoFormula({ kind: 'exp', base: 2 }, 0, 'mult')).toBe(1);

      // Large uncapped exponents stay finite and never produce NaN/Infinity
      const huge = evalEvoFormula({ kind: 'exp', base: 3 }, 40, 'mult');
      expect(Number.isFinite(huge)).toBe(true);
      expect(huge).toBeGreaterThan(1_000_000);
    });

    it('formats live values and buddy growth preview without ^ symbols', () => {
      expect(formatEvoLiveValue({ formula: { kind: 'exp', base: 2 }, target: 'mult' }, 5)).toBe('×32');
      expect(formatEvoLiveValue({ formula: { kind: 'pow2' }, target: 'damage' }, 5)).toBe('+25');
      expect(stripEvoTokensForA11y(`Deals +6 plus ${EVO_TOKEN}`)).toBe('Deals +6 plus EVO');

      const preview = buildEvoGrowthPreview(4);
      expect(preview).toHaveLength(5);
      expect(preview[4].at5).toBe('×32');
      expect(preview[4].atLive).toBe('×16');
      for (const row of preview) {
        expect(row.formulaText).not.toContain('^');
      }
    });
  });

  describe('Synergy Graph Node #30 (evolutions) & 30/50/20 evolution craft', () => {
    it('adds Node #30 (evolutions) without adding a 25th Armory filter chip and maintains clean 30/50/20 split with zero ^ symbols', () => {
      expect(SYNERGY_ATTR_IDS).toContain('evolutions');
      expect(SYNERGY_ATTR_IDS).toHaveLength(30);
      expect(SYNERGY_FILTER_GROUPS).toHaveLength(24);

      const audit = auditSynergyGraph();
      expect(audit.passingNodes).toBe(30);
      expect(audit.scorecards.evolutions.pass).toBe(true);
      expect(audit.scorecards.evolutions.enablers).toBeGreaterThanOrEqual(4);
      expect(audit.scorecards.evolutions.payoffs).toBeGreaterThanOrEqual(4);
      expect(audit.scorecards.evolutions.anti).toBeGreaterThanOrEqual(2);
      expect(audit.honestyIssues).toEqual([]);

      let replace = 0;
      let augment = 0;
      let untouched = 0;
      for (const evo of WEAPON_EVOLUTIONS) {
        expect(evo.tagline).not.toMatch(/[\^²³]/);
        const ov = EVO_COUNTER_PASS[evo.id];
        if (!ov) untouched++;
        else if (ov.mode === 'replace_ascend') replace++;
        else augment++;
      }
      expect(replace).toBeGreaterThanOrEqual(50);
      expect(augment).toBeGreaterThanOrEqual(80);
      expect(untouched).toBeGreaterThanOrEqual(30);
    });
  });

  describe('Combat engine lifecycle, Balatro scaling, Co-Op isolation & anti-Evo builds', () => {
    it('starts at 0, increments +1 on every ignition & Ascension (with evoGainBonus), and resets each battle', () => {
      const s0 = startEvoFight({
        weapons: ['blast-powder', 'catalyst-prism'],
        equippedEvolutions: {
          'blast-powder': 'blast-powder:supernova-core',
          'catalyst-prism': 'catalyst-prism:prism-cannon',
        },
      });
      expect(s0.evoCounter).toBe(0);

      // Ignite Blast Powder -> +1 EVO
      const d1 = begin(s0, NOOP_HOOKS);
      igniteWeaponEvolution(d1, 0);
      const s1 = finish(d1, s0);
      expect(s1.evoCounter).toBe(1);
      expect(s1.evolutionsTriggered).toBe(1);
      expect(s1.events.some(e => e.type === 'evo_counter' && e.amount === 1)).toBe(true);

      // Ignite Catalyst Prism (Prism Cannon grants evoGainBonus: 1 -> +2 EVO!)
      const d2 = begin(s1, NOOP_HOOKS);
      igniteWeaponEvolution(d2, 1);
      const s2 = finish(d2, s1);
      expect(s2.evoCounter).toBe(3);

      // Ascend Blast Powder while Prism Cannon is active -> +2 EVO (3 -> 5)
      const d3 = begin(s2, NOOP_HOOKS);
      ascendWeaponEvolution(d3, 0);
      const s3 = finish(d3, s2);
      expect(s3.evoCounter).toBe(5);
      expect(s3.evolutionsTriggered).toBe(3);

      // Fresh battle resets evoCounter to 0
      const fresh = startEvoFight({
        weapons: ['blast-powder'],
        equippedEvolutions: { 'blast-powder': 'blast-powder:supernova-core' },
      });
      expect(fresh.evoCounter).toBe(0);
    });

    it('keeps evoCounter strictly per-player in Co-Op even when COOP_SYNC_SYNERGY merges partner synergy', () => {
      const coopRun = startEvoFight({
        weapons: ['blast-powder'],
        equippedEvolutions: { 'blast-powder': 'blast-powder:supernova-core' },
        isCoop: true,
      });
      expect(coopRun.evoCounter).toBe(0);

      const synced = runReducer(coopRun, {
        type: 'COOP_SYNC_SYNERGY',
        counters: { evolutions: 9, destruction: 12 },
      });
      expect(synced.synergy.evolutions).toBe(9);
      // Personal EVO Counter stays untouched by teammate sync!
      expect(synced.evoCounter).toBe(0);
    });

    it('scales conditional Tier-4 2^E Supernova Core explosively on 1-2-3 Matches (not on ignition)', () => {
      const s0 = startEvoFight({
        weapons: ['blast-powder'],
        equippedEvolutions: { 'blast-powder': 'blast-powder:supernova-core' },
        hp: 500_000,
      });

      const d = begin(s0, NOOP_HOOKS);
      igniteWeaponEvolution(d, 0);
      // Push evoCounter to 6 so 2^6 = ×64 on 1-2-3 Matches
      d.evoCounter = 6;
      // Place a guaranteed 1-2-3 Ascending Match in slots 0, 1, 2
      d.board[0] = { ...d.board[0], id: 'c0', color: 'red', shape: 'oval', number: 1, shading: 'solid' };
      d.board[1] = { ...d.board[1], id: 'c1', color: 'red', shape: 'oval', number: 2, shading: 'solid' };
      d.board[2] = { ...d.board[2], id: 'c2', color: 'red', shape: 'oval', number: 3, shading: 'solid' };
      const ready = finish(d, s0);
      const hpBefore = ready.foeHp;

      const after = runReducer(ready, { type: 'MATCH', cards: [ready.board[0], ready.board[1], ready.board[2]] });
      const dealt = hpBefore - after.foeHp;
      // Base 6 × 64 (2^6) = 384+ damage on a single plain 1-2-3 match!
      expect(dealt).toBeGreaterThanOrEqual(384);
    });

    it('supports Anti-Evo cash-in (spendEvoCounter) and suppression (suppressOtherEvos)', () => {
      // 1. Suppress other evolutions via Outlier Surge
      const supRun = startEvoFight({
        weapons: ['odd-one-out', 'blast-powder'],
        equippedEvolutions: {
          'odd-one-out': 'odd-one-out:outlier-surge',
          'blast-powder': 'blast-powder:cluster-charge',
        },
      });
      const dSup = begin(supRun, NOOP_HOOKS);
      igniteWeaponEvolution(dSup, 0); // Outlier Surge active (`suppressOtherEvos: true`)
      const activeSup = finish(dSup, supRun);
      expect(activeSup.evoCounter).toBe(1);
      // Other weapon should remain suppressed at progress 0 even if matches happen
      expect(activeSup.weaponEvolutions[1].phase).toBe('charging');

      // 2. Spend EVO Counter cash-in preserves monotonic evolutionsTriggered while resetting evoCounter
      const cashRun = startEvoFight({
        weapons: ['fortunes-favor'],
        equippedEvolutions: { 'fortunes-favor': 'fortunes-favor:golden-touch' },
      });
      const dCash = begin(cashRun, NOOP_HOOKS);
      igniteWeaponEvolution(dCash, 0);
      dCash.evoCounter = 5;
      const beforeTriggered = dCash.evolutionsTriggered;
      const beforeCoins = dCash.coins;
      applyEffect(
        dCash,
        { do: 'spendEvoCounter', amount: 'all', minRequired: 3, perSpent: { coinsEach: 15 } },
        'Golden Touch',
        'fortunes-favor'
      );
      const afterCash = finish(dCash, cashRun);
      expect(afterCash.evoCounter).toBe(0);
      expect(afterCash.evolutionsTriggered).toBe(beforeTriggered);
      expect(afterCash.coins).toBeGreaterThanOrEqual(beforeCoins + 75);
      expect(afterCash.fightMetrics.evoCounterSpent).toBe(5);
    });
  });

  describe('UI: tappable inline {evo} pills, HUD pill & Fighter Buddy explainer', () => {
    it('renders tappable inline EVO pills with live value and opens Fighter Buddy explainer while pausing fight', () => {
      const onPause = jest.fn();
      const onResume = jest.fn();
      const supernova = getWeaponEvolution('blast-powder:supernova-core')!;

      const Harness: React.FC = () => {
        const { registerFightContext } = useEvoCounterExplainer();
        React.useEffect(() => {
          registerFightContext({ fighter: 'Axolotl', evoCounter: 5, onPause, onResume });
          return () => registerFightContext(null);
        }, [registerFightContext]);
        return (
          <>
            <EvoHudPill count={5} testID="test-hud-evo" />
            <EvoRichText
              text={supernova.tagline}
              evoCounter={5}
              evoScaling={supernova.evoScaling}
              testID="test-rich-text"
            />
          </>
        );
      };

      const { getByTestId, getByText, queryByTestId } = render(
        <EvoCounterExplainerProvider>
          <Harness />
        </EvoCounterExplainerProvider>
      );

      expect(getByTestId('test-hud-evo')).toBeTruthy();
      expect(getByText(/Now ×32/)).toBeTruthy();
      expect(queryByTestId('evo-explainer-modal')).toBeNull();

      // Tap inline EVO pill -> pauses fight & opens buddy explainer modal
      fireEvent.press(getByTestId('test-rich-text-evo-pill'));
      expect(onPause).toHaveBeenCalledTimes(1);
      expect(getByTestId('evo-explainer-modal')).toBeTruthy();
      expect(getByTestId('evo-explainer-live-count')).toBeTruthy();

      // Dismiss -> resumes fight
      fireEvent.press(getByTestId('evo-explainer-close'));
      expect(onResume).toHaveBeenCalledTimes(1);
      expect(queryByTestId('evo-explainer-modal')).toBeNull();
    });
  });
});
