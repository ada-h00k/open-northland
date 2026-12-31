import { parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import {
  Building,
  discoverTechnology,
  Owner,
  PlayerOrder,
  Position,
  Settler,
  SettlerProgress,
  setCustomRules,
  setMapPermission,
  TrainingOrder,
  UnderConstruction,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { exportSaveGame, fx, ONE, restoreSimulation, Simulation } from '../../../src/index.js';
import { heldGatherGood, holdToGatherGood } from '../../../src/systems/economy/gather-goods.js';
import { learn } from '../../../src/systems/orders/education.js';
import { goodEnabled, needSubjectOf, settlerMeetsNeed } from '../../../src/systems/progression/index.js';
import { settlerIdentity } from '../../../src/systems/readviews/index.js';
import { planTraining } from '../../../src/systems/settlers/drives/training.js';
import { retribeHouse, standingHouse } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { plannerContextAt } from '../../fixtures/planner.js';
import { settlerAt } from '../../fixtures/settler.js';
import { grassCellMap } from '../../fixtures/terrain.js';

/** The training bucket the extracted `trainfor*` rows name; the school reads only a row's amount. */
const TRAINING_EXPERIENCE_TYPE = 77;

const SCHOOL = 91;
const SCHOOL_AT = { x: 4, y: 4 };
const PUPIL_START = { x: 1, y: 1 };
const TRIBE = 1;
const WOODCUTTER = 1;
const CARPENTER = 2;
const SMITH = 5;
const PLANK = 2;
const WOOD_TRACK = 1;
/** Long enough to walk to the school door and serve a one-point lesson, with slack. */
const FOUNDATION_WAIT_TICKS = 200;
/** A learning slowdown a host may pick. */
const TRIPLE_LEARNING = 3;

/** Run the drill rung once for `pupil`, standing away from the school door. */
function planLessonStep(sim: Simulation, pupil: Entity): void {
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('missing terrain');
  const { pass, plan } = plannerContextAt(sim, pupil, terrain.nodeAt(2, 2));
  planTraining(plan, settlerIdentity(sim.world, sim.content, pupil), pass.spacing, pass.idle, undefined);
}

it('refuses a school course until the profession is discovered', () => {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((t) => ({
        ...t,
        technology: { houses: [] },
        jobEnables: [{ jobType: WOODCUTTER, kind: 'job', targetId: CARPENTER }],
        jobRequirements: [
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'need',
            amount: 1,
            experienceTypes: [WOOD_TRACK],
          },
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 3, content, map: grassCellMap(12, 12) });
  const pupil = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
  sim.world.add(pupil, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  const command = { kind: 'learn', entity: pupil, house: school, target: 'job', typeId: CARPENTER } as const;

  learn(sim.world, ctxOf(sim), command);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);

  discoverTechnology(sim.world, 0, TRIBE, 'job', CARPENTER);
  learn(sim.world, ctxOf(sim), command);
  expect(sim.world.get(pupil, TrainingOrder).lesson).toEqual({ kind: 'job', typeId: CARPENTER });
});

it('a school lesson qualifies only its chosen target and survives a saved in-progress lesson', () => {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((t) => ({
        ...t,
        jobEnables: [{ jobType: CARPENTER, kind: 'good', targetId: PLANK }],
        jobRequirements: [
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'need',
            amount: 50,
            experienceTypes: [WOOD_TRACK],
          },
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'train',
            amount: 2,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
          {
            target: 'good',
            targetId: PLANK,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
          { target: 'job', targetId: SMITH, requirement: 'need', amount: 50, experienceTypes: [WOOD_TRACK] },
        ],
      })),
    }),
  );
  const map = grassCellMap(12, 12);
  const sim = new Simulation({ seed: 2, content, map });
  const pupil = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
  sim.world.add(pupil, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });
  expect(sim.world.has(pupil, TrainingOrder)).toBe(true);
  sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 1;
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });
  expect(sim.world.get(pupil, TrainingOrder).drillTicksLeft).toBe(1);
  const other = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
  sim.world.add(other, Owner, { player: 1 });
  sim.world.remove(pupil, TrainingOrder);
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: other,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });
  expect(sim.world.has(other, TrainingOrder)).toBe(false);
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });

  const restored = restoreSimulation(exportSaveGame(sim), { content, map });
  restored.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
  planLessonStep(restored, pupil);
  expect(restored.world.get(pupil, Settler).jobType).toBe(CARPENTER);
  expect(restored.events.current()).toContainEqual({
    kind: 'settlerTrained',
    entity: pupil,
    course: 'school',
    target: 'job',
    typeId: CARPENTER,
  });
  const subject = needSubjectOf(restored.world, pupil);
  expect(settlerMeetsNeed(restored.world, ctxOf(restored), subject, 'job', CARPENTER)).toBe(true);
  expect(settlerMeetsNeed(restored.world, ctxOf(restored), subject, 'job', SMITH)).toBe(false);
  expect(restored.world.get(pupil, SettlerProgress).experience.size).toBe(0);

  learn(restored.world, ctxOf(restored), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'good',
    typeId: PLANK,
  });
  expect(restored.world.has(pupil, TrainingOrder)).toBe(true);
  restored.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
  restored.events.clear();
  planLessonStep(restored, pupil);
  expect(restored.world.get(pupil, SettlerProgress).learned?.good).toContain(PLANK);
  expect(restored.events.current()).toContainEqual({
    kind: 'settlerTrained',
    entity: pupil,
    course: 'school',
    target: 'good',
    typeId: PLANK,
  });
});

it.each([false, true])(
  'a method course grants its trade only while it remains permitted (ban: %s)',
  (banned) => {
    const base = testContent();
    const content = parseContentSet(
      withLooks({
        ...base,
        buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
        tribes: base.tribes.map((tribe) => ({
          ...tribe,
          jobEnables: [{ jobType: CARPENTER, kind: 'good', targetId: PLANK }],
          jobRequirements: [
            {
              target: 'job',
              targetId: CARPENTER,
              requirement: 'need',
              amount: 50,
              experienceTypes: [WOOD_TRACK],
            },
            {
              target: 'good',
              targetId: PLANK,
              requirement: 'need',
              amount: 50,
              experienceTypes: [WOOD_TRACK],
            },
            {
              target: 'good',
              targetId: PLANK,
              requirement: 'train',
              amount: 1,
              experienceTypes: [TRAINING_EXPERIENCE_TYPE],
            },
          ],
        })),
      }),
    );
    const sim = new Simulation({ seed: 4, content, map: grassCellMap(12, 12) });
    const pupil = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
    sim.world.add(pupil, Owner, { player: 0 });
    const school = sim.world.create();
    sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
    sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
    sim.world.add(school, Owner, { player: 0 });
    discoverTechnology(sim.world, 0, TRIBE, 'good', PLANK);
    expect(sim.canChooseJob(pupil, CARPENTER)).toBe(false);
    learn(sim.world, ctxOf(sim), {
      kind: 'learn',
      entity: pupil,
      house: school,
      target: 'good',
      typeId: PLANK,
    });
    expect(sim.world.get(pupil, TrainingOrder).lesson).toEqual({ kind: 'good', typeId: PLANK });
    sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
    if (banned)
      setMapPermission(sim.world, {
        player: 0,
        tribe: TRIBE,
        kind: 'job',
        typeId: CARPENTER,
        allowed: false,
      });
    planLessonStep(sim, pupil);
    if (banned) {
      expect(sim.world.get(pupil, Settler).jobType).toBe(WOODCUTTER);
      expect(sim.world.get(pupil, SettlerProgress).learned?.good ?? []).toEqual([]);
      expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
      return;
    }
    expect(sim.world.get(pupil, Settler).jobType).toBe(CARPENTER);
    expect(sim.world.get(pupil, SettlerProgress).learned?.job).toContain(CARPENTER);
    expect(sim.world.get(pupil, SettlerProgress).learned?.good).toEqual([PLANK]);
    expect(sim.canChooseJob(pupil, CARPENTER)).toBe(true);
  },
);

const COLLECTOR = 7;
const WOOD = 1;
const ORE = 4;

/** The wares of the fixture's carpenter, by the works each waits for. */
const BENCH = 61;
const CART = 62;
const HIDDEN_CART = 63;
const SHIP = 64;
/** The base content's general tracks of the carpenter and of the hunter. */
const CARPENTER_TRACK = 3;
const HUNTER_TRACK = 37;

/** A collector beside a school that teaches CART, the carpenter's second tier, with nothing discovered. */
function tierSchool() {
  const base = testContent();
  const need = (target: 'job' | 'good', targetId: number, amount: number, track: number) => ({
    target,
    targetId,
    requirement: 'need' as const,
    amount,
    experienceTypes: [track],
  });
  const content = parseContentSet(
    withLooks({
      ...base,
      goods: [
        ...base.goods,
        { typeId: BENCH, id: 'bench' },
        { typeId: CART, id: 'cart' },
        { typeId: HIDDEN_CART, id: 'hidden_cart' },
        { typeId: SHIP, id: 'ship' },
      ],
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((tribe) => ({
        ...tribe,
        technology: { houses: [] },
        jobEnables: [BENCH, CART, HIDDEN_CART, SHIP].map((targetId) => ({
          jobType: CARPENTER,
          kind: 'good' as const,
          targetId,
        })),
        jobRequirements: [
          need('job', WOODCUTTER, 10, HUNTER_TRACK),
          need('job', CARPENTER, 10, WOOD_TRACK),
          need('job', SMITH, 10, WOOD_TRACK),
          need('good', BENCH, 5, CARPENTER_TRACK),
          need('good', CART, 20, CARPENTER_TRACK),
          need('good', HIDDEN_CART, 20, CARPENTER_TRACK),
          need('good', SHIP, 21, CARPENTER_TRACK),
          {
            target: 'good' as const,
            targetId: CART,
            requirement: 'train' as const,
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 6, content, map: grassCellMap(12, 12) });
  const pupil = settlerAt(sim, { jobType: COLLECTOR, tribe: TRIBE });
  sim.world.add(pupil, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  return { sim, pupil, school };
}

it('a lesson teaches the discovered wares that ask no more works and the trades on the way, and discovers none', () => {
  const { sim, pupil, school } = tierSchool();
  for (const good of [BENCH, CART, SHIP]) discoverTechnology(sim.world, 0, TRIBE, 'good', good);
  for (const job of [WOODCUTTER, CARPENTER, SMITH]) discoverTechnology(sim.world, 0, TRIBE, 'job', job);
  learn(sim.world, ctxOf(sim), { kind: 'learn', entity: pupil, house: school, target: 'good', typeId: CART });
  sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
  planLessonStep(sim, pupil);

  const opens = (target: 'job' | 'good', id: number): boolean =>
    settlerMeetsNeed(sim.world, ctxOf(sim), needSubjectOf(sim.world, pupil), target, id);
  const wares = [BENCH, CART, HIDDEN_CART, SHIP].map((good) => opens('good', good));
  expect(wares).toEqual([true, true, false, false]);
  // The smith asks the same wood as the carpenter, but the way to the carpenter does not lead through him.
  expect([CARPENTER, WOODCUTTER, SMITH].map((job) => opens('job', job))).toEqual([true, true, false]);
  expect(sim.world.get(pupil, SettlerProgress).experience.size).toBe(0);
  sim.step();
  expect(goodEnabled(sim.world, ctxOf(sim), 0, TRIBE, HIDDEN_CART)).toBe(false);
});

it('a course in a discovered good waits for its trade, and ends where a new owner has not discovered it', () => {
  const { sim, pupil, school } = tierSchool();
  const enrol = (): void =>
    learn(sim.world, ctxOf(sim), {
      kind: 'learn',
      entity: pupil,
      house: school,
      target: 'good',
      typeId: CART,
    });
  discoverTechnology(sim.world, 0, TRIBE, 'good', CART);
  enrol();
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);

  discoverTechnology(sim.world, 0, TRIBE, 'job', CARPENTER);
  enrol();
  sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 0;
  for (const entity of [pupil, school]) sim.world.mut(entity, Owner).player = 1;
  planLessonStep(sim, pupil);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
  expect(sim.world.get(pupil, SettlerProgress).learned).toBeUndefined();
});

it('keeps a served lesson when the school is razed before the pupil plans again', () => {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((tribe) => ({
        ...tribe,
        jobRequirements: [
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 5, content, map: grassCellMap(12, 12) });
  const pupil = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
  sim.world.add(pupil, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  discoverTechnology(sim.world, 0, TRIBE, 'job', CARPENTER);
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });
  sim.world.mut(pupil, TrainingOrder).drillTicksLeft = 0; // the last repetition just completed
  sim.world.destroy(school);

  planLessonStep(sim, pupil);

  expect(sim.world.get(pupil, Settler).jobType).toBe(CARPENTER);
  expect(sim.world.get(pupil, SettlerProgress).learned?.job).toContain(CARPENTER);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
});

/** A world with a built school teaching carpentry, discovered for seat 0, and a seat-0 pupil of `jobType`. */
function carpentrySchool(jobType: number): { sim: Simulation; pupil: Entity; school: Entity } {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((tribe) => ({
        ...tribe,
        jobRequirements: [
          {
            target: 'job',
            targetId: CARPENTER,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 6, content, map: grassCellMap(12, 12) });
  const pupil = settlerAt(sim, { jobType, tribe: TRIBE });
  sim.world.add(pupil, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  discoverTechnology(sim.world, 0, TRIBE, 'job', CARPENTER);
  return { sim, pupil, school };
}

function learnCarpentry(sim: Simulation, pupil: Entity, school: Entity): void {
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: pupil,
    house: school,
    target: 'job',
    typeId: CARPENTER,
  });
}

it('takes a pupil at a school foundation and teaches the lesson once the school stands', () => {
  const { sim, pupil, school } = carpentrySchool(WOODCUTTER);
  sim.world.add(pupil, Position, { x: fx.fromInt(PUPIL_START.x), y: fx.fromInt(PUPIL_START.y) });
  sim.world.add(school, UnderConstruction, { labor: fx.fromInt(0) });
  sim.world.mut(school, Building).built = fx.fromInt(0);
  learnCarpentry(sim, pupil, school);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(true);

  for (let i = 0; i < FOUNDATION_WAIT_TICKS; i++) sim.step();
  expect(sim.world.has(pupil, TrainingOrder)).toBe(true); // still waiting outside
  expect(sim.world.get(pupil, Settler).jobType).toBe(WOODCUTTER);

  sim.world.remove(school, UnderConstruction);
  sim.world.mut(school, Building).built = ONE;
  for (let i = 0; i < FOUNDATION_WAIT_TICKS; i++) sim.step();
  expect(sim.world.get(pupil, Settler).jobType).toBe(CARPENTER);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
});

it('queues a pupil past the school seats by the order it was sent, and teaches it once the seat frees', () => {
  const { sim, pupil: later, school } = carpentrySchool(WOODCUTTER);
  // The higher id is sent first, so the seat goes by the enrolment tick, not by id.
  const first = settlerAt(sim, { jobType: WOODCUTTER, tribe: TRIBE });
  sim.world.add(first, Owner, { player: 0 });
  for (const e of [later, first])
    sim.world.add(e, Position, { x: fx.fromInt(PUPIL_START.x), y: fx.fromInt(PUPIL_START.y) });
  learnCarpentry(sim, first, school);
  sim.step();
  learnCarpentry(sim, later, school);

  for (let i = 0; i < FOUNDATION_WAIT_TICKS && sim.world.has(first, TrainingOrder); i++) {
    sim.step();
    expect(sim.world.get(later, TrainingOrder).seated).toBe(false);
  }
  expect(sim.world.get(first, Settler).jobType).toBe(CARPENTER);
  expect(sim.world.get(later, Settler).jobType).toBe(WOODCUTTER);

  for (let i = 0; i < FOUNDATION_WAIT_TICKS && sim.world.has(later, TrainingOrder); i++) sim.step();
  expect(sim.world.get(later, Settler).jobType).toBe(CARPENTER);
});

it('keeps a walk Shift-queued behind the lesson through the trade it teaches', () => {
  const { sim, pupil, school } = carpentrySchool(WOODCUTTER);
  sim.world.add(pupil, Position, { x: fx.fromInt(PUPIL_START.x), y: fx.fromInt(PUPIL_START.y) });
  learnCarpentry(sim, pupil, school);
  sim.enqueueSetup({ kind: 'moveUnit', entity: pupil, x: 2, y: 20, queued: true });
  for (let i = 0; i < FOUNDATION_WAIT_TICKS && sim.world.has(pupil, TrainingOrder); i++) sim.step();
  expect(sim.world.get(pupil, Settler).jobType).toBe(CARPENTER);
  for (let i = 0; i < FOUNDATION_WAIT_TICKS && !sim.world.has(pupil, PlayerOrder); i++) sim.step();
  expect(sim.world.has(pupil, PlayerOrder)).toBe(true);
});

it('stretches a course by the learning slowdown', () => {
  const standard = carpentrySchool(WOODCUTTER);
  learnCarpentry(standard.sim, standard.pupil, standard.school);
  const slow = carpentrySchool(WOODCUTTER);
  setCustomRules(slow.sim.world, { learningSlowdownFactor: TRIPLE_LEARNING });
  learnCarpentry(slow.sim, slow.pupil, slow.school);
  const standardTicks = standard.sim.world.get(standard.pupil, TrainingOrder).drillTicksLeft;
  expect(standardTicks).toBeGreaterThan(0);
  expect(slow.sim.world.get(slow.pupil, TrainingOrder).drillTicksLeft).toBe(standardTicks * TRIPLE_LEARNING);
});

it("starts a lesson at its own player's school of another tribe", () => {
  const { sim, pupil, school } = carpentrySchool(WOODCUTTER);
  retribeHouse(sim.content, sim.world.mut(school, Building), TRIBE + 1);
  learnCarpentry(sim, pupil, school);
  expect(sim.world.get(pupil, TrainingOrder).house).toBe(school);
});

it('refuses a lesson in the trade the pupil already practises', () => {
  const { sim, pupil, school } = carpentrySchool(CARPENTER);
  learnCarpentry(sim, pupil, school);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
});

it('refuses a lesson in a trade the pupil already learned', () => {
  const { sim, pupil, school } = carpentrySchool(WOODCUTTER);
  sim.world.mut(pupil, SettlerProgress).learned = { job: [CARPENTER], good: [] };
  learnCarpentry(sim, pupil, school);
  expect(sim.world.has(pupil, TrainingOrder)).toBe(false);
});

it('still teaches a new method of the trade the pupil already practises', () => {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((tribe) => ({
        ...tribe,
        jobEnables: [{ jobType: CARPENTER, kind: 'good', targetId: PLANK }],
        jobRequirements: [
          {
            target: 'good',
            targetId: PLANK,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 7, content, map: grassCellMap(12, 12) });
  const carpenter = settlerAt(sim, { jobType: CARPENTER, tribe: TRIBE });
  sim.world.add(carpenter, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  discoverTechnology(sim.world, 0, TRIBE, 'good', PLANK);

  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: carpenter,
    house: school,
    target: 'good',
    typeId: PLANK,
  });

  expect(sim.world.get(carpenter, TrainingOrder).lesson).toEqual({ kind: 'good', typeId: PLANK });
});

/** A seat-0 collector mid-lesson in ORE at a built school; `finish` serves the lesson's last repetition. */
function collectorLesson(): { sim: Simulation; collector: Entity; finish: () => void } {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [...base.buildings, { typeId: SCHOOL, id: 'school', kind: 'training', schoolSize: 1 }],
      tribes: base.tribes.map((tribe) => ({
        ...tribe,
        jobEnables: [{ jobType: COLLECTOR, kind: 'good', targetId: ORE }],
        jobRequirements: [
          {
            target: 'good',
            targetId: ORE,
            requirement: 'train',
            amount: 1,
            experienceTypes: [TRAINING_EXPERIENCE_TYPE],
          },
        ],
      })),
    }),
  );
  const sim = new Simulation({ seed: 8, content, map: grassCellMap(12, 12) });
  const collector = settlerAt(sim, { jobType: COLLECTOR, tribe: TRIBE });
  sim.world.add(collector, Owner, { player: 0 });
  const school = sim.world.create();
  sim.world.add(school, Building, { ...standingHouse(sim.content, SCHOOL, TRIBE), built: ONE, level: 0 });
  sim.world.add(school, Position, { x: fx.fromInt(SCHOOL_AT.x), y: fx.fromInt(SCHOOL_AT.y) });
  sim.world.add(school, Owner, { player: 0 });
  discoverTechnology(sim.world, 0, TRIBE, 'good', ORE);
  learn(sim.world, ctxOf(sim), {
    kind: 'learn',
    entity: collector,
    house: school,
    target: 'good',
    typeId: ORE,
  });
  const finish = (): void => {
    sim.world.mut(collector, TrainingOrder).drillTicksLeft = 0;
    planLessonStep(sim, collector);
  };
  return { sim, collector, finish };
}

it('leaves a collector gathering every good on the good it was taught', () => {
  const { sim, collector, finish } = collectorLesson();
  expect(heldGatherGood(sim.world, ctxOf(sim), collector)).toBeUndefined();
  finish();
  expect(sim.world.get(collector, SettlerProgress).learned?.good).toContain(ORE);
  expect(heldGatherGood(sim.world, ctxOf(sim), collector)).toBe(ORE);
});

it('leaves a collector held to another good on that good after a lesson', () => {
  const { sim, collector, finish } = collectorLesson();
  holdToGatherGood(sim.world, ctxOf(sim), collector, COLLECTOR, WOOD);
  finish();
  expect(sim.world.get(collector, SettlerProgress).learned?.good).toContain(ORE);
  expect(heldGatherGood(sim.world, ctxOf(sim), collector)).toBe(WOOD);
});
