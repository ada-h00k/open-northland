import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addPaper,
  discoverTechnology,
  JobAssignment,
  type Paper,
  Settler,
  setStockAmount,
} from '../../../../../src/components/index.js';
import type { Command } from '../../../../../src/core/commands/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import { towerPostOrders } from '../../../../../src/systems/ai-shared/military/defence/posts.js';
import type { DefenceWants } from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import { towerForOrder } from '../../../../../src/systems/computer-player/build-order/towers/nation-towers.js';
import {
  OPENING_DEFENCE,
  seatDefenceWants,
} from '../../../../../src/systems/computer-player/build-order/towers/tower-defence.js';
import {
  type BuildOrderEntry,
  buildOrderModule,
  DEFAULT_BUILD_ORDER,
  orderSteps,
} from '../../../../../src/systems/computer-player/index.js';
import { nationTowers } from '../../../../../src/systems/readviews/index.js';
import { placedType, placing } from '../../../../fixtures/buildings.js';
import {
  LOWER_TOWER_TYPE,
  SINGLE_GARRISON,
  SINGLE_TOWER_ARCHERS,
  SINGLE_TOWER_TYPE,
  singleTowerContent,
  TOP_TOWER_TYPE,
  topTowerContent,
  towerContent,
  UPPER_GARRISON,
  UPPER_TOWER_JOB,
  UPPER_TOWER_TYPE,
} from '../../../../fixtures/single-tower.js';
import {
  aiSim,
  armedContent,
  BOWMAN,
  completeSites,
  ctxOf,
  entityOfBuilding,
  HOME_TYPE,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  oneLine,
  PAST_HQ_DEFENCE_DX,
  placeHq,
  SEAT,
  seatEconomy,
  spawnMen,
  stepStatus,
  VIKING,
  WOOD,
} from '../../support.js';

/** The upper tower's bill, and where a map's tower stands off the seat's home, in rows. */
const LIFT_WOOD = 2;
const TOWER_DY = 8;
const LIFT: BuildOrderEntry = { kind: 'upgrade', building: 'tower_01', count: 1 };

/** The wants of every ring of the default order, the settled and the filled one among them. */
const RING_WANTS = orderSteps(DEFAULT_BUILD_ORDER).flatMap((entry) =>
  entry.kind === 'towerCoverage' ? [entry.defence ?? OPENING_DEFENCE] : [],
);

/** A ring and the upgrades behind it, named by the shared pair as in the default order. */
const towerSteps = (defence = OPENING_DEFENCE): readonly BuildOrderEntry[] => [
  { kind: 'towerCoverage', building: 'tower_00', defence },
  LIFT,
];

/** A seat with a home past its headquarters' defence, which a ring wants a tower for. */
function openSeat(content: ContentSet): Simulation {
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(content, HOME_TYPE, VIKING),
    x: HQ_X + PAST_HQ_DEFENCE_DX,
    y: HQ_Y,
    owner: SEAT,
  });
  sim.step();
  return sim;
}

const contextOf = (sim: Simulation) => ({ ...ctxOf(sim, sim.tick), content: sim.content });

function decide(sim: Simulation, defence?: DefenceWants): readonly Command[] {
  return [...buildOrderModule(oneLine(towerSteps(defence))).run(sim.world, contextOf(sim), SEAT)];
}

const placedOf = (sim: Simulation, defence?: DefenceWants): Extract<Command, { kind: 'placeBuilding' }> => {
  const placed = decide(sim, defence).find((c) => c.kind === 'placeBuilding');
  if (placed?.kind !== 'placeBuilding') throw new Error('the seat raises no tower');
  return placed;
};

describe('the towers of a nation', () => {
  it('are the manned ones it may build, the lowest first', () => {
    const ids = (content: ContentSet) => nationTowers(content, VIKING).map((type) => type.id);
    expect(ids(singleTowerContent())).toEqual(['tower']);
    expect(ids(towerContent())).toEqual(['tower_00', 'tower', 'tower_01']);
  });

  it('stand in for the ones a build order names only where the nation lacks those', () => {
    expect(towerForOrder(singleTowerContent(), VIKING, 'tower_00')?.id).toBe('tower');
    expect(towerForOrder(towerContent(), VIKING, 'tower_00')?.id).toBe('tower_00');
  });
});

describe('a computer seat of a nation with one tower', () => {
  it('covers a home with as many of them as another seat with upper towers, then lifts none', () => {
    for (const { village } of RING_WANTS) {
      const defence = { village, front: village };
      const sim = openSeat(singleTowerContent());
      for (let raised = 0; raised < Math.ceil(village / UPPER_GARRISON); raised++) {
        const placed = placedOf(sim, defence);
        expect(placedType(sim.content, placed)).toBe(SINGLE_TOWER_TYPE);
        sim.enqueueSetup(placed);
        sim.step();
        completeSites(sim);
      }
      expect(decide(sim, defence), `a home wanting ${village}`).toEqual([]);
    }
  });

  it("measures every ring's wants by its own garrison, and leaves them to a nation of the upper tower", () => {
    const wantsOn = (content: ContentSet, wants: DefenceWants) => {
      const sim = openSeat(content);
      return seatDefenceWants(sim.world, contextOf(sim), SEAT, wants);
    };
    const share = (want: number) => Math.ceil((want * SINGLE_GARRISON) / UPPER_GARRISON);
    for (const wants of RING_WANTS) {
      expect(wantsOn(towerContent(), wants)).toEqual(wants);
      expect(wantsOn(topTowerContent(), wants), 'a level above the upper tower').toEqual(wants);
      expect(wantsOn(singleTowerContent(), wants)).toEqual({
        village: share(wants.village),
        front: share(wants.front),
      });
    }
  });

  it('lifts a kept tower its map gave it once its archers need the posts, and learns nothing for the tier without one', () => {
    const sim = openSeat(singleTowerContent(armedContent()));
    seatEconomy(sim, 'standard');
    discoverTechnology(sim.world, SEAT, VIKING, 'job', UPPER_TOWER_JOB);
    expect(stepStatus(sim, LIFT, contextOf(sim))).toBe('skip');
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, LOWER_TOWER_TYPE, VIKING),
      x: HQ_X + PAST_HQ_DEFENCE_DX,
      y: HQ_Y + TOWER_DY,
      owner: SEAT,
      force: true,
    });
    sim.step();
    setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), WOOD, LIFT_WOOD);
    const tower = entityOfBuilding(sim, LOWER_TOWER_TYPE);
    expect(stepStatus(sim, LIFT, contextOf(sim))).toBe('unmet');
    spawnMen(sim, SINGLE_TOWER_ARCHERS + 1, BOWMAN);
    sim.step();
    expect(decide(sim)).toContainEqual({
      kind: 'upgradeBuilding',
      building: tower,
      target: UPPER_TOWER_TYPE,
    });
  });

  it('leaves the towers of another nation as they were', () => {
    const sim = openSeat(towerContent());
    expect([LOWER_TOWER_TYPE, UPPER_TOWER_TYPE]).toContain(placedType(sim.content, placedOf(sim)));
  });

  it('spends a paper for a kept tower where it would raise the other', () => {
    const paper: Paper = { kind: 'placeHouse', param: UPPER_TOWER_TYPE };
    const sim = openSeat(singleTowerContent());
    addPaper(sim.world, SEAT, paper);
    const placed = placedOf(sim);
    expect(placedType(sim.content, placed)).toBe(UPPER_TOWER_TYPE);
    expect(placed.paper).toEqual(paper);
    sim.enqueueSetup(placed);
    sim.step();
    expect(() => entityOfBuilding(sim, UPPER_TOWER_TYPE)).not.toThrow();
  });

  it('mans every post of the tower when its plan asks for all of them', () => {
    const sim = openSeat(singleTowerContent(armedContent()));
    sim.enqueueSetup(placedOf(sim));
    sim.step();
    completeSites(sim);
    spawnMen(sim, SINGLE_TOWER_ARCHERS + 1, BOWMAN);
    sim.step();
    const tower = entityOfBuilding(sim, SINGLE_TOWER_TYPE);
    const ctx = contextOf(sim);
    if (ctx.terrain === undefined) throw new Error('setup: the seat stands on a map');
    const { commands } = towerPostOrders(
      sim.world,
      ctx,
      ctx.terrain,
      homeBuildings(sim.world, ctx, SEAT),
      [...sim.world.query(Settler)],
      'computer-player',
      'every post',
      () => [],
    );
    expect(commands).toHaveLength(SINGLE_TOWER_ARCHERS);
    for (const command of commands) sim.enqueueSetup(command);
    sim.step();
    const crew = [...sim.world.query(JobAssignment)].filter(
      (e) => sim.world.get(e, JobAssignment).workplace === tower,
    );
    expect(crew).toHaveLength(SINGLE_TOWER_ARCHERS);
  });
});

describe('the building papers of a seat where one nation raises a tower above the shared pair', () => {
  const ANY: Paper = { kind: 'placeAny', param: 0 };
  const UPPER: Paper = { kind: 'placeHouse', param: UPPER_TOWER_TYPE };

  /** Two towers on the far side of the headquarters open the higher tiers to the next one ({@link upperTowerPays}). */
  const TOWERS_BEHIND_DX = 12;
  const PLENTY_OF_WOOD = 99;

  /** The level above the upper tower as another nation's: the seat's may not build it and has no look of it. */
  function othersTopTower(): ContentSet {
    const content = topTowerContent();
    const own = content.tribes.find((tribe) => tribe.typeId === VIKING);
    const permissions = {
      job: content.jobs.map((job) => job.typeId),
      good: content.goods.map((good) => good.typeId),
      house: content.buildings.map((b) => b.typeId).filter((type) => type !== TOP_TOWER_TYPE),
    };
    return parseContentSet({
      ...content,
      tribes: content.tribes.map((tribe) => (tribe === own ? { ...tribe, permissions } : tribe)),
      buildingLooks: content.buildingLooks.filter(
        (look) => look.set !== own?.buildingSet || look.typeId !== TOP_TOWER_TYPE,
      ),
    });
  }

  function placedWith(content: ContentSet, papers: readonly Paper[]) {
    const sim = openSeat(content);
    for (const row of [-TOWER_DY, TOWER_DY])
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(content, LOWER_TOWER_TYPE, VIKING),
        x: HQ_X - TOWERS_BEHIND_DX,
        y: HQ_Y + row,
        owner: SEAT,
      });
    sim.step();
    setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), WOOD, PLENTY_OF_WOOD);
    for (const paper of papers) addPaper(sim.world, SEAT, paper);
    const placed = placedOf(sim);
    return { type: placedType(sim.content, placed), paper: placed.paper };
  }

  it('spends an any-building paper on the highest tower the seat can raise itself', () => {
    expect(placedWith(othersTopTower(), [ANY])).toEqual({ type: UPPER_TOWER_TYPE, paper: ANY });
    expect(placedWith(topTowerContent(), [ANY])).toEqual({ type: TOP_TOWER_TYPE, paper: ANY });
  });

  it('spends a paper for the upper tower where the seat would raise the level above it', () => {
    expect(placedWith(topTowerContent(), []).type).toBe(TOP_TOWER_TYPE);
    expect(placedWith(topTowerContent(), [UPPER, ANY])).toEqual({ type: UPPER_TOWER_TYPE, paper: UPPER });
  });
});
