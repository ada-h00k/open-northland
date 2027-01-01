import type { ContentIr } from '@open-northland/content/ir/rows';
import { describe, expect, it } from 'vitest';
import { hasRealIr, rawIrUnderTest } from '../helpers.js';

/**
 * A batch lasts one playthrough of the produce clip the crafter's tribe binds, so the pack's ruling that
 * every nation crafts a good in the viking's time is a join over the real IR: each tribe's clip for a
 * good's produce atomic runs as long as the viking's clip for the same trade, but for the crafts the owner
 * gave a time of their own.
 */

const VIKING = 'viking';
/** The Saracen smith's 30 seconds over steel armour, by clip, in ticks. */
const OWN_TICKS: ReadonlyMap<string, number> = new Map([
  ['saracen_smith_produce_armor_chain', 360],
  ['saracen_smith_produce_armor_plate', 360],
]);

describe.runIf(hasRealIr())('production timing over real content', () => {
  it('gives every nation the viking crafting time for each trade and good, or the one of its own', () => {
    const ir = rawIrUnderTest() as Omit<ContentIr, 'goods'> & {
      readonly goods?: readonly { id: string; atomics?: { produce?: number } }[];
    };
    const lengths = new Map((ir.atomicAnimations ?? []).map((a) => [a.name, a.length]));
    const produceAtomics = new Set(
      (ir.goods ?? []).flatMap((g) => (g.atomics?.produce === undefined ? [] : [g.atomics.produce])),
    );
    const key = (job: number, atomic: number): string => `${job}/${atomic}`;
    const viking = new Map<string, string>();
    for (const b of ir.tribes?.find((t) => t.id === VIKING)?.atomicBindings ?? [])
      if (produceAtomics.has(b.atomicId)) viking.set(key(b.jobType, b.atomicId), b.animation);
    expect(viking.size).toBeGreaterThan(0);

    const mismatches: string[] = [];
    for (const tribe of ir.tribes ?? []) {
      for (const b of tribe.atomicBindings ?? []) {
        const reference = viking.get(key(b.jobType, b.atomicId));
        if (reference === undefined) continue;
        const wanted = OWN_TICKS.get(b.animation) ?? lengths.get(reference);
        const ticks = lengths.get(b.animation);
        if (ticks !== wanted) mismatches.push(`${tribe.id} ${b.animation} ${ticks}, not ${wanted}`);
      }
    }
    expect(mismatches).toEqual([]);
  });
});
