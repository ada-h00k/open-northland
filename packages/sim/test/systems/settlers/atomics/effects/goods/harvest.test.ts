import { describe, expect, it } from 'vitest';
import {
  addPerson,
  Carrying,
  COMPUTER_BONUSES,
  Crop,
  Equipment,
  Felling,
  MineDeposit,
  Owner,
  Position,
  Resource,
  Stockpile,
} from '../../../../../../src/components/index.js';
import type { Entity } from '../../../../../../src/ecs/world.js';
import { fx, Simulation } from '../../../../../../src/index.js';
import {
  anchorOnlyFootprint,
  EXPERIENCE_MASTERY_XP,
  stampResourceFootprintData,
} from '../../../../../../src/systems/index.js';
import {
  harvestFromNode,
  harvestUnitCost,
  landHarvestStroke,
} from '../../../../../../src/systems/settlers/atomics/effects/goods/harvest.js';
import { computerSeat } from '../../../../../fixtures/computer-seat.js';
import { carryParchment, withParchment } from '../../../../../fixtures/content/parchment.js';
import { testContent } from '../../../../../fixtures/content.js';
import { ctxOf } from '../../../../../fixtures/context.js';
import { setTrackXp } from '../../../../../fixtures/skill.js';

const WOODCUTTER = 1;
const WOOD = 1;
const WOOD_TRACK = 1;
const FARMER = 18;
const WHEAT = 6;
/** A track the fixture's farmer lacks; two strokes a field, as the original's wheat. */
const WHEAT_TRACK = 170;
const ONE_STROKE = 1;
/** The fixture woodcutter's stroke-counted chop, and an atomic whose clip counts none. */
const CHOP_ATOMIC = 24;
const PICKUP_ATOMIC = 22;
const MOST_STROKES = 20;
/** Fixture tool: wooden, a work factor of 125. */
const TOOL_WOODEN = 11;
/** What the parchment gives as a tool, in percent. */
const BONUS_PCT = 20;

function worker(jobType: number, track: number, xp: number): { sim: Simulation; person: Entity } {
  const base = testContent();
  const wheat = {
    typeId: WHEAT_TRACK,
    id: 'farmer_wheat',
    name: 'farmer wheat',
    jobType: FARMER,
    goodTypes: [WHEAT],
    experienceFactor: 100,
    baseRepeatCounter: 2,
  };
  const content = withParchment(
    { ...base, jobExperience: [...base.jobExperience, wheat] },
    1_000_000,
    BONUS_PCT,
  );
  const sim = new Simulation({ seed: 1, content });
  const person = sim.world.create();
  sim.world.add(person, Position, { x: fx.fromInt(2), y: fx.fromInt(2) });
  const rested = fx.fromInt(0);
  addPerson(sim.world, person, {
    tribe: 1,
    jobType,
    hunger: rested,
    fatigue: rested,
    piety: rested,
    enjoyment: rested,
  });
  setTrackXp(sim.world, person, track, xp);
  return { sim, person };
}

function node(sim: Simulation, goodType: number, remaining: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(1), y: fx.fromInt(1) });
  sim.world.add(e, Resource, { goodType, remaining, harvestAtomic: CHOP_ATOMIC });
  stampResourceFootprintData(sim.world, e, anchorOnlyFootprint());
  return e;
}

describe('a parchment at full experience, as a tool', () => {
  it('cuts the strokes of a unit beside the tool held, and only at full experience', () => {
    const cost = (xp: number, equip: (sim: Simulation, e: Entity) => void): number => {
      const { sim, person } = worker(WOODCUTTER, WOOD_TRACK, xp);
      equip(sim, person);
      return harvestUnitCost(sim.world, ctxOf(sim), person, WOOD).hundredths;
    };
    const bare = cost(EXPERIENCE_MASTERY_XP, () => {});
    const faster = (factorPct: number): number => Math.floor((bare * 100) / factorPct);
    expect(cost(EXPERIENCE_MASTERY_XP, carryParchment)).toBe(faster(100 + BONUS_PCT));
    const both = cost(EXPERIENCE_MASTERY_XP, (sim, e) => {
      carryParchment(sim, e);
      sim.world.mut(e, Equipment).tool = { goodType: TOOL_WOODEN, degreeOfUse: fx.fromInt(0) };
    });
    expect(both).toBe(faster(125 + BONUS_PCT));
    const learning = EXPERIENCE_MASTERY_XP - 1;
    expect(cost(learning, carryParchment)).toBe(cost(learning, () => {}));
  });

  it('adds no unit to a deposit, whose work it only speeds up', () => {
    const { sim, person } = worker(WOODCUTTER, WOOD_TRACK, EXPERIENCE_MASTERY_XP);
    carryParchment(sim, person);
    const UNITS = 10;
    const deposit = node(sim, WOOD, UNITS);
    sim.world.add(deposit, MineDeposit, { initial: UNITS, levels: 1, strikes: 0 });
    let chipped = 0;
    for (let i = 0; i < UNITS; i++)
      chipped += harvestFromNode(sim.world, ctxOf(sim), person, deposit, WOOD, ONE_STROKE);
    expect(chipped).toBe(UNITS);
  });

  it('adds half its share to a field reaped in two strokes, as a tool does', () => {
    const { sim, person } = worker(FARMER, WHEAT_TRACK, EXPERIENCE_MASTERY_XP);
    carryParchment(sim, person);
    const farm = sim.world.create();
    const FIELDS = 10;
    for (let i = 0; i < FIELDS; i++) {
      const field = node(sim, WHEAT, 1);
      sim.world.add(field, Crop, { goodType: WHEAT, farm, stage: 5, stages: 5, yieldUnits: 1 });
      harvestFromNode(sim.world, ctxOf(sim), person, field, WHEAT, ONE_STROKE);
    }
    let reaped = 0;
    for (const pile of sim.world.query(Stockpile))
      reaped += sim.world.get(pile, Stockpile).amounts.get(WHEAT) ?? 0;
    // Each field gives its sheaf and full experience's second one; ten tenths make one more.
    expect(reaped).toBe(2 * FIELDS + 1);
  });
});

describe('a gatherer of an extreme computer', () => {
  const COMPUTER = 1;
  const PERSON = 2;
  const WORKS = 20;

  /** What a novice gatherer of `player` wins with {@link WORKS} works on nodes `lay` sets up, by his count and by
   *  what lies on the ground or on his back. */
  function won(player: number, trade: readonly [job: number, track: number, good: number], lay: Lay) {
    const [job, track, good] = trade;
    const { sim, person } = worker(job, track, 0);
    computerSeat(sim, COMPUTER, 'extreme');
    sim.world.add(person, Owner, { player });
    let counted = 0;
    for (let i = 0; i < WORKS; i++)
      counted += harvestFromNode(sim.world, ctxOf(sim), person, lay(sim, good), good, ONE_STROKE);
    let lying = 0;
    for (const pile of sim.world.query(Stockpile))
      lying += sim.world.get(pile, Stockpile).amounts.get(good) ?? 0;
    return { counted, won: lying + (sim.world.tryGet(person, Carrying)?.amount ?? 0) };
  }
  type Lay = (sim: Simulation, good: number) => Entity;
  const deposit: Lay = (sim, good) => {
    const e = node(sim, good, 2);
    sim.world.add(e, MineDeposit, { initial: 2, levels: 1, strikes: 0 });
    return e;
  };
  const tree: Lay = (sim, good) => {
    const e = node(sim, good, 1);
    sim.world.add(e, Felling, { chops: 0 });
    return e;
  };
  const field: Lay = (sim, good) => {
    const e = node(sim, good, 1);
    sim.world.add(e, Crop, { goodType: good, farm: sim.world.create(), stage: 5, stages: 5, yieldUnits: 1 });
    return e;
  };

  it.each<[string, readonly [number, number, number], Lay]>([
    ['deposit', [WOODCUTTER, WOOD_TRACK, WOOD], deposit],
    ['tree', [WOODCUTTER, WOOD_TRACK, WOOD], tree],
    ['field', [FARMER, WHEAT_TRACK, WHEAT], field],
    ['bare node', [WOODCUTTER, WOOD_TRACK, WOOD], (sim, good) => node(sim, good, 1)],
  ])('wins his level’s share past a person’s off a %s', (_name, trade, lay) => {
    const extra = Math.floor((WORKS * COMPUTER_BONUSES.extreme.outputPct) / 100);
    expect(won(PERSON, trade, lay)).toEqual({ counted: WORKS, won: WORKS });
    expect(won(COMPUTER, trade, lay)).toEqual({ counted: WORKS + extra, won: WORKS + extra });
  });

  it('drains no more off a deposit by it', () => {
    const { sim, person } = worker(WOODCUTTER, WOOD_TRACK, 0);
    computerSeat(sim, COMPUTER, 'extreme');
    sim.world.add(person, Owner, { player: COMPUTER });
    const ore = node(sim, WOOD, WORKS);
    sim.world.add(ore, MineDeposit, { initial: WORKS, levels: 1, strikes: 0 });
    for (let i = 1; i < WORKS; i++) harvestFromNode(sim.world, ctxOf(sim), person, ore, WOOD, ONE_STROKE);
    expect(sim.world.get(ore, Resource).remaining).toBe(1);
  });
});

describe('landHarvestStroke with a parchment at full experience', () => {
  it('wears it by a unit worked off in strokes, not by one picked up', () => {
    const used = (atomicId: number): number => {
      const { sim, person } = worker(WOODCUTTER, WOOD_TRACK, EXPERIENCE_MASTERY_XP);
      carryParchment(sim, person);
      const resource = node(sim, WOOD, 1);
      const effect = { kind: 'harvest', resource, goodType: WOOD } as const;
      for (let i = 0; i < MOST_STROKES && sim.world.isAlive(resource); i++)
        landHarvestStroke(sim.world, ctxOf(sim), person, effect, atomicId);
      expect(sim.world.isAlive(resource)).toBe(false);
      return sim.world.get(person, Equipment).misc[0]?.degreeOfUse ?? 0;
    };
    expect(used(CHOP_ATOMIC)).toBeGreaterThan(0);
    expect(used(PICKUP_ATOMIC)).toBe(0);
  });
});
