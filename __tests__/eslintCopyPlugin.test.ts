import * as path from 'node:path';
import { Linter, RuleTester } from 'eslint';
import * as tsParser from '@typescript-eslint/parser';

const copyPlugin = require('../scripts/eslint-plugin-trioevo-copy');

const ruleTester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    ecmaVersion: 'latest',
    sourceType: 'module',
    parserOptions: {
      ecmaFeatures: { jsx: true },
    },
  },
});

describe('eslint-plugin-trioevo-copy', () => {
  ruleTester.run('no-set-term', copyPlugin.rules['no-set-term'], {
    valid: [
      {
        // Normal player-facing "Match" / "Matches" copy
        filename: 'src/lab/LabMissSheet.tsx',
        code: `
          export function MissSheet({ why }: { why: string }) {
            return (
              <View accessibilityLabel={\`Not a Match. \${why}\`} testID="lab-set-lesson">
                <Text>Not a Match!</Text>
                <Text>Find a Match to hurt the foe!</Text>
              </View>
            );
          }
        `,
      },
      {
        // JS/TS identifiers (useState, setTimeout, Set<T>, map.set, isSet)
        filename: 'src/lab/LabMode.tsx',
        code: `
          import { checkSet } from './setCheck';
          export function Demo() {
            const [count, setCount] = useState(0);
            const seen = new Set<string>(['a', 'b']);
            const cache = new Map<string, number>();
            cache.set('k', count);
            const isSet = checkSet([], []);
            setTimeout(() => setCount(c => c + 1), 100);
            return seen.size + (isSet.length ? 1 : 0);
          }
        `,
      },
      {
        // Words containing "set" as a substring (inset, offset, reset, preset, subset, asset, setup, settings, sunset)
        filename: 'src/components/SettingsSheet.tsx',
        code: `
          export function Panel() {
            return (
              <View>
                <Text>Reset your preset offset asset setup inset subset settings at sunset</Text>
              </View>
            );
          }
        `,
      },
      {
        // Non-UI discriminants, comparisons, switch cases, TS literal types, and lowercase enum Sets
        filename: 'src/lab/prices.ts',
        code: `
          export type Price = { kind: 'set' | 'match'; id: 'set:cards' };
          export const KINDS = new Set(['weapon', 'passive', 'set', 'bonus']);
          export const TABLE = { a: { kind: 'set', id: 'set:slot_bonus' } };
          export function check(kind: string, name: string) {
            if (kind === 'set' || name === 'Matched Sets') return true;
            switch (kind) {
              case 'set': return true;
              default: return false;
            }
          }
        `,
      },
      {
        // Non-UI JSX props, StyleSheet.create, console, Error, RegExp, storage keys, analytics keys
        filename: 'src/components/Hud.tsx',
        code: `
          const st = StyleSheet.create({ row: { flexDirection: 'row' } });
          export function Hud() {
            console.warn('found a Set in debug mode');
            const re = new RegExp('set');
            storage.getString('last-set-ts');
            posthog.capture('set_found');
            if (!re) throw new Error('Expected at least 1 valid Set');
            return <View testID="lab-foe-sets" data-testid="set-box" style={st.row} />;
          }
        `,
      },
      {
        // PostHog $set operator, HogQL dotted properties.sets, asset URLs, inline __html script
        filename: 'app/+html.tsx',
        code: `
          export function Shell() {
            const hogql = \`toIntOrZero(properties.sets) >= 3\`;
            const img = '/about/01-spot-a-set.webp';
            return (
              <>
                <script dangerouslySetInnerHTML={{ __html: 'var s = new Set(); s.add(1);' }} />
                <Text sub="Server-derived \`$set\` stage">{hogql.length + img.length}</Text>
              </>
            );
          }
        `,
      },
      {
        // Explicit escape hatch with standard eslint-disable comment
        filename: 'src/lab/legacy.ts',
        code: `
          // eslint-disable-next-line rule-to-test/no-set-term -- legacy migration key
          export const LEGACY_LABEL = 'Matched Sets';
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/lab/LabMissSheet.tsx',
        code: `export const A = () => <Text>Not a Set!</Text>;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/LabBigNumber.tsx',
        code: `export const B = () => <Text>BEST SET!</Text>;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'SET' } }],
      },
      {
        filename: 'src/lab/LabBigNumber.tsx',
        code: `export const C = ({ best }: { best: boolean }) => <View accessibilityLabel={\`total\${best ? '. Your best Set' : ''}\`} />;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/LabSetQuiz.tsx',
        code: `export const D = () => <StitchedButton label="It’s a Set!" />;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/LabLearnLine.tsx',
        code: `export const E = ({ why }: { why: string }) => <Text>{\`Not a Set. \${why}\`}</Text>;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/coop/components/CoopCageOverlay.tsx',
        code: `export const CHEERS = ['Go!', 'Nice Set!'] as const;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/itemHow.ts',
        code: `export const HOW = { 'blast-powder': 'When you make a Set, cards blow up.' };`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/itemBullets.ts',
        code: `export const B = { when: 'Every 3rd Set', good: ['+34 damage every Set'] };`,
        errors: [
          { messageId: 'noSetTerm', data: { word: 'Set' } },
          { messageId: 'noSetTerm', data: { word: 'Set' } },
        ],
      },
      {
        filename: 'src/components/Card.tsx',
        code: `export const badge = (n: number) => n === 1 ? 'SET' : 'SETS';`,
        errors: [
          { messageId: 'noSetTerm', data: { word: 'SET' } },
          { messageId: 'noSetTerm', data: { word: 'SETS' } },
        ],
      },
      {
        filename: 'src/lab/catalog.ts',
        code: `export const H = { title: 'Third-Set Salvo', badge: 'Every 3rd Set' };`,
        errors: [
          { messageId: 'noSetTerm', data: { word: 'Set' } },
          { messageId: 'noSetTerm', data: { word: 'Set' } },
        ],
      },
      {
        filename: 'src/lab/autoBuyNotes.ts',
        code: `export const fn = () => 'All set! Ready for Floor 2!';`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'set' } }],
      },
      {
        filename: 'app/+html.tsx',
        code: `export const Meta = () => <meta name="description" content="Spot 3-card trios, set off huge chain reactions." />;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'set' } }],
      },
      {
        filename: 'src/social/components/UsernameModal.tsx',
        code: `export const title = (custom: boolean) => custom ? 'Edit Username' : 'Set Your Username';`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        filename: 'src/lab/foeSays.ts',
        code: `export const s = (n: number) => \`Find a Set in \${n} seconds!\`;`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
      {
        // Even inside new Set([...]), human sentences are NOT exempt
        filename: 'src/lab/tips.ts',
        code: `export const TIPS = new Set(['Find a Set!']);`,
        errors: [{ messageId: 'noSetTerm', data: { word: 'Set' } }],
      },
    ],
  });

  it('wires trioevo-copy/no-set-term into eslint.config.js for src/ and app/ with eslint-disable escape hatch', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const flatConfig = require('../eslint.config.js');
    const linter = new Linter({ configType: 'flat', cwd: repoRoot });

    const badSrc = linter.verify(`export const msg = 'Not a Set!';`, flatConfig, {
      filename: path.join(repoRoot, 'src/lab/Probe.tsx'),
    });
    expect(badSrc.some(m => m.ruleId === 'trioevo-copy/no-set-term')).toBe(true);

    const badApp = linter.verify(`export const meta = <meta content="Spot trios, set off chains." />;`, flatConfig, {
      filename: path.join(repoRoot, 'app/probe.tsx'),
    });
    expect(badApp.some(m => m.ruleId === 'trioevo-copy/no-set-term')).toBe(true);

    const allowed = linter.verify(
      `// eslint-disable-next-line trioevo-copy/no-set-term -- intentional legacy key\nexport const msg = 'Matched Sets';\n`,
      flatConfig,
      { filename: path.join(repoRoot, 'src/lab/Probe.tsx') }
    );
    expect(allowed.filter(m => m.ruleId === 'trioevo-copy/no-set-term')).toHaveLength(0);
  });
});
