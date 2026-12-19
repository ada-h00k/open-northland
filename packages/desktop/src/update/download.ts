import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, statfs } from 'node:fs/promises';
import { join } from 'node:path';
import type { Fetch } from './check.js';
import type { UpdateFile } from './release.js';

/** Marks a file this module wrote and may delete; the leading dot hides it beside an AppImage. */
const OWN_PREFIX = '.open-northland-update-';
const PART_SUFFIX = '.part';
const READY_SUFFIX = '.ready';

/**
 * Free space asked for before a download, as a multiple of the file's size: the file itself and what
 * the installer unpacks from it. An estimate, since the unpacked size is not in the update document.
 */
export const FREE_SPACE_FACTOR = 2.5;

export type DownloadFailure = 'download' | 'damaged' | 'disk';

export type DownloadResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly reason: DownloadFailure | 'cancelled' };

export interface DownloadRequest {
  readonly file: UpdateFile;
  /** The folder the finished file is left in, created when missing. */
  readonly dir: string;
  /** The name the verified file takes in that folder. */
  readonly keepAs: string;
  readonly fetchFile: Fetch;
  readonly signal: AbortSignal;
  readonly onProgress: (receivedBytes: number) => void;
}

export function partName(fileName: string): string {
  return `${OWN_PREFIX}${fileName}${PART_SUFFIX}`;
}

/** A hidden name for a verified file that is about to replace another, so it never shadows a file of
 *  the player's that carries the release's own name. */
export function readyName(fileName: string): string {
  return `${OWN_PREFIX}${fileName}${READY_SUFFIX}`;
}

const remove = (path: string): Promise<void> => rm(path, { force: true }).catch(() => {});

/** Removes what an earlier download left in `dir` under this module's own names; a missing folder
 *  holds nothing, and a file something else still holds stays for the next start. */
export async function clearLeftovers(dir: string): Promise<void> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return;
  }
  await Promise.all(
    names.filter((name) => name.startsWith(OWN_PREFIX)).map((name) => remove(join(dir, name))),
  );
}

async function enoughSpace(dir: string, size: number): Promise<boolean> {
  try {
    const { bavail, bsize } = await statfs(dir);
    return bavail * bsize >= size * FREE_SPACE_FACTOR;
  } catch {
    // A file system that does not say how much is free gets the attempt.
    return true;
  }
}

/**
 * Downloads the release file to `dir` and returns its path once its size and SHA-256 match the signed
 * update document. Nothing unverified ever sits under the kept name: the bytes land in a part file that
 * is renamed only after the check, and removed on every failure.
 */
export async function downloadUpdate(request: DownloadRequest): Promise<DownloadResult> {
  const { file, dir, signal } = request;
  try {
    await mkdir(dir, { recursive: true });
  } catch {
    return { ok: false, reason: 'disk' };
  }
  await clearLeftovers(dir);
  if (!(await enoughSpace(dir, file.size))) return { ok: false, reason: 'disk' };

  const part = join(dir, partName(file.name));
  const failed = async (reason: DownloadFailure): Promise<DownloadResult> => {
    await remove(part);
    return { ok: false, reason: signal.aborted ? 'cancelled' : reason };
  };

  let body: ReadableStream<Uint8Array> | null;
  try {
    const response = await request.fetchFile(file.url, { signal });
    if (!response.ok) return failed('download');
    body = response.body;
  } catch {
    return failed('download');
  }
  if (body === null) return failed('download');

  const hash = createHash('sha256');
  const out = createWriteStream(part);
  let received = 0;
  let writeFailed = false;
  out.on('error', () => {
    writeFailed = true;
  });
  const reader = body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      // A host that sends more than the signed size is not serving the signed file.
      if (received > file.size) {
        await reader.cancel();
        break;
      }
      // A stream that failed is destroyed and never drains: stop before waiting on it.
      if (writeFailed) {
        await reader.cancel();
        break;
      }
      hash.update(value);
      if (!out.write(value)) await once(out, 'drain');
      request.onProgress(received);
    }
  } catch {
    out.destroy();
    return failed(writeFailed ? 'disk' : 'download');
  }
  await new Promise<void>((resolve) => out.end(resolve));
  if (writeFailed) return failed('disk');
  if (received !== file.size || hash.digest('hex') !== file.sha256) return failed('damaged');

  const path = join(dir, request.keepAs);
  try {
    await rename(part, path);
  } catch {
    return failed('disk');
  }
  return { ok: true, path };
}
