import { appendFile, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { changedFilesFact, changedShippedFiles } from '../../src/faults/shipped-files.js';

const HOOK = new URL('../../scripts/list-shipped-files.mjs', import.meta.url).href;

describe('changed shipped files', () => {
  let resources: string;

  beforeEach(async () => {
    resources = await mkdtemp(join(tmpdir(), 'opennorthland-shipped-'));
    for (const folder of ['app/assets', 'content/maps', 'content/music'])
      await mkdir(join(resources, folder), { recursive: true });
    await writeFile(join(resources, 'app/assets/sim-worker.js'), 'step(1)');
    await writeFile(join(resources, 'content/ir.json'), '{"jobs":[]}');
    await writeFile(join(resources, 'content/maps/fjord.json'), '{"w":1}');
    await writeFile(join(resources, 'content/music/theme.ogg'), 'ogg');
    const { default: afterPack } = await import(HOOK);
    afterPack({ appOutDir: resources, packager: { getResourcesDir: (dir: string) => dir } });
  });

  afterEach(() => rm(resources, { recursive: true, force: true }));

  it('names code edited to the same length', async () => {
    await writeFile(join(resources, 'app/assets/sim-worker.js'), 'step(9)');
    expect(await changedShippedFiles(resources)).toEqual(['app/assets/sim-worker.js']);
  });

  it('names data that grew or went away', async () => {
    await appendFile(join(resources, 'content/maps/fjord.json'), ' ');
    await rm(join(resources, 'content/ir.json'));
    expect([...(await changedShippedFiles(resources))].sort()).toEqual([
      'content/ir.json',
      'content/maps/fjord.json',
    ]);
  });

  it('counts neither an untouched game, swapped music nor an added file', async () => {
    expect(await changedShippedFiles(resources)).toEqual([]);
    await writeFile(join(resources, 'content/music/theme.ogg'), 'another song');
    await writeFile(join(resources, 'content/maps/mine.json'), '{}');
    expect(await changedShippedFiles(resources)).toEqual([]);
  });

  it('gives no answer where a file cannot be read, rather than call it changed', async () => {
    const unreadable = join(resources, 'content/ir.json');
    await rm(unreadable);
    // A link to itself: it is there, and every read of it fails, for any user.
    await symlink(unreadable, unreadable);
    await expect(changedShippedFiles(resources)).rejects.toThrow('ELOOP');
  });

  it('finds nothing in a checkout, which has no list', async () => {
    for (const name of await readdir(resources)) if (name.endsWith('.json')) await rm(join(resources, name));
    await writeFile(join(resources, 'content/ir.json'), '{}');
    expect(await changedShippedFiles(resources)).toEqual([]);
  });

  it('names a few files in the report and counts the rest', () => {
    expect(changedFilesFact([])).toBeNull();
    expect(changedFilesFact(['a', 'b', 'c', 'd', 'e', 'f', 'g'])).toBe('a, b, c, d, e and 2 more');
  });
});
