import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  ComputerOperations,
  Engagement,
  engagementRecord,
  FOG_MODE,
  type HoldOperation,
  NeedOrder,
  Settler,
  setDiplomacyStance,
} from '../../../../src/components/index.js';
import type { PlayerCommand } from '../../../../src/core/commands/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { createChest } from '../../../../src/systems/chests/index.js';
import { DEFAULT_BUILD_ORDER, scoutModule } from '../../../../src/systems/computer-player/index.js';
import { ensureMapBrief } from '../../../../src/systems/computer-player/knowledge/map-brief/index.js';
import { ASSUMED_PEACE_TICKS } from '../../../../src/systems/computer-player/military/deadline.js';
import type { SystemContext } from '../../../../src/systems/index.js';
import {
  MISSION_EVALUATION_TICKS,
  type MissionDefinition,
  type MissionScript,
  SUCCESSFUL_IF,
} from '../../../../src/systems/missions/index.js';
import { cellOfNode } from '../../../../src/systems/vision/gates.js';
import type { FogState } from '../../../../src/systems/vision/state.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  ctxOf,
  makeAiSeat,
  placeAt,
  placeHq,
  SCOUT,
  SEAT,
  SPEARMAN,
  TOWER_TYPE,
  UNARMED,
  VIKING,
} from '../support.js';

const RIVAL = 1;
const HQ = { x: 60, y: 60 };
const SCOUT_AT = { x: 60, y: 50 };
const CHEST = { hx: 80, hy: 60 };
const HILL = { point: { hx: 200, hy: 60 }, range: 10 };
const CORNER = { point: { hx: 220, hy: 100 }, range: 5 };
const PRIZE = 50;
const REWARD_SECONDS = 300;
const REWARDS_TO_WIN = 10;
const BIG_BAND = 20;
const SMALL_BAND = 5;
/** Out of the scout's home ground, on the chest's far side. */
const FAR_NODES = 40;
const SIGHT_CELLS = 2;
/** Any authored chest type: the errand never reads what is inside. */
const CHEST_CONTENTS = 20;

function mission(over: Partial<MissionDefinition>): MissionDefinition {
  return { successfullIf: SUCCESSFUL_IF.all, active: false, visible: false, goals: [], results: [], ...over };
}

/** Standing on the hill for each check wins the map, and opening the chest gives the people of `seats` `bit` for
 *  a while. The script starts to watch the chest a pass into the map, once the test has placed it. */
function boostScript(bit: number, seats: readonly number[]): MissionScript {
  const people = (flag: boolean) =>
    seats.map((player) => ({ opcode: 'SetPlayerBehaviourFlag', player, amount: bit, flag }) as const);
  return {
    missions: [
      mission({
        active: true,
        goals: [{ opcode: 'FindPosByPlayersMapMoveable', player: SEAT, ...HILL }],
        results: [{ opcode: 'ActivateMission', missionIndex: 1 }],
      }),
      mission({
        goals: [{ opcode: 'TimeGone', seconds: REWARD_SECONDS }],
        results: [
          { opcode: 'AddGoodsToMapArea', good: PRIZE, amount: 1, flag: false, player: SEAT, ...CORNER },
          { opcode: 'ActivateMission', missionIndex: 0 },
        ],
      }),
      mission({
        active: true,
        goals: [
          { opcode: 'NumberOfGoodsInArea', player: SEAT, good: PRIZE, amount: REWARDS_TO_WIN, ...CORNER },
        ],
        results: [{ opcode: 'MissionWon', player: SEAT }],
      }),
      mission({
        successfullIf: SUCCESSFUL_IF.none,
        goals: [{ opcode: 'ChestNearPos', point: CHEST, range: 2 }],
        results: [...people(true), { opcode: 'ActivateMission', missionIndex: 4 }],
      }),
      mission({ goals: [{ opcode: 'TimeGone', seconds: 600 }], results: people(false) }),
      mission({
        active: true,
        goals: [{ opcode: 'TimeGone', seconds: 3 }],
        results: [{ opcode: 'ActivateMission', missionIndex: 3 }],
      }),
    ],
  };
}

interface Boosted {
  readonly sim: Simulation;
  /** The order that opens the chest. */
  readonly open: PlayerCommand;
  /** What the scout is ordered at the end of the peace, under `fog` when given. */
  readonly orders: (fog?: FogState) => readonly PlayerCommand[];
  /** Sends out a hold of `men` men in `state` of `seat`'s, the scout's own seat unless named; the man they all are. */
  readonly sendHold: (men: number, state: HoldOperation['state'], seat?: number) => Entity;
}

function boosted(bit: number, seats: readonly number[] = [SEAT]): Boosted {
  const missions = boostScript(bit, seats);
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(256, 128), missions });
  // The scout is asked at the end of the peace, by when his bars would have drained.
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  sim.enqueueSetup({ kind: 'setMissionsEnabled', enabled: true });
  placeHq(sim, HQ.x, HQ.y);
  sim.enqueueSetup({ kind: 'spawnSettler', jobType: SCOUT, ...SCOUT_AT, tribe: VIKING, owner: SEAT });
  sim.enqueueSetup({ kind: 'spawnSettler', jobType: UNARMED, ...HQ, y: 80, tribe: VIKING, owner: SEAT });
  const chest = createChest(sim.world, sim.content, {
    kind: 'wooden',
    contents: CHEST_CONTENTS,
    x: CHEST.hx,
    y: CHEST.hy,
  });
  sim.run(2 * MISSION_EVALUATION_TICKS);
  for (const seat of seats) makeAiSeat(sim, seat);
  const ctx: SystemContext = { ...ctxOf(sim), tick: ASSUMED_PEACE_TICKS, missions };
  ensureMapBrief(sim.world, ctx);
  const ofJob = (job: number): Entity => {
    const found = [...sim.world.query(Settler)].find((e) => sim.world.get(e, Settler).jobType === job);
    if (found === undefined) throw new Error(`setup: no settler of job ${job}`);
    return found;
  };
  return {
    sim,
    open: { kind: 'openChest', entity: ofJob(SCOUT), chest },
    orders: (fog) =>
      scoutModule(DEFAULT_BUILD_ORDER).run(sim.world, fog === undefined ? ctx : { ...ctx, fog }, SEAT),
    sendHold: (men, state, seat = SEAT) => {
      const carrier = aiControlEntity(sim.world, seat);
      if (carrier === null) throw new Error('setup: the seat has no computer player');
      const man = ofJob(UNARMED);
      if (sim.world.has(carrier, ComputerOperations)) sim.world.remove(carrier, ComputerOperations);
      sim.world.add(carrier, ComputerOperations, {
        nextId: 2,
        operations: [
          {
            id: 1,
            kind: 'hold',
            state,
            since: 0,
            members: Array.from({ length: men }, () => man),
            target: { ...HILL.point, entity: null, owner: null },
            reason: null,
            range: HILL.range,
            post: { ...HILL.point },
            sentMen: men,
          },
        ],
        readyAt: { assault: 0, hold: 0, raid: 0, rescue: 0, landing: 0, seaScout: 0 },
      });
      return man;
    },
  };
}

describe('a chest the map boosts a seat by', () => {
  it('stays shut in peace and for a handful of men, and is opened for speed as a strong band goes in', () => {
    const { orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.WALKS_FAST);
    expect(orders()).not.toContainEqual(open);
    sendHold(SMALL_BAND, 'moving');
    expect(orders()).not.toContainEqual(open);
    sendHold(BIG_BAND, 'forming');
    expect(orders()).not.toContainEqual(open);
    sendHold(BIG_BAND, 'moving');
    expect(orders()).toEqual([open]);
  });

  it('is nothing the seat acts on before its own sight has reached it', () => {
    const { sim, orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.WALKS_FAST);
    const { fog } = sim;
    if (fog === undefined) throw new Error('setup: a mapped sim has fog');
    fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
    sendHold(BIG_BAND, 'moving');
    expect(orders(fog)).not.toContainEqual(open);
    const { cx, cy } = cellOfNode(CHEST.hx, CHEST.hy);
    fog.stampSight(SEAT, cx, cy, SIGHT_CELLS);
    expect(orders(fog)).toContainEqual(open);
  });

  it('is opened by the ally that has seen it while a nearer one has not', () => {
    const { sim, orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.WALKS_FAST, [SEAT, RIVAL]);
    for (const [a, b] of [
      [SEAT, RIVAL],
      [RIVAL, SEAT],
    ] as const)
      setDiplomacyStance(sim.world, a, b, 'friend');
    const { fog } = sim;
    if (fog === undefined) throw new Error('setup: a mapped sim has fog');
    fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
    sendHold(BIG_BAND, 'moving');
    const { cx, cy } = cellOfNode(CHEST.hx, CHEST.hy);
    fog.stampSight(RIVAL, cx, cy, SIGHT_CELLS);
    expect(orders(fog)).not.toContainEqual(open);
    fog.stampSight(SEAT, cx, cy, SIGHT_CELLS);
    expect(orders(fog)).toContainEqual(open);
  });

  it('is opened for its needs once the band in the area fights hungry', () => {
    const { sim, orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.NEEDS_FROZEN);
    const man = sendHold(BIG_BAND, 'acting');
    sim.world.add(man, Engagement, engagementRecord(0));
    expect(orders()).not.toContainEqual(open);
    sim.world.add(man, NeedOrder, { need: 'hunger' });
    expect(orders()).toEqual([open]);
  });

  it('stays shut while only an enemy the boost helps too sends a band in', () => {
    const { orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.WALKS_FAST, [SEAT, RIVAL]);
    sendHold(BIG_BAND, 'moving', RIVAL);
    expect(orders()).not.toContainEqual(open);
    sendHold(BIG_BAND, 'moving');
    expect(orders()).toEqual([open]);
  });

  it('is left alone while an enemy tower covers it, and not waited for beside an enemy fighter', () => {
    const { sim, orders, sendHold, open } = boosted(MISSION_BEHAVIOUR.WALKS_FAST);
    if (open.kind !== 'openChest') throw new Error('setup: the scout opens the chest');
    placeAt(sim, open.entity, { hx: CHEST.hx + FAR_NODES, hy: CHEST.hy });
    sendHold(BIG_BAND, 'forming');
    const [wait] = orders();
    expect(wait).toMatchObject({ kind: 'moveUnit' });
    const beside = { x: CHEST.hx + FAR_NODES, y: CHEST.hy + 10, tribe: VIKING, owner: RIVAL };
    sim.enqueueSetup({ kind: 'spawnSettler', jobType: SPEARMAN, ...beside });
    sim.step();
    expect(orders()).not.toContainEqual(wait);
    sendHold(BIG_BAND, 'moving');
    expect(orders()).toEqual([open]);
    const tower = { x: CHEST.hx + 10, y: CHEST.hy, owner: RIVAL };
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(sim.content, TOWER_TYPE, VIKING), ...tower });
    sim.step();
    for (const order of [open, wait]) expect(orders()).not.toContainEqual(order);
  });
});
