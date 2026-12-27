import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, Settler, Stockpile } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { towerFireOrders } from '../../../../src/systems/computer-player/military/outfit.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { ctxOf } from '../../../fixtures/context.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

/** Which posted archer a seat sends down for the good that sets his shots alight. */

const VIKING = 1;
const SEAT = 2;
const HQ_TYPE = 1;
const BARRACKS_TYPE = 12;
const TOWER_TYPE = 15;
const BOWMAN = 40;
const FIRE = 91;
const ARCHERS_PER_TOWER = 2;

const base = aiContent();
const content = parseContentSet({
  ...base,
  goods: [...base.goods, { typeId: FIRE, id: 'fire', equip: { category: 'misc', burningShots: true } }],
});

/** A seat with a base storing `fire` units, a barracks and two towers of two posted archers each. */
function walledSeat(fire: number): { sim: Simulation; towers: Entity[]; posted: Map<Entity, Entity> } {
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(96, 64) });
  const place = (type: number, x: number, y: number): Entity => {
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, type, VIKING), x, y, owner: SEAT });
    sim.step();
    const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (placed === undefined) throw new Error(`setup: building ${type} was refused`);
    return placed;
  };
  const hq = place(HQ_TYPE, 20, 20);
  sim.world.add(hq, Stockpile, { amounts: new Map([[FIRE, fire]]) });
  place(BARRACKS_TYPE, 20, 40);
  const towers = [place(TOWER_TYPE, 44, 20), place(TOWER_TYPE, 44, 44)];
  const posted = new Map<Entity, Entity>();
  for (const tower of towers) {
    for (let i = 0; i < ARCHERS_PER_TOWER; i++) {
      const before = new Set(sim.world.query(Settler));
      const at = { x: 34 + 2 * i, y: 32 };
      sim.enqueueSetup({ kind: 'spawnSettler', jobType: BOWMAN, ...at, tribe: VIKING, owner: SEAT });
      sim.step();
      const archer = [...sim.world.query(Settler)].find((e) => !before.has(e));
      if (archer === undefined) throw new Error('setup: an archer was refused');
      sim.enqueueSetup({ kind: 'assignWorker', entity: archer, building: tower, jobPriority: [BOWMAN] });
      posted.set(archer, tower);
    }
  }
  for (let i = 0; i < WALK_IN_TICKS; i++) sim.step();
  return { sim, towers, posted };
}

/** Long enough for the archers to walk to their towers and step inside. */
const WALK_IN_TICKS = 200;

describe('towerFireOrders', () => {
  it('sends one archer at a time, never a second one off the same wall, while a unit lies in store', () => {
    const { sim, towers, posted } = walledSeat(ARCHERS_PER_TOWER);
    const owned = [...sim.world.query(Building)];
    const orders = () => towerFireOrders(sim.world, ctxOf(sim), SEAT, owned);
    const first = orders();
    expect(first).toEqual([
      expect.objectContaining({ kind: 'equipGood', group: 'misc', goodType: FIRE, skipReturn: true }),
    ]);
    for (const order of first) sim.enqueueSetup(order);
    sim.step();
    const sent = [...first, ...orders()].flatMap((o) =>
      o.kind === 'equipGood' ? [posted.get(o.entity)] : [],
    );
    expect(sent).toEqual(towers);
  });

  it('leaves the walls alone without a unit to fetch', () => {
    const { sim } = walledSeat(0);
    expect(towerFireOrders(sim.world, ctxOf(sim), SEAT, [...sim.world.query(Building)])).toEqual([]);
  });
});
