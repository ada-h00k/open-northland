import { type ContentSet, parseContentSet } from '@open-northland/data';
import { Building, Owner, Position } from '../../src/components/index.js';
import type { Entity } from '../../src/ecs/world.js';
import { fx, ONE, type Simulation } from '../../src/index.js';
import { EXERCISE_ATOMIC_ID } from '../../src/systems/settlers/atomics/start.js';
import { standingHouse } from './buildings.js';
import { withLooks } from './content/looks.js';
import { testContent } from './content.js';

/** The school type every tribe shares, five seats by its own record. */
export const SCHOOL = 91;
export const SCHOOL_SEATS = 5;
/** The seats the practising tribe's schools hold instead. */
export const PRACTICE_TRIBE_SEATS = 3;
/** The tribe that practises at the school (viking), and one that does not (frank). */
export const PRACTICE_TRIBE = 1;
export const PLAIN_TRIBE = 2;
export const WOODCUTTER = 1;
export const CARPENTER = 2;
export const HUNTER = 15;
/** Ticks of one exercise repetition and the training points it earns. */
export const EXERCISE_TICKS = 4;
export const EXERCISE_POINTS = 1;

const EXERCISE_CLIP = 'civilist_exercise';
const GET_TRAINING_EVENT = 29;

/** The test content with a school, an exercise clip earning `exercisePoints` for every trade of both
 *  tribes, and tribe 1 practising at the school on three seats. */
export function practiceContent(exercisePoints = EXERCISE_POINTS): ContentSet {
  const base = testContent();
  const exercise = (jobType: number) => ({ jobType, atomicId: EXERCISE_ATOMIC_ID, animation: EXERCISE_CLIP });
  const bindings = [WOODCUTTER, CARPENTER, HUNTER].map(exercise);
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: SCHOOL_SEATS },
      ],
      atomicAnimations: [
        ...base.atomicAnimations,
        {
          id: EXERCISE_CLIP,
          name: EXERCISE_CLIP,
          length: EXERCISE_TICKS,
          events: [{ at: 2, type: GET_TRAINING_EVENT, value: exercisePoints }],
        },
      ],
      tribes: base.tribes.map((t) => {
        if (t.typeId !== PRACTICE_TRIBE && t.typeId !== PLAIN_TRIBE) return t;
        const own = { ...t, atomicBindings: [...(t.atomicBindings ?? []), ...bindings] };
        return t.typeId === PLAIN_TRIBE
          ? own
          : {
              ...own,
              houseSchoolSizes: { [String(SCHOOL)]: PRACTICE_TRIBE_SEATS },
              practiceHouses: [SCHOOL],
            };
      }),
    }),
  );
}

/** A standing school of `player` at tile `at`. */
export function placeSchool(sim: Simulation, player: number, at: { x: number; y: number }): Entity {
  const school = sim.world.create();
  sim.world.add(school, Building, {
    ...standingHouse(sim.content, SCHOOL, PRACTICE_TRIBE),
    built: ONE,
    level: 0,
  });
  sim.world.add(school, Position, { x: fx.fromInt(at.x), y: fx.fromInt(at.y) });
  sim.world.add(school, Owner, { player });
  return school;
}
