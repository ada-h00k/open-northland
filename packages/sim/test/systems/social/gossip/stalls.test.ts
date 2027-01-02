import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Chat,
  CurrentAtomic,
  MoveGoal,
  Stranded,
  stampMissionBehaviour,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import type { NodeId } from '../../../../src/nav/terrain/index.js';
import { entityNode } from '../../../../src/systems/spatial/nodes.js';
import { ctxOf } from '../../../fixtures/context.js';
import { waterRowMap } from '../../../fixtures/terrain.js';
import { grassMap, settlerAt, WOOD } from '../../economy/production/producer-supply/support.js';
import { OPERATOR } from '../../economy/production/utility-content.js';
import {
  AT_STALLS_NODES,
  FAR,
  MAP_HEIGHT,
  MAP_WIDTH,
  MARKET,
  MARKET_X,
  MARKET_Y,
  MERCHANTS,
  marketContent,
  offDoor,
  order,
  owned,
  PLANK,
  STALL,
  STALL_FOOTPRINT,
  TRADING_TICKS,
  town,
  tradeValueOf,
} from '../../market/support.js';

describe('a market with nothing to sell', () => {
  it('keeps its merchants strolling in front of the house, each on a stretch of his own', () => {
    const place = town({ merchants: MERCHANTS, porter: false });
    const { sim, bazaar, merchants } = place;
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    sim.run(TRADING_TICKS / 10);
    const spots = merchants.map(() => new Set<number>());
    for (let t = 0; t < TRADING_TICKS / 2; t++) {
      sim.step();
      merchants.forEach((e, i) => {
        if (sim.world.has(e, CurrentAtomic) || sim.world.has(e, Chat) || sim.world.has(e, MoveGoal)) return;
        spots[i]?.add(entityNode(sim.world, terrain, e));
      });
    }
    const door = terrain.yOf(entityNode(sim.world, terrain, bazaar));
    for (const own of spots) {
      expect(own.size).toBeGreaterThan(1);
      for (const node of own) expect(terrain.yOf(node as NodeId)).toBeGreaterThan(door);
    }
    const all = spots.flatMap((own) => [...own]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('has its merchant talk from behind the stall with customers before it', () => {
    const place = town({
      porter: false,
      map: grassMap(MAP_WIDTH, 2 * MAP_HEIGHT),
      content: marketContent(STALL_FOOTPRINT),
    });
    const { sim, bazaar, merchants } = place;
    const { terrain } = ctxOf(sim);
    if (terrain === undefined) throw new Error('no terrain in the fixture');
    for (let i = 0; i < 8; i++) owned(sim, settlerAt(sim, MARKET_X + 4 + i, MARKET_Y + 4, OPERATOR));
    order(place, PLANK, 'buy');
    const [stallRow = 0] = STALL.map(({ dy }) => terrain.yOf(entityNode(sim.world, terrain, bazaar)) + dy);
    const rowOf = (e: Entity): number => terrain.yOf(entityNode(sim.world, terrain, e));
    let deals = 0;
    for (let t = 0; t < 4 * TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants) {
        const chat = sim.world.tryGet(e, Chat);
        if (chat?.kind !== 'deal' || !chat.talking) continue;
        deals++;
        expect(rowOf(e)).toBeLessThan(stallRow);
        expect(rowOf(chat.partner)).toBeGreaterThan(stallRow);
      }
    }
    expect(deals).toBeGreaterThan(0);
  });

  it.each([
    ['through the ground in front of it', MARKET_Y + 2],
    ['right before its door', MARKET_Y + 1],
  ])('trades on its own side of a bar %s, open only far away', (_, row) => {
    const WIDE = 60;
    const place = town({
      merchants: MERCHANTS,
      porter: false,
      map: waterRowMap(WIDE, 2 * MAP_HEIGHT, row, 2),
    });
    const { sim, merchants } = place;
    for (let i = 0; i < 4; i++) owned(sim, settlerAt(sim, FAR - i, 0, OPERATOR));
    order(place, PLANK, 'buy');
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants) {
        expect(sim.world.has(e, Stranded)).toBe(false);
        expect(offDoor(place, e)).toBeLessThanOrEqual(2 * AT_STALLS_NODES);
      }
    }
    expect(tradeValueOf(place)).toBeGreaterThanOrEqual(4 * MARKET.talkValue);
  });

  it('trades nowhere but by the house when people crowd all the ground in front of it', () => {
    const place = town({ merchants: MERCHANTS, wood: 60 });
    const { sim, merchants } = place;
    for (let x = MARKET_X - 3; x <= MARKET_X + 3; x++)
      for (let y = MARKET_Y; y < MAP_HEIGHT; y++) {
        const parked = owned(sim, settlerAt(sim, x, y, OPERATOR));
        stampMissionBehaviour(sim.world, parked, MISSION_BEHAVIOUR.DOES_NOT_WORK);
      }
    for (let i = 0; i < 6; i++) owned(sim, settlerAt(sim, FAR - i, MARKET_Y, OPERATOR));
    order(place, WOOD, 'sell');
    for (let t = 0; t < TRADING_TICKS; t++) {
      sim.step();
      for (const e of merchants)
        if (sim.world.tryGet(e, Chat)?.kind === 'deal')
          expect(offDoor(place, e)).toBeLessThanOrEqual(2 * AT_STALLS_NODES);
    }
  });
});
