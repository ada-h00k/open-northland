import { describe, expect, it } from 'vitest';
import {
  Carrying,
  GroundDrop,
  Owner,
  playerExperience,
  Regrowth,
  Resource,
  Stockpile,
  workGoodKey,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { Simulation } from '../../../../../src/index.js';
import {
  EXPERIENCE_MASTERY_POINTS,
  EXPERIENCE_XP_PER_POINT,
  OUTPUT_TENTHS_PER_UNIT,
} from '../../../../../src/systems/index.js';
import { testContent } from '../../../../fixtures/content.js';
import { setTrackXp } from '../../../../fixtures/skill.js';
import { MUSHROOM, mushroomAt, PICK_ATOMIC, treeContent } from '../../../../fixtures/trees.js';
import {
  bindToFlag,
  grassMap,
  groundHeaps,
  groundHeapWood,
  makeStore,
  makeWoodcutter,
  placeFellableTree,
  runTicks,
  storeWood,
  TREE_WOOD_YIELD,
  WIDE_RADIUS,
  WOODCUTTER,
} from './support.js';

/** The fixture woodcutter's general track, which a good without its own track trains and reads. */
const GENERAL_TRACK = 2;
const PLAYER = 0;
/** Ticks to pick a mushroom, carry it to the flag beside it, and come back for a second one. */
const TWO_LOADS_TICKS = 600;

/** A woodcutter who may pick mushrooms too, bound to a flag two tiles past a mushroom under his feet. */
function mushroomPicker(): { sim: Simulation; picker: Entity } {
  const base = treeContent();
  const jobs = base.jobs.map((job) =>
    job.typeId === WOODCUTTER ? { ...job, allowedAtomics: [...job.allowedAtomics, PICK_ATOMIC] } : job,
  );
  const sim = new Simulation({ seed: 3, content: { ...base, jobs }, map: grassMap(12, 1) });
  const picker = makeWoodcutter(sim, 0, 0);
  bindToFlag(sim, picker, 2, 0, WIDE_RADIUS);
  mushroomAt(sim, 0, 0);
  return { sim, picker };
}

function mushroomsIn(sim: Simulation, piles: Iterable<Entity>): number {
  let units = 0;
  for (const e of piles) units += sim.world.get(e, Stockpile).amounts.get(MUSHROOM) ?? 0;
  return units;
}

describe('flag-bound gatherer - banks its harvest at its own flag (req 1)', () => {
  it('delivers its felled wood to a heap by its bound flag, not the nearer warehouse', () => {
    // gatherer@0, tree@1 (in radius), a warehouse@2 (nearer), the bound flag@4 (farther).
    const sim = new Simulation({ seed: 3, content: testContent(), map: grassMap(8, 1) });
    const gatherer = makeWoodcutter(sim, 0, 0);
    const flag = bindToFlag(sim, gatherer, 4, 0, WIDE_RADIUS);
    placeFellableTree(sim, 1, 0);
    const warehouse = makeStore(sim, 2, 0); // a closer capable store - the tempting wrong sink

    const violations = runTicks(sim, 600);

    // The whole yield landed as a ground heap by the flag; the nearer warehouse never received a unit; the
    // flag itself stores NOTHING (a pure marker - the goods sit on the ground beside it).
    expect(groundHeapWood(sim)).toBe(TREE_WOOD_YIELD);
    expect(storeWood(sim, warehouse)).toBe(0);
    expect(sim.world.has(flag, Stockpile)).toBe(false);
    // The tree is felled and its trunk fully carried off (the yard heap is not a GroundDrop).
    expect([...sim.world.query(Resource)]).toHaveLength(0);
    expect([...sim.world.query(GroundDrop)]).toHaveLength(0);
    expect(violations).toEqual([]);
  });

  it("a master's pick leaves a second mushroom on the ground, which he fetches after the first", () => {
    const { sim, picker } = mushroomPicker();
    sim.world.add(picker, Owner, { player: PLAYER });
    setTrackXp(sim.world, picker, GENERAL_TRACK, EXPERIENCE_MASTERY_POINTS * EXPERIENCE_XP_PER_POINT);

    for (let i = 0; i < TWO_LOADS_TICKS && !sim.world.has(picker, Carrying); i++) sim.step();
    expect(sim.world.get(picker, Carrying)).toMatchObject({ goodType: MUSHROOM, amount: 1 });
    expect(mushroomsIn(sim, sim.world.query(GroundDrop))).toBe(1);
    expect([...sim.world.query(Regrowth)]).toHaveLength(1); // one mushroom grew there, so one regrows
    // The statistics credit the second one to his skill.
    const { unitsBase, unitsSkill } = playerExperience(sim.world, PLAYER).flows;
    const picked = workGoodKey(GENERAL_TRACK, MUSHROOM);
    expect(unitsBase.get(picked)).toBe(OUTPUT_TENTHS_PER_UNIT);
    expect(unitsSkill.get(picked)).toBe(OUTPUT_TENTHS_PER_UNIT);

    expect(runTicks(sim, TWO_LOADS_TICKS)).toEqual([]);
    expect(mushroomsIn(sim, groundHeaps(sim))).toBe(2);
    expect([...sim.world.query(GroundDrop)]).toHaveLength(0);
  });
});
