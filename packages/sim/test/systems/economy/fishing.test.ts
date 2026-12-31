import { type ContentSet, GROUND_LAND, GROUND_WATER, parseContentSet } from '@open-northland/data';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addPerson,
  Building,
  Carrying,
  COMPUTER_BONUSES,
  CurrentAtomic,
  DeliveryFlag,
  Equipment,
  type EquipmentSlot,
  FishSwarm,
  FOG_MODE,
  HarvestedBy,
  HaulFlag,
  JobAssignment,
  MISC_EQUIP_SLOTS,
  MoveGoal,
  Owner,
  Position,
  ProductionCounters,
  playerLedger,
  productionCountOf,
  SettlerProgress,
  Stockpile,
  WorkFlag,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, type NodeId, nodeOfPosition, positionOfNode, Simulation } from '../../../src/index.js';
import {
  addFishSwarms,
  FISH_CAST_ATOMIC,
  FISH_CAUGHT_ATOMIC,
  FISH_FAILED_ATOMIC,
  FISH_REPRODUCTION_TICKS,
  FISH_SHORE_SEARCH_RADIUS,
  FISH_SPREAD_RADIUS,
  fishReproductionSystem,
  takeFishNear,
  workplaceShoreSearchRadius,
} from '../../../src/systems/economy/fish.js';
import { syncWorkFlagToJob } from '../../../src/systems/economy/work-flag.js';
import { wearStepOf } from '../../../src/systems/equipment/index.js';
import { EXPERIENCE_MASTERY_XP } from '../../../src/systems/index.js';
import { assignWorker, setProductionCount, unassignWorker } from '../../../src/systems/orders/index.js';
import { CATCH_SIGHT_NODES, FogState } from '../../../src/systems/vision/index.js';
import { placing, standingHouse } from '../../fixtures/buildings.js';
import { computerSeat } from '../../fixtures/computer-seat.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { grassNodeMap, waterColumnMap } from '../../fixtures/terrain.js';

const FISHER = 22;
const OWNER = 0;
const FISH = 122;
const FOOD = 3;
const TOOL_IRON = 12; // the fixture's iron tool: work factor 200

function fishingContent(): ContentSet {
  const base = testContent();
  return {
    ...base,
    goods: [
      ...base.goods,
      {
        typeId: FISH,
        id: 'fish',
        weight: 1,
        atomics: {},
        productionInputs: [],
        classification: { producedOnMap: true, producedInHouse: false, inputGood: false },
      },
    ],
    jobs: [
      ...base.jobs,
      { typeId: FISHER, id: 'fisher', allowedAtomics: [36, 37, 38], forbiddenAtomics: [] },
    ],
    buildings: base.buildings.map((building) =>
      building.typeId === 1
        ? { ...building, workers: [...(building.workers ?? []), { jobType: FISHER, count: 1 }] }
        : building,
    ),
    jobExperience: [
      ...base.jobExperience,
      {
        typeId: 900,
        id: 'fisher_fish',
        jobType: FISHER,
        goodTypes: [FISH],
        experienceFactor: 150,
        baseRepeatCounter: 5,
      },
    ],
  };
}

/** A fisher on the shore of a swarm of `count` fish. */
function fisherBySwarm(count: number): { sim: Simulation; swarm: Entity; fisher: Entity } {
  const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(12, 6) });
  const terrain = sim.terrain;
  if (terrain === undefined) throw new Error('test needs terrain');
  const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count }]);
  if (swarm === undefined) throw new Error('fish swarm did not spawn');
  const shore = sim.world.get(swarm, FishSwarm).shore;
  if (shore === null) throw new Error('fish swarm has no shore');
  const c = terrain.coordsOf(shore);
  return { sim, swarm, fisher: fisherAt(sim, c.x, c.y) };
}

/** The atomics `fisher` plays, each run of one kind once, until he holds a catch. */
function atomicsUntilCatch(sim: Simulation, fisher: Entity): number[] {
  const seen: number[] = [];
  for (let tick = 0; tick < 60 && !sim.world.has(fisher, Carrying); tick++) {
    sim.step();
    const atomic = sim.world.tryGet(fisher, CurrentAtomic)?.atomicId;
    if (atomic !== undefined && seen.at(-1) !== atomic) seen.push(atomic);
  }
  return seen;
}

function fisherAt(sim: Simulation, hx: number, hy: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(hx, hy));
  addPerson(sim.world, e, {
    tribe: 1,
    jobType: FISHER,
    hunger: fx.fromInt(0),
    fatigue: fx.fromInt(0),
    piety: fx.fromInt(0),
    enjoyment: fx.fromInt(0),
  });
  return e;
}

describe('fishing', () => {
  afterEach(() => vi.restoreAllMocks());

  it('plants a movable catch-delivery flag for a land fisher', () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(12, 6) });
    const fisher = fisherAt(sim, 4, 3);
    sim.world.add(fisher, Owner, { player: 0 });

    syncWorkFlagToJob(sim.world, ctxOf(sim), fisher, FISHER);

    const flag = sim.world.get(fisher, WorkFlag).flag;
    expect(sim.world.has(flag, DeliveryFlag)).toBe(true);
    expect(sim.world.has(flag, Position)).toBe(true);

    sim.enqueueSetup({ kind: 'setWorkFlag', entity: fisher, x: 8, y: 3 });
    sim.step();
    expect(nodeOfPosition(sim.world.get(flag, Position).x, sim.world.get(flag, Position).y)).toEqual({
      hx: 8,
      hy: 3,
    });
  });

  it('searches for a shore from his flag, so a flag fisher far from his water walks back to it', () => {
    // The water sits at the west end of a long strip, the fisher at the east end, well past his own
    // 20-node shore search; his flag stands on the swarm's shore.
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(96, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count: 5 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);
    const fisher = fisherAt(sim, 90, 3);
    sim.world.add(fisher, Owner, { player: 0 });
    syncWorkFlagToJob(sim.world, ctxOf(sim), fisher, FISHER);
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: fisher, x: c.x, y: c.y });
    sim.step();

    let cast = false;
    for (let tick = 0; tick < 900 && !cast; tick++) {
      sim.step();
      cast = sim.world.tryGet(fisher, CurrentAtomic)?.atomicId === FISH_CAST_ATOMIC;
    }
    expect(cast).toBe(true);

    // Without a flag the same man searches from his feet and never finds the water.
    const idle = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(96, 6) });
    const idleTerrain = idle.terrain;
    if (idleTerrain === undefined) throw new Error('test needs terrain');
    addFishSwarms(idle.world, idleTerrain, [{ hx: 5, hy: 3, count: 5 }]);
    const stranded = fisherAt(idle, 90, 3);
    for (let tick = 0; tick < 900; tick++) idle.step();
    expect(idle.world.tryGet(stranded, CurrentAtomic)?.atomicId).not.toBe(FISH_CAST_ATOMIC);
    expect(idle.world.has(stranded, MoveGoal)).toBe(false);
  });

  it("retires an HQ-employed fisher's yard flag, banks the catch into the HQ and keeps his post's flag", () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(16, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 8, hy: 3, count: 1 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);

    const hq = sim.world.create();
    sim.world.add(hq, Position, positionOfNode(2, 3));
    sim.world.add(hq, Building, { ...standingHouse(sim.content, 1, 1), built: fx.fromInt(1), level: 0 });
    sim.world.add(hq, Stockpile, { amounts: new Map() });
    sim.world.add(hq, Owner, { player: 0 });

    const fisher = fisherAt(sim, c.x, c.y);
    sim.world.add(fisher, Owner, { player: 0 });
    syncWorkFlagToJob(sim.world, ctxOf(sim), fisher, FISHER);
    const oldFlag = sim.world.get(fisher, WorkFlag).flag;

    assignWorker(sim.world, ctxOf(sim), {
      kind: 'assignWorker',
      entity: fisher,
      building: hq,
      jobPriority: [FISHER],
    });

    expect(sim.world.get(fisher, JobAssignment).workplace).toBe(hq);
    expect(sim.world.has(fisher, WorkFlag)).toBe(false);
    expect(sim.world.isAlive(oldFlag)).toBe(false);

    sim.enqueueSetup({ kind: 'setWorkFlag', entity: fisher, x: 6, y: 3 });
    sim.step();
    expect(sim.world.has(fisher, WorkFlag)).toBe(false);
    const postFlag = sim.world.get(fisher, HaulFlag).flag;

    for (let tick = 0; tick < 500 && (sim.world.get(hq, Stockpile).amounts.get(FOOD) ?? 0) === 0; tick++) {
      sim.step();
    }

    expect(sim.world.has(fisher, Carrying)).toBe(false);
    expect(sim.world.get(hq, Stockpile).amounts.get(FOOD)).toBe(1);

    // Released, he keeps the flag his post took as his yard: the flag is his, not the building's.
    unassignWorker(sim.world, ctxOf(sim), { kind: 'unassignWorker', entity: fisher });
    expect(sim.world.has(fisher, JobAssignment)).toBe(false);
    expect(sim.world.has(fisher, HaulFlag)).toBe(false);
    expect(sim.world.get(fisher, WorkFlag).flag).toBe(postFlag);
  });

  it("searches for a shore from his post's flag, so a posted fisher works far water and banks at his post", () => {
    // The water sits at the west end of a long strip, the HQ and its fisher at the east end, well past
    // his 20-node shore search; the flag his post took stands inland of the swarm's shore, inside that
    // search of it.
    const FLAG_INLAND = 10;
    const run = (
      flagged: boolean,
    ): { shore: NodeId; firstGoal: NodeId | undefined; cast: boolean; banked: number } => {
      const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(96, 6) });
      const terrain = sim.terrain;
      if (terrain === undefined) throw new Error('test needs terrain');
      const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count: 5 }]);
      const shore = swarm === undefined ? null : sim.world.get(swarm, FishSwarm).shore;
      if (shore === null) throw new Error('fish swarm has no shore');
      const hq = sim.world.create();
      sim.world.add(hq, Position, positionOfNode(88, 3));
      sim.world.add(hq, Building, { ...standingHouse(sim.content, 1, 1), built: fx.fromInt(1), level: 0 });
      sim.world.add(hq, Stockpile, { amounts: new Map() });
      sim.world.add(hq, Owner, { player: OWNER });
      const fisher = fisherAt(sim, 90, 3);
      sim.world.add(fisher, Owner, { player: OWNER });
      sim.world.add(fisher, JobAssignment, { workplace: hq });
      const c = terrain.coordsOf(shore);
      if (flagged) sim.enqueueSetup({ kind: 'setWorkFlag', entity: fisher, x: c.x + FLAG_INLAND, y: c.y });
      sim.step();
      const firstGoal = sim.world.tryGet(fisher, MoveGoal)?.cell;
      let cast = false;
      for (let tick = 0; tick < 2000 && (sim.world.get(hq, Stockpile).amounts.get(FOOD) ?? 0) === 0; tick++) {
        sim.step();
        cast ||= sim.world.tryGet(fisher, CurrentAtomic)?.atomicId === FISH_CAST_ATOMIC;
      }
      expect(sim.world.has(fisher, JobAssignment)).toBe(true);
      return { shore, firstGoal, cast, banked: sim.world.get(hq, Stockpile).amounts.get(FOOD) ?? 0 };
    };

    const flagged = run(true);
    // He heads straight for the water his flag marks, not for the flag first.
    expect(flagged.firstGoal).toBe(flagged.shore);
    expect(flagged).toMatchObject({ cast: true, banked: 1 });
    // Without the flag the same man searches from his post and never finds the water.
    expect(run(false)).toMatchObject({ cast: false, banked: 0 });
  });

  it('does not fish while its assigned HQ has no room for another catch', () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(16, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 8, hy: 3, count: 2 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);

    const hq = sim.world.create();
    sim.world.add(hq, Position, positionOfNode(2, 3));
    sim.world.add(hq, Building, { ...standingHouse(sim.content, 1, 1), built: fx.fromInt(1), level: 0 });
    sim.world.add(hq, Stockpile, { amounts: new Map([[FOOD, 150]]) });
    sim.world.add(hq, Owner, { player: 0 });
    const fisher = fisherAt(sim, c.x, c.y);
    sim.world.add(fisher, Owner, { player: 0 });
    assignWorker(sim.world, ctxOf(sim), {
      kind: 'assignWorker',
      entity: fisher,
      building: hq,
      jobPriority: [FISHER],
    });

    for (let tick = 0; tick < 20; tick++) sim.step();

    expect(sim.world.has(fisher, CurrentAtomic)).toBe(false);
    expect(sim.world.has(fisher, Carrying)).toBe(false);
    expect(sim.world.get(fisher, SettlerProgress).experience.get(900)).toBeUndefined();
    expect(sim.world.get(swarm, FishSwarm).count).toBe(2);
  });

  it('runs cast/failure retries, catches one fish, and leaves the swarm depleted', () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(12, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count: 1 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);
    const fisher = fisherAt(sim, c.x, c.y);
    syncWorkFlagToJob(sim.world, ctxOf(sim), fisher, FISHER);

    const seen: number[] = [];
    for (let tick = 0; tick < 60 && !sim.world.has(fisher, Carrying); tick++) {
      sim.step();
      const atomic = sim.world.tryGet(fisher, CurrentAtomic)?.atomicId;
      if (atomic !== undefined && seen.at(-1) !== atomic) seen.push(atomic);
    }

    expect(seen).toEqual([
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_CAUGHT_ATOMIC,
    ]);
    expect(sim.world.get(fisher, Carrying)).toEqual({ goodType: FOOD, amount: 1 });
    expect(sim.world.get(fisher, SettlerProgress).experience.get(900)).toBe(150);
    // Five casts, all a novice needs, teach the whole work as skill too.
    expect(sim.world.get(fisher, SettlerProgress).skill?.get(900)).toBe(150);
    expect(sim.world.get(swarm, FishSwarm).count).toBe(0);

    for (let tick = 0; tick < 100 && sim.world.has(fisher, Carrying); tick++) sim.step();
    const banked = [...sim.world.query(Stockpile)].reduce(
      (sum, entity) => sum + (sim.world.get(entity, Stockpile).amounts.get(FOOD) ?? 0),
      0,
    );
    expect(sim.world.has(fisher, Carrying)).toBe(false);
    expect(banked).toBe(1);
  });

  it("explores around the swarm a catch came from, for the fisher's owner", () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(12, 6) });
    sim.enqueueSetup({ kind: 'setFogMode', mode: FOG_MODE.CLASSIC });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count: 1 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);
    const fisher = fisherAt(sim, c.x, c.y);
    sim.world.add(fisher, Owner, { player: OWNER });
    syncWorkFlagToJob(sim.world, ctxOf(sim), fisher, FISHER);
    const looks = vi.spyOn(FogState.prototype, 'stampSight');
    for (let tick = 0; tick < 60 && !sim.world.has(fisher, Carrying); tick++) sim.step();
    expect(sim.world.has(fisher, Carrying)).toBe(true);
    const catches = looks.mock.calls.filter(([, , , radius]) => radius === CATCH_SIGHT_NODES);
    expect(catches).toEqual([[OWNER, 5 >> 1, 3 >> 1, CATCH_SIGHT_NODES]]);
  });

  it('halves the casts of an all but full fisher, who learns from a catch by the time behind it', () => {
    const { sim, fisher } = fisherBySwarm(1);
    // Room for one more whole catch, so the full does not cut what this one teaches.
    const held = EXPERIENCE_MASTERY_XP - 150;
    setTrackXp(sim.world, fisher, 900, held);

    // Two and a half casts a catch: three for the first one.
    expect(atomicsUntilCatch(sim, fisher)).toEqual([
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_FAILED_ATOMIC,
      FISH_CAST_ATOMIC,
      FISH_CAUGHT_ATOMIC,
    ]);
    expect(sim.world.get(fisher, Carrying)).toEqual({ goodType: FOOD, amount: 1 });
    // The catch counts whole toward the unlocks; the skill takes his three casts against a novice's five,
    // with the way home as long for both.
    const progress = sim.world.get(fisher, SettlerProgress);
    expect(progress.experience.get(900)).toBe(held + 150);
    const learned = (progress.skill?.get(900) ?? 0) - held;
    expect(learned).toBeGreaterThan((150 * 3) / 5);
    expect(learned).toBeLessThan(150);
  });

  it('lands a second fish on every other catch of a full fisher, fetches it and spares the swarm', () => {
    const CATCHES = 4;
    const { sim, swarm, fisher } = fisherBySwarm(CATCHES);
    setTrackXp(sim.world, fisher, 900, EXPERIENCE_MASTERY_XP);
    const landed = () => sim.world.get(swarm, FishSwarm).count;
    const lying = (): number => {
      let units = 0;
      for (const pile of sim.world.query(Stockpile, HarvestedBy))
        units += sim.world.get(pile, Stockpile).amounts.get(FOOD) ?? 0;
      return units;
    };
    const steps: string[] = [];
    let held = false;
    for (let tick = 0; tick < 4_000 && steps.length < 3; tick++) {
      const before = landed();
      sim.step();
      const holds = sim.world.has(fisher, Carrying);
      if (holds && !held) steps.push(landed() < before ? `caught, ${lying()} on the shore` : 'fetched');
      held = holds;
    }
    expect(steps).toEqual(['caught, 0 on the shore', 'caught, 1 on the shore', 'fetched']);
    expect(landed()).toBe(CATCHES - 2);
  });

  it('lands a second fish for the novice of an extreme computer by its level', () => {
    const CATCHES = 4;
    const { sim, swarm, fisher } = fisherBySwarm(CATCHES);
    computerSeat(sim, OWNER, 'extreme');
    sim.world.add(fisher, Owner, { player: OWNER });
    for (let tick = 0; tick < 8_000 && sim.world.get(swarm, FishSwarm).count > 0; tick++) sim.step();
    expect(sim.world.get(swarm, FishSwarm).count).toBe(0);
    const extra = Math.floor((CATCHES * COMPUTER_BONUSES.extreme.outputPct) / 100);
    expect(playerLedger(sim.world, OWNER).goodsProduced.get(FOOD)).toBe(CATCHES + extra);
  });

  it('counts the second fish off his counter, and fetches it with the counter spent', () => {
    const { sim, fisher } = fisherBySwarm(3);
    sim.world.add(fisher, Owner, { player: OWNER });
    setTrackXp(sim.world, fisher, 900, EXPERIENCE_MASTERY_XP);
    setProductionCount(sim.world, ctxOf(sim), {
      kind: 'setProductionCount',
      entity: fisher,
      goodType: FISH,
      count: 3,
    });
    // Two catches and the fish that comes with the second.
    let loads = 0;
    let held = false;
    for (let tick = 0; tick < 6_000; tick++) {
      sim.step();
      const holds = sim.world.has(fisher, Carrying);
      if (holds && !held) loads++;
      held = holds;
    }
    expect(loads).toBe(3);
    expect([...sim.world.query(HarvestedBy)]).toHaveLength(0);
  });

  it('fishes only while its counter for the raw fish is at least one, and a catch spends one', () => {
    const sim = new Simulation({ seed: 4, content: fishingContent(), map: grassNodeMap(12, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 5, hy: 3, count: 2 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const shore = sim.world.get(swarm, FishSwarm).shore;
    if (shore === null) throw new Error('fish swarm has no shore');
    const c = terrain.coordsOf(shore);
    const fisher = fisherAt(sim, c.x, c.y);
    sim.world.add(fisher, Owner, { player: 0 });
    setTrackXp(sim.world, fisher, 900, EXPERIENCE_MASTERY_XP); // one cast per catch
    const setCount = (count: number): void =>
      setProductionCount(sim.world, ctxOf(sim), {
        kind: 'setProductionCount',
        entity: fisher,
        goodType: FISH,
        count,
      });

    setCount(0);
    for (let tick = 0; tick < 12; tick++) sim.step();
    expect(sim.world.tryGet(fisher, CurrentAtomic)?.atomicId).not.toBe(FISH_CAST_ATOMIC);
    expect(sim.world.get(swarm, FishSwarm).count).toBe(2);
    expect(sim.workStatus(fisher)).toEqual({ kind: 'nothingSelected' });

    setCount(2);
    // Long enough to finish whatever idle clip the stopped fisher took up before it casts again.
    for (let tick = 0; tick < 300 && !sim.world.has(fisher, Carrying); tick++) sim.step();
    expect(sim.world.get(fisher, Carrying)).toEqual({ goodType: FOOD, amount: 1 });
    expect(productionCountOf(sim.world.tryGet(fisher, ProductionCounters), FISH)).toBe(1);
  });

  it('an iron tool halves a novice’s casts and wears one use per cast', () => {
    const { sim, fisher } = fisherBySwarm(1);
    sim.world.add(fisher, Equipment, {
      boots: null,
      tool: { goodType: TOOL_IRON, degreeOfUse: fx.fromInt(0) },
      weapon: null,
      armor: null,
      misc: new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null),
    });

    const casts = atomicsUntilCatch(sim, fisher).filter((atomic) => atomic === FISH_CAST_ATOMIC);
    expect(casts).toHaveLength(3); // two and a half, the first of them rounded up
    const step = wearStepOf(ctxOf(sim), TOOL_IRON);
    expect(sim.world.get(fisher, Equipment).tool?.degreeOfUse).toBe(fx.mul(step, fx.fromInt(3)));
  });

  it("chooses a reachable nearby bank instead of the swarm's single spawn-time shore", () => {
    const waterMap = waterColumnMap(8, 4, 3);
    const map = {
      ...waterMap,
      groundKinds: waterMap.typeIds.map((typeId) => (typeId !== 1 ? GROUND_LAND : GROUND_WATER)),
    };
    const sim = new Simulation({ seed: 4, content: fishingContent(), map });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 6, hy: 3, count: 3 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const spawnShore = sim.world.get(swarm, FishSwarm).shore;
    if (spawnShore === null) throw new Error('fish swarm has no shore');
    expect(terrain.coordsOf(spawnShore).x).toBeLessThan(6); // deterministic spawn fallback picked west bank

    const fisher = fisherAt(sim, 9, 3); // east bank, disconnected from the stored west-bank point
    sim.step();

    const goal = sim.world.get(fisher, MoveGoal).cell;
    expect(terrain.coordsOf(goal)).toEqual({ x: 8, y: 3 });
  });

  /** A grass strip west of open water, a swarm just off the bank, and `fishers` owned men on one inland
   *  node, each with his flag there. */
  function crowdedBank(
    fishers: number,
    height: number,
  ): { sim: Simulation; men: Entity[]; at: (e: Entity) => string } {
    const width = 16;
    const bank = 8;
    const kinds = Array.from({ length: width * height }, (_, n) => (n % width < bank ? 0 : 1));
    const map = {
      resolution: 'half-cell' as const,
      width,
      height,
      typeIds: kinds,
      groundKinds: kinds.map((water) => (water === 1 ? GROUND_WATER : GROUND_LAND)),
      waterContinents: kinds,
    };
    const sim = new Simulation({ seed: 4, content: fishingContent(), map });
    if (sim.terrain === undefined) throw new Error('test needs terrain');
    addFishSwarms(sim.world, sim.terrain, [{ hx: bank + 2, hy: height >> 1, count: 30 }]);
    const men = Array.from({ length: fishers }, () => {
      const e = fisherAt(sim, 4, height >> 1);
      sim.world.add(e, Owner, { player: OWNER });
      syncWorkFlagToJob(sim.world, ctxOf(sim), e, FISHER);
      return e;
    });
    const at = (e: Entity): string => {
      const p = sim.world.get(e, Position);
      const node = nodeOfPosition(p.x, p.y);
      return `${node.hx},${node.hy}`;
    };
    return { sim, men, at };
  }

  const fishes = (sim: Simulation, e: Entity): boolean =>
    sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'fish';

  it('fishes one man to a shore node, the others beside him, through trip after trip', () => {
    const { sim, men, at } = crowdedBank(3, 12);
    let mostAtOnce = 0;
    for (let tick = 0; tick < 1200; tick++) {
      sim.step();
      const stands = men.filter((man) => fishes(sim, man)).map(at);
      expect(new Set(stands).size, `tick ${tick}: ${stands.join(' ')}`).toBe(stands.length);
      mostAtOnce = Math.max(mostAtOnce, stands.length);
    }
    expect(mostAtOnce).toBe(men.length);
  });

  it('waits for the one shore node while another man fishes from it, then takes it over', () => {
    const { sim, men, at } = crowdedBank(2, 1);
    const turns: Entity[] = [];
    for (let tick = 0; tick < 1200 && new Set(turns).size < men.length; tick++) {
      sim.step();
      const fishing = men.filter((man) => fishes(sim, man));
      expect(fishing.length).toBeLessThanOrEqual(1);
      for (const man of fishing) {
        expect(at(man)).toBe('7,0');
        if (turns.at(-1) !== man) turns.push(man);
      }
    }
    expect(new Set(turns).size).toBe(men.length);
  });

  it('fishes beside a man who only stands on the one shore node', () => {
    const { sim, men, at } = crowdedBank(2, 1);
    const [fisher, bystander] = men;
    if (fisher === undefined || bystander === undefined) throw new Error('test needs two men');
    sim.world.add(bystander, Position, positionOfNode(7, 0));
    sim.enqueueSetup({ kind: 'setWorkFlag', entity: bystander, x: 7, y: 0 });
    setProductionCount(sim.world, ctxOf(sim), {
      kind: 'setProductionCount',
      entity: bystander,
      goodType: FISH,
      count: 0,
    });
    for (let tick = 0; tick < 300 && !fishes(sim, fisher); tick++) sim.step();
    expect(fishes(sim, fisher)).toBe(true);
    expect([at(fisher), at(bystander)]).toEqual(['7,0', '7,0']);
  });

  it('fishes where he stands when a shore nearer his flag is free as well', () => {
    const {
      sim,
      men: [man],
    } = crowdedBank(1, 12);
    if (man === undefined) throw new Error('test needs a fisher');
    const farther = positionOfNode(7, 9);
    sim.world.add(man, Position, farther);
    sim.step();
    expect(sim.world.has(man, MoveGoal)).toBe(false);
    expect(fishes(sim, man)).toBe(true);
  });

  it('uses the selected water continent and excludes a swarm exactly 20 nodes from its edge', () => {
    const width = 30;
    const height = 6;
    const typeIds = new Array<number>(width * height).fill(0);
    const groundKinds = new Array<number>(width * height).fill(GROUND_LAND);
    const waterContinents = new Array<number>(width * height).fill(1);
    for (let y = 0; y < height; y++) {
      for (let x = 2; x < width; x++) {
        const node = y * width + x;
        typeIds[node] = 1;
        groundKinds[node] = GROUND_WATER;
        waterContinents[node] = 7;
      }
    }
    // The map numbers one node beside the fisher's water point as another water.
    waterContinents[3 * width + 3] = 8;
    const map = { resolution: 'half-cell' as const, width, height, typeIds, groundKinds, waterContinents };

    const atBoundary = new Simulation({ seed: 4, content: fishingContent(), map });
    const terrain = atBoundary.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    addFishSwarms(atBoundary.world, terrain, [{ hx: 22, hy: 3, count: 2 }]);
    const blocked = fisherAt(atBoundary, 1, 3);
    atBoundary.step();
    expect(atBoundary.world.has(blocked, CurrentAtomic)).toBe(false);

    const inside = new Simulation({ seed: 4, content: fishingContent(), map });
    const insideTerrain = inside.terrain;
    if (insideTerrain === undefined) throw new Error('test needs terrain');
    const [matching, otherWater] = addFishSwarms(inside.world, insideTerrain, [
      { hx: 21, hy: 3, count: 2 },
      { hx: 3, hy: 3, count: 2 },
    ]);
    if (matching === undefined || otherWater === undefined) throw new Error('fish swarms did not spawn');
    const allowed = fisherAt(inside, 1, 3);
    inside.step();
    const effect = inside.world.get(allowed, CurrentAtomic).effect;
    expect(effect).toMatchObject({ kind: 'fish', swarm: matching });
    expect(effect).not.toMatchObject({ swarm: otherWater });
    if (effect.kind !== 'fish') throw new Error('expected fishing atomic');
    expect(insideTerrain.coordsOf(effect.water)).toEqual({ x: 2, y: 3 });
  });

  it('does not fall back to an arbitrary land point when a real map has no valid water edge', () => {
    const waterMap = waterColumnMap(8, 4, 3);
    const map = { ...waterMap, groundKinds: waterMap.typeIds.map(() => GROUND_LAND) };
    const sim = new Simulation({ seed: 4, content: fishingContent(), map });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [swarm] = addFishSwarms(sim.world, terrain, [{ hx: 6, hy: 3, count: 3 }]);
    if (swarm === undefined) throw new Error('fish swarm did not spawn');
    const fisher = fisherAt(sim, 9, 3);

    sim.step();

    expect(sim.world.has(fisher, MoveGoal)).toBe(false);
    expect(sim.world.has(fisher, CurrentAtomic)).toBe(false);
  });

  it('grows a nonempty, nonfull swarm on the 2160-tick cadence', () => {
    const sim = new Simulation({ seed: 1, content: fishingContent(), map: grassNodeMap(12, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const swarms = addFishSwarms(sim.world, terrain, [
      { hx: 2, hy: 2, count: 0 },
      { hx: 5, hy: 2, count: 2 },
      { hx: 8, hy: 2, count: 29 },
    ]);
    // Empty authored slots are intentionally not materialized.
    expect(swarms).toHaveLength(2);
    fishReproductionSystem(sim.world, { ...ctxOf(sim), tick: 2159 });
    expect(swarms.map((e) => sim.world.get(e, FishSwarm).count)).toEqual([2, 29]);
    fishReproductionSystem(sim.world, { ...ctxOf(sim), tick: 2160 });
    expect(swarms.map((e) => sim.world.get(e, FishSwarm).count)).toEqual([3, 30]);
  });

  it('has a full swarm feed its nearest nonfull swarm on the same water, an emptied one included', () => {
    const width = 48;
    const height = 6;
    const waterContinents = new Array<number>(width * height).fill(1);
    waterContinents[2 * width + 22] = 2;
    const map = { ...grassNodeMap(width, height), waterContinents };
    const sim = new Simulation({ seed: 1, content: fishingContent(), map });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [full, emptied, nearerElsewhere, farther] = addFishSwarms(sim.world, terrain, [
      { hx: 20, hy: 2, count: 30 },
      { hx: 24, hy: 2, count: 5 },
      { hx: 22, hy: 2, count: 5 },
      { hx: 14, hy: 2, count: 5 },
    ]);
    if (full === undefined || emptied === undefined || nearerElsewhere === undefined || farther === undefined)
      throw new Error('fish swarms did not spawn');
    sim.world.mut(emptied, FishSwarm).count = 0;
    fishReproductionSystem(sim.world, { ...ctxOf(sim), tick: FISH_REPRODUCTION_TICKS });
    // Fed first in the pass, the emptied swarm grows again on its own visit.
    expect([full, emptied, nearerElsewhere, farther].map((e) => sim.world.get(e, FishSwarm).count)).toEqual([
      30, 2, 6, 6,
    ]);
  });

  it(`feeds no swarm ${FISH_SPREAD_RADIUS} map points or more from a full one`, () => {
    const sim = new Simulation({ seed: 1, content: fishingContent(), map: grassNodeMap(48, 6) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [, beyond, within] = addFishSwarms(sim.world, terrain, [
      { hx: 20, hy: 2, count: 30 },
      { hx: 20 + FISH_SPREAD_RADIUS, hy: 2, count: 1 },
      { hx: 20 - FISH_SPREAD_RADIUS + 1, hy: 2, count: 1 },
    ]);
    if (beyond === undefined || within === undefined) throw new Error('fish swarms did not spawn');
    sim.world.mut(beyond, FishSwarm).count = 0;
    sim.world.mut(within, FishSwarm).count = 0;
    fishReproductionSystem(sim.world, { ...ctxOf(sim), tick: FISH_REPRODUCTION_TICKS });
    expect([beyond, within].map((e) => sim.world.get(e, FishSwarm).count)).toEqual([0, 2]);
  });

  it('reselects a nearby nonempty swarm when a planned target was depleted by another fisher', () => {
    const sim = new Simulation({ seed: 1, content: fishingContent(), map: grassNodeMap(20, 8) });
    const terrain = sim.terrain;
    if (terrain === undefined) throw new Error('test needs terrain');
    const [planned, fallback] = addFishSwarms(sim.world, terrain, [
      { hx: 5, hy: 3, count: 1 },
      { hx: 8, hy: 3, count: 2 },
    ]);
    if (planned === undefined || fallback === undefined) throw new Error('fish swarms did not spawn');
    sim.world.mut(planned, FishSwarm).count = 0;
    const shore = sim.world.get(planned, FishSwarm).shore;
    if (shore === null) throw new Error('planned swarm has no shore');
    expect(takeFishNear(sim.world, terrain, shore, sim.world.get(fallback, FishSwarm).continent)).toBe(
      fallback,
    );
    expect(sim.world.get(fallback, FishSwarm).count).toBe(1);
  });
});

describe('workplaceShoreSearchRadius', () => {
  const LODGE = 950;
  const BARE = 951;
  const TRIBE = 1;
  const EVEN_ROW = 10;
  const ODD_ROW = 11;
  /** A door one node east and three rows south of the anchor: an odd row offset, which an odd anchor row
   *  pushes one more node east. */
  const DOOR = { dx: 1, dy: 3 };
  const ANCHOR_ONLY = { blocked: [{ dx: 0, dy: 0 }], familyBody: [], reserved: [], workArea: [] };

  function doorContent(): ContentSet {
    const base = fishingContent();
    const template = base.buildings[0];
    if (template === undefined) throw new Error('the fixture has no building');
    return parseContentSet(
      withLooks({
        ...base,
        buildings: [
          ...base.buildings,
          { ...template, typeId: LODGE, id: 'lodge', footprint: { ...ANCHOR_ONLY, door: DOOR } },
          { ...template, typeId: BARE, id: 'bare', footprint: ANCHOR_ONLY },
        ],
      }),
    );
  }

  it("shrinks the shore search by the door's Manhattan offset from the anchor, row parity included", () => {
    const content = doorContent();
    expect(workplaceShoreSearchRadius(content, placing(content, LODGE, TRIBE), EVEN_ROW)).toBe(
      FISH_SHORE_SEARCH_RADIUS - DOOR.dx - DOOR.dy,
    );
    expect(workplaceShoreSearchRadius(content, placing(content, LODGE, TRIBE), ODD_ROW)).toBe(
      FISH_SHORE_SEARCH_RADIUS - (DOOR.dx + 1) - DOOR.dy,
    );
    expect(workplaceShoreSearchRadius(content, placing(content, BARE, TRIBE), EVEN_ROW)).toBe(
      FISH_SHORE_SEARCH_RADIUS,
    );
  });
});
