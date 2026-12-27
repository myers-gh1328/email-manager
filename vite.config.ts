import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';
import { parseTrustedOrigins } from './trusted-origins.js';

export default defineConfig({
  plugins: [
    sveltekit({
      preprocess: vitePreprocess(),
      adapter: adapter({ out: process.env.SCUBA_BUILD_OUT ?? 'build' }),
      csrf: {
        trustedOrigins: parseTrustedOrigins(process.env.SCUBA_EMAIL_TRUSTED_ORIGINS)
      },
      serviceWorker: { register: false }
    })
  ],
  test: {
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      reportsDirectory: 'coverage',
      include: ['src/lib/pwa-updates.ts', 'src/lib/server/**/*.ts', 'src/lib/shared/**/*.ts', 'src/mcp/**/*.ts'],
      exclude: [
        'src/lib/server/repository/types.ts',
        'src/mcp/index.ts'
      ]
    }
  }
});
