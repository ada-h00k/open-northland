import type { ContentSet } from '@open-northland/data';
import { Equipment } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, type Simulation } from '../../../src/index.js';

export const PARCHMENT = 997;
export const PARCHMENT_GAIN_PCT = 200;

/** `base` with a parchment that doubles experience for `uses` raw points and adds `fullExperienceBonusPct`
 *  percent of a piece at full experience. */
export function withParchment(base: ContentSet, uses: number, fullExperienceBonusPct?: number): ContentSet {
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good');
  const parchment = {
    ...sample,
    typeId: PARCHMENT,
    id: 'parchment',
    atomics: {},
    equip: {
      category: 'misc' as const,
      wears: true,
      uses,
      experienceGainPct: PARCHMENT_GAIN_PCT,
      fullExperienceBonusPct,
    },
  };
  return { ...base, goods: [...base.goods, parchment] };
}

/** Hand `e` an unused parchment and nothing else. */
export function carryParchment(sim: Simulation, e: Entity): void {
  const unused = { goodType: PARCHMENT, degreeOfUse: fx.fromInt(0) };
  sim.world.add(e, Equipment, { tool: null, weapon: null, armor: null, boots: null, misc: [unused] });
}
