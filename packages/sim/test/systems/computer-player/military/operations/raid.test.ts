import { describe, expect, it } from 'vitest';
import {
  AiControl,
  aiControlEntity,
  Building,
  type ComputerDifficulty,
  ComputerOperations,
  ComputerStrategy,
  computerModuleEnables,
  DefenceMode,
  type EconomicArchetype,
  FOG_MODE,
  Health,
  type MilitaryPlan,
  type MilitaryPosture,
  markPlayerDead,
  OPERATION_KINDS,
  type OperationKind,
  Owner,
  Position,
  Settler,
  Stance,
  setMatchParticipants,
  WaveMarch,
} from '../../../../../src/components/index.js';
import { CommandQueue } from '../../../../../src/core/command-queue.js';
import { PersonalNames } from '../../../../../src/core/personal-names.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import {
  EventBuffer,
  exportSaveGame,
  parseSaveGame,
  Rng,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
} from '../../../../../src/index.js';
import {
  type HalfCellNode,
  hexDistance,
  nodeOfPosition,
  positionOfNode,
} from '../../../../../src/nav/halfcell.js';
import {
  COMPUTER_DECISION_INTERVAL_TICKS,
  moduleBeatDue,
} from '../../../../../src/systems/ai-shared/cadence.js';
import {
  ALARM_MARGIN_NODES,
  threatWatchNodes,
} from '../../../../../src/systems/ai-shared/military/defence/threat.js';
import { planSettlementDefence } from '../../../../../src/systems/ai-shared/military/settlement-defence.js';
import {
  militaryModule,
  ordersFor,
  RAID_BAND_MEN,
  RAID_LOOK_EVERY_DECISIONS,
  selectPosture,
} from '../../../../../src/systems/computer-player/index.js';
import {
  RAID_HOME_STANCE,
  RAID_STANCE,
} from '../../../../../src/systems/computer-player/military/operations/raid-band.js';
import {
  alarmHousesOf,
  showSpots,
} from '../../../../../src/systems/computer-player/military/operations/raid-houses.js';
import {
  type FlankSide,
  raidRoute,
} from '../../../../../src/systems/computer-player/military/operations/raid-route.js';
import { ARMY_CAP_SOLDIERS } from '../../../../../src/systems/computer-player/military/plan.js';
import type { SystemContext } from '../../../../../src/systems/index.js';
import { interactionCell } from '../../../../../src/systems/settlers/targets/index.js';
import { cellOfNode } from '../../../../../src/systems/vision/gates.js';
import type { FogState } from '../../../../../src/systems/vision/state.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { grassNodeMap, terrainOf, waterColumnMap } from '../../../../fixtures/terrain.js';
import { distanceFromWalls } from '../../../../fixtures/walls.js';
import { type OperationView, seatOperationsOf } from './view.js';

const VIKING = 1;
const SEAT = 2;
const FOE = 3;
const HQ_TYPE = 1;
const HOME_TYPE = 2;
const BARRACKS_TYPE = 12;
/** A store with collectors of its own. */
const STOCK_TYPE = 13;
const TOWER_TYPE = 15;
const BUILDER = 7;
const COLLECTOR = 8;
const SPEARMAN = 32;
const BOWMAN = 40;
/** A seed whose first wave draw is small enough for the army a case packs at the door. */
const SEED = 7;

const BARRACKS = { x: 30, y: 30 };
const FOE_HQ = { x: 110, y: 70 };
/** A gatherer in the open, far from anything that defends him. */
const EXPOSED = { x: 90, y: 20 };
/** A tower, and a gatherer nearer the seat than {@link EXPOSED} but under it. */
const FOE_TOWER = { x: 70, y: 60 };
const GUARDED = { x: 68, y: 58 };
/** A gatherer nearer the seat than the enemy headquarters, in its bows' reach. */
const UNDER_HQ = { x: 92, y: 62 };
/** A gatherer in the open, out of reach of whoever shows himself to the headquarters from the west. */
const FAR_OUT = { x: 126, y: 2 };
/** Half-cell nodes a way over open ground strays off its line, the search's square and a step more. */
const ROUTE_SLACK_NODES = 12;
/** How many men the seat musters: a raid's band plus a wave's worth at home. */
const ARMY = 16;
/** Decision ticks a case steps through, one decision apart. */
const DECISION = COMPUTER_DECISION_INTERVAL_TICKS;

function aiSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
  // A man spawned tired or hungry would be sent to rest or eat.
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  return sim;
}

function ctxOf(sim: Simulation, tick: number, fog?: FogState, seed = SEED): SystemContext {
  return {
    content: aiContent(),
    rng: new Rng(seed),
    names: new PersonalNames(1, []),
    tick,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    ...(sim.terrain !== undefined ? { terrain: sim.terrain } : {}),
    ...(fog !== undefined ? { fog } : {}),
  };
}

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }, owner: number): Entity {
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, VIKING),
    x: at.x,
    y: at.y,
    owner,
  });
  sim.step();
  for (const e of sim.world.query(Building, Owner)) {
    if (sim.world.get(e, Building).buildingType === buildingType && sim.world.get(e, Owner).player === owner)
      return e;
  }
  throw new Error(`setup: building ${buildingType} of ${owner} missing`);
}

function spawnAt(
  sim: Simulation,
  spots: readonly { x: number; y: number }[],
  jobType: number,
  owner: number,
): Entity[] {
  const before = new Set(sim.world.query(Settler));
  for (const { x, y } of spots)
    sim.enqueueSetup({ kind: 'spawnSettler', jobType, x, y, tribe: VIKING, owner });
  sim.step();
  return [...sim.world.query(Settler)].filter((e) => !before.has(e));
}

/** `count` men of `jobType` on a tight grid around `at`, inside the door's gather ring. */
function band(sim: Simulation, count: number, at: { x: number; y: number }, jobType: number, owner = SEAT) {
  const spots = Array.from({ length: count }, (_, i) => ({
    x: at.x - 4 + 2 * (i % 5),
    y: at.y + 2 * Math.floor(i / 5),
  }));
  return spawnAt(sim, spots, jobType, owner);
}

function holdPosture(
  sim: Simulation,
  plan: MilitaryPlan,
  posture: MilitaryPosture,
  seat: { difficulty?: ComputerDifficulty; archetype?: EconomicArchetype } = {},
): void {
  let carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null) {
    carrier = sim.world.create();
    sim.world.add(carrier, AiControl, {
      player: SEAT,
      computerEnabled: true,
      modules: computerModuleEnables(),
      mapAiEnabled: true,
      difficulty: seat.difficulty ?? 'hard',
    });
  }
  const inputs = {
    ownPoints: 0,
    ownMen: 0,
    fullArmy: ARMY_CAP_SOLDIERS,
    targetOwner: null,
    targetOverSea: false,
    targetPoints: null,
    strongestPoints: null,
    threatInTicks: null,
    underAttack: false,
    raidTargetKnown: false,
    holdAimed: false,
    bides: false,
  };
  const military = { ...selectPosture(plan, inputs, null), posture, plan, decidedAt: 0, challenger: null };
  const economy = {
    archetype: seat.archetype ?? 'standard',
    sides: [],
    evidence: [],
    decidedAt: 0,
  };
  if (sim.world.has(carrier, ComputerStrategy)) sim.world.remove(carrier, ComputerStrategy);
  sim.world.add(carrier, ComputerStrategy, { economy, military });
}

/** How far a house in defence mode shoots over a raid, in map points from its anchor: its bow's 29, the walls and a
 *  step to spare. */
const HOUSE_FIRE_REACH_HEX = 33;

/** A raid timer run out so long ago that the raid waits for no wave to go out with. */
const LONG_DUE = -100_000;

/** The seat's raid cadence drawn and already due, so a case opens its raid on its first look. */
function raidDue(sim: Simulation): void {
  const carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null) throw new Error('setup: the seat has no computer carrier');
  const readyAt = {} as Record<OperationKind, number>;
  for (const kind of OPERATION_KINDS) readyAt[kind] = 0;
  readyAt.raid = LONG_DUE;
  sim.world.add(carrier, ComputerOperations, { nextId: 1, operations: [], readyAt });
}

function teleport(sim: Simulation, e: Entity, at: HalfCellNode): void {
  const p = positionOfNode(at.hx, at.hy);
  const live = sim.world.mut(e, Position);
  live.x = p.x;
  live.y = p.y;
}

/** A harassing seat with its barracks and men at the door, its raid due at once, and the enemy's `gatherers`
 *  about his headquarters, or without one. */
function raidWorld(
  gatherers: readonly { x: number; y: number }[],
  army = ARMY,
  jobType = BOWMAN,
  headquarters = true,
) {
  const sim = aiSim();
  holdPosture(sim, 'harasser', 'harass');
  raidDue(sim);
  const barracks = place(sim, BARRACKS_TYPE, BARRACKS, SEAT);
  const terrain = terrainOf(sim);
  const door = terrain.coordsOf(interactionCell(sim.world, ctxOf(sim, 0), terrain, barracks));
  const men = band(sim, army, door, jobType);
  const foeHq = headquarters ? place(sim, HQ_TYPE, FOE_HQ, FOE) : null;
  const prey = gatherers.flatMap((at) => spawnAt(sim, [at], COLLECTOR, FOE));
  return { sim, barracks, door, men, prey, foeHq };
}

/** The first of the seat's decisions from `from` on which it looks for a raid. */
function lookFrom(from: number): number {
  let tick = Math.ceil(from / DECISION) * DECISION;
  while (!moduleBeatDue(tick, SEAT, RAID_LOOK_EVERY_DECISIONS)) tick += DECISION;
  return tick;
}

/** The seat's first decision that looks for a raid. */
const LOOK = lookFrom(0);

function decide(sim: Simulation, tick: number, fog?: FogState, seed = SEED) {
  return militaryModule.run(sim.world, ctxOf(sim, tick, fog, seed), SEAT);
}

function raids(sim: Simulation): OperationView[] {
  return seatOperationsOf(sim.world, SEAT).filter((op) => op.kind === 'raid');
}

function onlyRaid(sim: Simulation): OperationView {
  const [raid, ...more] = raids(sim);
  if (raid === undefined || more.length > 0) throw new Error(`expected one raid, got ${raids(sim).length}`);
  return raid;
}

describe('raid operations', () => {
  it('never shares a man with the wave the muster launches, nor with the home defence', () => {
    const wavers = ordersFor('harasser', 'harass').waveMen;
    const { sim, barracks } = raidWorld([EXPOSED], RAID_BAND_MEN + wavers, SPEARMAN);
    decide(sim, LOOK);
    const raid = onlyRaid(sim);
    expect(raid.members).toHaveLength(RAID_BAND_MEN);
    const wave = sim.world.tryGet(barracks, WaveMarch);
    expect(wave, 'the rest marched as a wave').toBeDefined();
    const assault = seatOperationsOf(sim.world, SEAT).find((op) => op.kind === 'assault');
    expect(assault?.members).toEqual([...(wave?.men ?? [])]);
    for (const e of raid.members) {
      expect(wave?.men).not.toContain(e);
      expect(assault?.members).not.toContain(e);
    }
    const defence = planSettlementDefence(sim.world, ctxOf(sim, DECISION), terrainOf(sim), SEAT, true);
    for (const e of raid.members) expect(defence.available).not.toContain(e);
  });

  it('never goes out at a player who lost, whatever of his town still stands', () => {
    const { sim } = raidWorld([EXPOSED]);
    setMatchParticipants(sim.world, [SEAT, FOE]);
    markPlayerDead(sim.world, FOE);
    decide(sim, LOOK);
    expect(raids(sim)).toEqual([]);
  });

  it('leaves the house it is on its way to for another target, or for home, once its owner has lost', () => {
    for (const other of [true, false]) {
      const { sim, foeHq } = raidWorld([UNDER_HQ], ARMY, SPEARMAN);
      decide(sim, LOOK);
      decide(sim, LOOK + DECISION);
      expect(onlyRaid(sim)).toMatchObject({ state: 'moving', target: { entity: foeHq } });
      const [prey] = other ? spawnAt(sim, [{ x: 60, y: 10 }], COLLECTOR, FOE + 1) : [];
      setMatchParticipants(sim.world, [SEAT, FOE]);
      markPlayerDead(sim.world, FOE);
      decide(sim, LOOK + 2 * DECISION);
      if (other) expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target: { entity: prey } });
      else expect(onlyRaid(sim)).toMatchObject({ state: 'withdrawing', reason: 'nothingToStrike' });
    }
  });

  it('strikes an exposed gatherer over a nearer one under a tower', () => {
    const { sim, prey } = raidWorld([EXPOSED, GUARDED], ARMY, BOWMAN, false);
    place(sim, TOWER_TYPE, FOE_TOWER, FOE);
    decide(sim, LOOK);
    expect(onlyRaid(sim).target.entity).toBe(prey[0]);
  });

  it('shows itself a step out of the bows of a town whose people work under them, until the answer comes', () => {
    const { sim, foeHq } = raidWorld([UNDER_HQ], ARMY, SPEARMAN);
    if (foeHq === null) throw new Error('setup: no enemy headquarters');
    decide(sim, LOOK);
    const { members, target } = onlyRaid(sim);
    expect(target.entity).toBe(foeHq);
    const off = distanceFromWalls(sim, foeHq, target.hx, target.hy);
    const bow = threatWatchNodes(ctxOf(sim, 0), VIKING);
    expect(off).toBeGreaterThan(bow);
    // The band stands a node or two about its spot, the nearest where the house rings.
    expect(off).toBeLessThanOrEqual(bow + ALARM_MARGIN_NODES + 1);

    decide(sim, LOOK + DECISION);
    let tick = LOOK + 2 * DECISION;
    for (const at of [...(onlyRaid(sim).raid?.waypoints.slice(1) ?? []), target]) {
      for (const e of members) teleport(sim, e, at);
      decide(sim, tick);
      tick += DECISION;
    }
    decide(sim, tick);
    tick += DECISION;
    for (let k = 0; k < 3; k++, tick += DECISION)
      expect(decide(sim, tick).filter((c) => 'entity' in c && members.includes(c.entity))).toEqual([]);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target });

    band(sim, RAID_BAND_MEN, { x: target.hx, y: target.hy + 6 }, SPEARMAN, FOE);
    decide(sim, tick);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target: { entity: null, owner: null } });
  });

  it('stands at every spot it may show itself at where the house rings and no bow reaches', () => {
    const sim = aiSim();
    const foeHq = place(sim, HQ_TYPE, FOE_HQ, FOE);
    const terrain = terrainOf(sim);
    const land = terrain.componentOf(terrain.nodeAt(FOE_HQ.x - 40, FOE_HQ.y));
    const spots = showSpots(terrain, alarmHousesOf(sim.world, ctxOf(sim, 0), SEAT, FOE), FOE, land);
    expect(spots.length).toBeGreaterThan(4);
    const bow = threatWatchNodes(ctxOf(sim, 0), VIKING);
    for (const { at } of spots) {
      const members = band(
        sim,
        RAID_BAND_MEN,
        { x: at.hx, y: at.hy + (at.hy < FOE_HQ.y ? -8 : 0) },
        SPEARMAN,
        SEAT,
      );
      for (const e of members) {
        sim.world.mut(e, Stance).mode = RAID_STANCE;
        sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: at.hx, y: at.hy });
      }
      for (let t = 0; t < 2 * DECISION; t++) sim.step();
      const off = members.map((e) => {
        const p = sim.world.get(e, Position);
        const node = nodeOfPosition(p.x, p.y);
        return distanceFromWalls(sim, foeHq, node.hx, node.hy);
      });
      expect(Math.min(...off), JSON.stringify(at)).toBe(bow + ALARM_MARGIN_NODES);
    }
  });

  it('strikes at the town where it can after a minute of showing itself for nothing', () => {
    const { sim, prey, foeHq } = raidWorld([UNDER_HQ, FAR_OUT], ARMY, SPEARMAN);
    decide(sim, LOOK);
    const { members, target } = onlyRaid(sim);
    expect(target.entity).toBe(foeHq);
    let tick = walkOut(sim);
    for (let k = 0; k < 20 && onlyRaid(sim).target.entity === target.entity; k++, tick += DECISION)
      decide(sim, tick);
    expect(tick - LOOK).toBeGreaterThan(12 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', members, target: { entity: prey[1] } });
  });

  it('goes home from a workplace it finds nobody at', () => {
    const { sim } = raidWorld([], ARMY, SPEARMAN, false);
    const store = place(sim, STOCK_TYPE, EXPOSED, FOE);
    decide(sim, LOOK);
    expect(onlyRaid(sim).target.entity).toBe(store);
    const carrier = aiControlEntity(sim.world, SEAT);
    const [raid] = carrier === null ? [] : sim.world.mut(carrier, ComputerOperations).operations;
    if (raid?.kind !== 'raid') throw new Error('setup: no raid');
    raid.state = 'moving';
    raid.leg = raid.waypoints.length;
    for (const e of raid.members) teleport(sim, e, { hx: EXPOSED.x, hy: EXPOSED.y });
    decide(sim, LOOK + DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'withdrawing', reason: 'nothingToStrike' });
  });

  /** Set the raid's men down along its way and at its target, and the tick after. */
  function walkOut(sim: Simulation): number {
    const { members, target, raid } = onlyRaid(sim);
    decide(sim, LOOK + DECISION);
    let tick = LOOK + 2 * DECISION;
    for (const at of [...(raid?.waypoints.slice(1) ?? []), target]) {
      for (const e of members) teleport(sim, e, at);
      decide(sim, tick);
      tick += DECISION;
    }
    return tick;
  }

  /** A raid of `jobType` men on its way, and the node its middle stands on. */
  function onItsWay(gatherers = [EXPOSED], jobType = SPEARMAN) {
    const world = raidWorld(gatherers, ARMY, jobType);
    decide(world.sim, LOOK);
    decide(world.sim, LOOK + DECISION);
    expect(onlyRaid(world.sim).state).toBe('moving');
    return world;
  }

  it('goes on after the person it is out for when he has walked on', () => {
    const { sim, prey } = onItsWay();
    const { members, target } = onlyRaid(sim);
    const [e] = prey;
    if (e === undefined) throw new Error('setup: no gatherer');
    walkOut(sim);
    for (const m of members) teleport(sim, m, target);
    const on = { hx: EXPOSED.x + 34, hy: EXPOSED.y };
    teleport(sim, e, on);
    decide(sim, LOOK + 20 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target: { ...on, entity: e } });
  });

  function orderedAt(commands: readonly { kind: string }[]): Set<Entity> {
    return new Set(
      commands.flatMap((c) => (c.kind === 'attackUnit' ? [(c as { target: Entity } & typeof c).target] : [])),
    );
  }

  it('falls on one worker after another with every man, whatever their trade, and goes home after three', () => {
    const { sim, door } = onItsWay();
    const met = spawnAt(
      sim,
      [12, 20, 28].map((off) => ({ x: door.x + off, y: door.y })),
      BUILDER,
      FOE,
    );
    let tick = LOOK + 2 * DECISION;
    for (const victim of met) {
      const commands = decide(sim, tick);
      expect(onlyRaid(sim).state).toBe('acting');
      expect(orderedAt(commands)).toEqual(new Set([victim]));
      expect(commands.filter((c) => c.kind === 'attackUnit')).toHaveLength(RAID_BAND_MEN);
      sim.world.mut(victim, Health).hitpoints = 0;
      tick += DECISION;
    }
    expect(met).toHaveLength(3);
    decide(sim, tick);
    expect(onlyRaid(sim)).toMatchObject({ state: 'withdrawing', reason: 'enoughStruck' });
  });

  it('strikes a lone soldier, and leaves alone one among friends who outweigh half the band', () => {
    const { sim, door } = onItsWay();
    const [lone] = band(sim, 1, { x: door.x + 14, y: door.y }, SPEARMAN, FOE);
    if (lone === undefined) throw new Error('setup: nobody to meet');
    expect(orderedAt(decide(sim, LOOK + 2 * DECISION))).toEqual(new Set([lone]));
    band(sim, RAID_BAND_MEN - 1, { x: door.x + 14, y: door.y + 4 }, SPEARMAN, FOE);
    expect(orderedAt(decide(sim, LOOK + 3 * DECISION))).toEqual(new Set());
  });

  it('runs from an answer, and strikes again once it has shaken it off', () => {
    const { sim, door, prey } = onItsWay();
    const answer = band(sim, RAID_BAND_MEN, door, SPEARMAN, FOE);
    decide(sim, LOOK + 2 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target: { entity: null, owner: null } });
    for (const e of answer) sim.world.mut(e, Health).hitpoints = 0;
    for (const e of onlyRaid(sim).members) teleport(sim, e, { hx: door.x + 40, hy: door.y });
    decide(sim, LOOK + 3 * DECISION);
    expect(onlyRaid(sim).target.entity).toBe(prey[0]);
  });

  it('keeps running near an enemy town though nobody it sees is after it, and strikes once clear of it', () => {
    const { sim, door, prey } = onItsWay();
    const answer = band(sim, RAID_BAND_MEN, door, SPEARMAN, FOE);
    decide(sim, LOOK + 2 * DECISION);
    for (const e of answer) sim.world.mut(e, Health).hitpoints = 0;
    for (const e of onlyRaid(sim).members) teleport(sim, e, { hx: FOE_HQ.x - 25, hy: FOE_HQ.y - 10 });
    decide(sim, LOOK + 3 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'acting', target: { entity: null, owner: null } });
    for (const e of onlyRaid(sim).members) teleport(sim, e, { hx: door.x + 40, hy: door.y });
    decide(sim, LOOK + 4 * DECISION);
    expect(onlyRaid(sim).target.entity).toBe(prey[0]);
  });

  it('sends a man hurt badly home alone, and goes home itself once one falls', () => {
    const { sim } = onItsWay();
    const [hurt, fallen] = onlyRaid(sim).members;
    if (hurt === undefined || fallen === undefined) throw new Error('setup: no band');
    const health = sim.world.mut(hurt, Health);
    health.hitpoints = Math.floor(health.max / 4);
    const commands = decide(sim, LOOK + 2 * DECISION);
    expect(onlyRaid(sim).members).not.toContain(hurt);
    expect(onlyRaid(sim).state).toBe('moving');
    expect(commands).toContainEqual({ kind: 'setStance', entity: hurt, mode: RAID_HOME_STANCE });
    sim.world.mut(fallen, Health).hitpoints = 0;
    decide(sim, LOOK + 3 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'withdrawing', reason: 'losses' });
  });

  it('goes home whole once most of it is hurt badly', () => {
    const { sim } = onItsWay();
    for (const e of onlyRaid(sim).members.slice(1)) {
      const health = sim.world.mut(e, Health);
      health.hitpoints = Math.floor(health.max / 4);
    }
    decide(sim, LOOK + 2 * DECISION);
    expect(onlyRaid(sim)).toMatchObject({ state: 'withdrawing', reason: 'losses' });
  });

  it('takes no more than two bowmen while it has others, and only bowmen when it has nobody else', () => {
    const { sim, men, door } = raidWorld([EXPOSED], ARMY - RAID_BAND_MEN, SPEARMAN);
    const bows = band(sim, RAID_BAND_MEN, { x: door.x, y: door.y + 8 }, BOWMAN);
    decide(sim, LOOK);
    const mixed = onlyRaid(sim).members;
    expect(mixed.filter((e) => bows.includes(e))).toHaveLength(2);
    expect(mixed.filter((e) => men.includes(e))).toHaveLength(RAID_BAND_MEN - 2);
    const archers = raidWorld([EXPOSED]);
    decide(archers.sim, LOOK);
    expect(onlyRaid(archers.sim).members).toHaveLength(RAID_BAND_MEN);
  });

  it('walks out in a stance that seeks no fight and never attack-moves', () => {
    const { sim } = raidWorld([EXPOSED], ARMY, SPEARMAN);
    const commands = [...decide(sim, LOOK)];
    const raiders = onlyRaid(sim).members;
    for (const e of raiders)
      expect(commands).toContainEqual({ kind: 'setStance', entity: e, mode: RAID_STANCE });
    for (let k = 1; k <= 3; k++) commands.push(...decide(sim, LOOK + k * DECISION));
    const walks = commands.filter(
      (c) => 'entity' in c && raiders.includes(c.entity) && c.kind !== 'setStance',
    );
    expect(walks.length).toBeGreaterThan(0);
    for (const c of walks) expect(c.kind).toBe('moveUnit');
  });

  it('runs from an alarmed building with the band in its shooting reach', () => {
    const { sim, prey } = onItsWay();
    const raid = onlyRaid(sim);
    const move = (at: HalfCellNode) => {
      for (const e of raid.members) teleport(sim, e, at);
    };
    for (const at of raid.raid?.waypoints.slice(1) ?? []) {
      move(at);
      decide(sim, LOOK + 2 * DECISION);
    }
    move(raid.target);
    for (const e of prey) sim.world.mut(e, Health).hitpoints = 0;
    const at = { hx: EXPOSED.x + 24, hy: EXPOSED.y };
    const house = place(sim, HOME_TYPE, { x: at.hx, y: at.hy }, FOE);
    sim.world.add(house, DefenceMode, {});
    decide(sim, LOOK + 3 * DECISION);
    expect(onlyRaid(sim).state).toBe('acting');
    expect(hexDistance(onlyRaid(sim).target, at)).toBeGreaterThan(HOUSE_FIRE_REACH_HEX);
  });

  it('hands its men back in the attacking stance once home', () => {
    const { sim } = onItsWay();
    const raiders = onlyRaid(sim).members;
    for (const e of raiders) sim.world.mut(e, Stance).mode = RAID_STANCE;
    const [fallen] = raiders;
    if (fallen === undefined) throw new Error('setup: no band');
    sim.world.mut(fallen, Health).hitpoints = 0;
    decide(sim, LOOK + 2 * DECISION);
    expect(onlyRaid(sim).state).toBe('withdrawing');
    const commands = decide(sim, LOOK + 3 * DECISION);
    expect(onlyRaid(sim).state).toBe('done');
    for (const e of raiders.slice(1))
      expect(commands).toContainEqual({ kind: 'setStance', entity: e, mode: RAID_HOME_STANCE });
  });

  it('keeps a raid under way through a save', () => {
    const { sim } = raidWorld([EXPOSED]);
    decide(sim, LOOK);
    const bytes = serializeSaveGame(exportSaveGame(sim));
    const restored = restoreSimulation(parseSaveGame(JSON.parse(bytes)), {
      content: aiContent(),
      map: grassNodeMap(128, 96),
    });
    expect(seatOperationsOf(restored.world, SEAT)).toEqual(seatOperationsOf(sim.world, SEAT));
    expect(serializeSaveGame(exportSaveGame(restored))).toBe(bytes);
  });

  it('never targets a gatherer it has not seen', () => {
    const { sim, prey } = raidWorld([EXPOSED]);
    const fog = sim.fog;
    if (fog === undefined) throw new Error('setup: a mapped sim has fog');
    fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
    const home = cellOfNode(BARRACKS.x, BARRACKS.y);
    fog.stampSight(SEAT, home.cx, home.cy, 6);
    decide(sim, LOOK, fog);
    expect(raids(sim)).toEqual([]);
    const seen = cellOfNode(EXPOSED.x, EXPOSED.y);
    fog.stampSight(SEAT, seen.cx, seen.cy, 2);
    decide(sim, lookFrom(LOOK + DECISION), fog);
    expect(onlyRaid(sim).target.entity).toBe(prey[0]);
  });

  describe('flank raids of a hard seat', () => {
    /** The raid world with the seat building up at home instead of harassing. */
    function buildingUp(seat: Parameters<typeof holdPosture>[3] = {}) {
      const world = raidWorld([EXPOSED]);
      const carrier = aiControlEntity(world.sim.world, SEAT);
      if (carrier !== null && seat.difficulty !== undefined)
        world.sim.world.mut(carrier, AiControl).difficulty = seat.difficulty;
      holdPosture(world.sim, 'balanced', 'prepare', seat);
      return world;
    }

    it('leaves the medium seat and the island start at home', () => {
      for (const seat of [{ difficulty: 'medium' as const }, { archetype: 'islands' as const }]) {
        const { sim } = buildingUp(seat);
        decide(sim, LOOK);
        expect(raids(sim), JSON.stringify(seat)).toEqual([]);
      }
    });

    it('goes out from a Saracen seat under a light raid of its own, and from no other nation', () => {
      for (const nation of ['saracen', 'viking']) {
        const { sim, door } = raidWorld([EXPOSED]);
        sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
        band(sim, 1, { x: door.x, y: door.y + 28 }, BOWMAN, FOE);
        holdPosture(sim, 'balanced', 'defend');
        const carrier = aiControlEntity(sim.world, SEAT);
        if (carrier === null) throw new Error('setup: the seat has no computer carrier');
        sim.world.mut(carrier, ComputerStrategy).military.evidence = ['underAttack'];
        const ctx = ctxOf(sim, LOOK);
        const tribes = ctx.content.tribes.map((t) => (t.typeId === VIKING ? { ...t, id: nation } : t));
        militaryModule.run(sim.world, { ...ctx, content: { ...ctx.content, tribes } }, SEAT);
        expect(raids(sim), nation).toHaveLength(nation === 'saracen' ? 1 : 0);
      }
    });

    it('runs onto the wave it goes out beside where that is the stronger, and home once it is gone', () => {
      const { sim, barracks, door, men, foeHq } = onItsWay();
      if (foeHq === null) throw new Error('setup: no enemy headquarters');
      const { members } = onlyRaid(sim);
      const wave = men.filter((e) => !members.includes(e));
      const forward = { hx: EXPOSED.x - 30, hy: EXPOSED.y };
      sim.world.add(barracks, WaveMarch, {
        target: foeHq,
        gatherAt: null,
        since: LOOK,
        firstArrival: null,
        men: wave,
        catapults: [],
      });
      for (const e of wave) teleport(sim, e, forward);
      for (const e of members) teleport(sim, e, { hx: EXPOSED.x, hy: EXPOSED.y });
      band(sim, RAID_BAND_MEN, { x: EXPOSED.x + 10, y: EXPOSED.y }, SPEARMAN, FOE);
      decide(sim, LOOK + 2 * DECISION);
      expect(onlyRaid(sim).target).toEqual({ ...forward, entity: null, owner: null });

      let tick = LOOK + 3 * DECISION;
      for (const at of [...(onlyRaid(sim).raid?.waypoints.slice(1) ?? []), forward]) {
        for (const e of members) teleport(sim, e, at);
        decide(sim, tick);
        tick += DECISION;
      }
      expect(onlyRaid(sim).target).toEqual({ ...forward, entity: null, owner: null });
      sim.world.remove(barracks, WaveMarch);
      decide(sim, tick);
      expect(onlyRaid(sim).target).toEqual({ hx: door.x, hy: door.y, entity: null, owner: null });
    });

    it('counts the living men alone of a wave that may spare a band, and the wave lets go of the fallen', () => {
      const LIVING = 7;
      const { sim, barracks, men, foeHq } = raidWorld([EXPOSED], LIVING + 2 * LIVING, SPEARMAN);
      if (foeHq === null) throw new Error('setup: no enemy headquarters');
      holdPosture(sim, 'aggressive', 'attack');
      const march = { target: foeHq, gatherAt: null, since: LOOK, firstArrival: null, catapults: [] };
      sim.world.add(barracks, WaveMarch, { ...march, men });
      const living = men.slice(0, LIVING);
      for (const e of men.slice(LIVING)) sim.world.mut(e, Health).hitpoints = 0;
      decide(sim, LOOK);
      expect(raids(sim)).toEqual([]);
      expect(sim.world.get(barracks, WaveMarch).men).toEqual(living);
    });

    it('runs home rather than onto a wave that only a way under bows leads to', () => {
      const { sim, barracks, door, men } = raidWorld([EXPOSED], ARMY, SPEARMAN, false);
      decide(sim, LOOK);
      decide(sim, LOOK + DECISION);
      const { members } = onlyRaid(sim);
      const towers = [14, 56, 98].map((x) => place(sim, TOWER_TYPE, { x, y: 56 }, FOE));
      const [target] = towers;
      if (target === undefined) throw new Error('setup: no tower');
      const wave = men.filter((e) => !members.includes(e));
      const march = { gatherAt: null, since: LOOK, firstArrival: null, men: wave, catapults: [] };
      sim.world.add(barracks, WaveMarch, { target, ...march });
      for (const e of wave) teleport(sim, e, { hx: 98, hy: 95 });
      for (const e of members) teleport(sim, e, { hx: 104, hy: 10 });
      band(sim, RAID_BAND_MEN, { x: 112, y: 10 }, SPEARMAN, FOE);
      decide(sim, LOOK + 2 * DECISION);
      expect(onlyRaid(sim).target).toEqual({ hx: door.x, hy: door.y, entity: null, owner: null });
    });
  });

  describe('the way to the target', () => {
    const HOME = { hx: 10, hy: 48 };
    const TARGET = { hx: 118, hy: 48 };
    const TOWER = { hx: 64, hy: 48 };
    const COVER = [{ at: TOWER, reach: HOUSE_FIRE_REACH_HEX }];

    function wayOf(cover: typeof COVER, side: FlankSide | null = null) {
      const way = raidRoute(terrainOf(aiSim()), HOME, TARGET, cover, null, side);
      if (way === null) throw new Error('setup: no way over open ground');
      return way;
    }

    it('goes straight in with nothing in the way, and round a tower that stands in it', () => {
      const straight = wayOf([]);
      expect(straight.waypoints.length).toBeGreaterThan(0);
      for (const at of straight.waypoints) expect(Math.abs(at.hy - HOME.hy)).toBeLessThan(ROUTE_SLACK_NODES);
      const round = wayOf(COVER);
      expect(round.underFire).toBe(false);
      for (const at of round.waypoints)
        expect(hexDistance(at, TOWER), JSON.stringify(at)).toBeGreaterThan(HOUSE_FIRE_REACH_HEX);
    });

    it('swings out to the side it is given, clear of the straight road', () => {
      const middle = (side: FlankSide) => {
        const { waypoints } = wayOf([], side);
        return waypoints[Math.floor(waypoints.length / 2)]?.hy ?? HOME.hy;
      };
      expect(middle('right')).toBeGreaterThan(HOME.hy + ROUTE_SLACK_NODES);
      expect(middle('left')).toBeLessThan(HOME.hy - ROUTE_SLACK_NODES);
    });

    it('walks round water it stands on the edge of', () => {
      const terrain = terrainOf(
        new Simulation({ seed: 1, content: aiContent(), map: waterColumnMap(64, 48, 24, 6) }),
      );
      const way = raidRoute(terrain, { hx: 47, hy: 20 }, { hx: 100, hy: 20 }, []);
      expect(Math.max(...(way?.waypoints ?? []).map((at) => at.hy))).toBeGreaterThan(60);
    });

    it('says so when every way leads through a reach', () => {
      const wall = Array.from({ length: 4 }, (_, i) => ({
        at: { hx: 64, hy: i * HOUSE_FIRE_REACH_HEX },
        reach: HOUSE_FIRE_REACH_HEX,
      }));
      expect(raidRoute(terrainOf(aiSim()), HOME, TARGET, wall)?.underFire).toBe(true);
    });
  });
});
