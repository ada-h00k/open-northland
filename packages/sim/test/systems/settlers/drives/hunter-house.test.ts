import { describe, expect, it } from 'vitest';
import {
  Carrying,
  GameDraw,
  GroundDrop,
  Health,
  HUNTER_WORK_FLAG_RADIUS,
  Position,
  Resource,
  SettlerProgress,
  Stockpile,
  setCustomRules,
  setStockAmount,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { CORE_INVARIANTS, checkInvariants, positionOfNode, type Simulation } from '../../../../src/index.js';
import {
  COW_PLUCKS,
  DRESSED,
  GAME,
  GAME_CAPACITY,
  HOUSE_GAME,
  HUNTER_GENERAL_TRACK,
  houseAt,
  hunterAt,
  hunterHouseSim,
  LEATHER,
  MEAT,
  preyAt,
  STORE,
  WARE_CAPACITY,
} from '../../../fixtures/hunter-house.js';

const P0 = 0;
const HOUSE = { hx: 40, hy: 40 } as const;
const PREY_WALK = 8;
/** A house near the map's west edge, with open ground past its hunters' reach to the east. */
const FAR_HOUSE = { hx: 12, hy: 40 } as const;
const DOUBLE_COST = 2;
/** No game comes by itself within a test. */
const NO_GAME = { ...HOUSE_GAME, ticksPerAnimal: 1_000_000 };

function stock(sim: Simulation, house: Entity, good: number): number {
  return sim.world.get(house, Stockpile).amounts.get(good) ?? 0;
}

/** Step until `done`, checking the core invariants on the way. */
function runUntil(sim: Simulation, limit: number, done: () => boolean): void {
  for (let i = 0; i < limit; i++) {
    sim.step();
    expect(checkInvariants(sim.world, sim.content, CORE_INVARIANTS)).toEqual([]);
    if (done()) return;
  }
  throw new Error(`not done within ${limit} ticks`);
}

describe('the hunter of a hunters’ house', () => {
  it('brings his kill home whole in one walk and dresses it into every ware of the recipe', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    runUntil(sim, 600, () => sim.world.tryGet(hunter, Carrying)?.goodType === GAME);
    expect(sim.world.get(hunter, Carrying).amount).toBe(1);
    expect(sim.workStatus(hunter)).toEqual({ kind: 'hunting' });
    expect([...sim.world.query(Resource)]).toEqual([]);
    // The body taught him a work per good on it, as plucking it bare would have.
    const track = sim.content.jobExperience.find((t) => t.typeId === HUNTER_GENERAL_TRACK);
    expect(sim.world.get(hunter, SettlerProgress).experience.get(HUNTER_GENERAL_TRACK)).toBe(
      COW_PLUCKS * (track?.experienceFactor ?? 0),
    );

    runUntil(sim, 600, () => stock(sim, house, MEAT) > 0);
    expect(stock(sim, house, MEAT)).toBe(DRESSED);
    expect(stock(sim, house, LEATHER)).toBe(DRESSED);
    expect(stock(sim, house, GAME)).toBe(0);
  });

  it('dresses a body waiting at the house before he goes after the next animal', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    hunterAt(sim, HOUSE.hx + 2, HOUSE.hy, house);
    const prey = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    runUntil(sim, 300, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.isAlive(prey)).toBe(true);
  });

  it('leaves the game alone while a full shelf keeps the last body undressed', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    setStockAmount(sim.world, house, MEAT, WARE_CAPACITY);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    const prey = preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);

    for (let i = 0; i < 300; i++) sim.step();
    expect(sim.world.isAlive(prey)).toBe(true);
    expect(stock(sim, house, GAME)).toBe(1);
  });

  it('hunts on while the shelf is short of a batch the match rules made dearer', () => {
    const sim = hunterHouseSim(NO_GAME);
    setCustomRules(sim.world, { productionCostFactor: DOUBLE_COST });
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    for (let brought = 1; brought < DOUBLE_COST; brought++) {
      preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
      runUntil(sim, 900, () => stock(sim, house, GAME) === brought);
    }

    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => stock(sim, house, MEAT) > 0);
    expect(stock(sim, house, MEAT)).toBe(DRESSED);
    expect(stock(sim, house, GAME)).toBe(0);
  });

  it('dresses the body he has just brought in before he goes after the animal beside the house', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    preyAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => sim.world.tryGet(hunter, Carrying)?.goodType === GAME);

    const next = preyAt(sim, HOUSE.hx - PREY_WALK, HOUSE.hy);
    runUntil(sim, 900, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.tryGet(next, Health)?.hitpoints).toBe(sim.world.get(next, Health).max);
  });

  it('carries out the ware whose shelf is full, not the one that still has room', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, 1);
    setStockAmount(sim.world, house, MEAT, DRESSED);
    setStockAmount(sim.world, house, LEATHER, WARE_CAPACITY);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    houseAt(sim, HOUSE.hx + 12, HOUSE.hy, P0, STORE);

    runUntil(sim, 300, () => sim.world.has(hunter, Carrying));
    expect(sim.world.get(hunter, Carrying).goodType).toBe(LEATHER);
  });

  it('lays his kill down when the shelf for bodies is full, and dresses what lies on it', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    setStockAmount(sim.world, house, GAME, GAME_CAPACITY);
    const hunter = hunterAt(sim, HOUSE.hx + PREY_WALK, HOUSE.hy, house);
    sim.world.add(hunter, Carrying, { goodType: GAME, amount: 1 });

    runUntil(sim, 600, () => stock(sim, house, MEAT) > 0);
    expect(sim.world.has(hunter, Carrying)).toBe(false);
  });

  it('leaves a body dropped beyond his ground where it lies', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, FAR_HOUSE.hx, FAR_HOUSE.hy, P0);
    const hunter = hunterAt(sim, FAR_HOUSE.hx, FAR_HOUSE.hy, house);
    const body = sim.world.create();
    sim.world.add(body, Position, positionOfNode(FAR_HOUSE.hx + HUNTER_WORK_FLAG_RADIUS + 10, FAR_HOUSE.hy));
    sim.world.add(body, Stockpile, { amounts: new Map([[GAME, 1]]) });
    sim.world.add(body, GroundDrop, { goodType: GAME });

    for (let i = 0; i < 400; i++) sim.step();
    expect(sim.world.get(body, Stockpile).amounts.get(GAME)).toBe(1);
    expect(sim.workStatus(hunter)).toEqual({ kind: 'gameExpected' });
  });

  it('is short of game at a flag of his own, where his house draws none', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: hunter, x: HOUSE.hx + 6, y: HOUSE.hy });
    for (let i = 0; i < 200; i++) sim.step();
    expect(sim.workStatus(hunter)).toEqual({ kind: 'noGame' });
  });

  it('names what keeps him idle: game on its way, no ground for it, or a full shelf', () => {
    const sim = hunterHouseSim(NO_GAME);
    const house = houseAt(sim, HOUSE.hx, HOUSE.hy, P0);
    const hunter = hunterAt(sim, HOUSE.hx, HOUSE.hy, house);
    sim.step();
    expect(sim.workStatus(hunter)).toEqual({ kind: 'gameExpected' });

    sim.world.add(house, GameDraw, { progress: 0, shut: true });
    expect(sim.workStatus(hunter)).toEqual({ kind: 'noGameGround' });

    setStockAmount(sim.world, house, GAME, 1);
    setStockAmount(sim.world, house, MEAT, WARE_CAPACITY);
    expect(sim.workStatus(hunter)).toMatchObject({ kind: 'outputFull', outputs: [{ goodType: MEAT }] });
  });
});
