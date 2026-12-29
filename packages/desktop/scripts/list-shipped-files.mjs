/**
 * electron-builder `afterPack` hook: lists the code and data files of the packaged game with their sizes
 * and digests, so the shell can tell a game whose files the player changed (`src/faults/shipped-files.ts`)
 * and it sends no reports about them by itself.
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

/** `SHIPPED_FILES` of `src/faults/shipped-files.ts`. */
const SHIPPED_FILES = 'shipped-files.json';
/** The `extraResources` folders of `electron-builder.yml` the page is served from. */
const SERVED_FOLDERS = ['app', 'content'];
/** What the game runs or parses. Changed pictures, sounds and styles break no code. */
const CODE_AND_DATA = new Set(['.html', '.js', '.json', '.wasm']);
/** Four fifths of the data by size, told by their sizes alone to keep the check short on a slow disk. */
const SIZE_ONLY = 'content/maps/';

/** Writes the list for the packaged game whose resources folder this is. */
export function listShippedFiles(resources) {
  const files = {};
  for (const folder of SERVED_FOLDERS) {
    for (const entry of readdirSync(join(resources, folder), { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !CODE_AND_DATA.has(extname(entry.name))) continue;
      const file = join(entry.parentPath, entry.name);
      const path = relative(resources, file).replaceAll('\\', '/');
      const bytes = statSync(file).size;
      files[path] = path.startsWith(SIZE_ONLY)
        ? { bytes }
        : { bytes, sha256: createHash('sha256').update(readFileSync(file)).digest('hex') };
    }
  }
  writeFileSync(join(resources, SHIPPED_FILES), JSON.stringify(files));
}

export default function afterPack({ appOutDir, packager }) {
  listShippedFiles(packager.getResourcesDir(appOutDir));
}
