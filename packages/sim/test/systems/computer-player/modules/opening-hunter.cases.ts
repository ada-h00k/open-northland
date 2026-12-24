import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  JobAssignment,
  Position,
  Rider,
  Settler,
  StayPoint,
  setSettlerJob,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { ownedBuildings } from '../../../../src/systems/ai-shared/seat-roster.js';
import { DEFAULT_BUILD_ORDER, SeatSupply } from '../../../../src/systems/computer-player/index.js';
import {
  FOOD_SHORTAGE_HUNTERS,
  foodHunters,
} from '../../../../src/systems/computer-player/workforce/food.js';
import type { StaffingTally } from '../../../../src/systems/computer-player/workforce/tally.js';
import { placeCarcass } from '../../../../src/systems/economy/carcasses.js';
import { placing } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  BAKERY_TOP_TYPE,
  BREEDER,
  BUILDER,
  CIVILIST,
  collectModule,
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  HUNTER,
  huntingContent,
  placeHq,
  SEAT,
  STOCK_TYPE,
  spawnMen,
  VIKING,
} from '../support.js';

/** The opening hunt: one headquarters-employed hunter while game grazes near the base, until the clock
 *  ends it. */

const DEER = 14;
const MEAT = 8;
const MEAT_HARVEST = 34;
/** Node offsets from the headquarters: inside the base's hunting ground, and past its chase leash on a
 *  map wide enough to hold it. */
const NEAR_GAME_DX = 10;
/** A flag off the base, and game on that flag's ground but outside the base's. */
const FAR_FLAG_DX = 70;
const FAR_GAME_DX = 100;
/** A crew with men to spare once the opening posts and the builder reserve are filled. */
const SURPLUS_CREW = 16;
/** The fixture's eaten good, and a store of it that feeds every settler twice over. */
const FOOD = 3;
const FULL_LARDER = 200;

/** {@link huntingContent} plus a deer, a warrantable type and so game, whose meat the hunter takes. */
function gameContent(): ContentSet {
  const base = huntingContent();
  return parseContentSet(
    withLooks({
      ...base,
      goods: [...base.goods, { typeId: MEAT, id: 'meat', weight: 1, atomics: { harvest: MEAT_HARVEST } }],
      jobs: base.jobs.map((job) =>
        job.typeId === HUNTER ? { ...job, allowedAtomics: [MEAT_HARVEST] } : job,
      ),
      tribes: [...base.tribes, { typeId: DEER, id: 'deer', kind: 'animal' }],
      animals: [...base.animals, { id: 'deer', tribeType: DEER, warrantable: true, hitpointsAdult: 1000 }],
    }),
  );
}

/** A free fixture id for {@link animalFarmContent}'s farm. */
const ANIMAL_FARM_TYPE = 40;

/** {@link gameContent} plus an animal farm whose breeder makes the eaten good through `produces`, with
 *  no recipe, as the real farm butchers meat. */
function animalFarmContent(): ContentSet {
  const base = gameContent();
  return parseContentSet(
    withLooks({
      ...base,
      jobs: [...base.jobs, { typeId: BREEDER, id: 'breeder' }],
      buildings: [
        ...base.buildings,
        {
          typeId: ANIMAL_FARM_TYPE,
          id: 'work_animal_farm',
          kind: 'workplace',
          workers: [{ jobType: BREEDER, count: 1 }],
          produces: [FOOD],
        },
      ],
    }),
  );
}

/** A free fixture id for {@link ferriedContent}'s boat, and where it stands. */
const BOAT = 9;
const BOAT_AT = { x: HQ_X - 16, y: HQ_Y };

/** {@link gameContent} plus a boat that seats civilians. */
function ferriedContent(): ContentSet {
  const base = gameContent();
  return parseContentSet(
    withLooks({
      ...base,
      vehicles: [
        {
          typeId: BOAT,
          id: 'boat',
          jobId: BUILDER,
          stockSlots: 0,
          logicSize: 1,
          passengerSlots: 4,
          passengerJobs: [CIVILIST],
          commanderJob: CIVILIST,
          hitpoints: 3000,
        },
      ],
    }),
  );
}

/** A seat with an HQ whose four men start aboard its boat, and a deer grazing beside the HQ. */
function ferriedCrew(content: ContentSet): { sim: Simulation; deer: Entity } {
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
  placeHq(sim);
  sim.enqueueSetup({ kind: 'createVehicle', vehicleType: BOAT, ...BOAT_AT, tribe: VIKING, owner: SEAT });
  for (let i = 0; i < 4; i++) {
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: CIVILIST,
      ...BOAT_AT,
      tribe: VIKING,
      owner: SEAT,
      vehicle: { ...BOAT_AT, inside: true },
    });
  }
  return { sim, deer: spawnDeer(sim, HQ_X + NEAR_GAME_DX, HQ_Y) };
}

/** A body killed by `hunter`, lying on the base's hunting ground. */
function layCarcass(sim: Simulation, content: ContentSet, hunter: Entity): void {
  const resource = { goodType: MEAT, remaining: 1, harvestAtomic: MEAT_HARVEST };
  placeCarcass(sim.world, content, HQ_X + NEAR_GAME_DX, HQ_Y, { resource, layers: [], killedBy: hunter });
}

function spawnDeer(sim: Simulation, x: number, y: number): Entity {
  sim.enqueueSetup({ kind: 'spawnAnimalHerd', tribe: DEER, x, y, count: 1 });
  sim.step();
  const deer = [...sim.world.query(StayPoint, Settler)].find((e) => sim.world.get(e, Settler).tribe === DEER);
  if (deer === undefined) throw new Error('expected a spawned deer');
  return deer;
}

/** A seat with an HQ, four men and a deer grazing beside it, its hunter already posted. */
function postedHunt(
  content: ContentSet = gameContent(),
  width = 64,
): {
  sim: Simulation;
  content: ContentSet;
  hunter: Entity;
  deer: Entity;
} {
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(width, 32) });
  placeHq(sim);
  spawnMen(sim, 4);
  const deer = spawnDeer(sim, HQ_X + NEAR_GAME_DX, HQ_Y);
  const ctx = { ...ctxOf(sim), content };
  for (const c of collectModule.run(sim.world, ctx, SEAT)) if (c.kind === 'assignWorker') sim.enqueueSetup(c);
  sim.step();
  const hunter = [...sim.world.query(Settler, JobAssignment)].find(
    (e) => sim.world.get(e, Settler).jobType === HUNTER,
  );
  if (hunter === undefined) throw new Error('expected a posted hunter');
  return { sim, content, hunter, deer };
}

function retirements(sim: Simulation, content: ContentSet, hunter: Entity, tick = 0): unknown[] {
  const ctx = { ...ctxOf(sim, tick), content };
  return [...collectModule.run(sim.world, ctx, SEAT)].filter(
    (c) => c.kind === 'setJob' && c.entity === hunter,
  );
}

describe('workforce module - the opening hunter', () => {
  it('calls the food hunters back once an animal farm making food through `produces` has its breeder', () => {
    const content = animalFarmContent();
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
    placeHq(sim);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, ANIMAL_FARM_TYPE, VIKING),
      x: HQ_X - 10,
      y: HQ_Y,
      owner: SEAT,
    });
    spawnMen(sim, SURPLUS_CREW);
    sim.step();
    const ctx = { ...ctxOf(sim), content };
    const owned = ownedBuildings(sim.world, SEAT);
    const supply = SeatSupply.of(sim.world, ctx, SEAT, owned, DEFAULT_BUILD_ORDER);
    const hunters = (tally: StaffingTally) =>
      foodHunters(sim.world, ctx, SEAT, owned, supply, tally, 0, false);
    expect(hunters(new Map())).toBe(FOOD_SHORTAGE_HUNTERS);
    const farm = entityOfBuilding(sim, ANIMAL_FARM_TYPE);
    expect(hunters(new Map([[farm, new Map([[BREEDER, 1]])]]))).toBe(0);
  });

  it('posts one headquarters hunter and keeps him while the game grazes and the clock runs', () => {
    const content = gameContent();
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
    placeHq(sim);
    spawnMen(sim, 4);
    spawnDeer(sim, HQ_X + NEAR_GAME_DX, HQ_Y);
    const ctx = { ...ctxOf(sim), content };
    const hq = entityOfBuilding(sim, HQ_TYPE);

    const posts = [...collectModule.run(sim.world, ctx, SEAT)].filter((c) => c.kind === 'assignWorker');
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ building: hq, jobPriority: [HUNTER] });
    for (const c of posts) sim.enqueueSetup(c);
    sim.step();

    // One post, not one per decision: the standing hunter is recognized and nobody else is drafted.
    const hunter = [...sim.world.query(Settler, JobAssignment)].find(
      (e) => sim.world.get(e, Settler).jobType === HUNTER,
    );
    if (hunter === undefined) throw new Error('expected a posted hunter');
    expect(sim.world.get(hunter, JobAssignment).workplace).toBe(hq);
    expect([...collectModule.run(sim.world, ctx, SEAT)].filter((c) => c.kind === 'assignWorker')).toEqual([]);

    // A built workshop tier ends nothing: the hunt runs on the clock and the game alone.
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BAKERY_TOP_TYPE, VIKING),
      x: 36,
      y: 16,
      owner: SEAT,
    });
    sim.step();
    expect(
      [...collectModule.run(sim.world, ctx, SEAT)].filter((c) => c.kind === 'setJob' && c.entity === hunter),
    ).toEqual([]);
  });

  it('keeps a second hunter ahead of its builders on a nation that puts its hands on food first', () => {
    const base = gameContent();
    const hunters = (nation: string) => {
      const content = parseContentSet({
        ...base,
        tribes: base.tribes.map((t) => (t.typeId === VIKING ? { ...t, id: nation } : t)),
      });
      const { sim } = postedHunt(content);
      const commands = [...collectModule.run(sim.world, { ...ctxOf(sim), content }, SEAT)];
      const posted = [...sim.world.query(Settler, JobAssignment)].filter(
        (e) => sim.world.get(e, Settler).jobType === HUNTER,
      );
      return (
        posted.length +
        commands.filter((c) => c.kind === 'assignWorker' && c.jobPriority[0] === HUNTER).length
      );
    };
    expect(hunters('viking')).toBe(1);
    expect(hunters('byzantine')).toBe(2);
  });

  it('hands an idle hunter back early once no game is left in reach, and does not rehire', () => {
    const { sim, content, hunter, deer } = postedHunt();
    sim.world.destroy(deer);
    expect(sim.world.has(hunter, CurrentAtomic)).toBe(false);
    expect(retirements(sim, content, hunter)).toEqual([{ kind: 'setJob', entity: hunter, jobType: BUILDER }]);
    sim.enqueueSetup({ kind: 'setJob', entity: hunter, jobType: BUILDER });
    sim.step();
    const again = [...collectModule.run(sim.world, { ...ctxOf(sim), content }, SEAT)];
    expect(again.filter((c) => c.kind === 'assignWorker' && c.jobPriority?.includes(HUNTER))).toEqual([]);
  });

  it('keeps a hunter whose flag moved off the base while game grazes round the flag', () => {
    const { sim, content, hunter, deer } = postedHunt(gameContent(), 192);
    sim.world.destroy(deer);
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: hunter, x: HQ_X + FAR_FLAG_DX, y: HQ_Y });
    spawnDeer(sim, HQ_X + FAR_GAME_DX, HQ_Y);
    expect(retirements(sim, content, hunter)).toEqual([]);
  });

  it('hires its hunter from a crew still aboard, and keeps him for a carcass on the ground', () => {
    const content = ferriedContent();
    const { sim, deer } = ferriedCrew(content);
    const men = [...sim.world.query(Rider)];
    expect(men).toHaveLength(4);
    expect(men.some((e) => sim.world.has(e, Position))).toBe(false);
    layCarcass(sim, content, deer);

    const ctx = { ...ctxOf(sim), content };
    const hires = [...collectModule.run(sim.world, ctx, SEAT)].filter(
      (c) => c.kind === 'assignWorker' && c.jobPriority[0] === HUNTER,
    );
    expect(hires).toHaveLength(1);
    const hunter = men.find((e) => hires.some((c) => c.kind === 'assignWorker' && c.entity === e));
    if (hunter === undefined) throw new Error('expected a hunter hired from the crew');

    // The post without the landing its order makes: the body alone is work enough to keep him.
    setSettlerJob(sim.world, hunter, HUNTER);
    sim.world.add(hunter, JobAssignment, { workplace: entityOfBuilding(sim, HQ_TYPE) });
    sim.world.destroy(deer);
    expect(sim.world.has(hunter, Position)).toBe(false);
    expect(retirements(sim, content, hunter)).toEqual([]);
  });

  it('judges each hunter by his own ground, and hires none for a base hunted empty', () => {
    const base = gameContent();
    const content = parseContentSet({
      ...base,
      tribes: base.tribes.map((t) => (t.typeId === VIKING ? { ...t, id: 'byzantine' } : t)),
    });
    const { sim, hunter: away, deer } = postedHunt(content, 192);
    const decide = () => [...collectModule.run(sim.world, { ...ctxOf(sim), content }, SEAT)];
    const hires = () =>
      decide().filter((c) => c.kind === 'assignWorker' && c.jobPriority[0] === HUNTER && c.entity !== away);
    const [second] = hires();
    if (second?.kind !== 'assignWorker') throw new Error('expected a second hunter');
    sim.enqueueSetup(second);
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: away, x: HQ_X + FAR_FLAG_DX, y: HQ_Y });
    sim.world.destroy(deer);
    spawnDeer(sim, HQ_X + FAR_GAME_DX, HQ_Y);
    const sentHome = { kind: 'setJob', entity: second.entity, jobType: BUILDER } as const;
    expect(retirements(sim, content, away)).toEqual([]);
    expect(retirements(sim, content, second.entity)).toEqual([sentHome]);
    sim.enqueueSetup(sentHome);
    sim.step();
    expect(hires()).toEqual([]);
  });

  it('sends food hunters out while the store runs short of food, and calls them back once it fills', () => {
    const content = gameContent();
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(64, 32) });
    placeHq(sim);
    spawnMen(sim, SURPLUS_CREW);
    spawnDeer(sim, HQ_X + NEAR_GAME_DX, HQ_Y);
    const ctx = { ...ctxOf(sim), content };
    const hq = entityOfBuilding(sim, HQ_TYPE);
    const hires = [...collectModule.run(sim.world, ctx, SEAT)].filter(
      (c) => c.kind === 'assignWorker' && c.building === hq && c.jobPriority[0] === HUNTER,
    );
    // The opening hunter, and a food hunter out of the men the other posts leave.
    expect(hires).toHaveLength(2);
    for (const c of hires) sim.enqueueSetup(c);
    sim.step();
    const hunters = [...sim.world.query(Settler, JobAssignment)].filter(
      (e) => sim.world.get(e, Settler).jobType === HUNTER,
    );
    expect(hunters).toHaveLength(2);

    // A full store feeds the seat: one hunter goes back, the other keeps the opening post.
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, STOCK_TYPE, VIKING),
      x: HQ_X - 10,
      y: HQ_Y,
      owner: SEAT,
      initialGoods: [{ good: FOOD, amount: FULL_LARDER }],
    });
    sim.step();
    const back = [...collectModule.run(sim.world, ctx, SEAT)].filter(
      (c) => c.kind === 'setJob' && hunters.includes(c.entity),
    );
    expect(back).toHaveLength(1);
  });
});
