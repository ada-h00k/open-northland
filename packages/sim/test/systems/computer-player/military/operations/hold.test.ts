import { describe, expect, it } from 'vitest';
import {
  AiControl,
  addPaper,
  aiControlEntity,
  Building,
  type ComputerDifficulty,
  ComputerStrategy,
  computerModuleEnables,
  createMissionState,
  EquipOrder,
  Fleeing,
  FOG_MODE,
  MapAiState,
  type MilitaryPlan,
  type MilitaryPosture,
  type MilitaryRule,
  markPlayerDead,
  Owner,
  Position,
  Settler,
  Stance,
  Stockpile,
  setDiplomacyStance,
  setMatchParticipants,
  setPlayerPlacementTribes,
  setSettlerJob,
} from '../../../../../src/components/index.js';
import { CommandQueue } from '../../../../../src/core/command-queue.js';
import type { PlayerCommand } from '../../../../../src/core/commands/index.js';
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
import { hexDistance, positionOfNode } from '../../../../../src/nav/halfcell.js';
import {
  COMPUTER_DECISION_INTERVAL_TICKS,
  moduleBeatDue,
} from '../../../../../src/systems/ai-shared/cadence.js';
import {
  HOLD_FORT_MARGIN_POINTS,
  holdAreaOf,
  holdForts,
} from '../../../../../src/systems/ai-shared/hold-ground.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import { garrisonSlots } from '../../../../../src/systems/ai-shared/military/defence/posts.js';
import { AI_PROFILES, shareOf } from '../../../../../src/systems/computer-player/difficulty.js';
import { minutesToTicks } from '../../../../../src/systems/computer-player/game-phase.js';
import { militaryModule, selectPosture } from '../../../../../src/systems/computer-player/index.js';
import { ASSUMED_PEACE_TICKS } from '../../../../../src/systems/computer-player/military/deadline.js';
import { stayingGuardians } from '../../../../../src/systems/computer-player/military/operations/hold-area.js';
import {
  HOLD_HOME_FLOOR_MEN,
  HOLD_LOOK_EVERY_DECISIONS,
  HOLD_MARCH_TIMEOUT_TICKS,
} from '../../../../../src/systems/computer-player/military/operations/hold-band.js';
import { papersKeptForHold } from '../../../../../src/systems/computer-player/military/operations/hold-fort.js';
import { ARMY_CAP_SOLDIERS } from '../../../../../src/systems/computer-player/military/plan.js';
import type { SystemContext } from '../../../../../src/systems/index.js';
import { type MissionScript, SUCCESSFUL_IF } from '../../../../../src/systems/missions/index.js';
import { MILITARY_MODE } from '../../../../../src/systems/readviews/index.js';
import { interactionCell } from '../../../../../src/systems/settlers/targets/index.js';
import { assignedWorkers } from '../../../../../src/systems/stores/assigned-workers.js';
import { cellOfNode } from '../../../../../src/systems/vision/gates.js';
import type { FogState } from '../../../../../src/systems/vision/state.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import {
  CENTRE,
  CHECKS,
  HOLD_SCRIPT,
  RANGE,
  REINFORCEMENT,
  SEAT_WIN,
} from '../../../../fixtures/hold-map.js';
import { grassNodeMap, terrainOf } from '../../../../fixtures/terrain.js';
import { type OperationView, seatOperationsOf } from './view.js';

const VIKING = 1;
const SEAT = 2;
const FOE = 3;
const FRIEND = 4;
const HQ_TYPE = 1;
const BARRACKS_TYPE = 12;
const STOCK_TYPE = 13;
const TOWER_TYPE = 15;
const SPEARMAN = 32;
const WOOD = 1;
/** The wood the fixture's tower is built of. */
const TOWER_WOOD = 2;
const BOWMAN = 40;
const SEED = 7;

const BARRACKS = { x: 30, y: 30 };
/** Men at the door: the home floor plus a band's worth. */
const ARMY = 17;
const DECISION = COMPUTER_DECISION_INTERVAL_TICKS;

function aiSim(): Simulation {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
  // A man spawned tired or hungry would be sent to rest or eat.
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  return sim;
}

function ctxOf(sim: Simulation, tick: number, fog?: FogState): SystemContext {
  return {
    content: aiContent(),
    rng: new Rng(SEED),
    names: new PersonalNames(1, []),
    tick,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    missions: HOLD_SCRIPT,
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

/** `count` men of `jobType` on a tight grid around `at`. */
function band(sim: Simulation, count: number, at: { x: number; y: number }, owner = SEAT): Entity[] {
  const before = new Set(sim.world.query(Settler));
  for (let i = 0; i < count; i++) {
    const x = at.x - 4 + 2 * (i % 5);
    const y = at.y + 2 * Math.floor(i / 5);
    sim.enqueueSetup({ kind: 'spawnSettler', jobType: SPEARMAN, x, y, tribe: VIKING, owner });
  }
  sim.step();
  return [...sim.world.query(Settler)].filter((e) => !before.has(e));
}

/** Gives `player` machine identity with only its map AI on: no computer controller runs it. */
function mapAiSeat(sim: Simulation, player: number, difficulty: ComputerDifficulty = 'hard'): void {
  const carrier = sim.world.create();
  sim.world.add(carrier, AiControl, {
    player,
    computerEnabled: false,
    modules: computerModuleEnables(),
    mapAiEnabled: true,
    difficulty,
  });
}

function holdPosture(
  sim: Simulation,
  plan: MilitaryPlan,
  posture: MilitaryPosture,
  evidence?: MilitaryRule[],
  difficulty: ComputerDifficulty = 'hard',
): void {
  let carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null) {
    carrier = sim.world.create();
    sim.world.add(carrier, AiControl, {
      player: SEAT,
      computerEnabled: true,
      modules: computerModuleEnables(),
      mapAiEnabled: true,
      difficulty,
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
    holdAimed: true,
    bides: false,
  };
  const chosen = selectPosture(plan, inputs, null);
  const military = {
    ...chosen,
    posture,
    evidence: evidence ?? chosen.evidence,
    plan,
    decidedAt: 0,
    challenger: null,
  };
  const economy = { archetype: 'standard' as const, sides: [], evidence: [], decidedAt: 0 };
  if (sim.world.has(carrier, ComputerStrategy)) sim.world.remove(carrier, ComputerStrategy);
  sim.world.add(carrier, ComputerStrategy, { economy, military });
}

/** A balanced seat building up (no wave marches) with its barracks and men at the door; `before` sets up
 *  what stands ahead of the seat's first decision, so its map brief records it. */
function holdWorld(before: (sim: Simulation) => void = () => {}, difficulty: ComputerDifficulty = 'hard') {
  const sim = aiSim();
  before(sim);
  holdPosture(sim, 'balanced', 'prepare', undefined, difficulty);
  const barracks = place(sim, BARRACKS_TYPE, BARRACKS, SEAT);
  const terrain = terrainOf(sim);
  const door = terrain.coordsOf(interactionCell(sim.world, ctxOf(sim, 0), terrain, barracks));
  const men = band(sim, ARMY, door);
  return { sim, door, men };
}

function lookFrom(from: number): number {
  let tick = Math.ceil(from / DECISION) * DECISION;
  while (!moduleBeatDue(tick, SEAT, HOLD_LOOK_EVERY_DECISIONS)) tick += DECISION;
  return tick;
}

/** The first look past the military deadline of a seat with no lobby peace. */
const LOOK = lookFrom(ASSUMED_PEACE_TICKS);

function decide(sim: Simulation, tick: number, fog?: FogState) {
  return militaryModule.run(sim.world, ctxOf(sim, tick, fog), SEAT);
}

function holds(sim: Simulation): OperationView[] {
  return seatOperationsOf(sim.world, SEAT).filter((op) => op.kind === 'hold');
}

function onlyHold(sim: Simulation): OperationView {
  const [hold, ...more] = holds(sim);
  if (hold === undefined || more.length > 0) throw new Error(`expected one hold, got ${holds(sim).length}`);
  return hold;
}

const AT_CENTRE = { x: CENTRE.hx, y: CENTRE.hy };

/** The seat's hold once it has gathered and its walk to the camp has run out. */
const AT_CAMP = LOOK + DECISION + HOLD_MARCH_TIMEOUT_TICKS;

/** Decide up to the band's look at the area from its camp, `arrivals` having come there meanwhile. */
function campedHold(sim: Simulation, arrivals: () => void = () => {}) {
  decide(sim, LOOK);
  decide(sim, LOOK + DECISION);
  arrivals();
  return decide(sim, AT_CAMP);
}

/** Set the band down on a tight grid around `at`. */
function standAt(sim: Simulation, at: { x: number; y: number }): void {
  onlyHold(sim).members.forEach((e, i) => {
    sim.world.add(e, Position, positionOfNode(at.x - 4 + 2 * (i % 5), at.y + 2 * Math.floor(i / 5)));
  });
}

/** The rival was paid `diamonds` times, as the seat's reinforcements told it. */
function rivalPaid(sim: Simulation, diamonds: number): void {
  const record = { active: false, visible: false, activationClock: 0, goalsHeld: [], randomSeconds: [] };
  const missions = HOLD_SCRIPT.missions.map((_, i) => ({
    ...record,
    evaluated: false,
    fireCount: i === REINFORCEMENT ? diamonds : 0,
  }));
  createMissionState(sim.world, 0, missions, []);
}

describe('hold operations', () => {
  it('camps short of the area, then goes in together onto places inside it', () => {
    const { sim } = holdWorld();
    decide(sim, LOOK);
    decide(sim, LOOK + DECISION);
    const { state, hold, members } = onlyHold(sim);
    expect(state).toBe('moving');
    expect(hexDistance(hold?.post ?? CENTRE, CENTRE)).toBeGreaterThan(RANGE);
    const commands = decide(sim, AT_CAMP);
    expect(onlyHold(sim).state).toBe('acting');
    // The men of this world never leave the door, so each is told to walk there past any fight.
    const walks = commands.flatMap((c) => (c.kind === 'moveUnit' && members.includes(c.entity) ? [c] : []));
    expect(walks.map((c) => c.entity)).toEqual(members);
    for (const { x, y } of walks) expect(hexDistance({ hx: x, hy: y }, CENTRE)).toBeLessThanOrEqual(RANGE);
  });

  it('draws more men as the enemy it sees at the area grows, and stays at its camp while too weak', () => {
    const { sim } = holdWorld();
    decide(sim, LOOK);
    const sent = onlyHold(sim).members.length;
    campedHold(sim, () => band(sim, sent - 1, AT_CENTRE, FOE));
    expect(onlyHold(sim).members).toHaveLength(ARMY - HOLD_HOME_FLOOR_MEN);
    expect(onlyHold(sim).state).toBe('acting');

    const { sim: weaker } = holdWorld();
    campedHold(weaker, () => band(weaker, ARMY, AT_CENTRE, FOE));
    expect(onlyHold(weaker).state).toBe('moving');
  });

  it('leaves no man of an army that plays for the area ignoring the enemy once the computer is switched off', () => {
    for (const off of [{ enabled: false }, { enabled: true, computerEnabled: false }]) {
      const { sim, men } = holdWorld();
      const ordered = [...decide(sim, LOOK), ...decide(sim, LOOK + DECISION)];
      for (const command of ordered) if (command.kind === 'setStance') sim.enqueueSetup(command);
      const passive = () => men.filter((e) => sim.world.get(e, Stance).mode === MILITARY_MODE.IGNORE);
      sim.step();
      expect(onlyHold(sim).members.length).toBeGreaterThan(0);
      expect(passive()).toEqual(men);
      sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, ...off });
      sim.step();
      expect(passive()).toEqual([]);
    }
  });

  it('turns back from the area once clearly outmatched there', () => {
    const { sim } = holdWorld();
    campedHold(sim);
    band(sim, 2 * ARMY, AT_CENTRE, FOE);
    decide(sim, AT_CAMP + DECISION);
    expect(onlyHold(sim).state).toBe('withdrawing');
    expect(onlyHold(sim).reason).toBe('outmatched');
  });

  it('empties the home against a rival near his win, on every level', () => {
    for (const difficulty of ['hard', 'medium', 'easy'] as const) {
      const { sim } = holdWorld(undefined, difficulty);
      rivalPaid(sim, CHECKS - 1);
      for (let tick = LOOK; holds(sim).length === 0; tick += DECISION) decide(sim, tick);
      expect(onlyHold(sim).members).toHaveLength(ARMY);
    }
  });

  it('goes in against any odds once a rival is near his win', () => {
    const { sim } = holdWorld();
    rivalPaid(sim, CHECKS - 1);
    campedHold(sim, () => band(sim, 3 * ARMY, AT_CENTRE, FOE));
    expect(onlyHold(sim).state).toBe('acting');
    decide(sim, AT_CAMP + DECISION);
    expect(onlyHold(sim).state).toBe('acting');
  });

  it('strikes with half its army at once when a rival may win in minutes, the men out for gear called along', () => {
    /** Rewards left to the rival: past the last call, but not the last of them. */
    const LEFT = 3;
    const bodies = (paid: number, errand: 'gear' | 'fight') => {
      const { sim, door } = holdWorld();
      rivalPaid(sim, paid);
      const away = band(sim, 2 * ARMY, { x: door.x, y: door.y + 10 });
      for (const e of away) {
        if (errand === 'fight') sim.world.add(e, Fleeing, {});
        else
          sim.world.add(e, EquipOrder, {
            group: 'armor',
            slot: 0,
            goodType: null,
            returnTo: null,
            stage: 'acquire',
            issuer: 'assistant-grant',
            queued: [],
          });
      }
      decide(sim, LOOK);
      return holds(sim).map((hold) => hold.members.length);
    };
    expect(bodies(CHECKS - LEFT, 'fight')).toEqual([]);
    expect(bodies(CHECKS - LEFT, 'gear')).toEqual([3 * ARMY]);
    // The next reward may be his last: whoever is at hand goes.
    expect(bodies(CHECKS - 1, 'fight')).toEqual([ARMY]);
  });

  it('weighs a guardian starting in the area with his whole army until he has lost, and never as a threat to the home', () => {
    const guarded = () => {
      const { sim } = holdWorld((at) => {
        mapAiSeat(at, FOE);
        place(at, HQ_TYPE, { x: CENTRE.hx, y: CENTRE.hy + RANGE }, FOE);
      });
      // His army stands far from the area, out of the watch margin.
      band(sim, ARMY, { x: 110, y: 88 }, FOE);
      return sim;
    };
    const alive = guarded();
    expect([...stayingGuardians(alive.world, ctxOf(alive, LOOK), SEAT)]).toEqual([FOE]);
    campedHold(alive);
    expect(onlyHold(alive).state).toBe('moving');

    const beaten = guarded();
    setMatchParticipants(beaten.world, [SEAT, FOE]);
    markPlayerDead(beaten.world, FOE);
    campedHold(beaten);
    expect(onlyHold(beaten).state).toBe('acting');
  });

  it('counts the crew of its tower out there as no guard of the home', () => {
    const { sim } = holdWorld();
    const fort = place(sim, TOWER_TYPE, { x: CENTRE.hx, y: CENTRE.hy + 8 }, SEAT);
    const crew = band(sim, 2, { x: CENTRE.hx, y: CENTRE.hy + 14 });
    for (const e of crew) {
      setSettlerJob(sim.world, e, BOWMAN);
      sim.enqueueSetup({ kind: 'assignWorker', entity: e, building: fort, jobPriority: [BOWMAN] });
    }
    sim.step();
    expect(assignedWorkers(sim.world, fort)).toEqual(crew);
    decide(sim, LOOK);
    const sent = onlyHold(sim).members.length;
    campedHold(sim, () => band(sim, sent - 1, AT_CENTRE, FOE));
    expect(onlyHold(sim).members).toHaveLength(ARMY - HOLD_HOME_FLOOR_MEN);
  });

  it('stands with a friend who holds the area', () => {
    const { sim } = holdWorld();
    setDiplomacyStance(sim.world, SEAT, FRIEND, 'friend');
    setDiplomacyStance(sim.world, FRIEND, SEAT, 'friend');
    band(sim, 1, AT_CENTRE, FRIEND);
    decide(sim, LOOK);
    expect(onlyHold(sim).state).toBe('forming');
  });

  it('raises a tower on the ground it holds from a paper kept for it, no part of its settlement', () => {
    const { sim } = holdWorld();
    setPlayerPlacementTribes(sim.world, sim.content, SEAT, [VIKING]);
    addPaper(sim.world, SEAT, { kind: 'placeAny', param: 0 });
    expect(papersKeptForHold(sim.world, ctxOf(sim, LOOK), SEAT)).toBe(2);
    campedHold(sim);
    standAt(sim, AT_CENTRE);
    let tower: PlayerCommand | undefined;
    for (let i = 1; tower === undefined && i <= 6; i++)
      tower = decide(sim, AT_CAMP + i * DECISION).find((c) => c.kind === 'placeBuilding');
    if (tower?.kind !== 'placeBuilding') throw new Error('no tower raised');
    expect(tower.paper).toEqual({ kind: 'placeAny', param: 0 });
    expect(hexDistance({ hx: tower.x, hy: tower.y }, CENTRE)).toBeLessThanOrEqual(
      RANGE + HOLD_FORT_MARGIN_POINTS,
    );
    const fort = place(sim, TOWER_TYPE, { x: tower.x, y: tower.y }, SEAT);
    expect(homeBuildings(sim.world, ctxOf(sim, LOOK), SEAT)).not.toContain(fort);

    // The hold's own archers man it to its last post, whatever crews the towers at home are given.
    const slots = [...garrisonSlots(sim.world, ctxOf(sim, LOOK), fort).values()].reduce((a, b) => a + b, 0);
    expect(slots).toBeGreaterThan(1);
    for (const e of onlyHold(sim).members.slice(-slots)) setSettlerJob(sim.world, e, BOWMAN);
    const posted = decide(sim, AT_CAMP + 7 * DECISION).filter((c) => c.kind === 'assignWorker');
    expect(posted.map((c) => c.building)).toEqual(Array.from({ length: slots }, () => fort));
  });

  it('raises a tower without a paper only once its stores hold the whole bill', () => {
    const { sim } = holdWorld();
    setPlayerPlacementTribes(sim.world, sim.content, SEAT, [VIKING]);
    const store = place(sim, HQ_TYPE, { x: 14, y: 30 }, SEAT);
    campedHold(sim);
    standAt(sim, AT_CENTRE);
    let tick = AT_CAMP;
    const towersWith = (wood: number): number => {
      sim.world.mut(store, Stockpile).amounts.set(WOOD, wood);
      let towers = 0;
      for (let i = 0; i < 6; i++) {
        tick += DECISION;
        towers += decide(sim, tick).filter((c) => c.kind === 'placeBuilding').length;
      }
      return towers;
    };
    expect(towersWith(TOWER_WOOD - 1)).toBe(0);
    expect(towersWith(TOWER_WOOD)).toBe(1);
  });

  it('leaves the men already walking into the area to their walk', () => {
    const { sim } = holdWorld();
    campedHold(sim);
    standAt(sim, { x: CENTRE.hx - 3 * RANGE, y: CENTRE.hy });
    const walks = (commands: readonly PlayerCommand[]) =>
      commands.filter((c) => c.kind === 'attackMoveUnit' || c.kind === 'attackMoveUnitGroup');
    const orders = decide(sim, AT_CAMP + DECISION);
    expect(walks(orders)).not.toEqual([]);
    for (const order of orders) sim.enqueueSetup(order);
    sim.step();
    expect(walks(decide(sim, AT_CAMP + 2 * DECISION))).toEqual([]);
  });

  it('asks for more men against a guard of the area it knows of but has never seen', () => {
    const openedAgainst = (guarded: boolean): number => {
      const { sim } = holdWorld((at) => {
        mapAiSeat(at, FOE);
        if (guarded) place(at, HQ_TYPE, { x: CENTRE.hx, y: CENTRE.hy + RANGE }, FOE);
      });
      const { fog } = sim;
      if (fog === undefined) throw new Error('setup: a mapped sim has fog');
      fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
      const home = cellOfNode(BARRACKS.x, BARRACKS.y);
      fog.stampSight(SEAT, home.cx, home.cy, 6);
      decide(sim, LOOK, fog);
      return holds(sim).length;
    };
    expect(openedAgainst(false)).toBe(1);
    // The men it can spare are enough for open ground, too few for a guard of unknown strength.
    expect(openedAgainst(true)).toBe(0);
  });

  it('keeps any other house on that ground in its settlement', () => {
    const { sim } = holdWorld();
    const hut = place(sim, STOCK_TYPE, { x: CENTRE.hx, y: CENTRE.hy + 4 }, SEAT);
    expect(homeBuildings(sim.world, ctxOf(sim, LOOK), SEAT)).toContain(hut);
    expect(holdForts(sim.world, ctxOf(sim, LOOK), SEAT)).toEqual([]);
  });

  it('plays for the area of another seat only while that one is in the match and paid again and again', () => {
    const { sim } = holdWorld((at) => {
      place(at, HQ_TYPE, { x: 110, y: 20 }, FOE);
    });
    decide(sim, LOOK);
    const areaFor = (missions: MissionScript) =>
      holdAreaOf(sim.world, { ...ctxOf(sim, LOOK), missions }, SEAT);
    const paysFoe: MissionScript = {
      missions: HOLD_SCRIPT.missions.map((mission, i) =>
        i === SEAT_WIN ? { ...mission, results: [] } : mission,
      ),
    };
    const once: MissionScript = {
      missions: [
        {
          successfullIf: SUCCESSFUL_IF.all,
          active: true,
          visible: false,
          goals: [{ opcode: 'NumberOfSoldiersNearPos', player: FOE, amount: 1, point: CENTRE, range: RANGE }],
          results: [{ opcode: 'MissionWon', player: FOE }],
        },
      ],
    };
    expect(areaFor(paysFoe)?.point).toEqual(CENTRE);
    expect(areaFor(once)).toBeNull();
    setMatchParticipants(sim.world, [SEAT, FOE]);
    markPlayerDead(sim.world, FOE);
    expect(areaFor(paysFoe)).toBeNull();
  });

  it('hands a man back to a map task ready to attack, though he walked in the passive stance', () => {
    const { sim } = holdWorld();
    decide(sim, LOOK);
    const [taken, ...rest] = onlyHold(sim).members;
    if (taken === undefined) throw new Error('setup: an empty hold');
    sim.world.add(taken, Stance, { mode: MILITARY_MODE.IGNORE, anchorCell: null });
    const program = sim.world.create();
    sim.world.add(program, MapAiState, {
      player: SEAT,
      defaultPosition: null,
      defaultDefend: null,
      conditions: [],
      tasks: [],
      soldiers: [{ entity: taken, task: 0, onDefault: false }],
      groups: [],
      houses: [],
    });
    const commands = decide(sim, LOOK + DECISION);
    expect(onlyHold(sim).members).toEqual(rest);
    expect(commands).toContainEqual({ kind: 'setStance', entity: taken, mode: MILITARY_MODE.ATTACK });
  });

  it('goes later on a lower level, and leaves part of the army at home whatever it finds there', () => {
    const sentBy = (difficulty: ComputerDifficulty) => {
      const { groundDelayTicks, ordersEveryDecisions, strikeShare } = AI_PROFILES[difficulty].army;
      const { sim } = holdWorld(undefined, difficulty);
      let tick = LOOK;
      while (holds(sim).length === 0) {
        decide(sim, tick);
        tick += DECISION;
      }
      expect(tick).toBeGreaterThanOrEqual(ASSUMED_PEACE_TICKS + groundDelayTicks - minutesToTicks(4));
      // A guard so strong that the band asks for everybody.
      band(sim, 2 * ARMY, { x: CENTRE.hx, y: CENTRE.hy }, FOE);
      for (let i = 0; i < 4 * ordersEveryDecisions; i++) decide(sim, tick + i * DECISION);
      return { from: tick, men: onlyHold(sim).members.length, most: shareOf(ARMY, strikeShare) };
    };
    const [hard, medium, easy] = (['hard', 'medium', 'easy'] as const).map(sentBy);
    expect(medium?.from).toBeGreaterThan(hard?.from ?? 0);
    expect(easy?.from).toBeGreaterThan(medium?.from ?? 0);
    expect(medium?.men).toBeLessThanOrEqual(medium?.most ?? 0);
    expect(easy?.men).toBeLessThanOrEqual(easy?.most ?? 0);
    expect(easy?.men).toBeLessThan(medium?.men ?? 0);
  });

  it('keeps a hold under way through a save', () => {
    const { sim } = holdWorld();
    decide(sim, LOOK);
    const bytes = serializeSaveGame(exportSaveGame(sim));
    const restored = restoreSimulation(parseSaveGame(JSON.parse(bytes)), {
      content: aiContent(),
      map: grassNodeMap(128, 96),
    });
    expect(seatOperationsOf(restored.world, SEAT)).toEqual(seatOperationsOf(sim.world, SEAT));
    expect(serializeSaveGame(exportSaveGame(restored))).toBe(bytes);
  });
});
