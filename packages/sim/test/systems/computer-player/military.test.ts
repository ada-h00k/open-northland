import { type ContentSet, HOUSE_BEHAVIOUR, MISSION_BEHAVIOUR, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  AiControl,
  AssistantRecruit,
  aiControlEntity,
  Building,
  type ComputerDifficulty,
  type ComputerModuleEnables,
  ComputerStrategy,
  computerModuleEnables,
  Engagement,
  EquipOrder,
  endPeace,
  FOG_MODE,
  type FogMode,
  type MilitaryPlan,
  type MilitaryPosture,
  MusterPlan,
  markPlayerDead,
  Owner,
  PlayerOrder,
  Position,
  Settler,
  Stance,
  Stockpile,
  setDiplomacyStance,
  setHouseBehaviour,
  setMatchParticipants,
  stampMissionBehaviour,
  WaveMarch,
} from '../../../src/components/index.js';
import { CommandQueue } from '../../../src/core/command-queue.js';
import type { Command } from '../../../src/core/commands/index.js';
import { PersonalNames } from '../../../src/core/personal-names.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  EventBuffer,
  exportSaveGame,
  parseSaveGame,
  positionOfNode,
  Rng,
  replay,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
  type TerrainMap,
} from '../../../src/index.js';
import { cellAnchorNode, cellOfNode } from '../../../src/nav/halfcell.js';
import type { NodeId } from '../../../src/nav/terrain/index.js';
import {
  AI_PROFILES,
  ARMY_CAP_SOLDIERS,
  ASSAULT_RING_RADIUS_NODES,
  COMPUTER_DECISION_INTERVAL_TICKS,
  campaignObjective,
  militaryModule,
  moduleBeatDue,
  OPENING_WAVE,
  RALLY_HOLD_RADIUS_NODES,
  rallyAt,
  selectPosture,
  shareOf,
  takeCensus,
  WAVE_GATHER_TICKS,
  WAVE_MIN_SOLDIERS,
} from '../../../src/systems/computer-player/index.js';
import { updateComputerIntel } from '../../../src/systems/computer-player/knowledge/intel/update.js';
import { ensureMapBrief } from '../../../src/systems/computer-player/knowledge/map-brief/index.js';
import { campaignOf } from '../../../src/systems/computer-player/military/campaign.js';
import { endMarch } from '../../../src/systems/computer-player/military/march/index.js';
import { ordersFor } from '../../../src/systems/computer-player/strategy/military.js';
import { dynamicBlockOverlay } from '../../../src/systems/footprint/index.js';
import type { SystemContext } from '../../../src/systems/index.js';
import type { MissionScript } from '../../../src/systems/missions/index.js';
import { MILITARY_MODE } from '../../../src/systems/readviews/index.js';
import { interactionCell } from '../../../src/systems/settlers/targets/index.js';
import { manhattan } from '../../../src/systems/spatial/metric.js';
import { entityNode } from '../../../src/systems/spatial/nodes.js';
import type { FogState } from '../../../src/systems/vision/state.js';
import { aiContent } from '../../fixtures/ai-content.js';
import { placing } from '../../fixtures/buildings.js';
import { HOLD_SCRIPT } from '../../fixtures/hold-map.js';
import { grassNodeMap, terrainOf } from '../../fixtures/terrain.js';

/**
 * The strategic AI's military module: the muster it keeps at its barracks door, the pseudo-random size a
 * wave grows to before it leaves there, and who it takes - armed men only, with the recruits still
 * waiting for a weapon left at home.
 */

const VIKING = 1;
/** A nation that waits for the late game. */
const FRANK = 2;
const SEAT = 2;
const FOE = 3;
const GRASS = 0;
const WATER = 1;
const HQ_TYPE = 1;
const FARM_TYPE = 5;
const BARRACKS_TYPE = 12;
const STOCK_TYPE = 13;
const TOWER_TYPE = 15;
const FIST = 31;
const SPEARMAN = 32;
const BOWMAN = 40;
const CIVILIST = 6;

/** The seat's barracks - the muster point every case forms up around. */
const BARRACKS = { x: 30, y: 30 };
/** The enemy seat, far enough that no objective ever falls inside the seat's own muster ring. */
const FOE_HQ = { x: 110, y: 70 };
/** A full opening band, which satisfies any early draw: this many march as soon as they are formed up. */
const CERTAIN_WAVE = OPENING_WAVE.max;

/** A seed whose wave-size draw is the bottom of the band - a bare-minimum group marches. */
const EAGER_SEED = 7;
/** A seed whose draw is the top of the band - that same group is held for a full one. */
const PATIENT_SEED = 43;

function aiSim(map: TerrainMap = grassNodeMap(128, 96), content: ContentSet = aiContent()): Simulation {
  const sim = new Simulation({ seed: 1, content, map });
  // A man spawned tired or hungry would be sent to rest or eat.
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  return sim;
}

function ctxOf(sim: Simulation, seed = EAGER_SEED, tick = 0): SystemContext {
  return {
    content: sim.content,
    rng: new Rng(seed),
    names: new PersonalNames(1, []),
    tick,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    ...(sim.terrain !== undefined ? { terrain: sim.terrain } : {}),
  };
}

function place(sim: Simulation, buildingType: number, at: { x: number; y: number }, owner = SEAT): void {
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, VIKING),
    x: at.x,
    y: at.y,
    owner,
  });
  sim.step();
}

/** Standing settlers of one class, spread two nodes apart so no two share a node. */
function spawn(
  sim: Simulation,
  count: number,
  at: { x: number; y: number },
  jobType = SPEARMAN,
  owner = SEAT,
): Entity[] {
  return spawnAt(
    sim,
    Array.from({ length: count }, (_, i) => ({ x: at.x + 2 * (i % 8), y: at.y + 2 * Math.floor(i / 8) })),
    jobType,
    owner,
  );
}

/** Settlers packed into the hold ring of `at`, so all of them count as one body formed up there. */
function pack(sim: Simulation, count: number, at: { x: number; y: number }, jobType = SPEARMAN): Entity[] {
  const spots: { x: number; y: number }[] = [];
  for (let r = 0; r <= RALLY_HOLD_RADIUS_NODES && spots.length < count; r++) {
    for (let dy = -r; dy <= r && spots.length < count; dy++) {
      const dx = r - Math.abs(dy);
      spots.push({ x: at.x + dx, y: at.y + dy });
      if (dx !== 0 && spots.length < count) spots.push({ x: at.x - dx, y: at.y + dy });
    }
  }
  return spawnAt(sim, spots, jobType, SEAT);
}

function spawnAt(
  sim: Simulation,
  spots: readonly { x: number; y: number }[],
  jobType: number,
  owner: number,
): Entity[] {
  const before = new Set(sim.world.query(Settler));
  for (const { x, y } of spots) {
    sim.enqueueSetup({ kind: 'spawnSettler', jobType, x, y, tribe: VIKING, owner });
  }
  sim.step();
  const spawned = [...sim.world.query(Settler)].filter((e) => !before.has(e));
  // Already in the ATTACK stance the muster holds its men in, so the cases see only the walks it orders.
  for (const entity of spawned) sim.enqueueSetup({ kind: 'setStance', entity, mode: MILITARY_MODE.ATTACK });
  sim.step();
  return spawned;
}

function buildingOfType(sim: Simulation, buildingType: number, owner: number): Entity {
  for (const e of sim.world.query(Building, Owner)) {
    const b = sim.world.get(e, Building);
    if (b.buildingType === buildingType && sim.world.get(e, Owner).player === owner) return e;
  }
  throw new Error(`setup: building ${buildingType} of player ${owner} missing`);
}

/** The barracks door the module measures its muster from, as a node and as coordinates to spawn around. */
function rallyOf(sim: Simulation): { node: NodeId; x: number; y: number } {
  const terrain = terrainOf(sim);
  const node = interactionCell(sim.world, ctxOf(sim), terrain, buildingOfType(sim, BARRACKS_TYPE, SEAT));
  return { node, ...terrain.coordsOf(node) };
}

/** The campaign's orders: the enlistment every fresh fighter gets first (`ai-shared/defence.test.ts`)
 *  is filtered out, so a case reads the muster alone. */
function run(sim: Simulation, seed = EAGER_SEED, tick = 0, missions?: MissionScript): Command[] {
  const ctx = { ...ctxOf(sim, seed, tick), ...(missions === undefined ? {} : { missions }) };
  return [...militaryModule.run(sim.world, ctx, SEAT)].filter((c) => c.kind !== 'setRegeneration');
}

/** Every attack-move of `commands`, a group's members one by one. The recall and the march are both
 *  attack-moves, so where they lead is what tells them apart. */
function walks(commands: readonly Command[]): { entity: Entity; x: number; y: number }[] {
  return commands.flatMap((c) => {
    if (c.kind === 'attackMoveUnit') return [{ entity: c.entity, x: c.x, y: c.y }];
    return c.kind === 'attackMoveUnitGroup' ? c.members.map(({ entity, x, y }) => ({ entity, x, y })) : [];
  });
}

/** The men `commands` walk to their own spot in the ring of `radius` around `centre` - a body spreads out,
 *  so no destination is the centre node itself for everyone. */
function walksInto(
  sim: Simulation,
  commands: readonly Command[],
  centre: { x: number; y: number },
  radius: number,
): Entity[] {
  const terrain = terrainOf(sim);
  const node = terrain.nodeAtClamped(centre.x, centre.y);
  return walks(commands)
    .filter((d) => manhattan(terrain, terrain.nodeAtClamped(d.x, d.y), node) <= radius)
    .map((d) => d.entity);
}

/** The men `commands` call in to the hold ring the seat's whole army is gathered into. */
function gatheringAt(sim: Simulation, commands: readonly Command[], rally: { x: number; y: number }): number {
  const terrain = terrainOf(sim);
  const ctx = ctxOf(sim);
  const { ready, awaitingWeapon } = takeCensus(sim.world, ctx, SEAT);
  const door = terrain.nodeAtClamped(rally.x, rally.y);
  const { holdRadius } = rallyAt(sim.world, ctx, terrain, door, [...ready, ...awaitingWeapon]);
  return walksInto(sim, commands, rally, holdRadius).length;
}

/** The men `commands` send in on `target`: each onto his own spot in the ring around its door, or out
 *  to the gathering point of the wave marching on it. */
function assaulting(sim: Simulation, commands: readonly Command[], target: Entity): Entity[] {
  const terrain = terrainOf(sim);
  const door = terrain.coordsOf(interactionCell(sim.world, ctxOf(sim), terrain, target));
  const march = sim.world.tryGet(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch);
  const wave = march?.target === target ? new Set(march.men) : new Set<Entity>();
  const gathering = walks(commands).flatMap((d) => (wave.has(d.entity) ? [d.entity] : []));
  return [...new Set([...walksInto(sim, commands, door, ASSAULT_RING_RADIUS_NODES), ...gathering])];
}

/** Give the seat a decided strategy holding `plan` and `posture`, as its strategy step would. */
function holdPosture(sim: Simulation, plan: MilitaryPlan, posture: MilitaryPosture): void {
  let carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null) {
    carrier = sim.world.create();
    sim.world.add(carrier, AiControl, {
      player: SEAT,
      computerEnabled: true,
      modules: computerModuleEnables(),
      mapAiEnabled: true,
      difficulty: 'hard',
    });
  }
  const military = {
    ...selectPosture(plan, NO_POSTURE_INPUTS, null),
    posture,
    plan,
    decidedAt: 0,
    challenger: null,
  };
  const economy = { archetype: 'standard' as const, sides: [], evidence: [], decidedAt: 0 };
  sim.world.add(carrier, ComputerStrategy, { economy, military });
}

const NO_POSTURE_INPUTS = {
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

/** A map split by a full-height water column at `waterX`: the two banks are separate walkable
 *  components, so nothing on the far one is reachable. */
function splitNodeMap(width: number, height: number, waterX: number): TerrainMap {
  const typeIds = new Array<number>(width * height).fill(GRASS);
  for (let y = 0; y < height; y++) typeIds[y * width + waterX] = WATER;
  return { resolution: 'half-cell', width, height, typeIds };
}

describe('military module - the muster', () => {
  it('calls an idle soldier inside the settlement in to the barracks door', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const rally = rallyOf(sim);
    const [stray] = spawn(sim, 1, { x: rally.x + RALLY_HOLD_RADIUS_NODES + 2, y: rally.y });
    if (stray === undefined) throw new Error('setup: no soldier');

    const commands = run(sim);
    expect(walks(commands)).toHaveLength(1);
    expect(gatheringAt(sim, commands, rally)).toBe(1);
    expect(commands.some((c) => c.kind === 'attackMoveUnit' && c.entity === stray)).toBe(true);
  });

  it('calls each man in onto a standing place of his own, clear of the door and the men formed up', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const rally = rallyOf(sim);
    const formed = pack(sim, 3, { x: rally.x, y: rally.y + 2 });
    const strays = spawn(sim, 20, { x: rally.x + 3 * RALLY_HOLD_RADIUS_NODES, y: rally.y });

    const terrain = terrainOf(sim);
    const destinations = walks(run(sim)).map((w) => terrain.nodeAtClamped(w.x, w.y));
    expect(destinations).toHaveLength(strays.length);
    expect(new Set(destinations).size).toBe(destinations.length);
    expect(destinations).not.toContain(rally.node);
    for (const e of formed) expect(destinations).not.toContain(entityNode(sim.world, terrain, e));
    const blocked = dynamicBlockOverlay(sim.world, ctxOf(sim), terrain);
    expect(destinations.filter((node) => blocked.has(node))).toEqual([]);
    // One visual cell apart: every place is a cell's centre node.
    for (const node of destinations) {
      const { x, y } = terrain.coordsOf(node);
      const { cx, cy } = cellOfNode(x, y);
      expect(cellAnchorNode(cx, cy)).toEqual({ hx: x, hy: y });
    }
  });

  it('keeps a recruit still waiting for his weapon at home while the wave leaves', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    const rally = rallyOf(sim);
    pack(sim, WAVE_MIN_SOLDIERS, rally);
    const [waiting] = spawn(sim, 1, { x: rally.x + RALLY_HOLD_RADIUS_NODES + 2, y: rally.y });
    if (waiting === undefined) throw new Error('setup: no recruit');
    sim.world.add(waiting, AssistantRecruit, {
      intent: 'trainSword',
      armed: false,
      barracks: buildingOfType(sim, BARRACKS_TYPE, SEAT),
    });
    sim.enqueueSetup({ kind: 'setJob', entity: waiting, jobType: FIST });
    sim.step();

    // The armed men march; he is called in to the barracks to be armed, past any enemy on the way.
    const commands = run(sim);
    expect(assaulting(sim, commands, buildingOfType(sim, HQ_TYPE, FOE))).toHaveLength(WAVE_MIN_SOLDIERS);
    expect(commands).toContainEqual({ kind: 'setStance', entity: waiting, mode: MILITARY_MODE.IGNORE });
    expect(commands.filter((c) => c.kind === 'moveUnit').map((c) => c.entity)).toEqual([waiting]);
  });
});

describe('military module - the campaign', () => {
  /** A seat with a barracks and `count` standing soldiers spread over its settlement, and an enemy seat
   *  with a headquarters. The row spread puts most of them outside the rally ring. */
  function armedSim(count: number, jobType = SPEARMAN, content?: ContentSet, map?: TerrainMap): Simulation {
    const sim = aiSim(map, content);
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    const rally = rallyOf(sim);
    spawn(sim, count, { x: rally.x, y: rally.y + 1 }, jobType);
    return sim;
  }

  /** The same seat with `count` soldiers already formed up at the barracks door - a band ready to leave. */
  function bandSim(count: number, jobType = SPEARMAN, content?: ContentSet, map?: TerrainMap): Simulation {
    const sim = armedSim(0, jobType, content, map);
    pack(sim, count, rallyOf(sim), jobType);
    return sim;
  }

  function seatBand(sim: Simulation): Entity[] {
    return [...sim.world.query(Settler, Owner)].filter((e) => sim.world.get(e, Owner).player === SEAT);
  }

  it('sends the formed band in on the enemy seat, each man onto his own spot around its door', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);

    // The whole pause happened at home, so the wave leaves in one order - and it leaves under an
    // attack-move rather than a focus on the house, which would walk it past everything in between.
    const commands = run(sim);
    expect(assaulting(sim, commands, foeHq)).toHaveLength(WAVE_MIN_SOLDIERS);
    expect(walks(commands)).toHaveLength(WAVE_MIN_SOLDIERS); // nobody recalled
    expect(commands.some((c) => c.kind === 'attackUnit')).toBe(false);
  });

  it('keeps every wave at home through a lobby peace, and sends it the decision the peace ends', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const PEACE_END = 60_000;
    sim.enqueueSetup({ kind: 'setPeaceTime', untilTick: PEACE_END, players: [SEAT, FOE] });
    sim.step();
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);

    expect(assaulting(sim, run(sim, EAGER_SEED, PEACE_END - 1), foeHq)).toEqual([]);
    expect(sim.world.has(buildingOfType(sim, BARRACKS_TYPE, SEAT), MusterPlan)).toBe(false);
    // What the peace system does at the head of the deadline tick, without stepping the whole peace.
    endPeace(sim.world);
    // The band is still the opening one, since the growth counts from the end of the peace.
    expect(assaulting(sim, run(sim, EAGER_SEED, PEACE_END), foeHq)).toHaveLength(WAVE_MIN_SOLDIERS);
  });

  /** The first decision from `tick` on that gives the army of a seat of `difficulty` new orders. */
  function ordersFrom(difficulty: ComputerDifficulty, tick: number): number {
    const { ordersEveryDecisions } = AI_PROFILES[difficulty].army;
    let at = tick;
    while (!moduleBeatDue(at, SEAT, ordersEveryDecisions)) at += COMPUTER_DECISION_INTERVAL_TICKS;
    return at;
  }

  it('keeps the first wave at home until its difficulty lets it march, easy longer than medium', () => {
    for (const difficulty of ['medium', 'easy'] as const) {
      const sim = bandSim(2 * WAVE_MIN_SOLDIERS);
      sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true, difficulty });
      sim.step();
      const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
      const { firstWaveFromTick, strikeShare, ordersEveryDecisions } = AI_PROFILES[difficulty].army;
      const due = ordersFrom(difficulty, firstWaveFromTick);
      const before = due - ordersEveryDecisions * COMPUTER_DECISION_INTERVAL_TICKS;

      expect(assaulting(sim, run(sim, EAGER_SEED, before), foeHq)).toEqual([]);
      const wave = shareOf(2 * WAVE_MIN_SOLDIERS, strikeShare);
      expect(assaulting(sim, run(sim, EAGER_SEED, due), foeHq)).toHaveLength(wave);
    }
    expect(AI_PROFILES.easy.army.firstWaveFromTick).toBeGreaterThan(
      AI_PROFILES.medium.army.firstWaveFromTick,
    );
    expect(AI_PROFILES.hard.army.firstWaveFromTick).toBe(0);
  });

  it('marches with what it has once the gathering window is up', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);

    expect(run(sim, PATIENT_SEED)).toEqual([]);
    expect(run(sim, PATIENT_SEED, WAVE_GATHER_TICKS - 1)).toEqual([]);

    // The window is absolute: keyed on reinforcements, a seat that keeps drafting would gather for the rest
    // of the game and never attack at all.
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toHaveLength(WAVE_MIN_SOLDIERS);
  });

  /** The most enemy fighters a wave of {@link WAVE_MIN_SOLDIERS} alike goes in against: the square of their
   *  share of it stays within the hard seat's cost limit. */
  const AFFORDED_FOES = 3;

  it('holds a formed wave at the door while the assault would cost it too much, and sends it once it does not', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    const tolerated = AFFORDED_FOES;
    const [fallen] = spawn(sim, tolerated + 1, { x: FOE_HQ.x - 20, y: FOE_HQ.y }, SPEARMAN, FOE);
    if (fallen === undefined) throw new Error('setup: no enemy fighter');

    // It gathers no wave it cannot afford, however long the band stands at the door.
    expect(assaulting(sim, run(sim, PATIENT_SEED), foeHq)).toEqual([]);
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toEqual([]);
    expect(sim.world.has(barracks, MusterPlan)).toBe(false);

    // One enemy fighter fewer and the wave can afford it: the band goes in once its own window is up.
    sim.world.destroy(fallen);
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toEqual([]);
    expect(assaulting(sim, run(sim, PATIENT_SEED, 2 * WAVE_GATHER_TICKS), foeHq)).toHaveLength(
      WAVE_MIN_SOLDIERS,
    );
  });

  it('sends no wave while its posture defends or prepares, whatever the odds', () => {
    for (const posture of ['defend', 'prepare'] as const) {
      const sim = bandSim(WAVE_MIN_SOLDIERS);
      holdPosture(sim, 'aggressive', posture);
      const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
      run(sim, PATIENT_SEED);
      expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toEqual([]);
    }
  });

  function setDifficulty(sim: Simulation, difficulty: ComputerDifficulty): void {
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no seat');
    sim.world.mut(carrier, AiControl).difficulty = difficulty;
  }

  it('counts the shooting houses into the price of a wave', () => {
    const base = aiContent();
    // A house bow that fells a man a shot, whatever he wears.
    const damage = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((material) => [String(material), 100_000]));
    const deadly = parseContentSet({
      ...base,
      weapons: base.weapons.map((w) => (w.id === 'house_bow' ? { ...w, damage } : w)),
    });
    const setOut = (content: ContentSet): number => {
      const sim = bandSim(WAVE_MIN_SOLDIERS, SPEARMAN, content);
      holdPosture(sim, 'balanced', 'attack');
      spawn(sim, 10, { x: FOE_HQ.x - 20, y: FOE_HQ.y + 4 }, CIVILIST, FOE);
      return assaulting(sim, run(sim), buildingOfType(sim, HQ_TYPE, FOE)).length;
    };
    expect(setOut(deadly)).toBe(0);
    expect(setOut(base)).toBe(WAVE_MIN_SOLDIERS);
  });

  /** The fewest men a seat of the balanced plan sends out. */
  const BALANCED_WAVE = ordersFor('balanced', 'attack').waveMen;

  /** A wave of {@link BALANCED_WAVE} out on the enemy seat, `raiders` then standing at the seat's barracks and
   *  its posture review answering them, its points at `edgePct` percent of its target's. */
  function raidedWave(
    raiders: number,
    homeMen: number,
    {
      edgePct = 100,
      nation = VIKING,
      missions,
    }: {
      edgePct?: number;
      nation?: number;
      missions?: MissionScript;
    } = {},
  ): boolean {
    const base = aiContent();
    const tribes = [...base.tribes, { typeId: FRANK, id: 'frank', kind: 'civilization' }];
    const sim = bandSim(BALANCED_WAVE, SPEARMAN, parseContentSet({ ...base, tribes }));
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [nation] });
    sim.step();
    holdPosture(sim, 'balanced', 'attack');
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no seat');
    run(sim);
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    expect(sim.world.has(barracks, WaveMarch)).toBe(true);

    spawn(sim, homeMen, { x: BARRACKS.x, y: BARRACKS.y + 6 });
    spawn(sim, raiders, { x: BARRACKS.x + 8, y: BARRACKS.y }, SPEARMAN, FOE);
    const { military } = sim.world.mut(carrier, ComputerStrategy);
    military.posture = 'defend';
    military.evidence = ['underAttack'];
    military.ownPoints = edgePct;
    military.targetPoints = 100;
    run(sim, EAGER_SEED, 0, missions);
    return sim.world.has(barracks, WaveMarch);
  }

  it('calls a wave home for a raid neither the men at home nor the size of its army make light of', () => {
    expect(raidedWave(2, 4)).toBe(true);
    expect(raidedWave(4, 2)).toBe(true);
    expect(raidedWave(BALANCED_WAVE / 2, 2)).toBe(false);
  });

  it('keeps the army of a nation that bides its time at home under a light raid too', () => {
    expect(raidedWave(2, 4, { nation: FRANK })).toBe(false);
  });

  it('sends an army that could take the town alone after the wave storming it, not after one still gathering', () => {
    const sim = bandSim(BALANCED_WAVE);
    holdPosture(sim, 'balanced', 'attack');
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    run(sim);
    const followers = pack(sim, BALANCED_WAVE, rallyOf(sim));
    const joinedAfterWindow = (from: number): boolean => {
      run(sim, EAGER_SEED, from);
      run(sim, EAGER_SEED, from + WAVE_GATHER_TICKS);
      const { men } = sim.world.get(barracks, WaveMarch);
      return followers.every((e) => men.includes(e));
    };
    expect(joinedAfterWindow(0)).toBe(false);
    sim.world.mut(barracks, WaveMarch).gatherAt = null;
    expect(joinedAfterWindow(WAVE_GATHER_TICKS)).toBe(true);
  });

  it('waits for the men its plan sends out at the least', () => {
    const setsOut = (men: number): boolean => {
      const sim = bandSim(men);
      holdPosture(sim, 'balanced', 'attack');
      spawn(sim, BALANCED_WAVE / 3, { x: FOE_HQ.x, y: FOE_HQ.y + 8 }, SPEARMAN, FOE);
      run(sim);
      run(sim, EAGER_SEED, WAVE_GATHER_TICKS);
      return sim.world.has(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch);
    };
    expect(setsOut(BALANCED_WAVE - 1)).toBe(false);
    expect(setsOut(BALANCED_WAVE)).toBe(true);
  });

  it('waits for no whole band against an enemy who can hardly hurt it', () => {
    const sim = bandSim(BALANCED_WAVE - 1);
    holdPosture(sim, 'balanced', 'attack');
    sim.world.destroy(buildingOfType(sim, HQ_TYPE, FOE));
    place(sim, STOCK_TYPE, FOE_HQ, FOE);
    run(sim);
    run(sim, EAGER_SEED, WAVE_GATHER_TICKS);
    expect(sim.world.has(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch)).toBe(true);
  });

  /** The wave of `sim`'s formed band at the enemy town, its `first` house there down this decision. */
  function firstHouseFalls(sim: Simulation): Entity {
    holdPosture(sim, 'balanced', 'attack');
    run(sim);
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    place(sim, TOWER_TYPE, { x: FOE_HQ.x - 20, y: FOE_HQ.y }, FOE);
    const first = buildingOfType(sim, TOWER_TYPE, FOE);
    const march = sim.world.mut(barracks, WaveMarch);
    march.target = first;
    march.gatherAt = null;
    march.men.forEach((e, i) => {
      sim.world.add(
        e,
        Position,
        positionOfNode(FOE_HQ.x - 40 + 2 * (i % 6), FOE_HQ.y + 2 * Math.floor(i / 6)),
      );
    });
    sim.world.destroy(first);
    return barracks;
  }

  it('goes on in a town whose first house fell, at a price no new wave would set out at', () => {
    const sim = bandSim(BALANCED_WAVE);
    const barracks = firstHouseFalls(sim);
    spawn(sim, (2 * BALANCED_WAVE) / 3, { x: FOE_HQ.x, y: FOE_HQ.y + 8 }, SPEARMAN, FOE);
    run(sim);
    expect(sim.world.tryGet(barracks, WaveMarch)?.target).toBe(buildingOfType(sim, HQ_TYPE, FOE));

    endMarch(sim.world, barracks);
    run(sim, EAGER_SEED, WAVE_GATHER_TICKS);
    expect(sim.world.has(barracks, WaveMarch)).toBe(false);
  });

  it('goes on to the last house about it, not to the seat of another enemy across the map', () => {
    const sim = bandSim(BALANCED_WAVE, SPEARMAN, undefined, grassNodeMap(400, 96));
    const barracks = firstHouseFalls(sim);
    sim.world.destroy(buildingOfType(sim, HQ_TYPE, FOE));
    place(sim, STOCK_TYPE, FOE_HQ, FOE);
    place(sim, HQ_TYPE, { x: 380, y: FOE_HQ.y }, FOE + 1);
    run(sim);
    expect(sim.world.tryGet(barracks, WaveMarch)?.target).toBe(buildingOfType(sim, STOCK_TYPE, FOE));
  });

  it('leaves archers by the tower, but for a wave that cannot set out without them', () => {
    const ARCHERS = 6;
    const waveOf = (men: number): number => {
      const sim = bandSim(men - ARCHERS);
      pack(sim, ARCHERS, rallyOf(sim), BOWMAN);
      place(sim, TOWER_TYPE, { x: BARRACKS.x + 14, y: BARRACKS.y });
      holdPosture(sim, 'balanced', 'attack');
      spawn(sim, BALANCED_WAVE / 3, { x: FOE_HQ.x, y: FOE_HQ.y + 8 }, SPEARMAN, FOE);
      run(sim);
      run(sim, EAGER_SEED, WAVE_GATHER_TICKS);
      return sim.world.tryGet(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch)?.men.length ?? 0;
    };
    // One more holds the tower.
    expect(waveOf(BALANCED_WAVE + 1)).toBe(BALANCED_WAVE);
    expect(waveOf(BALANCED_WAVE + 2)).toBe(BALANCED_WAVE);
  });

  it('sends the whole army of a hard seat, and of a lower one no more than its share', () => {
    const waveOf = (difficulty: ComputerDifficulty): number => {
      const sim = bandSim(BALANCED_WAVE);
      holdPosture(sim, 'balanced', 'attack');
      setDifficulty(sim, difficulty);
      spawn(sim, BALANCED_WAVE, SCATTERED);
      const due = ordersFrom(difficulty, AI_PROFILES[difficulty].army.firstWaveFromTick);
      run(sim, EAGER_SEED, due);
      run(sim, EAGER_SEED, ordersFrom(difficulty, due + WAVE_GATHER_TICKS));
      return sim.world.get(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch).men.length;
    };
    const all = 2 * BALANCED_WAVE;
    expect(waveOf('hard')).toBe(all);
    expect(waveOf('medium')).toBe(shareOf(all, AI_PROFILES.medium.army.strikeShare));
    expect(waveOf('easy')).toBe(shareOf(all, AI_PROFILES.easy.army.strikeShare));
  });

  it('leaves it out under a light raid only while the seat keeps the edge that holds an attack', () => {
    expect(raidedWave(2, 4, { edgePct: 95 })).toBe(true);
    expect(raidedWave(2, 4, { edgePct: 80 })).toBe(false);
  });

  it('leaves it out under a light raid though the map pays for an area, while the seat does not play for it', () => {
    expect(raidedWave(2, 4, { missions: HOLD_SCRIPT })).toBe(true);
  });

  it("weighs the wave alone, since the seat's own tower garrison wins it nothing", () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const rally = rallyOf(sim);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    spawn(sim, AFFORDED_FOES + 1, { x: FOE_HQ.x - 20, y: FOE_HQ.y }, SPEARMAN, FOE);
    place(sim, TOWER_TYPE, { x: rally.x - 30, y: rally.y }, SEAT);
    const tower = buildingOfType(sim, TOWER_TYPE, SEAT);
    for (const archer of spawn(sim, 2, { x: rally.x - 26, y: rally.y }, BOWMAN)) {
      sim.enqueueSetup({ kind: 'assignWorker', entity: archer, building: tower, jobPriority: [BOWMAN] });
    }
    sim.step();
    expect(run(sim, PATIENT_SEED).some((c) => c.kind === 'attackMoveUnitGroup')).toBe(false);
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toEqual([]);
  });

  it('marches on the window even while the seat keeps drafting', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const rally = rallyOf(sim);

    // Reinforcements must not postpone the wave: a seat that keeps raising men would otherwise gather for
    // the rest of the game and never attack at all.
    for (let joined = 0; joined * 600 < WAVE_GATHER_TICKS; joined++) {
      expect(run(sim, PATIENT_SEED, joined * 600)).toEqual([]);
      pack(sim, 1, { x: rally.x + joined, y: rally.y + 2 });
    }

    expect(
      assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), buildingOfType(sim, HQ_TYPE, FOE)),
    ).not.toEqual([]);
  });

  it('sends a band left nearer the enemy than home out with the next wave, never on its own', () => {
    const sim = armedSim(0);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    spawn(sim, WAVE_MIN_SOLDIERS, FORWARD);

    // Short of its draw it comes home; the wave it is part of takes it along from where it stands.
    expect(assaulting(sim, run(sim, PATIENT_SEED), foeHq)).toEqual([]);
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toHaveLength(WAVE_MIN_SOLDIERS);
  });

  it('waits for most of the men at home, and takes those out for gear along', () => {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    const errands = spawn(sim, WAVE_MIN_SOLDIERS, SCATTERED);
    for (const e of errands) {
      const { x, y } = terrainOf(sim).coordsOf(entityNode(sim.world, terrainOf(sim), e));
      sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: x + 20, y });
    }
    sim.step();
    expect(assaulting(sim, run(sim), foeHq)).toEqual([]);
    run(sim, EAGER_SEED, WAVE_GATHER_TICKS);
    const wave = sim.world.get(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch);
    expect(wave.men).toHaveLength(2 * WAVE_MIN_SOLDIERS);
  });

  it('sends no man of a wave to the coin drill as it leaves', () => {
    const base = aiContent();
    const COIN = 60;
    const COIN_DRILL_ATOMIC = 90;
    const SEATS = 3;
    const content = parseContentSet({
      ...base,
      goods: [...base.goods, { typeId: COIN, id: 'coin', weight: 1 }],
      buildings: base.buildings.map((b) =>
        b.typeId === BARRACKS_TYPE
          ? { ...b, schoolSize: SEATS, stock: [{ goodType: COIN, capacity: 100, input: false }] }
          : b,
      ),
      atomicAnimations: [
        ...base.atomicAnimations,
        {
          id: 'viking_soldier_train',
          name: 'viking_soldier_train',
          length: 4,
          events: [
            { at: 1, type: 30, value: -1 },
            { at: 2, type: 29, value: 25 },
          ],
        },
      ],
      tribes: base.tribes.map((tribe) =>
        tribe.typeId === VIKING
          ? {
              ...tribe,
              atomicBindings: [
                ...tribe.atomicBindings,
                { jobType: FIST, atomicId: COIN_DRILL_ATOMIC, animation: 'viking_soldier_train' },
              ],
            }
          : tribe,
      ),
    });
    const drilled = (commands: readonly Command[]): Entity[] =>
      commands.flatMap((c) => (c.kind === 'orderCoinDrill' ? [c.entity] : []));
    // Against a town near its own a wave goes straight in, its archers ordered after the rest.
    for (const nearTown of [undefined, { x: 66, y: 50 }]) {
      const sim = bandSim(WAVE_MIN_SOLDIERS, SPEARMAN, content);
      const archers = spawn(sim, SEATS, rallyOf(sim), BOWMAN);
      if (nearTown !== undefined) place(sim, HQ_TYPE, nearTown, FOE);
      const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
      sim.world.mut(barracks, Stockpile).amounts.set(COIN, SEATS);
      // The same men at the door of a seat that builds up go to drill.
      holdPosture(sim, 'balanced', 'prepare');
      expect(drilled(run(sim))).toHaveLength(SEATS);

      holdPosture(sim, 'balanced', 'attack');
      const launch = run(sim);
      const { men, gatherAt } = sim.world.get(barracks, WaveMarch);
      expect(men).toHaveLength(WAVE_MIN_SOLDIERS + archers.length);
      expect(gatherAt === null).toBe(nearTown !== undefined);
      expect(drilled(launch)).toEqual([]);
    }
  });

  it('leaves a man to his walk across open land from one of its houses to another', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const outpost = { x: BARRACKS.x + 90, y: BARRACKS.y };
    place(sim, STOCK_TYPE, outpost);
    const [walker] = spawn(sim, 1, { x: BARRACKS.x + 45, y: BARRACKS.y });
    if (walker === undefined) throw new Error('setup: no soldier');
    const recalled = (): boolean => run(sim).some((c) => c.kind === 'moveUnit' && c.entity === walker);
    const send = (x: number): void => {
      sim.enqueueSetup({ kind: 'attackMoveUnit', entity: walker, x, y: BARRACKS.y });
      sim.step();
    };
    send(outpost.x - 4);
    expect(recalled()).toBe(false);
    send(BARRACKS.x + 47);
    expect(recalled()).toBe(true);
  });

  it('calls a man home off the enemy town on a plain walk, whatever he fights there', () => {
    const sim = armedSim(0);
    const [stray] = spawn(sim, 1, { x: FOE_HQ.x - 20, y: FOE_HQ.y });
    if (stray === undefined) throw new Error('setup: no soldier');
    sim.enqueueSetup({ kind: 'attackMoveUnit', entity: stray, x: FOE_HQ.x - 10, y: FOE_HQ.y });
    sim.step();
    const rally = rallyOf(sim);
    const recall = run(sim, PATIENT_SEED);
    expect(recall).toContainEqual({ kind: 'moveUnit', entity: stray, x: rally.x, y: rally.y });
    expect(walks(recall)).toEqual([]);
  });

  it('calls nobody home for a seat without a barracks, nor one the map gave a walk or put beyond control', () => {
    /** Whether a man out by the enemy's town on an attack-move is walked home. */
    const recalled = (building: number, mapHold: 'none' | 'walk' | 'guard' = 'none'): boolean => {
      const sim = aiSim();
      place(sim, building, BARRACKS);
      place(sim, HQ_TYPE, FOE_HQ, FOE);
      const [man] = spawn(sim, 1, { x: FOE_HQ.x - 20, y: FOE_HQ.y });
      if (man === undefined) throw new Error('setup: no soldier');
      sim.enqueueSetup({ kind: 'attackMoveUnit', entity: man, x: FOE_HQ.x - 10, y: FOE_HQ.y });
      sim.step();
      if (mapHold === 'walk') sim.world.mut(man, PlayerOrder).scripted = true;
      if (mapHold === 'guard') stampMissionBehaviour(sim.world, man, MISSION_BEHAVIOUR.NOT_CONTROLLABLE);
      return run(sim, PATIENT_SEED).some((c) => c.kind === 'moveUnit' && c.entity === man);
    };
    expect(recalled(BARRACKS_TYPE)).toBe(true);
    expect(recalled(BARRACKS_TYPE, 'walk')).toBe(false);
    expect(recalled(BARRACKS_TYPE, 'guard')).toBe(false);
    expect(recalled(STOCK_TYPE)).toBe(false);
  });

  it('puts an armed man back on the attack when the barracks he was to gather at is gone', () => {
    const sim = aiSim();
    place(sim, STOCK_TYPE, BARRACKS);
    const [armed] = spawn(sim, 1, { x: BARRACKS.x + 6, y: BARRACKS.y });
    if (armed === undefined) throw new Error('setup: no soldier');
    sim.enqueueSetup({ kind: 'setStance', entity: armed, mode: MILITARY_MODE.IGNORE });
    sim.step();
    expect(run(sim)).toContainEqual({ kind: 'setStance', entity: armed, mode: MILITARY_MODE.ATTACK });
  });

  it('gives its unarmed recruits their own stance back once the seat is handed over', () => {
    const sim = armedSim(0);
    const [recruit] = spawn(sim, 1, { x: BARRACKS.x + 6, y: BARRACKS.y }, FIST);
    const [posted] = spawn(sim, 1, { x: BARRACKS.x + 9, y: BARRACKS.y });
    if (recruit === undefined || posted === undefined) throw new Error('setup: no men');
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
    for (const entity of [recruit, posted])
      sim.enqueueSetup({ kind: 'setStance', entity, mode: MILITARY_MODE.IGNORE });
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: false });
    sim.step();
    expect(sim.world.get(recruit, Stance).mode).toBe(MILITARY_MODE.DEFEND);
    expect(sim.world.get(posted, Stance).mode).toBe(MILITARY_MODE.IGNORE);
  });

  /** Ground between the two settlements nearer the foe's door than the seat's own, clear of the foe's men,
   *  where a body of forward men stands in rows of {@link FORWARD_ROW}. */
  const FORWARD = { x: 56, y: 70 };
  const FORWARD_ROW = 15;
  /** The far corner the rival's army stands in: out of reach of the forward ground, so nobody there is
   *  in a fight when the wave is judged. */
  const FOE_CAMP = { x: 96, y: 4 };

  /** Where the rest of a capped army stands scattered, in rows of eight: outside the hold ring even a
   *  band of the cap is gathered into, and nearer home than the objective. */
  const SCATTERED = { x: 2, y: 56 };

  /** A seat at the {@link ARMY_CAP_SOLDIERS} against `foes`, four for five of the men who are to go in: dearer
   *  than a wave below the cap pays, short of what it turns back from. `WAVE_MIN_SOLDIERS` stand formed at the
   *  door and the rest of the army scattered over the settlement, walking in. */
  function cappedSim(foes = (ARMY_CAP_SOLDIERS * 4) / 5): {
    sim: Simulation;
    scattered: Entity[];
    rally: { x: number; y: number };
  } {
    const sim = bandSim(WAVE_MIN_SOLDIERS);
    const rally = rallyOf(sim);
    spawn(sim, foes, FOE_CAMP, SPEARMAN, FOE);
    expect(run(sim, PATIENT_SEED, WAVE_GATHER_TICKS)).toEqual([]);
    const scattered = spawn(sim, ARMY_CAP_SOLDIERS - WAVE_MIN_SOLDIERS, SCATTERED);
    return { sim, scattered, rally };
  }

  it('sends the whole army in one wave once it reaches the hard cap, whatever the draw, and keeps it out', () => {
    const { sim, scattered, rally } = cappedSim();
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    // The cap counts every live fighter, and the door calls the scattered men in rather than sending the
    // few that stand at it: an army leaves whole, never in the bands that form up between decisions.
    const held = run(sim, PATIENT_SEED, WAVE_GATHER_TICKS);
    expect(assaulting(sim, held, foeHq)).toEqual([]);
    expect(gatheringAt(sim, held, rally)).toBe(scattered.length);
    expect(sim.world.has(barracks, MusterPlan)).toBe(true);

    // Nobody left walking in, the whole army goes in at the dearer price: the men standing forward of the
    // door, nearer the objective than home, press on with the wave rather than walk back to form up.
    for (const e of scattered) sim.world.destroy(e);
    spawnAt(
      sim,
      scattered.map((_, i) => ({
        x: FORWARD.x + 2 * (i % FORWARD_ROW),
        y: FORWARD.y + 2 * Math.floor(i / FORWARD_ROW),
      })),
      SPEARMAN,
      SEAT,
    );
    expect(seatBand(sim)).toHaveLength(ARMY_CAP_SOLDIERS);
    const wave = run(sim, PATIENT_SEED, WAVE_GATHER_TICKS);
    expect(walks(wave)).toHaveLength(ARMY_CAP_SOLDIERS);
    // Every man ordered out, none called in: the band at the door on its first leg, the rest onto the ring.
    expect(assaulting(sim, wave, foeHq)).toHaveLength(ARMY_CAP_SOLDIERS);
    expect(sim.world.has(barracks, MusterPlan)).toBe(false);

    // The next decision marches on: a wave is never sent at a price it turns back from.
    run(sim, PATIENT_SEED, WAVE_GATHER_TICKS);
    expect(sim.world.has(barracks, WaveMarch)).toBe(true);
  });

  it('keeps even a capped army home before a fight it would lose to its last man', () => {
    const { sim, scattered } = cappedSim(ARMY_CAP_SOLDIERS + 2 * WAVE_MIN_SOLDIERS);
    for (const e of scattered) sim.world.destroy(e);
    pack(sim, ARMY_CAP_SOLDIERS - WAVE_MIN_SOLDIERS, FORWARD);
    run(sim, PATIENT_SEED, 2 * WAVE_GATHER_TICKS);
    expect(sim.world.has(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch)).toBe(false);
  });

  it('turns a wave back once its men cannot win any more, but nobody off the gear he fetches', () => {
    const sim = bandSim(2 * WAVE_MIN_SOLDIERS);
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    run(sim);
    const { men } = sim.world.get(barracks, WaveMarch);
    const [fetching, ...marchers] = men;
    if (fetching === undefined) throw new Error('setup: no wave');
    spawn(sim, 4 * WAVE_MIN_SOLDIERS, { x: FOE_HQ.x - 20, y: FOE_HQ.y }, SPEARMAN, FOE);
    sim.world.add(fetching, EquipOrder, {
      group: 'armor',
      slot: 0,
      goodType: null,
      returnTo: null,
      stage: 'acquire',
      issuer: 'assistant-grant',
      queued: [],
    });

    const recalled = run(sim).flatMap((c) => (c.kind === 'moveUnit' ? [c.entity] : []));
    expect(recalled).toEqual(marchers);
    expect(sim.world.has(barracks, WaveMarch)).toBe(false);
  });

  it('does not hold a capped army past the gather window for men who never walk in', () => {
    const { sim } = cappedSim(WAVE_MIN_SOLDIERS - 1);
    const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
    expect(assaulting(sim, run(sim, PATIENT_SEED, WAVE_GATHER_TICKS), foeHq)).toEqual([]);
    // All of it goes, the men still walking in after the band at the door.
    expect(assaulting(sim, run(sim, PATIENT_SEED, 2 * WAVE_GATHER_TICKS), foeHq)).toHaveLength(
      ARMY_CAP_SOLDIERS,
    );
  });

  it('sends an all-archer army rather than benching it for a swordsman it will never own', () => {
    // Nobody in the whole army fights in reach, so the melee core is waived: holding out for a front
    // rank the seat cannot raise would bench its army for the rest of the game.
    const sim = bandSim(CERTAIN_WAVE, BOWMAN);
    expect(assaulting(sim, run(sim), buildingOfType(sim, HQ_TYPE, FOE))).toHaveLength(CERTAIN_WAVE);
  });

  it('calls everyone home when there is nothing left to march on', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const rally = rallyOf(sim);
    const [survivor] = spawn(sim, 1, { x: rally.x + 60, y: rally.y });
    if (survivor === undefined) throw new Error('setup: no soldier');

    const commands = run(sim);
    expect(walks(commands)).toHaveLength(1);
    expect(gatheringAt(sim, commands, rally)).toBe(1);
    expect(commands.some((c) => c.kind === 'attackMoveUnit' && c.entity === survivor)).toBe(true);
  });
});

describe('military module - the objective', () => {
  function targetOf(sim: Simulation): Entity | null {
    const objective = campaignObjective(sim.world, ctxOf(sim), terrainOf(sim), SEAT, rallyOf(sim).node);
    return objective?.entity ?? null;
  }

  it('marches on people only where no building is left, not where every one is too dear', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, STOCK_TYPE, { x: 80, y: 30 }, FOE);
    const [person] = spawn(sim, 1, { x: 60, y: 30 }, CIVILIST, FOE);
    const cheap = (o: { entity: Entity }): boolean => o.entity === person;
    const objective = (): Entity | undefined =>
      campaignOf(sim.world, ctxOf(sim), terrainOf(sim), SEAT, rallyOf(sim).node).objective(cheap)?.entity;
    expect(objective()).toBeUndefined();
    sim.world.destroy(buildingOfType(sim, STOCK_TYPE, FOE));
    expect(objective()).toBe(person);
  });

  it('falls back to another standing enemy building, then to enemy people', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, FARM_TYPE, { x: 60, y: 30 }, FOE); // no hitpoints in this content - nothing to strike
    place(sim, STOCK_TYPE, { x: 80, y: 30 }, FOE);

    const store = buildingOfType(sim, STOCK_TYPE, FOE);
    expect(targetOf(sim)).toBe(store);

    // With the store gone, the seat marches on the enemy's people.
    sim.world.destroy(store);
    const [villager] = spawn(sim, 1, { x: 70, y: 40 }, CIVILIST, FOE);
    expect(targetOf(sim)).toBe(villager);
  });

  it('marches past a house a map script made indestructible to one it can raze', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    place(sim, STOCK_TYPE, { x: 80, y: 30 }, FOE);
    const seat = buildingOfType(sim, HQ_TYPE, FOE);
    setHouseBehaviour(sim.world, seat, HOUSE_BEHAVIOUR.INDESTRUCTIBLE, true);

    expect(targetOf(sim)).toBe(buildingOfType(sim, STOCK_TYPE, FOE));
    setHouseBehaviour(sim.world, seat, HOUSE_BEHAVIOUR.INDESTRUCTIBLE, false);
    expect(targetOf(sim)).toBe(seat);
  });

  it('ignores an enemy it cannot walk to', () => {
    const sim = aiSim(splitNodeMap(128, 96, 64));
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE); // the far bank

    expect(targetOf(sim)).toBeNull();
  });

  it('never marches on an ally: a non-enemy stance strips the seat of objectives', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    setDiplomacyStance(sim.world, SEAT, FOE, 'friend');

    expect(targetOf(sim)).toBeNull();

    // Back at war, the same seat is a war aim again - the objective obeys the same directed stance
    // the CombatSystem engages on, so a wave never marches on an order the fight would refuse.
    setDiplomacyStance(sim.world, SEAT, FOE, 'enemy');
    expect(targetOf(sim)).toBe(buildingOfType(sim, HQ_TYPE, FOE));
  });

  it('leaves alone the houses a beaten player left standing', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    setMatchParticipants(sim.world, [SEAT, FOE]);
    expect(targetOf(sim)).toBe(buildingOfType(sim, HQ_TYPE, FOE));
    markPlayerDead(sim.world, FOE);
    expect(targetOf(sim)).toBeNull();
  });

  it('marches on the enemy seat over a closer tower and an even closer barn', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const rally = rallyOf(sim);
    place(sim, STOCK_TYPE, { x: rally.x + 20, y: rally.y }, FOE);
    place(sim, TOWER_TYPE, { x: rally.x + 40, y: rally.y }, FOE);
    place(sim, HQ_TYPE, FOE_HQ, FOE);

    // The tiers are the CombatSystem's own siege priority: seat, then towers, then the rest.
    expect(targetOf(sim)).toBe(buildingOfType(sim, HQ_TYPE, FOE));
    sim.world.destroy(buildingOfType(sim, HQ_TYPE, FOE));
    expect(targetOf(sim)).toBe(buildingOfType(sim, TOWER_TYPE, FOE));
  });

  it('marches on an enemy construction site when nothing of his is finished', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      x: FOE_HQ.x,
      y: FOE_HQ.y,
      owner: FOE,
      underConstruction: true,
    });
    sim.step();
    const site = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (site === undefined) throw new Error('setup: the enemy building site was refused');

    // A site holds a live pool from its first hitpoint and can be razed, so denying the expansion is a
    // war aim like any other building.
    expect(targetOf(sim)).toBe(site);

    // It is tiered by what it is being built into, so a nearer headquarters foundation outranks the
    // finished seat behind it - one blow denies the expansion, and the real seat is next.
    place(sim, HQ_TYPE, { x: FOE_HQ.x + 10, y: FOE_HQ.y }, FOE);
    expect(targetOf(sim)).toBe(site);
  });
});

// These drive the real tick schedule for a full march.
describe('what a wave sets out with', () => {
  /** The men the seat of `difficulty` has sent out once its gathering window has closed, `from` on at the earliest. */
  function sentOut(
    sim: Simulation,
    difficulty: ComputerDifficulty,
    from: number,
    fog?: FogState,
  ): readonly Entity[] {
    holdPosture(sim, 'balanced', 'attack');
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: the seat has no computer player');
    sim.world.mut(carrier, AiControl).difficulty = difficulty;
    const { ordersEveryDecisions } = AI_PROFILES[difficulty].army;
    for (const earliest of [from, from + WAVE_GATHER_TICKS]) {
      let tick = earliest;
      while (!moduleBeatDue(tick, SEAT, ordersEveryDecisions)) tick += COMPUTER_DECISION_INTERVAL_TICKS;
      const ctx = { ...ctxOf(sim, EAGER_SEED, tick), ...(fog === undefined ? {} : { fog }) };
      if (fog !== undefined) updateComputerIntel(sim.world, ctx, [SEAT]);
      militaryModule.run(sim.world, ctx, SEAT);
    }
    return sim.world.tryGet(buildingOfType(sim, BARRACKS_TYPE, SEAT), WaveMarch)?.men ?? [];
  }

  it('keeps a front rank in the part of its army a lower level sends', () => {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    place(sim, HQ_TYPE, FOE_HQ, FOE);
    const { x, y } = rallyOf(sim);
    const bows = pack(sim, 12, { x, y }, BOWMAN);
    const spears = spawn(sim, 10, { x: x - 8, y: y + 8 }, SPEARMAN);
    const sent = sentOut(sim, 'easy', AI_PROFILES.easy.army.firstWaveFromTick);
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.length).toBeLessThan(bows.length + spears.length);
    expect(sent.filter((e) => spears.includes(e)).length).toBeGreaterThanOrEqual(5);
  });

  it('is no handful of men sent at a town whose army nobody has seen', () => {
    const HANDFUL = 6;
    const sentUnder = (mode: FogMode): number => {
      const sim = aiSim();
      place(sim, BARRACKS_TYPE, BARRACKS);
      place(sim, HQ_TYPE, FOE_HQ, FOE);
      pack(sim, HANDFUL, rallyOf(sim));
      const { fog } = sim;
      if (fog === undefined) throw new Error('setup: a mapped sim has fog');
      fog.activeMode = mode;
      ensureMapBrief(sim.world, ctxOf(sim));
      return sentOut(sim, 'hard', 0, fog).length;
    };
    expect(sentUnder(FOG_MODE.CLASSIC_FOG_OF_WAR)).toBe(0);
    expect(sentUnder(FOG_MODE.OFF)).toBe(HANDFUL);
  });
});

describe('military module - the live seat', () => {
  /** Ticks to watch a wave: the seat calls its men in to the barracks door, holds them there for the size
   *  it drew or the patience window, and marches them the whole way from there. */
  const MARCH_TICKS = 4000;
  /** Long enough for several decisions: an enabled seat calls its band in on its first one. */
  const OFF_WATCH_TICKS = 400;
  /** A band big enough for a wave of any plan the seat draws. */
  const WAR_BAND = ordersFor('defensive', 'attack').waveMen;

  /** An AI-driven seat with a barracks and a wave, and an enemy seat within marching reach. */
  function warSim(modules?: Partial<ComputerModuleEnables>): Simulation {
    const sim = aiSim();
    place(sim, BARRACKS_TYPE, BARRACKS);
    const rally = rallyOf(sim);
    place(sim, HQ_TYPE, { x: rally.x + 40, y: rally.y + 20 }, FOE);
    spawn(sim, WAR_BAND, { x: rally.x, y: rally.y + 1 });
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true, ...(modules ? { modules } : {}) });
    return sim;
  }

  /** How close the seat's nearest fighter has come to `target`, in half-cell nodes. */
  function closestApproach(sim: Simulation, target: Entity): number {
    const terrain = terrainOf(sim);
    const door = interactionCell(sim.world, ctxOf(sim), terrain, target);
    let best = Number.POSITIVE_INFINITY;
    for (const e of sim.world.query(Settler, Owner)) {
      if (sim.world.get(e, Owner).player !== SEAT) continue;
      best = Math.min(best, manhattan(terrain, entityNode(sim.world, terrain, e), door));
    }
    return best;
  }

  /** One live war, run once and shared by the cases that only read it. */
  let war: { sim: Simulation; foeHq: Entity; start: number } | undefined;
  function liveWar(): { sim: Simulation; foeHq: Entity; start: number } {
    if (war === undefined) {
      const sim = warSim();
      const foeHq = buildingOfType(sim, HQ_TYPE, FOE);
      const start = closestApproach(sim, foeHq);
      sim.run(MARCH_TICKS);
      war = { sim, foeHq, start };
    }
    return war;
  }

  it('sends the wave through the real tick schedule, and it closes on the enemy seat', () => {
    const { sim, foeHq, start } = liveWar();

    // The band walks under attack-moves, never under a focus on the house - which would resolve ahead of
    // its own sight and carry it past everything in between.
    expect(sim.commands.log.some((c) => c.command.kind === 'attackMoveUnit')).toBe(true);
    expect(sim.commands.log.some((c) => c.command.kind === 'attackUnit')).toBe(false);
    expect(start).toBeGreaterThan(ASSAULT_RING_RADIUS_NODES);
    expect(closestApproach(sim, foeHq)).toBeLessThanOrEqual(ASSAULT_RING_RADIUS_NODES);

    // And they are fighting the house rather than standing beside it: the march carries no focus, so the
    // siege is theirs to acquire by sight once they arrive.
    const besieging = [...sim.world.query(Settler, Owner)].filter(
      (e) => sim.world.get(e, Owner).player === SEAT && sim.world.has(e, Engagement),
    );
    expect(besieging.length).toBeGreaterThan(0);
  });

  it('carries the wave being gathered through a save', () => {
    const sim = warSim();
    const barracks = buildingOfType(sim, BARRACKS_TYPE, SEAT);
    while (!sim.world.has(barracks, MusterPlan)) {
      if (sim.tick > MARCH_TICKS) throw new Error('setup: no wave was ever drawn');
      sim.step();
    }

    const bytes = serializeSaveGame(exportSaveGame(sim));
    const restored = restoreSimulation(parseSaveGame(JSON.parse(bytes)), {
      content: aiContent(),
      map: grassNodeMap(128, 96),
    });
    expect(restored.hashState()).toBe(sim.hashState());
    expect(serializeSaveGame(exportSaveGame(restored))).toBe(bytes);
  });

  it('stays out of the war when the seat has its military module switched off', () => {
    const sim = warSim({ military: false });
    sim.run(OFF_WATCH_TICKS);
    expect(sim.commands.log.some((c) => c.command.kind === 'attackMoveUnit')).toBe(false);
  });

  it('replays the live war log, re-issued marches included, to the same state', () => {
    const live = liveWar().sim;

    const replayed = replay({
      content: aiContent(),
      seed: 1,
      map: grassNodeMap(128, 96),
      log: live.commands.log,
      untilTick: live.tick, // the setup steps count too, so replay to the live run's own clock
    });
    expect(replayed.hashState()).toBe(live.hashState());
  });
});
