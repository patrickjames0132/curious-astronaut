/// <reference types="vitest/config" />
/**
 * Copyright (c) 2026 Charles Patrick James <charles.patrick.james@gmail.com>. MIT License — see LICENSE.
 *
 * Description:
 * Vite + Vitest configuration — the React plugin, the dev-server proxy to the
 * Flask API, and the test runner setup.
 *
 * Authors:
 * Charles Patrick James <charles.patrick.james@gmail.com>
 */
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** The hand-written free-form visuals, which are also the tutor's examples. */
const EXAMPLES = fileURLToPath(new URL('./src/visuals/examples/', import.meta.url))

/**
 * Copy the example visuals' source into the build as `nova-examples/`, where
 * the backend reads them for the tutor's prompt (v9.107.0): one copy of each,
 * typechecked and linted here, shipped in the same bundle the app serves.
 *
 * @returns The plugin.
 */
function novaExamples(): Plugin {
  return {
    name: 'nova-examples',
    apply: 'build',
    generateBundle() {
      for (const name of readdirSync(EXAMPLES).filter((file) => file.endsWith('.tsx'))) {
        this.emitFile({
          type: 'asset',
          fileName: `nova-examples/${name}`,
          source: readFileSync(EXAMPLES + name, 'utf8'),
        })
      }
    },
  }
}

// During development the React dev server runs on :5173 and the Flask API on
// :5000. This proxy forwards any /api/* request to Flask so the frontend can
// just call "/api/papers" without worrying about ports or CORS.
export default defineConfig({
  plugins: [react(), novaExamples()],
  resolve: {
    // The visuals kit, by the name the tutor's code imports it by (v9.107.0).
    alias: { house: fileURLToPath(new URL('./src/visuals/house/index.ts', import.meta.url)) },
  },
  // Two pages: the app, and the sandboxed frame a tutor-written widget runs
  // in (v9.107.0, `src/visuals/frame/`).
  build: {
    rollupOptions: {
      input: { main: 'index.html', visual: 'visual.html' },
    },
  },
  server: {
    proxy: {
      // Keeping the browser's own Host (Vite's shorthand rewrites it), or the
      // API's guard takes the dev server for another site (v10.32.2,
      // request_guard.py).
      '/api': { target: 'http://127.0.0.1:5000', changeOrigin: false },
    },
  },
  // Vitest. The suite lives in test/ (mirroring src/, like the backend's
  // test/ mirrors src/curious_astronaut/) and is fully offline. Environment defaults to
  // node; component/hook tests opt into jsdom per file with a
  // `// @vitest-environment jsdom` docblock.
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
  },
})
