import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-plugin';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: {
        configPath: './wrangler.jsonc',
      },
      miniflare: {
        bindings: {
          FEEDBACK_ADMIN_KEY: 'test-feedback-admin-key',
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
  },
});
