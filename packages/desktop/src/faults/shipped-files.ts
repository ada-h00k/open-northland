import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** What `scripts/list-shipped-files.mjs` writes into a packaged game's resources folder. */
export const SHIPPED_FILES = 'shipped-files.json';

/** A shipped file by its path under the resources folder; one without a digest is told by its size alone. */
export type ShippedFiles = Readonly<
  Record<string, { readonly bytes: number; readonly sha256?: string | undefined }>
>;

/** Null for a missing file. Any other failure throws: a file that cannot be read may well be unchanged. */
async function sizeOf(file: string): Promise<number | null> {
  try {
    return (await stat(file)).size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function digestOf(file: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

/**
 * The code and data files of a packaged game that are no longer the ones it shipped with. Sizes answer
 * first, since nearly every edit changes one; only when all of them match are the digests read. Empty in
 * a checkout, which has no list; rejects where a file cannot be read. Files a player adds and everything
 * in the profile are never looked at.
 */
export async function changedShippedFiles(resources: string): Promise<readonly string[]> {
  let shipped: [string, ShippedFiles[string]][];
  try {
    shipped = Object.entries(
      JSON.parse(await readFile(join(resources, SHIPPED_FILES), 'utf8')) as ShippedFiles,
    );
  } catch {
    return [];
  }
  const changed: string[] = [];
  for (const [path, { bytes }] of shipped)
    if ((await sizeOf(join(resources, path))) !== bytes) changed.push(path);
  if (changed.length > 0) return changed;
  for (const [path, { sha256 }] of shipped)
    if (sha256 !== undefined && (await digestOf(join(resources, path))) !== sha256) changed.push(path);
  return changed;
}

/** How many changed files a report names; the rest are counted. */
const NAMED_FILES = 5;

/** The changed files as a report's fact, or null without any. */
export function changedFilesFact(changed: readonly string[]): string | null {
  if (changed.length === 0) return null;
  const more = changed.length - NAMED_FILES;
  return `${changed.slice(0, NAMED_FILES).join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}
