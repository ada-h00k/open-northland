import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Fetch } from '../../src/update/check.js';
import { downloadUpdate, partName, readyName } from '../../src/update/download.js';
import type { UpdateFile } from '../../src/update/release.js';

const BYTES = Buffer.from('the new installer');
const FILE: UpdateFile = {
  name: 'OpenNorthland-0.9.1-setup.exe',
  size: BYTES.byteLength,
  sha256: createHash('sha256').update(BYTES).digest('hex'),
  url: 'https://example.test/setup.exe',
};

const serving =
  (bytes: Uint8Array): Fetch =>
  async () =>
    new Response(new Blob([Uint8Array.from(bytes)]));
const folder = (): Promise<string> => mkdtemp(join(tmpdir(), 'on-update-'));
const request = (dir: string, fetchFile: Fetch, signal = new AbortController().signal) => ({
  file: FILE,
  dir,
  keepAs: FILE.name,
  fetchFile,
  signal,
  onProgress: () => {},
});

describe('downloadUpdate', () => {
  it('leaves the verified file under its own name and reports the bytes on the way', async () => {
    const dir = await folder();
    const seen: number[] = [];
    const result = await downloadUpdate({ ...request(dir, serving(BYTES)), onProgress: (n) => seen.push(n) });
    expect(result).toEqual({ ok: true, path: join(dir, FILE.name) });
    expect(await readFile(join(dir, FILE.name))).toEqual(BYTES);
    expect(seen.at(-1)).toBe(BYTES.byteLength);
  });

  it('keeps nothing of a file whose bytes are not the signed ones', async () => {
    const dir = await folder();
    const swapped = Buffer.from(BYTES);
    swapped[0] = swapped[0] === 0 ? 1 : 0;
    expect(await downloadUpdate(request(dir, serving(swapped)))).toEqual({ ok: false, reason: 'damaged' });
    expect(await readdir(dir)).toEqual([]);
  });

  it('keeps nothing of a file shorter or longer than the signed size', async () => {
    const dir = await folder();
    const short = await downloadUpdate(request(dir, serving(BYTES.subarray(0, 5))));
    const long = await downloadUpdate(request(dir, serving(Buffer.concat([BYTES, BYTES]))));
    expect([short, long]).toEqual([
      { ok: false, reason: 'damaged' },
      { ok: false, reason: 'damaged' },
    ]);
    expect(await readdir(dir)).toEqual([]);
  });

  it('reports a host that refuses the file as a failed download', async () => {
    const dir = await folder();
    const refused: Fetch = async () => new Response('gone', { status: 404 });
    expect(await downloadUpdate(request(dir, refused))).toEqual({ ok: false, reason: 'download' });
  });

  it('reports a cancelled download as cancelled, whatever error ended it', async () => {
    const dir = await folder();
    const controller = new AbortController();
    const aborted: Fetch = async () => {
      controller.abort();
      throw new Error('aborted');
    };
    expect(await downloadUpdate(request(dir, aborted, controller.signal))).toEqual({
      ok: false,
      reason: 'cancelled',
    });
  });

  it('keeps the verified file under the name its caller gives, beside a file of the release name', async () => {
    const dir = await folder();
    await writeFile(join(dir, FILE.name), 'the same release, downloaded by hand');
    const keepAs = readyName(FILE.name);
    expect(await downloadUpdate({ ...request(dir, serving(BYTES)), keepAs })).toEqual({
      ok: true,
      path: join(dir, keepAs),
    });
    expect((await readFile(join(dir, FILE.name))).toString()).toBe('the same release, downloaded by hand');
  });

  it('removes what an earlier download left, and nothing else in the folder', async () => {
    const dir = await folder();
    await writeFile(join(dir, partName('OpenNorthland-0.9.0-setup.exe')), 'half');
    await writeFile(
      join(dir, readyName('OpenNorthland-0.9.0-x86_64.AppImage')),
      'verified, never swapped in',
    );
    await writeFile(join(dir, 'OpenNorthland-0.9.0-x86_64.AppImage'), 'the running game');
    await downloadUpdate(request(dir, serving(BYTES)));
    expect((await readdir(dir)).sort()).toEqual(['OpenNorthland-0.9.0-x86_64.AppImage', FILE.name].sort());
  });
});
