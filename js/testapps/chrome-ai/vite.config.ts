// Copyright 2025 Google LLC
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const _require = createRequire(import.meta.url);

// Resolve the zod package that @genkit-ai/core uses (zod v3) so that
// `import { z } from 'zod'` in test files gets the same zod instance as
// genkit, even when a newer global zod version is on the Node.js path.
const zodPackageDir = path.dirname(
  _require.resolve('zod/package.json', {
    paths: [path.resolve(__dirname, '../../core')],
  })
);

// genkit accesses process.env, process.version, process.on(), etc. at module
// load time. The vite-plugin-node-polyfills global shims have TDZ issues with
// Vite's CJS transform, so we inject a minimal process mock as a synchronous
// <script> instead — it must run before any ES module initialises.
const nodeGlobalsPolyfill = {
  name: 'node-globals-polyfill-html',
  transformIndexHtml: () => [
    {
      tag: 'script',
      injectTo: 'head-prepend' as const,
      children: `
        window.global = globalThis;
        window.process = {
          env: {}, version: 'v20.0.0', versions: { node: '20.0.0' },
          pid: 1, title: 'browser', argv: [], execPath: '',
          on: () => {}, once: () => {}, off: () => {}, removeListener: () => {},
          exit: () => {}, cwd: () => '',
          nextTick: (fn, ...args) => queueMicrotask(() => fn(...args)),
          stderr: { write: () => {} }, stdout: { write: () => {} },
        };`,
    },
  ],
};

export default defineConfig({
  plugins: [
    nodeGlobalsPolyfill,
    nodePolyfills({
      // genkit is designed for Node.js and pulls in many node:* built-ins at
      // module load time (async_hooks for AsyncLocalStorage, process for SIGTERM
      // handlers, perf_hooks for tracing). Enable full polyfilling so genkit can
      // be imported in the browser. The server-only code paths (reflection server,
      // node-fetch) are never called during browser tests.
      //
      // vite-plugin-node-polyfills must also be installed at the workspace root so
      // the shim imports it injects into workspace packages (like genkit) can resolve.
      // Disable global shim injection — the shims have TDZ issues with
      // Vite's CJS transform. Instead, use esbuildOptions.define below.
      globals: { process: false, global: false, Buffer: false },
      protocolImports: true,
    }),
  ],
  resolve: {
    // Use the ESM ('import') condition for workspace genkit packages.
    // Unlike Rollup, esbuild (used for optimizeDeps pre-bundling) handles
    // CJS-inside-MJS imports cleanly, so the .mjs → version.js pattern works.
    conditions: ['browser', 'import', 'default'],
    alias: {
      // node-stdlib-browser maps 'fs' → empty.js but not 'fs/promises' or its subpaths,
      // causing ENOTDIR errors. Provide explicit browser stubs for these.
      'fs/promises': path.resolve(__dirname, 'src/stubs/fs-promises.js'),
      'node:fs/promises': path.resolve(__dirname, 'src/stubs/fs-promises.js'),
      // node-fetch / fetch-blob pull in Node.js stream/http/https sub-paths.
      // In the browser these are unused since native fetch() is available.
      'node-fetch': path.resolve(__dirname, 'src/stubs/node-fetch.js'),
      'fetch-blob': path.resolve(__dirname, 'src/stubs/empty.js'),
      'node-domexception': path.resolve(__dirname, 'src/stubs/empty.js'),
      // express is only used by genkit's reflection server (Dev UI), which never
      // starts in the browser since isDevEnv() = false (process.env.GENKIT_ENV unset).
      // Stub it out to avoid pulling in express's Node.js http/path/fs dep chain.
      'express': path.resolve(__dirname, 'src/stubs/express.js'),
      // node-stdlib-browser maps async_hooks → an empty shim with no AsyncLocalStorage.
      // OpenTelemetry's AsyncLocalStorageContextManager needs a real constructor.
      'async_hooks': path.resolve(__dirname, 'src/stubs/async-hooks.js'),
      'node:async_hooks': path.resolve(__dirname, 'src/stubs/async-hooks.js'),
      // performance-browserify exports performance as CJS default, so the named
      // import `{ performance }` from node:perf_hooks resolves to undefined.
      // Re-export it explicitly.
      'perf_hooks': path.resolve(__dirname, 'src/stubs/perf-hooks.js'),
      'node:perf_hooks': path.resolve(__dirname, 'src/stubs/perf-hooks.js'),
      // Pin 'zod' to the v3 instance that @genkit-ai/core uses, so that
      // `import { z } from 'zod'` in test files gets the same zod instance as
      // genkit. Without this, a globally-installed zod v4 would be resolved
      // instead, causing zod-to-json-schema (a v3 tool) to return a minimal
      // schema and breaking structured-output flows.
      'zod': zodPackageDir,
    },
  },
  // Pre-bundle genkit workspace packages with esbuild (dev-mode).
  // esbuild handles CJS/ESM interop more gracefully than Rollup.
  optimizeDeps: {
    include: ['genkit', '@genkit-ai/chrome-ai'],
    esbuildOptions: {
      define: {
        global: 'globalThis',
        // readable-stream (pulled in transitively by genkit's deps) accesses
        // process.version.slice() and process.versions.node at init time.
        // The vite-plugin-node-polyfills process shim leaves both undefined.
        'process.version': '"v20.0.0"',
        'process.versions.node': '"20.0.0"',
        'process.browser': 'true',
        'process.env': '{}',
        'process.pid': '1',
      },
    },
  },
});
