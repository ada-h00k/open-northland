import { describe, expect, it } from 'vitest';
import {
  AiControl,
  Building,
  computerModuleEnables,
  EquipOrder,
  Owner,
  Settler,
} from '../../../../../src/components/index.js';
import { CommandQueue } from '../../../../../src/core/command-queue.js';
import type { PlayerCommand } from '../../../../../src/core/commands/index.js';
import { PersonalNames } from '../../../../../src/core/personal-names.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { EventBuffer, playerCommand, Rng, Simulation } from '../../../../../src/index.js';
import type { TerrainGraph } from '../../../../../src/nav/terrain/index.js';
import { NO_ENEMY_GROUND } from '../../../../../src/systems/ai-shared/military/defence/index.js';
import { planSettlementDefence } from '../../../../../src/systems/ai-shared/military/settlement-defence.js';
import {
  fallBack,
  type HomeBattle,
} from '../../../../../src/systems/computer-player/military/tactics/index.js';
import { standGroundOf } from '../../../../../src/systems/computer-player/military/temple-station.js';
import type { SystemContext } from '../../../../../src/systems/context.js';
import { interactionCell } from '../../../../../src/systems/settlers/targets/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';

/** How a hard seat's men meet an enemy army they cannot beat: called in together, and out only at a part they can. */

const VIKING = 1;
const SEAT = 2;
const FOE = 3;
const HQ_TYPE = 1;
const BARRACKS_TYPE = 12;
const SPEARMAN = 32;
const ROW_SPAWNS = 6;
const HQ = { x: 40, y: 48 };
const BARRACKS = { x: 28, y: 48 };
/** East of the headquarters, inside the band its house watches. */
const GATE = { x: 62, y: 44 };

function seatSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(200, 96) });
  place(sim, HQ_TYPE, HQ);
  place(sim, BARRACKS_TYPE, BARRACKS);
  return sim;
}

function terrainOf(sim: Simulation): TerrainGraph {
  if (sim.terrain === undefined) throw new Error('setup: the fixture map builds no terrain graph');
  return sim.terrain;
}

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }): void {
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, VIKING),
    x: at.x,
    y: at.y,
    owner: SEAT,
  });
  sim.step();
}

function spawn(sim: Simulation, count: number, at: { x: number; y: number }, owner = SEAT): Entity[] {
  const before = new Set(sim.world.query(Settler));
  for (let i = 0; i < count; i++) {
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SPEARMAN,
      x: at.x + 2 * (i % ROW_SPAWNS),
      y: at.y + 2 * Math.floor(i / ROW_SPAWNS),
      tribe: VIKING,
      owner,
    });
  }
  sim.step();
  return [...sim.world.query(Settler)].filter((e) => !before.has(e));
}

/** The hard seat's answer now, the men `toTowers` just called there; it gets its computer here, so no decision of
 *  its own came before. */
function decide(sim: Simulation, toTowers: readonly Entity[] = []): HomeBattle | null {
  sim.world.add(sim.world.create(), AiControl, {
    player: SEAT,
    computerEnabled: true,
    modules: computerModuleEnables(),
    mapAiEnabled: false,
    difficulty: 'hard',
  });
  const terrain = terrainOf(sim);
  const ctx: SystemContext = {
    content: sim.content,
    rng: new Rng(1),
    names: new PersonalNames(1, []),
    tick: sim.tick,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    terrain,
  };
  const owned = [...sim.world.query(Building)].filter((e) => sim.world.get(e, Owner).player === SEAT);
  const barracks = owned.find((e) => sim.world.get(e, Building).buildingType === BARRACKS_TYPE);
  if (barracks === undefined) throw new Error('setup: no barracks');
  const { armies } = planSettlementDefence(sim.world, ctx, terrain, SEAT, true);
  const ground = standGroundOf(sim.world, ctx, terrain, SEAT, NO_ENEMY_GROUND);
  const home = interactionCell(sim.world, ctx, terrain, barracks);
  return fallBack(sim.world, ctx, terrain, SEAT, owned, armies, home, ground, new Set(toTowers));
}

/** The men `commands` send at the enemy, and those they walk past him to their ground. */
function sent(commands: readonly PlayerCommand[]): { striking: Entity[]; gathering: Entity[] } {
  const striking = commands.flatMap((c) =>
    c.kind === 'attackMoveUnitGroup' ? c.members.map((m) => m.entity) : [],
  );
  const gathering = commands.flatMap((c) => (c.kind === 'moveUnit' ? [c.entity] : []));
  return { striking, gathering };
}

describe('an army at the town of a hard seat', () => {
  it('finds men scattered over the town called together, none of them sent at it', () => {
    const sim = seatSim();
    const near = spawn(sim, 5, { x: 30, y: 60 });
    const far = spawn(sim, 5, { x: 30, y: 12 });
    spawn(sim, 18, GATE, FOE);
    const battle = decide(sim);
    expect(battle?.target).toBeNull();
    const { striking, gathering } = sent(battle?.commands ?? []);
    expect(striking).toEqual([]);
    expect(gathering.length).toBeGreaterThan(0);
    expect(battle?.men).toEqual(new Set([...near, ...far]));
  });

  it('leaves the archers called to a tower this decision to go there', () => {
    const sim = seatSim();
    const [called, ...rest] = spawn(sim, 5, { x: 30, y: 60 });
    if (called === undefined) throw new Error('setup: nobody spawned');
    spawn(sim, 18, GATE, FOE);
    const battle = decide(sim, [called]);
    expect(battle?.men).toEqual(new Set(rest));
    expect(sent(battle?.commands ?? []).gathering).not.toContain(called);
  });

  it('is struck by all of them at once at a part of it they can beat', () => {
    const sim = seatSim();
    const band = spawn(sim, 14, { x: 34, y: 56 });
    spawn(sim, 7, GATE, FOE);
    spawn(sim, 20, { x: 6, y: 4 }, FOE);
    const battle = decide(sim);
    expect(battle?.target).not.toBeNull();
    expect(sent(battle?.commands ?? []).striking.sort((a, b) => a - b)).toEqual(band);
  });

  it('keeps them at the part they are already at, however large another is', () => {
    const sim = seatSim();
    const band = spawn(sim, 20, { x: 34, y: 56 });
    spawn(sim, 7, GATE, FOE);
    spawn(sim, 8, { x: 4, y: 20 }, FOE);
    for (const entity of band)
      sim.enqueue(playerCommand(SEAT, { kind: 'attackMoveUnit', entity, x: GATE.x, y: GATE.y }));
    sim.step();
    expect(decide(sim)?.target?.hx).toBeGreaterThan(HQ.x);
  });

  it('takes all of the seat while it is a match for it, and is left to the common answer to a raid once far weaker', () => {
    const answers = (own: number) => {
      const sim = seatSim();
      spawn(sim, own, { x: 34, y: 56 });
      spawn(sim, 7, GATE, FOE);
      return decide(sim)?.men.size ?? null;
    };
    expect(answers(14)).toBe(14);
    expect(answers(24)).toBeNull();
  });

  it('calls in the men out for shoes, and not those out for arms', () => {
    const sim = seatSim();
    spawn(sim, 8, { x: 30, y: 60 });
    const [shoes, arms] = spawn(sim, 2, { x: 30, y: 12 });
    if (shoes === undefined || arms === undefined) throw new Error('setup: nobody spawned');
    for (const [e, group] of [
      [shoes, 'boots'],
      [arms, 'armor'],
    ] as const) {
      sim.world.add(e, EquipOrder, {
        group,
        slot: 0,
        goodType: null,
        returnTo: null,
        stage: 'acquire',
        issuer: 'assistant-grant',
        queued: [],
      });
    }
    spawn(sim, 18, GATE, FOE);
    const { gathering } = sent(decide(sim)?.commands ?? []);
    expect(gathering).toContain(shoes);
    expect(gathering).not.toContain(arms);
  });
});
