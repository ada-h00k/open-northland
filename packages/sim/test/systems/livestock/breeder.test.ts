import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  CurrentAtomic,
  DraughtAnimal,
  Equipment,
  FarmAnimal,
  Health,
  MoveGoal,
  Owner,
  Position,
  PRODUCTION_UNLIMITED,
  Production,
  ProductionBonus,
  ProductionCounters,
  playerExperience,
  productionCountOf,
  Settler,
  Stockpile,
  setSignpostNavigation,
  setStockAmount,
  workGoodKey,
  writeProductionCount,
  YoungAnimal,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import { bindEmployment } from '../../../src/systems/economy/jobs/index.js';
import {
  ANIMAL_ADULT_AGE_TICKS,
  cleanupSystem,
  EXPERIENCE_MASTERY_XP,
  grantProductionExperience,
  grantWorkExperience,
  livestockGrowthSystem,
  livestockSummonSystem,
  MASTERY_BONUS_TENTHS,
  OUTPUT_TENTHS_PER_UNIT,
  plannerSystem,
  productionSystem,
  recountHerdRows,
  WHOLE_WORK,
} from '../../../src/systems/index.js';
import { isInside } from '../../../src/systems/settlers/indoors.js';
import { retribeHouse } from '../../fixtures/buildings.js';
import { carryParchment, withParchment } from '../../fixtures/content/parchment.js';
import { nextTickCtxOf } from '../../fixtures/context.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { grassCellMap, waterColumnMap } from '../../fixtures/terrain.js';
import {
  BEAR_TRIBE,
  BREED_TICKS,
  BREEDER_TRACK,
  breederAt,
  COW_GOOD,
  COW_TRIBE,
  cowAt,
  ctxOf,
  DEER_GOOD,
  DEER_TRIBE,
  FULL_MIXED_HERD,
  farmAt,
  HEADQUARTERS,
  HERD_CAPACITY,
  livestockContent,
  livestockSim,
  livestockSimOf,
  MEAT,
  MEAT_CAPACITY,
  SLAY_ATOMIC,
  SLAY_CLIP_TICKS,
  SLAY_DEPOSITS,
  threeSpeciesContent,
  WATER,
  WHEAT,
  WOOL,
  WOOL_CAPACITY,
} from './support.js';

const P0 = 0;
/** The pieces of meat one slaughter puts in the farm. */
const CUTS_PER_ANIMAL = SLAY_DEPOSITS.filter(([, good]) => good === MEAT).length;
/** Another civilization than the farm's own (tribe 1). */
const FRANK_TRIBE = 2;
const FARM_AT = { hx: 20, hy: 20 } as const;
/** A second settlement of the same player on the same land, far past the goods search from the farm. */
const FAR_SETTLEMENT_HX = 200;

/** A farm with a breeder on its door, and whatever breeding stock the case needs. */
function farmWithBreeder(sim: ReturnType<typeof livestockSim>, stock: Array<[number, number]> = []) {
  const farm = farmAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0, stock });
  const breeder = breederAt(sim, FARM_AT.hx, FARM_AT.hy, farm);
  return { farm, breeder };
}

function herdRow(sim: ReturnType<typeof livestockSim>, farm: Entity): number {
  return sim.world.get(farm, Stockpile).amounts.get(COW_GOOD) ?? 0;
}

function plan(sim: ReturnType<typeof livestockSim>): void {
  plannerSystem(sim.world, ctxOf(sim));
}

describe('the breeder cycle - adopt, take, flush, slaughter, breed', () => {
  it('adopts the nearest loose animal of its player and counts it in the herd row', () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim);
    const far = cowAt(sim, 4, 4, { owner: P0 });
    const near = cowAt(sim, 24, 20, { owner: P0 });

    plan(sim);

    expect(sim.world.tryGet(near, FarmAnimal)?.farm).toBe(farm);
    expect(sim.world.has(far, FarmAnimal)).toBe(false);
    expect(herdRow(sim, farm)).toBe(1);
  });

  it("adopts for its own player's animal farm of another tribe", () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim);
    retribeHouse(sim.content, sim.world.mut(farm, Building), FRANK_TRIBE);
    const cow = cowAt(sim, 24, 20, { owner: P0 });

    plan(sim);

    expect(sim.world.tryGet(cow, FarmAnimal)?.farm).toBe(farm);
  });

  it('takes an animal off a neighbouring farm that keeps more than the pair, while short of it', () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim);
    const neighbour = farmAt(sim, 26, 26, { owner: P0 });
    for (let i = 0; i < 3; i++) cowAt(sim, 26 + i, 26, { owner: P0, farm: neighbour });

    plan(sim);

    expect(herdRow(sim, farm)).toBe(1);
    expect(herdRow(sim, neighbour)).toBe(2);
  });

  it('never takes or adopts an animal across water, which could never walk in', () => {
    const sim = new Simulation({ seed: 1, content: livestockContent(), map: waterColumnMap(32, 32, 16) });
    const { farm } = farmWithBreeder(sim);
    const island = farmAt(sim, 44, 20, { owner: P0 });
    const herd = [0, 1, 2].map((i) => cowAt(sim, 44 + i, 24, { owner: P0, farm: island }));
    const stray = cowAt(sim, 40, 20, { owner: P0 });

    plan(sim);

    expect(herd.every((cow) => sim.world.get(cow, FarmAnimal).farm === island)).toBe(true);
    expect(sim.world.has(stray, FarmAnimal)).toBe(false);
    expect(herdRow(sim, farm)).toBe(0);
  });

  it("never takes or adopts an animal of the player's other settlement on the same land", () => {
    const sim = new Simulation({ seed: 1, content: livestockContent(), map: grassCellMap(128, 32) });
    setSignpostNavigation(sim.world, true);
    const { farm } = farmWithBreeder(sim);
    const far = farmAt(sim, FAR_SETTLEMENT_HX, 20, { owner: P0 });
    const herd = [0, 1, 2].map((i) => cowAt(sim, FAR_SETTLEMENT_HX + i, 24, { owner: P0, farm: far }));
    const stray = cowAt(sim, FAR_SETTLEMENT_HX - 4, 20, { owner: P0 });

    plan(sim);

    expect(herd.every((cow) => sim.world.get(cow, FarmAnimal).farm === far)).toBe(true);
    expect(sim.world.has(stray, FarmAnimal)).toBe(false);
    expect(herdRow(sim, farm)).toBe(0);
  });

  it('passes over farms across water without spending its scan of five on them', () => {
    const sim = new Simulation({ seed: 1, content: livestockContent(), map: waterColumnMap(32, 32, 16) });
    for (let f = 0; f < 5; f++) {
      const island = farmAt(sim, 40 + f * 4, 10, { owner: P0 });
      for (let i = 0; i < 3; i++) cowAt(sim, 40 + f * 4 + i, 14, { owner: P0, farm: island });
    }
    const { farm } = farmWithBreeder(sim);
    const reachable = farmAt(sim, 10, 40, { owner: P0 });
    for (let i = 0; i < 3; i++) cowAt(sim, 10 + i, 42, { owner: P0, farm: reachable });

    plan(sim);

    expect(herdRow(sim, farm)).toBe(1);
    expect(herdRow(sim, reachable)).toBe(2);
  });

  it('recounts a farm row when a hunter or a fight kills one of its animals', () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim); // employed but not planning, as on a need errand
    const killed = cowAt(sim, 22, 20, { owner: P0, farm });
    cowAt(sim, 24, 20, { owner: P0, farm });
    recountHerdRows(sim.world, ctxOf(sim), farm);
    expect(herdRow(sim, farm)).toBe(2);

    sim.world.mut(killed, Health).hitpoints = 0;
    cleanupSystem(sim.world, ctxOf(sim));

    expect(sim.world.isAlive(killed)).toBe(false);
    expect(herdRow(sim, farm)).toBe(1);
  });

  it('fetches the feed one unit per trip, however many a cycle eats', () => {
    const sim = livestockSim();
    // Water covered, so the shortfall is the cycle's two wheat - and the trip still brings one.
    const { farm, breeder } = farmWithBreeder(sim, [[WATER, 1]]);
    const hq = farmAt(sim, 24, 24, { owner: P0, buildingType: HEADQUARTERS, stock: [[WHEAT, 8]] });
    sim.world.mut(breeder, Position).x = sim.world.get(hq, Position).x; // standing on the store
    sim.world.mut(breeder, Position).y = sim.world.get(hq, Position).y;
    for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });

    plan(sim);

    expect(sim.world.get(breeder, CurrentAtomic).effect).toEqual({
      kind: 'pickup',
      goodType: WHEAT,
      amount: 1,
      from: hq,
    });
  });

  it('breeds while exactly the pair stands, and carries the calf into the herd', () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim, [
      [WATER, 4],
      [WHEAT, 8],
    ]);
    for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });

    // The breeder takes its seat, the cycle runs out, and the completed batch bears a calf.
    const births: string[] = [];
    for (let i = 0; i < 40; i++) {
      sim.step();
      for (const ev of sim.events.current()) if (ev.kind === 'settlerBorn') births.push(ev.kind);
    }
    // A calf is not a settler being born, so the settlement's birth jingle stays quiet.
    expect(births).toEqual([]);

    const calves = [...sim.world.query(YoungAnimal)];
    expect(calves.length).toBeGreaterThanOrEqual(1);
    const calf = calves[0];
    if (calf === undefined) throw new Error('a calf was expected');
    expect(sim.world.get(calf, FarmAnimal).farm).toBe(farm);
    expect(herdRow(sim, farm)).toBeGreaterThanOrEqual(3);
    // The species row counts the herd, never a good on a shelf: nothing is stocked past the animals.
    expect(herdRow(sim, farm)).toBe([...sim.world.query(FarmAnimal)].length);
  });

  it('weighs both herds against one room, so a full farm breeds neither species', () => {
    const sim = livestockSim();
    const stock: Array<[number, number]> = [
      [WATER, 10],
      [WHEAT, 10],
    ];
    const { farm } = farmWithBreeder(sim, stock);
    // A pair of deer to breed from, and calves of the other species filling the house to one short of
    // its cap. Calves, so no grown animal is over the pair and the cycle reaches the breeding branch.
    for (let i = 0; i < 2; i++) cowAt(sim, 21, 20 + i, { owner: P0, farm, tribe: DEER_TRIBE });
    for (let i = 0; i < HERD_CAPACITY - 3; i++) cowAt(sim, 4, 4, { owner: P0, farm, young: true });

    plan(sim);
    for (let i = 0; i < BREED_TICKS + 2; i++) sim.step();
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(HERD_CAPACITY); // the last place taken

    plan(sim);
    for (let i = 0; i < BREED_TICKS + 2; i++) sim.step();
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(HERD_CAPACITY); // and no calf past it
  });

  it("gives each species its own row's room on a mixed herd's farm, up to the herd's limit", () => {
    const sim = livestockSim({ mixedHerd: FULL_MIXED_HERD });
    const { farm } = farmWithBreeder(sim, [
      [WATER, 10],
      [WHEAT, 10],
    ]);
    for (let i = 0; i < 2; i++) cowAt(sim, 21, 20 + i, { owner: P0, farm, tribe: DEER_TRIBE });
    for (let i = 0; i < HERD_CAPACITY - 3; i++) cowAt(sim, 4, 4, { owner: P0, farm, young: true });

    for (let feeding = 0; feeding < 2; feeding++) {
      plan(sim);
      for (let i = 0; i < BREED_TICKS + 2; i++) sim.step();
    }
    // The calves of the other species take none of the deer's room.
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(HERD_CAPACITY + 1);

    // The deer's own row still caps it: with it full, the feeding bears only the cattle's calf.
    const full = livestockSim({ mixedHerd: FULL_MIXED_HERD });
    const farm2 = farmWithBreeder(full, [
      [WATER, 10],
      [WHEAT, 10],
    ]).farm;
    for (let i = 0; i < 2; i++) cowAt(full, 21 + i, 20, { owner: P0, farm: farm2 });
    for (let i = 0; i < 2; i++) cowAt(full, 21, 21 + i, { owner: P0, farm: farm2, tribe: DEER_TRIBE });
    for (let i = 0; i < HERD_CAPACITY - 2; i++) {
      cowAt(full, 4, 4, { owner: P0, farm: farm2, tribe: DEER_TRIBE, young: true });
    }
    plan(full);
    for (let i = 0; i < BREED_TICKS + 2; i++) full.step();
    // Counted off the herd itself: the stock row would clamp an overflow to its cap.
    const tribes = [...full.world.query(FarmAnimal)].map((e) => full.world.get(e, Settler).tribe);
    expect([COW_TRIBE, DEER_TRIBE].map((t) => tribes.filter((x) => x === t).length)).toEqual([
      3,
      HERD_CAPACITY,
    ]);

    // One place left under the limit: the fed species takes it, though the other's row has room.
    const pairs = 4;
    const tight = livestockSim({ mixedHerd: { ...FULL_MIXED_HERD, limit: pairs + 1 } });
    const farm3 = farmWithBreeder(tight, [
      [WATER, 10],
      [WHEAT, 10],
    ]).farm;
    for (let i = 0; i < 2; i++) cowAt(tight, 21 + i, 20, { owner: P0, farm: farm3 });
    for (let i = 0; i < 2; i++) cowAt(tight, 21, 21 + i, { owner: P0, farm: farm3, tribe: DEER_TRIBE });
    for (let feeding = 0; feeding < 2; feeding++) {
      plan(tight);
      for (let i = 0; i < BREED_TICKS + 2; i++) tight.step();
    }
    expect([...tight.world.query(FarmAnimal)]).toHaveLength(pairs + 1);
  });

  it('tends every herd before it feeds, in a mixed herd', () => {
    const deerTaken = (opts: Parameters<typeof livestockSim>[0]) => {
      const sim = livestockSim(opts);
      const { farm } = farmWithBreeder(sim, [
        [WATER, 4],
        [WHEAT, 8],
      ]);
      // Cattle come first in the farm's recipes and stand as a pair; the deer are short of theirs, and a
      // neighbouring farm keeps one over its own.
      for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });
      const neighbour = farmAt(sim, 26, 26, { owner: P0 });
      for (let i = 0; i < 3; i++) cowAt(sim, 26 + i, 26, { owner: P0, farm: neighbour, tribe: DEER_TRIBE });
      plan(sim);
      return sim.world.get(farm, Stockpile).amounts.get(DEER_GOOD) ?? 0;
    };
    expect(deerTaken({ mixedHerd: FULL_MIXED_HERD })).toBe(1);
    expect(deerTaken({ mixedHerd: { ...FULL_MIXED_HERD, limit: 2 } })).toBe(0); // the cattle fill it
    expect(deerTaken({})).toBe(0); // an ordinary breeder feeds the cattle first
  });

  it('slaughters from the largest herd first, in a mixed herd', () => {
    const sim = livestockSim({ mixedHerd: FULL_MIXED_HERD });
    const { farm, breeder } = farmWithBreeder(sim);
    // Cattle come first in the farm's recipes and keep one grown animal over the pair; the deer keep two.
    for (let i = 0; i < 3; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    cowAt(sim, 28, 20, { owner: P0, farm, tribe: DEER_TRIBE });
    for (let i = 0; i < 3; i++) cowAt(sim, 4 + i, 6, { owner: P0, farm, tribe: DEER_TRIBE });

    plan(sim);

    expect(sim.world.get(breeder, MoveGoal).cell).toBe(sim.terrain?.nodeAt(28, 20));
  });

  it('stays with the animal it leads, even once another herd grows larger', () => {
    const sim = livestockSim({ mixedHerd: FULL_MIXED_HERD });
    const { farm, breeder } = farmWithBreeder(sim);
    const led = cowAt(sim, 28, 20, { owner: P0, farm });
    sim.world.mut(led, FarmAnimal).summoner = breeder;
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    for (let i = 0; i < 4; i++) cowAt(sim, 4 + i, 6, { owner: P0, farm, tribe: DEER_TRIBE });

    plan(sim);

    expect(sim.world.get(breeder, MoveGoal).cell).toBe(sim.terrain?.nodeAt(28, 20));
  });

  it('breeds every paired species its nation keeps on one feeding of a mixed herd', () => {
    const oneFeeding = (opts: Parameters<typeof livestockSim>[0], deerCount?: number) => {
      const sim = livestockSim(opts);
      const farm = farmAt(sim, FARM_AT.hx, FARM_AT.hy, {
        owner: P0,
        stock: [
          [WATER, 1],
          [WHEAT, 2],
        ],
      });
      const breeder = breederAt(sim, FARM_AT.hx, FARM_AT.hy);
      sim.world.add(breeder, Owner, { player: P0 });
      bindEmployment(sim.world, ctxOf(sim), breeder, farm); // a fresh hire, as the player's order makes one
      if (deerCount !== undefined) writeProductionCount(sim.world, breeder, DEER_GOOD, deerCount);
      for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });
      for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 21, { owner: P0, farm, tribe: DEER_TRIBE });
      for (let i = 0; i < 40; i++) sim.step();
      const calves = [...sim.world.query(YoungAnimal)].map((calf) => sim.world.get(calf, Settler).tribe);
      const deerLeft = productionCountOf(sim.world.tryGet(breeder, ProductionCounters), DEER_GOOD);
      return { calves: calves.sort(), deerLeft };
    };
    expect(oneFeeding({}).calves).toHaveLength(1);
    expect(oneFeeding({ mixedHerd: FULL_MIXED_HERD }).calves).toEqual([COW_TRIBE, DEER_TRIBE].sort());
    expect(oneFeeding({ mixedHerd: FULL_MIXED_HERD, withheld: [DEER_GOOD] }).calves).toEqual([COW_TRIBE]);
    // A deer calf spends the order's last unit whichever species the feeding started on.
    expect(oneFeeding({ mixedHerd: FULL_MIXED_HERD }, 1)).toEqual({
      calves: [COW_TRIBE, DEER_TRIBE].sort(),
      deerLeft: 0,
    });
    // The list's chance decides the other species' calf, never the fed one's.
    expect(oneFeeding({ mixedHerd: { ...FULL_MIXED_HERD, alongPct: [0] } }).calves).toHaveLength(1);
  });

  it('starts a breeder taught one species on every species of a mixed herd, and on his own alone elsewhere', () => {
    const cattleCount = (opts: Parameters<typeof livestockSim>[0]) => {
      const sim = livestockSim(opts);
      const farm = farmAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0 });
      const breeder = breederAt(sim, FARM_AT.hx, FARM_AT.hy);
      bindEmployment(sim.world, ctxOf(sim), breeder, farm, { preferred: [DEER_GOOD] });
      const counters = sim.world.tryGet(breeder, ProductionCounters);
      expect(productionCountOf(counters, DEER_GOOD)).toBe(PRODUCTION_UNLIMITED);
      return productionCountOf(counters, COW_GOOD);
    };
    expect(cattleCount({ mixedHerd: FULL_MIXED_HERD })).toBe(PRODUCTION_UNLIMITED);
    expect(cattleCount({})).toBe(0);
  });

  it('gives each further species its own chance, the turn of the feeding deciding which comes second', () => {
    const sim = livestockSimOf(threeSpeciesContent({ mixedHerd: { alongPct: [100, 0], limit: 60 } }));
    const species = [COW_TRIBE, DEER_TRIBE, BEAR_TRIBE];
    const { farm } = farmWithBreeder(sim, [
      [WATER, species.length],
      [WHEAT, 2 * species.length],
    ]);
    for (const [row, tribe] of species.entries())
      for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20 + row, { owner: P0, farm, tribe });
    for (let feeding = 0; feeding < species.length; feeding++) {
      plan(sim);
      for (let i = 0; i < BREED_TICKS + 2; i++) sim.step();
    }
    // Each species was fed once and came second once; the third place never bore.
    const calves = [...sim.world.query(YoungAnimal)].map((calf) => sim.world.get(calf, Settler).tribe);
    expect(species.map((tribe) => calves.filter((t) => t === tribe).length)).toEqual([2, 2, 2]);
  });

  it('keeps to the limit when two breeders finish their feedings on one tick', () => {
    const limit = 6;
    const sim = livestockSim({ mixedHerd: { ...FULL_MIXED_HERD, limit } });
    const { farm } = farmWithBreeder(sim, [
      [WATER, 2],
      [WHEAT, 4],
    ]);
    breederAt(sim, FARM_AT.hx, FARM_AT.hy, farm);
    for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 21 + i, 21, { owner: P0, farm, tribe: DEER_TRIBE });
    let together = 0;
    for (let i = 0; i < 2 * BREED_TICKS + 4; i++) {
      sim.step();
      together = Math.max(together, sim.world.tryGet(farm, Production)?.cycles.length ?? 0);
    }
    expect(together).toBe(2);
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(limit);
  });

  it('never breeds with a lone animal, nor once a third has grown up', () => {
    const lone = livestockSim();
    const first = farmWithBreeder(lone, [
      [WATER, 4],
      [WHEAT, 8],
    ]);
    cowAt(lone, 21, 20, { owner: P0, farm: first.farm });

    const crowd = livestockSim();
    const second = farmWithBreeder(crowd, [
      [WATER, 4],
      [WHEAT, 8],
    ]);
    for (let i = 0; i < 3; i++) cowAt(crowd, 21 + i, 20, { owner: P0, farm: second.farm });

    for (const sim of [lone, crowd]) {
      plan(sim);
      productionSystem(sim.world, nextTickCtxOf(sim));
    }

    expect(lone.world.tryGet(first.farm, Production)).toBeUndefined();
    expect(crowd.world.tryGet(second.farm, Production)).toBeUndefined();
  });

  it('grows a calf up at the original age, which lets the herd breed on', () => {
    const sim = livestockSim();
    const { farm } = farmWithBreeder(sim);
    const calf = cowAt(sim, 21, 20, { owner: P0, farm });
    sim.world.add(calf, YoungAnimal, { adultAt: ANIMAL_ADULT_AGE_TICKS });

    livestockGrowthSystem(sim.world, { ...ctxOf(sim), tick: ANIMAL_ADULT_AGE_TICKS - 1 });
    expect(sim.world.has(calf, YoungAnimal)).toBe(true);

    livestockGrowthSystem(sim.world, { ...ctxOf(sim), tick: ANIMAL_ADULT_AGE_TICKS });
    expect(sim.world.has(calf, YoungAnimal)).toBe(false);
  });

  it('slaughters past the pair: the breeder walks up to the nearest grown animal', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const target = cowAt(sim, 28, 20, { owner: P0, farm }); // out of arm's reach of the door
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });

    plan(sim);

    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('livestockSim always has a map');
    expect(sim.world.get(breeder, MoveGoal).cell).toBe(terrain.nodeAt(28, 20));
    expect(sim.world.get(target, FarmAnimal).summoner).toBeNull();
  });

  it('takes an animal in hand from two map points away, and the summon walks it to the door', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const target = cowAt(sim, FARM_AT.hx + 2, FARM_AT.hy, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });

    plan(sim);
    expect(sim.world.get(target, FarmAnimal).summoner).toBe(breeder);

    livestockSummonSystem(sim.world, ctxOf(sim));
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('livestockSim always has a map');
    expect(sim.world.get(target, MoveGoal).cell).toBe(terrain.nodeAt(FARM_AT.hx, FARM_AT.hy));
  });

  it('never leads away an animal a cart has recruited', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const cart = sim.world.create(); // any entity stands in for the cart: only the link is tested
    const recruit = cowAt(sim, FARM_AT.hx + 2, FARM_AT.hy, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    sim.world.add(recruit, DraughtAnimal, { vehicle: cart });

    plan(sim);

    expect(sim.world.get(recruit, FarmAnimal).summoner).toBeNull();
    expect(sim.world.has(breeder, MoveGoal)).toBe(false);
  });

  it('takes the summoned animal in from the door tile, kills it and banks the clip’s wares in the farm', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const doomed = cowAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    sim.world.mut(doomed, FarmAnimal).summoner = breeder;

    plan(sim); // both stand on the door: the knife comes out
    expect(sim.world.isAlive(doomed)).toBe(false);
    expect(sim.world.get(breeder, CurrentAtomic).atomicId).toBe(SLAY_ATOMIC);
    expect(isInside(sim.world, breeder, farm)).toBe(true); // the clip plays indoors
    expect(herdRow(sim, farm)).toBe(2);

    for (let i = 0; i < 20; i++) sim.step();

    const stock = sim.world.get(farm, Stockpile).amounts;
    expect(stock.get(WOOL)).toBe(1);
    expect(stock.get(MEAT)).toBe(2);
  });

  it("pays the slaughterer's experience into the wares the clip banks", () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const doomed = cowAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    sim.world.mut(doomed, FarmAnimal).summoner = breeder;
    // At mastery, so the curve tops out and every ware the clip banks comes twice.
    setTrackXp(sim.world, breeder, BREEDER_TRACK, EXPERIENCE_MASTERY_XP);

    plan(sim);
    for (let i = 0; i < 20; i++) sim.step();

    const stock = sim.world.get(farm, Stockpile).amounts;
    expect(stock.get(WOOL)).toBe(2); // one fleece off the animal, one off the hand that skinned it
    // Each cut pays 2.5 at mastery, and what the shelf has no room for lies past its capacity of 3.
    const masterCutTenths = OUTPUT_TENTHS_PER_UNIT + MASTERY_BONUS_TENTHS;
    expect(stock.get(MEAT)).toBe((CUTS_PER_ANIMAL * masterCutTenths) / OUTPUT_TENTHS_PER_UNIT);
  });

  it('wears a full breeder’s parchment by the slaughter it adds wares to, not by the calf', () => {
    const sim = livestockSimOf(withParchment(livestockContent(), 1000, 20));
    const { breeder } = farmWithBreeder(sim);
    setTrackXp(sim.world, breeder, BREEDER_TRACK, EXPERIENCE_MASTERY_XP);
    carryParchment(sim, breeder);
    const used = () => sim.world.get(breeder, Equipment).misc[0]?.degreeOfUse ?? 0;
    const crew = { kind: 'staffed', operators: [breeder] } as const;
    grantProductionExperience(sim.world, ctxOf(sim), [{ product: COW_GOOD, share: WHOLE_WORK }], crew);
    expect(used()).toBe(0);
    grantWorkExperience(sim.world, ctxOf(sim), breeder, COW_GOOD, 1); // as the slaughter clip ends
    expect(used()).toBeGreaterThan(0);
  });

  it('scales the ware and the skill in it by the nation, and keeps the tenths for the next slaughter', () => {
    const YIELD_PCT = 60;
    const NOVICE_TENTHS = 6;
    const MASTER_SKILL_TENTHS = 9;
    /** An experience worth 3 tenths a ware: 60% of 13 tenths is 7.8, rounded down to 7. */
    const BEGINNER_XP = EXPERIENCE_MASTERY_XP / 6;
    const BEGINNER_SKILL_TENTHS = 1;
    const sim = livestockSim({ slaughterYieldPct: YIELD_PCT });
    const { farm, breeder } = farmWithBreeder(sim);
    const slaughterOne = (): void => {
      const doomed = cowAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0, farm });
      sim.world.mut(doomed, FarmAnimal).summoner = breeder;
      plan(sim);
      for (let i = 0; i < 20; i++) sim.step();
      expect(sim.world.isAlive(doomed)).toBe(false);
    };
    const wool = () => ({
      shelved: sim.world.get(farm, Stockpile).amounts.get(WOOL) ?? 0,
      tenths: sim.world.tryGet(farm, ProductionBonus)?.remainders.get(WOOL) ?? 0,
    });

    setTrackXp(sim.world, breeder, BREEDER_TRACK, 0);
    slaughterOne();
    expect(wool()).toEqual({ shelved: 0, tenths: NOVICE_TENTHS });

    setTrackXp(sim.world, breeder, BREEDER_TRACK, EXPERIENCE_MASTERY_XP);
    slaughterOne();
    expect(wool()).toEqual({ shelved: 2, tenths: 1 });

    setTrackXp(sim.world, breeder, BREEDER_TRACK, BEGINNER_XP);
    slaughterOne();
    expect(wool()).toEqual({ shelved: 2, tenths: 1 + NOVICE_TENTHS + BEGINNER_SKILL_TENTHS });
    // The statistics count what was made, by what made it.
    const { unitsBase, unitsSkill } = playerExperience(sim.world, P0).flows;
    const key = workGoodKey(BREEDER_TRACK, WOOL);
    expect(unitsBase.get(key)).toBe(3 * NOVICE_TENTHS);
    expect(unitsSkill.get(key)).toBe(MASTER_SKILL_TENTHS + BEGINNER_SKILL_TENTHS);
  });

  it('carries a full ware out before it slaughters again', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim, [[WOOL, WOOL_CAPACITY]]);
    farmAt(sim, 24, 24, { owner: P0, buildingType: HEADQUARTERS, stock: [[WOOL, 0]] });
    for (let i = 0; i < 3; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });

    plan(sim);
    for (let i = 0; i < 6; i++) sim.step();

    // The fleece left the farm on the breeder's back rather than a fourth animal dying into a full shelf.
    const carried = sim.world.tryGet(breeder, Carrying);
    const moved = (sim.world.get(farm, Stockpile).amounts.get(WOOL) ?? 0) < WOOL_CAPACITY;
    expect(carried?.goodType === WOOL || moved).toBe(true);
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(3);
  });

  it.each([
    ['wool', WOOL, WOOL_CAPACITY],
    ['meat', MEAT, MEAT_CAPACITY - CUTS_PER_ANIMAL + 1],
  ] as const)(
    'slaughters none while the %s of one more animal has no room, and goes on once it has',
    (_name, ware, stocked) => {
      const sim = livestockSim();
      const { farm, breeder } = farmWithBreeder(sim, [[ware, stocked]]);
      for (let i = 0; i < 3; i++) cowAt(sim, 21 + i, 20, { owner: P0, farm });
      const ticks = 200;
      for (let i = 0; i < ticks; i++) sim.step();
      expect([...sim.world.query(FarmAnimal)]).toHaveLength(3);
      expect(sim.world.get(farm, Stockpile).amounts.get(ware)).toBe(stocked);
      expect(sim.workStatus(breeder)).toMatchObject({ kind: 'outputFull', outputs: [{ goodType: ware }] });

      setStockAmount(sim.world, farm, ware, stocked - 1);
      for (let i = 0; i < ticks; i++) sim.step();
      expect([...sim.world.query(FarmAnimal)]).toHaveLength(2);
      const stock = sim.world.get(farm, Stockpile).amounts;
      expect(stock.get(ware)).toBe(ware === WOOL ? stocked : stocked - 1 + CUTS_PER_ANIMAL);
    },
  );

  it('keeps every ware of an animal under the knife when the shelf fills meanwhile', () => {
    const sim = livestockSim();
    const { farm, breeder } = farmWithBreeder(sim);
    const doomed = cowAt(sim, FARM_AT.hx, FARM_AT.hy, { owner: P0, farm });
    for (let i = 0; i < 2; i++) cowAt(sim, 4 + i, 4, { owner: P0, farm });
    sim.world.mut(doomed, FarmAnimal).summoner = breeder;
    plan(sim);
    setStockAmount(sim.world, farm, MEAT, MEAT_CAPACITY);
    for (let i = 0; i < SLAY_CLIP_TICKS; i++) sim.step();
    expect(sim.world.get(farm, Stockpile).amounts.get(MEAT)).toBe(MEAT_CAPACITY + CUTS_PER_ANIMAL);
  });
});
