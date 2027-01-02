import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Building,
  EquipOrder,
  Health,
  Owner,
  Position,
  Stance,
  Stockpile,
  setMissionBehaviour,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, ONE, playerCommand, type Simulation } from '../../../src/index.js';
import { MILITARY_MODE, type MilitaryMode } from '../../../src/systems/readviews/index.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { armedContent, armSoldier } from '../../fixtures/content/armed.js';
import { needsOf, setNeeds } from '../../fixtures/settler.js';
import { VIKING } from '../settlers/drives/gatherer-flag/support.js';
import {
  CARRIER,
  CROSSING_TICKS,
  EAST,
  inZone,
  MID_ROW,
  newSim,
  nodeAtTile,
  PLAYER,
  paint,
  person,
  soldierJob,
  standingNode,
  WEST,
  ZONE_RADIUS,
  ZONE_TILE,
} from './support.js';

const ENEMY = 1;
/** The fixture's headquarters, which stores food. */
const LARDER = 1;
const FOOD = 3;
const SHOES = 8;
/** Over the level at which a soldier goes to eat unbidden, and under it. */
const HUNGRY = fx.div(fx.fromInt(9), fx.fromInt(10));
const PECKISH = fx.div(ONE, fx.fromInt(4));
const HITPOINTS = 2000;
/** Time for the assistant to hand out an errand and the soldier to set out on it. */
const ERRAND_TICKS = 30;
/** Time for whom the zone binds to walk out of it. */
const WALK_OUT_TICKS = 200;

function soldierAt(sim: Simulation, x: number, mode: MilitaryMode = MILITARY_MODE.DEFEND): Entity {
  const e = person(sim, soldierJob(sim), x, MID_ROW);
  sim.world.add(e, Health, { hitpoints: HITPOINTS, max: HITPOINTS });
  sim.world.add(e, Stance, { mode, anchorCell: standingNode(sim, e) });
  return e;
}

/** A carrier of the other side's, of no danger to anyone. */
function enemyAt(sim: Simulation, x: number, hitpoints: number): void {
  const e = person(sim, CARRIER, x, MID_ROW);
  sim.world.mut(e, Owner).player = ENEMY;
  sim.world.add(e, Health, { hitpoints, max: HITPOINTS });
  sim.world.add(e, Stance, { mode: MILITARY_MODE.IGNORE, anchorCell: null });
}

function larderAt(sim: Simulation, x: number): void {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(MID_ROW) });
  sim.world.add(e, Building, { ...standingHouse(sim.content, LARDER, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Stockpile, { amounts: new Map([[FOOD, 1]]) });
  sim.world.add(e, Owner, { player: PLAYER });
}

describe('fighters and the forbidden zone', () => {
  it.each<[string, (sim: Simulation) => Entity]>([
    [
      'after an enemy',
      (sim) => {
        enemyAt(sim, ZONE_TILE + ZONE_RADIUS + 1, 1);
        const soldier = soldierAt(sim, ZONE_TILE - ZONE_RADIUS - 1, MILITARY_MODE.ATTACK);
        armSoldier(sim.world, soldier);
        return soldier;
      },
    ],
    [
      'back to his post',
      (sim) => {
        // A guard keeps to his post while there is an enemy on the map.
        enemyAt(sim, 0, HITPOINTS);
        const soldier = soldierAt(sim, WEST);
        armSoldier(sim.world, soldier);
        sim.world.mut(soldier, Stance).anchorCell = nodeAtTile(sim, EAST, MID_ROW);
        return soldier;
      },
    ],
    [
      'to food',
      (sim) => {
        larderAt(sim, EAST);
        const soldier = soldierAt(sim, WEST);
        setNeeds(sim, soldier, { hunger: HUNGRY });
        return soldier;
      },
    ],
  ])('crosses the zone %s exactly as if there were none', (_errand, scene) => {
    const walk = (painted: boolean) => {
      const sim = newSim(armedContent());
      const soldier = scene(sim);
      if (painted) paint(sim, [[ZONE_TILE, MID_ROW]]);
      else sim.step();
      const nodes: number[] = [];
      let inside = 0;
      for (let t = 0; t < CROSSING_TICKS; t++) {
        sim.step();
        nodes.push(standingNode(sim, soldier));
        if (inZone(sim, soldier)) inside++;
      }
      return { nodes, inside };
    };
    const crossed = walk(true);
    expect(crossed.inside).toBeGreaterThan(0);
    expect(crossed.nodes).toEqual(walk(false).nodes);
  });

  it("sends a soldier ordered to eat to the food inside at once, off an errand of the assistant's too", () => {
    /** Ticks from the order to the meal, the order given {@link ERRAND_TICKS} in. */
    const ticksToMeal = (granted: boolean): number => {
      const sim = newSim(armedContent());
      larderAt(sim, ZONE_TILE);
      const soldier = soldierAt(sim, WEST);
      setNeeds(sim, soldier, { hunger: PECKISH });
      const boots = sim.world.create();
      sim.world.add(boots, Position, { x: fx.fromInt(1), y: fx.fromInt(MID_ROW) });
      sim.world.add(boots, Stockpile, { amounts: new Map([[SHOES, 1]]) });
      paint(sim, [[ZONE_TILE, MID_ROW]]);
      if (granted) {
        sim.enqueueSetup({
          kind: 'setAssistantGrant',
          player: PLAYER,
          goodType: SHOES,
          enabled: true,
          units: 1,
        });
      }
      sim.run(ERRAND_TICKS);
      expect(sim.world.has(soldier, EquipOrder)).toBe(granted);
      sim.enqueue(playerCommand(PLAYER, { kind: 'orderNeed', entity: soldier, need: 'hunger' }));
      for (let t = 1; t <= CROSSING_TICKS; t++) {
        sim.step();
        if (needsOf(sim, soldier).hunger < PECKISH) return t;
      }
      return Number.POSITIVE_INFINITY;
    };
    const without = ticksToMeal(false);
    const withErrand = ticksToMeal(true);
    // No later than the way he had gone toward the boots, and back.
    expect(withErrand).toBeLessThanOrEqual(without + 2 * ERRAND_TICKS);
  });
});

describe('whom the forbidden zone does not bind', () => {
  it('leaves a man a script holds standing where he is when it is painted over him', () => {
    const sim = newSim(armedContent());
    const held = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    setMissionBehaviour(
      sim.world,
      held,
      MISSION_BEHAVIOUR.DOES_NOT_WORK | MISSION_BEHAVIOUR.NOT_CONTROLLABLE,
      true,
    );
    const post = standingNode(sim, held);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    for (let t = 0; t < WALK_OUT_TICKS; t++) {
      sim.step();
      expect(standingNode(sim, held)).toBe(post);
    }
  });

  it('frees the people of a seat a computer takes over, and binds them again once a player has it back', () => {
    const sim = newSim(armedContent());
    const e = person(sim, CARRIER, ZONE_TILE, MID_ROW);
    const setComputerSeat = (enabled: boolean): void =>
      sim.enqueueSetup({
        kind: 'setAiControl',
        player: PLAYER,
        enabled,
        computerEnabled: false,
        mapAiEnabled: false,
      });
    setComputerSeat(true);
    paint(sim, [[ZONE_TILE, MID_ROW]]);
    sim.run(WALK_OUT_TICKS);
    expect(standingNode(sim, e)).toBe(nodeAtTile(sim, ZONE_TILE, MID_ROW));
    setComputerSeat(false);
    sim.run(WALK_OUT_TICKS);
    expect(inZone(sim, e)).toBe(false);
  });
});
