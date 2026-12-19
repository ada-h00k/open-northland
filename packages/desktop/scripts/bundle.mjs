/**
 * electron-builder ships only `dist/**`, `package.json` and the external dependencies below, so every
 * workspace-symlinked dependency must be inlined here; `tsc` emits declarations only.
 */

import { copyFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SERVER_INSTRUCTIONS, SERVER_NAME, toolListing } from '@open-northland/editor-agent/tools';
import { build } from 'esbuild';

const packageRoot = dirname(dirname(fileURLToPath(import.meta.url)));
/** `EDITOR_AGENT_LISTING_FILE` of `src/editor-agent/listing.ts`, which main reads at start. */
const EDITOR_AGENT_LISTING_FILE = 'editor-agent-listing.json';
/** `PROXY_FILE` of `src/editor-agent/claude-desktop/manifest.ts`, which main packs into the extension. */
const EDITOR_AGENT_PROXY_FILE = 'editor-agent-proxy.cjs';

// A test installer trusts update documents signed with another key; a release build keeps the one in
// `src/update/release.ts`. The variable is this script's alone, so a shell run with a test key at
// runtime never bakes it in.
const testUpdateKey = process.env.ON_UPDATE_BAKED_PUBLIC_KEY;
if (testUpdateKey === '') throw new Error('ON_UPDATE_BAKED_PUBLIC_KEY is set but empty');

await build({
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  // Electron is provided by the runtime; koffi loads a native binary beside its own files, so it ships as
  // a real dependency and `stage-native.mjs` adds the binary of each packaged platform.
  external: ['electron', 'koffi'],
  sourcemap: true,
  logLevel: 'warning',
  define: {
    // As in the web app's build: the shell sends a session's token to no other server.
    __API_URL__: JSON.stringify(process.env.ON_API_URL ?? null),
    ...(testUpdateKey === undefined ? {} : { __UPDATE_PUBLIC_KEY__: JSON.stringify(testUpdateKey) }),
  },
  // A sandboxed preload can require nothing but `electron`, so each is bundled whole as well.
  entryPoints: [
    join(packageRoot, 'src/main.ts'),
    join(packageRoot, 'src/preload.ts'),
    join(packageRoot, 'src/update-preload.ts'),
  ],
  outdir: join(packageRoot, 'dist'),
  outExtension: { '.js': '.cjs' },
});

// The update window's page: one script and its document, loaded from disk beside main.cjs.
await build({
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: 'chrome140',
  logLevel: 'warning',
  entryPoints: [join(packageRoot, 'src/update/page/page.ts')],
  outfile: join(packageRoot, 'dist', 'update-page.js'),
});
await copyFile(join(packageRoot, 'src/update/page/update.html'), join(packageRoot, 'dist', 'update.html'));

// The stdio proxy of the Claude Desktop extension, which Claude Desktop runs with the Node.js it ships:
// one file with no dependency, for the oldest Node.js the extension's manifest admits.
await build({
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  logLevel: 'warning',
  entryPoints: [join(packageRoot, 'src/editor-agent-proxy.ts')],
  outfile: join(packageRoot, 'dist', EDITOR_AGENT_PROXY_FILE),
});

// The editor agent's listing, evaluated here so the main bundle answers it without the editor and the sim.
const listing = { name: SERVER_NAME, instructions: SERVER_INSTRUCTIONS, tools: toolListing() };
await writeFile(join(packageRoot, 'dist', EDITOR_AGENT_LISTING_FILE), `${JSON.stringify(listing)}\n`);
