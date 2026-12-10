import { RuleTester } from 'eslint';
import * as tsParser from '@typescript-eslint/parser';

const plugin = require('../scripts/eslint-plugin-nshapes-perf');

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

describe('eslint-plugin-nshapes-perf', () => {
  ruleTester.run('require-guarded-frame-callback', plugin.rules['require-guarded-frame-callback'], {
    valid: [
      {
        filename: 'src/components/creatures/Creature.tsx',
        code: `
          import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
          export function Creature({ animate }: { animate: boolean }) {
            useGuardedFrameCallback((fi) => { 'worklet'; return fi; }, animate, 'Creature');
            return null;
          }
        `,
      },
      {
        // The gateway itself is allowed to import and call raw useFrameCallback
        filename: 'src/hooks/useGuardedFrameCallback.ts',
        code: `
          import { useFrameCallback } from 'react-native-reanimated';
          export function useGuardedFrameCallback(cb: any, active: boolean) {
            return useFrameCallback(cb, active);
          }
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/BadImport.tsx',
        code: `import { useFrameCallback } from 'react-native-reanimated';`,
        errors: [{ messageId: 'noRawImport' }],
      },
      {
        filename: 'src/components/BadCall.tsx',
        code: `useFrameCallback(() => {});`,
        errors: [{ messageId: 'noRawCall' }],
      },
      {
        filename: 'src/components/MissingWorklet.tsx',
        code: `useGuardedFrameCallback((fi) => { fi.timestamp; }, active, 'Test');`,
        errors: [{ messageId: 'missingWorklet' }],
      },
      {
        filename: 'src/components/AlwaysTrue.tsx',
        code: `useGuardedFrameCallback((fi) => { 'worklet'; fi.timestamp; }, true, 'Test');`,
        errors: [{ messageId: 'noAlwaysTrue' }],
      },
      {
        filename: 'src/components/MissingLabel.tsx',
        code: `useGuardedFrameCallback((fi) => { 'worklet'; fi.timestamp; }, active, '');`,
        errors: [{ messageId: 'missingLabel' }],
      },
    ],
  });

  ruleTester.run('no-frame-loop-allocations', plugin.rules['no-frame-loop-allocations'], {
    valid: [
      {
        filename: 'src/components/GoodMotion.tsx',
        code: `
          const step = (cur: any) => { 'worklet'; cur.x += 1; };
          useGuardedFrameCallback((fi) => {
            'worklet';
            sim.modify(step);
          }, active, 'GoodMotion');
          const style = useAnimatedStyle(() => ({
            opacity: 1,
            transform: [{ translateX: val.value }],
          }));
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/SpreadMotion.tsx',
        code: `
          useGuardedFrameCallback((fi) => {
            'worklet';
            sim.value = { ...sim.value, x: 1 };
          }, active, 'SpreadMotion');
        `,
        errors: [{ messageId: 'noSpread' }],
      },
      {
        filename: 'src/components/NewInStyle.tsx',
        code: `
          const style = useAnimatedStyle(() => {
            const map = new Map();
            return { opacity: map.size };
          });
        `,
        errors: [{ messageId: 'noNew' }],
      },
      {
        filename: 'src/components/MapInDerived.tsx',
        code: `
          const derived = useDerivedValue(() => {
            return [1, 2].map((x) => x * 2);
          });
        `,
        errors: [{ messageId: 'noAllocCall' }],
      },
    ],
  });

  ruleTester.run('require-safe-infinite-animation', plugin.rules['require-safe-infinite-animation'], {
    valid: [
      {
        filename: 'src/components/SafeBob.tsx',
        code: `
          export function SafeBob() {
            const appActive = useAppActive();
            useEffect(() => {
              if (!appActive) { cancelAnimation(y); return; }
              y.value = withRepeat(withTiming(4), -1, true);
              return () => cancelAnimation(y);
            }, [appActive, y]);
            const s = useAnimatedStyle(() => ({ opacity: y.value, transform: [{ translateY: y.value }] }));
            return s;
          }
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/NoCleanup.tsx',
        code: `
          export function NoCleanup() {
            const appActive = useAppActive();
            useEffect(() => {
              if (appActive) y.value = withRepeat(withTiming(4), -1);
            }, [appActive, y]);
            return null;
          }
        `,
        errors: [{ messageId: 'missingCleanupAndGate' }],
      },
      {
        filename: 'src/components/NoGate.tsx',
        code: `
          export function NoGate() {
            useEffect(() => {
              y.value = withRepeat(withTiming(4), -1);
              return () => cancelAnimation(y);
            }, [y]);
            return null;
          }
        `,
        errors: [{ messageId: 'missingCleanupAndGate' }],
      },
      {
        filename: 'src/components/BadBgPulse.tsx',
        code: `
          export function BadBgPulse() {
            const appActive = useAppActive();
            useEffect(() => {
              if (!appActive) return;
              y.value = withRepeat(withTiming(1), -1);
              return () => cancelAnimation(y);
            }, [appActive, y]);
            const s = useAnimatedStyle(() => ({
              backgroundColor: interpolateColor(y.value, [0, 1], ['#000', '#fff']),
            }));
            return s;
          }
        `,
        errors: [{ messageId: 'nonCompositedStyle' }, { messageId: 'noInterpolateColor' }],
      },
    ],
  });

  ruleTester.run(
    'single-lifecycle-and-audio-gateway',
    plugin.rules['single-lifecycle-and-audio-gateway'],
    {
      valid: [
        {
          filename: 'src/audio/chip.ts',
          code: `export const ctx = new AudioContext();`,
        },
        {
          filename: 'src/utils/appLifecycle.ts',
          code: `
            AppState.addEventListener('change', () => {});
            document.addEventListener('visibilitychange', () => {});
            window.addEventListener('pagehide', () => {});
          `,
        },
        {
          filename: 'src/audio/index.ts',
          code: `export const off = new OfflineAudioContext(1, 100, 22050);`,
        },
        {
          filename: 'src/components/Counter.tsx',
          code: `
            const id = requestAnimationFrame(() => {});
            cancelAnimationFrame(id);
          `,
        },
      ],
      invalid: [
        {
          filename: 'src/components/RogueAudio.tsx',
          code: `export const ctx = new AudioContext();`,
          errors: [{ messageId: 'audioGateway' }],
        },
        {
          filename: 'src/components/RogueAppState.tsx',
          code: `AppState.addEventListener('change', () => {});`,
          errors: [{ messageId: 'lifecycleGateway' }],
        },
        {
          filename: 'src/components/RogueVisibility.tsx',
          code: `document.addEventListener('visibilitychange', () => {});`,
          errors: [{ messageId: 'lifecycleGateway' }],
        },
        {
          filename: 'src/components/LeakedRaf.tsx',
          code: `requestAnimationFrame(() => {});`,
          errors: [{ messageId: 'rafNeedsCancel' }],
        },
      ],
    }
  );

  ruleTester.run('no-row-text-overflow', plugin.rules['no-row-text-overflow'], {
    valid: [
      {
        filename: 'src/components/ShrinkableRowText.tsx',
        code: `
          const st = StyleSheet.create({
            row: { flexDirection: 'row', alignItems: 'center' },
            ok: { flexShrink: 1, fontSize: 12 },
            flexed: { flex: 1 },
          });
          export function Ok() {
            return (
              <View style={st.row}>
                <Text numberOfLines={1} style={st.ok}>Long text truncates cleanly</Text>
                <Text numberOfLines={1} style={st.flexed}>Also fine</Text>
              </View>
            );
          }
        `,
      },
      {
        filename: 'src/components/WrappedRowOrColumn.tsx',
        code: `
          const st = StyleSheet.create({
            wrapRow: { flexDirection: 'row', flexWrap: 'wrap' },
            bannerCol: { width: '100%' },
          });
          export function Ok({ show }: { show: boolean }) {
            return (
              <>
                <View style={st.wrapRow}>
                  <Text numberOfLines={1}>Wrapped row is exempt</Text>
                </View>
                <View style={st.bannerCol}>
                  <CompanionBubble text="Column container lets bubble stretch cleanly" />
                </View>
                <View style={{ flexDirection: 'row' }}>
                  {show && <CompanionBubble style={{ flex: 1 }} text="Flexed in row is safe" />}
                </View>
              </>
            );
          }
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/UnshrinkableRowText.tsx',
        code: `
          const st = StyleSheet.create({
            row: { flexDirection: 'row' },
            bad: { fontSize: 12 },
          });
          export function Bad() {
            return (
              <View style={st.row}>
                <Text numberOfLines={1} style={st.bad}>Clips right off the edge!</Text>
              </View>
            );
          }
        `,
        errors: [{ messageId: 'rowClampedTextNeedsShrink' }],
      },
      {
        filename: 'src/components/ZeroShrinkRowText.tsx',
        code: `
          export function Bad() {
            return (
              <View style={{ flexDirection: 'row' }}>
                <Text numberOfLines={1} style={{ flexShrink: 0 }}>Explicit zero shrink fails!</Text>
              </View>
            );
          }
        `,
        errors: [{ messageId: 'rowClampedTextNeedsShrink' }],
      },
      {
        filename: 'src/components/RowBannerClip.tsx',
        code: `
          const s = StyleSheet.create({
            guideBanner: { flexDirection: 'row', alignItems: 'center' },
          });
          export function BadMap() {
            return (
              <View style={s.guideBanner}>
                <CompanionBubble text="Meow! Expands to 680px in row!" />
              </View>
            );
          }
        `,
        errors: [{ messageId: 'rowBannerChildNeedsFlex' }],
      },
    ],
  });

  ruleTester.run(
    'no-backdrop-filter-on-animated-overlay',
    plugin.rules['no-backdrop-filter-on-animated-overlay'],
    {
      valid: [
        {
          filename: 'src/adventure/fx/KillCamOverlay.tsx',
          code: `
            import Animated from 'react-native-reanimated';
            const grade = { backgroundImage: 'radial-gradient(ellipse at center, rgba(16,12,8,0.04) 46%, rgba(10,7,6,0.36) 100%)' };
            export function Ok() { return <Animated.View style={grade} />; }
          `,
        },
        {
          filename: 'src/components/StaticCard.tsx',
          code: `
            const staticCard = { backdropFilter: 'blur(4px)' };
            export function Ok() { return <View style={staticCard} />; }
          `,
        },
      ],
      invalid: [
        {
          filename: 'src/adventure/fx/KillCamOverlay.tsx',
          code: `
            const grade = { backdropFilter: 'contrast(1.3)', WebkitBackdropFilter: 'contrast(1.3)' };
            export default grade;
          `,
          errors: [{ messageId: 'noBackdropFilter' }, { messageId: 'noBackdropFilter' }],
        },
        {
          filename: 'src/adventure/components/AnimatedModal.tsx',
          code: `
            import Animated from 'react-native-reanimated';
            const s = { WebkitBackdropFilter: 'blur(12px)' };
            export function Bad() { return <Animated.View style={s} />; }
          `,
          errors: [{ messageId: 'noBackdropFilter' }],
        },
      ],
    }
  );

  ruleTester.run('no-per-frame-canvas-alloc', plugin.rules['no-per-frame-canvas-alloc'], {
    valid: [
      {
        filename: 'src/adventure/fx/dopamineMax/DopamineCanvas.web.tsx',
        code: `
          function init(canvas: HTMLCanvasElement, ctxRef: any) {
            ctxRef.current = canvas.getContext('2d');
          }
          function renderFrame(ctx: CanvasRenderingContext2D) {
            ctx.clearRect(0, 0, 100, 100);
          }
          const id = requestAnimationFrame(() => {
            renderFrame(ctxRef.current);
          });
          cancelAnimationFrame(id);
        `,
      },
      {
        filename: 'src/three/axolotlFaceAtlas.ts',
        code: `
          export function buildFaceAtlas(ctx: CanvasRenderingContext2D) {
            return ctx.createRadialGradient(0, 0, 2, 0, 0, 10);
          }
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/adventure/fx/dopamineMax/DopamineCanvas.web.tsx',
        code: `
          const id = requestAnimationFrame(() => {
            const ctx = canvas.getContext('2d');
            ctx?.clearRect(0, 0, 10, 10);
          });
          cancelAnimationFrame(id);
        `,
        errors: [{ messageId: 'noPerFrameCanvasAlloc' }],
      },
      {
        filename: 'src/adventure/fx/dopamineMax/particleEngine.ts',
        code: `
          function drawParticle(ctx: CanvasRenderingContext2D) {
            const g = ctx.createLinearGradient(0, 0, 10, 10);
            ctx.fillStyle = g;
          }
        `,
        errors: [{ messageId: 'noPerFrameCanvasAlloc' }],
      },
      {
        filename: 'src/components/enemies/EnemySpriteRig.tsx',
        code: `
          const drawPacked = (canvas: HTMLCanvasElement) => {
            const ctx = canvas.getContext('2d');
            return ctx;
          };
        `,
        errors: [{ messageId: 'noPerFrameCanvasAlloc' }],
      },
      {
        filename: 'src/adventure/fx/dopamineMax/particleEngine.ts',
        code: `
          class Engine {
            render(ctx: CanvasRenderingContext2D) {
              return ctx.createRadialGradient(0, 0, 1, 0, 0, 8);
            }
          }
        `,
        errors: [{ messageId: 'noPerFrameCanvasAlloc' }],
      },
    ],
  });

  ruleTester.run('single-reduced-motion-gateway', plugin.rules['single-reduced-motion-gateway'], {
    valid: [
      {
        filename: 'src/hooks/useReducedMotion.ts',
        code: `
          const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
          AccessibilityInfo.isReduceMotionEnabled();
          AccessibilityInfo.addEventListener('reduceMotionChanged', () => {});
        `,
      },
      {
        filename: 'src/components/Card.tsx',
        code: `
          const fine = window.matchMedia('(pointer: fine)');
          const reduced = useReducedMotion();
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/Card.tsx',
        code: `const mq = window.matchMedia('(prefers-reduced-motion: reduce)');`,
        errors: [{ messageId: 'useGateway' }],
      },
      {
        filename: 'src/components/Banner.tsx',
        code: `AccessibilityInfo.isReduceMotionEnabled();`,
        errors: [{ messageId: 'useGateway' }],
      },
      {
        filename: 'src/components/Banner.tsx',
        code: `AccessibilityInfo.addEventListener('reduceMotionChanged', () => {});`,
        errors: [{ messageId: 'useGateway' }],
      },
      {
        filename: 'src/adventure/fx/BadFx.tsx',
        code: `import { useReducedMotion } from 'react-native-reanimated';`,
        errors: [{ messageId: 'useGateway' }],
      },
    ],
  });

  ruleTester.run('no-will-change-fanout', plugin.rules['no-will-change-fanout'], {
    valid: [
      {
        filename: 'src/rig/SkeletalRigRenderer.tsx',
        code: `
          const st = {
            a: { willChange: 'transform' },
            b: { willChange: 'opacity' },
            c: { willChange: 'transform' },
            d: { willChange: 'transform' },
          };
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/rig/ExplodingLayers.tsx',
        code: `
          const st = {
            a: { willChange: 'transform' },
            b: { willChange: 'transform' },
            c: { willChange: 'transform' },
            d: { willChange: 'transform' },
            e: { willChange: 'transform' },
          };
        `,
        errors: [{ messageId: 'tooManyWillChange' }],
      },
    ],
  });

  ruleTester.run('no-mix-blend-multiply-on-web', plugin.rules['no-mix-blend-multiply-on-web'], {
    valid: [
      {
        filename: 'src/components/papercraft/PaperSurface.tsx',
        code: `
          export function Surface() {
            return <PaperTextureLayer tone="cream" blendMode="multiply" />;
          }
        `,
      },
      {
        filename: 'src/utils/paperTextures.ts',
        code: `
          const st = { mixBlendMode: 'normal' };
        `,
      },
    ],
    invalid: [
      {
        filename: 'src/components/papercraft/BadGrain.tsx',
        code: `const st = { mixBlendMode: 'multiply' };`,
        errors: [{ messageId: 'noMixBlendMultiply' }],
      },
      {
        filename: 'src/components/papercraft/BadCss.tsx',
        code: `const css = 'opacity: 0.5; mix-blend-mode: multiply;';`,
        errors: [{ messageId: 'noMixBlendMultiply' }],
      },
    ],
  });
});
