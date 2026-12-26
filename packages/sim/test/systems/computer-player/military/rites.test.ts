import { describe, expect, it } from 'vitest';
import {
  appendDeathRecord,
  Building,
  Engagement,
  Owner,
  Position,
  seatGraceOf,
  setPeaceTime,
  setSeatGrace,
} from '../../../../src/components/index.js';
import { ONE } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { positionOfNode } from '../../../../src/nav/halfcell.js';
import {
  CARE_ARMY_PART,
  CARE_ENEMIES_ENGAGED,
  CARE_MEN_ENGAGED,
  CARE_MEN_FALLEN,
  QUIET_TICKS,
  riteOrders,
} from '../../../../src/systems/computer-player/military/rites.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { RITE_TEMPLE, RITES, riteContent } from '../../../fixtures/content/rites.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

/** When a computer seat calls its rites: Divine Care in a battle, a golden age in quiet times. */

const VIKING = 1;
const SEAT = 0;
const RIVAL = 1;
const SOLDIER = 31;
const CARE = { kind: 'callRite', player: SEAT, rite: 'divineCare' };
const AGE = { kind: 'callRite', player: SEAT, rite: 'goldenAge' };

/** A seat with a temple that holds `grace`. */
function seatWith(grace: number): Simulation {
  const sim = new Simulation({ seed: 1, content: riteContent(), map: grassNodeMap(120, 120) });
  const temple = sim.world.create();
  sim.world.add(temple, Position, positionOfNode(60, 60));
  sim.world.add(temple, Building, {
    ...standingHouse(sim.content, RITE_TEMPLE, VIKING),
    built: ONE,
    level: 0,
  });
  sim.world.add(temple, Owner, { player: SEAT });
  sim.step();
  const held = seatGraceOf(sim.world, SEAT);
  if (held === undefined) throw new Error('setup: the temple gathers no grace');
  setSeatGrace(sim.world, { ...held, amount: grace });
  return sim;
}

/** `men` of the seat's soldiers, each holding one of `foes` enemy ones as his target. */
function clash(sim: Simulation, men: number, foes: number): void {
  const soldiers = (player: number, count: number, hy: number): Entity[] =>
    Array.from({ length: count }, (_, i) => {
      const e = settlerAt(sim, { jobType: SOLDIER, position: positionOfNode(20 + 2 * i, hy) });
      sim.world.add(e, Owner, { player });
      return e;
    });
  const enemies = soldiers(RIVAL, foes, 22);
  soldiers(SEAT, men, 20).forEach((e, i) => {
    sim.world.add(e, Engagement, { repathAt: 0, target: enemies[i % foes] });
  });
}

/** `count` of the seat's soldiers dead at `tick`. */
function loseMen(sim: Simulation, count: number, tick = sim.tick): void {
  for (let i = 0; i < count; i++)
    appendDeathRecord(sim.world, SEAT, {
      tick,
      settler: sim.world.create(),
      tribe: VIKING,
      jobType: SOLDIER,
      kind: 'soldier',
      cause: 'combat',
    });
}

const orders = (sim: Simulation) => riteOrders(sim.world, ctxOf(sim), SEAT);
const { divineCare, goldenAge } = RITES;

describe('riteOrders', () => {
  it('calls Divine Care in a clash of two bands or a dear assault, and in no smaller fight', () => {
    const inFight = (men: number, foes: number, fallen = 0) => {
      const sim = seatWith(divineCare.graceAtTen * 3);
      clash(sim, men, foes);
      loseMen(sim, fallen);
      return orders(sim);
    };
    expect(inFight(CARE_MEN_ENGAGED, CARE_ENEMIES_ENGAGED)).toEqual([CARE]);
    expect(inFight(CARE_MEN_ENGAGED, 1, CARE_MEN_FALLEN)).toEqual([CARE]);
    expect(inFight(CARE_MEN_ENGAGED, CARE_ENEMIES_ENGAGED - 1, CARE_MEN_FALLEN - 1)).not.toContainEqual(CARE);
    expect(inFight(CARE_MEN_ENGAGED - 1, CARE_ENEMIES_ENGAGED, CARE_MEN_FALLEN)).not.toContainEqual(CARE);
  });

  it('keeps Divine Care for a fight that a fair part of its army is in', () => {
    const withIdle = (idle: number) => {
      const sim = seatWith(divineCare.graceAtTen * 10);
      clash(sim, CARE_MEN_ENGAGED, CARE_ENEMIES_ENGAGED);
      for (let i = 0; i < idle; i++) {
        const position = positionOfNode(20 + 2 * i, 80);
        sim.world.add(settlerAt(sim, { jobType: SOLDIER, position }), Owner, { player: SEAT });
      }
      return orders(sim);
    };
    const mostIdle = CARE_MEN_ENGAGED * (CARE_ARMY_PART - 1);
    expect(withIdle(mostIdle)).toEqual([CARE]);
    expect(withIdle(mostIdle + 1)).not.toContainEqual(CARE);
  });

  it('spends its grace on a golden age while no battle is near, else only once it covers both rites', () => {
    const { graceAtTen } = goldenAge;
    const peaceful = seatWith(graceAtTen);
    setPeaceTime(peaceful.world, peaceful.tick, peaceful.tick + 2 * QUIET_TICKS, [SEAT, RIVAL]);
    expect(orders(peaceful)).toEqual([AGE]);

    const later = (sim: Simulation) =>
      riteOrders(sim.world, { ...ctxOf(sim), tick: sim.tick + QUIET_TICKS }, SEAT);
    expect(later(seatWith(graceAtTen))).toEqual([AGE]);

    const warring = seatWith(graceAtTen);
    loseMen(warring, 1, warring.tick + 1);
    expect(later(warring)).toEqual([]);
    const both = seatWith(graceAtTen + divineCare.graceAtTen);
    loseMen(both, 1, both.tick + 1);
    expect(later(both)).toEqual([AGE]);
  });

  it('calls a golden age from a full pool even where both rites cost more than it holds', () => {
    const sim = seatWith(0);
    const held = seatGraceOf(sim.world, SEAT);
    if (held === undefined) throw new Error('setup: the temple gathers no grace');
    const costs = { divineCare: RITES.graceMax - 10, goldenAge: RITES.graceMax };
    setSeatGrace(sim.world, { ...held, amount: RITES.graceMax, costs });
    expect(orders(sim)).toEqual([AGE]);
  });
});
