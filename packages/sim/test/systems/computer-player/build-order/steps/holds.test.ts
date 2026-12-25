import { parseContentSet } from '@open-northland/data';
import { describe, expect, it, vi } from 'vitest';
import { aiControlEntity, ComputerStrategy, StalledPlacements } from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { ownedBuildings } from '../../../../../src/systems/ai-shared/seat-roster.js';
import { MATERIAL_TIERS_DUE } from '../../../../../src/systems/computer-player/build-order/order/default-order.js';
import {
  type BuildOrder,
  type BuildOrderEntry,
  stepKey,
} from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import { stepHeld } from '../../../../../src/systems/computer-player/build-order/steps/holds.js';
import { decisionMemo } from '../../../../../src/systems/computer-player/build-order/steps/memo.js';
import { lineStatuses } from '../../../../../src/systems/computer-player/build-order/steps/status.js';
import { minutesToTicks } from '../../../../../src/systems/computer-player/game-phase.js';
import { homeStockOf } from '../../../../../src/systems/computer-player/home-stock.js';
import {
  ASSUMED_PEACE_TICKS,
  TOWER_LEAD_TICKS,
} from '../../../../../src/systems/computer-player/military/deadline.js';
import * as seaRoute from '../../../../../src/systems/computer-player/sea-route.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import {
  aiSim,
  ctxOf,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  IRON,
  JOINERY_TYPE,
  makeAiSeat,
  placeResources,
  RESOURCE_SPOTS,
  SEAT,
  VIKING,
} from '../../support.js';

function seat(ironStock = 0, ironOnMap = true): Simulation {
  const sim = aiSim();
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, HQ_TYPE, VIKING),
    x: HQ_X,
    y: HQ_Y,
    owner: SEAT,
    initialGoods: [{ good: IRON, amount: ironStock }],
  });
  if (ironOnMap) placeResources(sim, [RESOURCE_SPOTS.iron]);
  makeAiSeat(sim, SEAT, { houseBuild: false });
  sim.step();
  return sim;
}

function towersDue(leadTicks: number): BuildOrderEntry {
  return { kind: 'towerCoverage', building: 'tower_01', holdUntil: { kind: 'deadline', leadTicks } };
}

function held(sim: Simulation, entry: BuildOrderEntry, order: BuildOrder = oneStep(entry)): boolean {
  const ctx = ctxOf(sim);
  const owned = ownedBuildings(sim.world, SEAT);
  const memo = decisionMemo();
  const statuses = lineStatuses(sim.world, ctx, SEAT, owned, order, memo);
  return stepHeld(sim.world, ctx, SEAT, owned, order, statuses, entry, memo);
}

function oneStep(entry: BuildOrderEntry): BuildOrder {
  return { lines: [{ id: 'military', steps: [entry] }], priority: [] };
}

describe('build order progress', () => {
  it('holds a military step until its lead before the deadline, or until the defence comes first', () => {
    const sim = seat();
    expect(held(sim, towersDue(TOWER_LEAD_TICKS))).toBe(true);
    // A seat outside a lobby peace plans for the assumed one, so a lead that long has come.
    expect(held(sim, towersDue(ASSUMED_PEACE_TICKS))).toBe(false);

    const ended = seat();
    ended.enqueueSetup({ kind: 'setPeaceTime', untilTick: ended.tick, players: [SEAT] });
    ended.step();
    expect(held(ended, towersDue(TOWER_LEAD_TICKS))).toBe(false);

    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no AI seat');
    const strategy = sim.world.mut(carrier, ComputerStrategy);
    strategy.military = { ...strategy.military, posture: 'defend', evidence: ['underAttack'] };
    expect(held(sim, towersDue(TOWER_LEAD_TICKS))).toBe(false);
  });

  it('holds a step until the seat stores the good', () => {
    const entry: BuildOrderEntry = {
      kind: 'place',
      building: 'barracks',
      count: 1,
      holdUntil: { kind: 'stored', good: 'iron', units: 4 },
    };
    expect(held(seat(3), entry)).toBe(true);
    expect(held(seat(4), entry)).toBe(false);
  });

  it('holds a step while the good lies on the shelf of a workshop that works it up', () => {
    const base = aiContent();
    const content = {
      ...base,
      buildings: base.buildings.map((type) =>
        type.typeId === JOINERY_TYPE
          ? { ...type, stock: [{ goodType: IRON, capacity: 10, input: true }] }
          : type,
      ),
    };
    const sim = aiSim(1, content);
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    for (const [type, dx, iron] of [
      [HQ_TYPE, 0, 0],
      [JOINERY_TYPE, 10, 4],
    ] as const)
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(content, type, VIKING),
        x: HQ_X + dx,
        y: HQ_Y,
        owner: SEAT,
        force: true,
        initialGoods: [{ good: IRON, amount: iron }],
      });
    makeAiSeat(sim, SEAT, { houseBuild: false });
    sim.step();
    const entry: BuildOrderEntry = {
      kind: 'place',
      building: 'barracks',
      count: 1,
      holdUntil: { kind: 'stored', good: 'iron', units: 4 },
    };
    const ctx = { ...ctxOf(sim), content };
    expect(homeStockOf(sim.world, ctx, SEAT).units(IRON)).toBe(4);
    const owned = ownedBuildings(sim.world, SEAT);
    const order = oneStep(entry);
    const memo = decisionMemo();
    const statuses = lineStatuses(sim.world, ctx, SEAT, owned, order, memo);
    expect(stepHeld(sim.world, ctx, SEAT, owned, order, statuses, entry, memo)).toBe(true);
  });

  it('holds a step on the ship path only while the seat sails and its defence does not come first', () => {
    const entry: BuildOrderEntry = {
      kind: 'place',
      building: 'barracks',
      count: 1,
      holdUntil: { kind: 'shipPath' },
    };
    const landed = seat();
    expect(held(landed, entry)).toBe(false);

    const sailing = seat();
    vi.spyOn(seaRoute, 'seatNeedsShips').mockReturnValue(true);
    expect(held(sailing, entry)).toBe(true);
    const carrier = aiControlEntity(sailing.world, SEAT);
    if (carrier === null) throw new Error('setup: no AI seat');
    const strategy = sailing.world.mut(carrier, ComputerStrategy);
    strategy.military = { ...strategy.military, posture: 'defend', evidence: ['underAttack'] };
    expect(held(sailing, entry)).toBe(false);
    vi.restoreAllMocks();
  });

  it('lets a step held on a building act once the order can never raise that building', () => {
    const brewery: BuildOrderEntry = {
      kind: 'place',
      building: 'work_brewery',
      count: 1,
      needsResources: ['iron'],
    };
    const after: BuildOrderEntry = {
      kind: 'place',
      building: 'work_well_00',
      count: 1,
      holdUntil: { kind: 'built', building: 'work_brewery' },
    };
    const order: BuildOrder = {
      lines: [
        { id: 'brewery', steps: [brewery] },
        { id: 'coins', steps: [after] },
      ],
      priority: [],
    };
    // With iron on the map the brewery may still come; with none its only step is skipped for good.
    expect(held(seat(), after, order)).toBe(true);
    expect(held(seat(0, false), after, order)).toBe(false);
  });

  describe('the tile and marble tiers hold', () => {
    const TILE = 20;
    const ORNAMENT = 21;
    const base = aiContent();
    // The tiers' goods, and a brewery whose bill takes tiles.
    const content = parseContentSet(
      withLooks({
        ...base,
        goods: [...base.goods, { typeId: TILE, id: 'tile' }, { typeId: ORNAMENT, id: 'ornament' }],
        buildings: base.buildings.map((b) =>
          b.id === 'work_brewery' ? { ...b, construction: [{ goodType: TILE, amount: 1 }] } : b,
        ),
      }),
    );
    const upgrade: BuildOrderEntry = {
      kind: 'upgrade',
      building: 'work_bakery_01',
      count: 1,
      holdUntil: MATERIAL_TIERS_DUE,
    };
    const mill: BuildOrderEntry = { kind: 'place', building: 'work_mill_00', count: 1 };
    const order = (...lines: BuildOrder['lines']): BuildOrder => ({
      lines: [{ id: 'materials', steps: [upgrade] }, ...lines],
      priority: [],
    });
    const tierSeat = (): Simulation => {
      const sim = aiSim(1, content);
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(sim.content, HQ_TYPE, VIKING),
        x: HQ_X,
        y: HQ_Y,
        owner: SEAT,
      });
      makeAiSeat(sim, SEAT, { houseBuild: false });
      sim.step();
      return sim;
    };
    const heldBy = (sim: Simulation, held: BuildOrder, tick = sim.tick): boolean => {
      const ctx = { ...ctxOf(sim, tick), content };
      const owned = ownedBuildings(sim.world, SEAT);
      const memo = decisionMemo();
      const statuses = lineStatuses(sim.world, ctx, SEAT, owned, held, memo);
      return stepHeld(sim.world, ctx, SEAT, owned, held, statuses, upgrade, memo);
    };

    it('holds while a core placement heads its line, ready to place', () => {
      expect(heldBy(tierSeat(), order({ id: 'bread', steps: [mill] }))).toBe(true);
    });

    it('lets go once the clock says so, whatever is still due', () => {
      expect(heldBy(tierSeat(), order({ id: 'bread', steps: [mill] }), minutesToTicks(60))).toBe(false);
    });

    it('lets go while the core placement waits out a failed spot search', () => {
      const sim = tierSeat();
      const carrier = aiControlEntity(sim.world, SEAT);
      if (carrier === null) throw new Error('setup: no AI seat');
      sim.world.add(carrier, StalledPlacements, {
        retryTicks: new Map([[stepKey('bread', 0), sim.tick + 1]]),
        holding: new Map(),
      });
      expect(heldBy(sim, order({ id: 'bread', steps: [mill] }))).toBe(false);
    });
  });
});
