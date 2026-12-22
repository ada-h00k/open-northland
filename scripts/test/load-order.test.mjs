import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { loadTimeCycleUses } from './support/load-order.mjs';

const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));

test('no module uses an import while loading that leads back to it', () => {
  const uses = loadTimeCycleUses(REPOSITORY);
  assert.deepEqual(
    uses,
    [],
    `Loaded from the wrong side, these imports may not be there yet: Node throws, Vitest reads undefined. Import each value straight from a module that does not lead back to its user, or move it to one:\n${uses.join('\n')}`,
  );
});

test('finds what a load reaches and leaves lazy use of a cycle alone', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'on-load-order-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const src = join(root, 'packages/fixture/src');
  await mkdir(src, { recursive: true });
  const hubImport = "import { Base, make, SIZE, type Size } from './hub.js';\n";
  /** Modules `hub.ts` imports, so each is in a cycle with it. */
  const usedAtLoad = {
    direct: 'export const twice = SIZE * 2;',
    called: 'const build = () => make();\nexport const built = build();',
    cast: 'const build = (() => make()) satisfies () => Size;\nexport const built = build();',
    nested: 'export const once = (() => { const inner = () => make(); return inner(); })();',
    mapped: 'export const all = [1].map(() => make());',
    tagged: 'const tag = () => SIZE;\nexport const text = tag`words`;',
    inherited: 'export class Sub extends Base {}',
    constructed: 'class Box { size = SIZE }\nclass Crate extends Box {}\nexport const crate = new Crate();',
    defaulted:
      'class Cache { constructor(private readonly size = SIZE) {} }\nexport const cache = new Cache();',
  };
  const usedLater = {
    lazy: 'export const later = { SIZE: () => SIZE, run() { make(); } };',
    table: 'export const byName = new Map([["make", () => make()]]);',
  };
  const inCycle = Object.entries({ ...usedAtLoad, ...usedLater });
  const files = {
    hub: [
      ...inCycle.map(([name]) => `import './${name}.js';`),
      'export type Size = number;\nexport const SIZE = 1;\nexport const make = () => SIZE;\nexport class Base {}',
    ].join('\n'),
    ...Object.fromEntries(inCycle.map(([name, code]) => [name, hubImport + code])),
    outside: `${hubImport}export const half = SIZE / 2;`,
    // A loop through a barrel, and one through an import that only names a type.
    barrel: "export * from './behind.js';",
    behind: "import './barrelled.js';\nexport const DEPTH = 1;",
    barrelled: "import { DEPTH } from './barrel.js';\nexport const deeper = DEPTH + 1;",
    typing: "import { type Flag } from './flagged.js';\nexport const BIT: Flag = 1;",
    flagged: "import { BIT } from './typing.js';\nexport type Flag = number;\nexport const bits = BIT * 2;",
    // `import type` loads nothing, so this pair is no cycle.
    typed: "import type { Unit } from './units.js';\nexport const ONE: Unit = 1;",
    units: "import { ONE } from './typed.js';\nexport type Unit = number;\nexport const two = ONE * 2;",
  };
  for (const [name, code] of Object.entries(files)) await writeFile(join(src, `${name}.ts`), code);

  const reported = loadTimeCycleUses(root).map((use) => use.match(/(\w+)\.ts:\d+ uses/)?.[1]);
  assert.deepEqual(reported, [...Object.keys(usedAtLoad), 'barrelled', 'flagged'].sort());
});
