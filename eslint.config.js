// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const trioevoPerfPlugin = require('./scripts/eslint-plugin-trioevo-perf');
const trioevoCopyPlugin = require('./scripts/eslint-plugin-trioevo-copy');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: [
      'dist/*',
      'dist-crazygames/**',
      'dist-crazygames-submission/**',
      'web-build/*',
      '.expo/*',
      'playwright-report/*',
      'test-results/*',
      'public/*',
      'specs/*',
      'motion-out/*',
      'workers/**',
      'remotion/**',
    ],
  },
  {
    rules: {
      // React Native <Text> renders quotes and apostrophes literally; escaping is web-only advice.
      'react/no-unescaped-entities': 'off',
      // require() is how React Native loads assets, guards optional native modules,
      // and builds jest.mock() factories.
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: {
      'trioevo-perf': trioevoPerfPlugin,
    },
    rules: {
      'trioevo-perf/require-guarded-frame-callback': 'error',
      'trioevo-perf/no-frame-loop-allocations': 'error',
      'trioevo-perf/require-safe-infinite-animation': 'error',
      'trioevo-perf/single-lifecycle-and-audio-gateway': 'error',
      'trioevo-perf/no-row-text-overflow': 'error',
      'trioevo-perf/no-backdrop-filter-on-animated-overlay': 'error',
      'trioevo-perf/no-per-frame-canvas-alloc': 'error',
      'trioevo-perf/single-reduced-motion-gateway': 'error',
      'trioevo-perf/no-will-change-fanout': 'error',
      'trioevo-perf/no-mix-blend-multiply-on-web': 'error',
    },
  },
  {
    // Enforce zero standalone "set"/"sets" in player-facing copy across src/ and app/
    // (excludes only offline Node CLI balance simulation reports under src/lab/balance/**).
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: ['src/lab/balance/**'],
    plugins: {
      'trioevo-copy': trioevoCopyPlugin,
    },
    rules: {
      'trioevo-copy/no-set-term': 'error',
    },
  },
  {
    // Node CLI / hook scripts under scripts/
    files: ['scripts/**/*.js'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        __filename: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        module: 'readonly',
        require: 'readonly',
        exports: 'readonly',
        fetch: 'readonly',
        AbortSignal: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
      },
    },
  },
  {
    // The motion tools (scripts/motion) are Node ES modules; the functions they hand to
    // Playwright run in the page, so they see the browser's globals too
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      sourceType: 'module',
      globals: {
        process: 'readonly',
        Buffer: 'readonly',
        console: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        window: 'readonly',
        document: 'readonly',
        getComputedStyle: 'readonly',
        MessageChannel: 'readonly',
        performance: 'readonly',
      },
    },
  },
  {
    // Jest globals for tests and the Jest setup file
    files: ['__tests__/**/*.{ts,tsx,js}', 'jest.setup.js'],
    languageOptions: {
      globals: {
        jest: 'readonly',
        describe: 'readonly',
        it: 'readonly',
        test: 'readonly',
        expect: 'readonly',
        beforeAll: 'readonly',
        beforeEach: 'readonly',
        afterAll: 'readonly',
        afterEach: 'readonly',
      },
    },
  },
]);
