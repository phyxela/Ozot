/// <reference types="vitest/config" />
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, type Plugin } from 'vite'

/**
 * Content Security Policy for the published site.
 *
 * The key line is `connect-src 'none'`: the page itself is forbidden by the browser from
 * sending data anywhere. That turns "your files never leave your device" from a promise
 * into something the browser enforces. GitHub Pages can't send custom headers, so the
 * policy goes in a <meta> tag (which can't express frame-ancestors; see src/main.ts).
 * Only added to production builds: the dev server needs a WebSocket for live reload.
 */
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "worker-src 'self'",
  "connect-src 'none'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
].join('; ')

function contentSecurityPolicy(): Plugin {
  return {
    name: 'ozot-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Relative base so the build works on GitHub Pages (served from /ozot/) and anywhere else.
  base: './',
  plugins: [svelte(), contentSecurityPolicy()],
  build: {
    // Lists the licenses of all code bundled into the site, as the MIT licence requires.
    license: { fileName: 'third-party-licenses.md' },
    // Keep everything in separate files: inline data: scripts would be blocked by the CSP.
    assetsInlineLimit: 0,
  },
  worker: {
    format: 'es',
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
})
