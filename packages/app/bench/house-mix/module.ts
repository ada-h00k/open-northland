import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { HouseMix } from '../../src/hud/knowledge/nation-differences/house-mix.js';
import { checkoutRoot } from '../../test/support/checkout-root.js';

const MODULE = 'packages/app/src/hud/knowledge/nation-differences/house-mix.ts';
/** What the module holds from here on is generated; its types above stay as written. */
const GENERATED_FROM = 'export const HOUSE_MIX';

/** The generated end of the module, in the layout the formatter keeps. */
function houseMixSource({ minute, matches, seats, standing }: HouseMix): string {
  return [
    `${GENERATED_FROM}: HouseMix = {`,
    `  minute: ${minute},`,
    `  matches: ${matches},`,
    `  seats: ${seats},`,
    '  standing: {',
    ...Object.entries(standing).map(([id, count]) => `    ${id}: ${Number(count.toFixed(2))},`),
    '  },',
    '};',
    '',
  ].join('\n');
}

/** Replaces the counts the Knowledge window weighs its houses by; returns the module's path. */
export function writeHouseMix(mix: HouseMix): string {
  const path = resolve(checkoutRoot(), MODULE);
  const source = readFileSync(path, 'utf8');
  const start = source.indexOf(GENERATED_FROM);
  if (start === -1) throw new Error(`${MODULE} declares no '${GENERATED_FROM}'`);
  writeFileSync(path, source.slice(0, start) + houseMixSource(mix));
  return MODULE;
}
